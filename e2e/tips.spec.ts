import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { shownAlert, tipsShown } from './alerts';
import { catalog } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, pinFields, restartWith } from './profile-edit';
import { toRemindable } from './reminder-clock';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * RELAY step 96i2 (docs/design/ux-pass.md L2): the one-time tips, through the start's budget and
 * the lazy tips.js, on the mock's panel in English:
 * - the start's first reminder in the guide: once its details dialog closes, "My teams"' card
 *   ("Show me" focused, "Not now"); the profile's `tipsShown` holds it once it painted; "Show me"
 *   opens My teams over Settings, Back lands on its row;
 * - a start again, a reminder again: no card, and tips.js is not even asked for (main's `mark`);
 * - a kids viewer's start: no card (the budget reads no list for a kids viewer);
 * - a start in the trial's last week: the trial's card (licence-time.spec.ts's) takes the start's
 *   tip, so its first reminder brings no card (main's `claim`).
 * - step 96i3: the TV's own keyboard opened a second time in a start: "Phone remote"'s card once it
 *   closed, none while its keys show. The other three cards are pinned where their flows meet
 *   them: parental-first-pin.spec.ts (`kids-after-pin`), still-watching.spec.ts
 *   (`sleep-after-still`), phone-remote-api.spec.ts (`helper-after-remote`, e2e:web).
 * - step 96i4: the key strip (the test hook's `tipStrip`): one line centred at the bottom of the safe
 *   area, taking neither the focus nor the pointer, under an alert; a key on that alert hides it
 *   (main's `alertKey`), and OK on the list under it still opens the channel and hides it
 *   (LiveApp's `onKey`).
 * - step 96i5: "What's new", with the test copy's entry for this version (`?whatsNew=fixture`): setup's
 *   end marks it, so a fresh install sees no card; a start with no mark (as after an update) shows it in
 *   Arabic, "Show me" and OK; "Show me" opens My teams; the next start shows none.
 * - step 96i6: the usage report gets the card's answer as a `tip` event (`whats-new`, `ok`), no version in it.
 * - step 96j3: the prayer offer, at a start after the first play: none on an English TV in the US (no file
 *   loaded); in Saudi Arabia (`?country=SA`) Riyadh first, and OK stores it with a notice at each prayer,
 *   then "Prayer times are on"; an Arabic TV that names no country gets "Choose your city", which opens
 *   the city picker. Once answered, no card at the next start.
 * - step 96j5: the welcome tour (asked for with `?tour=on`: the test copy shows it only then): setup's first play, Back →
 *   card 1 of 3, "Next" → card 2 (My teams in the US, prayer times on an Arabic TV), Back ends it; none at the next
 *   start; "Show me" opens Phone remote, Profiles (card 3) or My teams (card 2), or on the prayer card makes the prayer
 *   offer at once (both written). The Guide key closing the player onto the guide shows no card (step 96j5c).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const TIP = 'tip-follow-after-reminder';
const PIN = '2468';
const DAY = 86_400_000;
/** The TV app's version, and its "What's new" mark (apps/tv/src/tips/whats-new.ts). */
const VERSION = (JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../apps/tv/package.json'), 'utf8')) as { version: string }).version;
const NEW = `new-${VERSION}`;
/** The marks and isolates the i18n runtime puts around a message's arguments (core's `isolateText`). */
const MARKS = new RegExp(`[${String.fromCharCode(0x200e, 0x200f, 0x2066, 0x2067, 0x2068, 0x2069)}]`, 'g');

let app: MockServer;
let host: string;
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  config.licence.next = null;
});

const KIDS = catalog.liveCategories[2]!;
const VIEWERS = [
  { id: 'main', name: null, colour: 0, kind: 'adult' },
  {
    id: 'kid',
    name: 'Kid',
    colour: 5,
    kind: 'kids',
    kids: { lists: [], groups: [{ src: 's1', kind: 'live', name: KIDS.name }] },
    data: { favourites: [], favouriteLists: [], progress: {}, shows: {}, channels: [] },
  },
];

/** The live screen's header → the guide → the first programme to come's details → "Remind me" → Back to the grid. */
async function remindFirst(page: Page, remote: RemoteDriver): Promise<void> {
  await remote.go('UP', 'live/header/0');
  await remote.go('OK', 'guide/grid/0');
  await settled(page.getByTestId('guide-screen'));
  await toRemindable(page, remote, 'RIGHT');
  await remote.go('OK', 'programme/actions/0');
  const body = page.getByTestId('programme-body');
  await expect(body).toHaveAttribute('data-status', 'read', { timeout: 10_000 });
  // Set at an earlier start already: out, then in again (an added reminder either way).
  if ((await body.getAttribute('data-reminded')) === 'true') {
    await remote.press('OK');
    await expect(body).toHaveAttribute('data-reminded', 'false');
  }
  await remote.press('OK');
  await expect(body).toHaveAttribute('data-reminded', 'true');
  await remote.go('BACK', 'guide/grid/0');
}

/** No card a while after the dialog closed, and tips.js never asked for since `since` requests were counted. */
async function noTip(page: Page, asked: () => number): Promise<void> {
  await page.waitForTimeout(2_000);
  expect((await shownAlert(page)).id).toBe('');
  expect(asked()).toBe(0);
}

/** Counts the dev server's requests for tips.js's entry from now on. */
function countTips(page: Page): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (/\/src\/tips\/tips\.ts(\?.*)?$/.test(new URL(request.url()).pathname + new URL(request.url()).search)) count += 1;
  });
  return () => count;
}

test(`the first reminder's "My teams" tip: once, "Show me" opens My teams; none at the next start (step 96i2)`, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);

  await test.step('the first reminder: the card once the dialog closed, "Show me" focused; written once painted', async () => {
    await remindFirst(page, remote);
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 15_000 }).toBe(TIP);
    expect(await shownAlert(page)).toEqual({
      id: TIP,
      title: 'Follow your teams',
      message: 'Follow a team or a show in My teams: Lablo lists every programme to come that names it.',
      labels: ['Show me', 'Not now'],
      focused: 0,
    });
    await expect.poll(() => tipsShown(page)).toEqual(['follow-after-reminder']);
    await page.screenshot({ path: path.join(SHOTS, 'tips-follow-en.png'), animations: 'disabled' });
  });

  await test.step('"Show me": My teams over Settings; Back lands on its row', async () => {
    await remote.press('OK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^follows\//);
    await remote.press('BACK');
    await expect.poll(() => remote.focusPath()).toMatch(/^settings\/items\//);
    await expect(page.locator('[data-testid=settings-follows][data-state=focused]')).toHaveCount(1);
  });

  await test.step('a start again, a reminder again: no card, tips.js not asked for', async () => {
    await page.goto('/?locale=en-US');
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
    await settled(page.getByTestId('live'));
    const asked = countTips(page);
    await remindFirst(page, remote);
    await noTip(page, asked);
  });
  expect(errors).toEqual([]);
});

