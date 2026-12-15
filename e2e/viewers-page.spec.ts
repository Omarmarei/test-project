import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { catalog, rows } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { chips, pad, typePin } from './parental-steps';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { fromSettingsRow, goSettingsRow, openSettings, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * Settings › "Viewers" (RELAY step 81d1) on the mock's panel, in en-US and ar-SA.
 *
 * Checked: the row after "Parental control" opens the page (startup.js) with the main viewer,
 * "Main viewer · Watching now", and "Add a viewer"; a viewer added by name takes the first colour
 * free; rename and colour from its menu; Back starts the app again on the plain address now that
 * the TV has two viewers, and the picker asks; Remove (after its question) and Back start again
 * with one viewer: no picker, no header button. "Set as kids" with no PIN set asks the source's
 * login first (step 81i: Back on it changes nothing), then a new PIN, and "Set as adult" asks the
 * PIN (step 81d2a). A kids viewer's
 * "What they can watch" asks the PIN, then lists its own list and every group but the adult one
 * (live, movies, series); a list and a group allowed, the kids viewer picked sees that group alone
 * and the list's channel from another group (step 81d2b). With "Larger text", the page, each
 * dialog and the allow-list (at once with no PIN set) keep every word in its box, as without.
 * "Add a kids profile" in one go (step 96v), with "Larger text": the name, the source's login, a
 * first PIN, a group allowed, then the picker's tile; and Parental control's "Kids profile" there
 * and back, before (on "Add a kids profile") and after (on the kids profile, its rows read again).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/** The allow-list's groups for the mock's panel: live (the adult one left out), movies, series. */
const ADULT = catalog.live.filter((ch) => ch.adult).map((ch) => ch.categoryId);
const GROUPS = [...catalog.liveCategories.filter((c) => ADULT.indexOf(c.id) === -1), ...catalog.vodCategories, ...catalog.seriesCategories].map((c) => c.name);
/** The group allowed ("Kids Test"), and a channel of it; a channel of another group, in the kids viewer's list. */
const KIDS = catalog.liveCategories[2]!;
const KIDS_CHANNEL = catalog.live.find((ch) => ch.categoryId === KIDS.id)!;
const LISTED = catalog.live.find((ch) => ch.categoryId !== KIDS.id && !ch.adult)!;
const LISTED_KEY = `x:s1:live:${LISTED.id}`;

/** A kids viewer with one list of its own ("Favourites", `LISTED` in it), nothing allowed yet. */
const kidWith = (name: string) => ({
  id: 'kid',
  name,
  colour: 5,
  kind: 'kids',
  kids: { lists: [], groups: [] },
  data: {
    favourites: [{ key: LISTED_KEY, src: 's1', kind: 'live', normName: LISTED.name.toLowerCase(), added: 1, missingSince: null }],
    favouriteLists: [{ id: 'k1', name: null, keys: [LISTED_KEY] }],
    progress: {},
    shows: {},
    channels: [],
  },
});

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

async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
}

/** The page settled: read, nothing out. */
async function pageSettled(page: Page, count: number): Promise<void> {
  const root = page.getByTestId('viewers');
  await expect(root).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  await expect(root).toHaveAttribute('data-pending', '0');
  await expect(root).toHaveAttribute('data-count', String(count));
}

/** The allow-list settled: its groups read, nothing out. */
async function allowSettled(page: Page, count: number): Promise<void> {
  const root = page.getByTestId('viewer-allow');
  await expect(root).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  await expect(root).toHaveAttribute('data-pending', '0');
  await expect(root).toHaveAttribute('data-count', String(count));
}

const text = (page: Page, testId: string): Promise<string> => page.getByTestId(testId).innerText();

/** OK on the focused field of the PIN's login check, `value` typed over what it held, OK again. */
async function typeIn(remote: RemoteDriver, root: Locator, field: string, value: string): Promise<void> {
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', `source-login-${field}`);
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.type(value);
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', '');
}

