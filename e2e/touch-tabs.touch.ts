import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addM3uAndWatch, trackErrors } from './onboard';
import { appIdle } from './profile-edit';
import { RemoteDriver } from './remote-driver';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * The touch app's tab bar (RELAY step 103b1): Home, Live, Guide, Library and Search around the
 * TV's screens, along the bottom on a phone and a rail down the start side from 800 px wide. Each
 * tap closes the screen shown the way Back would and opens the tab's own screen. The source is
 * added on the TV's layout first (1920x1080, by keys), then the app opens again as the touch app.
 */

const SIZES = [
  { width: 360, height: 800, placement: 'bottom' },
  { width: 800, height: 1280, placement: 'side' },
] as const;

const LOCALES = [
  { locale: 'en-US', dir: 'ltr', labels: ['Home', 'Live TV', 'Guide', 'Library', 'Search'] },
  { locale: 'ar-SA', dir: 'rtl', labels: ['الرئيسية', 'البث المباشر', 'دليل البرامج', 'المكتبة', 'البحث'] },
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

/** The screen the live navigator shows (the live view's `<main>`, a child of `#app` beside the tabs). */
const shown = (page: Page): Promise<string | null> => page.evaluate(() => document.querySelector('#app > [data-screen]')?.getAttribute('data-screen') ?? null);

async function tapTab(page: Page, tabs: Locator, id: string, screen: RegExp): Promise<void> {
  await tabs.locator(`[data-tab="${id}"]`).tap();
  await expect.poll(() => shown(page), { message: `the ${id} tab's screen` }).toMatch(screen);
  await expect(tabs.locator(`[data-tab="${id}"]`)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.locator('[aria-selected="true"]')).toHaveCount(1);
}

for (const words of LOCALES) {
  test(`the tab bar, ${words.locale}: at the bottom on a phone, a rail on a tablet, each tab its screen`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await addM3uAndWatch(new RemoteDriver(page), `${host}/get.php?username=${U}&password=${P}&type=m3u_plus`, `locale=${words.locale}`);
    await appIdle(page);

    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`/?ui=touch&locale=${words.locale}`);
      const live = page.getByTestId('live');
      await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      await expect(page.locator('html')).toHaveAttribute('dir', words.dir);
      const tabs = page.getByTestId('touch-tabs');
      await expect(tabs).toHaveAttribute('data-placement', size.placement);
      await expect(tabs.locator('[role="tab"]')).toHaveText([...words.labels]);
      await expect(tabs.locator('[data-tab="live"]')).toHaveAttribute('aria-selected', 'true');
      expect(await shown(page)).toBe('live');

      // Held to the window's edge: the bottom on a phone; the start side on a tablet (the right in Arabic).
      const box = (await tabs.boundingBox())!;
      if (size.placement === 'bottom') {
        expect(Math.round(box.y + box.height)).toBe(size.height);
        expect(Math.round(box.width)).toBe(size.width);
      } else {
        expect(Math.round(box.height)).toBe(size.height);
        expect(Math.round(words.dir === 'rtl' ? box.x + box.width : box.x)).toBe(words.dir === 'rtl' ? size.width : 0);
      }
      const targets = await tabs.locator('[role="tab"]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      for (const height of targets) expect(height, 'a touch target').toBeGreaterThanOrEqual(48);
      await page.screenshot({ path: path.join(SHOTS, `touch-tabs-${words.locale}-${size.width}x${size.height}.png`), animations: 'disabled' });

      await tapTab(page, tabs, 'guide', /^guide$/);
      await tapTab(page, tabs, 'library', /^movies$/);
      await tapTab(page, tabs, 'home', /^home$/);
      await tapTab(page, tabs, 'search', /^search(-loading)?$/);
      await expect.poll(() => shown(page), { timeout: 10_000 }).toBe('search');
      await tapTab(page, tabs, 'live', /^live$/);
      // Each tab closed the one before: Back from the live screen asks to leave the app.
      await tapTab(page, tabs, 'guide', /^guide$/);
      await page.keyboard.press('Escape');
      await expect.poll(() => shown(page)).toBe('live');
      await expect(tabs.locator('[data-tab="live"]')).toHaveAttribute('aria-selected', 'true');
    }
    expect(errors).toEqual([]);
  });
}