test(`the TV's own keyboard opened twice in a start: "Phone remote"'s tip once it closed; "Show me" opens Phone remote (step 96i3)`, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US'));
  // (Onboarding typed on the desktop's own input: the app's keyboard from this start on.)
  await page.goto('/?locale=en-US&keyboard=own');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
  const keyboard = page.locator('.z-kbd');
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 4; i += 1) await remote.go('RIGHT', `live/header/${i}`);
  await remote.press('OK');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^search\//);
  const field = (await remote.focusPath())!;
  // The first opening, then Back: no card.
  await remote.press('OK');
  await expect(keyboard).toBeVisible();
  await remote.press('BACK');
  await expect(keyboard).toHaveCount(0);
  await remote.expectFocus(field);
  await page.waitForTimeout(1_500);
  expect((await shownAlert(page)).id).toBe('');
  // The second: none while its keys show; once Back closed it, the card.
  await remote.press('OK');
  await expect(keyboard).toBeVisible();
  await page.waitForTimeout(1_500);
  expect((await shownAlert(page)).id).toBe('');
  await remote.press('BACK');
  await expect(keyboard).toHaveCount(0);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 15_000 }).toBe('tip-keyboard-phone');
  expect(await shownAlert(page)).toEqual({
    id: 'tip-keyboard-phone',
    title: 'Type with your phone',
    message: 'Typing with the remote takes a while. With Phone remote, your phone types for the TV: scan the code once, then type there.',
    labels: ['Show me', 'Not now'],
    focused: 0,
  });
  await expect.poll(() => tipsShown(page)).toEqual(['keyboard-phone']);
  await page.screenshot({ path: path.join(SHOTS, 'tips-keyboard-en.png'), animations: 'disabled' });
  await remote.press('OK');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^phone-remote\//);
  await remote.go('BACK', settingsRow('remote'));
  expect(errors).toEqual([]);
});

