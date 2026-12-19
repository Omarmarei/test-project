/**
 * @lablo/platform-android: the Android adapter (RELAY step 101c, PLAN-3 §101c, ADR-020).
 *
 * The page runs in the shell's WebView (`platforms/android`), which gives it the `LabloShell` bridge
 * (`shell.ts`): device facts and ID, the screensaver, TalkBack and speech, the media volume and
 * leaving the app go down as its methods; Back, a relaunch and the system keyboard come up as events.
 * The only package allowed to touch `LabloShell` (lint-enforced). Every call is feature-checked, so
 * the bundle also boots in a desktop browser.
 *
 * - **Keys** are mapped by `KeyboardEvent.key`, never `keyCode`: on WebView 66 the colour keys, Info,
 *   captions and audio track arrive with `keyCode` 0, and Channel Up/Down as 33/34, the codes of
 *   PageUp/PageDown (ADR-020, decision 5; spike S10).
 * - **Back** never reaches the page as a key: the shell takes it (a key on API 28–32, the system's back
 *   callback from 33) and sends it up, and the adapter dispatches it as a `GoBack` key on the focused
 *   element. On the first screen the app leaves (`platform-back`), as Google's TV checklist asks.
 * - **Typing:** the app's own keyboard on a TV (it has Arabic; `?keyboard=native` hands over to the
 *   system's), the system's on a phone or tablet.
 * - **Tier:** always `full` (PLAN-3 §101c: a device under 2 GB isn't supported).
 * - **The player** (step 101e): `ExoEngine` over the shell's Media3 player, under the page; its events
 *   come up as the shell's `player` event (`exo-engine.ts`).
 */
import { chromiumMajorFromUserAgent } from '@lablo/core';
import type { DeviceInfo, Intent, KeyLike, KeyRegistration, LifecycleEvent, PickedFile, Platform, PlatformCall, ScreenMetrics, ScreenReaderState, TextKey, TouchScreen, TvVolume } from '@lablo/platform-api';
import { DIGIT_INTENTS, nativeKeyboardAsked, phoneScreen } from '@lablo/platform-api';
import { Html5Engine, createStageVideo } from '@lablo/player';
import type { ExoEvents } from './exo-engine';
import { ExoEngine } from './exo-engine';
import type { ShellBridge, ShellEventHandler } from './shell';
import { SHELL_EVENT_HANDLER, readShell } from './shell';

export type { ExoEvent, ExoEventName, ExoEvents, ExoEngineOptions } from './exo-engine';
export { ExoEngine, STOP_GUARD_MS, exoError, parseExoEvent, parseExoStats, parseExoTracks } from './exo-engine';
export type { ShellBridge, ShellEventHandler, ShellEventName } from './shell';
export { SHELL_EVENT_HANDLER, readShell } from './shell';

/** The key the adapter dispatches for the shell's Back (the UI Events name of Android's Back key). */
export const BACK_KEY = 'GoBack';

/** `KeyboardEvent.key` values on Android and the Intent each one stands for. */
const ANDROID_KEYS: ReadonlyMap<string, Intent> = new Map<string, Intent>([
  ['ArrowUp', 'UP'],
  ['ArrowDown', 'DOWN'],
  ['ArrowLeft', 'LEFT'],
  ['ArrowRight', 'RIGHT'],
  // The remote's OK (DPAD_CENTER) and Enter both arrive as `Enter`.
  ['Enter', 'OK'],
  [BACK_KEY, 'BACK'],
  // What Chromium names Android's Back, should a WebView ever deliver it; and a keyboard's Escape.
  ['BrowserBack', 'BACK'],
  ['Escape', 'BACK'],
  ['ChannelUp', 'CH_UP'],
  ['ChannelDown', 'CH_DOWN'],
  // A keyboard's (the key a remote's CH± borrows the codes of).
  ['PageUp', 'CH_UP'],
  ['PageDown', 'CH_DOWN'],
  ['MediaPlayPause', 'PLAY_PAUSE'],
  ['MediaPlay', 'PLAY_PAUSE'],
  ['MediaPause', 'PLAY_PAUSE'],
  ['MediaStop', 'STOP'],
  ['MediaFastForward', 'FF'],
  ['MediaRewind', 'RW'],
  ['Info', 'INFO'],
  ['Guide', 'GUIDE'],
  ['ColorF0Red', 'RED'],
  ['ColorF1Green', 'GREEN'],
  ['ColorF2Yellow', 'YELLOW'],
  ['ColorF3Blue', 'BLUE'],
  // KEYCODE_LAST_CHANNEL.
  ['MediaLast', 'PREV_CH'],
  ['MediaAudioTrack', 'AUDIO'],
  ['ClosedCaptionToggle', 'SUBTITLES'],
]);

