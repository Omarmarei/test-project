import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { stripIsolates } from '../packages/core/src/bidi';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * The Library tab on a phone (RELAY step 103f2): the movies or series screen drawn for touch over
 * the TV's (hidden under it): Movies and Series as two chips and the search, the rail's entries as
 * chips, the posters 2 a row on a phone and more on a tablet. A tap is OK on the TV zone's item (an
 * entry shown, a movie's details, the search), so the focus ids stay the TV's (`movies/grid/N`).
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

/** The live navigator's focus as the phone walk reads it: `screen/zone/index` on `#app > [data-screen]`. */
const focusId = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const main = document.querySelector('#app > [data-screen]');
    return main === null ? '' : `${main.getAttribute('data-screen')}/${main.getAttribute('data-zone')}/${main.getAttribute('data-index')}`;
  });

/** Text-fit of the touch Library, what the scrolling cuts hidden: the posters at the grid's edge, the chips at their row's (it scrolls sideways). */
async function libraryFits(page: Page, where: string): Promise<void> {
  const whole = await page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>('[data-testid=touch-library-grid]')!.getBoundingClientRect();
    let shown = 0;
    for (const tile of document.querySelectorAll<HTMLElement>('.tk-library__tile')) {
      const box = tile.getBoundingClientRect();
      if (box.top < grid.top - 1 || box.bottom > grid.bottom + 1) tile.style.visibility = 'hidden';
      else shown += 1;
    }
    for (const chip of document.querySelectorAll<HTMLElement>('[data-testid=touch-library] .tk-live__group-item')) {
      const a = chip.getBoundingClientRect();
      const b = chip.parentElement!.getBoundingClientRect();
      if (a.left < b.left - 1 || a.right > b.right + 1) chip.style.visibility = 'hidden';
    }
    return shown;
  });
  expect(whole, `${where}: posters whole in view`).toBeGreaterThan(0);
  expect(await misfits(page, '[data-testid=touch-library]'), where).toEqual([]);
  await page.evaluate(() => {
    for (const item of document.querySelectorAll<HTMLElement>('.tk-library__tile, [data-testid=touch-library] .tk-live__group-item')) item.style.visibility = '';
  });
}

