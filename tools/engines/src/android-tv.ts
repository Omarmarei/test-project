/**
 * Google's TV checklist on the emulator (RELAY step 101i, PLAN-3 §101i; every item and its proof in
 * docs/runbooks/android.md), between the shell player's walk and the rebuild's, on film 206 playing in
 * full screen:
 *
 * - **The launcher** (TV-ML, TV-LM): the system lists the app among `ACTION_MAIN` +
 *   `CATEGORY_LEANBACK_LAUNCHER` activities (`cmd package query-activities`).
 * - **Ambient mode** (TV-BU, TV-BY): the app's window keeps the screen on (`FLAG_KEEP_SCREEN_ON`,
 *   `dumpsys window windows`) while the film plays, and no longer once it is paused. Read with the
 *   walk's DevTools away: while it is attached, Chromium keeps the screen on itself.
 * - **The remote** (TV-DP, TV-PP): the device's own key events (`input keyevent`) for the D-pad, OK,
 *   the media, channel and colour keys and digits reach the page under the `KeyboardEvent.key` names
 *   the Android adapter reads (packages/platform-android, `ANDROID_KEYS`). The page catches them
 *   before the app does, so they change nothing; the rest of the walk presses the same names by
 *   DevTools. Keys the system keeps (`globalKeys`: Guide on the TV image) must not arrive. A wake
 *   key goes first (`WAKE_KEY`): a phone spends its first navigation key on leaving touch mode.
 *   Then the device's play/pause pauses the film and plays it again.
 * - **Memory** (TV-ME): the app's process and WebView's renderer, as Google's memory guide counts
 *   them (Anon+Swap, File, Graphics), while the film plays. Google's limit holds low-RAM devices
 *   only (`isLowRamDevice()`): there the walk holds the app to it, elsewhere it reports the reading.
 *
 * The pure parts are unit-tested (android-tv.test.ts); `tools/engines/android-walk.ts` runs it.
 */
import type { CdpClient } from './cdp';
import type { PlayerSeen } from './android-walk';
import type { CheckRun } from './android-rest';
import { PLAYER_PROBE, pollUntil } from './android-walk';
import { readProbe } from './scenario';

/** The device's keys the walk sends (`input keyevent`), and the `KeyboardEvent.key` the page must see for each. */
export const DEVICE_KEYS = [
  { code: 'KEYCODE_DPAD_UP', key: 'ArrowUp' },
  { code: 'KEYCODE_DPAD_DOWN', key: 'ArrowDown' },
  { code: 'KEYCODE_DPAD_LEFT', key: 'ArrowLeft' },
  { code: 'KEYCODE_DPAD_RIGHT', key: 'ArrowRight' },
  { code: 'KEYCODE_DPAD_CENTER', key: 'Enter' },
  { code: 'KEYCODE_MEDIA_PLAY_PAUSE', key: 'MediaPlayPause' },
  { code: 'KEYCODE_MEDIA_PLAY', key: 'MediaPlay' },
  { code: 'KEYCODE_MEDIA_PAUSE', key: 'MediaPause' },
  { code: 'KEYCODE_MEDIA_STOP', key: 'MediaStop' },
  { code: 'KEYCODE_MEDIA_FAST_FORWARD', key: 'MediaFastForward' },
  { code: 'KEYCODE_MEDIA_REWIND', key: 'MediaRewind' },
  { code: 'KEYCODE_CHANNEL_UP', key: 'ChannelUp' },
  { code: 'KEYCODE_CHANNEL_DOWN', key: 'ChannelDown' },
  { code: 'KEYCODE_LAST_CHANNEL', key: 'MediaLast' },
  { code: 'KEYCODE_INFO', key: 'Info' },
  { code: 'KEYCODE_GUIDE', key: 'Guide' },
  { code: 'KEYCODE_PROG_RED', key: 'ColorF0Red' },
  { code: 'KEYCODE_PROG_GREEN', key: 'ColorF1Green' },
  { code: 'KEYCODE_PROG_YELLOW', key: 'ColorF2Yellow' },
  { code: 'KEYCODE_PROG_BLUE', key: 'ColorF3Blue' },
  { code: 'KEYCODE_MEDIA_AUDIO_TRACK', key: 'MediaAudioTrack' },
  { code: 'KEYCODE_CAPTIONS', key: 'ClosedCaptionToggle' },
  { code: 'KEYCODE_0', key: '0' },
  { code: 'KEYCODE_9', key: '9' },
] as const;

