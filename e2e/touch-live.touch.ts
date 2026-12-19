import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { parseScenario } from '../apps/mock-provider/src/faults';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { addM3uAndWatch, addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * The Live tab on a phone (RELAY step 103b2): the live screen drawn for touch over the TV's (hidden
 * under it), in the window less the tab bar. The groups are chips (a tap shows the group, as OK on
 * the rail), the channels a touch list of the live screen's own zone (a tap plays: the TV's player),
 * a long press a menu (Add to favourites: the favourites panel). The focus ids stay the TV's.
 */

const SIZES = [
  { width: 360, height: 800, placement: 'bottom' },
  { width: 800, height: 1280, placement: 'side' },
] as const;

const LOCALES = [
  { locale: 'en-US', dir: 'ltr', favourite: 'Add to favourites' },
  { locale: 'ar-SA', dir: 'rtl', favourite: 'أضف إلى المفضلة' },
] as const;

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

/** A finger through Chromium's touch input: down, then up. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    down: (x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
    up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  };
}

/**
 * Hides the `items` (a selector) cut at their scroller's edge, for a text-fit check: chips and rows
 * scroll under the finger, so the one at the edge is cut by its scroller, which a TV's list never
 * shows (each shows whole once scrolled to). How many it hid; `showEdges` brings them back.
 */
const hideEdges = (page: Page, items: string): Promise<number> =>
  page.evaluate((selector) => {
    const hidden: HTMLElement[] = [];
    for (const item of document.querySelectorAll<HTMLElement>(selector)) {
      let scroller = item.parentElement;
      while (scroller !== null && getComputedStyle(scroller).overflowX === 'visible' && getComputedStyle(scroller).overflowY === 'visible') scroller = scroller.parentElement;
      if (scroller === null) continue;
      const a = item.getBoundingClientRect();
      const b = scroller.getBoundingClientRect();
      if (a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1) {
        item.setAttribute('data-fit-edge', '');
        hidden.push(item);
      }
    }
    const style = document.createElement('style');
    style.id = 'fit-edge';
    style.textContent = '[data-fit-edge] { visibility: hidden !important; }';
    document.head.append(style);
    return hidden.length;
  }, items);

const showEdges = (page: Page): Promise<void> =>
  page.evaluate(() => {
    document.getElementById('fit-edge')?.remove();
    for (const item of document.querySelectorAll('[data-fit-edge]')) item.removeAttribute('data-fit-edge');
  });

/** The player's text-fit, the list's rows at its scroll edges hidden (at most the two half-shown, and those past them). */
async function playerMisfits(page: Page) {
  // After a resize the list draws its new window a frame later (its ResizeObserver): measure that one.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await hideEdges(page, '[data-testid=touch-player-list] .tk-list__row');
  const found = await misfits(page, '[data-testid=touch-player]');
  await showEdges(page);
  return found;
}

