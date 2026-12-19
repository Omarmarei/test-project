import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { devSignedAnswer } from '../tools/engines/src/config';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addM3uAndWatch, trackErrors } from './onboard';
import { chips } from './parental-steps';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_FIRST, toSettingsRow } from './settings-rows';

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
    // The page as wide as the phone (step 103b0): touch.js sets the viewport tag Android's page has as a TV's.
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', 'width=device-width, initial-scale=1');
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

/** A code the TV could have made, under which the stand-in has no backup. */
const NO_BACKUP = '7ZZZ ZZZZ ZZZZ ZZZZ ZZZZ ZZZZ ZZ';
const M3U_LIST = '#EXTM3U\n#EXTINF:-1 tvg-id="news" group-title="News",Family News\nhttp://127.0.0.1:9/live/1.ts\n';

async function withConfig(run: (server: ConfigServer) => Promise<void>): Promise<void> {
  const server = await startConfigServer(devSignedAnswer(doc()));
  server.file('/list.m3u', M3U_LIST, 'audio/x-mpegurl');
  try {
    await run(server);
  } finally {
    await server.close();
  }
}

/** No config run and no backup worker in the database. */
async function appIdle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false))).toBe(true);
}

/**
 * A backup made on a TV (the TV's setup by keys at 1920 wide, "Allow", the M3U list, an upload),
 * its code read from Settings › Backup; then the app data wiped. Returns the code.
 */
async function backupThenWipe(page: Page, server: ConfigServer): Promise<string> {
  const remote = new RemoteDriver(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, `api=${server.origin}&locale=en-US`);
  await appIdle(page);
  expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('sent');
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 5; i += 1) await remote.go('RIGHT', `live/header/${i}`);
  await remote.go('OK', SETTINGS_FIRST);
  await toSettingsRow(remote, 'backup');
  await remote.go('OK', 'backup/switch/0');
  const code = (await page.getByTestId('backup-code').getAttribute('data-code')) ?? '';
  expect(code).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  await appIdle(page);
  await page.goto('/?screen=gallery');
  const wiped = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const request = indexedDB.deleteDatabase('lablo');
        request.onsuccess = () => resolve('ok');
        request.onerror = () => resolve('error');
        request.onblocked = () => resolve('blocked');
      }),
  );
  expect(wiped).toBe('ok');
  return code;
}

/** From the source list's "Use a backup code" (its last row) to the code's screen, by a tap. */
async function toCodeScreen(page: Page, onboarding: Locator): Promise<Locator> {
  const rows = await onboarding.locator('.onboarding__type').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
  expect(rows[rows.length - 1]).toBe('type-restore');
  await page.getByTestId('type-restore').tap();
  const screen = page.getByTestId('restore-code');
  await expect(screen).toHaveAttribute('data-phase', 'typing');
  // No "Press OK on a field" and the like: the field is tapped, nothing more.
  await expect(page.locator('#onboarding-code')).toHaveAttribute('dir', 'ltr');
  return screen;
}

/**
 * An element's ground, border and text colours once its transitions have ended (boxes and buttons
 * ease their colours over --motion-fast: read at once, a focused one still looks idle).
 */
async function settledLook(el: Locator): Promise<string[]> {
  await el.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)).then(() => undefined));
  return el.evaluate((node) => {
    const style = getComputedStyle(node);
    return [style.backgroundColor, style.borderTopColor, style.color];
  });
}

/**
 * The code's field with the focus on it but not typed in looks idle: the raised surface, the page's
 * text, never the TV's focus fill (step 103a3a: the answer put the focus back on a teal box).
 */
async function idleCodeField(page: Page, border: 'border' | 'danger'): Promise<void> {
  const field = page.getByTestId('field-code');
  await expect(field).toHaveClass(/is-focused/);
  await expect(field).not.toHaveClass(/is-editing/);
  const want = await page.evaluate((side) => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--color-surface-raised)';
    probe.style.borderColor = `var(--color-${side})`;
    document.body.appendChild(probe);
    const style = getComputedStyle(probe);
    const answer = [style.backgroundColor, style.borderTopColor, getComputedStyle(document.body).color];
    probe.remove();
    return answer;
  }, border);
  const box = field.locator('.z-field__box');
  expect((await settledLook(box)).slice(0, 2)).toEqual([want[0], want[1]]);
  await expect(page.locator('#onboarding-code')).toHaveCSS('color', want[2]!);
}

