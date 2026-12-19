import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addM3uAndWatch, trackErrors } from './onboard';
import { appIdle, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';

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