/**
 * The Intent for a key on Android, by its `key` (never `keyCode`). Presses with Ctrl, Alt or Meta (a
 * keyboard's shortcuts) are left alone.
 */
export function androidKeyToIntent(event: KeyLike): Intent | null {
  if (event.ctrlKey === true || event.altKey === true || event.metaKey === true) return null;
  const key = event.key;
  if (key === undefined) return null;
  if (key.length === 1 && key >= '0' && key <= '9') return DIGIT_INTENTS[Number(key)] ?? null;
  return ANDROID_KEYS.get(key) ?? null;
}

/** Keys that end a text edit: Enter (the remote's OK, the system keyboard's Done), Back, and up and down. */
const ANDROID_TEXT_KEYS: ReadonlyMap<string, TextKey> = new Map<string, TextKey>([
  ['Enter', 'done'],
  [BACK_KEY, 'close'],
  ['BrowserBack', 'close'],
  ['Escape', 'close'],
  ['ArrowUp', 'up'],
  ['ArrowDown', 'down'],
]);

/** What a key does in a text field being edited (every other key types; Backspace deletes). */
export function androidTextKey(event: KeyLike): TextKey | null {
  if (event.ctrlKey === true || event.altKey === true || event.metaKey === true) return null;
  return event.key === undefined ? null : (ANDROID_TEXT_KEYS.get(event.key) ?? null);
}

/** The default font size and no insets: what a screen with no shell, or a shell that sent nonsense, gets. */
export const PLAIN_SCREEN: ScreenMetrics = { fontScale: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

/**
 * The shell's screen facts (`metrics()` and the `metrics` event, step 103a1):
 * `{"fontScale":1.15,"insets":[top,right,bottom,left]}`. A missing or wrong field takes its
 * default (1, or 0 px), so an old shell or a bad value never breaks the layout.
 */
export function parseScreenMetrics(text: string | null | undefined): ScreenMetrics {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    return PLAIN_SCREEN;
  }
  if (typeof raw !== 'object' || raw === null) return PLAIN_SCREEN;
  const { fontScale, insets } = raw as { fontScale?: unknown; insets?: unknown };
  const sides = Array.isArray(insets) ? insets : [];
  const side = (i: number): number => {
    const value: unknown = sides[i];
    return typeof value === 'number' && isFinite(value) && value > 0 ? value : 0;
  };
  return {
    fontScale: typeof fontScale === 'number' && isFinite(fontScale) && fontScale > 0 ? fontScale : 1,
    insets: { top: side(0), right: side(1), bottom: side(2), left: side(3) },
  };
}

/**
 * The shell's `file` event (step 103a2b): `{"name","size","url"}` for a picked file, null for `{}`
 * (the person backed out) or anything without a name and an address. A size that isn't a
 * non-negative whole number is 0 (unknown).
 */
export function parsePickedFile(text: string | null | undefined): PickedFile | null {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, size, url } = raw as { name?: unknown; size?: unknown; url?: unknown };
  if (typeof name !== 'string' || name === '' || typeof url !== 'string' || url === '') return null;
  return { name, size: typeof size === 'number' && Number.isInteger(size) && size > 0 ? size : 0, url };
}

