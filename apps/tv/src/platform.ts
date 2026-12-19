import { androidTouch, createAndroidPlatform } from '@lablo/platform-android';
import type { Platform, PlatformOptions } from '@lablo/platform-api';
import { BROWSER_KEY_HELP, createBrowserPlatform } from '@lablo/platform-browser';
import { createTizenPlatform } from '@lablo/platform-tizen';
import { createPaymentwallStore, createWebosPlatform, paymentwallPage } from '@lablo/platform-webos';
import { devPickFile, devTouchAsked, devTouchScreen } from './dev/dev-touch';

/**
 * The platform for this build. `__PLATFORM__` is a literal after replacement, so the
 * bundler drops the other adapters (tools/build checks that they are really gone).
 * `options.redirects`: where Tizen's redirect probe keeps its answers (the profile, step 20c1).
 * webOS sells through Paymentwall with the build's project key (step 75a2); the desktop takes
 * Paymentwall's store in place of its fake with `?store=paymentwall` (e2e serve a fake SDK).
 * Android talks to its shell's bridge (step 101c, ADR-020); it sells nothing yet.
 */
export function createPlatform(options: PlatformOptions = {}): Platform {
  if (__PLATFORM__ === 'tizen') return createTizenPlatform(options);
  if (__PLATFORM__ === 'webos') return createWebosPlatform({ paymentwallKey: __PAYMENTWALL_KEY__ });
  if (__PLATFORM__ === 'android') return createAndroidPlatform();
  const plain = createBrowserPlatform();
  // The desktop loop's touch app fakes a phone's screen (`?ui=touch&fontScale=…&insets=…`, step 103a1)
  // and its file picker (the browser's, step 103a2b).
  const browser: Platform = devTouchAsked(location.search) ? { ...plain, touch: devTouchScreen(location.search, window as unknown as Record<string, unknown>, window.screen, devPickFile(window)) } : plain;
  const key = __PAYMENTWALL_KEY__;
  // (A regex, not URLSearchParams: its constructor would bring polyfills into every TV build's main.js.)
  if (key === null || !/[?&]store=paymentwall(?:&|$)/.test(location.search)) return browser;
  return { ...browser, store: createPaymentwallStore({ key, page: paymentwallPage(window) }) };
}

/**
 * Whether this page is the touch app (step 103a1): Android's shell on a phone or tablet, or the
 * desktop loop's `?ui=touch`. A TV (an Android TV included) never is: the TV builds fold it to false.
 */
export function touchApp(): boolean {
  if (__PLATFORM__ === 'android') return androidTouch();
  if (__PLATFORM__ === 'browser') return devTouchAsked(location.search);
  return false;
}

const TV_KEY_HELP: ReadonlyArray<readonly [string, string]> = [
  ['Arrows, OK', 'Move, select'],
  ['Number keys', 'Digits'],
  ['Colour keys', 'Red, Green, Yellow, Blue'],
  ['Back', 'Back; exit on the first screen'],
];

/** On-screen key help: the keyboard layout on the desktop, the remote on a TV. */
export const KEY_HELP: ReadonlyArray<readonly [string, string]> =
  __PLATFORM__ === 'browser' ? BROWSER_KEY_HELP : TV_KEY_HELP;
