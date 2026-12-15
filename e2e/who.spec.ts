import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { catalog, ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { chips, pad, typePin } from './parental-steps';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

/**
 * "Who's watching?" at the start (RELAY step 81c2), on the mock's panel, in en-US and ar-SA.
 *
 * Checked: one viewer starts on the live screen with nothing asked; three viewers (the main one,
 * an adult with a favourite of its own, a kids viewer) ask, the focus on the viewer stored, the
 * tiles' names, "Viewer 3" for one with no name and "Kids", every word in its box; Back starts as
 * the viewer stored (no favourites); the adult picked starts with its favourites and, on Home, its
 * own channels played last (main's own read), and the next start's focus is on it; the kids viewer
 * is free from an adult; leaving it for the main one asks the PIN: Back on the pad comes back to
 * the tiles, a wrong PIN stays on the pad, the right one starts as the main viewer; with "Larger
 * text" the picker has it, every word in its box; startup.js not loaded starts as the viewer
 * stored; a profile with viewers and no source goes to onboarding with nothing asked.
 *
 * That household has "Ask the PIN for adult profiles" off (step 96u), as every start was before.
 * The second test has it on, the default: each way into an adult's start asks the PIN or stays.
 * The third is "Forgot your PIN?" under the tiles (step 96u3), from a kids viewer's session: the
 * panel's login, a new PIN, the old one wrong; with no login on the TV, what the dialog says, and
 * an adult's start with no PIN once nothing can play.
 * The fourth is "+ Add" (step 96v), with "Larger text": a name, the new tile with the focus on it, OK
 * starts as them; with a kids viewer and a PIN, the PIN first; no "+ Add" beside five viewers.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const PIN = '2468';
const FIRST = ordered[0]!;
const KEY = `x:s1:live:${FIRST.id}`;
const OPEN_GROUP = catalog.liveCategories.find((c) => c.id === FIRST.categoryId)!.name;

/** A channel played last as the profile keeps it (`channels`, step 28b2), from "All channels". */
const played = (at: number) => ({ item: { key: `x:s1:live:${ordered[at]!.id}`, src: 's1', kind: 'live', name: ordered[at]!.name, url: '' }, number: at + 1, category: null, index: at, started: 1 });

/** The main viewer, an adult with one favourite in its list and a channel played last of its own, and a kids viewer with no name. */
const VIEWERS = [
  { id: 'main', name: null, colour: 0, kind: 'adult' },
  {
    id: 'zed',
    name: 'Zed',
    colour: 4,
    kind: 'adult',
    data: {
      favourites: [{ key: KEY, src: 's1', kind: 'live', normName: FIRST.name.toLowerCase(), added: 1, missingSince: null }],
      favouriteLists: [{ id: 'f1', name: null, keys: [KEY] }],
      progress: {},
      shows: {},
      channels: [played(1)],
    },
  },
  { id: 'kid', name: null, colour: 1, kind: 'kids', kids: { lists: [], groups: [{ src: 's1', kind: 'live', name: OPEN_GROUP }] } },
];

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace('http://', '');
});

test.afterAll(async () => {
  await app.close();
});

/** Who's watching on this TV: the `kv` record (`null`: none, the main viewer). */
function storedViewer(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      new Promise<string | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('kv').objectStore('kv').get('viewer');
          req.onsuccess = () => {
            db.close();
            resolve((req.result as string | undefined) ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** Arabic-Indic digits as ASCII ones. */
const ascii = (text: string): string => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));

/** The tiles as drawn: `id name [kids]`, with ASCII digits. */
function tiles(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid=who] .who__tile')
    .evaluateAll((all) => all.map((tile) => `${tile.getAttribute('data-viewer')} ${tile.querySelector('.who__name')?.textContent ?? ''}${tile.querySelector('.who__kids') === null ? '' : ` [${tile.querySelector('.who__kids')!.textContent ?? ''}]`}`))
    .then((all) => all.map((t) => ascii(stripIsolates(t))));
}

async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
}

