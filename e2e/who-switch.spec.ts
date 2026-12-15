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
import { chips, setHidden, toLastEntry, typePin } from './parental-steps';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_SHOWN, openSettings, shownSettingsRows, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * Switching viewer (RELAY step 81c3) on the mock's panel, in en-US and ar-SA.
 *
 * Checked: one viewer (no list, or a list of one) has no "Who's watching?" in the live header (its
 * end is "Settings") nor in Settings; with two viewers, after a restore, "Welcome back" then the
 * picker; the header ends with the button, its seven buttons narrower than the six were, every
 * word in its box; OK on it starts the app again on the plain address (no
 * "Welcome back" again), the picker asks with the focus on the viewer stored, and Zed picked
 * starts with Zed's favourites; Settings' last row "Who's watching?" starts again too, and Back on
 * the picker keeps Zed; with "Larger text" the header and the row keep every word in its box.
 * The button, on the live screen and on Home, is the circle of the viewer watching as the picker
 * drew it (step 96u2): the main one's, then Zed's.
 * Parental's start again after a restore (Back on the pad that asks when the app comes back) goes
 * to the plain address too: no "Welcome back" again.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const PIN = '2468';
const FIRST = ordered[0]!;
const KEY = `x:s1:live:${FIRST.id}`;
/** The rail's groups by default: every one with channels but the adult one, locked. */
const GROUPS = catalog.liveCategories.filter((c) => catalog.live.some((ch) => ch.categoryId === c.id && !ch.adult)).map((c) => c.name);

/** The main viewer, and Zed with one favourite of its own. */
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
      channels: [],
    },
  },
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

/** Marks this page, so a start again (a new page) can be told from the same page. */
function mark(page: Page): Promise<void> {
  return page.evaluate(() => {
    (window as { marked?: boolean }).marked = true;
  });
}

/** Whether the page is still the marked one (`true` while it navigates away). */
function marked(page: Page): Promise<boolean> {
  return page.evaluate(() => (window as { marked?: boolean }).marked === true).catch(() => true);
}

/** The app started again: a new page, on the plain address. */
async function startedAgain(page: Page, search: string): Promise<void> {
  await expect.poll(() => marked(page), { timeout: 20_000 }).toBe(false);
  expect(new URL(page.url()).search).toBe(search);
}

/** The live header's buttons' width. */
function headerWidth(page: Page): Promise<number> {
  return page.locator('.live__end').evaluate((end) => end.getBoundingClientRect().width);
}

/** A viewer's circle as drawn: its mark, its colours and its size. */
function circle(page: Page, within: string): Promise<{ mark: string; background: string; colour: string; round: boolean }> {
  return page.locator(within).evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return { mark: el.textContent ?? '', background: style.backgroundColor, colour: style.color, round: box.width === box.height && style.borderTopLeftRadius === '50%' };
  });
}