test('a kids viewer is offered no tip (step 96i2)', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  await restartWith(page, { viewers: VIEWERS, parental: pinFields(PIN) }, '/?locale=en-US');
  await remote.expectFocus('who/viewers/0', 20_000);
  await remote.go('RIGHT', 'who/viewers/1');
  await remote.press('OK');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
  const asked = countTips(page);
  await remindFirst(page, remote);
  await noTip(page, asked);
  expect(await tipsShown(page)).toBeNull();
  expect(errors).toEqual([]);
});

test("a start in the trial's last week: its card takes the start's tip, so the first reminder brings none (step 96i2)", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // On the config server, 6 days left of the trial (licence-time.spec.ts's locking config). The
  // first start keeps the server's token; the next one's first view reads 6 days: the card.
  const now = Date.now();
  const api = `api=${encodeURIComponent(config.origin)}`;
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(42, now - 37 * DAY) })));
  const trial = () => ({ state: 'trial' as const, trialEnds: now + 6 * DAY - 60_000, at: Date.now() });
  config.licence.next = trial();
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&${api}`);
  await settled(live);
  await appIdle(page);
  config.licence.next = trial();
  await page.goto(`/?locale=en-US&${api}`);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('trial-ends');
  // BACK answers "Later".
  await remote.press('BACK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  await expect.poll(() => remote.focusPath()).toMatch(/^live\//);
  const asked = countTips(page);
  await remindFirst(page, remote);
  await noTip(page, asked);
  expect(await tipsShown(page)).toBeNull();
  expect(errors).toEqual([]);
});

test('the key strip (step 96i4): one line at the bottom over the list and under an alert; a key on the alert hides it, and OK on the list under it opens the channel', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  const strip = page.getByTestId('tip-strip');
  const showStrip = (): Promise<boolean | null> => page.evaluate(() => window.__LABLO_TEST__!.tipStrip({ en: 'Rewind with LEFT, pause with OK', ar: 'Rewind' }));

  await test.step('shown: centred at the bottom of the safe area, over the screen and taking neither the focus nor the pointer', async () => {
    expect(await showStrip()).toBe(true);
    await expect(strip).toHaveText('Rewind with LEFT, pause with OK');
    const box = (await strip.locator('.tip-strip__line').boundingBox())!;
    const safe = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return { x: parseFloat(style.getPropertyValue('--safe-x')), y: parseFloat(style.getPropertyValue('--safe-y')) };
    });
    expect(Math.abs(box.x + box.width / 2 - 960)).toBeLessThanOrEqual(1);
    expect(box.y + box.height).toBeCloseTo(1080 - safe.y, 0);
    expect(box.height).toBeLessThan(80);
    expect(await strip.evaluate((element) => [getComputedStyle(element).zIndex, getComputedStyle(element).pointerEvents])).toEqual(['15', 'none']);
    await remote.expectFocus('live/channels/0');
    await page.screenshot({ path: path.join(SHOTS, 'tips-strip-en.png'), animations: 'disabled' });
  });

  await test.step("under an alert; the alert's key hides it (it never reached the list)", async () => {
    const answer = page.evaluate(() =>
      window.__LABLO_TEST__!.alert({ id: 'strip-test', title: { en: 'Title', ar: 'Title' }, message: { en: 'Message', ar: 'Message' }, actions: [{ id: 'ok', label: { en: 'OK', ar: 'OK' } }] }),
    );
    await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('strip-test');
    await expect(strip).toBeVisible();
    await remote.press('OK');
    expect(await answer).toBe('ok');
    await expect(strip).toHaveCount(0);
    await remote.expectFocus('live/channels/0');
  });

  await test.step('OK on the list under it opens the channel, and hides it', async () => {
    expect(await showStrip()).toBe(true);
    await expect(strip).toBeVisible();
    await remote.press('OK');
    await expect(page.getByTestId('player')).toBeVisible();
    await expect(strip).toHaveCount(0);
  });
  expect(errors).toEqual([]);
});

test(`"What's new" (step 96i5): setup's end marks this version, so no card; a start with no mark shows it in Arabic, "Show me" opens My teams`, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=ar-SA&whatsNew=fixture';
  /** No card a while after the live screen settled at a start again. */
  const noCardAtStart = async (): Promise<void> => {
    await page.goto(`/?${query}`);
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
    await settled(page.getByTestId('live'));
    await page.waitForTimeout(2_000);
    expect((await shownAlert(page)).id).toBe('');
  };
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));

  await test.step("setup's end marks it with no card; none at the next start either", async () => {
    await expect.poll(() => tipsShown(page)).toEqual([NEW]);
    expect((await shownAlert(page)).id).toBe('');
    await noCardAtStart();
  });

  await test.step('a start with no mark (as after an update): the card in Arabic, "Show me" focused; written once painted', async () => {
    await restartWith(page, { tipsShown: [] }, `/?${query}`);
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe(`tip-${NEW}`);
    const shown = await shownAlert(page);
    expect({ ...shown, title: shown.title.replace(MARKS, '') }).toEqual({
      id: `tip-${NEW}`,
      title: `الجديد في لابلو ${VERSION}`,
      message:
        'تابع فريقًا أو برنامجًا في «فرقي»: يعرض لابلو كل البرامج القادمة التي تحمل اسمه. أضف ملفًا شخصيًا في «الملفات الشخصية» وحوّله إلى أطفال: لا يعرض إلا المجموعات التي تختارها، ورمزك السري يحمي الباقي.',
      labels: ['أرني', 'حسنًا'],
      focused: 0,
    });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect.poll(() => tipsShown(page)).toEqual([NEW]);
    await page.screenshot({ path: path.join(SHOTS, 'tips-whats-new-ar.png'), animations: 'disabled' });
  });

  await test.step('"Show me": My teams; the next start shows none', async () => {
    await remote.press('OK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^follows\//);
    await noCardAtStart();
  });
  expect(errors).toEqual([]);
});