/** The groups' layout: a pane beside the channels from 800 px (the tab bar a rail), a row of chips above them below. */
async function expectLayout(page: Page, placement: 'bottom' | 'side', dir: 'ltr' | 'rtl'): Promise<void> {
  const tab = page.getByTestId('touch-live');
  const groups = (await page.getByTestId('touch-groups').boundingBox())!;
  const channels = (await page.getByTestId('touch-channels').boundingBox())!;
  const chips = await tab.locator('.tk-live__group').evaluateAll((els) => els.slice(0, 2).map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  const [a, b] = [chips[0]!, chips[1]!];
  if (placement === 'side') {
    await expect(tab).toHaveAttribute('data-layout', 'panes');
    // Side by side, as tall as each other, the groups on the start side (the right in Arabic).
    expect(Math.round(groups.y)).toBe(Math.round(channels.y));
    expect(Math.abs(groups.height - channels.height)).toBeLessThanOrEqual(1);
    if (dir === 'ltr') expect(Math.round(groups.x + groups.width)).toBeLessThanOrEqual(Math.round(channels.x));
    else expect(Math.round(channels.x + channels.width)).toBeLessThanOrEqual(Math.round(groups.x));
    // The channels keep most of the room; each group is a row of the pane, one under the other.
    expect(channels.width).toBeGreaterThan(groups.width);
    expect(Math.round(b.x)).toBe(Math.round(a.x));
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    expect(a.width).toBeGreaterThan(groups.width * 0.7);
  } else {
    await expect(tab).toHaveAttribute('data-layout', 'chips');
    // The chips above the channels, one beside the other.
    expect(Math.round(groups.y + groups.height)).toBeLessThanOrEqual(Math.round(channels.y));
    expect(Math.round(groups.width)).toBe(Math.round(channels.width));
    expect(Math.round(b.y)).toBe(Math.round(a.y));
    if (dir === 'ltr') expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    else expect(b.x + b.width).toBeLessThanOrEqual(a.x);
  }
}

// Step 103b3: the tab bar's and the Live tab's words fit in all four languages, on a phone and a tablet.
for (const locale of ['en-US', 'ar-SA', 'fr-CA', 'es-US'] as const) {
  test(`the tab bar and the Live tab fit, ${locale}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await addM3uAndWatch(new RemoteDriver(page), `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`, `locale=${locale}`);
    await appIdle(page);
    for (const size of [...SIZES, { width: 1280, height: 800, placement: 'side' } as const]) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await restartWith(page, { prayerOff: true }, `/?ui=touch&locale=${locale}`);
      await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
      if ((await focusId(page)).startsWith('player/')) {
        await page.keyboard.press('Escape');
        await expect.poll(() => focusId(page)).toMatch(/^live\//);
      }
      await expect(page.getByTestId('touch-live')).toBeVisible({ timeout: 20_000 });
      await expectLayout(page, size.placement, locale === 'ar-SA' ? 'rtl' : 'ltr');
      const edge = await hideEdges(page, '[data-testid=touch-live] .tk-live__group-item, [data-testid=touch-live] .tk-list__row');
      // At most the chips past the first scroller's end and the last row: the rest are measured.
      expect(edge, 'items cut at a scroller edge').toBeLessThan(20);
      expect(await misfits(page, '[data-testid=touch-live]'), `the Live tab at ${size.width}x${size.height}`).toEqual([]);
      await showEdges(page);
      expect(await misfits(page, '[data-testid=touch-tabs]'), `the tab bar at ${size.width}x${size.height}`).toEqual([]);
      // Each tab's label in bold too, as it draws when its tab is the current one.
      await page.addStyleTag({ content: '.tk-tabs__tab { font-weight: 700 !important; }' });
      expect(await misfits(page, '[data-testid=touch-tabs]'), `the tab bar in bold at ${size.width}x${size.height}`).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `touch-live-fit-${locale}-${size.width}x${size.height}.png`), animations: 'disabled' });
    }
    expect(errors).toEqual([]);
  });
}

for (const words of LOCALES) {
  test(`the Live tab, ${words.locale}: groups as chips, channels to tap, a long press's menu`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await addM3uAndWatch(new RemoteDriver(page), `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`, `locale=${words.locale}`);
    await appIdle(page);

    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      // In Arabic a start after a play offers prayer times (step 96j3), which takes the keys: not this test's.
      await restartWith(page, { prayerOff: true }, `/?ui=touch&locale=${words.locale}`);
      // After a play the app starts on the channel played last, in the player: Back to the live screen.
      await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
      if ((await focusId(page)).startsWith('player/')) {
        await page.keyboard.press('Escape');
        await expect.poll(() => focusId(page)).toMatch(/^live\//);
      }
      const live = page.getByTestId('live');
      await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      const tab = page.getByTestId('touch-live');
      await expect(tab).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-touch-live', 'on');
      // The TV's header and list hide under it; their ids stay (the phone walk reads them).
      await expect(live.locator('.live__body')).toBeHidden();
      expect(await focusId(page)).toMatch(/^live\/channels\/\d+$/);

      // The window less the tab bar: beside the rail on a tablet (its right in Arabic), above the bar on a phone.
      const box = (await tab.boundingBox())!;
      const bar = (await page.getByTestId('touch-tabs').boundingBox())!;
      if (size.placement === 'bottom') {
        expect(Math.round(box.y + box.height)).toBe(Math.round(bar.y));
        expect(Math.round(box.width)).toBe(size.width);
      } else {
        expect(Math.round(box.height)).toBe(size.height);
        expect(Math.round(box.width + bar.width)).toBe(size.width);
        if (words.dir === 'rtl') expect(Math.round(box.x)).toBe(0);
        else expect(Math.round(box.x)).toBe(Math.round(bar.width));
      }

      // Step 103b3: on a tablet the groups are a pane beside the channels (on the start side), on a phone chips above them.
      await expectLayout(page, size.placement, words.dir);

      // Rows and chips are touch targets; the list holds the rows its box shows.
      const rows = tab.locator('.tk-list__row');
      await expect(rows.first()).toBeVisible();
      for (const height of await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(height, 'a row').toBeGreaterThanOrEqual(48);
      const chips = tab.locator('.tk-live__group');
      expect(await chips.count()).toBeGreaterThan(1);
      for (const height of await chips.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(height, 'a chip').toBeGreaterThanOrEqual(48);
      // The group on show (the one played last after a play: "Recently watched" may come first) is the current chip, and the only one.
      const first = Number(await live.getAttribute('data-category'));
      await expect(chips.nth(first)).toHaveAttribute('aria-current', 'true');
      await expect(tab.locator('.tk-live__group[aria-current="true"]')).toHaveCount(1);
      // Outlined and named in the accent, as the current tab is named; the other chips are not.
      const accent = await page.getByTestId('touch-tabs').locator('[aria-selected="true"]').evaluate((el) => getComputedStyle(el).color);
      const chipColours = await chips.evaluateAll((els) => els.map((el) => [getComputedStyle(el).borderTopColor, getComputedStyle(el).color]));
      chipColours.forEach(([border, text], i) => {
        if (i === first) expect([border, text]).toEqual([accent, accent]);
        else expect(border === accent || text === accent, `chip ${i} in the accent`).toBe(false);
      });
      await page.screenshot({ path: path.join(SHOTS, `touch-live-${words.locale}-${size.width}x${size.height}.png`), animations: 'disabled' });

      // A chip's tap shows its group, as OK on the rail's entry.
      const other = first === 0 ? 1 : 0;
      await chips.nth(other).tap();
      await expect(live).toHaveAttribute('data-category', String(other));
      await expect(chips.nth(other)).toHaveAttribute('aria-current', 'true');
      await expect(chips.nth(first)).not.toHaveAttribute('aria-current', 'true');
      await chips.nth(first).tap();
      await expect(live).toHaveAttribute('data-category', String(first));

      // A long press: the menu, named by the channel; Add to favourites opens the favourites panel for it.
      const touch = await finger(page);
      const second = (await rows.nth(1).boundingBox())!;
      const name = (await tab.locator('.tk-list__row[data-index="1"] .tk-live__name').textContent())!;
      await touch.down(second.x + second.width / 2, second.y + second.height / 2);
      const menu = page.getByRole('dialog', { name });
      await expect(menu).toBeVisible();
      await touch.up();
      await page.getByTestId('touch-live-menu').getByRole('button', { name: words.favourite }).tap();
      await expect(menu).toBeHidden();
      await expect(page.getByTestId('favourites')).toBeVisible();
      await expect(tab).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('favourites')).toBeHidden();
      await expect(tab).toBeVisible();

      // A tap on a channel plays it: the TV's player over the live screen, the row focused as by OK.
      await rows.nth(2).tap();
      await expect.poll(() => focusId(page)).toMatch(/^player\//);
      await expect(tab).toBeHidden();
      await expect(page.locator('html')).not.toHaveAttribute('data-touch-live', 'on');
      await page.keyboard.press('Escape');
      await expect.poll(() => focusId(page)).toBe('live/channels/2');
      await expect(tab).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}

/** Whether `box` is `want` to the pixel: the `<video>`'s place is rounded to whole pixels. */
const near = (box: { x: number; y: number; width: number; height: number } | null, want: { x: number; y: number; width: number; height: number }): boolean =>
  box !== null && Math.abs(box.x - want.x) <= 1 && Math.abs(box.y - want.y) <= 1 && Math.abs(box.width - want.width) <= 1 && Math.abs(box.height - want.height) <= 1;

for (const words of LOCALES) {
  test(`the player held upright, ${words.locale}: the picture across the top, the channel under it, Back (RELAY step 103c1)`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await addM3uAndWatch(new RemoteDriver(page), `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`, `locale=${words.locale}`);
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true }, `/?ui=touch&locale=${words.locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    const tab = page.getByTestId('touch-live');
    await expect(tab).toBeVisible();
    const rows = tab.locator('.tk-list__row');
    const name = (await rows.nth(1).locator('.tk-live__name').textContent()) ?? '';
    expect(name).not.toBe('');

    // A tap plays the channel: the portrait player over the TV's (hidden), with no tab bar.
    await rows.nth(1).tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    const view = page.getByTestId('touch-player');
    await expect(view).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-touch-player', 'on');
    await expect(page.getByTestId('player')).toBeHidden();
    await expect(page.getByTestId('touch-tabs')).toHaveCount(0);
    await expect(page.getByTestId('touch-player-channel')).toContainText(name);

    // The picture: 16:9 across the top, and the stream's <video> in that box.
    const picture = (await page.getByTestId('touch-picture').boundingBox())!;
    expect(picture).toMatchObject({ x: 0, y: 0, width: 360, height: 202.5 });
    const video = page.getByTestId('player-video');
    await expect.poll(async () => near(await video.boundingBox(), picture)).toBe(true);
    // Where the picture shows, nothing paints over it; under it the page's background does.
    const paints = await page.evaluate(() => {
      const bg = (el: Element | null) => (el === null ? '' : getComputedStyle(el).backgroundColor);
      return { picture: bg(document.querySelector('[data-testid=touch-picture]')), html: bg(document.documentElement), info: bg(document.querySelector('.tk-player__info')) };
    });
    expect(paints.picture).toBe('rgba(0, 0, 0, 0)');
    expect(paints.html).toBe('rgba(0, 0, 0, 0)');
    expect(paints.info).toBe('rgb(11, 15, 20)');

    // Back over the picture, on the start side (the right in Arabic), a 48 px target.
    const back = (await page.getByTestId('touch-player-back').boundingBox())!;
    expect(back.width).toBeGreaterThanOrEqual(48);
    expect(back.height).toBeGreaterThanOrEqual(48);
    expect(back.y).toBeLessThan(picture.height);
    if (words.dir === 'rtl') expect(back.x).toBeGreaterThan(360 / 2);
    else expect(back.x).toBeLessThan(360 / 2);
    // What's on starts on the page's side, a Latin title in Arabic too (the mock's titles are Latin).
    const title = (await page.getByTestId('touch-player-now').locator('span').boundingBox())!;
    if (words.dir === 'rtl') expect(title.x + title.width).toBeGreaterThan(360 - 40);
    else expect(title.x).toBeLessThan(40);
    await page.screenshot({ path: path.join(SHOTS, `touch-player-portrait-${words.locale}.png`), animations: 'disabled' });

    // Back: the list on the channel that played, the tab bar again.
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toBe('live/channels/1');
    await expect(view).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-touch-player', 'on');
    await expect(tab).toBeVisible();
    await expect(page.getByTestId('touch-tabs')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

/** The player's stored choices with 4:3 (no channel played last: the start stays on the live screen). */
const FOUR_THREE = { last: null, containers: {}, redirects: {}, tracks: {}, picture: '4:3', options: {} };

for (const words of LOCALES) {
  test(`the player held sideways, ${words.locale}: the picture fills the window, the rest over it on a tap (RELAY step 103d1)`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await addM3uAndWatch(new RemoteDriver(page), `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`, `locale=${words.locale}`);
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true, player: FOUR_THREE }, `/?ui=touch&locale=${words.locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^live\//);
    await page.getByTestId('touch-live').locator('.tk-list__row').nth(1).tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    const view = page.getByTestId('touch-player');
    await expect(view).toHaveAttribute('data-shape', 'upright');
    await expect(page.getByTestId('player')).toHaveAttribute('data-picture', '4:3');
    // Upright, 4:3's window is its share of the picture's box (360 x 202.5).
    const video = page.getByTestId('player-video');
    await expect.poll(async () => near(await video.boundingBox(), { x: 45, y: 0, width: 270, height: 203 })).toBe(true);

    // Turned sideways: the same view, wide; the picture's box the whole window, 4:3 its share of the
    // phone's screen (not of a TV's 1920), no channels, no Next, no tab bar.
    await page.setViewportSize({ width: 800, height: 360 });
    await expect(view).toHaveAttribute('data-shape', 'wide');
    await expect(view).toHaveAttribute('data-quiet', 'false');
    expect(await page.getByTestId('touch-picture').boundingBox()).toMatchObject({ x: 0, y: 0, width: 800, height: 360 });
    await expect.poll(async () => near(await video.boundingBox(), { x: 100, y: 0, width: 600, height: 360 })).toBe(true);
    await expect(page.getByTestId('touch-player-channels')).toHaveCount(0);
    await expect(page.getByTestId('touch-player-next')).toHaveCount(0);
    await expect(page.getByTestId('touch-tabs')).toHaveCount(0);
    await expect(page.getByTestId('player')).toBeHidden();

    // The lines at the top and the buttons at the bottom, over the picture on the scrim; Back on the
    // start side above the lines, a 48 px target.
    const info = (await view.locator('.tk-player__info').boundingBox())!;
    const buttons = (await page.getByTestId('touch-player-buttons').boundingBox())!;
    expect(info.y).toBe(0);
    expect(info.width).toBe(800);
    expect(buttons.y + buttons.height).toBe(360);
    expect(buttons.width).toBe(800);
    expect(info.y + info.height).toBeLessThan(buttons.y);
    const scrim = await page.evaluate(() => {
      const bg = (selector: string) => getComputedStyle(document.querySelector(selector)!).backgroundColor;
      return { info: bg('.tk-player__info'), buttons: bg('[data-testid=touch-player-buttons]'), html: getComputedStyle(document.documentElement).backgroundColor };
    });
    expect(scrim).toEqual({ info: 'rgba(5, 8, 12, 0.78)', buttons: 'rgba(5, 8, 12, 0.78)', html: 'rgba(0, 0, 0, 0)' });
    const back = page.getByTestId('touch-player-back');
    const backBox = (await back.boundingBox())!;
    expect(backBox.width).toBeGreaterThanOrEqual(48);
    expect(backBox.y).toBeLessThan(info.height);
    if (words.dir === 'rtl') expect(backBox.x).toBeGreaterThan(800 - 80);
    else expect(backBox.x).toBeLessThan(80);
    // Back is on top of the lines: a tap there reaches it (checked below), and the channel's name
    // starts past it.
    const line = (await page.getByTestId('touch-player-channel').boundingBox())!;
    if (words.dir === 'rtl') expect(line.x + line.width).toBeLessThanOrEqual(backBox.x);
    else expect(line.x).toBeGreaterThanOrEqual(backBox.x + backBox.width);
    expect(await playerMisfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-player-wide-${words.locale}.png`), animations: 'disabled' });

    // A tap on the picture hides them, another shows them again.
    const middle = { x: 400, y: 180 };
    await page.touchscreen.tap(middle.x, middle.y);
    await expect(view).toHaveAttribute('data-quiet', 'true');
    await expect(back).toBeHidden();
    await expect(page.getByTestId('touch-player-buttons')).toBeHidden();
    await page.touchscreen.tap(middle.x, middle.y);
    await expect(view).toHaveAttribute('data-quiet', 'false');
    await expect(back).toBeVisible();
    // Left alone, they hide by themselves (CONTROLS_MS, 5 s); a touch first starts the wait again.
    await page.waitForTimeout(3_500);
    await page.getByTestId('touch-player-buttons').dispatchEvent('pointerdown');
    await page.waitForTimeout(3_000);
    await expect(view).toHaveAttribute('data-quiet', 'false');
    await expect(view).toHaveAttribute('data-quiet', 'true', { timeout: 4_000 });

    // Held upright again: everything shows, the picture back in its box.
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(view).toHaveAttribute('data-shape', 'upright');
    await expect(view).toHaveAttribute('data-quiet', 'false');
    await expect(page.getByTestId('touch-player-channels')).toBeVisible();
    await expect.poll(async () => near(await video.boundingBox(), { x: 45, y: 0, width: 270, height: 203 })).toBe(true);

    // Sideways again: they show (hidden before the turn); Back leaves the player for the list.
    await page.setViewportSize({ width: 800, height: 360 });
    await expect(view).toHaveAttribute('data-shape', 'wide');
    await expect(view).toHaveAttribute('data-quiet', 'false');
    await expect(back).toBeVisible();
    await back.tap();
    await expect.poll(() => focusId(page)).toBe('live/channels/1');
    await expect(view).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

const CATALOGS = { 'en-US': EN, 'ar-SA': AR, 'fr-CA': FR, 'es-US': ES } as const;

/**
 * The player's buttons whose words run past their own button (into the next one's room): they draw
 * no box of their own, so `misfits` only sees the row. The words' own extent, a Range's.
 */
const wordsOutOfButtons = (page: Page): Promise<string[]> =>
  page
    .getByTestId('touch-player-buttons')
    .locator('button')
    .evaluateAll((els) =>
      els
        .filter((el) => {
          const button = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el.querySelector('span')!);
          return [...range.getClientRects()].some((line) => line.left < button.left - 1 || line.right > button.right + 1);
        })
        .map((el) => el.textContent ?? ''),
    );

/** The view's text without the bidi isolates the app puts around numbers and names. */
const textOf = async (page: Page, testId: string): Promise<string> => stripIsolates((await page.getByTestId(testId).textContent()) ?? '');

// Step 103c2a: under the picture, the programme's times, its bar and what's next; then a row of buttons.
for (const locale of ['en-US', 'ar-SA', 'fr-CA', 'es-US'] as const) {
  test(`the player held upright, its lines and buttons, ${locale} (RELAY step 103c2a)`, async ({ page }) => {
    // (Up to 2 minutes more: the seek bar's checks wait for some of the programme on air to have aired.)
    test.setTimeout(270_000);
    const errors = trackErrors(page);
    const words = CATALOGS[locale];
    const remote = new RemoteDriver(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    // Xtream: channel 101, the list's first, keeps a week of catch-up, so the programme on air can start over.
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true }, `/?ui=touch&locale=${locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    await page.getByTestId('touch-live').locator('.tk-list__row').first().tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    const view = page.getByTestId('touch-player');
    await expect(view).toBeVisible();

    // The channel's line ends in the live badge; the programme's times, its bar part filled, then what's next.
    await expect(page.getByTestId('touch-player-badge')).toHaveText(words['badge.live']);
    await expect(page.getByTestId('touch-player-times')).toBeVisible();
    expect(await textOf(page, 'touch-player-times')).toMatch(/^\S.* – \S.*$/);
    const share = await page.getByTestId('touch-player-bar').evaluate((bar) => (bar.firstElementChild as HTMLElement).getBoundingClientRect().width / bar.getBoundingClientRect().width);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
    expect(await textOf(page, 'touch-player-next')).toContain(`${words['guide.next']} · `);
    // The bar's fill starts on the page's side: the left, the right in Arabic.
    const bar = (await page.getByTestId('touch-player-bar').boundingBox())!;
    const fill = (await page.getByTestId('touch-player-bar').locator('.z-progress__fill').boundingBox())!;
    if (locale === 'ar-SA') expect(Math.round(fill.x + fill.width)).toBe(Math.round(bar.x + bar.width));
    else expect(Math.round(fill.x)).toBe(Math.round(bar.x));

    // The buttons: Audio, Subtitles, Start over, Favourite, side by side under the lines, each a 48 px target.
    const buttons = page.getByTestId('touch-player-buttons').locator('button');
    expect(await buttons.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))).toEqual([
      'touch-player-audio',
      'touch-player-subtitles',
      'touch-player-startOver',
      'touch-player-favourite',
    ]);
    expect(await buttons.allTextContents()).toEqual([words['tracks.audio'], words['tracks.subtitles'], words['player.startOver'], words['player.favourites']]);
    const boxes = await buttons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    const next = (await page.getByTestId('touch-player-next').boundingBox())!;
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(box.width).toBeGreaterThanOrEqual(48);
      expect(Math.round(box.y)).toBe(Math.round(boxes[0]!.y));
      // Right under the lines (the channels' list comes below them, step 103c2b).
      expect(box.y).toBeGreaterThanOrEqual(next.y + next.height);
      expect(box.y).toBeLessThan(next.y + next.height + 32);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    // In reading order: from the left, from the right in Arabic.
    const xs = boxes.map((box) => box.x);
    expect(xs).toEqual([...xs].sort((a, b) => (locale === 'ar-SA' ? b - a : a - b)));

    // Every word fits, on a phone and a tablet held upright.
    expect(await playerMisfits(page), 'the player at 360x800').toEqual([]);
    expect(await wordsOutOfButtons(page), 'the buttons at 360x800').toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-player-lines-${locale}-360x800.png`), animations: 'disabled' });
    await page.setViewportSize({ width: 800, height: 1280 });
    await expect(view).toBeVisible();
    expect(await playerMisfits(page), 'the player at 800x1280').toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-player-lines-${locale}-800x1280.png`), animations: 'disabled' });
    await page.setViewportSize({ width: 360, height: 800 });

    if (locale === 'en-US' || locale === 'ar-SA') {
      // Audio and Subtitles: the track menu at each section (the TV's, over the picture), Back to the view.
      // (Desktop Chromium can't switch audio, so Audio's section has no rows and the menu opens on the subtitles, as the AUDIO key's does.)
      for (const [id, section] of [
        ['audio', '(audio|text)'],
        ['subtitles', 'text'],
      ] as const) {
        await page.getByTestId(`touch-player-${id}`).tap();
        await expect.poll(() => focusId(page)).toMatch(new RegExp(`^tracks/${section}/`));
        await expect(view).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect.poll(() => focusId(page)).toMatch(/^player\//);
        await expect(view).toBeVisible();
      }
      // Favourite: the favourites panel, as the bar's star opens it.
      await page.getByTestId('touch-player-favourite').tap();
      await expect.poll(() => focusId(page)).toBe('favourites/lists/0');
      await page.keyboard.press('Escape');
      await expect.poll(() => focusId(page)).toMatch(/^player\//);
      await expect(page.getByTestId('touch-player-favourite')).toHaveAttribute('aria-pressed', 'false');
      // Start over: the programme from its start, a catch-up ("Replay", no bar, no next), and "Go live" in its place.
      const title = await textOf(page, 'touch-player-now');
      await page.getByTestId('touch-player-startOver').tap();
      await expect(page.getByTestId('touch-player-badge')).toHaveText(words['badge.catchUp']);
      expect(await textOf(page, 'touch-player-now')).toBe(title);
      await expect(page.getByTestId('touch-player-bar')).toHaveCount(0);
      await expect(page.getByTestId('touch-player-next')).toHaveCount(0);
      await expect(page.getByTestId('touch-player-startOver')).toHaveCount(0);
      await expect(page.getByTestId('touch-player-goLive')).toHaveText(words['player.goLive']);
      expect(await playerMisfits(page), 'the player in a catch-up').toEqual([]);
      expect(await wordsOutOfButtons(page), 'the buttons in a catch-up').toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `touch-player-catchup-${locale}.png`), animations: 'disabled' });

      // Step 103d3a: the catch-up's seek bar, left to right in both languages, under the times.
      const seek = page.getByTestId('touch-player-seek');
      await expect(seek).toBeVisible();
      await expect(seek).toHaveAttribute('dir', 'ltr');
      const start = Number(await seek.getAttribute('data-start'));
      const length = Number(await seek.getAttribute('data-length'));
      expect(length).toBeGreaterThan(0);
      const timesBox = await page.getByTestId('touch-player-times').boundingBox();
      const seekBox = await seek.boundingBox();
      expect(seekBox!.y).toBeGreaterThanOrEqual(timesBox!.y + timesBox!.height - 1);
      const [elapsedBox, trackBox, lengthBox] = await Promise.all(['touch-player-elapsed', 'touch-player-track', 'touch-player-length'].map((id) => page.getByTestId(id).boundingBox()));
      expect(elapsedBox!.x).toBeLessThan(trackBox!.x);
      expect(trackBox!.x + trackBox!.width).toBeLessThanOrEqual(lengthBox!.x + 1);
      // A finger's height to aim at.
      expect(trackBox!.height).toBeGreaterThanOrEqual(48);
      // At the programme's start (the plain e2e's media never plays, so the position stays there until a seek).
      expect(Number(await seek.getAttribute('data-at'))).toBe(start);
      // The thumb in the bar's colour (the UI kit's fill: the accent).
      const fillColour = await page.locator('.tk-player__seekbar .z-progress__fill').evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await page.getByTestId('touch-player-thumb').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(fillColour);
      // A start over can seek only within what has aired (later is the live edge), so every point is a share of that.
      // At least 2 minutes of it, so the points lie apart (the programme on air may have just begun).
      const AIRED_MIN_MS = 120_000;
      if (Date.now() - start < AIRED_MIN_MS) await page.waitForTimeout(start + AIRED_MIN_MS - Date.now());
      const aired = Math.min(1, (Date.now() - start) / length);
      const half = aired / 2;
      const xAt = (share: number): number => trackBox!.x + trackBox!.width * share;
      const nearTime = async (share: number): Promise<void> => {
        expect(Math.abs(Number(await seek.getAttribute('data-at')) - (start + length * share))).toBeLessThan(length / 100);
      };
      // A tap halfway into what has aired: the waiting seek there at once, the thumb under the finger, then played.
      const midY = trackBox!.y + trackBox!.height / 2;
      await page.mouse.click(xAt(half), midY);
      await expect(seek).toHaveAttribute('data-seeking', 'true');
      await nearTime(half);
      const thumbAt = async (): Promise<number> => {
        const box = await page.getByTestId('touch-player-thumb').boundingBox();
        return box!.x + box!.width / 2;
      };
      expect(Math.abs((await thumbAt()) - xAt(half))).toBeLessThan(3);
      await expect(seek).toHaveAttribute('data-seeking', 'false', { timeout: 15_000 });
      // Played from there: an Xtream catch-up starts on a whole minute, so at most the minute before.
      const MINUTE_MS = 60_000;
      await expect.poll(async () => Number(await seek.getAttribute('data-at')), { timeout: 15_000 }).toBeGreaterThanOrEqual(start + Math.floor((length * half) / MINUTE_MS) * MINUTE_MS - 5_000);
      expect(await textOf(page, 'touch-player-elapsed')).not.toBe('0:00');
      // A drag back to half of that: the waiting seek follows the finger, and past the left end it holds at the start.
      const quarter = aired / 4;
      await page.mouse.move(xAt(half), midY);
      await page.mouse.down();
      await page.mouse.move(xAt(quarter), midY, { steps: 4 });
      await expect(seek).toHaveAttribute('data-seeking', 'true');
      await nearTime(quarter);
      await page.mouse.move(trackBox!.x - 40, midY, { steps: 2 });
      expect(Number(await seek.getAttribute('data-at'))).toBe(start);
      await page.mouse.move(xAt(quarter), midY, { steps: 2 });
      await page.mouse.up();
      // After the finger lifts, a move over the bar seeks nothing.
      await page.mouse.move(xAt(aired * 0.75), midY, { steps: 2 });
      await nearTime(quarter);
      await expect(seek).toHaveAttribute('data-seeking', 'false', { timeout: 15_000 });
      expect(await playerMisfits(page), 'the player with its seek bar').toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `touch-player-seek-${locale}.png`), animations: 'disabled' });
      // Held sideways: the bar lies over the picture with the lines, and a tap on it seeks (not the picture's show/hide).
      await page.setViewportSize({ width: 800, height: 360 });
      await expect(view).toHaveAttribute('data-shape', 'wide');
      await expect(seek).toBeVisible();
      const wideTrack = (await page.getByTestId('touch-player-track').boundingBox())!;
      expect(wideTrack.x + wideTrack.width).toBeLessThanOrEqual(800);
      expect(wideTrack.height).toBeGreaterThanOrEqual(48);
      await page.getByTestId('touch-player-track').tap({ position: { x: wideTrack.width * aired * 0.75, y: wideTrack.height / 2 } });
      await expect(seek).toHaveAttribute('data-seeking', 'true');
      await nearTime(aired * 0.75);
      await expect(view).toHaveAttribute('data-quiet', 'false');
      expect(await playerMisfits(page), 'the player sideways with its seek bar').toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `touch-player-seek-wide-${locale}.png`), animations: 'disabled' });
      await expect(seek).toHaveAttribute('data-seeking', 'false', { timeout: 15_000 });
      await page.setViewportSize({ width: 360, height: 800 });
      await expect(view).toHaveAttribute('data-shape', 'upright');
      // Go live: the channel live again.
      await page.getByTestId('touch-player-goLive').tap();
      await expect(page.getByTestId('touch-player-badge')).toHaveText(words['badge.live']);
      await expect(page.getByTestId('touch-player-startOver')).toBeVisible();
      // Live: the programme on air's bar, no seek bar.
      await expect(page.getByTestId('touch-player-seek')).toHaveCount(0);
      await expect(page.getByTestId('touch-player-bar')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}

