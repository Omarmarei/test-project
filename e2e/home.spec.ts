import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { xtreamKey } from '@lablo/core';
import { programmes } from '../apps/mock-provider/src/epg';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { answerTip } from './alerts';
import { catalog, guideOf, ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';

/**
 * Home (RELAY step 28b1) by keys, in English and Arabic, against the mock. The header: "Guide",
 * "Movies", "Series", "Home", then the icons "Search" and "Settings" (named for screen readers),
 * all six inside the safe area. Nothing played: Home shows "Recently added movies" (the mock's six,
 * Big Buck Bunny first) and "Recently updated series" (302, then 301). Big Buck Bunny played from
 * Home's tile and left at 0:40 (four RIGHTs): back on Home, "Continue watching" leads, with its bar
 * (40/596), and the focus is still on the tile it was played from. OK on the new tile opens its
 * details on "Resume from 0:40"; Back returns to the tile. A show's tile opens its details; Back
 * returns to it. Back closes Home onto the header's "Home".
 *
 * The streams reach the mock and are never answered (the routes hold them): the player stays
 * "Connecting…", and the place it was left is the one asked. The screenshots go to
 * artifacts/screenshots.
 *
 * "Recent channels" (step 28b2): Lablo Kids Test played from "Kids", then Lablo Test 2 Clock from
 * every channel. Home lists both, the newest first, as landscape channel tiles; OK on Lablo Kids
 * Test plays it from "Kids"; Back returns to Home with it first, the focus on it; Back closes Home,
 * the live list on "Kids". A relaunch (the profile's version 7) keeps the list.
 *
 * "Coming up for you" (step 68e2): three reminders written into the profile for 101's programmes
 * (two later today, unless midnight comes between, and one a day on). Home leads with them,
 * soonest first, as channel tiles: the logo whole over the title and "Today" with the time (or the
 * weekday). OK on the first: the guide's details over Home, "Reminder set" focused and no "Guide
 * channel"; OK turns it to "Remind me", and the profile and the shelf lose it while the dialog
 * stays; Back lands on the tile in its place. "Watch the channel" on it plays 101, the player over
 * Home; Back returns to Home.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

const BBB = 'x:s1:movie:201';
/** The rail's entry of the panel's "Kids" category (after "every channel"). */
const KIDS = catalog.liveCategories.filter((c) => catalog.live.some((ch) => ch.categoryId === c.id)).findIndex((c) => c.name.startsWith('Kids')) + 1;
const LEFT_MS = 40_000;

const SAYS = {
  en: {
    home: 'Home',
    live: 'Live TV',
    search: 'Search',
    settings: 'Settings',
    continue: 'Continue watching',
    channels: 'Recent channels',
    movies: 'Recently added movies',
    series: 'Recently updated series',
    shows: ['مسلسل الاختبار', 'Lablo Test Series'],
    resume: 'Resume from 0:40',
    coming: 'Coming up for you',
    today: 'Today',
    remind: 'Remind me',
    follow: 'Follow',
    // (Step 96c, V4: the button "Remove reminder", the state on its own line.)
    unremind: 'Remove reminder',
    reminded: 'Reminder set',
  },
  ar: {
    home: 'الرئيسية',
    live: 'البث المباشر',
    search: 'البحث',
    settings: 'الإعدادات',
    continue: 'متابعة المشاهدة',
    channels: 'القنوات الأخيرة',
    movies: 'أفلام أضيفت حديثًا',
    series: 'مسلسلات حُدّثت مؤخرًا',
    shows: ['مسلسل الاختبار', 'Lablo Test Series'],
    resume: 'استئناف من 0:40',
    coming: 'برامج قادمة لك',
    today: 'اليوم',
    remind: 'ذكّرني',
    follow: 'متابعة',
    unremind: 'إزالة التذكير',
    reminded: 'تم ضبط التذكير',
  },
} as const;

/** The marks and isolates the i18n runtime puts around a message's arguments (core's `isolateText`). */
const MARKS = new RegExp(`[${String.fromCharCode(0x200e, 0x200f, 0x2066, 0x2067, 0x2068, 0x2069)}]`, 'g');

/** An element's text without them. */
async function plain(page: Page, testId: string): Promise<string> {
  return ((await page.getByTestId(testId).textContent()) ?? '').replace(MARKS, '');
}

/** The bar's share on tile `testId`, in percent (`null`: no bar). */
async function tileBar(page: Page, testId: string): Promise<number | null> {
  const bar = page.getByTestId(testId).locator('.z-tile__progress');
  if ((await bar.count()) === 0) return null;
  return Number(await bar.getAttribute('aria-valuenow'));
}

/** Home as drawn: its shelves' titles and tiles' names, the boxes out of the safe area and the words cut. */
function drawn(page: Page) {
  return page.evaluate((safe) => {
    const name = (el: Element): string => `${el.className}: ${(el.textContent ?? '').slice(0, 40)}`;
    const outside: string[] = [];
    for (const el of Array.from(document.querySelectorAll('.home__header > *, .home__shelf, .home__shelf-title, .z-tile, .home__text'))) {
      const r = el.getBoundingClientRect();
      if (r.left < safe.left || r.top < safe.top || r.right > safe.right + 0.5 || r.bottom > safe.bottom + 0.5) outside.push(name(el));
    }
    const cut = Array.from(document.querySelectorAll('.home__title, .home__clock, .home__shelf-title'))
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map(name);
    const shelves = Array.from(document.querySelectorAll('.home__shelf')).map((shelf) => ({
      title: shelf.querySelector('.home__shelf-title')?.textContent ?? '',
      tiles: Array.from(shelf.querySelectorAll('.z-tile__title')).map((t) => t.textContent ?? ''),
    }));
    // Where the shelves' titles and tiles start (HOME in home-state.ts: 134 px down, a shelf every 364 px, the tiles 56 px under the title).
    const tops = Array.from(document.querySelectorAll('.home__shelf')).map((shelf) => [
      Math.round(shelf.getBoundingClientRect().top),
      Math.round(shelf.querySelector('.z-tile')?.getBoundingClientRect().top ?? -1),
    ]);
    return { scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] as const, outside, cut, shelves, tops };
  }, SAFE);
}

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

