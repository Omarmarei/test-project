import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { trackErrors } from './onboard';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * The touch kit (RELAY step 102e1) on its page, the desktop loop's `?ui=kit` (`?ui=touch` until step 103a1)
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
  await page.goto(`/?ui=kit${query}`);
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

/** A finger on the screen through Chromium's touch input (what a phone's touch screen sends): down, moves, up. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  };
  return {
    down: (x: number, y: number) => send('touchStart', x, y),
    move: (x: number, y: number) => send('touchMove', x, y),
    up: () => send('touchEnd'),
  };
}

/** The centre of row `index`. */
async function rowCentre(page: Page, index: number): Promise<{ x: number; y: number }> {
  const box = (await list(page).locator(`.tk-list__row[data-index="${index}"]`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('a long press opens the row menu without selecting the row; its items act; Back, the scrim and the cross close it (step 102e2)', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  const menu = page.getByRole('dialog', { name: 'Lablo Channel 3' });
  const touch = await finger(page);
  const at = await rowCentre(page, 2);
  await touch.down(at.x, at.y);
  await expect(menu).toBeVisible();
  await touch.up();
  // The lift's tap is swallowed: nothing selected, the focus where it was.
  await page.waitForTimeout(300);
  await expect(kit(page)).toHaveAttribute('data-picked', '-1');
  await expect(kit(page)).toHaveAttribute('data-focus', '0');
  // Items: real buttons of 48 px or more.
  const favourite = menu.getByRole('button', { name: 'Add to favourites' });
  expect((await favourite.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await favourite.tap();
  await expect(menu).toBeHidden();
  await expect(kit(page)).toHaveAttribute('data-favourite', '2');
  await expect(kit(page)).toHaveAttribute('data-picked', '-1');

  // "Play" on row 5's menu selects it.
  const five = await rowCentre(page, 5);
  await touch.down(five.x, five.y);
  await expect(page.getByRole('dialog', { name: 'Lablo Channel 6' })).toBeVisible();
  await touch.up();
  await page.getByRole('dialog').getByRole('button', { name: 'Play' }).tap();
  await expect(kit(page)).toHaveAttribute('data-picked', '5');
  await expect(kit(page)).toHaveAttribute('data-focus', '5');

  // Back closes it: Escape from a keyboard, GoBack from the Android shell.
  for (const back of ['Escape', 'GoBack']) {
    await touch.down(at.x, at.y);
    await expect(menu).toBeVisible();
    await touch.up();
    if (back === 'Escape') await page.keyboard.press('Escape');
    else await page.evaluate((key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })), back);
    await expect(menu, back).toBeHidden();
  }
  // A tap on the scrim above the panel, and the cross.
  await touch.down(at.x, at.y);
  await expect(menu).toBeVisible();
  await touch.up();
  await page.touchscreen.tap(20, 20);
  await expect(menu).toBeHidden();
  await touch.down(at.x, at.y);
  await expect(menu).toBeVisible();
  await touch.up();
  await page.getByTestId('touch-menu-close').tap();
  await expect(menu).toBeHidden();
  await expect(kit(page)).toHaveAttribute('data-picked', '5');
  expect(errors).toEqual([]);
});

test('a finger that scrolls is no long press (step 102e2)', async ({ page }) => {
  await open(page);
  const touch = await finger(page);
  const at = await rowCentre(page, 6);
  await touch.down(at.x, at.y);
  for (let step = 1; step <= 6; step += 1) await touch.move(at.x, at.y - step * 30);
  await page.waitForTimeout(800);
  // The finger scrolled the list (180 px: about 3 rows), with no menu while it stayed down.
  await expect(list(page)).not.toHaveAttribute('data-top', '0');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await touch.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(kit(page)).toHaveAttribute('data-picked', '-1');
});

test('the sheet holds a form field for the system keyboard, named by its label (step 102e2)', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await page.getByTestId('touch-new').tap();
  const sheet = page.getByRole('dialog', { name: 'New list' });
  await expect(sheet).toBeVisible();
  const field = sheet.getByLabel('Name (optional)');
  await expect(field).toHaveAttribute('dir', 'auto');
  expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // The hint is read with the field.
  const line = await field.getAttribute('aria-describedby');
  await expect(page.locator(`#${line}`)).toHaveText(/^Leave it empty to call it \W*Favourites\W*$/);
  // A tap on the label puts the caret in the box.
  await sheet.getByText('Name (optional)').tap();
  await expect(field).toBeFocused();
  await page.keyboard.type('Evening');
  await expect(field).toHaveValue('Evening');
  await page.screenshot({ path: path.join(SHOTS, 'touch-kit-sheet-412x915.png'), animations: 'disabled' });
  await sheet.getByRole('button', { name: 'Create list' }).tap();
  await expect(sheet).toBeHidden();
  await expect(kit(page)).toHaveAttribute('data-made', 'Evening');
  expect(errors).toEqual([]);
});

type KitHooks = { labloTouchKit: { focus: (index: number) => void; metrics: (query: string) => void } };

/** As the shell would on a change: the system's font size, Larger text, the insets. */
async function metrics(page: Page, query: string): Promise<void> {
  await page.evaluate((q) => {
    (window as unknown as KitHooks).labloTouchKit.metrics(q);
  }, query);
}

/** The list's row height, the rows its box holds whole at it, and the rows drawn. */
async function rowsNow(page: Page): Promise<{ row: number; fit: number; drawn: number[] }> {
  const row = Number(await list(page).getAttribute('data-row'));
  const fit = await list(page).evaluate((el, r) => Math.floor(el.clientHeight / r), row);
  return { row, fit, drawn: await drawn(page) };
}

test('text grows with the system font size and Larger text: rows from rem, the window from their height, nothing cut (step 102e3)', async ({ page }) => {
  const errors = trackErrors(page);
  // The system's font size at 130 % and Larger text: 16 x 1.3 x 1.25 = 26 px.
  await open(page, '&fontScale=1.3&large=on');
  await expect(page.locator('html')).toHaveCSS('font-size', '26px');
  await expect(list(page)).toHaveAttribute('data-row', '91');
  let now = await rowsNow(page);
  expect(now.fit).toBeGreaterThan(3);
  expect(now.drawn).toEqual(Array.from({ length: now.fit + OVERSCAN }, (_, i) => i));
  const firstRow = list(page).locator('.tk-list__row').first();
  expect((await firstRow.boundingBox())!.height).toBeCloseTo(91, 0);
  await expect(firstRow.locator('.tk-kit__name')).toHaveCSS('font-size', '26px');
  // The tabs' labels too: 0.75 rem.
  await expect(page.locator('.tk-tabs__label').first()).toHaveCSS('font-size', '19.5px');
  // Every control still 48 px or more, its text inside it; the channel number whole.
  for (const box of await page.locator('button').evaluateAll((all) =>
    all.map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent ?? '', h: b.getBoundingClientRect().height, fits: b.scrollHeight <= b.clientHeight + 1 })),
  )) {
    expect(box.h, box.name).toBeGreaterThanOrEqual(48);
    expect(box.fits, box.name).toBe(true);
  }
  for (const cut of await list(page).locator('.tk-kit__number').evaluateAll((all) => all.map((n) => n.scrollWidth > n.clientWidth))) expect(cut).toBe(false);
  await page.screenshot({ path: path.join(SHOTS, 'touch-kit-large-text-412x915.png'), animations: 'disabled' });

  // The size changes while the page is open (the follow-on): the focus from code on row 300, then
  // the default size: the same top row, shorter rows, more of them, the box scrolled to match.
  await page.evaluate(() => {
    (window as unknown as KitHooks).labloTouchKit.focus(300);
  });
  const top = Number(await list(page).getAttribute('data-top'));
  expect(top).toBeLessThanOrEqual(300);
  await metrics(page, '');
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
  await expect(list(page)).toHaveAttribute('data-row', String(ROW));
  now = await rowsNow(page);
  await expect(list(page)).toHaveAttribute('data-top', String(top));
  expect(await list(page).evaluate((el) => el.scrollTop)).toBe(top * ROW);
  expect(now.drawn).toEqual(Array.from({ length: now.fit + 2 * OVERSCAN }, (_, i) => top - OVERSCAN + i));
  await expect(list(page).locator('.tk-list__row[data-index="300"]')).toHaveAttribute('data-state', 'focused');

  // The smallest system size: the rows stay a touch target (13.6 px text, rows of 48 px).
  await metrics(page, 'fontScale=0.85');
  await expect(page.locator('html')).toHaveCSS('font-size', '13.6px');
  await expect(list(page)).toHaveAttribute('data-row', '48');
  now = await rowsNow(page);
  expect(now.drawn.length).toBe(now.fit + 2 * OVERSCAN);
  // A shorter box (the window resized, the tabs where they were): fewer rows, measured again.
  const before = now.fit;
  await page.setViewportSize({ width: 412, height: 600 });
  await expect.poll(async () => (await rowsNow(page)).fit).toBeLessThan(before);
  now = await rowsNow(page);
  expect(now.drawn.length).toBe(now.fit + 2 * OVERSCAN);
  expect(errors).toEqual([]);
});