/**
 * Sent before `DEVICE_KEYS` (leg 687). A touch screen's window starts in touch mode, and Android
 * spends the first navigation key on leaving it: the key gives a view focus and goes no further
 * (ViewRootImpl's `checkForLeavingTouchModeAndConsume`). On the API 36 phone the D-pad's UP never
 * reached the page, and every later key was read as the one before it. A TV has no touch mode, so
 * there the page's trap catches this key, and `afterWake` takes it out of what the page saw.
 */
export const WAKE_KEY = { code: 'KEYCODE_TAB', key: 'Tab' } as const;

/** What the page saw of `DEVICE_KEYS`: `seen` without the wake key at its head, where it came. */
export function afterWake(seen: readonly string[]): string[] {
  return seen[0] === WAKE_KEY.key ? seen.slice(1) : seen.slice();
}

/** The checks `runTvChecks` makes, in order. */
export const TV_CHECKS = [
  'the TV launcher lists the app (ACTION_MAIN with CATEGORY_LEANBACK_LAUNCHER)',
  'the screen stays on while the film plays (FLAG_KEEP_SCREEN_ON)',
  "the device's D-pad, OK, media, channel, colour and digit keys reach the page by the adapter's names (the system's own keys excepted)",
  "the device's play/pause pauses the film, and the screen may sleep",
  "the device's play/pause plays it again, and the screen stays on",
  "the app's memory while the film plays, read, and on a low-RAM TV within Google's limit",
] as const;

/**
 * Google's most for a low-RAM TV's foreground app (developer.android.com/training/tv/playback/memory):
 * Anon+Swap, Graphics and File together, in MB.
 */
export const LOW_RAM_LIMIT_MB = 280;

/** Whether `cmd package query-activities --components` lists one of the app's activities. */
export function launcherLists(dump: string, appId: string): boolean {
  return dump.split('\n').some((line) => line.trim().startsWith(`${appId}/`));
}

/**
 * Whether the app's activity window keeps the screen on (`dumpsys window windows`: its `fl=` flags,
 * as names from Android 10 and as a hex number before); null when it has no window.
 */