test.describe('Home by keys (RELAY step 28b1)', () => {
  for (const [locale, language] of [
    ['en-US', 'en'],
    ['ar-SA', 'ar'],
  ] as const) {
    test(`the header's six buttons; Home's shelves, a movie played from it leads "Continue watching", OK and Back (${locale})`, async ({ page }) => {
      test.setTimeout(150_000);
      const errors = trackErrors(page);
      const says = SAYS[language];
      const forward = language === 'ar' ? 'LEFT' : 'RIGHT';
      // The streams reach the mock and are never answered: the player stays "Connecting…".
      await page.route('**/movie/**', async (route) => {
        await route.fetch().catch(() => undefined);
      });
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      const home = page.getByTestId('home-screen');
      const player = page.getByTestId('player');
      const seek = page.getByTestId('player-seek');

      // The header: "Home" after "Series"; "Search" and "Settings" are icons with their names; all six inside the safe area.
      await remote.go('UP', 'live/header/0');
      await remote.go(forward, 'live/header/1');
      await remote.go(forward, 'live/header/2');
      await remote.go(forward, 'live/header/3');
      await expect(page.getByTestId('live-home')).toHaveText(says.home);
      await expect(page.getByTestId('live-home')).toHaveAttribute('data-state', 'focused');
      for (const [id, label] of [
        ['live-search', says.search],
        ['live-settings', says.settings],
      ] as const) {
        const icon = page.getByTestId(id);
        await expect(icon).toHaveAttribute('aria-label', label);
        await expect(icon).toHaveText('');
        await expect(icon.locator('svg')).toBeVisible();
      }
      const buttons = await page.locator('.live__end .z-button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as { left: number; right: number; top: number; width: number; height: number }));
      expect(buttons).toHaveLength(6);
      for (const b of buttons) {
        expect(b.left).toBeGreaterThanOrEqual(SAFE.left);
        expect(b.right).toBeLessThanOrEqual(SAFE.right);
        expect(b.top).toBe(buttons[0]!.top);
      }
      // The icons are squares as tall as the header's buttons, each drawn in its middle.
      expect([buttons[4]!.width, buttons[4]!.height, buttons[5]!.width, buttons[5]!.height]).toEqual([56, 56, 56, 56]);
      for (const id of ['live-search', 'live-settings']) {
        const off = await page.getByTestId(id).evaluate((el) => {
          const box = el.getBoundingClientRect();
          const icon = el.querySelector('svg')!.getBoundingClientRect();
          return [Math.round(icon.left + icon.width / 2 - (box.left + box.width / 2)), Math.round(icon.top + icon.height / 2 - (box.top + box.height / 2)), Math.round(icon.width)];
        });
        expect(off).toEqual([0, 0, 28]);
      }
      // In Arabic the row runs from the right: "Guide" first on the right, "Settings" last on the left.
      if (language === 'ar') expect(buttons[0]!.left).toBeGreaterThan(buttons[5]!.left);
      else expect(buttons[0]!.left).toBeLessThan(buttons[5]!.left);
      await page.screenshot({ path: path.join(SHOTS, `home-header-${locale}.png`), animations: 'disabled' });
      // The two icons focused, drawn as such.
      await remote.go(forward, 'live/header/4');
      await expect(page.getByTestId('live-search')).toHaveAttribute('data-state', 'focused');
      await remote.go(forward, 'live/header/5');
      await expect(page.getByTestId('live-settings')).toHaveAttribute('data-state', 'focused');
      await expect(page.getByTestId('live-settings')).toHaveClass(/is-focused/);
      await page.screenshot({ path: path.join(SHOTS, `home-header-settings-${locale}.png`), animations: 'disabled' });
      await remote.go(language === 'ar' ? 'RIGHT' : 'LEFT', 'live/header/4');
      await remote.go(language === 'ar' ? 'RIGHT' : 'LEFT', 'live/header/3');

      // Nothing played: the newest movies, then the series updated last.
      await remote.go('OK', 'home/movies/0');
      await expect(home).toHaveAttribute('data-status', 'ready');
      await settled(home);
      await expect(home).toHaveAttribute('data-shelves', 'movies series more');
      let shown = await drawn(page);
      expect(shown.shelves).toEqual([
        { title: says.movies, tiles: expect.arrayContaining(['Big Buck Bunny', 'Sintel']) as unknown as string[] },
        { title: says.series, tiles: says.shows.slice() },
      ]);
      expect(shown.shelves[0]!.tiles).toHaveLength(6);
      expect(shown.shelves[0]!.tiles[0]).toBe('Big Buck Bunny');
      expect(shown).toMatchObject({ scroll: [1920, 1080], outside: [], cut: [], tops: [[134, 190], [498, 554]] });
      await expect(page.getByTestId('home-movies-0')).toHaveAttribute('data-state', 'focused');
      await page.screenshot({ path: path.join(SHOTS, `home-new-${locale}.png`), animations: 'disabled' });

      // Big Buck Bunny's details from its tile, played, four RIGHTs: 0:40.
      await remote.go('OK', 'movie/actions/0');
      await expect(page.getByTestId('movie-details')).toHaveAttribute('data-status', 'read');
      await remote.go('OK', 'player/seek/0');
      await expect(player).toHaveAttribute('data-movie', BBB);
      for (let i = 0; i < 4; i += 1) await remote.press('RIGHT');
      await expect(player).toHaveAttribute('data-from', String(LEFT_MS));
      await expect(seek).toHaveAttribute('data-seeking', 'false');
      await remote.go('BACK', 'movie/actions/0');
      // Back on Home: "Continue watching" leads with it, its bar drawn; the focus on the tile it was played from.
      await remote.go('BACK', 'home/movies/0');
      await expect(home).toHaveAttribute('data-shelves', 'continue movies series more');
      await settled(home);
      await remote.expectFocus('home/movies/0');
      shown = await drawn(page);
      expect(shown.shelves.map((s) => s.title)).toEqual([says.continue, says.movies]);
      expect(shown.shelves[0]!.tiles).toEqual(['Big Buck Bunny']);
      await expect.poll(() => tileBar(page, 'home-continue-0')).toBe(6.7);
      // Its bar on the movies shelf too.
      await expect.poll(() => tileBar(page, 'home-movies-0')).toBe(6.7);
      expect(shown).toMatchObject({ scroll: [1920, 1080], outside: [], cut: [] });

      // UP: the tile; OK opens its details on "Resume from 0:40"; Back returns to the tile.
      await remote.go('UP', 'home/continue/0');
      await page.screenshot({ path: path.join(SHOTS, `home-continue-${locale}.png`), animations: 'disabled' });
      await remote.go('OK', 'movie/actions/0');
      await expect.poll(() => plain(page, 'movie-resume')).toBe(says.resume);
      await expect(page.getByTestId('movie-resume')).toHaveAttribute('data-state', 'focused');
      await remote.go('BACK', 'home/continue/0');
      await settled(home);

      // Home's header (step 96p1, ux-pass W6): UP from the first shelf reaches the live header's six buttons, "Live TV" where "Home" sits,
      // in the safe area, mirrored in Arabic. Settings opens over Home: Back returns to its button; DOWN to the shelf.
      await remote.go('UP', 'home/header/0');
      await expect(page.getByTestId('home-guide')).toHaveAttribute('data-state', 'focused');
      await expect(page.getByTestId('home-live')).toHaveText(says.live);
      const homeButtons = await page.locator('.home__header .live__end .z-button').evaluateAll((els) => els.map((el) => [el.getAttribute('data-testid'), Math.round(el.getBoundingClientRect().left)] as const));
      expect(homeButtons.map((b) => b[0])).toEqual(['home-guide', 'home-movies', 'home-series', 'home-live', 'home-search', 'home-settings']);
      if (language === 'ar') expect(homeButtons[0]![1]).toBeGreaterThan(homeButtons[5]![1]);
      else expect(homeButtons[0]![1]).toBeLessThan(homeButtons[5]![1]);
      expect(await drawn(page)).toMatchObject({ outside: [], cut: [] });
      for (let i = 1; i <= 5; i += 1) await remote.go(forward, `home/header/${i}`);
      await page.screenshot({ path: path.join(SHOTS, `home-header-buttons-${locale}.png`), animations: 'disabled' });
      await remote.go('OK', 'settings/items/0');
      await remote.go('BACK', 'home/header/5');
      await expect(home).toHaveAttribute('data-status', 'ready');
      await remote.go('DOWN', 'home/continue/0');

      // DOWN twice: the series, the shelves moved up one; OK on the first show opens its details; Back returns to it.
      await remote.go('DOWN', 'home/movies/0');
      await remote.go('DOWN', 'home/series/0');
      await expect(home).toHaveAttribute('data-top', '1');
      shown = await drawn(page);
      expect(shown.shelves.map((s) => s.title)).toEqual([says.movies, says.series]);
      expect(shown).toMatchObject({ outside: [], cut: [] });
      await remote.go(forward, 'home/series/1');
      await page.screenshot({ path: path.join(SHOTS, `home-series-${locale}.png`), animations: 'disabled' });
      await remote.go('OK', 'show/episodes/0');
      await expect(page.getByTestId('show-details')).toHaveAttribute('data-status', 'read');
      await expect(page.getByTestId('show-details')).toContainText('Lablo Test Series');
      await remote.go('BACK', 'show/seasons/0');
      await remote.go('BACK', 'home/series/1');

      // Back closes Home onto the header's "Home"; DOWN: the list.
      await remote.go('BACK', 'live/header/3');
      await expect(page.getByTestId('live-home')).toHaveAttribute('data-state', 'focused');
      await remote.go('DOWN', 'live/channels/0');
      // Opened again: read again, on the first shelf's first tile.
      await remote.go('UP', 'live/header/3');
      await remote.go('OK', 'home/continue/0');
      await settled(home);
      await expect(page.getByTestId('home-continue-0')).toContainText('Big Buck Bunny');
      // The green key on Home (step 96p1): Home closes and the guide opens on the list's row; Back returns to the list.
      await remote.go('GREEN', 'guide/grid/0');
      await expect(home).toHaveCount(0);
      await remote.go('BACK', 'live/channels/0');
      expect(errors).toEqual([]);
    });

    test(`"Recent channels": two channels played, the newest first; OK plays one from its group, Back returns to Home (${locale})`, async ({ page }) => {
      test.setTimeout(150_000);
      const errors = trackErrors(page);
      const says = SAYS[language];
      const ar = language === 'ar';
      const forward = ar ? 'LEFT' : 'RIGHT';
      // The channels' logos: a wide one (the mock's are 1x1), to see it whole above the name.
      await page.route('**/images/channel-*.png', (route) =>
        route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100"><rect width="400" height="100" fill="#d8dee6"/><rect x="12" y="12" width="76" height="76" fill="#2a9d8f"/></svg>' }),
      );
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      const home = page.getByTestId('home-screen');
      const name = page.getByTestId('player-name');

      // Lablo Kids Test from "Kids" (its one channel), then Lablo Test 2 Clock from every channel.
      await remote.go(ar ? 'RIGHT' : 'LEFT', 'live/rail/0');
      for (let i = 0; i < KIDS; i += 1) await remote.press('DOWN');
      await remote.expectFocus(`live/rail/${KIDS}`);
      await remote.press('OK');
      await expect(live).toHaveAttribute('data-category', String(KIDS));
      await remote.go('OK', 'player/actions/1');
      await expect(name).toHaveText('Lablo Kids Test');
      await remote.go('BACK', 'live/channels/0');
      // A channel played: "Recently watched" leads the rail now, one before "All channels" (step 92b).
      await remote.go('BACK', `live/rail/${KIDS + 1}`);
      for (let i = 0; i < KIDS; i += 1) await remote.press('UP');
      await remote.expectFocus('live/rail/1');
      await remote.press('OK');
      await expect(live).toHaveAttribute('data-category', '1');
      await remote.go('DOWN', 'live/channels/1');
      await remote.go('OK', 'player/actions/0');
      await expect(name).toHaveText('Lablo Test 2 Clock');
      await remote.go('BACK', 'live/channels/1');

      // Home: "Recent channels" first (nothing left part way), the newest first, as channel tiles.
      await remote.go('UP', 'live/channels/0');
      await remote.go('UP', 'live/header/0');
      for (let i = 1; i <= 3; i += 1) await remote.go(forward, `live/header/${i}`);
      await remote.go('OK', 'home/channels/0');
      await settled(home);
      await expect(home).toHaveAttribute('data-shelves', 'channels movies series more');
      let shown = await drawn(page);
      expect(shown.shelves[0]).toEqual({ title: says.channels, tiles: ['Lablo Test 2 Clock', 'Lablo Kids Test'] });
      expect(shown.shelves[1]!.title).toBe(says.movies);
      // The channels' shelf is shorter: the movies' title 204 + 32 px under its own.
      expect(shown).toMatchObject({ scroll: [1920, 1080], outside: [], cut: [], tops: [[134, 190], [370, 426]] });
      const box = (await page.getByTestId('home-channels-0').boundingBox())!;
      expect([box.width, box.height]).toEqual([264, 148]);
      // In Arabic the row starts on the right.
      const second = (await page.getByTestId('home-channels-1').boundingBox())!;
      if (ar) expect(second.x).toBeLessThan(box.x);
      else expect(second.x).toBeGreaterThan(box.x);
      await expect(page.getByTestId('home-channels-0')).toHaveAttribute('data-state', 'focused');
      // The logo whole, inside the tile above the name's caption.
      const logo = await page.getByTestId('home-channels-0').locator('.z-tile__image').evaluate((img) => {
        const style = getComputedStyle(img);
        // (Its padding inside the tile's box.)
        return [(img as HTMLImageElement).naturalWidth, style.objectFit, style.paddingTop, style.paddingBottom, (img as HTMLElement).offsetWidth === img.parentElement!.clientWidth];
      });
      expect(logo).toEqual([400, 'contain', '16px', '48px', true]);
      // The row as tall as its tiles.
      expect((await page.getByTestId('home-channels').boundingBox())!.height).toBe(148);
      await page.screenshot({ path: path.join(SHOTS, `home-channels-${locale}.png`), animations: 'disabled' });

      // OK on Lablo Kids Test: it plays from "Kids", the player over Home.
      await remote.go(forward, 'home/channels/1');
      await remote.go('OK', 'player/actions/0');
      await expect(name).toHaveText('Lablo Kids Test');
      // Back: Home again, the channel first now, the focus on it.
      await remote.go('BACK', 'home/channels/0');
      await settled(home);
      shown = await drawn(page);
      expect(shown.shelves[0]!.tiles).toEqual(['Lablo Kids Test', 'Lablo Test 2 Clock']);
      await expect(page.getByTestId('home-channels-0')).toHaveAttribute('data-state', 'focused');
      // Back closes Home onto "Home"; the live list shows "Kids", on its channel.
      await remote.go('BACK', 'live/header/3');
      await expect(live).toHaveAttribute('data-category', String(KIDS + 1));
      await remote.go('DOWN', 'live/channels/0');

      // A relaunch plays the last channel (step 20c1); the list is kept (the profile, version 7).
      await page.reload();
      await remote.expectFocus('player/actions/1');
      await expect(name).toHaveText('Lablo Kids Test');
      await remote.go('BACK', 'live/channels/0');
      // An Arabic TV's first start after a play: the prayer offer (step 96j3) once the player closed; "Not now".
      if (ar) await answerTip(page, 'prayer-offer', () => remote.press('BACK'));
      await settled(live);
      await remote.go('UP', 'live/header/0');
      for (let i = 1; i <= 3; i += 1) await remote.go(forward, `live/header/${i}`);
      await remote.go('OK', 'home/channels/0');
      await settled(home);
      shown = await drawn(page);
      expect(shown.shelves[0]!.tiles).toEqual(['Lablo Kids Test', 'Lablo Test 2 Clock']);
      // (The mock's streams never play.)
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });
  }
});

/** The catch-up channel whose programmes "Coming up for you" (step 68e2) shows: 101, the panel's first. */
const CHANNEL = ordered[0]!;
const MINUTE = 60_000;

/** 101's programmes starting at `from` (ms) or later, `n` of them, in minutes. */
function startingFrom(from: number, n: number): { start: number; end: number; title: string }[] {
  return programmes(guideOf(CHANNEL)!, from, from + 24 * 60 * MINUTE)
    .filter((p) => p.start >= from)
    .slice(0, n)
    .map((p) => ({ start: p.start / MINUTE, end: p.stop / MINUTE, title: p.title }));
}

/** The reminders the stored profile holds: each one's start (minutes). */
function storedStarts(page: Page): Promise<number[]> {
  return page.evaluate(
    () =>
      new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const list = (req.result as { doc?: { reminders?: { start: number }[] } } | undefined)?.doc?.reminders ?? [];
            resolve(list.map((r) => r.start));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** "Coming up for you"'s tiles as drawn: the title, the line under it, the channel's name at the top (when no logo shows). */
function comingTiles(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^="home-coming-"].z-tile')).map((tile) => ({
      title: tile.querySelector('.z-tile__title')?.textContent ?? '',
      line: tile.querySelector('.z-tile__subtitle')?.textContent ?? '',
      channel: tile.querySelector('.home__programme-channel')?.textContent ?? null,
      logo: tile.querySelector('.z-tile__image') !== null,
    })),
  );
}