const PIN = '2468';

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const ar = tag === 'ar';
  const words = ar ? AR : ENGLISH;
  /** Towards the reading end: LEFT in Arabic. */
  const next = ar ? 'LEFT' : 'RIGHT';

  /** From the live list: Settings › "Viewers", the page on its first row. */
  async function openViewers(page: Page, remote: RemoteDriver, count: number): Promise<void> {
    await openSettings(remote, next);
    await toSettingsRow(remote, 'viewerList');
    await expect(page.getByTestId('settings-viewerList')).toContainText(words['settings.viewerList']);
    await remote.go('OK', 'viewer-list/rows/0');
    await pageSettled(page, count);
  }

  /** On a viewer's name form: OK on the field, `name` typed over what is there, OK, then Save. */
  async function typeName(page: Page, remote: RemoteDriver, name: string): Promise<void> {
    await remote.press('OK');
    await expect(page.getByTestId('viewers')).toHaveAttribute('data-editing', 'viewer-name-input');
    await page.keyboard.press('Control+A');
    await page.keyboard.type(name);
    await remote.press('OK');
    await expect(page.getByTestId('viewers')).toHaveAttribute('data-editing', '');
    await remote.expectFocus('viewer-name/actions/0');
    await remote.press('OK');
  }

  test(`adds, renames, recolours and removes a viewer, starting again on one ↔ two (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    await test.step('the page: the main viewer, watching, then "Add a viewer"', async () => {
      await openViewers(page, remote, 1);
      expect(await text(page, 'viewers-title')).toBe(words['settings.viewerList']);
      expect(await text(page, 'viewers-intro')).toBe(words['viewers.intro']);
      expect(await text(page, 'viewers-row-0-name')).toContain(words['viewers.me']);
      expect(await text(page, 'viewers-row-0-line')).toBe(`${words['viewers.main']} · ${words['viewers.watching']}`);
      await expect(page.getByTestId('viewers-add')).toContainText(words['viewers.add']);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-page-${tag}.png`), animations: 'disabled' });
    });

    await test.step('"Add a viewer": the name typed, the first colour free', async () => {
      await remote.go('DOWN', 'viewer-list/rows/1');
      await remote.go('OK', 'viewer-name/field/0');
      expect(await text(page, 'viewer-name')).toContain(words['viewers.add']);
      expect(await misfits(page)).toEqual([]);
      await typeName(page, remote, 'Zed');
      await remote.expectFocus('viewer-list/rows/1');
      await pageSettled(page, 2);
      expect(await text(page, 'viewers-row-1-name')).toBe('Zed');
      expect(await text(page, 'viewers-row-1-line')).toBe(words['viewers.adult']);
      await expect(page.getByTestId('viewers-row-1')).toHaveAttribute('data-colour', '1');
    });

    await test.step('its menu: rename, then a colour (the focus starts on its own)', async () => {
      await remote.go('OK', 'viewer-menu/actions/0');
      for (const [action, label] of [['rename', 'viewers.rename'], ['colour', 'viewers.colour'], ['avatar', 'viewers.avatar'], ['kids', 'viewers.makeKids'], ['remove', 'viewers.remove']] as const) await expect(page.getByTestId(`viewer-menu-${action}`)).toContainText(words[label]);
      expect(await misfits(page)).toEqual([]);
      await remote.go('OK', 'viewer-name/field/0');
      await expect(page.locator('#viewer-name-input')).toHaveValue('Zed');
      await typeName(page, remote, 'Quill');
      await pageSettled(page, 2);
      expect(await text(page, 'viewers-row-1-name')).toBe('Quill');
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('OK', 'viewer-colour/colours/1');
      await expect(page.getByTestId('viewer-colour')).toContainText(words['viewers.colourTitle']);
      await expect(page.getByTestId('viewer-colour-1')).toHaveAttribute('aria-checked', 'true');
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-colour-${tag}.png`), animations: 'disabled' });
      await remote.go(next, 'viewer-colour/colours/2');
      await remote.go(next, 'viewer-colour/colours/3');
      await remote.go('OK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      await expect(page.getByTestId('viewers-row-1')).toHaveAttribute('data-colour', '3');
    });

    await test.step('a picture (step 96w): the letter first, then the girl, kept on the row; its own marked the next time', async () => {
      const own = page.locator('[data-testid^=viewer-avatar-][aria-checked=true]');
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('DOWN', 'viewer-menu/actions/2');
      await remote.go('OK', 'viewer-avatar/avatars/0');
      await expect(page.getByTestId('viewer-avatar')).toContainText(words['viewers.avatarTitle']);
      await expect(page.locator('[data-testid^=viewer-avatar-]')).toHaveCount(33);
      await expect(own).toHaveAttribute('data-testid', 'viewer-avatar-0');
      expect(await misfits(page)).toEqual([]);
      // Nine to a row, four rows, inside the panel.
      const tops = await page.locator('[data-testid^=viewer-avatar-]').evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect([0, 1, 2, 3].map((row) => tops.filter((top) => top === [...new Set(tops)][row]).length)).toEqual([9, 9, 9, 6]);
      await remote.go(next, 'viewer-avatar/avatars/1');
      await remote.go(next, 'viewer-avatar/avatars/2');
      // DOWN goes to the one right under it.
      const left = async (n: number): Promise<number> => Math.round((await page.getByTestId(`viewer-avatar-${n}`).boundingBox())!.x);
      await remote.go('DOWN', 'viewer-avatar/avatars/11');
      expect(await left(11)).toBe(await left(2));
      await remote.go('UP', 'viewer-avatar/avatars/2');
      await page.screenshot({ path: path.join(SHOTS, `viewers-avatar-${tag}.png`), animations: 'disabled' });
      await remote.go('OK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      await expect(page.locator('[data-testid=viewers-row-1] [data-avatar]')).toHaveAttribute('data-avatar', '1');
      await expect(page.locator('[data-testid=viewers-row-0] [data-avatar]')).toHaveCount(0);
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('DOWN', 'viewer-menu/actions/2');
      await remote.go('OK', 'viewer-avatar/avatars/2');
      await expect(own).toHaveAttribute('data-testid', 'viewer-avatar-2');
      // The bar under its own one, in the text's colour.
      const bar = await own.evaluate((el) => [getComputedStyle(el, '::after').backgroundColor, getComputedStyle(el).color, getComputedStyle(el, '::after').width]);
      expect(bar).toEqual(['rgb(232, 238, 245)', 'rgb(232, 238, 245)', '32px']);
      await remote.go('BACK', 'viewer-list/rows/1');
    });

    await test.step('Back with two viewers now: the app starts again, and the picker asks', async () => {
      await mark(page);
      await remote.press('BACK');
      // (The adult here made this start: "Who's watching?" asks them no PIN, step 96u.)
      await startedAgain(page, `?chosen=1&locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await expect(page.getByTestId('who-1')).toContainText('Quill');
      // The picker's tile has the picture too, over the viewer's colour.
      const face = page.locator('[data-testid=who-1] .who__avatar');
      await expect(face).toHaveAttribute('data-avatar', '1');
      expect((await face.boundingBox())!.width).toBeGreaterThan(120);
      await page.screenshot({ path: path.join(SHOTS, `who-avatar-${tag}.png`), animations: 'disabled' });
      await remote.press('OK');
      await onLive(page, remote);
      await expect(page.getByTestId('live-who')).toHaveCount(1);
    });

    await test.step('Remove, after its question; Back with one viewer starts again with no picker', async () => {
      await openViewers(page, remote, 2);
      await remote.go('DOWN', 'viewer-list/rows/1');
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('DOWN', 'viewer-menu/actions/2');
      await remote.go('DOWN', 'viewer-menu/actions/3');
      await remote.go('DOWN', 'viewer-menu/actions/4');
      await remote.go('OK', 'viewer-remove/actions/0');
      expect(await text(page, 'viewer-remove')).toContain(words['viewers.removeBody']);
      expect(await misfits(page)).toEqual([]);
      await remote.go(next, 'viewer-remove/actions/1');
      await remote.go('OK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('DOWN', 'viewer-menu/actions/2');
      await remote.go('DOWN', 'viewer-menu/actions/3');
      await remote.go('DOWN', 'viewer-menu/actions/4');
      await remote.go('OK', 'viewer-remove/actions/0');
      await remote.go('OK', 'viewer-list/rows/1');
      await pageSettled(page, 1);
      await mark(page);
      await remote.press('BACK');
      await startedAgain(page, `?chosen=1&locale=${locale}`);
      await onLive(page, remote);
      await expect(page.getByTestId('who')).toHaveCount(0);
      await expect(page.getByTestId('live-who')).toHaveCount(0);
    });

    expect(errors).toEqual([]);
  });

  test(`sets a viewer as kids (a new PIN first while none is set) and back as adult (the PIN first) (${locale}, step 81d2a)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { viewers: [{ id: 'main', name: null, colour: 0, kind: 'adult' }, { id: 'zed', name: 'Zed', colour: 4, kind: 'adult' }] }, `/?locale=${locale}`);
    await remote.expectFocus('who/viewers/0', 20_000);
    await remote.press('OK');
    await onLive(page, remote);
    await openViewers(page, remote, 2);

    /** Zed's menu, on its third action. */
    async function kindAction(): Promise<void> {
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('DOWN', 'viewer-menu/actions/2');
      await remote.go('DOWN', 'viewer-menu/actions/3');
    }

    await test.step('"Set as kids" with no PIN: the source\'s login first, no pad (step 81i); Back on it changes nothing', async () => {
      await remote.go('DOWN', 'viewer-list/rows/1');
      await kindAction();
      await expect(page.getByTestId('viewer-menu-kids')).toContainText(words['viewers.makeKids']);
      // The app can pair: the check opens on "Use your phone" (step 96e).
      await remote.go('OK', 'pin-check/actions/0');
      await expect(page.getByTestId('source-login-server').locator('input')).toHaveValue(`http://${host}`);
      await expect(page.getByTestId('pin')).toHaveCount(0);
      await remote.go('BACK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      await expect(page.getByTestId('viewers-row-1')).toHaveAttribute('data-kind', 'adult');
    });

    await test.step('the right login, then the new PIN typed twice: Zed is a kids viewer', async () => {
      const screen = page.getByTestId('settings-screen');
      await kindAction();
      await remote.go('OK', 'pin-check/actions/0');
      await remote.go('UP', 'pin-check/fields/1');
      await typeIn(remote, screen, 'username', U);
      await remote.expectFocus('pin-check/fields/2');
      await typeIn(remote, screen, 'password', P);
      await remote.expectFocus('pin-check/actions/1');
      await remote.go('OK', 'pin/pad/0');
      expect((await pad(page)).purpose).toBe('set');
      await typePin(remote, PIN);
      await expect(page.getByTestId('pin')).toHaveAttribute('data-purpose', 'again');
      await typePin(remote, PIN);
      // What they can watch opens by itself, with nothing allowed yet (step 96v).
      await remote.expectFocus('viewer-allow/rows/0');
      await allowSettled(page, GROUPS.length);
      expect(stripIsolates(await text(page, 'viewer-allow-intro'))).toBe(words['viewers.allowFirst'].replace('{name}', 'Zed'));
      await remote.go('BACK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      await expect(page.getByTestId('viewers-row-1')).toHaveAttribute('data-kind', 'kids');
      expect(await text(page, 'viewers-row-1-line')).toBe(words['viewers.kidsNone']);
      // Adults' starts ask the PIN from now on (step 96u2): the page says it and where it turns off.
      expect(stripIsolates(await text(page, 'viewers-intro'))).toBe(words['viewers.introPin'].replace('{parental}', words['settings.parental']));
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-pin-${tag}.png`), animations: 'disabled' });
    });

    await test.step('"Set as adult": the PIN first, then Zed is an adult again', async () => {
      await kindAction();
      await expect(page.getByTestId('viewer-menu-adult')).toContainText(words['viewers.makeAdult']);
      await remote.go('OK', 'pin/pad/0');
      expect((await pad(page)).purpose).toBe('check');
      await typePin(remote, PIN);
      await remote.expectFocus('viewer-list/rows/1');
      await pageSettled(page, 2);
      await expect(page.getByTestId('viewers-row-1')).toHaveAttribute('data-kind', 'adult');
      expect(await text(page, 'viewers-row-1-line')).toBe(words['viewers.adult']);
      expect(await text(page, 'viewers-intro')).toBe(words['viewers.intro']);
    });

    await test.step('the viewer watching takes another colour: the header\'s circle follows with no start again (step 96u2)', async () => {
      const header = page.locator('[data-testid=live-who] [data-testid=header-viewer]');
      await remote.go('UP', 'viewer-list/rows/0');
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('OK', 'viewer-colour/colours/0');
      await remote.go(next, 'viewer-colour/colours/1');
      await remote.go('OK', 'viewer-list/rows/0');
      await pageSettled(page, 2);
      await mark(page);
      await goSettingsRow(remote, 'BACK', 'viewerList');
      await remote.go('BACK', 'live/header/5');
      await expect(header).toHaveAttribute('data-viewer-colour', '1');
      expect(await page.evaluate(() => (window as { marked?: boolean }).marked)).toBe(true);
    });

    expect(errors).toEqual([]);
  });

  test(`allows a list and a group for a kids viewer, who then sees only them (${locale}, step 81d2b)`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const name = ar ? 'نجم' : 'Kid';
    await restartWith(page, { parental: pinFields(PIN), viewers: [{ id: 'main', name: null, colour: 0, kind: 'adult' }, kidWith(name)] }, `/?locale=${locale}`);
    await remote.expectFocus('who/viewers/0', 20_000);
    // (With a kids profile the parent's start asks the PIN, step 96u.)
    await remote.go('OK', 'pin/pad/0');
    await typePin(remote, PIN);
    await onLive(page, remote);
    await openViewers(page, remote, 2);
    const group = GROUPS.indexOf(KIDS.name) + 1;

    await test.step('"What they can watch": the PIN first, then its list and the groups, none allowed', async () => {
      await remote.go('DOWN', 'viewer-list/rows/1');
      await remote.go('OK', 'viewer-menu/actions/0');
      for (let i = 1; i <= 4; i += 1) await remote.go('DOWN', `viewer-menu/actions/${i}`);
      await expect(page.getByTestId('viewer-menu-allowed')).toContainText(words['viewers.allowList']);
      expect(await misfits(page)).toEqual([]);
      await remote.go('OK', 'pin/pad/0');
      expect((await pad(page)).purpose).toBe('check');
      await typePin(remote, PIN);
      await remote.expectFocus('viewer-allow/rows/0');
      await allowSettled(page, GROUPS.length + 1);
      expect(stripIsolates(await text(page, 'viewer-allow-title'))).toBe(words['viewers.allowTitle'].replace('{name}', name));
      expect(stripIsolates(await text(page, 'viewer-allow-intro'))).toBe(words['viewers.allowFirst'].replace('{name}', ar ? 'نجم' : 'Kid'));
      expect(await text(page, 'allow-0-name')).toBe(words['category.favourites']);
      expect(await text(page, 'allow-0-line')).toBe(words['viewers.ownList']);
      expect(await text(page, 'allow-0-value')).toBe(words['viewers.notAllowed']);
      for (let i = 1; i <= group; i += 1) {
        expect(stripIsolates(await text(page, `allow-${i}-name`))).toBe(GROUPS[i - 1]);
        expect(await text(page, `allow-${i}-line`)).toBe(words['live.title']);
        await expect(page.getByTestId(`allow-${i}`)).toHaveAttribute('data-allowed', 'false');
      }
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-allow-${tag}.png`), animations: 'disabled' });
    });

    await test.step('OK allows the list, then the group: the page stays open, the rest as it was', async () => {
      await remote.press('OK');
      await allowSettled(page, GROUPS.length + 1);
      await expect(page.getByTestId('allow-0')).toHaveAttribute('data-allowed', 'true');
      expect(await text(page, 'allow-0-value')).toBe(words['viewers.allowed']);
      for (let i = 1; i <= group; i += 1) await remote.go('DOWN', `viewer-allow/rows/${i}`);
      await remote.press('OK');
      await allowSettled(page, GROUPS.length + 1);
      await remote.expectFocus(`viewer-allow/rows/${group}`);
      await expect(page.getByTestId(`allow-${group}`)).toHaveAttribute('data-allowed', 'true');
      await expect(page.getByTestId('allow-0')).toHaveAttribute('data-allowed', 'true');
      await expect(page.getByTestId('allow-1')).toHaveAttribute('data-allowed', 'false');
      await remote.go('BACK', 'viewer-list/rows/1');
    });

    await test.step('the kids viewer picked sees the group alone, and its list\'s channel from another group', async () => {
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await remote.go(next, 'who/viewers/1');
      await remote.press('OK');
      await onLive(page, remote);
      const shown = await chips(page);
      expect(shown).toContain(KIDS.name);
      for (const other of GROUPS.filter((g) => g !== KIDS.name)) expect(shown).not.toContain(other);
      await expect.poll(async () => (await rows(page)).map((r) => r.name)).toEqual([KIDS_CHANNEL.name]);
      await remote.go('BACK', 'live/rail/0');
      await remote.go('DOWN', 'live/rail/1');
      expect(await text(page, 'chip-1')).toContain(words['category.favourites']);
      await remote.press('OK');
      await expect(live).toHaveAttribute('data-category', '1');
      await settled(live);
      await expect.poll(async () => (await rows(page)).map((r) => r.name)).toEqual([LISTED.name]);
    });

    expect(errors).toEqual([]);
  });

  test(`adds a kids profile in one go, and finds it from Parental control (${locale}, step 96v)`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const name = ar ? 'سام' : 'Sam';
    const screen = page.getByTestId('settings-screen');
    const parentalRows = (): Promise<(string | null)[]> => page.locator('[data-testid=parental] [role=menuitem]').evaluateAll((all) => all.map((row) => row.getAttribute('data-testid')));
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?locale=${locale}`);
    await onLive(page, remote);

    await test.step('Parental control\'s "Kids profile" with none: on "Add a kids profile", no PIN asked; Back is on its row', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'parental');
      await remote.go('OK', 'parental/rows/0');
      expect(await parentalRows()).toEqual(['parental-set', 'parental-kids']);
      await remote.go('DOWN', 'parental/rows/1');
      await expect(page.getByTestId('parental-kids')).toContainText(words['parental.kids']);
      await remote.go('OK', 'viewer-list/rows/2');
      await pageSettled(page, 1);
      await expect(page.getByTestId('viewers-add-kids')).toHaveAttribute('data-state', 'focused');
      await expect(page.getByTestId('viewers-add-kids')).toContainText(words['viewers.addKids']);
      // Its "+" reads with the focus on it, and without (who.css).
      const plus = (id: string): Locator => page.getByTestId(id).locator('.who__circle');
      await expect(plus('viewers-add-kids')).toHaveCSS('color', 'rgb(63, 208, 194)');
      await expect(plus('viewers-add-kids')).toHaveCSS('background-color', 'rgb(18, 69, 64)');
      await expect(plus('viewers-add')).toHaveCSS('color', 'rgb(4, 17, 15)');
      await expect(plus('viewers-add')).toHaveCSS('background-color', 'rgb(154, 171, 190)');
      expect(await misfits(page)).toEqual([]);
      await remote.go('BACK', 'parental/rows/1');
      expect(await parentalRows()).toEqual(['parental-set', 'parental-kids']);
      await goSettingsRow(remote, 'BACK', 'parental');
    });

    await test.step('"Add a kids profile": the name, the source\'s login, a first PIN, then what they can watch', async () => {
      await fromSettingsRow(remote, 'parental', 'viewerList');
      await remote.go('OK', 'viewer-list/rows/0');
      await pageSettled(page, 1);
      await remote.go('DOWN', 'viewer-list/rows/1');
      await remote.go('DOWN', 'viewer-list/rows/2');
      await remote.go('OK', 'viewer-name/field/0');
      expect(await text(page, 'viewer-name')).toContain(words['viewers.addKids']);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-add-kids-${tag}.png`), animations: 'disabled' });
      await typeName(page, remote, name);
      await remote.expectFocus('pin-check/actions/0');
      await remote.go('UP', 'pin-check/fields/1');
      await typeIn(remote, screen, 'username', U);
      await remote.expectFocus('pin-check/fields/2');
      await typeIn(remote, screen, 'password', P);
      await remote.expectFocus('pin-check/actions/1');
      await remote.go('OK', 'pin/pad/0');
      expect((await pad(page)).purpose).toBe('set');
      await typePin(remote, PIN);
      await expect(page.getByTestId('pin')).toHaveAttribute('data-purpose', 'again');
      await typePin(remote, PIN);
      await remote.expectFocus('viewer-allow/rows/0');
      await allowSettled(page, GROUPS.length);
      expect(stripIsolates(await text(page, 'viewer-allow-title'))).toBe(words['viewers.allowTitle'].replace('{name}', name));
      expect(stripIsolates(await text(page, 'viewer-allow-intro'))).toBe(words['viewers.allowFirst'].replace('{name}', name));
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-allow-first-${tag}.png`), animations: 'disabled' });
    });

    await test.step('one group allowed: the row counts it', async () => {
      await remote.press('OK');
      await allowSettled(page, GROUPS.length);
      await expect(page.getByTestId('allow-0')).toHaveAttribute('data-allowed', 'true');
      expect(await text(page, 'viewer-allow-intro')).toBe(words['viewers.allowIntro']);
      await remote.go('BACK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      expect(await text(page, 'viewers-row-1-name')).toBe(name);
      expect(stripIsolates(await text(page, 'viewers-row-1-line'))).toBe(ar ? 'أطفال · مجموعة واحدة مسموحة' : 'Kids · 1 group allowed');
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `viewers-kids-row-${tag}.png`), animations: 'disabled' });
    });

    await test.step('Back with two profiles now: the app starts again, the picker shows the kids one', async () => {
      await mark(page);
      await remote.press('BACK');
      await startedAgain(page, `?chosen=1&locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await expect(page.getByTestId('who-1')).toContainText(name);
      await expect(page.getByTestId('who-1')).toContainText(words['viewers.kids']);
      await remote.press('OK');
      await onLive(page, remote);
    });

    await test.step('Parental control\'s "Kids profile" is on that profile now; a change there, and Back is on its row with the rows read again', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'parental');
      await remote.go('OK', 'parental/rows/0');
      for (let i = 1; i <= 4; i += 1) await remote.go('DOWN', `parental/rows/${i}`);
      await expect(page.getByTestId('parental-kids')).toHaveAttribute('data-state', 'focused');
      await remote.go('OK', 'viewer-list/rows/1');
      await pageSettled(page, 2);
      // (An adult again: "Ask the PIN for adult profiles" has no kids profile to keep in.)
      await remote.go('OK', 'viewer-menu/actions/0');
      await remote.go('DOWN', 'viewer-menu/actions/1');
      await remote.go('DOWN', 'viewer-menu/actions/2');
      await remote.go('DOWN', 'viewer-menu/actions/3');
      await remote.go('OK', 'pin/pad/0');
      await typePin(remote, PIN);
      await remote.expectFocus('viewer-list/rows/1');
      await pageSettled(page, 2);
      await remote.go('BACK', 'parental/rows/3');
      await expect(page.getByTestId('parental-kids')).toHaveAttribute('data-state', 'focused');
      expect(await parentalRows()).toEqual(['parental-change', 'parental-adult', 'parental-groups', 'parental-kids', 'parental-forgot']);
      expect(await misfits(page)).toEqual([]);
    });

    expect(errors).toEqual([]);
  });

  test(`keeps every word in its box with Larger text (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const viewers = [
      { id: 'main', name: null, colour: 0, kind: 'adult' },
      { id: 'zed', name: 'Zed', colour: 4, kind: 'adult' },
      { id: 'kid', name: ar ? 'نجم' : 'Kid', colour: 5, kind: 'kids', kids: { lists: [], groups: [] } },
    ];
    await restartWith(page, { viewers, player: { options: { largeText: 'on' } } }, `/?locale=${locale}`);
    await remote.expectFocus('who/viewers/0', 20_000);
    await remote.press('OK');
    await onLive(page, remote);
    await openViewers(page, remote, 3);
    expect(await text(page, 'viewers-row-2-line')).toBe(words['viewers.kidsNone']);
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `viewers-page-large-${tag}.png`), animations: 'disabled' });
    for (const [steps, screen] of [
      [[] as const, 'viewer-menu/actions/0'],
      [['DOWN'] as const, 'viewer-colour/colours/4'],
      [['DOWN', 'DOWN'] as const, 'viewer-avatar/avatars/0'],
      [['DOWN', 'DOWN', 'DOWN', 'DOWN'] as const, 'viewer-remove/actions/0'],
    ] as const) {
      await remote.go('DOWN', 'viewer-list/rows/1');
      await remote.go('OK', 'viewer-menu/actions/0');
      for (let i = 0; i < steps.length; i += 1) await remote.go('DOWN', `viewer-menu/actions/${i + 1}`);
      if (steps.length > 0) await remote.go('OK', screen);
      // (Each dialog's test id is its screen's.)
      await expect(page.getByTestId(screen.split('/')[0]!)).toBeVisible();
      expect(await misfits(page)).toEqual([]);
      await remote.go('BACK', 'viewer-list/rows/1');
      await remote.go('UP', 'viewer-list/rows/0');
    }
    // The kids viewer's menu: "Set as adult" (the adult's "Set as kids" was in the first) and "What they can watch".
    await remote.go('DOWN', 'viewer-list/rows/1');
    await remote.go('DOWN', 'viewer-list/rows/2');
    await remote.go('OK', 'viewer-menu/actions/0');
    await expect(page.getByTestId('viewer-menu-adult')).toContainText(words['viewers.makeAdult']);
    await expect(page.getByTestId('viewer-menu-allowed')).toContainText(words['viewers.allowList']);
    expect(await misfits(page)).toEqual([]);
    // Its allow-list: at once, with no PIN set; no list of its own, so the groups alone.
    for (let i = 1; i <= 4; i += 1) await remote.go('DOWN', `viewer-menu/actions/${i}`);
    await remote.go('OK', 'viewer-allow/rows/0');
    await allowSettled(page, GROUPS.length);
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `viewers-allow-large-${tag}.png`), animations: 'disabled' });
    await remote.go('BACK', 'viewer-list/rows/2');
    await remote.go('UP', 'viewer-list/rows/1');
    await remote.go('UP', 'viewer-list/rows/0');
    await remote.go('DOWN', 'viewer-list/rows/1');
    await remote.go('DOWN', 'viewer-list/rows/2');
    await remote.go('DOWN', 'viewer-list/rows/3');
    await remote.go('OK', 'viewer-name/field/0');
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `viewers-name-large-${tag}.png`), animations: 'disabled' });
  });
}