/** Whether this page runs in the shell on a phone or tablet (step 103a1): the touch app's, not the TV's. */
export function androidTouch(host: unknown = typeof window === 'undefined' ? null : window): boolean {
  const shell = readShell(host);
  return ask(() => shell?.television?.() === false, false);
}

/** The facts the shell's `deviceInfo()` gives, as JSON (`Facts.kt`). */
export interface AndroidFacts {
  /** `Build.MODEL`. */
  readonly model?: string;
  /** `Build.MANUFACTURER`. */
  readonly manufacturer?: string;
  /** `Build.VERSION.RELEASE`, e.g. `9` or `16`. */
  readonly release?: string;
  /** `Build.VERSION.SDK_INT`, e.g. 28. */
  readonly sdk?: number;
  /** `Build.DISPLAY`: the build's own id. */
  readonly build?: string;
  /** A TV (leanback or the TV UI mode), not a phone or tablet. */
  readonly tv?: boolean;
  /** The WebView's package and version, e.g. `com.google.android.webview 66.0.3359.158`. */
  readonly webView?: string;
}

/** The shell's facts, or none when the text isn't a JSON object (a missing shell, a broken answer). */
export function parseAndroidFacts(text: string | null | undefined): AndroidFacts {
  if (typeof text !== 'string' || text === '') return {};
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    const raw = value as Record<string, unknown>;
    const facts: { -readonly [K in keyof AndroidFacts]: AndroidFacts[K] } = {};
    if (typeof raw.model === 'string' && raw.model !== '') facts.model = raw.model;
    if (typeof raw.manufacturer === 'string' && raw.manufacturer !== '') facts.manufacturer = raw.manufacturer;
    if (typeof raw.release === 'string' && raw.release !== '') facts.release = raw.release;
    if (typeof raw.sdk === 'number' && Number.isInteger(raw.sdk) && raw.sdk > 0) facts.sdk = raw.sdk;
    if (typeof raw.build === 'string' && raw.build !== '') facts.build = raw.build;
    if (typeof raw.tv === 'boolean') facts.tv = raw.tv;
    if (typeof raw.webView === 'string' && raw.webView !== '') facts.webView = raw.webView;
    return facts;
  } catch {
    return {};
  }
}

/**
 * The device's facts for the app. Android has no model year; the tier is always `full`; the locale is
 * the WebView's (it follows the system's); the country is null, as on the TVs.
 */
export function androidDeviceInfo(facts: AndroidFacts, userAgent: string, language: string): DeviceInfo {
  const details: Record<string, string> = { device: facts.tv === false ? 'phone' : 'tv' };
  if (facts.manufacturer !== undefined) details.manufacturer = facts.manufacturer;
  if (facts.sdk !== undefined) details.sdk = String(facts.sdk);
  if (facts.webView !== undefined) details.webView = facts.webView;
  const osVersion = facts.release ?? 'unknown';
  return {
    platform: 'android',
    model: facts.model ?? 'unknown',
    modelYear: null,
    osVersion,
    firmware: facts.build ?? osVersion,
    chromiumVersion: chromiumMajorFromUserAgent(userAgent),
    tier: 'full',
    locale: language || 'en-US',
    country: null,
    details,
  };
}

/** The slice of `document` the adapter uses; tests pass a fake. */
export interface AndroidDocument {
  readonly hidden: boolean;
  readonly activeElement: EventTarget | null;
  readonly body: EventTarget | null;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
  dispatchEvent(event: Event): boolean;
}

export interface AndroidEnv {
  /** The shell's bridge, or null outside the shell. */
  readonly shell: ShellBridge | null;
  /** Where the shell's events arrive: the adapter puts its handler at `host.__labloShellEvent`. */
  readonly host: Record<string, unknown>;
  readonly document: AndroidDocument;
  readonly userAgent: string;
  /** The WebView's language, e.g. `ar-SA`. */
  readonly language: string;
  /** `location.search`, for `?keyboard=native`. */
  readonly search: string;
  /** Makes the key event the adapter dispatches for the shell's Back. */
  readonly keyEvent: (type: 'keydown' | 'keyup', key: string) => Event;
  /** The whole screen in CSS px (`window.screen`; dp in a WebView): a phone's or a tablet's (step 103a2a). */
  readonly screen: { readonly width: number; readonly height: number };
}