test.describe('"Coming up for you" (RELAY step 68e2)', () => {
  for (const [locale, language] of [
    ['en-US', 'en'],
    ['ar-SA', 'ar'],
  ] as const) {
    test(`main's reminders lead Home, soonest first; OK opens their details over Home: "Reminder set" takes one out, "Watch the channel" plays it, Back returns to Home (${locale})`, async ({ page }) => {
      test.setTimeout(150_000);
      const errors = trackErrors(page);
      const says = SAYS[language];
      const forward = language === 'ar' ? 'LEFT' : 'RIGHT';
      // The channels' logos: a wide one (the mock's are 1x1), to see it whole above the caption.
      await page.route('**/images/channel-*.png', (route) =>
        route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100"><rect width="400" height="100" fill="#d8dee6"/><rect x="12" y="12" width="76" height="76" fill="#2a9d8f"/></svg>' }),
      );
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      // 101's next two programmes starting ten minutes on at least (no alert comes during the test), and one a day on.
      const now = Date.now();
      const [first, second] = startingFrom(now + 10 * MINUTE, 2);
      const [later] = startingFrom(now + 26 * 60 * MINUTE, 1);
      const key = xtreamKey('s1', 'live', CHANNEL.id);
      const reminders = [first!, second!, later!].map((p) => ({ key, start: p.start, end: p.end, title: p.title }));
      await restartWith(page, { reminders }, `/?locale=${locale}`);
      await expect(live).toHaveAttribute('data-status', 'ready');
      await settled(live);
      const home = page.getByTestId('home-screen');
      const dialog = page.getByTestId('programme');

      // Home: "Coming up for you" first, the soonest first, the focus on it.
      await remote.press('UP');
      await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '')).toMatch(/^live\/header\/\d+$/);
      const at = Number((await page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '')).split('/')[2]);
      for (let i = at + 1; i <= 3; i += 1) await remote.go(forward, `live/header/${i}`);
      await remote.go('OK', 'home/coming/0');
      await settled(home);
      await expect(home).toHaveAttribute('data-shelves', /^coming /);
      const shown = await drawn(page);
      expect(shown.shelves[0]!.title).toBe(says.coming);
      expect(shown).toMatchObject({ scroll: [1920, 1080], outside: [], cut: [] });
      // The shelf as tall as "Recent channels": the next shelf's title 204 + 32 px under its own.
      expect(shown.tops[0]).toEqual([134, 190]);
      expect(shown.tops[1]![0]).toBe(370);
      const tiles = await comingTiles(page);
      expect(tiles.map((t) => t.title)).toEqual([first!.title, second!.title, later!.title]);
      const today = (start: number): boolean => new Date(start * MINUTE).toDateString() === new Date(now).toDateString();
      for (const [i, p] of [first!, second!, later!].entries()) {
        const line = tiles[i]!.line.replace(MARKS, '');
        // "Today" and its time, or the weekday: our words, never cut.
        if (today(p.start)) expect(line.startsWith(`${says.today} `)).toBe(true);
        else expect(line).not.toContain(says.today);
        expect(line).toMatch(/\d{1,2}:\d{2}/);
      }
      // The logo whole above the two-line caption: no name over it.
      expect(tiles[0]).toMatchObject({ logo: true, channel: null });
      const box = (await page.getByTestId('home-coming-0').boundingBox())!;
      expect([box.width, box.height]).toEqual([264, 148]);
      const second0 = (await page.getByTestId('home-coming-1').boundingBox())!;
      if (language === 'ar') expect(second0.x).toBeLessThan(box.x);
      else expect(second0.x).toBeGreaterThan(box.x);
      const logo = await page.getByTestId('home-coming-0').locator('.z-tile__image').evaluate((img) => {
        const style = getComputedStyle(img);
        return [(img as HTMLImageElement).naturalWidth, style.objectFit, style.paddingTop, style.paddingBottom];
      });
      expect(logo).toEqual([400, 'contain', '12px', '78px']);
      await page.screenshot({ path: path.join(SHOTS, `home-coming-${locale}.png`), animations: 'disabled' });

      // OK on the first: the guide's details over Home, "Remove reminder" focused under the
      // "Reminder set" line, no "Wrong guide?".
      await remote.go('OK', 'home-programme/actions/0');
      await expect(dialog).toBeVisible();
      await expect(page.getByTestId('programme-remind')).toHaveText(says.unremind);
      await expect(page.getByTestId('programme-reminded')).toHaveText(says.reminded);
      await expect(page.getByTestId('programme-watch')).toBeVisible();
      await expect(page.getByTestId('programme-map')).toHaveCount(0);
      await expect(home).toBeVisible();
      // OK: "Remind me"; the profile and the shelf lose it, the dialog stays.
      await remote.press('OK');
      await expect(page.getByTestId('programme-remind')).toHaveText(says.remind);
      await expect.poll(() => storedStarts(page)).toEqual([second!.start, later!.start]);
      await expect.poll(async () => (await comingTiles(page)).map((t) => t.title)).toEqual([second!.title, later!.title]);
      await remote.expectFocus('home-programme/actions/0');
      // Back: on the tile in its place.
      await remote.go('BACK', 'home/coming/0');
      await expect(dialog).toHaveCount(0);

      // "Follow" on the next (step 96q2): My teams over Home, its add form filled in, "Follow" focused; Back twice returns to the tile.
      await remote.go('OK', 'home-programme/actions/0');
      await remote.go(forward, 'home-programme/actions/1');
      await expect(page.getByTestId('programme-follow')).toHaveText(says.follow);
      await remote.go('OK', 'follow-add/actions/0');
      await expect(page.locator('#follow-text-input')).toHaveValue(second!.title);
      await expect(dialog).toHaveCount(0);
      await remote.go('BACK', 'follows/rows/0');
      await remote.go('BACK', 'home/coming/0');

      // "Watch the channel" on the next: 101 plays, the player over Home; Back returns to Home.
      await remote.go('OK', 'home-programme/actions/0');
      await remote.go(forward, 'home-programme/actions/1');
      await remote.go(forward, 'home-programme/actions/2');
      await remote.go('OK', 'player/actions/1');
      await expect(page.getByTestId('player-name')).toHaveText(CHANNEL.name);
      await remote.go('BACK', 'home/coming/0');
      await settled(home);
      expect((await comingTiles(page)).map((t) => t.title)).toEqual([second!.title, later!.title]);
      // Back closes Home onto "Home".
      await remote.go('BACK', 'live/header/3');
      // (The mock's streams never play.)
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });
  }
});

