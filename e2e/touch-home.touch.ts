import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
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
 * The Home tab on a phone (RELAY step 103f1): Home drawn for touch over the TV's (hidden under
 * it), every shelf one under the other, each shelf's tiles a row the finger scrolls sideways. A
 * tap on a tile is OK on it (a channel plays, a movie's details open); a programme of "Coming up
 * for you" opens the guide's details sheet (103e2) over the touch Home. The focus ids stay the
 * TV's (`home/<shelf>/N`).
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

const textOf = async (item: Locator): Promise<string> => stripIsolates((await item.textContent()) ?? '').trim();

/**
 * Text-fit of the touch Home, what the scrolling cuts hidden: the tiles cut at their row's edge
 * (the rows scroll sideways) and the shelves cut at the page's (it scrolls down).
 */
async function homeFits(page: Page, where: string): Promise<void> {
  const hidden = await page.evaluate(() => {
    const cut = (item: HTMLElement, box: HTMLElement): boolean => {
      const a = item.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      return a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1;
    };
    const body = document.querySelector<HTMLElement>('[data-testid=touch-home-body]')!;
    let shown = 0;
    for (const shelf of document.querySelectorAll<HTMLElement>('.tk-home__shelf')) {
      if (cut(shelf, body)) shelf.style.visibility = 'hidden';
      else shown += 1;
    }
    for (const tile of document.querySelectorAll<HTMLElement>('.tk-home__tile')) if (cut(tile, tile.parentElement!)) tile.style.visibility = 'hidden';
    return shown;
  });
  expect(hidden, `${where}: shelves whole in view`).toBeGreaterThan(0);
  expect(await misfits(page, '[data-testid=touch-home]'), where).toEqual([]);
  await page.evaluate(() => {
    for (const item of document.querySelectorAll<HTMLElement>('.tk-home__shelf, .tk-home__tile')) item.style.visibility = '';
  });
}

/** Back to the touch Home from a screen over it, as Android's Back. */
async function backToHome(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect.poll(() => focusId(page)).toMatch(/^home\//);
}

for (const { locale, dir, words } of [
  { locale: 'en-US', dir: 'ltr', words: EN },
  { locale: 'ar-SA', dir: 'rtl', words: AR },
] as const) {
  test(`Home on a phone, ${locale}: every shelf, a row the finger scrolls, a tap is OK (RELAY step 103f1)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true, tipsShown: ['follow-after-reminder'] }, `/?ui=touch&locale=${locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    const tabs = page.getByTestId('touch-tabs');

    // A channel played from the Live tab, for "Recent channels" (the restart keeps none).
    await page.getByTestId('touch-live').locator('.tk-list__row').nth(1).tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toMatch(/^live\//);

    // A reminder first, from the touch guide: a programme to come on the channel shown.
    await tabs.locator('[data-tab="guide"]').tap();
    const guide = page.getByTestId('touch-guide');
    await expect(guide).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await guide.locator('.tk-guide__item.is-coming .tk-guide__programme').first().tap();
    const sheet = page.getByTestId('touch-programme');
    await sheet.getByTestId('touch-programme-remind').tap();
    await expect(sheet.getByTestId('touch-programme-remind')).toHaveText(words['details.unremind']);
    await page.keyboard.press('Escape');
    await expect.poll(() => focusId(page)).toMatch(/^guide\//);

    // Home: over the TV's, which is hidden under it; the tab marked.
    await tabs.locator('[data-tab="home"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^home\//);
    const view = page.getByTestId('touch-home');
    await expect(view).toBeVisible();
    await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await expect(tabs.locator('[data-tab="home"]')).toHaveAttribute('aria-selected', 'true');
    expect(await page.locator('#app > .home').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
    await expect(view.locator('.tk-home__title')).toHaveText(words['home.title']);
    const viewBox = (await view.boundingBox())!;
    const tabsBox = (await tabs.boundingBox())!;
    expect(Math.round(viewBox.y + viewBox.height)).toBe(Math.round(tabsBox.y));
    expect(Math.round(viewBox.width)).toBe(360);

    // Every shelf Home has, in its order, each with its title and as many tiles as Home's zone.
    const shelves = (await page.locator('#app > .home').getAttribute('data-shelves'))!;
    await expect(view).toHaveAttribute('data-shelves', shelves);
    expect(shelves.split(' ')).toEqual(['coming', 'channels', 'movies', 'series', 'more']);
    for (const shelf of shelves.split(' ')) {
      const section = view.getByTestId(`touch-home-shelf-${shelf}`);
      await expect(section).toHaveCount(1);
      const count = Number(await section.getAttribute('data-count'));
      expect(count, shelf).toBeGreaterThan(0);
      await expect(section.locator('.tk-home__tile')).toHaveCount(count);
    }
    await expect(view.getByTestId('touch-home-shelf-coming').locator('.tk-home__shelf-title')).toHaveText(words['home.coming']);
    await expect(view.getByTestId('touch-home-shelf-movies').locator('.tk-home__shelf-title')).toHaveText(words['home.movies']);

    // Recent channels: the channel watched, its logo whole; the second tile on the reading side; 48 px and more to tap.
    const channel = view.getByTestId('touch-home-channels-0');
    await expect(channel.locator('.tk-home__image')).toBeVisible();
    await expect.poll(() => channel.locator('.tk-home__image').evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await channel.locator('.tk-home__image').evaluate((img) => getComputedStyle(img).objectFit)).toBe('contain');
    const first = (await view.getByTestId('touch-home-movies-0').boundingBox())!;
    const second = (await view.getByTestId('touch-home-movies-1').boundingBox())!;
    expect(dir === 'rtl' ? second.x < first.x : second.x > first.x, 'the next tile on the reading side').toBe(true);
    expect(first.height).toBeGreaterThanOrEqual(48);
    // A poster is 2:3.
    const art = (await view.getByTestId('touch-home-movies-0').locator('.tk-home__art').boundingBox())!;
    expect(Math.abs(art.height / art.width - 1.5)).toBeLessThan(0.02);
    // Home's posters come for the tiles in view: none left pending once the view rests.
    await expect(page.locator('#app > .home')).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await homeFits(page, `${locale} 360x800`);
    await page.screenshot({ path: path.join(SHOTS, `touch-home-${locale}-360x800.png`), animations: 'disabled' });

    // The page scrolls down to the last shelf, and Home's view follows (its first shelf in view).
    const body = view.getByTestId('touch-home-body');
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect.poll(async () => Number(await page.locator('#app > .home').getAttribute('data-top'))).toBeGreaterThan(0);
    // The invitations: our words, never cut; a tile's tap is OK on it (focus there).
    const more = view.getByTestId('touch-home-shelf-more').locator('.tk-home__tile').first();
    await expect(more).toBeVisible();
    await homeFits(page, `${locale} 360x800, the end`);
    await body.evaluate((el) => {
      el.scrollTop = 0;
    });

    // A movie: its details (the TV's, until 103f3), the Library tab marked; Back to Home.
    const movieName = await textOf(view.getByTestId('touch-home-movies-0').locator('.tk-home__name').last());
    await view.getByTestId('touch-home-movies-0').tap();
    await expect.poll(() => focusId(page)).toMatch(/^movie\//);
    expect(movieName).not.toBe('');
    await backToHome(page);
    await expect(view).toBeVisible();

    // Coming up for you: the reminder's programme; its tap opens the details sheet over the touch Home.
    const coming = view.getByTestId('touch-home-coming-0');
    await expect(coming.locator('.tk-home__sub')).not.toHaveText('');
    await coming.tap();
    await expect.poll(() => focusId(page)).toMatch(/^home-programme\//);
    await expect(sheet).toBeVisible();
    await expect(view).toBeVisible();
    expect(await page.locator('#app > .home').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
    await expect(sheet.getByTestId('touch-programme-remind')).toHaveText(words['details.unremind']);
    expect(await misfits(page, '[data-testid=touch-programme] .tk-sheet__panel')).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-home-details-${locale}-360x800.png`), animations: 'disabled' });
    await sheet.getByTestId('touch-programme-close').tap();
    await expect.poll(() => focusId(page)).toMatch(/^home\/coming\//);
    await expect(sheet).toHaveCount(0);

    // A channel's tap plays it; Back from the player comes back to Home.
    await channel.tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toMatch(/^home\//);
    await expect(view).toBeVisible();

    // A tablet: Home beside the rail.
    await page.setViewportSize({ width: 800, height: 1280 });
    await expect(tabs).toHaveAttribute('data-placement', 'side');
    const rail = (await tabs.boundingBox())!;
    const wide = (await view.boundingBox())!;
    if (dir === 'rtl') expect(Math.round(wide.x + wide.width)).toBe(Math.round(rail.x));
    else expect(Math.round(wide.x)).toBe(Math.round(rail.x + rail.width));
    await homeFits(page, `${locale} 800x1280`);
    await page.screenshot({ path: path.join(SHOTS, `touch-home-${locale}-800x1280.png`), animations: 'disabled' });

    // Live again: the touch Home gone, the TV's Home closed.
    await tabs.locator('[data-tab="live"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^live\//);
    await expect(view).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-touch-home'))).toBe(false);
    expect(errors).toEqual([]);
  });
}
