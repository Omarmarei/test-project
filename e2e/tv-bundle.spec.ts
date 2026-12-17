import { cpSync, existsSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { ARABIC_FACE, LATIN_FACE, TITLE_FONTS, renderedFonts, renderedFontsUnder } from './fonts';
import { TV_KEYS } from '../tools/engines/src/live';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN_ONBOARDING } from '../apps/tv/src/i18n/en-onboarding';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { arabicHelp } from '../apps/tv/src/i18n/help-ar';
import { englishHelp } from '../apps/tv/src/i18n/help-en';
import { helpNamesBy } from '../apps/tv/src/settings/help-text';
import { spanishHelp } from '../apps/tv/src/i18n/help-es';
import { frenchHelp } from '../apps/tv/src/i18n/help-fr';
import { LEGAL_FACTS } from '../packages/protocol/src/legal-common';
import { arabicLegal } from '../packages/protocol/src/legal-ar';
import { englishLegal } from '../packages/protocol/src/legal-en';
import { spanishLegal } from '../packages/protocol/src/legal-es';
import { frenchLegal } from '../packages/protocol/src/legal-fr';
import { fromLanguage, toSourceRow } from './onboard';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_FIRST, goSettingsRow, toSettingsRow } from './settings-rows';

/**
 * Boots the built TV bundles (pnpm build:tv) from file://, the way a packaged TV app loads,
 * in desktop Chromium: classic-script IIFE, core-js polyfills, the Blob-URL workers and the
 * platform adapter's feature checks when the TV APIs are absent. The data workers refresh the
 * in-process mock's playlist and search it (the old engines run the same in tools/engines).
 *
 * The hello screen and the component gallery are the builds' test copy's (dist/tv-dev, RELAY step
 * 35b): the store builds (dist/tv) have no developer screens, and start as a TV does whatever
 * `?screen=` says.
 */
const DIST = path.resolve(import.meta.dirname, '../dist/tv');
const DEV_DIST = path.resolve(import.meta.dirname, '../dist/tv-dev');

let app: MockServer;
let base: string;

/** The TV's own Back key (Tizen 10009, webOS 461): the TV builds read the key code, as on the TV. */
async function pressBack(page: Page, platform: 'tizen' | 'webos'): Promise<void> {
  const { key, keyCode } = TV_KEYS[platform].back;
  const cdp = await page.context().newCDPSession(page);
  for (const type of ['rawKeyDown', 'keyUp'] as const) await cdp.send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  await cdp.detach();
}

test.beforeAll(async () => {
  app = await mock();
  base = await listen(app);
});
test.afterAll(async () => {
  await app.close();
});

