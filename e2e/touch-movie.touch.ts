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
 * A movie's details on a phone (RELAY step 103f3): the TV's details drawn for touch over them (the
 * TV's hidden under it): Back, the poster, the title and facts, the TV's buttons full width, the plot.
 * A tap is OK on the TV's button, so the focus ids stay the TV's (`movie/actions/N`). Then a movie's
 * seek bar in the touch player (103d3a's "Left for later"): a tap at 55 % plays from there, Back
 * keeps the place, and the details offer "Resume from" it and "Start over"; each asks the player
 * from its place. The movies' streams reach the mock and are never answered (as movie-resume.spec.ts),
 * so the player stays "Connecting…" and the place is the one asked.
 */

/** Big Buck Bunny: the first poster of the first entry, 596 s long in the mock's panel. */
const BBB = 'x:s1:movie:201';
const LENGTH_MS = 596_000;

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

/** An element's text without the isolates the i18n runtime puts around arguments. */
async function plain(page: Page, selector: string): Promise<string> {
  return stripIsolates((await page.locator(selector).textContent()) ?? '').trim();
}

for (const { locale, dir, words } of [
  { locale: 'en-US', dir: 'ltr', words: EN },
  { locale: 'ar-SA', dir: 'rtl', words: AR },
] as const) {
  test(`a movie's details on a phone, ${locale}: the page, its buttons, the seek bar and resume (RELAY step 103f3)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    // The movies' streams reach the mock and are never answered: the player stays "Connecting…".
    await page.route('**/movie/**', async (route) => {
      await route.fetch().catch(() => undefined);
    });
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

    // The Library, its first poster: the details, over the TV's (hidden under it), the tab bar still there.
    await tabs.locator('[data-tab="library"]').tap();
    const library = page.getByTestId('touch-library');
    await expect(library).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await library.getByTestId('touch-library-tile-0').tap();
    await expect.poll(() => focusId(page)).toBe('movie/actions/0');
    const view = page.getByTestId('touch-movie');
    await expect(view).toHaveAttribute('data-key', BBB);
    await expect(view).toHaveAttribute('data-status', 'read', { timeout: 15_000 });
    await expect(library).toHaveCount(0);
    expect(await page.locator('#app > .movie').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
    await expect(tabs.locator('[data-tab="library"]')).toHaveAttribute('aria-selected', 'true');
    const viewBox = (await view.boundingBox())!;
    const tabsBox = (await tabs.boundingBox())!;
    expect(Math.round(viewBox.y + viewBox.height)).toBe(Math.round(tabsBox.y));
    expect(Math.round(viewBox.width)).toBe(360);

    // The page: the TV's facts (the panel's read), the poster 2:3 and loaded, the title under it.
    const tv = '#app > .movie';
    const title = await plain(page, '[data-testid=touch-movie-title]');
    expect(title).toBe(await plain(page, `${tv} [data-testid=movie-title]`));
    expect(await plain(page, '[data-testid=touch-movie-facts]')).toBe(await plain(page, `${tv} [data-testid=movie-facts]`));
    expect(await plain(page, '[data-testid=touch-movie-plot]')).toBe(await plain(page, `${tv} [data-testid=movie-plot]`));
    expect(await plain(page, '[data-testid=touch-movie-plot]')).not.toBe('');
    const poster = (await view.getByTestId('touch-movie-poster').locator('.tk-home__art').boundingBox())!;
    expect(Math.abs(poster.height / poster.width - 1.5)).toBeLessThan(0.02);
    await expect(view.getByTestId('touch-movie-poster').locator('.tk-home__image')).toHaveCount(1);
    await expect.poll(() => view.getByTestId('touch-movie-poster').locator('.tk-home__image').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    const titleBox = (await view.getByTestId('touch-movie-title').boundingBox())!;
    expect(titleBox.y).toBeGreaterThanOrEqual(poster.y + poster.height);

    // Never played: "Play" alone, full width, a finger's height, primary; no Back among the buttons (the arrow is).
    const buttons = view.getByTestId('touch-movie-buttons').locator('button');
    await expect(buttons).toHaveCount(1);
    await expect(view.getByTestId('touch-movie-play')).toHaveText(words['movie.play']);
    await expect(view.getByTestId('touch-movie-resume')).toHaveCount(0);
    await expect(view.getByTestId('touch-movie-play')).toHaveClass(/tk-button--primary/);
    const play = (await view.getByTestId('touch-movie-play').boundingBox())!;
    const body = (await view.getByTestId('touch-movie-body').boundingBox())!;
    expect(play.height).toBeGreaterThanOrEqual(48);
    expect(play.width).toBeGreaterThan(body.width - 2 * 24);
    // Under the facts, above the plot: in view without a scroll.
    expect(play.y).toBeGreaterThan((await view.getByTestId('touch-movie-facts').boundingBox())!.y);
    expect(play.y).toBeLessThan((await view.getByTestId('touch-movie-plot').boundingBox())!.y);
    expect(play.y + play.height).toBeLessThanOrEqual(tabsBox.y);
    // Only the poster, the title and the facts come before them: nothing long pushes them down.
    expect(await view.getByTestId('touch-movie-body').evaluate((el) => [...el.children].slice(0, [...el.children].findIndex((c) => c.getAttribute('data-testid') === 'touch-movie-buttons')).map((c) => c.getAttribute('data-testid')))).toEqual([
      'touch-movie-poster',
      'touch-movie-title',
      'touch-movie-group',
      'touch-movie-facts',
      'touch-movie-genre',
    ]);
    // Back at the top on the start side, its arrow pointing there.
    const back = (await view.getByTestId('touch-movie-back').boundingBox())!;
    expect(back.width).toBeGreaterThanOrEqual(48);
    if (dir === 'rtl') expect(back.x + back.width).toBeGreaterThan(360 - 24);
    else expect(back.x).toBeLessThan(24);
    expect(await view.getByTestId('touch-movie-back').locator('svg').evaluate((el) => getComputedStyle(el).transform)).toBe(dir === 'rtl' ? 'matrix(-1, 0, 0, 1, 0, 0)' : 'none');
    expect(await misfits(page, '[data-testid=touch-movie]'), `${locale} 360x800`).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-movie-${locale}-360x800.png`), animations: 'disabled' });

    // Back: the Library again, on the poster tapped.
    await view.getByTestId('touch-movie-back').tap();
    await expect.poll(() => focusId(page)).toBe('movies/grid/0');
    await expect(view).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-touch-movie'))).toBe(false);
    await expect(library).toBeVisible();

    // "Play": the touch player with the movie's seek bar, from its start over its whole length.
    await library.getByTestId('touch-library-tile-0').tap();
    await expect(view).toHaveAttribute('data-status', 'read', { timeout: 15_000 });
    await view.getByTestId('touch-movie-play').tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    const player = page.locator('#app [data-testid=player]');
    await expect(player).toHaveAttribute('data-movie', BBB);
    await expect(player).toHaveAttribute('data-from', '0');
    await expect(view).toHaveCount(0);
    // The movie's name in the programme's place; no channel, LIVE, times, Next or channels (a movie zaps nowhere).
    expect(stripIsolates((await page.getByTestId('touch-player-movie').textContent()) ?? '').trim()).toBe(title);
    for (const id of ['touch-player-channel', 'touch-player-badge', 'touch-player-now', 'touch-player-times', 'touch-player-bar', 'touch-player-next', 'touch-player-channels']) await expect(page.getByTestId(id), id).toHaveCount(0);
    // Under the buttons, the page's colour to the window's bottom.
    await expect(page.getByTestId('touch-player-rest')).toHaveCount(1);
    const rest = (await page.getByTestId('touch-player-rest').boundingBox())!;
    expect(Math.round(rest.y + rest.height)).toBe(800);
    expect(rest.height).toBeGreaterThan(100);
    const infoColour = await page.locator('.tk-player__info').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(infoColour).not.toBe('rgba(0, 0, 0, 0)');
    expect(await page.getByTestId('touch-player-rest').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(infoColour);
    const seek = page.getByTestId('touch-player-seek');
    await expect(seek).toBeVisible();
    await expect(seek).toHaveAttribute('dir', 'ltr');
    expect(Number(await seek.getAttribute('data-length'))).toBe(LENGTH_MS);
    const start = Number(await seek.getAttribute('data-start'));
    expect(Number(await seek.getAttribute('data-at'))).toBe(start);
    await expect(page.getByTestId('touch-player-length')).toHaveText('9:56');
    await expect(page.getByTestId('touch-player-elapsed')).toHaveText('0:00');

    // A tap at 55 %: the waiting seek there at once, then the movie asked from there.
    const SHARE = 0.554;
    const track = (await page.getByTestId('touch-player-track').boundingBox())!;
    await page.mouse.click(track.x + track.width * SHARE, track.y + track.height / 2);
    await expect(seek).toHaveAttribute('data-seeking', 'true');
    const asked = Number(await seek.getAttribute('data-at')) - start;
    expect(Math.abs(asked - LENGTH_MS * SHARE)).toBeLessThan(LENGTH_MS / 100);
    await expect(seek).toHaveAttribute('data-seeking', 'false', { timeout: 15_000 });
    await expect.poll(async () => Math.abs(Number(await player.getAttribute('data-from')) - asked), { timeout: 15_000 }).toBeLessThan(1_000);
    const from = Number(await player.getAttribute('data-from'));
    expect(await plain(page, '[data-testid=touch-player-elapsed]')).not.toBe('0:00');
    await page.screenshot({ path: path.join(SHOTS, `touch-movie-seek-${locale}.png`), animations: 'disabled' });

    // Back: the details again, "Resume from" the place first (primary), then "Start over"; the TV's words.
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toBe('movie/actions/0');
    await expect(view).toHaveAttribute('data-resume', /^\d+$/);
    expect(Math.abs(Number(await view.getAttribute('data-resume')) - from)).toBeLessThan(2_000);
    await expect(buttons).toHaveCount(2);
    const resumeText = await plain(page, '[data-testid=touch-movie-resume]');
    expect(resumeText).toBe(await plain(page, `${tv} [data-testid=movie-resume]`));
    expect(resumeText).toMatch(dir === 'rtl' ? /\d+:\d\d/ : /^Resume from \d+:\d\d$/);
    await expect(view.getByTestId('touch-movie-play')).toHaveText(words['movie.restart']);
    await expect(view.getByTestId('touch-movie-resume')).toHaveClass(/tk-button--primary/);
    await expect(view.getByTestId('touch-movie-play')).toHaveClass(/tk-button--secondary/);
    const [resumeBox, restartBox] = [(await view.getByTestId('touch-movie-resume').boundingBox())!, (await view.getByTestId('touch-movie-play').boundingBox())!];
    expect(restartBox.y).toBeGreaterThanOrEqual(resumeBox.y + resumeBox.height);
    expect(Math.round(restartBox.x)).toBe(Math.round(resumeBox.x));
    expect(await misfits(page, '[data-testid=touch-movie]'), `${locale} 360x800, resume`).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-movie-resume-${locale}-360x800.png`), animations: 'disabled' });

    // "Resume": the player asks from the place kept; its seek bar there.
    await view.getByTestId('touch-movie-resume').tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await expect.poll(async () => Math.abs(Number(await player.getAttribute('data-from')) - from)).toBeLessThan(2_000);
    expect(Math.abs(Number(await seek.getAttribute('data-at')) - start - from)).toBeLessThan(2_000);
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toBe('movie/actions/0');

    // "Start over": from 0:00; leaving at once takes the place away, so "Play" alone again.
    await view.getByTestId('touch-movie-play').tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await expect(player).toHaveAttribute('data-from', '0');
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toBe('movie/actions/0');
    await expect(view).toHaveAttribute('data-resume', '');
    await expect(buttons).toHaveCount(1);
    await expect(view.getByTestId('touch-movie-play')).toHaveText(words['movie.play']);

    // A tablet: the page beside the rail.
    await page.setViewportSize({ width: 800, height: 1280 });
    await expect(tabs).toHaveAttribute('data-placement', 'side');
    const rail = (await tabs.boundingBox())!;
    const wide = (await view.boundingBox())!;
    if (dir === 'rtl') expect(Math.round(wide.x + wide.width)).toBe(Math.round(rail.x));
    else expect(Math.round(wide.x)).toBe(Math.round(rail.x + rail.width));
    expect(await misfits(page, '[data-testid=touch-movie]'), `${locale} 800x1280`).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-movie-${locale}-800x1280.png`), animations: 'disabled' });

    // The Live tab: the details close on the way, the mark with them.
    await tabs.locator('[data-tab="live"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^live\//);
    await expect(view).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-touch-movie'))).toBe(false);
    expect(errors).toEqual([]);
  });
}