/** Home by the live header's fourth button, from the channels' first row: the names on its "Recent channels". */
async function recentOnHome(page: Page, remote: RemoteDriver, forward: 'LEFT' | 'RIGHT'): Promise<string[]> {
  // (The rows first: they take the focus when they arrive, from the header too.)
  await remote.expectFocus('live/channels/0', 20_000);
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 3; i += 1) await remote.go(forward, `live/header/${i}`);
  await remote.press('OK');
  await settled(page.getByTestId('home-screen'));
  const names = page.locator('[data-testid=home-channels] .z-tile__title');
  await expect(names.first()).toBeVisible();
  return (await names.allTextContents()).map(stripIsolates);
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const ar = tag === 'ar';
  const words = ar ? AR : ENGLISH;
  /** Towards the next tile: LEFT in Arabic, whose row runs right to left. */
  const next = ar ? 'LEFT' : 'RIGHT';
  const back = ar ? 'RIGHT' : 'LEFT';

  test(`asks who's watching at each start when the TV has more than one viewer (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    await test.step('one viewer: the start asks nothing', async () => {
      await page.goto(`/?locale=${locale}`);
      await onLive(page, remote);
      await expect(page.getByTestId('who')).toHaveCount(0);
    });

    await test.step('three viewers ask, the focus on the viewer stored, every word in its box', async () => {
      await restartWith(page, { viewers: VIEWERS, parental: { ...pinFields(PIN), adults: false }, channels: [played(2)] }, `/?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      const who = page.getByTestId('who');
      await expect(who).toHaveAttribute('data-language', tag);
      await expect(page.locator('html')).toHaveAttribute('dir', ar ? 'rtl' : 'ltr');
      await expect(page.getByTestId('who-title')).toHaveText(words['viewers.pickTitle']);
      const viewer = (n: number): string => words['viewers.defaultName'].replace('{n}', String(n));
      expect(await tiles(page)).toEqual([`main ${viewer(1)}`, 'zed Zed', `kid ${viewer(3)} [${words['viewers.kids']}]`, `null ${words['viewers.addTile']}`]);
      // The row runs in the language's direction: the second tile after the first.
      const first = (await page.getByTestId('who-0').boundingBox())!;
      const second = (await page.getByTestId('who-1').boundingBox())!;
      expect(ar ? second.x < first.x : second.x > first.x).toBe(true);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-${tag}.png`), animations: 'disabled' });
    });

    await test.step('Back starts as the viewer stored: no favourites of its own', async () => {
      await remote.press('BACK');
      await onLive(page, remote);
      expect(await chips(page)).not.toContain(words['category.favourites']);
      expect(await storedViewer(page)).toBeNull();
    });

    await test.step("a pick starts with that viewer's data, and the next start's focus is on it", async () => {
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await remote.go(next, 'who/viewers/1');
      await remote.press('OK');
      await onLive(page, remote);
      expect(await chips(page)).toContain(words['category.favourites']);
      expect(await storedViewer(page)).toBe('zed');
      // What main reads from the profile itself is the picked viewer's too: Home's "Recent channels".
      const recent = await recentOnHome(page, remote, next);
      expect(recent).toContain(ordered[1]!.name);
      expect(recent).not.toContain(ordered[2]!.name);
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('who/viewers/1', 20_000);
    });

    await test.step('the kids viewer is free from an adult', async () => {
      await remote.go(next, 'who/viewers/2');
      await remote.press('OK');
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe('kid');
      expect(await chips(page)).not.toContain(words['category.favourites']);
    });

    await test.step('leaving it for the main viewer asks the PIN: Back, a wrong one, then the right one', async () => {
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('who/viewers/2', 20_000);
      await remote.go(back, 'who/viewers/1');
      await remote.go(back, 'who/viewers/0');
      await remote.go('OK', 'pin/pad/0');
      expect(await pad(page)).toEqual({ purpose: 'check', typed: '0', problem: '' });
      await expect(page.getByTestId('pin-dialog').locator('.z-dialog__title')).toHaveText(words['parental.padTitle']);
      expect(await misfits(page)).toEqual([]);
      await remote.go('BACK', 'who/viewers/0');
      expect(await storedViewer(page)).toBe('kid');
      await remote.go('OK', 'pin/pad/0');
      await typePin(remote, '1357');
      await expect.poll(() => pad(page)).toEqual({ purpose: 'check', typed: '0', problem: 'wrong' });
      expect(await storedViewer(page)).toBe('kid');
      await typePin(remote, PIN);
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe('main');
    });

    await test.step('with "Larger text" the picker has it, every word in its box', async () => {
      await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-large-${tag}.png`), animations: 'disabled' });
      await remote.go(next, 'who/viewers/1');
      await remote.go(next, 'who/viewers/2');
      await remote.press('OK');
      await onLive(page, remote);
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('who/viewers/2', 20_000);
      await remote.go(back, 'who/viewers/1');
      await remote.go('OK', 'pin/pad/0');
      expect(await misfits(page)).toEqual([]);
    });

    await test.step('startup.js not loaded: the start goes on as the viewer stored', async () => {
      let asked = 0;
      await page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (route) => {
        asked += 1;
        return route.abort();
      });
      await page.goto(`/?locale=${locale}`);
      await onLive(page, remote);
      expect(asked).toBe(1);
      await expect(page.getByTestId('who')).toHaveCount(0);
      expect(await storedViewer(page)).toBe('kid');
    });

    await test.step('viewers but no source: onboarding, nothing asked', async () => {
      await page.unrouteAll();
      await restartWith(page, { sources: [] }, `/?locale=${locale}`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^(language|disclaimer|consent|source)\//);
      await expect(page.getByTestId('who')).toHaveCount(0);
    });

    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}