// Step 103c2b: "Channels" and the list under the buttons; a tap zaps there.
for (const locale of ['en-US', 'ar-SA'] as const) {
  test(`the player held upright, its channels, ${locale} (RELAY step 103c2b)`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const words = CATALOGS[locale];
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
    const liveRows = page.getByTestId('touch-live').locator('.tk-list__row');
    const names = await page.getByTestId('touch-live').locator('.tk-live__name').allTextContents();
    await liveRows.nth(1).tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    const view = page.getByTestId('touch-player');
    await expect(view).toBeVisible();

    // "Channels" under the buttons, the list filling the rest of the window, opened on the channel playing.
    const channels = page.getByTestId('touch-player-channels');
    await expect(channels.locator('h3')).toHaveText(words['player.channels']);
    const buttons = (await page.getByTestId('touch-player-buttons').boundingBox())!;
    const list = page.getByTestId('touch-player-list');
    const box = (await list.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(buttons.y + buttons.height);
    expect(Math.round(box.y + box.height)).toBe(800);
    await expect(list).toHaveAttribute('data-count', String(names.length));
    const current = list.locator('.tk-list__row[aria-current=true]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('data-index', '1');
    await expect(current).toBeInViewport();
    // Scrolled to it: the channel playing is the list's top row.
    await expect(list).toHaveAttribute('data-top', '1');
    // The rows are the Live tab's: number, name, what's on.
    expect(stripIsolates((await current.locator('.tk-live__name').textContent()) ?? '')).toBe(stripIsolates(names[1]!));
    expect(await playerMisfits(page), 'the player with its channels').toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `touch-player-channels-${locale}.png`), animations: 'disabled' });

    // A tap on another row: the line under the picture moves to it at once, its stream follows.
    const video = page.getByTestId('player-video');
    const before = await video.evaluate((v: HTMLVideoElement) => v.currentSrc);
    await list.locator('.tk-list__row[data-index="3"]').tap();
    await expect(list.locator('.tk-list__row[aria-current=true]')).toHaveAttribute('data-index', '3');
    expect(stripIsolates((await page.getByTestId('touch-player-channel').locator('.tk-player__name').textContent()) ?? '')).toBe(stripIsolates(names[3]!));
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc)).not.toBe(before);
    await expect(view).toBeVisible();
    // The channel on show again: nothing (no zap, the same stream).
    const playing = await video.evaluate((v: HTMLVideoElement) => v.currentSrc);
    await list.locator('.tk-list__row[data-index="3"]').tap();
    await page.waitForTimeout(600);
    expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc)).toBe(playing);

    // Scrolled to its end: the last row drawn and tappable.
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const last = list.locator(`.tk-list__row[data-index="${names.length - 1}"]`);
    await expect(last).toBeInViewport();

    // Back: the Live tab on the channel the list played, and the stream's preview box hidden under it.
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toBe('live/channels/3');
    await expect(view).toHaveCount(0);
    const covered = await video.evaluate((v: HTMLVideoElement) => {
      const r = v.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return true;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top !== v;
    });
    expect(covered, 'the TV preview box under the touch Live tab').toBe(true);
    expect(errors).toEqual([]);
  });
}