test(`"What's new" gives the start to the trial's card (step 96i5): none after it; at the next start, its card`, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // As the trial test above: 6 days left on the config server, the token kept from setup.
  const now = Date.now();
  const query = `locale=en-US&api=${encodeURIComponent(config.origin)}&whatsNew=fixture`;
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(42, now - 37 * DAY) })));
  const trial = () => ({ state: 'trial' as const, trialEnds: now + 6 * DAY - 60_000, at: Date.now() });
  config.licence.next = trial();
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
  await expect.poll(() => tipsShown(page)).toEqual([NEW]);
  config.licence.next = trial();
  await restartWith(page, { tipsShown: [] }, `/?${query}`);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('trial-ends');
  await remote.press('BACK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  await page.waitForTimeout(2_000);
  expect((await shownAlert(page)).id).toBe('');
  expect(await tipsShown(page)).toEqual([]);
  // The trial's card answered for its bucket: the next start's look finds nothing, and "What's new" shows.
  await appIdle(page);
  config.licence.next = trial();
  await page.goto(`/?${query}`);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe(`tip-${NEW}`);
  expect((await shownAlert(page)).labels).toEqual(['Show me', 'OK']);
  const posts = config.telemetry.posts.length;
  await remote.press('RIGHT');
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  await expect.poll(() => remote.focusPath()).toMatch(/^live\//);
  expect(await tipsShown(page)).toEqual([NEW]);
  // The usage report (step 96i6): the card's answer as a `tip` event, "What's new" whatever its version; nothing more.
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__LABLO_TEST__!.sendTelemetry());
        return tipEvents(posts);
      },
      { timeout: 20_000 },
    )
    .toEqual([{ kind: 'tip', at: expect.any(Number), id: 'whats-new', answer: 'ok' }]);
  expect(config.telemetry.posts.slice(posts).join('\n')).not.toContain(NEW);
  expect(errors).toEqual([]);
});

/** 06:00 UTC on 30 November 2026: 09:00 in Riyadh, hours from any prayer's alert (prayer-settings.spec.ts' pin). */
const PINNED = Date.UTC(2026, 10, 30, 6, 0);

/** The stored profile's field `name` (`null`: none). */
function profileField(page: Page, name: string): Promise<unknown> {
  return page.evaluate(
    (field) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            resolve((req.result as { doc?: Record<string, unknown> } | undefined)?.doc?.[field] ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
    name,
  );
}

/** Plays the list's focused channel, then Back to the list: the profile's channels played last (`channels`) has it. */
async function playOnce(page: Page, remote: RemoteDriver): Promise<void> {
  await remote.press('OK');
  await remote.expectFocus('player/actions/1', 20_000);
  await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1', { timeout: 20_000 });
  await expect
    .poll(async () => {
      const played = await profileField(page, 'channels');
      return Array.isArray(played) ? played.length : 0;
    })
    .toBe(1);
  await remote.press('BACK');
  await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\/channels\//);
}

/**
 * A start after a play: the player opens again on the last channel; `inPlayer` runs while it is open; Back closes it
 * (the offer waits for that).
 */
async function startAfterPlay(page: Page, remote: RemoteDriver, url: string, inPlayer?: () => Promise<void>): Promise<void> {
  await page.goto(url);
  // The player drawn with its focus first (text-fit.spec.ts' wait: a Back on the engine's focus alone is lost).
  await remote.expectFocus('player/actions/1', 20_000);
  await inPlayer?.();
  await remote.press('BACK');
  await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\/channels\//);
}

/** Counts the dev server's requests for cities.js' entry from now on. */
function countCities(page: Page): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (/\/src\/cities\/cities\.ts$/.test(new URL(request.url()).pathname)) count += 1;
  });
  return () => count;
}

