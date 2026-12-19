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
  /**
   * A phone's or tablet's screen facts as JSON (step 103a1): `{"fontScale":1.15,"insets":[top,right,bottom,left]}`,
   * the insets in CSS px (the system bars' and the cut-out's, divided by the density). Sent again as a
   * `metrics` event on each change.
   */
  metrics?(): string;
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
  /**
   * Opens the system's file picker (step 103a2b, `ACTION_OPEN_DOCUMENT`); false when it can't (one is
   * open already, or none is installed). The pick comes up as a `file` event: `{"name","size","url"}`,
   * or `{}` when the person backed out.
   */
  pickFile?(): boolean;
  // The player (step 101e, `ExoEngine`): each command returns at once; its events come up as `player`
  // events. The same names are `MainActivity.kt`'s `Bridge` functions (`bridge-wire.test.ts`).
  /**
   * Opens and plays `url`; its events carry `token`. `startMs` 0: the start (or the live edge).
   * `playMs` and `resumeMs`: the media to hold before playing and after a stall (step 101f; -1: Media3's own).
   */
  playerLoad?(token: number, url: string, container: string, live: boolean, startMs: number, audioOnly: boolean, playMs: number, resumeMs: number): void;
  /** Releases the player; the answer, `stopped` with `seq`, comes once its connections are closed. */
  playerStop?(seq: number): void;
  playerPlay?(): void;
  playerPause?(): void;
  playerSeek?(ms: number): void;
  /** The picture's place on the page, in its CSS pixels (1920 × 1080); kept for every later load. */
  playerRect?(x: number, y: number, width: number, height: number): void;
  /** How the picture fills its rect (step 101f): `contain`, `fill` or `cover`; kept for every later load. */
  playerFit?(fit: string): void;
  /** The stream's own sound off (true) or on again; kept for every later load. */
  playerMute?(muted: boolean): void;
  /** The player's clock in ms, as the shell last read it. */
  playerPosition?(): number;
  /** The media's length in ms; 0 while unknown and for a live stream. */
  playerDuration?(): number;
  /** The audio and text tracks as JSON (step 101f): `{"audio":[…],"text":[…]}`, each `{id, lang, label, selected}`. */
  playerTracks?(): string;
  /** The stream's stats as JSON (step 101f), `EngineStats`' fields, as the shell read them at its last tick. */
  playerStats?(): string;
  /** Plays the audio track `id`; false when the current tracks hold none by that id. */
  playerSelectAudio?(id: string): boolean;
  /** Shows the text track `id` (its cues come up as `cues` events), or none for ''; false for an unknown id. */
  playerSelectText?(id: string): boolean;
}

/** Where the adapter's event handler lives on `window`. The Kotlin `ShellEvents.HANDLER` is the same string. */
export const SHELL_EVENT_HANDLER = '__labloShellEvent';

/** The events the shell sends up (`ShellEvents.kt`). */
export type ShellEventName = 'keydown' | 'keyup' | 'relaunch' | 'keyboard' | 'player' | 'metrics' | 'file';

/** The shell's handler: an event's name and its one text value (a key's name, `shown` or `hidden`, a player event's or the screen's JSON, or empty). */
export type ShellEventHandler = (name: string, value: string) => void;

/** The bridge on this page, or null outside the shell (a desktop browser, a test). */
export function readShell(host: unknown): ShellBridge | null {
  const shell = (host as { LabloShell?: unknown } | null | undefined)?.LabloShell;
  return typeof shell === 'object' && shell !== null ? (shell as ShellBridge) : null;
}