// Step 103d3b: the TV's spinner, subtitles and cards show through the touch player.
for (const words of LOCALES) {
  test(`the player held upright, ${words.locale}: the TV's spinner, subtitles and failure card through the view (RELAY step 103d3b)`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await addM3uAndWatch(new RemoteDriver(page), `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`, `locale=${words.locale}`);
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true }, `/?ui=touch&locale=${words.locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    await page.getByTestId('touch-live').locator('.tk-list__row').first().tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await expect(page.getByTestId('touch-player')).toBeVisible();
    const picture = (await page.getByTestId('touch-picture').boundingBox())!;
    const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;

    // The spinner (the plain e2e's stream never starts): in the picture's middle, the TV's player still hidden round it.
    const wait = page.getByTestId('player-wait');
    await expect(wait).toBeVisible();
    const waitBox = (await wait.boundingBox())!;
    expect([near(waitBox.x, picture.x), near(waitBox.y, picture.y), near(waitBox.width, picture.width), near(waitBox.height, picture.height)]).toEqual([true, true, true, true]);
    const spinner = (await wait.locator('.z-spinner').boundingBox())!;
    // (It turns, so its layout width, not its box's.)
    expect(await wait.locator('.z-spinner').evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(40);
    expect(spinner.y).toBeGreaterThan(picture.y);
    expect(spinner.y + spinner.height).toBeLessThan(picture.y + picture.height);
    await expect(page.getByTestId('player')).toBeHidden();
    // The lines under the picture stay over the TV's info bar (still hidden).
    await expect(page.getByTestId('touch-player-channel')).toBeVisible();

    // Subtitles: the TV's cue box (cues need real media, so one is set in its place) on the picture's bottom edge, a phone's size.
    const cue = await page.evaluate(() => {
      const bottom = document.querySelector('#app > .player .player__bottom')!;
      const box = document.createElement('div');
      box.className = 'subtitles subtitles--m';
      box.innerHTML = '<div class="subtitles__cue"><span class="subtitles__text">Cue</span></div>';
      bottom.appendChild(box);
      const r = box.getBoundingClientRect();
      const style = getComputedStyle(box);
      const out = { x: r.left, bottom: r.bottom, width: r.width, size: style.fontSize, visibility: style.visibility };
      box.remove();
      return out;
    });
    expect(cue.visibility).toBe('visible');
    expect([near(cue.x, picture.x), near(cue.bottom, picture.y + picture.height), near(cue.width, picture.width)]).toEqual([true, true, true]);
    expect(cue.size).toBe('16px');

    // A stream that fails: the TV's failure card over the view, across the window's middle, its buttons tapped.
    app.mockState.scenario = parseScenario({ rules: [{ match: { path: '/live/**' }, faults: [{ type: 'status', status: 404 }] }] }, 'touch-card');
    try {
      await page.getByTestId('touch-player-list').locator('.tk-list__row').nth(1).tap();
      const card = page.getByTestId('player-card');
      await expect(card).toBeVisible({ timeout: 30_000 });
      await expect(card).toHaveAttribute('data-category', 'provider');
      for (const [width, height] of [
        [360, 800],
        [800, 360],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect(card).toBeVisible();
        const box = (await card.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(16 - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(width - 16 + 1);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        expect(near(box.y + box.height / 2, height / 2)).toBe(true);
        // Over the view: the retry button is what a finger there hits, a finger's height.
        const retry = page.getByTestId('player-retry');
        const r = (await retry.boundingBox())!;
        expect(r.height).toBeGreaterThanOrEqual(48);
        expect(await retry.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
        })).toBe(true);
        expect(await misfits(page, '[data-testid=player-card]'), `the card at ${width}x${height}`).toEqual([]);
        await page.screenshot({ path: path.join(SHOTS, `touch-player-card-${words.locale}-${width}x${height}.png`), animations: 'disabled' });
      }
      await page.setViewportSize({ width: 360, height: 800 });
      // Retry once the stream is back: the card goes and the spinner waits for the stream again.
      app.mockState.scenario = null;
      await page.getByTestId('player-retry').tap();
      await expect(page.getByTestId('player-card')).toHaveCount(0);
      await expect(wait).toBeVisible();
    } finally {
      app.mockState.scenario = null;
    }
    // Only the streams the test failed on purpose.
    expect(errors.filter((e) => e !== 'console: Failed to load resource: the server responded with a status of 404 (Not Found)')).toEqual([]);
  });
}