/** The code's field cleared and `text` typed into it with the system keyboard. */
async function retypeCode(page: Page, text: string): Promise<void> {
  await page.getByTestId('field-code').tap();
  await expect(page.locator('#onboarding-code')).toBeFocused();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(text);
}

test('restore by code, by taps (step 103a3a): a code too short, one with no backup, then the real one: "Welcome back" and the live list', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await withConfig(async (server) => {
    const code = await backupThenWipe(page, server);
    const before = server.backup.requests.length;
    await page.setViewportSize(SIZES[0]);
    const onboarding = await open(page, `&api=${server.origin}&locale=en-US`);
    await toSources(page, onboarding, 'en');
    const screen = await toCodeScreen(page, onboarding);
    await expect(page.getByTestId('onboarding-title')).toHaveText('Restore with a backup code');
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, 'touch-setup-code-360x800.png'), animations: 'disabled' });

    // Too short: its problem under the field, nothing asked.
    await retypeCode(page, code.slice(0, 20).toLowerCase());
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-problem', 'length');
    await idleCodeField(page, 'danger');
    await expect(screen).toContainText('A backup code has 26 letters and digits.');
    expect(server.backup.requests).toHaveLength(before);

    // A code with no backup: the stand-in's 404, said under the field.
    await retypeCode(page, NO_BACKUP.toLowerCase());
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-notice', 'none', { timeout: 20_000 });
    await expect(page.getByTestId('restore-notice')).toHaveText('No backup was found for this code. Check it and try again.');
    await idleCodeField(page, 'border');
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, 'touch-setup-code-none-360x800.png'), animations: 'disabled' });

    // The real code: "Opening your backup", then the app starts again in the touch app.
    await retypeCode(page, code.toLowerCase());
    const release = server.backup.holdGets();
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-phase', 'restoring');
    await expect.poll(() => server.backup.held()).toBe(1);
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, 'touch-setup-code-restoring-360x800.png'), animations: 'disabled' });
    release();
    await expect(page.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome', { timeout: 20_000 });
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'touch');
    await expect(page.getByTestId('backup-title')).toHaveText('Welcome back');
    const live = page.getByTestId('live');
    await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
    await expect(live).toContainText('Family News');
  });
  expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1)).toEqual([]);
});

test('restore by code in Arabic at 800 wide (step 103a3a): the code left to right, the answer in Arabic, Cancel while restoring', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await withConfig(async (server) => {
    await page.setViewportSize(SIZES[1]);
    const onboarding = await open(page, `&api=${server.origin}&locale=ar-SA`);
    await toSources(page, onboarding, 'ar');
    const screen = await toCodeScreen(page, onboarding);
    await expect(page.getByTestId('onboarding-title')).toHaveText(AR['restore.title']);

    // A character no code has: its problem in Arabic.
    await retypeCode(page, 'u'.repeat(26));
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-problem', 'invalid');
    await idleCodeField(page, 'danger');
    await expect(screen).toContainText(AR['restore.invalid']);

    await retypeCode(page, NO_BACKUP);
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-notice', 'none', { timeout: 20_000 });
    await expect(page.getByTestId('restore-notice')).toHaveText(AR['restore.none']);
    await idleCodeField(page, 'border');
    // The label at the right, the box under it; the code inside it left to right.
    expect(await page.locator('#onboarding-code').evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
    await fitsTouch(page, onboarding);
    await page.screenshot({ path: path.join(SHOTS, 'touch-setup-code-none-ar-800x1280.png'), animations: 'disabled' });

    // Cancel while restoring: the field again, nothing written.
    const release = server.backup.holdGets();
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-phase', 'restoring');
    await expect.poll(() => server.backup.held()).toBe(1);
    await page.getByTestId('action-0').tap();
    await expect(screen).toHaveAttribute('data-phase', 'typing');
    await expect(screen).toHaveAttribute('data-notice', '');
    release();
    await appIdle(page);
    await expect(screen).toHaveAttribute('data-phase', 'typing');
  });
  expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1)).toEqual([]);
});

