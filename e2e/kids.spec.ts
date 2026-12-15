import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { catalog } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { chips, pad, typePin } from './parental-steps';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { chooseAll } from './search-steps';
import { misfits } from './text-fit';

/**
 * A kids viewer watching (RELAY step 81e), on the mock's panel, in en-US and ar-SA.
 *
 * Checked: the header has six buttons, no "Settings", "Who's watching?" last, every word in its
 * box (also with Larger text); the rail has its allowed group and its allowed list, no other
 * group, no other list of its own, never the adult group (allowed in its data, as sync could
 * write it), and no "Locked groups"; search finds only its group's channel and its list's,
 * never the adult channel, another group's or a list it may not see; the guide's programme
 * details have no "Guide channel"; the player's bar has no
 * pencil; "Who's watching?" starts again at the picker, where the adult asks the PIN, and the
 * adult has "Settings" back.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const PIN = '2468';

/** The group allowed ("Kids Test") and its channel; the adult group (allowed too, never shown). */
const KIDS = catalog.liveCategories[2]!;
const KIDS_CHANNEL = catalog.live.find((ch) => ch.categoryId === KIDS.id)!;
const ADULT = catalog.liveCategories.find((c) => catalog.live.some((ch) => ch.categoryId === c.id && ch.adult))!;
/** In the allowed list ("Favourites"), from another group; in the list it may not see ("Zap"), from a third. */
const LISTED = catalog.live.find((ch) => ch.categoryId !== KIDS.id && !ch.adult && ch.name.startsWith('Lablo Sports'))!;
const HIDDEN = catalog.live.find((ch) => ch.categoryId !== KIDS.id && ch.categoryId !== LISTED.categoryId && !ch.adult && ch.name.endsWith('SMPTE'))!;
const keyOf = (id: number): string => `x:s1:live:${id}`;
const fav = (ch: { id: number; name: string }) => ({ key: keyOf(ch.id), src: 's1', kind: 'live', normName: ch.name.toLowerCase(), added: 1, missingSince: null });