test('asks the PIN for every adult once the TV has a kids profile (RELAY step 96u)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const HOME = '/?locale=en-US';
  const favourites = ENGLISH['category.favourites'];
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);

  await test.step('OK on the parent who watched last asks; Back never starts as them', async () => {
    await restartWith(page, { viewers: VIEWERS, parental: pinFields(PIN) }, HOME);
    await remote.expectFocus('who/viewers/0', 20_000);
    await remote.go('OK', 'pin/pad/0');
    expect(await pad(page)).toEqual({ purpose: 'check', typed: '0', problem: '' });
    await typePin(remote, '1357');
    await expect.poll(() => pad(page)).toEqual({ purpose: 'check', typed: '0', problem: 'wrong' });
    await remote.go('BACK', 'who/viewers/0');
    await remote.press('BACK');
    // Still on the tiles, with the keys working.
    await remote.go('RIGHT', 'who/viewers/1');
    await expect(page.getByTestId('live')).toHaveCount(0);
  });

  await test.step('another adult asks too, and starts with the right PIN', async () => {
    await remote.go('OK', 'pin/pad/0');
    await typePin(remote, PIN);
    await onLive(page, remote);
    expect(await storedViewer(page)).toBe('zed');
    expect(await chips(page)).toContain(favourites);
  });

  await test.step('startup.js not loaded: the start is the kids profile, never the adult stored', async () => {
    await page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (route) => route.abort());
    await page.goto(HOME);
    await onLive(page, remote);
    expect(await storedViewer(page)).toBe('kid');
    // A kids start: its one allowed group, and no door to Settings.
    expect(await chips(page)).not.toContain(favourites);
    await expect(page.getByTestId('live-settings')).toHaveCount(0);
    await page.unrouteAll();
  });

  await test.step('Back starts as a kids profile stored, and its own tile is free', async () => {
    await page.goto(HOME);
    await remote.expectFocus('who/viewers/2', 20_000);
    await remote.press('BACK');
    await onLive(page, remote);
    expect(await storedViewer(page)).toBe('kid');
    await page.goto(HOME);
    await remote.expectFocus('who/viewers/2', 20_000);
    await remote.press('OK');
    await onLive(page, remote);
  });

  await test.step("a start an adult's session made itself asks nothing, and the next one asks again", async () => {
    await page.goto(HOME);
    await remote.expectFocus('who/viewers/2', 20_000);
    await remote.go('LEFT', 'who/viewers/1');
    await remote.go('OK', 'pin/pad/0');
    await typePin(remote, PIN);
    await onLive(page, remote);
    await page.goto(`${HOME}&chosen=1`);
    await remote.expectFocus('who/viewers/1', 20_000);
    await remote.press('OK');
    await onLive(page, remote);
    await page.goto(HOME);
    await remote.expectFocus('who/viewers/1', 20_000);
    await remote.go('OK', 'pin/pad/0');
  });

  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