for (const platform of ['tizen', 'webos'] as const) {
  test(`the ${platform} bundle boots from file://, answers remote keys and runs the data workers`, async ({ page }) => {
    const index = path.join(DEV_DIST, platform, 'index.html');
    expect(existsSync(index), `${index} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);

    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      // Tizen's $WEBAPIS/webapis/webapis.js only exists on a Samsung TV.
      if (message.type() === 'error' && !message.text().includes('ERR_FILE_NOT_FOUND')) {
        errors.push(`console: ${message.text()}`);
      }
    });

    const playlist = `${base}/get.php?username=${U}&password=${P}&type=m3u_plus`;
    await page.goto(`${pathToFileURL(index).href}?screen=hello&q=sports&source=${encodeURIComponent(playlist)}`);
    await expect(page.getByTestId('hello')).toHaveAttribute('data-ready', 'true');
    await expect(page.getByTestId('platform-id')).toHaveText(platform);
    await expect(page.getByTestId('info-platform')).toHaveText(platform);
    // No TV APIs on the desktop: the adapter falls back instead of crashing.
    await expect(page.getByTestId('info-model')).toHaveText('unknown');
    await expect(page.getByTestId('worker-status')).toHaveText(/^ok in \d+ ms/);
    // IndexedDB inside the Blob worker, from a file:// page (the TV's origin).
    await expect(page.getByTestId('idb-status')).toHaveText('ok');
    await expect(page.locator('#boot-error')).toBeHidden();
    // Both data workers as Blob workers from file://: refresh, swap, reload, search.
    await expect(page.getByTestId('ingest-status')).toHaveText(/^ok: committed gen 1, \d+ items/, { timeout: 20_000 });
    await expect(page.getByTestId('data-status')).toHaveText(/^ok: 1 source, \d+ items$/);
    await expect(page.getByTestId('search-status')).toHaveAttribute('data-total', '2');
    // The EPG worker too: the guide the playlist names, read and stored, then matched.
    await expect(page.getByTestId('epg-status')).toHaveText('ok: 11 of 12 live channels have a guide (91.7%), 1 guide', { timeout: 20_000 });
    // The one unmatched channel is the 18+ one, locked by default (RELAY step 38): the query worker
    // serves none of it, so the short-EPG fallback has no channel to ask about.
    await expect(page.getByTestId('shortepg-status')).toHaveText('none: every live channel here has a guide', { timeout: 20_000 });

    // Arrow keys share key codes with the TV remotes (37–40), so the TV key maps apply. The
    // focus engine moves from the list up to the rail, and OK opens a details screen.
    await expect(page.getByTestId('focus-status')).toHaveText('home · list 0');
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('last-intent')).toHaveText('UP');
    await expect(page.getByTestId('focus-status')).toHaveText('home · rail 0');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('last-intent')).toHaveText('OK');
    await expect(page.getByTestId('focus-status')).toHaveText('details · buttons 0');

    // app.css from the CSS build: the bundled woff2 faces load from assets/ on file://.
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    expect(await renderedFonts(page, '[data-testid=title]')).toEqual(TITLE_FONTS);
    expect(await renderedFonts(page, '.hello__brand-ar')).toEqual([{ familyName: ARABIC_FACE, isCustomFont: true, glyphCount: 4 }]);
    expect(errors).toEqual([]);
  });
}

for (const platform of ['tizen', 'webos'] as const) {
  test(`the ${platform} bundle shows the component gallery from file:// (?screen=gallery)`, async ({ page }) => {
    const index = path.join(DEV_DIST, platform, 'index.html');
    expect(existsSync(index), `${index} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('ERR_FILE_NOT_FOUND')) errors.push(`console: ${message.text()}`);
    });

    await page.goto(`${pathToFileURL(index).href}?screen=gallery`);
    const gallery = page.getByTestId('gallery');
    await expect(gallery).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#boot-error')).toBeHidden();
    // app.css carries every component's CSS: a row is 88 px, the virtual list draws 7 of 240.
    await expect(page.locator('[data-testid=channels] .z-row')).toHaveCount(7);
    expect((await page.getByTestId('row-0').boundingBox())?.height).toBe(88);
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('row-1')).toHaveAttribute('data-state', 'focused');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('play-dialog')).toBeVisible();
    // Both bundled faces, nothing from the system.
    expect((await renderedFontsUnder(page, '[data-testid=gallery]')).map((f) => [f.familyName, f.isCustomFont])).toEqual([
      [LATIN_FACE, true],
      [ARABIC_FACE, true],
    ]);
    expect(errors).toEqual([]);
  });

  test(`the ${platform} bundle switches the gallery to Arabic, French, Spanish and back by remote keys`, async ({ page }) => {
    const index = path.join(DEV_DIST, platform, 'index.html');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('ERR_FILE_NOT_FOUND')) errors.push(`console: ${message.text()}`);
    });
    // The TV adapters take the locale from navigator.language (en-US here): the switch is the only way to Arabic.
    await page.goto(`${pathToFileURL(index).href}?screen=gallery`);
    const gallery = page.getByTestId('gallery');
    await expect(gallery).toHaveAttribute('data-language', 'en');
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
    await expect(page.getByTestId('language')).toHaveAttribute('data-state', 'focused');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(gallery).toHaveAttribute('data-language', 'ar');
    await expect(gallery).toContainText('240 قناةً');
    await expect(page.getByTestId('language')).toHaveAttribute('data-state', 'focused');
    // app.css's RTL rules apply live: the channel list moved to the right.
    expect((await page.getByTestId('channels').boundingBox())?.x).toBeGreaterThan((await page.getByTestId('tile-0').boundingBox())?.x ?? 1920);
    // LEFT and RIGHT mirrored: RIGHT goes back to the actions.
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('action-3')).toHaveAttribute('data-state', 'focused');
    await page.keyboard.press('ArrowLeft');
    // The button goes round the offered languages (steps 84c, 84d): French, left to right, Spanish, then English.
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(gallery).toHaveAttribute('data-language', 'fr');
    await expect(gallery).toContainText('240 chaînes');
    await expect(page.getByTestId('language')).toHaveAttribute('data-state', 'focused');
    await page.keyboard.press('Enter');
    await expect(gallery).toHaveAttribute('data-language', 'es');
    await expect(gallery).toContainText('240 canales');
    await expect(page.getByTestId('language')).toHaveAttribute('data-state', 'focused');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(gallery).toHaveAttribute('data-language', 'en');
    await expect(page.getByTestId('language')).toHaveAttribute('data-state', 'focused');
    expect(errors).toEqual([]);
  });
}

for (const platform of ['tizen', 'webos'] as const) {
  test(`the store ${platform} bundle has no developer screens: ?screen= starts it as a TV does (step 35b), and its extras worker answers (step 62b)`, async ({ page }) => {
    const index = path.join(DIST, platform, 'index.html');
    expect(existsSync(index), `${index} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    for (const screen of ['hello', 'gallery', 'gallery-guide']) {
      await page.goto(`${pathToFileURL(index).href}?screen=${screen}`);
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-screen', 'language');
      await expect(page.getByTestId('hello')).toHaveCount(0);
      await expect(page.getByTestId('gallery')).toHaveCount(0);
    }
    // The extras worker (steps 62b and 68c), inlined as a Blob worker and started after the first
    // paint, answers from file:// (a fresh install: no guide yet), and so do its matches on live channels.
    expect(await page.evaluate(() => window.__LABLO_TEST__!.scanGuides('news'))).toEqual({ guides: 0, buckets: 0, programmes: 0, matched: 0, restarts: 0, cached: 0 });
    expect(await page.evaluate(() => window.__LABLO_TEST__!.guideMatches('news'))).toEqual({ matches: [], capped: false });
    // Their styles are the test copy's only: the gallery's (gallery.css) and the hello screen's (dev-screens.css).
    for (const rule of ['.gallery {', '.hello {', '.focus__grid {']) {
      expect(readFileSync(path.join(DIST, platform, 'app.css'), 'utf8')).not.toContain(rule);
      expect(readFileSync(path.join(DEV_DIST, platform, 'app.css'), 'utf8')).toContain(rule);
    }
    expect(errors).toEqual([]);
  });

  test(`the store ${platform} bundle loads cities.js on the first city search, once, and again after a failed load (step 69c1)`, async ({ page }) => {
    expect(existsSync(path.join(DIST, platform, 'index.html')), `${DIST} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
    const copy = test.info().outputPath(platform);
    cpSync(path.join(DIST, platform), copy, { recursive: true });
    const citiesJs = path.join(copy, 'cities.js');
    // The city list is cities.js's alone: main.js keeps the loader.
    expect(readFileSync(citiesJs, 'utf8')).toContain('Dearborn');
    expect(readFileSync(path.join(copy, 'main.js'), 'utf8')).not.toContain('Dearborn');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    renameSync(citiesJs, `${citiesJs}.away`);
    await page.goto(pathToFileURL(path.join(copy, 'index.html')).href);
    await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
    // Missing: the search fails, and the next one asks for the file again.
    const failed = await page.evaluate(() => window.__LABLO_TEST__!.findCities('makkah').then(() => 'found', (error: unknown) => String(error)));
    expect(failed).not.toBe('found');
    renameSync(`${citiesJs}.away`, citiesJs);
    const makkah = await page.evaluate(() => window.__LABLO_TEST__!.findCities('مكة'));
    expect(makkah?.[0]).toEqual({ id: 104515, en: 'Makkah', ar: 'مكة المكرمة', country: 'SA', region: null, latitude: 21.43, longitude: 39.83 });
    const springfields = await page.evaluate(() => window.__LABLO_TEST__!.findCities('springfield'));
    expect(springfields?.map((city) => city.region).sort()).toEqual(['IL', 'MA', 'MO', 'OH', 'OR']);
    // In once, by a script tag that is gone again.
    expect(await page.evaluate(() => document.querySelectorAll('script[src="cities.js"]').length)).toBe(0);
    expect(errors).toEqual([]);
  });

  test(`the ${platform} bundle starts on onboarding from file://, types into a field by remote keys, loads search.js and settings.js on the first open of Search (step 96r0) and Settings (step 35e) and switches to Arabic there (step 38d2)`, async ({ page }) => {
    expect(existsSync(path.join(DIST, platform, 'index.html')), `${DIST} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
    // A copy of the store build: its settings.js and Settings' English words (step 82c1: en-settings.js) are taken away for a while.
    const copy = test.info().outputPath(platform);
    cpSync(path.join(DIST, platform), copy, { recursive: true });
    const index = path.join(copy, 'index.html');
    const settingsJs = path.join(copy, 'settings.js');
    const wordsJs = path.join(copy, 'en-settings.js');
    const searchJs = path.join(copy, 'search.js');
    renameSync(settingsJs, `${settingsJs}.away`);
    renameSync(searchJs, `${searchJs}.away`);
    renameSync(wordsJs, `${wordsJs}.away`);
    const errors: string[] = [];
    // The files the page asked for and didn't find, by name.
    const missing: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' && message.text().includes('ERR_FILE_NOT_FOUND')) missing.push(path.basename(message.location().url));
      else if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    const missed = (name: string): number => missing.filter((file) => file === name).length;

    // No parameters: what a TV opens (RELAY step 13a).
    await page.goto(pathToFileURL(index).href);
    const root = page.getByTestId('onboarding');
    await expect(root).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('#boot-error')).toBeHidden();
    await expect(root).toHaveAttribute('data-screen', 'language');
    // English, setup's questions (a store build with no config asks about its own trial), M3U link: the form, by the remote's own key codes.
    const setup = new RemoteDriver(page);
    await setup.expectFocus('language/languages/0');
    await fromLanguage(setup, false);
    await toSourceRow(setup, 'm3u');
    await page.keyboard.press('Enter');
    await expect(root).toHaveAttribute('data-screen', 'form');
    // OK opens the app's own keyboard (step 40e: the TV default; nothing has DOM focus); its Done key ends the edit and moves on.
    await page.keyboard.press('Enter');
    await expect(root).toHaveAttribute('data-editing', 'onboarding-playlist');
    await expect(page.locator('.z-kbd')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('onboarding-playlist');
    // The mock's playlist, typed without `http://` (the form adds it).
    const link = `${base.replace(/^http:\/\//, '')}/get.php?username=${U}&password=${P}&type=m3u_plus`;
    await page.keyboard.type(link);
    await page.locator('.z-kbd__row:last-child .z-kbd__key').last().click();
    await expect(page.locator('.z-kbd')).toHaveCount(0);
    await expect(root).toHaveAttribute('data-editing', '');
    await expect(root).toHaveAttribute('data-index', '1');
    await expect(page.locator('#onboarding-playlist')).toHaveValue(link);
    // The Blob data workers load it from file:// (step 13b): done with the playlist's channels.
    for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
    await expect(root).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
    await expect(page.getByTestId('done-live')).toHaveAttribute('data-n', String(app.mockState.catalog.live.length));
    // The mock's 18+ group is locked and no PIN is set (RELAY step 38c3): the note and "Set a PIN now" second (step
    // 96g1); "Start watching", first and focused, then the live screen (step 14a) lists the playlist through the same workers.
    await expect(page.getByTestId('done-pin')).toBeVisible();
    await expect(page.getByTestId('action-1')).toBeVisible();
    await expect(root).toHaveAttribute('data-index', '0');
    await page.keyboard.press('Enter');
    // A store build's setup ends with the one viewer's intro (step 96w): its "Start watching" has the focus.
    await expect(page.getByTestId('who')).toHaveAttribute('data-zone', 'start', { timeout: 10_000 });
    await page.keyboard.press('Enter');
    const live = page.getByTestId('live');
    await expect(live).toHaveAttribute('data-status', 'ready');
    await expect(live).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
    // (All but the 18+ channel, locked by default: RELAY step 38.)
    await expect(page.locator('[data-testid=rail] .z-chip').first().locator('.z-chip__count')).toHaveText(String(app.mockState.catalog.live.filter((c) => !c.adult).length));
    await expect(page.locator('[data-testid=channels] .z-row')).toHaveCount(Math.min(9, app.mockState.catalog.live.length));
    await expect(page.getByTestId('row-0').locator('.z-row__name')).not.toHaveText('');
    await page.keyboard.press('ArrowDown');
    await expect(live).toHaveAttribute('data-index', '1');
    // A relaunch with the source stored skips onboarding.
    await page.reload();
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
    await expect(page.getByTestId('onboarding')).toHaveCount(0);
    await expect(page.getByTestId('live')).toHaveAttribute('data-pending', '0', { timeout: 10_000 });

    // Search (step 96r0): the header's button loads search.js the first time. Not there: the failure; once it is, "Try again" opens Search on its field.
    const remote = new RemoteDriver(page);
    await remote.go('UP', 'live/header/0');
    for (let i = 1; i <= 4; i += 1) await remote.go('RIGHT', `live/header/${i}`);
    await remote.go('OK', 'search-loading/retry/0');
    await expect(page.getByTestId('lazy-loading')).toHaveAttribute('data-phase', 'failed');
    await expect.poll(() => missed('search.js')).toBe(1);
    renameSync(`${searchJs}.away`, searchJs);
    await remote.go('OK', 'search/field/0');
    await expect(page.getByTestId('search-screen')).toContainText(ENGLISH['search.hint']);
    await pressBack(page, platform);
    await remote.expectFocus('live/header/4');
    await remote.go('OK', 'search/field/0');
    expect(await page.evaluate(() => document.querySelectorAll('script[src="search.js"]').length)).toBe(0);
    await pressBack(page, platform);
    await remote.expectFocus('live/header/4');

    // Settings (step 35e): main.js loads settings.js by a script tag the first time. Not there: the failure, "Try again" focused.
    await remote.go('RIGHT', 'live/header/5');
    await remote.go('OK', 'lazy-loading/retry/0');
    const loading = page.getByTestId('lazy-loading');
    await expect(loading).toHaveAttribute('data-phase', 'failed');
    await expect(page.getByTestId('lazy-loading-failed')).toContainText("Couldn't open this screen.");
    await expect(page.getByTestId('lazy-loading-retry')).toHaveAttribute('data-state', 'focused');
    await page.screenshot({ path: path.resolve(import.meta.dirname, `../artifacts/screenshots/lazy-loading-failed-${platform}.png`) });
    // Back: the live screen; OK again tries again, and fails again.
    await pressBack(page, platform);
    await remote.expectFocus('live/header/5');
    await expect(page.getByTestId('live')).toBeVisible();
    await remote.go('OK', 'lazy-loading/retry/0');
    // settings.js is there now, but not its English words (step 82c1): "Try again" asks for both and fails again.
    await expect.poll(() => [missed('settings.js'), missed('en-settings.js')]).toEqual([2, 2]);
    // Failed again before the next OK: pressed while it still loads, OK does nothing (a slow CI runner, PR #377).
    await expect(loading).toHaveAttribute('data-phase', 'failed');
    renameSync(`${settingsJs}.away`, settingsJs);
    await remote.go('OK', 'lazy-loading/retry/0');
    // settings.js is found now; the failure is en-settings.js's. (Its third miss isn't always logged on
    // CI: twice 2, not 3, in PR #377. The [2, 2] above shows "Try again" asks both, and the last step
    // that Settings needs en-settings.js to open.)
    await expect(loading).toHaveAttribute('data-phase', 'failed');
    expect(missed('settings.js')).toBe(2);
    await remote.expectFocus('lazy-loading/retry/0');
    // Both files are there: "Try again" loads them and Settings opens, once, in English words, with no script tag left over.
    renameSync(`${wordsJs}.away`, wordsJs);
    await remote.go('OK', SETTINGS_FIRST);
    await expect(page.getByTestId('settings-screen')).toBeVisible();
    await expect(page.getByTestId('settings')).toBeVisible();
    await expect(page.getByTestId('settings')).toContainText(ENGLISH['settings.sources']);
    await expect(page.getByTestId('settings')).not.toContainText('settings.sources');
    await pressBack(page, platform);
    await remote.expectFocus('live/header/5');
    await remote.go('OK', SETTINGS_FIRST);
    expect(await page.evaluate(() => document.querySelectorAll('script[src="settings.js"], script[src="en-settings.js"]').length)).toBe(0);
    // Settings › "Language" (step 38d2): the built bundle switches to Arabic in place, the live screen too.
    await toSettingsRow(remote, 'language');
    await remote.go('OK', 'language/languages/0');
    await remote.go('RIGHT', 'language/languages/1');
    // (The built app counts the trial: "Licence" is on top, step 96d.)
    await goSettingsRow(remote, 'OK', 'language');
    await expect(page.getByTestId('settings-screen')).toHaveAttribute('data-language', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    // The Arabic catalog came by a script tag of its own (step 61d: ar.js), gone once in.
    expect(await page.evaluate(() => document.querySelectorAll('script[src="ar.js"]').length)).toBe(0);
    await pressBack(page, platform);
    await remote.expectFocus('live/header/5');
    await expect(page.getByTestId('live')).toHaveAttribute('data-language', 'ar');
    await expect(page.getByTestId('live')).toHaveAttribute('data-dir', 'rtl');
    await expect(page.locator('#boot-error')).toBeHidden();
    expect(errors).toEqual([]);
  });
}

/** Onboarding's first titles: `CHOOSE_LANGUAGE` (apps/tv/src/i18n/index.ts), in main.js. */
const CHOOSE = { ar: 'اختر لغتك', en: 'Choose your language', fr: 'Choisissez votre langue', es: 'Elija su idioma' } as const;

test.describe('an Arabic TV (RELAY step 61d)', () => {
  // The TV adapters take the locale from navigator.language.
  test.use({ locale: 'ar-SA' });
  for (const platform of ['tizen', 'webos'] as const) {
    test(`the ${platform} store build loads ar.js before its first Arabic screen, and starts in English when ar.js is missing`, async ({ page }) => {
      expect(existsSync(path.join(DIST, platform, 'index.html')), `${DIST} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
      const copy = test.info().outputPath(platform);
      cpSync(path.join(DIST, platform), copy, { recursive: true });
      const arJs = path.join(copy, 'ar.js');
      const words = AR['onboarding.disclaimerTitle'];
      // The catalog is ar.js's alone: main.js keeps English, and the first screen's titles
      // (CHOOSE_LANGUAGE, step 84a2: no file loads for them).
      const main = readFileSync(path.join(copy, 'main.js'), 'utf8');
      expect(readFileSync(arJs, 'utf8')).toContain(words);
      expect(main).not.toContain(words);
      // (Its English is onboarding.js's since step 96a.)
      expect(main).not.toContain(EN_ONBOARDING['onboarding.disclaimerTitle']);
      expect(readFileSync(path.join(copy, 'onboarding.js'), 'utf8')).toContain(EN_ONBOARDING['onboarding.disclaimerTitle']);
      expect(main).toContain(CHOOSE.ar);
      expect(readFileSync(arJs, 'utf8')).not.toContain(CHOOSE.ar);
      // French is fr.js's alone too (step 84c), and its title stays in main.js.
      const french = FR['onboarding.disclaimerTitle'];
      expect(readFileSync(path.join(copy, 'fr.js'), 'utf8')).toContain(french);
      expect(main).not.toContain(french);
      expect(main).toContain(CHOOSE.fr);
      // And Spanish es.js's (step 84d).
      const spanish = ES['onboarding.disclaimerTitle'];
      expect(readFileSync(path.join(copy, 'es.js'), 'utf8')).toContain(spanish);
      expect(readFileSync(path.join(copy, 'fr.js'), 'utf8')).not.toContain(spanish);
      expect(main).not.toContain(spanish);
      expect(main).toContain(CHOOSE.es);
      // Settings › "Help" rides each language's file (step 84e1: English en-settings.js's), none of it in settings.js or main.js.
      const settingsJs = readFileSync(path.join(copy, 'settings.js'), 'utf8');
      const helps = [
        ['en-settings.js', englishHelp],
        ['ar.js', arabicHelp],
        ['fr.js', frenchHelp],
        ['es.js', spanishHelp],
      ] as const;
      for (const [file, help] of helps) {
        const first = help(helpNamesBy(() => '')).support.blocks[0]!;
        const line = first.kind === 'p' ? first.text : '';
        expect(line.length, file).toBeGreaterThan(20);
        for (const [other] of helps) expect(readFileSync(path.join(copy, other), 'utf8').includes(line), `${line} in ${other}`).toBe(other === file);
        expect(settingsJs, file).not.toContain(line);
        expect(main, file).not.toContain(line);
      }
      // So do the terms and the privacy policy (step 84e1): English en-settings.js's, Arabic ar.js's, French fr.js's and Spanish es.js's (84e3).
      const legals = [
        ['en-settings.js', englishLegal],
        ['ar.js', arabicLegal],
        ['fr.js', frenchLegal],
        ['es.js', spanishLegal],
      ] as const;
      for (const [file, legal] of legals) {
        const line = legal(LEGAL_FACTS).docs.privacy.sections[0]!.paragraphs[0]!;
        expect(line.length, file).toBeGreaterThan(20);
        for (const other of ['en-settings.js', 'ar.js', 'fr.js', 'es.js', 'settings.js', 'main.js']) expect(readFileSync(path.join(copy, other), 'utf8').includes(line), `${line} in ${other}`).toBe(other === file);
      }
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().includes('ERR_FILE_NOT_FOUND')) errors.push(`console: ${message.text()}`);
      });

      // ar.js there: the first screen paints in Arabic, the TV's language first, with both titles.
      await page.goto(pathToFileURL(path.join(copy, 'index.html')).href);
      const root = page.getByTestId('onboarding');
      const titles = page.locator('[data-testid^="choose-"]');
      await expect(root).toHaveAttribute('data-ready', 'true');
      await expect(root).toHaveAttribute('data-language', 'ar');
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar-SA');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(titles).toHaveText([CHOOSE.ar, CHOOSE.en, CHOOSE.fr, CHOOSE.es]);
      expect(await page.evaluate(() => document.querySelectorAll('script[src="ar.js"]').length)).toBe(0);

      // ar.js missing: English in the TV's region, left to right; the titles are main's, so both stay.
      renameSync(arJs, `${arJs}.away`);
      await page.reload();
      await expect(root).toHaveAttribute('data-ready', 'true');
      await expect(root).toHaveAttribute('data-language', 'en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-SA');
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(titles).toHaveText([CHOOSE.ar, CHOOSE.en, CHOOSE.fr, CHOOSE.es]);
      // Still a working screen: OK takes the TV's language, focused; its file fails again, so English.
      await page.keyboard.press('Enter');
      await expect(root).toHaveAttribute('data-screen', 'used');
      await expect(root).toHaveAttribute('data-language', 'en');
      await expect(page.getByTestId('onboarding-title')).toHaveText(EN_ONBOARDING['used.title']);
      await expect(page.locator('#boot-error')).toBeHidden();
      expect(errors).toEqual([]);
    });
  }
});