for (const locale of ['en-US', 'ar-SA'] as const) {
  test(`safe areas in ${locale}: the shell's insets keep the kit and the sheet clear, by physical side (step 102e3)`, async ({ page }) => {
    const errors = trackErrors(page);
    const size = page.viewportSize()!;
    // A status bar of 24, a gesture bar of 48, a cut-out of 30 on the left, 10 on the right.
    await open(page, `&locale=${locale}&insets=24,10,48,30`);
    const box = (await kit(page).boundingBox())!;
    expect(box.x).toBe(30);
    expect(box.y).toBe(24);
    expect(box.x + box.width).toBe(size.width - 10);
    expect(box.y + box.height).toBe(size.height - 48);
    // The tabs sit above the gesture bar; the list's window is what the smaller box holds.
    const tabs = (await page.getByTestId('touch-tabs').boundingBox())!;
    expect(tabs.y + tabs.height).toBeCloseTo(size.height - 48, 0);
    const now = await rowsNow(page);
    expect(now.drawn).toEqual(Array.from({ length: now.fit + OVERSCAN }, (_, i) => i));
    // The sheet's ground runs to the bottom edge; its content stays above the gesture bar.
    await page.getByTestId('touch-new').tap();
    const panel = page.getByRole('dialog');
    const ground = (await panel.boundingBox())!;
    expect(ground.y + ground.height).toBeCloseTo(size.height, 0);
    await expect(panel).toHaveCSS('padding-bottom', '48px');
    await expect(panel).toHaveCSS('padding-left', '30px');
    await expect(panel).toHaveCSS('padding-right', '10px');
    const create = (await panel.getByTestId('touch-create').boundingBox())!;
    expect(create.y + create.height).toBeLessThanOrEqual(size.height - 48);
    await page.screenshot({ path: path.join(SHOTS, `touch-kit-insets-${locale}-412x915.png`), animations: 'disabled' });
    expect(errors).toEqual([]);
  });
}