test(`the prayer offer (step 96j3): none on an American TV; a Saudi TV's next start offers Riyadh, one OK stores it with a notice at each prayer; none after`, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const start = (country: string, inPlayer?: () => Promise<void>): Promise<void> => startAfterPlay(page, remote, `/?locale=en-US&country=${country}`, inPlayer);
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US&country=SA'));
  // The clock pinned (no prayer's alert can come due), then the app started again on it: setup's start had no
  // channel played before it, and neither has this one, so no card; then the first play.
  await appIdle(page);
  await page.clock.install({ time: PINNED });
  await page.goto('/?locale=en-US&country=SA');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\/channels\//);
  await settled(page.getByTestId('live'));
  await page.waitForTimeout(2_000);
  expect((await shownAlert(page)).id).toBe('');
  await playOnce(page, remote);
  await appIdle(page);

  await test.step('an English TV in the US after its first play: no card, and neither tips.js nor cities.js asked for', async () => {
    const tips = countTips(page);
    const cities = countCities(page);
    await start('US');
    await page.waitForTimeout(2_000);
    expect((await shownAlert(page)).id).toBe('');
    expect([tips(), cities()]).toEqual([0, 0]);
    expect(await tipsShown(page)).toBeNull();
  });

  await test.step('the same TV in Saudi Arabia: nothing while the player is open; then Riyadh first and focused, "Another city", "Not now"; written once painted', async () => {
    const cities = countCities(page);
    await start('SA', async () => {
      // Kept watching for a while: no card over the picture, and cities.js not even asked for (the offer waits for the close).
      await page.waitForTimeout(3_000);
      expect([(await shownAlert(page)).id, cities()]).toEqual(['', 0]);
    });
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-offer');
    expect(await shownAlert(page)).toEqual({
      id: 'tip-prayer-offer',
      title: 'Prayer times for your city',
      message: "Lablo can show the day's prayer times and a short notice at each prayer. Pick your city once.",
      labels: ['Riyadh', 'Another city', 'Not now'],
      focused: 0,
    });
    await expect.poll(() => tipsShown(page)).toEqual(['prayer-offer']);
    await page.screenshot({ path: path.join(SHOTS, 'tips-prayer-offer-en.png'), animations: 'disabled' });
  });

  await test.step('OK: "Prayer times are on" for Riyadh; stored with its method and a notice at each of the five prayers', async () => {
    await remote.press('OK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('tip-prayer-done');
    const done = await shownAlert(page);
    expect({ ...done, message: done.message.replace(MARKS, '') }).toEqual({
      id: 'tip-prayer-done',
      title: 'Prayer times are on',
      message: "A notice shows at each prayer time in Riyadh, Saudi Arabia. The day's times are in Prayer times, in Settings.",
      labels: ['OK'],
      focused: 0,
    });
    await page.screenshot({ path: path.join(SHOTS, 'tips-prayer-done-en.png'), animations: 'disabled' });
    const notice = { kind: 'notice' };
    await expect
      .poll(() => profileField(page, 'prayer'))
      .toMatchObject({
        city: { id: 108410, country: 'SA', label: { en: 'Riyadh, Saudi Arabia' } },
        method: 'ummAlQura',
        alerts: { fajr: notice, dhuhr: notice, asr: notice, maghrib: notice, isha: notice },
      });
    await remote.press('OK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
    // Settings › "Prayer times" shows the city.
    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'prayer');
    await remote.press('OK');
    await expect(page.getByTestId('prayer-city')).toContainText('Riyadh');
  });

  await test.step('the next start: no card', async () => {
    await start('SA');
    await page.waitForTimeout(2_000);
    expect((await shownAlert(page)).id).toBe('');
    expect(await tipsShown(page)).toEqual(['prayer-offer']);
  });
  expect(errors).toEqual([]);
});

