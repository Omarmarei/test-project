import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { ordered, rows } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { chooseAll } from './search-steps';

/**
 * The screen the views are sized for (RELAY step 102d3), through createApp's `shape.screen`: the
 * desktop loop's `?viewport=` (apps/tv/src/dev/dev-screen.ts) stands in for a touch screen, and
 * `window.labloScreen` for its turning. The live list draws the rows its zone has in view, so the
 * rows drawn show the sizes reached the screen's state; the guide's and the movies grid's too
 * (their `data-span` and `data-columns`). The CSS stays the TV's: only counts are
 * checked here; the touch project (step 102e) sees the screens as drawn.
 */
let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** `?viewport=1920x720` with the TV's 5% margins: 720 - 2 x 36 - the header's 80 = 568 px of body, 6 rows of 88 + 8 (`liveSizes`). */
const SHORT = 6;
/** The TV's 1920x1080: 9 rows. */
const TV = 9;

/** The list's row indexes drawn. */
async function drawn(page: Parameters<typeof rows>[0]): Promise<number[]> {
  return (await rows(page)).map((row) => row.index);
}

test('sizes the live list for the screen it starts on, and again when the screen changes', async ({ page }) => {
  const errors = trackErrors(page);
  // (The mock's 11 channels fill both windows.)
  expect(ordered.length).toBeGreaterThan(TV);
  const root = await addXtreamAndWatch(new RemoteDriver(page), { host, username: U, password: P }, 'locale=en-US&viewport=1920x720');
  await settled(root);
  await expect.poll(() => drawn(page)).toEqual(Array.from({ length: SHORT }, (_v, i) => i));
  // The screen turns: the TV's size, its 9 rows.
  await page.evaluate(() => (window as unknown as { labloScreen(width: number, height: number): void }).labloScreen(1920, 1080));
  await expect.poll(() => drawn(page)).toEqual(Array.from({ length: TV }, (_v, i) => i));
  // And back.
  await page.evaluate(() => (window as unknown as { labloScreen(width: number, height: number): void }).labloScreen(1920, 720));
  await expect.poll(() => drawn(page)).toEqual(Array.from({ length: SHORT }, (_v, i) => i));
  expect(errors).toEqual([]);
});

/** Turns the screen to `width` x `height` (the TV's 5% margins). */
async function turn(page: Parameters<typeof rows>[0], width: number, height: number): Promise<void> {
  await page.evaluate(([w, h]) => (window as unknown as { labloScreen(width: number, height: number): void }).labloScreen(w!, h!), [width, height]);
}

test('sizes the guide for the screen it starts on, and again when the screen changes while it is open', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // 1280x720: 538 px under the header, 5 rows of 80 + 8; 1152 - 408 = 744 px across, 2 slots of 330 (`guideShape`).
  const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US&viewport=1280x720');
  await settled(root);
  await remote.go('UP', 'live/header/0');
  await remote.go('OK', 'guide/grid/0');
  const grid = page.getByTestId('guide-screen').getByTestId('guide');
  const drawnRows = (): Promise<number> => grid.locator('.z-guide__row').count();
  await expect(grid).toHaveAttribute('data-span', '60');
  await expect.poll(drawnRows).toBe(5);
  // The TV's screen: two hours, 9 rows.
  await turn(page, 1920, 1080);
  await expect(grid).toHaveAttribute('data-span', '120');
  await expect.poll(drawnRows).toBe(TV);
  await expect(page.getByTestId('guide-screen')).toHaveAttribute('data-index', '0');
  expect(errors).toEqual([]);
});

