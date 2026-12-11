import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * Search opened from a screen (RELAY step 92e; Omar's Q3, 2026-12-11): from Live, Movies and
 * Series it opens set to that screen's kind, and to the category on show, if it is one of the
 * provider's. The mock's panel:
 * - Live on "Test News" (its header's Search, then BLUE from the list): "Live" chosen, the line
 *   "In Test News" between the field and the results, "lablo" finds that group's 4 channels alone
 *   (the keyboard's Done goes DOWN, as everywhere: to "Search everything", the grid one further);
 *   UP from the grid reaches "Search everything", OK: "All", the line gone, the focus on the field,
 *   and the 11 "lablo" has everywhere (9 channels, the film, the show);
 * - Live on "All channels" and Movies on "Recently added" (not a category): the kind alone;
 * - Movies on "Test Patterns": UP from the grid's first row to the header's Search, OK: "Movies",
 *   "In Test Patterns", one film; DOWN from the field to "Search everything";
 * - Series on "Test Series | مسلسلات تجريبية", BLUE: "Series", that category.
 * Back returns to where Search was opened. Screenshots in artifacts/screenshots.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

const SAYS = {
  en: { in: (name: string) => `In ${name}`, everything: 'Search everything' },
  ar: { in: (name: string) => `في ${name}`, everything: 'ابحث في كل شيء' },
} as const;

/** "Test News"'s channels with "lablo" in their names (the mock's catalog.yaml). */
const NEWS = ['Lablo Prueba ES - Carta de ajuste', 'Lablo Test 1 SMPTE', 'Lablo Test 2 Clock', 'Lablo Test FR - Mire'];
/** "lablo" everywhere: 9 channels (not the Arabic names), "Lablo Test Pattern 4K HEVC" and "Lablo Test Series". */
const EVERYWHERE = 11;

interface Line {
  readonly name: string;
  readonly button: string;
  /** The line under the field's note, the results under the line (px; null: no results drawn). */
  readonly underNote: number;
  readonly overResults: number | null;
  readonly outside: boolean;
}

/** The category's line as drawn. */
function readLine(page: Page): Promise<Line> {
  return page.evaluate((safe) => {
    const line = document.querySelector('[data-testid=search-scope]')!.getBoundingClientRect();
    const note = document.querySelector('[data-testid=search-field] .z-field__note')!.getBoundingClientRect();
    const results = document.querySelector('[data-testid=search-results]');
    return {
      name: document.querySelector('[data-testid=search-scope-name]')!.textContent ?? '',
      button: document.querySelector('[data-testid=search-everything]')!.textContent ?? '',
      underNote: Math.round(line.top - note.bottom),
      overResults: results === null ? null : Math.round(results.getBoundingClientRect().top - line.bottom),
      outside: line.left < safe.left - 0.5 || line.right > safe.right + 0.5 || line.top < safe.top - 0.5 || line.bottom > safe.bottom + 0.5,
    };
  }, SAFE);
}

/** OK on the field, `text` typed on the desktop keyboard, the answer in (`results` found); then OK (the keyboard's done: to `first`). */
async function searchFor(remote: RemoteDriver, root: Locator, text: string, results: number, first: string): Promise<void> {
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
  await remote.expectFocus(first);
}

/** The grid's tiles' names, in order. */
function gridNames(root: Locator): Promise<string[]> {
  return root.locator('[data-testid=search-results] .z-tile__title').allTextContents().then((names) => names.map(stripIsolates));
}

/** The rail entry named `name` on the Movies or Series screen (`screen`), from the rail's top. */
async function toRailEntry(remote: RemoteDriver, screen: 'movies' | 'series', name: string): Promise<number> {
  const labels = (await remote.page.locator(`[data-testid^=${screen}-chip-] .z-chip__label`).allTextContents()).map(stripIsolates);
  const at = labels.indexOf(name);
  expect(at, `"${name}" on the ${screen} rail (${labels.join(', ')})`).toBeGreaterThan(0);
  for (let i = 1; i <= at; i += 1) await remote.go('DOWN', `${screen}/rail/${i}`);
  return at;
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

test.describe('search opened from a screen, on its kind and category (RELAY step 92e)', () => {
  for (const [locale, language] of [
    ['en-US', 'en'],
    ['ar-SA', 'ar'],
  ] as const) {
    test(`from Live, Movies and Series, and "Search everything" (${locale})`, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = trackErrors(page);
      const says = SAYS[language];
      const forward = language === 'ar' ? 'LEFT' : 'RIGHT';
      const back = language === 'ar' ? 'RIGHT' : 'LEFT';
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      const root = page.getByTestId('search-screen');

      await test.step('Live on "Test News", its header\'s Search: "Live", that group alone; "Search everything" widens it', async () => {
        await remote.go(back, 'live/rail/0');
        await remote.go('DOWN', 'live/rail/1');
        await remote.go('OK', 'live/channels/0');
        await expect(live).toHaveAttribute('data-category', '1');
        await remote.go('UP', 'live/header/0');
        for (let i = 1; i <= 4; i += 1) await remote.go(forward, `live/header/${i}`);
        await remote.go('OK', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'live');
        await expect(root).toHaveAttribute('data-scoped', 'true');
        await expect(root.locator('.search__filters .z-chip.is-selected')).toHaveCount(1);
        await expect(root.locator('.search__filters .z-chip').nth(1)).toHaveClass(/is-selected/);
        let line = await readLine(page);
        expect(stripIsolates(line.name)).toBe(says.in('Test News'));
        expect(line.button).toBe(says.everything);
        expect(line.outside).toBe(false);
        // "lablo": the group's 4 channels (of the 9 with it), as a grid under the line. The keyboard's Done goes DOWN,
        // as on every screen: to "Search everything", the results one further down.
        await searchFor(remote, root, 'lablo', NEWS.length, 'search/scope/0');
        await remote.go('DOWN', 'search/results/0');
        await expect(root).toHaveAttribute('data-layout', 'live');
        expect((await gridNames(root)).sort()).toEqual(NEWS);
        line = await readLine(page);
        expect(line.underNote).toBeGreaterThanOrEqual(16);
        expect(line.overResults).toBeGreaterThanOrEqual(16);
        await page.screenshot({ path: path.join(SHOTS, `search-from-live-${locale}.png`), animations: 'disabled' });
        // UP from the grid: "Search everything"; OK: "All", no line, the focus on the field, everything found.
        await remote.go('UP', 'search/scope/0');
        await expect(page.getByTestId('search-everything')).toHaveAttribute('data-state', 'focused');
        await remote.go('OK', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'all');
        await expect(root).toHaveAttribute('data-scoped', 'false');
        await expect(page.getByTestId('search-scope')).toHaveCount(0);
        await expect(root).toHaveAttribute('data-count', String(EVERYWHERE));
        await expect(root).toHaveAttribute('data-rows', 'live movie series');
        await expect(root).toHaveAttribute('data-answered', 'lablo');
        // Back: the header's Search, the list still on "Test News".
        await remote.go('BACK', 'live/header/4');
        await expect(live).toHaveAttribute('data-category', '1');
        await remote.go('DOWN', 'live/channels/0');
      });

      await test.step('BLUE from the list on "Test News": the same; on "All channels": "Live" alone', async () => {
        await remote.go('BLUE', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'live');
        await expect(root).toHaveAttribute('data-scoped', 'true');
        expect(stripIsolates((await readLine(page)).name)).toBe(says.in('Test News'));
        // DOWN from the field: "Search everything"; UP: the field again.
        await remote.go('DOWN', 'search/scope/0');
        await remote.go('UP', 'search/field/0');
        await remote.go('BACK', 'live/channels/0');
        await remote.go(back, 'live/rail/1');
        await remote.go('UP', 'live/rail/0');
        await remote.go('OK', 'live/channels/0');
        await expect(live).toHaveAttribute('data-category', '0');
        await remote.go('BLUE', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'live');
        await expect(root).toHaveAttribute('data-scoped', 'false');
        await expect(page.getByTestId('search-scope')).toHaveCount(0);
        // DOWN from the field with no line and nothing found: nowhere.
        await remote.press('DOWN');
        await remote.expectFocus('search/field/0');
        await remote.go('BACK', 'live/channels/0');
      });

      await test.step('Movies on "Recently added", BLUE: "Movies" alone', async () => {
        // (UP lands on the header's button focused last: "Search".)
        await remote.go('UP', 'live/header/4');
        for (let i = 3; i >= 1; i -= 1) await remote.go(back, `live/header/${i}`);
        await remote.go('OK', 'movies/grid/0');
        const movies = page.getByTestId('movies-screen');
        await settled(movies);
        await expect(movies).toHaveAttribute('data-category', '0');
        await remote.go('BLUE', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'movie');
        await expect(root).toHaveAttribute('data-scoped', 'false');
        await remote.go('BACK', 'movies/grid/0');
      });

      await test.step('Movies on "Test Patterns", UP to the header\'s Search: "Movies" in that category; DOWN, OK: everything', async () => {
        const movies = page.getByTestId('movies-screen');
        await remote.go(back, 'movies/rail/0');
        const at = await toRailEntry(remote, 'movies', 'Test Patterns');
        await remote.go('OK', 'movies/grid/0');
        await expect(movies).toHaveAttribute('data-category', String(at));
        await settled(movies);
        // UP from the grid's first row: the header's Search (a magnifier with the blue dot).
        await remote.go('UP', 'movies/header/0');
        await expect(page.getByTestId('movies-search')).toHaveAttribute('data-state', 'focused');
        await page.screenshot({ path: path.join(SHOTS, `search-from-movies-header-${locale}.png`), animations: 'disabled' });
        await remote.go('OK', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'movie');
        await expect(root).toHaveAttribute('data-scoped', 'true');
        expect(stripIsolates((await readLine(page)).name)).toBe(says.in('Test Patterns'));
        await searchFor(remote, root, 'lablo', 1, 'search/scope/0');
        await remote.go('DOWN', 'search/results/0');
        expect(await gridNames(root)).toEqual(['Lablo Test Pattern 4K HEVC']);
        const line = await readLine(page);
        expect(line.underNote).toBeGreaterThanOrEqual(16);
        expect(line.overResults).toBeGreaterThanOrEqual(16);
        await page.screenshot({ path: path.join(SHOTS, `search-from-movies-${locale}.png`), animations: 'disabled' });
        // Back from the grid: the field; DOWN: "Search everything"; OK widens it.
        await remote.go('BACK', 'search/field/0');
        await remote.go('DOWN', 'search/scope/0');
        await remote.go('OK', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'all');
        await expect(root).toHaveAttribute('data-scoped', 'false');
        await expect(root).toHaveAttribute('data-count', String(EVERYWHERE));
        // Back: the header's Search; DOWN: the grid again.
        await remote.go('BACK', 'movies/header/0');
        await remote.go('DOWN', 'movies/grid/0');
        await remote.go('BACK', 'movies/rail/' + String(at));
        await remote.go('BACK', 'live/header/1');
      });

      await test.step('Series on "Test Series | مسلسلات تجريبية", BLUE: "Series" in that category', async () => {
        await remote.go(forward, 'live/header/2');
        await remote.go('OK', 'series/grid/0');
        const series = page.getByTestId('series-screen');
        await settled(series);
        await remote.go(back, 'series/rail/0');
        const name = 'Test Series | مسلسلات تجريبية';
        const at = await toRailEntry(remote, 'series', name);
        await remote.go('OK', 'series/grid/0');
        await expect(series).toHaveAttribute('data-category', String(at));
        await remote.go('BLUE', 'search/field/0');
        await expect(root).toHaveAttribute('data-filter', 'series');
        await expect(root).toHaveAttribute('data-scoped', 'true');
        expect(stripIsolates((await readLine(page)).name)).toBe(says.in(name));
        await searchFor(remote, root, 'lablo', 1, 'search/scope/0');
        await remote.go('DOWN', 'search/results/0');
        expect(await gridNames(root)).toEqual(['Lablo Test Series']);
        expect((await readLine(page)).outside).toBe(false);
        await page.screenshot({ path: path.join(SHOTS, `search-from-series-${locale}.png`), animations: 'disabled' });
        await remote.go('BACK', 'search/field/0');
        await remote.go('BACK', 'series/grid/0');
      });

      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });
  }
});