test('the prayer offer on an Arabic TV that names no country (step 96j3): "Choose your city" opens the city picker; Back there stores nothing, and the offer is over', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=ar-SA';
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
  await playOnce(page, remote);
  await appIdle(page);
  await startAfterPlay(page, remote, `/?${query}`);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-offer');
  expect(await shownAlert(page)).toEqual({
    id: 'tip-prayer-offer',
    title: 'مواقيت الصلاة لمدينتك',
    message: 'يستطيع لابلو أن يعرض مواقيت الصلاة لليوم وتنبيهًا قصيرًا عند كل صلاة. اختر مدينتك مرة واحدة.',
    labels: ['اختر مدينتك', 'ليس الآن'],
    focused: 0,
  });
  await page.screenshot({ path: path.join(SHOTS, 'tips-prayer-offer-ar.png'), animations: 'disabled' });
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^city-picker\//);
  await remote.press('BACK');
  await expect.poll(() => remote.focusPath()).toMatch(/^live\//);
  await page.waitForTimeout(1_000);
  expect((await shownAlert(page)).id).toBe('');
  expect(await profileField(page, 'prayer')).toBeNull();
  expect(await tipsShown(page)).toEqual(['prayer-offer']);
  // The next start: none.
  await appIdle(page);
  await startAfterPlay(page, remote, `/?${query}`);
  await page.waitForTimeout(2_000);
  expect((await shownAlert(page)).id).toBe('');
  expect(errors).toEqual([]);
});

test(`"Prayer times" on Home's last shelf (step 96q1): OK makes the prayer offer, a start's tip spent or not; the city stored, the tile goes`, async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=ar-SA&country=SA';
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
  await appIdle(page);
  // (No prayer's alert can come due, and nothing was played: no offer of its own at the start.)
  await page.clock.install({ time: PINNED });
  await page.goto(`/?${query}`);
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\/channels\//);
  await settled(page.getByTestId('live'));
  const home = page.getByTestId('home-screen');
  const tiles = (): Promise<(string | null)[]> => page.getByTestId('home-shelf-more').locator('.z-tile').evaluateAll((all) => all.map((tile) => tile.getAttribute('data-testid')));
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 3; i += 1) await remote.go('LEFT', `live/header/${i}`);
  await remote.go('OK', 'home/movies/0');
  await settled(home);
  await remote.go('DOWN', 'home/series/0');
  await remote.go('DOWN', 'home/more/0');
  expect(await tiles()).toEqual(['home-more-follow', 'home-more-prayer', 'home-more-phone', 'home-more-hide']);
  await remote.go('LEFT', 'home/more/1');
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-offer');
  // "Not now" leaves the tile where it was, and it asks again.
  await remote.press('BACK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  await remote.expectFocus('home/more/1');
  expect(await tiles()).toContain('home-more-prayer');
  expect(await profileField(page, 'prayer')).toBeNull();
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-offer');
  // The first city: Riyadh. "Prayer times are on", then Home without the tile, "profiles" in its turn.
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('tip-prayer-done');
  await expect.poll(() => profileField(page, 'prayer')).toMatchObject({ city: { id: 108410, country: 'SA' } });
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  await expect.poll(tiles).toEqual(['home-more-follow', 'home-more-phone', 'home-more-viewers', 'home-more-hide']);
  await remote.expectFocus('home/more/1');
  expect(errors).toEqual([]);
});

/** 06:00 UTC on 22 February 2027: 15 Ramadan 1448 (Umm al-Qura), hours from Makkah's Dhuhr and Maghrib. */
const RAMADAN = Date.UTC(2027, 1, 22, 6, 0);

