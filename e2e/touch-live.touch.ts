import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addM3uAndWatch, trackErrors } from './onboard';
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
      // The chips and the rows scroll under the finger, so the one at a scroller's edge is cut by its
      // scroller, which a TV's list never shows: hide those for the check (each shows whole once scrolled to).
      const edge = await page.evaluate(() => {
        const hidden: HTMLElement[] = [];
        for (const item of document.querySelectorAll<HTMLElement>('[data-testid=touch-live] .tk-live__group-item, [data-testid=touch-live] .tk-list__row')) {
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
      });
      // At most the chips past the first scroller's end and the last row: the rest are measured.
      expect(edge, 'items cut at a scroller edge').toBeLessThan(20);
      expect(await misfits(page, '[data-testid=touch-live]'), `the Live tab at ${size.width}x${size.height}`).toEqual([]);
      await page.evaluate(() => {
        document.getElementById('fit-edge')?.remove();
        for (const item of document.querySelectorAll('[data-fit-edge]')) item.removeAttribute('data-fit-edge');
      });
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

    // Turned sideways: the TV's player for now (step 103d), the picture the whole screen again.
    await page.setViewportSize({ width: 800, height: 360 });
    await expect(view).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-touch-player', 'on');
    await expect.poll(async () => (await video.boundingBox())?.width ?? 0).toBeGreaterThan(360);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(view).toBeVisible();
    await expect.poll(async () => near(await video.boundingBox(), picture)).toBe(true);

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