export function keepsScreenOn(dump: string, appId: string): boolean | null {
  const lines = dump.split('\n');
  const header = (line: string): boolean => /^\s*Window #\d+ Window\{/.test(line);
  // The activity's own window (`Window{<id> u0 <app>/<activity>}`), not one named after it (`SurfaceView - <app>/…`).
  const own = new RegExp(`Window\\{[0-9a-f]+ u\\d+ ${appId.replace(/\./g, '\\.')}/`);
  const start = lines.findIndex((line) => header(line) && own.test(line));
  if (start === -1) return null;
  for (let i = start + 1; i < lines.length && !header(lines[i] ?? ''); i++) {
    const flags = /(?:^|\s)fl=(#[0-9a-fA-F]+|[A-Z_]+(?: [A-Z_]+)*)/.exec(lines[i] ?? '')?.[1];
    if (flags === undefined) continue;
    // FLAG_KEEP_SCREEN_ON is 0x80.
    return flags.startsWith('#') ? (parseInt(flags.slice(1), 16) & 0x80) !== 0 : flags.split(' ').indexOf('KEEP_SCREEN_ON') !== -1;
  }
  return null;
}

/**
 * The keys the system sends to a component of its own, never to the app in front (`dumpsys window
 * policy`, the global keys: on the API 28 TV image KEYCODE_GUIDE, KEYCODE_TV, KEYCODE_DVR and
 * KEYCODE_TV_INPUT go to Live Channels' `GlobalKeyReceiver`, leg 686).
 */
export function globalKeys(policy: string): string[] {
  const keys: string[] = [];
  for (const line of policy.split('\n')) {
    const match = /^\s*(KEYCODE_[A-Z0-9_]+)=[\w.$]+\/[\w.$]+\s*$/.exec(line);
    if (match !== null) keys.push(match[1] ?? '');
  }
  return keys;
}

/** Starts catching keys in the page, before the app's own listeners: they never reach the app. */
export const KEY_TRAP_ON = `JSON.stringify((function(){if(window.__labloWalkTrap)window.__labloWalkTrap.off();var seen=[];function down(e){seen.push(e.key);e.preventDefault();e.stopImmediatePropagation()}function up(e){e.preventDefault();e.stopImmediatePropagation()}window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.__labloWalkTrap={seen:seen,off:function(){window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);delete window.__labloWalkTrap}};return true})())`;
/** The keys caught so far (null: no trap). */
export const KEY_TRAP_SEEN = `JSON.stringify(window.__labloWalkTrap?window.__labloWalkTrap.seen:null)`;
/** Stops catching keys; the keys caught. */
export const KEY_TRAP_OFF = `JSON.stringify((function(){var t=window.__labloWalkTrap;if(!t)return null;var s=t.seen.slice();t.off();return s})())`;

/** The keys that didn't arrive as the adapter reads them (empty: all did, in order). */
export function keyMismatches(sent: readonly { readonly code: string; readonly key: string }[], seen: readonly string[]): string[] {
  const wrong: string[] = [];
  for (const [index, key] of sent.entries()) {
    const got = seen[index];
    if (got !== key.key) wrong.push(`${key.code} → ${got === undefined ? 'nothing' : JSON.stringify(got)} (not ${key.key})`);
  }
  if (seen.length > sent.length) wrong.push(`${seen.length - sent.length} key(s) more than were sent: ${JSON.stringify(seen.slice(sent.length))}`);
  return wrong;
}

/** One process's memory as the walk reads it: `/proc/<pid>/status` and `dumpsys meminfo <pid>`. */
export interface ProcessMemory {
  readonly pid: number;
  readonly name: string;
  readonly status: string;
  readonly meminfo: string;
}

/** A `/proc/<pid>/status` field in kB (null: absent, as RssAnon and RssFile are before Linux 4.5). */
export function statusKb(status: string, field: string): number | null {
  const found = new RegExp(`^${field}:\\s+(\\d+) kB`, 'm').exec(status);
  return found === null ? null : Number(found[1]);
}

/** The App Summary's Graphics in kB (`dumpsys meminfo <pid>`, its first column: PSS). */
export function graphicsKb(meminfo: string): number | null {
  const found = /^\s*Graphics:\s+(\d+)/m.exec(meminfo);
  return found === null ? null : Number(found[1]);
}

/** WebView's renderer processes in `ps -A -o PID,NAME`. */
export function rendererPids(ps: string): { pid: number; name: string }[] {
  const found: { pid: number; name: string }[] = [];
  for (const line of ps.split('\n')) {
    const match = /^\s*(\d+)\s+(\S*:sandboxed_process\S*)\s*$/.exec(line);
    if (match !== null) found.push({ pid: Number(match[1]), name: match[2] ?? '' });
  }
  return found;
}

export interface MemoryReading {
  /** Anon+Swap in MB: RssAnon + VmSwap; before Linux 4.5 (no RssAnon) VmRSS + VmSwap, File included. */
  readonly anonSwapMb: number;
  /** File in MB: RssFile (0 before Linux 4.5, where VmRSS above holds it). */
  readonly fileMb: number;
  readonly graphicsMb: number;
  readonly totalMb: number;
  /** Whether the kernel split RSS (Linux 4.5+); before, the total is an upper bound. */
  readonly split: boolean;
  readonly processes: readonly string[];
}

const mb = (kb: number): number => Math.round(kb / 102.4) / 10;

/** Google's memory count over the processes: Anon+Swap, File and Graphics. */
export function memoryReading(processes: readonly ProcessMemory[]): MemoryReading {
  let anon = 0;
  let file = 0;
  let graphics = 0;
  let split = processes.length > 0;
  for (const process of processes) {
    const rssAnon = statusKb(process.status, 'RssAnon');
    const rssFile = statusKb(process.status, 'RssFile');
    const swap = statusKb(process.status, 'VmSwap') ?? 0;
    if (rssAnon === null || rssFile === null) {
      split = false;
      anon += (statusKb(process.status, 'VmRSS') ?? 0) + swap;
    } else {
      anon += rssAnon + swap;
      file += rssFile;
    }
    graphics += graphicsKb(process.meminfo) ?? 0;
  }
  return {
    anonSwapMb: mb(anon),
    fileMb: mb(file),
    graphicsMb: mb(graphics),
    totalMb: mb(anon + file + graphics),
    split,
    processes: processes.map((process) => `${process.pid} ${process.name}`),
  };
}

export interface TvIo {
  /** `cmd package query-activities --components -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER`. */
  readonly launcher: () => string;
  /** `dumpsys window windows`. */
  readonly windows: () => string;
  /** `dumpsys window policy` (its global keys). */
  readonly policy: () => string;
  /** Sends the device's own key events (`input keyevent`), in order. */
  readonly keys: (codes: readonly string[]) => void;
  /** The app's process and WebView's renderers now. */
  readonly memory: () => ProcessMemory[];
  /**
   * Closes the walk's DevTools client. While DevTools is attached, Chromium keeps the screen on
   * itself (the WebView's own `keepScreenOn`, leg 686), so the window's flag says nothing of the app.
   */
  readonly detach: () => void;
  /** A new DevTools client on the page. */
  readonly reattach: () => Promise<CdpClient>;
}

export interface TvOptions {
  readonly appId: string;
  readonly timeoutMs: number;
  /**
   * Whether Google's memory limit holds the device: a TV that says it is low on memory
   * (`ro.config.low_ram`, `ActivityManager.isLowRamDevice()`); elsewhere the reading is only reported.
   */
  readonly lowRamTv: boolean;
}

export interface TvRun extends CheckRun {
  readonly memory: MemoryReading | null;
  /** The keys sent that the system keeps (`globalKeys`): the page must not see them. */
  readonly systemKeys: readonly string[];
  /** The DevTools client the run ended with: the caller goes on with it, and closes it. */
  readonly client: CdpClient;
}

/** Runs `TV_CHECKS`, from the film the shell player's walk ended on; it leaves the film playing. */
export async function runTvChecks(first: CdpClient, io: TvIo, options: TvOptions): Promise<TvRun> {
  const checks: TvRun['checks'][number][] = [];
  const planned = TV_CHECKS.length;
  const wait = options.timeoutMs;
  let client = first;
  let memory: MemoryReading | null = null;
  let systemKeys: string[] = [];
  const check = (label: string, at: number, met: boolean, detail: string): boolean => {
    checks.push({ label, met, detail: met ? '' : detail, ms: Date.now() - at });
    return met;
  };
  const player = (): Promise<PlayerSeen | null> => readProbe<PlayerSeen>(client, PLAYER_PROBE);
  const screenOn = (): boolean | null => keepsScreenOn(io.windows(), options.appId);
  /** The window's flag with DevTools away, after `act`: until it reads `want`, or the time is up. */
  const flagAlone = async (want: boolean, act: () => void = () => undefined): Promise<{ met: boolean; last: boolean | null }> => {
    io.detach();
    act();
    const read = await pollUntil(screenOn, (flag) => flag === want, wait);
    client = await io.reattach();
    return read;
  };
  const done = (error: string | null): TvRun => ({ checks, planned, error, memory, systemKeys, client });
  try {
    let at = Date.now();
    const listed = io.launcher();
    if (!check(TV_CHECKS[0], at, launcherLists(listed, options.appId), `the launcher's activities: ${listed.trim().split('\n').slice(0, 5).join(' | ')}`)) return done(null);
    // The film plays, and the window keeps the screen on.
    at = Date.now();
    const playing = await pollUntil(player, (seen) => seen !== null && seen.open && seen.state === 'playing', wait);
    const on = playing.met ? await flagAlone(true) : null;
    if (!check(TV_CHECKS[1], at, on?.met === true, `the player shows ${JSON.stringify(playing.last)}, the window's KEEP_SCREEN_ON is ${String(on?.last ?? 'not read')}`)) return done(null);
    // The device's keys, caught in the page before the app sees them; the system's own keys never come.
    at = Date.now();
    const global = globalKeys(io.policy());
    systemKeys = DEVICE_KEYS.filter((key) => global.indexOf(key.code) !== -1).map((key) => key.code);
    const expected = DEVICE_KEYS.filter((key) => systemKeys.indexOf(key.code) === -1);
    await readProbe<boolean>(client, KEY_TRAP_ON);
    let seen: string[] = [];
    try {
      // The wake key first: a touch screen spends it on leaving touch mode, a TV's page catches it.
      io.keys([WAKE_KEY.code, ...DEVICE_KEYS.map((key) => key.code)]);
      seen = (await pollUntil(async () => (await readProbe<string[]>(client, KEY_TRAP_SEEN)) ?? [], (keys) => afterWake(keys).length >= expected.length, wait)).last;
    } finally {
      seen = (await readProbe<string[]>(client, KEY_TRAP_OFF)) ?? seen;
    }
    const wrong = keyMismatches(expected, afterWake(seen));
    if (!check(TV_CHECKS[2], at, wrong.length === 0, wrong.join('; '))) return done(null);
    // Play/pause by the device, with DevTools away: the screen may sleep (ambient mode isn't held off); paused.
    at = Date.now();
    const off = await flagAlone(false, () => io.keys(['KEYCODE_MEDIA_PLAY_PAUSE']));
    const paused = await pollUntil(player, (now) => now !== null && now.state === 'paused', wait);
    if (!check(TV_CHECKS[3], at, off.met && paused.met, `the player shows ${JSON.stringify(paused.last)}, the window's KEEP_SCREEN_ON is ${String(off.last)}`)) return done(null);
    // And again: the screen stays on, and it plays.
    at = Date.now();
    const onAgain = await flagAlone(true, () => io.keys(['KEYCODE_MEDIA_PLAY_PAUSE']));
    const again = await pollUntil(player, (now) => now !== null && now.state === 'playing', wait);
    if (!check(TV_CHECKS[4], at, onAgain.met && again.met, `the player shows ${JSON.stringify(again.last)}, the window's KEEP_SCREEN_ON is ${String(onAgain.last)}`)) return done(null);
    // Memory while it plays: Google's count over the app and its renderer.
    at = Date.now();
    memory = memoryReading(io.memory());
    const within = !options.lowRamTv || memory.totalMb <= LOW_RAM_LIMIT_MB;
    check(TV_CHECKS[5], at, within && memory.processes.length > 0, `${memory.totalMb} MB (Anon+Swap ${memory.anonSwapMb}, File ${memory.fileMb}, Graphics ${memory.graphicsMb}) over ${memory.processes.join(', ') || 'no process'}, Google's most ${LOW_RAM_LIMIT_MB} MB`);
  } catch (failure) {
    return done(failure instanceof Error ? failure.message : String(failure));
  }
  return done(null);
}
