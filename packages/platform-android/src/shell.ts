/**
 * The Android shell's bridge (ADR-020, decision 4): one object, `LabloShell`, that the shell adds
 * with `addJavascriptInterface`. Commands go down as its methods, each answered synchronously on
 * the bridge's thread; events come up by `evaluateJavascript` into the handler the adapter puts at
 * `window.__labloShellEvent` (`SHELL_EVENT_HANDLER`). The global is read only in this package (lint).
 *
 * The method names here and the `@JavascriptInterface` functions of `MainActivity.kt`'s `Bridge`
 * must match: `bridge-wire.test.ts` reads the Kotlin and fails on a name one side lacks.
 */

/** The shell's methods this adapter calls. Every one is feature-checked: the page also opens without a shell. */
export interface ShellBridge {
  /** The device's facts as JSON (`AndroidFacts`). */
  deviceInfo?(): string;
  /** True on a TV (leanback, or the TV UI mode), false on a phone or tablet. */
  television?(): boolean;
  /** `Settings.Secure.ANDROID_ID`: one per device, user and signing key; null or empty when it has none. */
  deviceId?(): string | null;
  /** Keeps the screen on (`FLAG_KEEP_SCREEN_ON`) while the app is in front, or lets it sleep. */
  keepScreenOn?(on: boolean): void;
  /** Whether a screen reader that explores by touch or focus (TalkBack) is on. */
  screenReader?(): boolean;
  /** Has the screen reader say `text` (an accessibility announcement); false when none is on. */
  speak?(text: string): boolean;
  /** Turns the media volume: `up`, `down` or `unmute`; false when the system refused. */
  volume?(change: string): boolean;
  /** Whether the media volume is muted. */
  muted?(): boolean;
  /** Leaves the app (the activity finishes), as Back on the first screen does. */
  exit?(): void;
}

/** Where the adapter's event handler lives on `window`. The Kotlin `ShellEvents.HANDLER` is the same string. */
export const SHELL_EVENT_HANDLER = '__labloShellEvent';

/** The events the shell sends up (`ShellEvents.kt`). */
export type ShellEventName = 'keydown' | 'keyup' | 'relaunch' | 'keyboard';

/** The shell's handler: an event's name and its one text value (a key's name, `shown` or `hidden`, or empty). */
export type ShellEventHandler = (name: string, value: string) => void;

/** The bridge on this page, or null outside the shell (a desktop browser, a test). */
export function readShell(host: unknown): ShellBridge | null {
  const shell = (host as { LabloShell?: unknown } | null | undefined)?.LabloShell;
  return typeof shell === 'object' && shell !== null ? (shell as ShellBridge) : null;
}