for (const { locale, dir, words } of [
  { locale: 'en-US', dir: 'ltr', words: EN },
  { locale: 'ar-SA', dir: 'rtl', words: AR },
] as const) {
  test(`the Library on a phone, ${locale}: Movies and Series, the entries, the posters, a tap is OK (RELAY step 103f2)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true }, `/?ui=touch&locale=${locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    const tabs = page.getByTestId('touch-tabs');

    // The Library: the movies first, over the TV's screen, which is hidden under it; the tab marked.
    await tabs.locator('[data-tab="library"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^movies\//);
    const view = page.getByTestId('touch-library');
    await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await expect(view).toHaveAttribute('data-kind', 'movie');
    await expect(tabs.locator('[data-tab="library"]')).toHaveAttribute('aria-selected', 'true');
    expect(await page.locator('#app > .movies').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
    const viewBox = (await view.boundingBox())!;
    const tabsBox = (await tabs.boundingBox())!;
    expect(Math.round(viewBox.y + viewBox.height)).toBe(Math.round(tabsBox.y));
    expect(Math.round(viewBox.width)).toBe(360);

    // Movies and Series as two chips, Movies the one shown (outlined in the accent, never filled).
    const movieChip = view.getByTestId('touch-library-kind-movie');
    const seriesChip = view.getByTestId('touch-library-kind-series');
    await expect(movieChip).toHaveText(words['movies.title']);
    await expect(seriesChip).toHaveText(words['series.title']);
    await expect(movieChip).toHaveAttribute('aria-current', 'true');
    await expect(seriesChip).not.toHaveAttribute('aria-current', 'true');
    const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim());
    const chipColour = await movieChip.evaluate((el) => ({ border: getComputedStyle(el).borderTopColor, colour: getComputedStyle(el).color, fill: getComputedStyle(el).backgroundColor }));
    const accentRgb = await page.evaluate((value) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      document.body.appendChild(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return rgb;
    }, accent);
    expect(chipColour.border).toBe(accentRgb);
    expect(chipColour.colour).toBe(accentRgb);
    expect(chipColour.fill).not.toBe(accentRgb);

    // The entries: the TV rail's, in its order, with their counts; the one on show marked.
    const tvRail = page.locator('#app > .movies [data-testid=movies-rail] [data-testid^=movies-chip-]');
    const railCount = await tvRail.count();
    expect(railCount).toBeGreaterThan(1);
    const entries = view.getByTestId('touch-library-entries').locator('.tk-live__group');
    await expect(entries).toHaveCount(railCount);
    await expect(entries.first()).toHaveText(new RegExp(`^${words['movies.recent']}`));
    const shown = Number(await page.locator('#app > .movies').getAttribute('data-category'));
    await expect(entries.nth(shown)).toHaveAttribute('aria-current', 'true');

    // The posters: as many as the TV grid holds, 2 a row on the reading side, 2:3, 48 px and more to tap.
    const grid = view.getByTestId('touch-library-grid');
    await expect(grid).toHaveAttribute('data-columns', '2');
    const count = Number(await grid.getAttribute('data-count'));
    expect(count).toBeGreaterThan(2);
    const first = (await view.getByTestId('touch-library-tile-0').boundingBox())!;
    const second = (await view.getByTestId('touch-library-tile-1').boundingBox())!;
    const third = (await view.getByTestId('touch-library-tile-2').boundingBox())!;
    expect(dir === 'rtl' ? second.x < first.x : second.x > first.x, 'the next poster on the reading side').toBe(true);
    expect(Math.round(third.y)).toBeGreaterThan(Math.round(first.y + first.height) - 1);
    expect(first.height).toBeGreaterThanOrEqual(48);
    const art = (await view.getByTestId('touch-library-tile-0').locator('.tk-home__art').boundingBox())!;
    expect(Math.abs(art.height / art.width - 1.5)).toBeLessThan(0.02);
    // The TV grid's posters come for the tiles in view: none pending once it rests, and the first drawn.
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await expect(view.getByTestId('touch-library-tile-0').locator('.tk-home__image')).toHaveCount(1);
    await expect(view.getByTestId('touch-library-tile-0').locator('.tk-home__name')).not.toHaveText('');
    await libraryFits(page, `${locale} 360x800`);
    await page.screenshot({ path: path.join(SHOTS, `touch-library-${locale}-360x800.png`), animations: 'disabled' });

    // The grid scrolls to its end: the last poster drawn and in view.
    await grid.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const last = view.getByTestId(`touch-library-tile-${count - 1}`);
    await expect(last).toBeInViewport();

    // Another entry: its tap is OK on the rail's entry; the grid back at its top with that entry's posters.
    const other = shown === 0 ? 1 : 0;
    await entries.nth(other).tap();
    await expect(page.locator('#app > .movies')).toHaveAttribute('data-category', String(other));
    await expect(entries.nth(other)).toHaveAttribute('aria-current', 'true');
    await expect(grid).toHaveAttribute('data-first', '0');
    expect(await grid.evaluate((el) => el.scrollTop)).toBe(0);
    await expect(grid).toHaveAttribute('data-count', String(Number(await page.locator('#app > .movies [data-testid=movies-meta] [data-n]').getAttribute('data-n'))));

    // A poster's tap: its details (the touch page since 103f3, touch-movie.touch.ts); Back to the Library.
    await view.getByTestId('touch-library-tile-1').tap();
    await expect.poll(() => focusId(page)).toBe('movie/actions/0');
    await expect(view).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect.poll(() => focusId(page)).toMatch(/^movies\/grid\/1$/);
    await expect(view).toBeVisible();

    // The search: the TV's search on movies.
    await view.getByTestId('touch-library-search').tap();
    await expect.poll(() => focusId(page), { timeout: 15_000 }).toMatch(/^search/);
    await expect(tabs.locator('[data-tab="search"]')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect.poll(() => focusId(page)).toMatch(/^movies\//);

    // Series: its chip opens the series screen, the movies closed under it.
    await seriesChip.tap();
    await expect.poll(() => focusId(page)).toMatch(/^series\//);
    await expect(view).toHaveAttribute('data-kind', 'series');
    await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await expect(view.getByTestId('touch-library-kind-series')).toHaveAttribute('aria-current', 'true');
    await expect(view.getByTestId('touch-library-entries').locator('.tk-live__group').first()).toHaveText(new RegExp(`^${words['series.recent']}`));
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await libraryFits(page, `${locale} 360x800, series`);
    await page.screenshot({ path: path.join(SHOTS, `touch-library-series-${locale}-360x800.png`), animations: 'disabled' });
    expect(stripIsolates((await view.getByTestId('touch-library-tile-0').locator('.tk-home__name').textContent()) ?? '').trim()).not.toBe('');

    // Live, then the Library again: the series, the one last shown.
    await tabs.locator('[data-tab="live"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^live\//);
    await expect(view).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-touch-library'))).toBe(false);
    await tabs.locator('[data-tab="library"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^series\//);
    await expect(view).toHaveAttribute('data-kind', 'series');

    // A tablet: the Library beside the rail, more posters a row.
    await page.setViewportSize({ width: 800, height: 1280 });
    await expect(tabs).toHaveAttribute('data-placement', 'side');
    const rail = (await tabs.boundingBox())!;
    const wide = (await view.boundingBox())!;
    if (dir === 'rtl') expect(Math.round(wide.x + wide.width)).toBe(Math.round(rail.x));
    else expect(Math.round(wide.x)).toBe(Math.round(rail.x + rail.width));
    await expect.poll(async () => Number(await grid.getAttribute('data-columns'))).toBeGreaterThanOrEqual(4);
    await expect(view).toHaveAttribute('data-status', 'ready');
    await libraryFits(page, `${locale} 800x1280`);
    await page.screenshot({ path: path.join(SHOTS, `touch-library-${locale}-800x1280.png`), animations: 'disabled' });
    expect(errors).toEqual([]);
  });
}