const VIEWERS = [
  { id: 'main', name: null, colour: 0, kind: 'adult' },
  {
    id: 'kid',
    name: 'Kid',
    colour: 5,
    kind: 'kids',
    kids: {
      lists: ['k1'],
      groups: [
        { src: 's1', kind: 'live', name: KIDS.name },
        { src: 's1', kind: 'live', name: ADULT.name },
      ],
    },
    data: {
      favourites: [fav(LISTED), fav(HIDDEN)],
      favouriteLists: [
        { id: 'k1', name: null, keys: [keyOf(LISTED.id)] },
        { id: 'k2', name: 'Zap', keys: [keyOf(HIDDEN.id)] },
      ],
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

/** Marks this page, so a start again (a new page) can be told from the same page. */
function mark(page: Page): Promise<void> {
  return page.evaluate(() => {
    (window as { marked?: boolean }).marked = true;
  });
}

/** The app started again: a new page (the mark gone; `true` while it navigates away), on the plain address. */
async function startedAgain(page: Page, search: string): Promise<void> {
  const marked = (): Promise<boolean> => page.evaluate(() => (window as { marked?: boolean }).marked === true).catch(() => true);
  await expect.poll(marked, { timeout: 20_000 }).toBe(false);
  expect(new URL(page.url()).search).toBe(search);
}

async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
}

/** The header's buttons, left to right on the screen. */
function headerButtons(page: Page): Promise<string[]> {
  return page
    .locator('.live__end .z-button')
    .evaluateAll((els) => els.map((el) => ({ id: el.getAttribute('data-testid') ?? '', left: el.getBoundingClientRect().left })))
    .then((all) => all.sort((a, b) => a.left - b.left).map((b) => b.id));
}

/** OK on the field, its text replaced by `text` on the desktop keyboard, the answer in; then OK (the keyboard's done: to the first row's first tile). The tiles' names, row after row. */
async function searchFor(remote: RemoteDriver, root: Locator, text: string, results: number): Promise<string[]> {
  await remote.go('OK', 'search/field/0');
  await expect(root).toHaveAttribute('data-editing', 'search-field');
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(text);
  await expect(root).toHaveAttribute('data-answered', text);
  await expect(root).toHaveAttribute('data-count', String(results));
  await settled(root);
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', '');
  const first = ((await root.getAttribute('data-rows')) ?? '').split(' ')[0];
  await remote.expectFocus(results > 0 ? `search/${first}/0` : 'search/field/0');
  if (results > 0) await remote.go('UP', 'search/field/0');
  return (await root.locator('.search__shelf .z-tile__title').allTextContents()).map(stripIsolates);
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const ar = tag === 'ar';
  const words = ar ? AR : ENGLISH;
  /** Towards the next button or tile: LEFT in Arabic, whose rows run right to left. */
  const next = ar ? 'LEFT' : 'RIGHT';
  const back = ar ? 'RIGHT' : 'LEFT';
  /** The header's buttons in reading order, as the screen draws them left to right. */
  const reading = (ids: string[]): string[] => (ar ? ids.slice().reverse() : ids);

  /** The header's button `to` from the list (UP lands on the one focused last). */
  async function toHeaderEnd(remote: RemoteDriver, to: number): Promise<void> {
    await remote.press('UP');
    await expect.poll(() => remote.focusPath()).toMatch(/^live\/header\/\d+$/);
    let at = Number((await remote.focusPath())!.split('/')[2]);
    while (at !== to) {
      const key = at < to ? next : back;
      at += at < to ? 1 : -1;
      await remote.go(key, `live/header/${at}`);
    }
  }

  test(`a kids viewer has no door to Settings, and sees only what it may (${locale}, step 81e2)`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { viewers: VIEWERS, parental: pinFields(PIN) }, `/?locale=${locale}`);
    await remote.expectFocus('who/viewers/0', 20_000);
    await remote.go(next, 'who/viewers/1');
    await remote.press('OK');
    await onLive(page, remote);

    await test.step('the header: six buttons, no "Settings", "Who\'s watching?" last, every word in its box', async () => {
      await expect(page.getByTestId('live-settings')).toHaveCount(0);
      expect(reading(await headerButtons(page))).toEqual(['live-guide', 'live-movies', 'live-series', 'live-home', 'live-search', 'live-who']);
      await toHeaderEnd(remote, 5);
      await expect(page.getByTestId('live-who')).toHaveAttribute('data-state', 'focused');
      await expect(page.getByTestId('live-who')).toHaveAttribute('aria-label', words['viewers.switch']);
      await remote.press(next);
      await remote.expectFocus('live/header/5');
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `kids-header-${tag}.png`), animations: 'disabled' });
      await remote.go('DOWN', 'live/channels/0');
    });

    await test.step('the rail: its group and its list, no other group or list, never the adult group, no "Locked groups"', async () => {
      const shown = await chips(page);
      expect(shown).toContain(KIDS.name);
      expect(shown).toContain(words['category.favourites']);
      expect(shown).not.toContain('Zap');
      expect(shown).not.toContain(ADULT.name);
      for (const other of catalog.liveCategories.filter((c) => c.id !== KIDS.id)) expect(shown).not.toContain(other.name);
      expect(shown.filter((c) => /^(locked|open) /.test(c))).toEqual([]);
    });

    await test.step('the guide: a programme\'s details have no "Guide channel" and no "Follow"', async () => {
      await remote.go('GREEN', 'guide/grid/0');
      const guide = page.getByTestId('guide-screen');
      await settled(guide);
      const onAir = Number(await guide.getAttribute('data-time'));
      await remote.press(next);
      await expect.poll(async () => Number(await guide.getAttribute('data-time'))).toBeGreaterThan(onAir);
      await remote.go('OK', 'programme/actions/0');
      await expect(page.getByTestId('programme-body')).toBeVisible();
      await expect(page.getByTestId('programme-map')).toHaveCount(0);
      await expect(page.getByTestId('programme-follow')).toHaveCount(0);
      await remote.go('BACK', 'guide/grid/0');
      await remote.go('BACK', 'live/channels/0');
    });

    await test.step('Home has no "Get more from Lablo" (step 96q1)', async () => {
      await toHeaderEnd(remote, 3);
      await remote.press('OK');
      const home = page.getByTestId('home-screen');
      await settled(home);
      // (It may see no movie and no series, and has played nothing: an adult's Home would show this row alone.)
      await expect(home).toHaveAttribute('data-status', 'empty');
      await expect(home).toHaveAttribute('data-shelves', '');
      await expect(page.getByTestId('home-shelf-more')).toHaveCount(0);
      await remote.press('BACK');
      await onLive(page, remote);
      await remote.go('DOWN', 'live/channels/0');
    });

    await test.step('search finds its group\'s channel and its list\'s; never the adult channel, another group\'s, or a list it may not see', async () => {
      await toHeaderEnd(remote, 4);
      await remote.go('OK', 'search/field/0');
      const root = page.getByTestId('search-screen');
      // Opened from Live on "Live" (step 92e); "All" for every kind's rows.
      await chooseAll(remote, ar);
      expect((await searchFor(remote, root, 'lablo', 2)).sort()).toEqual([KIDS_CHANNEL.name, LISTED.name].sort());
      expect(await searchFor(remote, root, 'pattern', 0)).toEqual([]);
      expect(await searchFor(remote, root, HIDDEN.name.split(' ').pop()!, 0)).toEqual([]);
      await remote.press('BACK');
      await onLive(page, remote);
      await remote.go('DOWN', 'live/channels/0');
    });

    await test.step('"Who\'s watching?" starts again at the picker; the adult asks the PIN, then has Settings', async () => {
      await toHeaderEnd(remote, 5);
      await mark(page);
      await remote.press('OK');
      await startedAgain(page, `?locale=${locale}`);
      await remote.expectFocus('who/viewers/1', 20_000);
      await remote.go(back, 'who/viewers/0');
      await remote.go('OK', 'pin/pad/0');
      expect(await pad(page)).toEqual({ purpose: 'check', typed: '0', problem: '' });
      await typePin(remote, PIN);
      await onLive(page, remote);
      await expect(page.getByTestId('live-settings')).toHaveCount(1);
      expect(reading(await headerButtons(page))).toEqual(['live-guide', 'live-movies', 'live-series', 'live-home', 'live-search', 'live-settings', 'live-who']);
    });

    await test.step('with Larger text, the kids viewer\'s header keeps every word in its box', async () => {
      await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await remote.go(next, 'who/viewers/1');
      await remote.press('OK');
      await onLive(page, remote);
      await expect(page.getByTestId('live-settings')).toHaveCount(0);
      await toHeaderEnd(remote, 5);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `kids-header-large-${tag}.png`), animations: 'disabled' });
      await remote.go('DOWN', 'live/channels/0');
    });

    // (Last: a channel played is the next start's to resume, which would open the player over the live screen.)
    await test.step("the player's bar: the star last, no pencil", async () => {
      await remote.go('OK', 'player/actions/1');
      await expect(page.getByTestId('player-favourite')).toBeAttached();
      await expect(page.getByTestId('player-edit')).toHaveCount(0);
      // Four: no pencil, and "Stream info" is the pencil's panel's since step 96n2 (so a kids viewer has none).
      await expect(page.locator('[data-testid=player] .player__actions .z-button')).toHaveCount(4);
      await remote.press('BACK');
      await onLive(page, remote);
    });

    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}