test('sizes the movies grid for the screen it starts on, and again when the screen changes while it is open', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // 1280x720: 680 px beside the rail, 3 posters of 184 + 24; 568 px of body, 1 row of 276 + 24 (`moviesSizes`).
  const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US&viewport=1280x720');
  await settled(root);
  await remote.go('UP', 'live/header/0');
  await remote.go('RIGHT', 'live/header/1');
  await remote.go('OK', 'movies/grid/0');
  const grid = page.getByTestId('movies-grid');
  await settled(page.getByTestId('movies-screen'));
  const drawnRows = (): Promise<number> => grid.locator('.z-vgrid__row').count();
  await expect(grid).toHaveAttribute('data-columns', '3');
  // (The mock's movies fill more than a row of 3.)
  const count = Number(await grid.getAttribute('data-count'));
  expect(count).toBeGreaterThan(3);
  await expect.poll(drawnRows).toBe(1);
  // Taller, 1280x1080: 3 rows in view, as many as the movies fill.
  await turn(page, 1280, 1080);
  await expect.poll(drawnRows).toBe(Math.min(3, Math.ceil(count / 3)));
  // The TV's screen: 6 across.
  await turn(page, 1920, 1080);
  await expect(grid).toHaveAttribute('data-columns', '6');
  await expect.poll(drawnRows).toBe(Math.min(3, Math.ceil(count / 6)));
  await expect(page.getByTestId('movies-screen')).toBeVisible();
  expect(errors).toEqual([]);
});

test('sizes Home for the screen it starts on, and again when the screen changes while it is open', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // 1280x720: 568 px of body, one shelf of 332 (`homeSizes`); 1152 px across, 5 posters of 184 + 24.
  const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US&viewport=1280x720');
  await settled(root);
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 3; i += 1) await remote.go('RIGHT', `live/header/${i}`);
  await remote.press('OK');
  const home = page.getByTestId('home-screen');
  await settled(home);
  const shelvesDrawn = (): Promise<number> => home.locator('.home__shelf').count();
  // (The mock fills more than one shelf.)
  expect((await home.getAttribute('data-shelves'))!.split(' ').length).toBeGreaterThan(1);
  await expect.poll(shelvesDrawn).toBe(1);
  // The TV's screen: two shelves.
  await turn(page, 1920, 1080);
  await expect.poll(shelvesDrawn).toBe(2);
  // And back: one again, the focus where it was.
  const focused = await home.getAttribute('data-zone');
  await turn(page, 1280, 720);
  await expect.poll(shelvesDrawn).toBe(1);
  await expect(home).toHaveAttribute('data-zone', focused!);
  await expect(home.locator(`[data-testid="home-shelf-${focused}"]`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('sizes Search for the screen it starts on, and again when the screen changes while it is open', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  // 1280x720: 402 px under the field, one row of "All" (`rowsShown`); 1152 px across, 4 logos of 264 + 24.
  const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US&viewport=1280x720');
  await settled(root);
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 4; i += 1) await remote.go('RIGHT', `live/header/${i}`);
  await remote.go('OK', 'search/field/0');
  const search = page.getByTestId('search-screen');
  await chooseAll(remote, false);
  await remote.go('OK', 'search/field/0');
  await expect(search).toHaveAttribute('data-editing', 'search-field');
  await page.keyboard.type('lablo test');
  await expect(search).toHaveAttribute('data-answered', 'lablo test');
  await settled(search);
  await expect(search).toHaveAttribute('data-rows', 'live movie series');
  const rowsDrawn = (): Promise<number> => search.locator('.search__shelf').count();
  const logos = (): Promise<number> => page.getByTestId('search-row-live').locator('.z-tile').count();
  await expect.poll(rowsDrawn).toBe(1);
  await expect.poll(logos).toBe(4);
  // The TV's screen: two rows, six logos (the mock's 8 channels fill both).
  await turn(page, 1920, 1080);
  await expect.poll(rowsDrawn).toBe(2);
  await expect.poll(logos).toBe(6);
  expect(errors).toEqual([]);
});

test("without `?viewport=` the list has the TV screen's rows, and there is no way to change it", async ({ page }) => {
  const root = await addXtreamAndWatch(new RemoteDriver(page), { host, username: U, password: P }, 'locale=en-US');
  await settled(root);
  await expect.poll(() => drawn(page)).toEqual(Array.from({ length: TV }, (_v, i) => i));
  expect(await page.evaluate(() => 'labloScreen' in window)).toBe(false);
});