test('the prayer offer in Ramadan (step 96j4): a Saudi TV in Arabic gets the Ramadan card, no city button; "Choose your city" → Makkah stored with a notice at each prayer, and Iftar\'s countdown beside the clock; none after', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // A Saudi TV: outside Ramadan its offer's first button would be Riyadh.
  const query = 'locale=ar-SA&country=SA';
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
  await playOnce(page, remote);
  await appIdle(page);
  // The next start on a Ramadan day (the clock flowing from it).
  await page.clock.install({ time: RAMADAN });
  await startAfterPlay(page, remote, `/?${query}`);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-ramadan');
  expect(await shownAlert(page)).toEqual({
    id: 'tip-prayer-ramadan',
    title: 'موعد الإفطار والإمساك بجانب الساعة',
    message: 'اختر مدينتك مرة واحدة، فيعرض لابلو الوقت المتبقي للإفطار والإمساك بجانب الساعة، مع تنبيه قصير عند كل صلاة.',
    labels: ['اختر مدينتك', 'ليس الآن'],
    focused: 0,
  });
  await expect.poll(() => tipsShown(page)).toEqual(['prayer-ramadan']);
  await expect(page.getByTestId('live-countdown')).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS, 'tips-prayer-ramadan-ar.png'), animations: 'disabled' });

  // "Choose your city": the picker; Makkah found and picked.
  await remote.press('OK');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toBe('city-picker/field/0');
  const picker = page.getByTestId('city-picker');
  await remote.press('OK');
  await expect(picker).toHaveAttribute('data-editing', 'city-field');
  await page.keyboard.type('mecca');
  await expect(picker).toHaveAttribute('data-count', '1');
  await remote.press('OK');
  await remote.expectFocus('city-picker/results/0');
  await remote.press('OK');
  // "Prayer times are on" for Makkah, stored with its method and a notice at each of the five prayers.
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 10_000 }).toBe('tip-prayer-done');
  expect((await shownAlert(page)).message).toContain('مكة المكرمة');
  const notice = { kind: 'notice' };
  await expect
    .poll(() => profileField(page, 'prayer'))
    .toMatchObject({ city: { id: 104515, country: 'SA' }, method: 'ummAlQura', alerts: { fajr: notice, dhuhr: notice, asr: notice, maghrib: notice, isha: notice } });
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  // What the card promised: Iftar's countdown beside the clock.
  await expect(page.getByTestId('live-countdown')).toContainText('الإفطار', { timeout: 20_000 });
  await page.screenshot({ path: path.join(SHOTS, 'tips-prayer-ramadan-countdown-ar.png'), animations: 'disabled' });
  expect(await tipsShown(page)).toEqual(['prayer-ramadan']);

  // The next start: none.
  await appIdle(page);
  await startAfterPlay(page, remote, `/?${query}`);
  await page.waitForTimeout(2_000);
  expect((await shownAlert(page)).id).toBe('');
  expect(errors).toEqual([]);
});

/** The `tip` events the config server's telemetry stand-in got from post `from` on. */
function tipEvents(from: number): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const post of config.telemetry.posts.slice(from)) {
    const batch = JSON.parse(post) as { events: Record<string, unknown>[] };
    for (const event of batch.events) if (event['kind'] === 'tip') out.push(event);
  }
  return out;
}

/** The welcome tour's card `n` of 3 in English (step 96j5): its line, "Show me" focused, then "Next" and "Skip" ("Done" on the last). */
const tourCard = (n: number, message: string): Awaited<ReturnType<typeof shownAlert>> => ({
  id: 'tip-welcome',
  title: `Welcome to Lablo (${n} of 3)`,
  message,
  labels: n === 3 ? ['Show me', 'Done'] : ['Show me', 'Next', 'Skip'],
  focused: 0,
});

