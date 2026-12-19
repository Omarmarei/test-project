import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { trackErrors } from './onboard';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * Setup in the touch app (RELAY step 103a1): the desktop loop's `?ui=touch`, which loads touch.js
 * as Android's shell does on a phone, in the `touch` project (touch events). The screens are the
 * TV's, drawn for a phone by touch.js's CSS; each step here is a tap. The fake shell's font size and
 * insets come from the address (`fontScale`, `insets=top,right,bottom,left`) and change by
 * `window.labloMetrics`.
 */

/** A phone and a tablet upright. */
const SIZES = [
  { width: 360, height: 800 },
  { width: 800, height: 1280 },
] as const;

const setup = (page: Page): Locator => page.getByTestId('onboarding');

async function open(page: Page, query: string): Promise<Locator> {
  await page.goto(`/?ui=touch${query}`);
  const onboarding = setup(page);
  await expect(onboarding).toHaveAttribute('data-ready', 'true');
  await expect(onboarding).toHaveAttribute('data-ui', 'touch');
  return onboarding;
}

/** Nothing wider than the screen, and every button and row of the screen 48 px high or more. */
async function fitsTouch(page: Page, onboarding: Locator): Promise<void> {
  const box = await onboarding.evaluate((main) => ({ scroll: main.scrollWidth, client: main.clientWidth }));
  expect(box.scroll, 'nothing wider than the screen').toBeLessThanOrEqual(box.client);
  const heights = await onboarding.locator('.z-button, .onboarding__type').evaluateAll((els) => els.map((el) => (el as HTMLElement).getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height, 'a touch target').toBeGreaterThanOrEqual(48);
}

/** The screen after the terms (the data's country, on some stores, then "New here"). */
async function pastTerms(page: Page, onboarding: Locator): Promise<void> {
  await expect(onboarding).toHaveAttribute('data-screen', /^(agree|abroad|used)$/);
  if ((await onboarding.getAttribute('data-screen')) === 'agree') await page.getByTestId('agree-agree').tap();
  await expect(onboarding).toHaveAttribute('data-screen', /^(abroad|used)$/);
  if ((await onboarding.getAttribute('data-screen')) === 'abroad') await page.getByTestId('action-0').tap();
  await expect(onboarding).toHaveAttribute('data-screen', 'used');
}

for (const size of SIZES) {
  test(`setup's first screens by taps, ${size.width}x${size.height}: language, terms, new here, the questions, to the sources`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize(size);
    const onboarding = await open(page, '&locale=en-US&insets=24,0,16,0');
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'touch');
    await expect(onboarding).toHaveAttribute('data-screen', 'language');
    // The edges keep clear of the bars: 24 + 16 px at the top, 16 + 16 at the bottom.
    await expect(onboarding).toHaveCSS('padding-top', '40px');
    await expect(onboarding).toHaveCSS('padding-bottom', '32px');
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-language-${size.width}x${size.height}.png`), animations: 'disabled' });
    await page.getByTestId('language-en').tap();

    await expect(onboarding).toHaveAttribute('data-screen', /^(agree|abroad|used)$/);
    if ((await onboarding.getAttribute('data-screen')) === 'agree') {
      // The terms scroll with the page; the QR to read them on a phone is not drawn on the phone.
      await expect(page.getByTestId('agree-qr')).toBeHidden();
      await fitsTouch(page, onboarding);
      await page.screenshot({ path: path.join(SHOTS, `touch-setup-terms-${size.width}x${size.height}.png`), animations: 'disabled' });
    }
    await pastTerms(page, onboarding);
    await fitsTouch(page, onboarding);
    await page.getByTestId('used-new').tap();

    await expect(onboarding).toHaveAttribute('data-screen', /^(trial|choices)$/, { timeout: 10_000 });
    if ((await onboarding.getAttribute('data-screen')) === 'trial') {
      await fitsTouch(page, onboarding);
      await page.getByTestId('action-0').tap();
    }
    await expect(onboarding).toHaveAttribute('data-screen', 'choices');
    await fitsTouch(page, onboarding);
    // A tap on a choice turns it on, a second off, a third on again.
    const backup = page.getByTestId('choice-backup');
    await expect(backup).toHaveAttribute('data-on', 'false');
    await backup.tap();
    await expect(backup).toHaveAttribute('data-on', 'true');
    await backup.tap();
    await expect(backup).toHaveAttribute('data-on', 'false');
    await backup.tap();
    await expect(backup).toHaveAttribute('data-on', 'true');
    // No focus drawn on a touch screen: the row last tapped looks as the other, its words the page's.
    await expect(backup).toHaveAttribute('data-state', 'focused');
    const look = (row: Locator) => row.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector('.onboarding__type-label')!).color]);
    expect(await look(backup)).toEqual(await look(page.getByTestId('choice-reports')));
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-choices-${size.width}x${size.height}.png`), animations: 'disabled' });
    await page.getByTestId('action-0').tap();
    await expect(onboarding).toHaveAttribute('data-screen', 'source');
    expect(errors).toEqual([]);
  });
}

test("Arabic setup: right to left, the insets on the shell's own sides", async ({ page }) => {
  const errors = trackErrors(page);
  const onboarding = await open(page, '&locale=ar-SA&insets=0,30,0,10');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  // Physical sides, never mirrored: the cut-out is on the right whatever the language.
  await expect(onboarding).toHaveCSS('padding-right', '46px');
  await expect(onboarding).toHaveCSS('padding-left', '26px');
  await page.getByTestId('language-ar').tap();
  await pastTerms(page, onboarding);
  await fitsTouch(page, onboarding);
  await page.screenshot({ path: path.join(SHOTS, 'touch-setup-used-ar-412x915.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});

test("the system's font size and Larger text size setup's words, and follow a change", async ({ page }) => {
  const onboarding = await open(page, '&locale=en-US&fontScale=1.3');
  const title = page.getByTestId('choose-en');
  // 16 px x 1.3 at the root; the title is 1.5 rem.
  await expect(page.locator('html')).toHaveCSS('font-size', '20.8px');
  await expect(title).toHaveCSS('font-size', '31.2px');
  // The shell's change (a new font size): the words follow, nothing wider than the screen.
  await page.evaluate(() => (window as unknown as { labloMetrics: (query: string) => void }).labloMetrics('fontScale=2'));
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  await expect(title).toHaveCSS('font-size', '48px');
  await fitsTouch(page, onboarding);
  // Larger text (the profile's, on <html> as on a TV): 1.25 times more, never the TV's px sizes.
  await page.evaluate(() => (window as unknown as { labloMetrics: (query: string) => void }).labloMetrics('fontScale=1'));
  await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));
  await expect(page.locator('html')).toHaveCSS('font-size', '20px');
  await expect(title).toHaveCSS('font-size', '30px');
});