function defaultEnv(): AndroidEnv {
  return {
    shell: readShell(window),
    host: window as unknown as Record<string, unknown>,
    document,
    userAgent: navigator.userAgent,
    language: navigator.language,
    search: location.search,
    keyEvent: (type, key) => new KeyboardEvent(type, { key, bubbles: true, cancelable: true }),
    screen: window.screen,
  };
}

/** A shell call that may throw (a bridge method missing in an older shell, or failing in native code). */
function ask<T>(call: () => T, fallback: T): T {
  try {
    return call();
  } catch (error) {
    console.warn('[lablo] the Android shell refused a call', error);
    return fallback;
  }
}

/** The shell's media volume (step 96x's TV volume), or none outside the shell. */
function shellVolume(shell: ShellBridge | null): { readonly volume?: TvVolume } {
  if (shell?.volume === undefined || shell.muted === undefined) return {};
  const turn = (change: 'up' | 'down' | 'unmute'): boolean => ask(() => shell.volume?.(change) === true, false);
  return { volume: { up: () => turn('up'), down: () => turn('down'), muted: () => ask(() => shell.muted?.() === true, false), unmute: () => turn('unmute') } };
}

/** A phone's or tablet's screen (step 103a1), with the shell's file picker when it has one (step 103a2b). */
function touchScreen(
  shell: ShellBridge | null,
  screen: AndroidEnv['screen'],
  screens: Set<(metrics: ScreenMetrics) => void>,
  pickFile: () => Promise<PickedFile | null>,
): TouchScreen {
  return {
    phone: phoneScreen(screen.width, screen.height),
    metrics: () => parseScreenMetrics(ask(() => shell?.metrics?.() ?? null, null)),
    onMetrics(listener: (metrics: ScreenMetrics) => void): () => void {
      screens.add(listener);
      return () => screens.delete(listener);
    },
    ...(shell?.pickFile === undefined ? {} : { pickFile }),
  };
}