test(`the welcome tour (step 96j5): setup's first play, Back → card 1 of 3; "Next" → My teams' card; Back ends it, written once; none at the next start; "Show me" on the first card opens Phone remote, on the third Profiles, on the second My teams; a close onto the guide shows none`, async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // The test copy shows the tour only when asked (dev-screens' `tourOn`): every other walk that plays a channel goes on as before.
  const query = 'locale=en-US&country=US&tour=on';
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));

  await test.step('no card before a play; the first play, Back: card 1 of 3 with three buttons, written once painted', async () => {
    await page.waitForTimeout(1_500);
    expect((await shownAlert(page)).id).toBe('');
    await playOnce(page, remote);
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-welcome');
    expect(await shownAlert(page)).toEqual(tourCard(1, 'Use your phone as a remote and a keyboard.'));
    await expect.poll(() => tipsShown(page)).toEqual(['welcome']);
    await page.screenshot({ path: path.join(SHOTS, 'tips-welcome-1-en.png'), animations: 'disabled' });
  });

  await test.step('"Next": card 2 of 3, "My teams" on an English TV in the US; Back ends the tour', async () => {
    await remote.press('RIGHT');
    await remote.press('OK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.title)).toBe('Welcome to Lablo (2 of 3)');
    expect(await shownAlert(page)).toEqual(tourCard(2, 'Follow your teams and shows in My teams.'));
    await remote.press('BACK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
    await page.waitForTimeout(1_500);
    expect((await shownAlert(page)).id).toBe('');
    await expect.poll(() => remote.focusPath()).toMatch(/^live\/channels\//);
  });

  await test.step('a start again, the player closed: no card', async () => {
    await appIdle(page);
    await startAfterPlay(page, remote, `/?${query}`);
    await page.waitForTimeout(2_000);
    expect((await shownAlert(page)).id).toBe('');
    expect(await tipsShown(page)).toEqual(['welcome']);
  });

  await test.step('a profile that has not seen it again: "Show me" on the first card opens Phone remote', async () => {
    await restartWith(page, { tipsShown: [] }, `/?${query}`);
    await remote.expectFocus('player/actions/1', 20_000);
    await remote.press('BACK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-welcome');
    expect((await shownAlert(page)).title).toBe('Welcome to Lablo (1 of 3)');
    await remote.press('OK');
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^phone-remote\//);
    expect((await shownAlert(page)).id).toBe('');
  });

  await test.step('the Guide key closes the player onto the guide: no card there, nor on the list; the next close onto the list: card 1; "Next" twice: card 3, whose "Show me" opens Profiles', async () => {
    await restartWith(page, { tipsShown: [] }, `/?${query}`);
    await remote.expectFocus('player/actions/1', 20_000);
    await remote.go('GUIDE', 'guide/grid/0');
    await page.waitForTimeout(1_500);
    expect((await shownAlert(page)).id).toBe('');
    await remote.go('GUIDE', 'live/channels/0');
    await page.waitForTimeout(1_500);
    expect((await shownAlert(page)).id).toBe('');
    await remote.go('OK', 'player/actions/1');
    await remote.press('BACK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-welcome');
    expect((await shownAlert(page)).title).toBe('Welcome to Lablo (1 of 3)');
    for (const n of [2, 3]) {
      await remote.press('RIGHT');
      await remote.press('OK');
      await expect.poll(() => shownAlert(page).then((shown) => shown.title)).toBe(`Welcome to Lablo (${n} of 3)`);
    }
    expect(await shownAlert(page)).toEqual(tourCard(3, 'A profile for each person, children included.'));
    await remote.press('OK');
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^viewer-list\//);
    expect((await shownAlert(page)).id).toBe('');
    expect(await tipsShown(page)).toEqual(['welcome']);
  });

  await test.step('"Show me" on card 2 opens My teams', async () => {
    await restartWith(page, { tipsShown: [] }, `/?${query}`);
    await remote.expectFocus('player/actions/1', 20_000);
    await remote.press('BACK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-welcome');
    await remote.press('RIGHT');
    await remote.press('OK');
    await expect.poll(() => shownAlert(page).then((shown) => shown.title)).toBe('Welcome to Lablo (2 of 3)');
    await remote.press('OK');
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^follows\//);
    expect((await shownAlert(page)).id).toBe('');
  });
  expect(errors).toEqual([]);
});

test(`the welcome tour on an Arabic TV (step 96j5): its second card is prayer times; "Show me" makes the prayer offer at once, and both are written`, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=ar-SA&tour=on';
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
  await playOnce(page, remote);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-welcome');
  expect((await shownAlert(page)).labels).toEqual(['أرني', 'التالي', 'تخطٍّ']);
  // "Next" is the second button: on its left in Arabic.
  await remote.press('LEFT');
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.title)).toBe('مرحبًا بك في لابلو (2 من 3)');
  expect(await shownAlert(page)).toEqual({
    id: 'tip-welcome',
    title: 'مرحبًا بك في لابلو (2 من 3)',
    message: 'مواقيت الصلاة وتنبيه عند كل صلاة، لمدينتك.',
    labels: ['أرني', 'التالي', 'تخطٍّ'],
    focused: 0,
  });
  await page.screenshot({ path: path.join(SHOTS, 'tips-welcome-2-ar.png'), animations: 'disabled' });
  // "Show me": the offer's card (no country: "Choose your city"), with no wait for a start; the offer is written too.
  await remote.press('OK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-prayer-offer');
  expect((await shownAlert(page)).labels).toEqual(['اختر مدينتك', 'ليس الآن']);
  await expect.poll(() => tipsShown(page)).toEqual(['welcome', 'prayer-offer']);
  await remote.press('BACK');
  await expect.poll(() => shownAlert(page).then((shown) => shown.id)).toBe('');
  expect(await profileField(page, 'prayer')).toBeNull();
  // The next start: neither the tour nor the offer.
  await appIdle(page);
  await startAfterPlay(page, remote, `/?${query}`);
  await page.waitForTimeout(2_000);
  expect((await shownAlert(page)).id).toBe('');
  expect(errors).toEqual([]);
});