/** OK on the focused field of the login check's form, `value` typed over what it held, OK again. */
async function typeLogin(remote: RemoteDriver, field: string, value: string): Promise<void> {
  const root = remote.page.getByTestId('pin-check-screen');
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', `source-login-${field}`);
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.type(value);
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', '');
}

/** No catalog on the TV, as after the app is installed again (from the gallery: nothing has the database in use). */
function dropCatalogs(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('sources_meta', 'readwrite');
          tx.objectStore('sources_meta').clear();
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

for (const { locale, words, forward, back } of [
  { locale: 'en-US', words: ENGLISH, forward: 'RIGHT', back: 'LEFT' },
  { locale: 'ar-SA', words: AR, forward: 'LEFT', back: 'RIGHT' },
] as const) {
  test(`gives a parent who forgot the PIN a new one under "Who's watching?" (RELAY step 96u3, ${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const HOME = `/?locale=${locale}`;
    const NEW_PIN = '9753';
    const text = async (id: string): Promise<string> => stripIsolates((await page.getByTestId(id).first().textContent()) ?? '');
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const player = { options: { largeText: 'on' } };

    await test.step('the kids viewer watched last: the button is under the tiles', async () => {
      await restartWith(page, { viewers: VIEWERS, parental: pinFields(PIN), player }, HOME);
      await remote.expectFocus('who/viewers/0', 20_000);
      await remote.go(forward, 'who/viewers/1');
      await remote.go(forward, 'who/viewers/2');
      await remote.press('OK');
      await onLive(page, remote);
      await page.goto(HOME);
      await remote.expectFocus('who/viewers/2', 20_000);
      await remote.go('DOWN', 'who/forgot/0');
      expect(await text('who-forgot')).toBe(words['parental.forgot']);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-forgot-${locale}.png`), animations: 'disabled' });
    });

    await test.step("settings.js doesn't load: the picker says so, Back goes to the tiles", async () => {
      await page.route(/\/src\/settings\/settings\.ts(\?.*)?$/, (route) => route.abort());
      await remote.press('OK');
      await expect(page.getByTestId('lazy-loading-failed')).toContainText(words['lazy.failed']);
      await expect(page.getByTestId('lazy-loading')).toHaveAttribute('data-screen', 'pin-check-loading');
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-forgot-failed-${locale}.png`), animations: 'disabled' });
      await remote.go('BACK', 'who/forgot/0');
      await page.unrouteAll();
    });

    await test.step("another login is refused, the phone is offered, Back goes to the tiles", async () => {
      await remote.go('OK', 'pin-check/actions/0');
      expect(await text('source-login-save')).toBe(words['pinCheck.check']);
      expect(await misfits(page)).toEqual([]);
      await remote.press('OK');
      await expect.poll(() => remote.focusPath()).toMatch(/^pair\//);
      await expect(page.getByTestId('pair-title')).toBeVisible();
      await remote.go('BACK', 'pin-check/actions/0');
      await remote.go('BACK', 'who/forgot/0');
      await remote.go('OK', 'pin-check/actions/0');
      await remote.go('UP', 'pin-check/fields/1');
      await typeLogin(remote, 'username', U);
      await remote.expectFocus('pin-check/fields/2');
      await typeLogin(remote, 'password', 'wrong');
      await remote.expectFocus('pin-check/actions/1');
      await remote.go('OK', 'pin-check/fields/1');
      expect(await text('source-login-mismatch')).toBe(words['pinCheck.mismatch']);
      await page.screenshot({ path: path.join(SHOTS, `who-forgot-form-${locale}.png`), animations: 'disabled' });
    });

    await test.step("the panel's login: a new PIN, then the tiles again", async () => {
      await remote.go('DOWN', 'pin-check/fields/2');
      await typeLogin(remote, 'password', P);
      await remote.expectFocus('pin-check/actions/1');
      await remote.go('OK', 'pin/pad/0');
      expect((await pad(page)).purpose).toBe('set');
      await typePin(remote, NEW_PIN);
      await expect.poll(async () => (await pad(page)).purpose).toBe('again');
      await typePin(remote, NEW_PIN);
      await remote.expectFocus('who/viewers/2');
      expect(await text('who-pin-changed')).toBe(words['parental.changed']);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-forgot-changed-${locale}.png`), animations: 'disabled' });
    });

    await test.step('the old PIN is wrong now; the new one starts the parent', async () => {
      await remote.go(back, 'who/viewers/1');
      await remote.go('OK', 'pin/pad/0');
      await typePin(remote, PIN);
      await expect.poll(async () => (await pad(page)).problem).toBe('wrong');
      await typePin(remote, NEW_PIN);
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe('zed');
    });

    await test.step('no source keeps its login: the dialog says the way out', async () => {
      const sources = [{ id: 's1', type: 'xtream', name: 'Panel', account: null, base: `http://${host}`, added: 1 }];
      await restartWith(page, { sources }, HOME);
      await remote.expectFocus('who/viewers/1', 20_000);
      await remote.go('DOWN', 'who/forgot/0');
      await remote.go('OK', 'pin-none/buttons/0');
      expect(await text('pin-none')).toContain(words['pinCheck.noneStart']);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-forgot-none-${locale}.png`), animations: 'disabled' });
      await remote.go('OK', 'who/forgot/0');
      // A catalog is stored, so the PIN still holds an adult's start.
      await remote.go('UP', 'who/viewers/1');
      await remote.go('OK', 'pin/pad/0');
    });

    await test.step('and no catalog either: nothing can play, an adult starts with no PIN', async () => {
      await page.goto('/?screen=gallery');
      await dropCatalogs(page);
      await page.goto(HOME);
      await remote.expectFocus('who/viewers/1', 20_000);
      await remote.press('OK');
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).not.toMatch(/^(who|pin)\//);
      await expect(page.getByTestId('who')).toHaveCount(0);
    });
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}

for (const { locale, tag, words, forward } of [
  { locale: 'en-US', tag: 'en', words: ENGLISH, forward: 'RIGHT' },
  { locale: 'ar-SA', tag: 'ar', words: AR, forward: 'LEFT' },
] as const) {
  test(`adds a profile from "Who's watching?" (RELAY step 96v, ${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const HOME = `/?locale=${locale}`;
    const player = { options: { largeText: 'on' } };
    const add = `null ${words['viewers.addTile']}`;
    const names = async (): Promise<string[]> => (await tiles(page)).map((tile) => tile.slice(tile.indexOf(' ') + 1));
    const shoot = (name: string) => page.screenshot({ path: path.join(SHOTS, `${name}-${tag}.png`), animations: 'disabled' });

    /** On the name form: `name` typed (`''`: left empty), then Save. */
    async function typeName(name: string): Promise<void> {
      await remote.expectFocus('viewer-name/field/0');
      if (name === '') await remote.go('DOWN', 'viewer-name/actions/0');
      else {
        const field = page.getByTestId('viewer-name-field');
        await remote.press('OK');
        await expect(field).toHaveAttribute('data-editing', 'true');
        await page.keyboard.type(name);
        await remote.press('OK');
        await expect(field).toHaveAttribute('data-editing', 'false');
        await remote.expectFocus('viewer-name/actions/0');
      }
      await remote.press('OK');
    }

    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    await test.step('with no kids viewer: the name form at once; Back goes to the tiles', async () => {
      await restartWith(page, { viewers: [VIEWERS[0], { id: 'ann', name: 'Ann', colour: 1, kind: 'adult' }], player }, HOME);
      await remote.expectFocus('who/viewers/0', 20_000);
      await remote.go(forward, 'who/viewers/1');
      await remote.go(forward, 'who/viewers/2');
      expect((await tiles(page))[2]).toBe(add);
      await expect(page.getByTestId('who-add')).toHaveAttribute('data-state', 'focused');
      // The "+" reads on its circle with the focus on it: the fill's colour on its dark muted one.
      const plus = page.getByTestId('who-add').locator('.who__circle');
      await expect(plus).toHaveCSS('color', 'rgb(63, 208, 194)');
      await expect(plus).toHaveCSS('background-color', 'rgb(18, 69, 64)');
      expect(await misfits(page)).toEqual([]);
      await shoot('who-add');
      await remote.go('OK', 'viewer-name/field/0');
      await expect(page.getByTestId('pin')).toHaveCount(0);
      await expect(page.getByTestId('viewer-name').locator('.z-dialog__title')).toHaveText(words['viewers.add']);
      // Left empty it is "Profile 3", by its place.
      await expect(page.getByTestId('viewer-name')).toContainText(words['viewers.defaultName'].replace('{n}', '3'));
      expect(await misfits(page)).toEqual([]);
      await shoot('who-add-name');
      await remote.go('BACK', 'who/viewers/2');
      expect(await tiles(page)).toHaveLength(3);
    });

    await test.step('"Zed" typed: the new tile has the focus, and OK starts as them', async () => {
      await remote.press('OK');
      await typeName('Zed');
      await remote.expectFocus('who/viewers/2');
      await expect.poll(names).toEqual([words['viewers.defaultName'].replace('{n}', '1'), 'Ann', 'Zed', words['viewers.addTile']]);
      const id = await page.getByTestId('who-2').getAttribute('data-viewer');
      expect(await misfits(page)).toEqual([]);
      await shoot('who-added');
      await remote.press('OK');
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe(id);
      // Kept, and watching: the next start's focus is on them.
      await page.goto(HOME);
      await remote.expectFocus('who/viewers/2', 20_000);
      expect((await names())[2]).toBe('Zed');
    });

    await test.step('with a kids viewer and a PIN: the PIN first, the switch off or on; Back and a wrong one add nothing', async () => {
      await restartWith(page, { viewers: VIEWERS, parental: { ...pinFields(PIN), adults: false } }, HOME);
      await remote.expectFocus('who/viewers/0', 20_000);
      for (let i = 1; i <= 3; i += 1) await remote.go(forward, `who/viewers/${i}`);
      await remote.go('OK', 'pin/pad/0');
      await remote.go('BACK', 'who/viewers/3');
      await remote.go('OK', 'pin/pad/0');
      await typePin(remote, '1357');
      await expect.poll(() => pad(page)).toEqual({ purpose: 'check', typed: '0', problem: 'wrong' });
      await typePin(remote, PIN);
      await typeName('Nora');
      await remote.expectFocus('who/viewers/3');
      await expect.poll(async () => (await names()).slice(3)).toEqual(['Nora', words['viewers.addTile']]);
      await restartWith(page, { parental: pinFields(PIN) }, HOME);
      await remote.expectFocus('who/viewers/0', 20_000);
      for (let i = 1; i <= 4; i += 1) await remote.go(forward, `who/viewers/${i}`);
      await remote.go('OK', 'pin/pad/0');
      await typePin(remote, PIN);
      // (No name: "Profile 5", by its place.)
      await typeName('');
      await remote.expectFocus('who/viewers/4');
    });

    await test.step('five viewers: no "+ Add", every word in its box; the new adult\'s start asks the PIN', async () => {
      await expect(page.getByTestId('who-add')).toHaveCount(0);
      expect(await names()).toHaveLength(5);
      expect((await names())[4]).toBe(words['viewers.defaultName'].replace('{n}', '5'));
      expect(await misfits(page)).toEqual([]);
      await shoot('who-five');
      const id = await page.getByTestId('who-4').getAttribute('data-viewer');
      await remote.go('OK', 'pin/pad/0');
      await typePin(remote, PIN);
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe(id);
    });

    expect(errors).toEqual([]);
  });
}
