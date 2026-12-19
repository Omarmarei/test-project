import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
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

let app: MockServer;
/** The mock's `host:port`, typed the way a user would (no `http://`). */
let host: string;

test.beforeAll(async () => {
  // The real clock, as onboarding.spec.ts: the panel's guide is around today.
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

async function open(page: Page, query: string): Promise<Locator> {
  await page.goto(`/?ui=touch${query}`);
  const onboarding = setup(page);
  await expect(onboarding).toHaveAttribute('data-ready', 'true');
  await expect(onboarding).toHaveAttribute('data-ui', 'touch');
  return onboarding;
}

/** Nothing wider than the screen, and every button and row of the screen 48 px high or more. */
async function fitsTouch(page: Page, onboarding: Locator): Promise<void> {
  const box = await onboarding.evaluate((main) => ({ scroll: main.scrollWidth, client: main.clientWidth }));  expect(box.scroll, 'nothing wider than the screen').toBeLessThanOrEqual(box.client);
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

/** From the language screen to the sources, by taps: the terms, "New here", the questions as they come. */
async function toSources(page: Page, onboarding: Locator, language: 'en' | 'ar'): Promise<void> {
  await page.getByTestId(`language-${language}`).tap();
  await pastTerms(page, onboarding);
  await page.getByTestId('used-new').tap();
  await expect(onboarding).toHaveAttribute('data-screen', /^(trial|choices)$/, { timeout: 10_000 });
  if ((await onboarding.getAttribute('data-screen')) === 'trial') await page.getByTestId('action-0').tap();
  await expect(onboarding).toHaveAttribute('data-screen', 'choices');
  await page.getByTestId('action-0').tap();
  await expect(onboarding).toHaveAttribute('data-screen', 'source');
}

/** A tap on a field, then the system keyboard's typing (a phone's own: `ownKeyboard` is false). */
async function typeByTouch(page: Page, field: string, text: string): Promise<void> {
  const input = page.locator(`#onboarding-${field}`);
  await page.getByTestId(`field-${field}`).tap();
  await expect(input).toBeFocused();
  await page.keyboard.type(text);
  await expect(input).toHaveValue(text);
  // The text typed in the page's colour, on the page's background in an accent border (on the
  // focus fill's colours it was dark on dark, step 103a2a).
  const [pageText, background] = await page.evaluate(() => [getComputedStyle(document.body).color, getComputedStyle(document.body).backgroundColor]);
  await expect(input).toHaveCSS('color', pageText!);
  await expect(page.getByTestId(`field-${field}`).locator('.z-field__box')).toHaveCSS('background-color', background!);
}

for (const size of SIZES) {
  const phone = size.width < 600;
  test(`a source by taps, ${size.width}x${size.height}: ${phone ? 'no "Add it from your phone" on a phone' : 'a tablet keeps "Add it from your phone"'}, the Xtream form typed, a wrong password, Edit details, then done`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize(size);
    const onboarding = await open(page, '&locale=en-US');
    await toSources(page, onboarding, 'en');
    await expect(page.getByTestId('type-phone')).toHaveCount(phone ? 0 : 1);
    await expect(page.getByTestId('type-xtream')).toBeVisible();
    await expect(page.getByTestId('type-m3u')).toBeVisible();
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-source-${size.width}x${size.height}.png`), animations: 'disabled' });

    await page.getByTestId('type-xtream').tap();
    await expect(onboarding).toHaveAttribute('data-screen', 'form');
    // "Press OK on a field" is the remote's: not on a touch screen.
    await expect(page.getByTestId('form-hint')).toBeHidden();
    await typeByTouch(page, 'server', host);
    await typeByTouch(page, 'username', U);
    await typeByTouch(page, 'password', 'wrong');
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-form-${size.width}x${size.height}.png`), animations: 'disabled' });
    await page.getByTestId('action-0').tap();
    await expect(page.getByTestId('load-error')).toHaveAttribute('data-code', 'auth', { timeout: 20_000 });
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-failed-${size.width}x${size.height}.png`), animations: 'disabled' });

    // Edit details: the form as it was; the password pasted over (one input event, as a paste is).
    await page.getByTestId('action-0').tap();
    await expect(onboarding).toHaveAttribute('data-screen', 'form');
    await expect(page.locator('#onboarding-password')).toHaveValue('wrong');
    await page.getByTestId('field-password').tap();
    await page.locator('#onboarding-password').fill(P);
    await page.getByTestId('action-0').tap();
    await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
    await expect(page.getByTestId('done-live')).not.toHaveAttribute('data-n', '0');
    // The remote's key tips: not on a touch screen.
    await expect(page.getByTestId('done-tips')).toBeHidden();
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-done-${size.width}x${size.height}.png`), animations: 'disabled' });
    await page.getByTestId('action-0').tap();
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
    expect(errors).toEqual([]);
  });
}

test("an M3U file on the phone (step 103a2b): the system's picker, the file read from its address, then done and the channels", async ({ page }) => {
  const errors = trackErrors(page);
  // The provider's playlist, saved as a file on the phone.
  const list = Buffer.from(await (await fetch(`http://${host}/get.php?username=${U}&password=${P}&type=m3u_plus`)).arrayBuffer());
  expect(list.subarray(0, 7).toString()).toBe('#EXTM3U');
  await page.setViewportSize(SIZES[0]);
  const onboarding = await open(page, '&locale=en-US');
  await toSources(page, onboarding, 'en');
  // After the types, before the code.
  const rows = await onboarding.locator('.onboarding__type').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
  expect(rows.indexOf('type-file')).toBe(rows.indexOf('type-m3u') + 1);
  await expect(page.getByTestId('type-file')).toContainText('file on this device');
  await fitsTouch(page, onboarding);
  await page.screenshot({ path: path.join(SHOTS, 'touch-setup-source-file-360x800.png'), animations: 'disabled' });
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('type-file').tap();
  await (await chooser).setFiles({ name: 'Home list.m3u', mimeType: 'audio/x-mpegurl', buffer: list });
  await expect(onboarding).toHaveAttribute('data-screen', /^(loading|done)$/);
  await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
  // Named by the file, without its ending.
  await expect(onboarding).toContainText('Home list');
  await expect(page.getByTestId('done-live')).not.toHaveAttribute('data-n', '0');
  await page.getByTestId('action-0').tap();
  await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
  expect(errors).toEqual([]);
});

test('an M3U link pasted, in Arabic: the form right to left, loading, then done', async ({ page }) => {
  const errors = trackErrors(page);
  const onboarding = await open(page, '&locale=ar-SA');
  await toSources(page, onboarding, 'ar');
  await page.getByTestId('type-m3u').tap();
  await expect(onboarding).toHaveAttribute('data-screen', 'form');
  await page.getByTestId('field-playlist').tap();
  await page.locator('#onboarding-playlist').fill(`http://${host}/get.php?username=${U}&password=${P}&type=m3u_plus`);
  await fitsTouch(page, onboarding);
  await page.screenshot({ path: path.join(SHOTS, 'touch-setup-form-m3u-ar-412x915.png'), animations: 'disabled' });
  await page.getByTestId('action-0').tap();
  await expect(onboarding).toHaveAttribute('data-screen', /^(loading|done)$/);
  await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
  await fitsTouch(page, onboarding);
  await page.screenshot({ path: path.join(SHOTS, 'touch-setup-done-ar-412x915.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});