for (const locale of ['en-US', 'ar-SA'] as const) {
  const forward = locale === 'ar-SA' ? 'LEFT' : 'RIGHT';

  /**
   * "Get more from Lablo" (step 96q1, ux-pass L6): a new profile's last shelf. Its first tile opens
   * My teams' add form, Back twice returns to the tile; "Hide this row" takes the row away, and it
   * is still gone after a restart.
   */
  test(`Home's "Get more from Lablo" opens a feature and hides for good (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const home = page.getByTestId('home-screen');
    const openHome = async (): Promise<void> => {
      await remote.expectFocus('live/channels/0');
      await remote.go('UP', 'live/header/0');
      for (let i = 1; i <= 3; i += 1) await remote.go(forward, `live/header/${i}`);
      await remote.go('OK', 'home/movies/0');
      await settled(home);
    };
    await openHome();
    await remote.go('DOWN', 'home/series/0');
    await remote.go('DOWN', 'home/more/0');
    // Arabic is a prayer market: its invitation comes second, and "profiles" waits its turn.
    const names = locale === 'ar-SA' ? ['follow', 'prayer', 'phone', 'hide'] : ['follow', 'phone', 'viewers', 'hide'];
    expect(await page.getByTestId('home-shelf-more').locator('.z-tile').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-testid')))).toEqual(names.map((name) => `home-more-${name}`));
    const shown = await drawn(page);
    expect(shown).toMatchObject({ outside: [], cut: [] });
    // Focused, the whole tile takes the focus fill, its words and icon the colour on it.
    const colours = await page.getByTestId('home-more-follow').evaluate((tile) => {
      const root = getComputedStyle(document.documentElement);
      const probe = document.createElement('i');
      document.body.appendChild(probe);
      const of = (name: string): string => {
        probe.style.color = root.getPropertyValue(name);
        return getComputedStyle(probe).color;
      };
      const want = [of('--color-focus'), of('--color-on-focus'), of('--color-on-focus')];
      probe.remove();
      return { want, got: [getComputedStyle(tile).backgroundColor, getComputedStyle(tile.querySelector('.z-tile__title')!).color, getComputedStyle(tile.querySelector('svg')!).fill] };
    });
    expect(colours.got).toEqual(colours.want);
    await page.screenshot({ path: path.join(SHOTS, `home-more-${locale}.png`), animations: 'disabled' });

    await remote.go('OK', 'follow-add/field/0');
    await remote.go('BACK', 'follows/rows/0');
    await remote.go('BACK', 'home/more/0');

    for (let i = 1; i <= 3; i += 1) await remote.go(forward, `home/more/${i}`);
    await remote.go('OK', 'home/series/0');
    await expect(home).toHaveAttribute('data-shelves', 'movies series');
    await page.reload();
    await openHome();
    await expect(home).toHaveAttribute('data-shelves', 'movies series');
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}
