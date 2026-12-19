import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { trackErrors } from './onboard';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * The touch kit (RELAY step 102e1) on its page, the desktop loop's `?ui=touch`
 * (apps/tv/src/dev/touch-kit.tsx), in the `touch` project (touch events, a phone's size). The
 * list is the first caller of `Screen.scrollTo` (step 102d1): a scroll moves the zone's view and
 * leaves the focus, a tap focuses and selects, and a view the engine moves scrolls the box.
 */

/** A channel row's height (`KIT_ROW`) and the made-up channels (`KIT_CHANNELS`). */
const ROW = 56;
const CHANNELS = 5000;
/** The rows drawn beyond the window on each side (`TOUCH_OVERSCAN`). */
const OVERSCAN = 4;

/** A phone (360 and 412 wide), a tablet upright and a tablet on its side (look A: a side rail from 800). */
const SIZES = [
  { width: 360, height: 800, rail: false },
  { width: 412, height: 915, rail: false },
  { width: 800, height: 1280, rail: true },
  { width: 1280, height: 800, rail: true },
] as const;

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/?ui=touch${query}`);
  await expect(page.getByTestId('touch-list')).toHaveAttribute('data-count', String(CHANNELS));
}

const kit = (page: Page) => page.getByTestId('touch-kit');
const list = (page: Page) => page.getByTestId('touch-list');

/** The row indexes drawn, in order. */
async function drawn(page: Page): Promise<number[]> {
  return list(page)
    .locator('.tk-list__row')
    .evaluateAll((rows) => rows.map((row) => Number(row.getAttribute('data-index'))));
}

/** The rows the list's box holds whole: the zone's `visible`. */
async function boxRows(page: Page): Promise<number> {
  return list(page).evaluate((el, row) => Math.floor(el.clientHeight / row), ROW);
}

for (const size of SIZES) {
  test(`lays out the kit ${size.width}x${size.height}: tabs ${size.rail ? 'down the side' : 'along the bottom'}, every target 48 px or more, a window of rows`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: size.width, height: size.height });
    await open(page);
    const tabs = page.getByTestId('touch-tabs');
    await expect(tabs).toHaveAttribute('data-placement', size.rail ? 'side' : 'bottom');
    const tabsBox = (await tabs.boundingBox())!;
    const listBox = (await list(page).boundingBox())!;
    if (size.rail) {
      expect(tabsBox.x + tabsBox.width).toBeLessThanOrEqual(listBox.x + 1);
      expect(tabsBox.height).toBeCloseTo(size.height, 0);
    } else {
      expect(tabsBox.y).toBeGreaterThanOrEqual(listBox.y + listBox.height - 1);
      expect(tabsBox.y + tabsBox.height).toBeCloseTo(size.height, 0);
      expect(tabsBox.width).toBeCloseTo(size.width, 0);
    }
    // Every button: a real one, 48 px or more each way, with a name.
    const buttons = page.locator('button');
    expect(await buttons.count()).toBeGreaterThan(8);
    for (const box of await buttons.evaluateAll((all) => all.map((b) => ({ w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, name: b.getAttribute('aria-label') ?? b.textContent ?? '' })))) {
      expect(box.w, box.name).toBeGreaterThanOrEqual(48);
      expect(box.h, box.name).toBeGreaterThanOrEqual(48);
      expect(box.name.trim(), 'a name').not.toBe('');
    }
    // The zone's window is what the box holds; only it and the overscan are drawn.
    const visible = await boxRows(page);
    expect(visible).toBeGreaterThan(5);
    expect(await drawn(page)).toEqual(Array.from({ length: visible + OVERSCAN }, (_, i) => i));
    await page.screenshot({ path: path.join(SHOTS, `touch-kit-${size.width}x${size.height}.png`), animations: 'disabled' });
    expect(errors).toEqual([]);
  });
}

test('a scroll moves the window and leaves the focus; a tap focuses and selects; the end stays where the finger left it', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  const visible = await boxRows(page);
  await expect(kit(page)).toHaveAttribute('data-focus', '0');
  await expect(list(page).locator('.tk-list__row[data-index="0"]')).toHaveAttribute('data-state', 'focused');
  // A real scroll of the box (the wheel over it): 100 rows.
  const box = (await list(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 100 * ROW);
  await expect(list(page)).toHaveAttribute('data-top', '100');
  await expect(kit(page)).toHaveAttribute('data-focus', '0');
  expect(await drawn(page)).toEqual(Array.from({ length: visible + 2 * OVERSCAN }, (_, i) => 100 - OVERSCAN + i));
  // Nothing was selected by the scroll.
  await expect(kit(page)).toHaveAttribute('data-picked', '-1');
  await expect(page.getByTestId('touch-play')).toBeDisabled();

  // A tap on a row: it takes the focus and is selected; the view stays.
  await list(page).locator('.tk-list__row[data-index="103"]').tap();
  await expect(kit(page)).toHaveAttribute('data-picked', '103');
  await expect(kit(page)).toHaveAttribute('data-focus', '103');
  await expect(page.getByTestId('touch-picked')).toHaveText('Lablo Channel 104');
  await expect(page.getByTestId('touch-play')).toBeEnabled();
  await expect(list(page)).toHaveAttribute('data-top', '100');
  await expect(list(page).locator('.tk-list__row[data-index="103"]')).toHaveAttribute('data-state', 'focused');

  // To the end: the view is the last window, and the box isn't pulled back.
  await list(page).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(list(page)).toHaveAttribute('data-top', String(CHANNELS - visible));
  const scrolled = await list(page).evaluate((el) => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight }));
  expect(scrolled.top).toBeCloseTo(scrolled.max, 0);
  await expect(kit(page)).toHaveAttribute('data-focus', '103');
  expect(errors).toEqual([]);
});

test('a view the engine moves (the focus from code) scrolls the box to it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    (window as unknown as { labloTouchKit: { focus: (index: number) => void } }).labloTouchKit.focus(3000);
  });
  await expect(kit(page)).toHaveAttribute('data-focus', '3000');
  const top = Number(await list(page).getAttribute('data-top'));
  const visible = await boxRows(page);
  // The focus is in the window, and the box shows the window.
  expect(top).toBeLessThanOrEqual(3000);
  expect(top + visible).toBeGreaterThan(3000);
  expect(await list(page).evaluate((el) => el.scrollTop)).toBe(top * ROW);
  await expect(list(page).locator('.tk-list__row[data-index="3000"]')).toHaveAttribute('data-state', 'focused');
  // A tab: tapped, it is the one selected.
  const guide = page.locator('[data-tab="guide"]');
  await expect(guide).toHaveAttribute('aria-selected', 'false');
  await guide.tap();
  await expect(guide).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-tab="live"]')).toHaveAttribute('aria-selected', 'false');
});

test('right to left in Arabic: the rail on the right, each row from the right, the tabs in Arabic', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '&locale=ar-SA');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const tabsBox = (await page.getByTestId('touch-tabs').boundingBox())!;
  const listBox = (await list(page).boundingBox())!;
  expect(tabsBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width - 1);
  const row = list(page).locator('.tk-list__row[data-index="0"]');
  const number = (await row.locator('.tk-kit__number').boundingBox())!;
  const name = (await row.locator('.tk-kit__name').boundingBox())!;
  expect(number.x).toBeGreaterThan(name.x);
  // The tabs' words are the Arabic catalog's, not English.
  const live = page.locator('[data-tab="live"] .tk-tabs__label');
  await expect(live).not.toHaveText('Live TV');
  await expect(live).toHaveText(/[\u0600-\u06FF]/);
  // The current row's accent bar is on the start side: the right.
  const shadow = await row.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(shadow).toMatch(/-4px 0px 0px 0px inset/);
  await page.screenshot({ path: path.join(SHOTS, 'touch-kit-ar-1280x800.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});