async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const ar = tag === 'ar';
  const words = ar ? AR : ENGLISH;
  /** Towards the reading end: LEFT in Arabic. */
  const next = ar ? 'LEFT' : 'RIGHT';

  /** From the first row of the settings just opened: DOWN to "Who's watching?", the row under "Profiles" (step 96d; Licence hidden). */
  async function toViewersRow(page: Page, remote: RemoteDriver): Promise<void> {
    await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_SHOWN.length + 1));
    const rows = await shownSettingsRows(remote);
    expect(rows.indexOf('viewers')).toBe(rows.indexOf('viewerList') + 1);
    await toSettingsRow(remote, 'viewers');
    await expect(page.getByTestId('settings-viewers')).toHaveAttribute('data-state', 'focused');
  }

  test(`switches viewer from the live header and from Settings by starting again (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    let six = 0;
    await test.step('one viewer: no "Who’s watching?" in the header nor in Settings', async () => {
      await expect(page.getByTestId('live-who')).toHaveCount(0);
      six = await headerWidth(page);
      // A list with one viewer in it: no picker, no button.
      await restartWith(page, { viewers: [VIEWERS[0]] }, `/?locale=${locale}`);
      await onLive(page, remote);
      await expect(page.getByTestId('who')).toHaveCount(0);
      await expect(page.getByTestId('live-who')).toHaveCount(0);
      await openSettings(remote, next);
      await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_SHOWN.length));
      await remote.go('BACK', 'live/header/5');
      await remote.press(next);
      await remote.expectFocus('live/header/5');
      await remote.go('DOWN', 'live/channels/0');
    });

    await test.step('two viewers after a restore: "Welcome back", then the picker; the header ends with the button, every word in its box', async () => {
      await restartWith(page, { viewers: VIEWERS }, `/?restored=1&locale=${locale}`);
      await expect(page.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome');
      await remote.press('OK');
      await remote.expectFocus('who/viewers/0', 20_000);
      const tile = await circle(page, '[data-testid=who-0] .who__circle');
      await remote.press('OK');
      await onLive(page, remote);
      expect(tile.round).toBe(true);
      await expect.poll(() => circle(page, '[data-testid=live-who] .live__viewer')).toEqual(tile);
      // (The viewer stored, the main one, ends the picker at once: nothing written.)
      expect(await storedViewer(page)).toBeNull();
      expect(await chips(page)).not.toContain(words['category.favourites']);
      const who = page.getByTestId('live-who');
      await expect(who).toHaveAttribute('aria-label', words['viewers.switch']);
      // Last in reading order: after "Settings".
      const gear = (await page.getByTestId('live-settings').boundingBox())!;
      const person = (await who.boundingBox())!;
      expect(ar ? person.x < gear.x : person.x > gear.x).toBe(true);
      // The seven buttons sit closer: they take less room than the six did, so whatever fitted beside them still does.
      expect(await headerWidth(page)).toBeLessThan(six);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-header-${tag}.png`), animations: 'disabled' });
    });

    await test.step('OK on it starts the app again on the plain address: the picker asks, and Zed picked starts as Zed', async () => {
      await remote.go('UP', 'live/header/0');
      for (let i = 1; i <= 6; i += 1) await remote.go(next, `live/header/${i}`);
      await expect(page.getByTestId('live-who')).toHaveAttribute('data-state', 'focused');
      await mark(page);
      await remote.press('OK');
      await startedAgain(page, `?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await expect(page.getByTestId('backup-start')).toHaveCount(0);
      await remote.go(next, 'who/viewers/1');
      const tile = await circle(page, '[data-testid=who-1] .who__circle');
      await remote.press('OK');
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe('zed');
      expect(await chips(page)).toContain(words['category.favourites']);
      await expect(page.getByTestId('live-who')).toHaveCount(1);
      expect(tile.mark).toBe('Z');
      await expect.poll(() => circle(page, '[data-testid=live-who] .live__viewer')).toEqual(tile);
      await page.screenshot({ path: path.join(SHOTS, `who-header-zed-${tag}.png`), animations: 'disabled' });
      // Home's header has it too.
      await remote.go('UP', 'live/header/0');
      for (let i = 1; i <= 3; i += 1) await remote.go(next, `live/header/${i}`);
      await remote.press('OK');
      await expect.poll(() => remote.focusPath()).toMatch(/^home\//);
      expect(await circle(page, '[data-testid=home-who] .live__viewer')).toEqual(tile);
      await remote.go('BACK', 'live/header/3');
      await remote.go('DOWN', 'live/channels/0');
    });

    await test.step('Settings has "Who’s watching?" under "Profiles", every word in its box: OK starts again, Back on the picker keeps Zed', async () => {
      await openSettings(remote, next);
      await toViewersRow(page, remote);
      expect(stripIsolates((await page.getByTestId('settings-viewers').textContent()) ?? '')).toBe(`${words['viewers.switch']}${words['settings.viewersHint']}`);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-settings-${tag}.png`), animations: 'disabled' });
      await mark(page);
      await remote.press('OK');
      await startedAgain(page, `?locale=${locale}`);
      await remote.expectFocus('who/viewers/1', 20_000);
      await remote.press('BACK');
      await onLive(page, remote);
      expect(await storedViewer(page)).toBe('zed');
      expect(await chips(page)).toContain(words['category.favourites']);
    });

    await test.step('with "Larger text" the header and the row keep every word in its box', async () => {
      await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?locale=${locale}`);
      await remote.expectFocus('who/viewers/1', 20_000);
      await remote.press('OK');
      await onLive(page, remote);
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await expect(page.getByTestId('live-who')).toHaveCount(1);
      await page.screenshot({ path: path.join(SHOTS, `who-header-large-${tag}.png`), animations: 'disabled' });
      expect(await misfits(page)).toEqual([]);
      await openSettings(remote, next);
      await toViewersRow(page, remote);
      expect(await misfits(page)).toEqual([]);
    });

    expect(errors).toEqual([]);
  });
}

test('parental’s start again after a restore goes to the plain address: no "Welcome back" again (step 81c3)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  await restartWith(page, { parental: pinFields(PIN) }, '/?restored=1&locale=en-US');
  await expect(page.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome');
  await remote.press('OK');
  await onLive(page, remote);
  // "Locked groups", the rail's last entry: the PIN unlocks the session.
  await toLastEntry(remote, false, GROUPS.length + 2);
  await remote.go('OK', 'pin/pad/0');
  await typePin(remote, PIN);
  await remote.expectFocus(`live/rail/${GROUPS.length + 1}`);
  // Hidden and shown, the pad asks; Back on it starts the app again, locked.
  await setHidden(page, true);
  await setHidden(page, false);
  await remote.expectFocus('pin/pad/0');
  await mark(page);
  await remote.press('BACK');
  await startedAgain(page, '?locale=en-US');
  await onLive(page, remote);
  await expect(page.getByTestId('backup-start')).toHaveCount(0);
  expect(errors).toEqual([]);
});