/** The pad's cell for each digit (1–9 first, then Delete, 0, Cancel). */
const PIN_CELL: Readonly<Record<string, number>> = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6, '8': 7, '9': 8, '0': 10 };
const PIN_CANCEL = 11;

async function tapPin(page: Page, pin: string): Promise<void> {
  for (const digit of pin) await page.getByTestId(`pin-${PIN_CELL[digit]}`).tap();
}

for (const { size, locale, tag } of [
  { size: SIZES[0], locale: 'en-US', tag: 'en' },
  { size: SIZES[1], locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`the PIN at done, by taps, ${size.width}x${size.height} ${locale} (step 103a3a): "Set a PIN now", the pad, Cancel, the PIN twice, the live list locked`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackErrors(page);
    await page.setViewportSize(size);
    const onboarding = await open(page, `&locale=${locale}`);
    await toSources(page, onboarding, tag);
    await page.getByTestId('type-xtream').tap();
    await typeByTouch(page, 'server', host);
    await typeByTouch(page, 'username', U);
    await typeByTouch(page, 'password', P);
    await page.getByTestId('action-0').tap();
    await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
    // The mock's 18+ group is locked and no PIN is set: the note and "Set a PIN now".
    await expect(page.getByTestId('done-pin')).toBeVisible();
    await expect(page.getByTestId('action-1')).toHaveText(tag === 'ar' ? AR['done.setPin'] : 'Set a PIN now');
    await fitsTouch(page, onboarding);

    await page.getByTestId('action-1').tap();
    const pin = page.getByTestId('pin');
    await expect(pin).toHaveAttribute('data-purpose', 'set');
    // The pad on the screen, every key a touch target.
    const fit = await pin.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(fit.scroll, 'nothing wider than the screen').toBeLessThanOrEqual(fit.client);
    const keys = await page.getByTestId('pin-grid').locator('.z-button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
    expect(keys).toHaveLength(12);
    // On a tablet too the pad stays a phone's width (24 rem), never the TV's 1000 px panel.
    const panel = await pin.locator('.z-dialog__panel').boundingBox();
    expect(panel!.width).toBeLessThanOrEqual(384);
    for (const key of keys) {
      expect(key.height, 'a touch target').toBeGreaterThanOrEqual(48);
      expect(key.right).toBeLessThanOrEqual(size.width);
      expect(key.bottom).toBeLessThanOrEqual(size.height);
    }
    await page.screenshot({ path: path.join(SHOTS, `touch-setup-pin-${tag}-${size.width}x${size.height}.png`), animations: 'disabled' });
    // Cancel: back on the done screen and its two buttons.
    await page.getByTestId(`pin-${PIN_CANCEL}`).tap();
    await expect(pin).toHaveCount(0);
    await expect(onboarding).toHaveAttribute('data-screen', 'done');

    await page.getByTestId('action-1').tap();
    // A digit, then Delete: nothing typed; the key last tapped looks as the others (no focus drawn).
    await tapPin(page, '1');
    await expect(page.getByTestId('pin-boxes')).toHaveAttribute('data-typed', '1');
    await page.getByTestId('pin-9').tap();
    await expect(page.getByTestId('pin-boxes')).toHaveAttribute('data-typed', '0');
    await expect(page.getByTestId('pin-9')).toHaveClass(/is-focused/);
    expect(await settledLook(page.getByTestId('pin-9'))).toEqual(await settledLook(page.getByTestId('pin-1')));
    await tapPin(page, '4826');
    await expect(pin).toHaveAttribute('data-purpose', 'again');
    await tapPin(page, '4826');
    const live = page.getByTestId('live');
    await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
    await expect(onboarding).toHaveCount(0);
    await expect.poll(() => chips(page)).toContain(`locked ${tag === 'ar' ? AR['parental.lockedGroups'] : 'Locked groups'}`);
    expect(errors).toEqual([]);
  });
}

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
