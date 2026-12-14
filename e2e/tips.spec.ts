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
import { settingsRow } from './settings-rows';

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

/** The `tip` events the config server's telemetry stand-in got from post `from` on. */
function tipEvents(from: number): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const post of config.telemetry.posts.slice(from)) {
    const batch = JSON.parse(post) as { events: Record<string, unknown>[] };
    for (const event of batch.events) if (event['kind'] === 'tip') out.push(event);
  }
  return out;
}