test('TalkBack: every control a named button, tab, field or list, in the accessibility tree (step 102e3)', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(kit(page)).toMatchAriaSnapshot(`
    - navigation:
      - tablist:
        - tab "Home"
        - tab "Live TV" [selected]
        - tab "Guide"
        - tab "Movies"
        - tab "Search"
    - banner:
      - button "Search"
      - button "New list"
      - button "Play" [disabled]
    - list "Channels":
      - listitem:
        - button "101 Lablo Channel 1"
      - listitem:
        - button "102 Lablo Channel 2"
  `);
  // A long list read by TalkBack: each row says where it is in all 5,000, and the row picked is current.
  const item = list(page).locator('[role="listitem"]').nth(1);
  await expect(item).toHaveAttribute('aria-posinset', '2');
  await expect(item).toHaveAttribute('aria-setsize', String(CHANNELS));
  await list(page).locator('.tk-list__row[data-index="1"]').tap();
  await expect(list(page).locator('.tk-list__row[data-index="1"]')).toHaveAttribute('aria-current', 'true');
  await expect(list(page).locator('.tk-list__row[data-index="0"]')).not.toHaveAttribute('aria-current', /.*/);
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();

  // The row menu (TalkBack's long press is a context menu) and the sheet: modal dialogs, named.
  await list(page).locator('.tk-list__row[data-index="4"]').dispatchEvent('contextmenu');
  await expect(page.getByTestId('touch-menu')).toMatchAriaSnapshot(`
    - dialog "Lablo Channel 5":
      - heading "Lablo Channel 5" [level=2]
      - button "Close"
      - list:
        - listitem:
          - button "Play"
        - listitem:
          - button "Add to favourites"
  `);
  await page.getByTestId('touch-menu-close').tap();
  await page.getByTestId('touch-new').tap();
  await expect(page.getByTestId('touch-sheet')).toMatchAriaSnapshot(`
    - dialog "New list":
      - heading "New list" [level=2]
      - button "Close"
      - textbox "Name (optional)"
      - button "Create list"
  `);
  expect(errors).toEqual([]);
});
