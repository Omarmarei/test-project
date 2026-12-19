import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { ordered, rows } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The screen the views are sized for (RELAY step 102d3), through createApp's `shape.screen`: the
 * desktop loop's `?viewport=` (apps/tv/src/dev/dev-screen.ts) stands in for a touch screen, and
 * `window.labloScreen` for its turning. The live list draws the rows its zone has in view, so the
 * rows drawn show the sizes reached the screen's state. The CSS stays the TV's: only counts are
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

test("without `?viewport=` the list has the TV screen's rows, and there is no way to change it", async ({ page }) => {
  const root = await addXtreamAndWatch(new RemoteDriver(page), { host, username: U, password: P }, 'locale=en-US');
  await settled(root);
  await expect.poll(() => drawn(page)).toEqual(Array.from({ length: TV }, (_v, i) => i));
  expect(await page.evaluate(() => 'labloScreen' in window)).toBe(false);
});