export function createAndroidPlatform(env: AndroidEnv = defaultEnv()): Platform {
  const shell = env.shell;
  const relaunched = new Set<(event: LifecycleEvent) => void>();
  const keyboards = new Set<(visible: boolean) => void>();
  const players = new Set<(value: string) => void>();
  const screens = new Set<(metrics: ScreenMetrics) => void>();
  // The shell's events: Back as a key on the focused element (so a text field being edited takes it
  // first), a relaunch from the launcher, the system keyboard shown or hidden, and the player's.
  const onShellEvent: ShellEventHandler = (name, value) => {
    if (name === 'keydown' || name === 'keyup') {
      const target = env.document.activeElement ?? env.document.body ?? env.document;
      target.dispatchEvent(env.keyEvent(name, value));
    } else if (name === 'relaunch') {
      for (const listener of [...relaunched]) listener('relaunch');
    } else if (name === 'keyboard') {
      for (const listener of [...keyboards]) listener(value === 'shown');
    } else if (name === 'player') {
      for (const listener of [...players]) listener(value);
    } else if (name === 'metrics') {
      const metrics = parseScreenMetrics(value);
      for (const listener of [...screens]) listener(metrics);
    } else if (name === 'file') {
      const answer = picking;
      picking = null;
      answer?.(parsePickedFile(value));
    }
  };
  /** The file picker open now (step 103a2b): its answer, the shell's `file` event. */
  let picking: ((file: PickedFile | null) => void) | null = null;
  const pickFile = (): Promise<PickedFile | null> => {
    // One picker at a time: a second tap while it is open gets nothing.
    if (picking !== null) return Promise.resolve(null);
    return new Promise((resolve) => {
      picking = resolve;
      if (!ask(() => shell?.pickFile?.() === true, false)) {
        picking = null;
        resolve(null);
      }
    });
  };
  const playerEvents: ExoEvents = (listener) => {
    players.add(listener);
    return () => players.delete(listener);
  };
  env.host[SHELL_EVENT_HANDLER] = onShellEvent;
  const facts = (): AndroidFacts => parseAndroidFacts(ask(() => shell?.deviceInfo?.() ?? null, null));
  // A phone or tablet types with the system's keyboard; a TV (or no shell: the TV build) with ours.
  const television = ask(() => shell?.television?.() !== false, true);
  return {
    id: 'android',
    // The shell's Media3 player under the page (step 101e). Outside the shell (a desktop browser) the
    // page's own <video>; in the shell there is none (WebView's poster image would be refused by the
    // content policy).
    createEngines: (stage) => (shell?.playerLoad !== undefined ? [new ExoEngine(shell, playerEvents)] : [new Html5Engine(createStageVideo(stage))]),
    info: () => Promise.resolve(androidDeviceInfo(facts(), env.userAgent, env.language)),
    registerKeys: (): KeyRegistration => ({ skipped: 'Android delivers every key the remote sends to an app', supported: null, registered: [], unsupported: [], refused: [] }),
    keyToIntent: androidKeyToIntent,
    ownKeyboard: television && !nativeKeyboardAsked(env.search),
    textKey: androidTextKey,
    onLifecycle(listener: (event: LifecycleEvent) => void): () => void {
      // The shell pauses the WebView with the activity, so the page's visibility follows it.
      const onVisibility = (): void => listener(env.document.hidden ? 'hidden' : 'visible');
      env.document.addEventListener('visibilitychange', onVisibility);
      relaunched.add(listener);
      return () => {
        env.document.removeEventListener('visibilitychange', onVisibility);
        relaunched.delete(listener);
      };
    },
    // No pointer on an Android TV; a touch shows nothing to hide.
    onPointer: () => () => undefined,
    onSoftKeyboard(listener: (visible: boolean) => void): () => void {
      keyboards.add(listener);
      return () => keyboards.delete(listener);
    },
    rootBackPolicy: () => 'platform-back',
    deviceSecret: () => {
      const id = ask(() => shell?.deviceId?.() ?? null, null);
      return Promise.resolve(typeof id === 'string' && id !== '' ? id : null);
    },
    setScreenSaver(allowed: boolean): Promise<PlatformCall> {
      if (shell?.keepScreenOn === undefined) return Promise.resolve('unsupported');
      const kept = ask((): PlatformCall => {
        shell.keepScreenOn?.(!allowed);
        return 'done';
      }, 'unsupported');
      return Promise.resolve(kept);
    },
    screenReader(): Promise<ScreenReaderState> {
      if (shell?.screenReader === undefined) return Promise.resolve({ on: null, detail: 'no Android shell' });
      const on = ask((): boolean | null => shell.screenReader?.() === true, null);
      return Promise.resolve({ on, detail: on === null ? 'the shell refused' : 'a screen reader with spoken feedback (TalkBack)' });
    },
    speak(text: string): Promise<PlatformCall> {
      // An accessibility announcement: TalkBack says it; with no screen reader on, nobody does.
      return Promise.resolve(ask((): PlatformCall => (shell?.speak?.(text) === true ? 'done' : 'unsupported'), 'unsupported'));
    },
    ...shellVolume(shell),
    // A phone's or tablet's font size and insets (step 103a1); a TV's screen never scales. Its file
    // picker (step 103a2b) where the shell has one.
    ...(television ? {} : { touch: touchScreen(shell, env.screen, screens, pickFile) }),
    exitApp(): void {
      // Outside the shell (a desktop browser) the tab may not close; nothing else to do there.
      if (shell?.exit !== undefined) ask(() => shell.exit?.(), undefined);
      else if (typeof window !== 'undefined') window.close();
    },
  };
}
