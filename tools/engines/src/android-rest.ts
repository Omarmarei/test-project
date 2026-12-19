/**
 * The rest of the Android emulator walk (RELAY step 101h, PLAN-3 §101h), beside the walk itself
 * (`android-walk.ts`):
 *
 * - **The app's screens** (`runScreenChecks`), on the live screen setup ended on: the Guide key opens
 *   the guide with the mock's programmes, Settings opens from the header (its lazy file), and the
 *   device's own Back (`adb shell input keyevent KEYCODE_BACK`: before Android 13 a key, from 13 the
 *   shell's back callback) closes each, then leaves the header.
 * - **The renderer lost** (`runRebuildChecks`), once the shell's player walk passed: the WebView's
 *   renderer ended from DevTools, first as the system's low-memory killer ends it (`chrome://kill`),
 *   then as a crash (`chrome://crash`). Without the shell's `onRenderProcessGone` WebView ended the
 *   whole app; now the app's process stays, the shell's player lets go of its stream at once, a new
 *   WebView opens the app's page again, and the page plays its last channel as after a launch. The
 *   provider never sees two streams open at once.
 * - **Leaving** (the last check): the device's Back from the full-screen player, to the list, to the
 *   rail, and out of the app, which leaves the provider no stream.
 *
 * The pure parts are unit-tested (android-rest.test.ts); `tools/engines/android-walk.ts` runs it.
 */
import type { CdpClient } from './cdp';
import type { PlayerIo, PlayerSeen, ShellCheck } from './android-walk';
import { FOCUS_PROBE, PLAYER_PROBE, SHELL_PLAYER_KEYS, linesWith, pollUntil, sampleConnections } from './android-walk';
import { delay, pressKey, readProbe } from './scenario';

/** The remote's Guide key, as the Android adapter reads it (`KeyboardEvent.key`; no key code). */
export const GUIDE_KEY = { key: 'Guide', keyCode: 0 } as const;

/** The header's Settings button (`HEADER_SETTINGS`, apps/tv/src/live/live-state.ts). */
export const SETTINGS_BUTTON = 'live/header/5';

/** What the guide shows: null while it isn't open. */
export interface GuideSeen {
  /** `data-pending` of the guide screen: 0 once the programmes are in. */
  readonly pending: number;
  /** The grid's rows (`data-count`). */
  readonly rows: number;
  /** Cells holding a programme with a title (an empty slot's `data-programme` is -1). */
  readonly programmes: number;
}

export const GUIDE_PROBE = `JSON.stringify((function(){var s=document.querySelector('[data-testid=guide-screen]');if(s===null)return null;var g=document.querySelector('[data-testid=guide]');var cells=document.querySelectorAll('[data-testid=guide] .z-guide__cell');var shown=0;for(var i=0;i<cells.length;i++){var t=cells[i].querySelector('.z-guide__title');if(Number(cells[i].getAttribute('data-programme'))>=0&&t!==null&&(t.textContent||'').trim()!=='')shown++}return{pending:Number(s.getAttribute('data-pending'))||0,rows:g===null?0:Number(g.getAttribute('data-count'))||0,programmes:shown}})())`;

/** Whether the guide shows the provider's programmes. */
export const guideShows = (seen: GuideSeen | null): boolean => seen !== null && seen.pending === 0 && seen.rows > 0 && seen.programmes > 0;

/** The settings list's row ids in screen order (`data-items`), null while it isn't open. */
export const SETTINGS_PROBE = `JSON.stringify((function(){var l=document.querySelector('[data-testid=settings] .settings__items');return l===null?null:l.getAttribute('data-items')||''})())`;

/** The checks `runScreenChecks` makes, in order. */
export const SCREEN_CHECKS = [
  'the Guide key opens the guide, with the programmes',
  "the device's Back closes the guide",
  'Settings opens from the header',
  "the device's Back closes Settings, then leaves the header",
] as const;

export interface ScreenIo extends Pick<PlayerIo, 'capture' | 'save'> {
  /** The device's own Back (`input keyevent KEYCODE_BACK`), as a remote sends it. */
  readonly back: () => void;
}

export interface CheckRun {
  readonly checks: readonly ShellCheck[];
  readonly planned: number;
  readonly error: string | null;
}

/** Keeps the checks and their times. */
function checkList(): { checks: ShellCheck[]; check: (label: string, at: number, met: boolean, detail: string) => boolean } {
  const checks: ShellCheck[] = [];
  return {
    checks,
    check: (label, at, met, detail) => {
      checks.push({ label, met, detail: met ? '' : detail, ms: Date.now() - at });
      return met;
    },
  };
}

const focusOf = async (client: CdpClient): Promise<string> => (await readProbe<string | null>(client, FOCUS_PROBE)) ?? '';

/** Runs `SCREEN_CHECKS` from the live screen's channel list. */
export async function runScreenChecks(client: CdpClient, io: ScreenIo, options: { readonly timeoutMs: number }): Promise<CheckRun> {
  const { checks, check } = checkList();
  const planned = SCREEN_CHECKS.length;
  const wait = options.timeoutMs;
  const keys = SHELL_PLAYER_KEYS;
  const focus = (): Promise<string> => focusOf(client);
  try {
    // The guide, by its key, on the provider's programmes (fetched through the shell's route since 101d).
    let at = Date.now();
    const from = await focus();
    await pressKey(client, GUIDE_KEY);
    const opened = await pollUntil(focus, (f) => f.startsWith('guide/grid/'), wait);
    const shows = opened.met ? await pollUntil(() => readProbe<GuideSeen | null>(client, GUIDE_PROBE), guideShows, wait) : null;
    if (shows?.met === true) io.save('guide', io.capture());
    const guideDetail = opened.met ? `the guide shows ${JSON.stringify(shows?.last ?? null)}` : `the focus went from ${from} to ${opened.last}`;
    if (!check(SCREEN_CHECKS[0], at, opened.met && shows?.met === true, guideDetail)) return { checks, planned, error: null };
    // The device's Back: on the list again.
    at = Date.now();
    io.back();
    const closed = await pollUntil(focus, (f) => f.startsWith('live/channels/'), wait);
    if (!check(SCREEN_CHECKS[1], at, closed.met, `the focus is ${closed.last}`)) return { checks, planned, error: null };
    // Settings: up to the header, right to its button, OK (its lazy file loads the first time).
    at = Date.now();
    await pressKey(client, keys.up);
    let place = (await pollUntil(focus, (f) => f.startsWith('live/header/'), wait)).last;
    for (let i = 0; i < 6 && place.startsWith('live/header/') && place !== SETTINGS_BUTTON; i++) {
      await pressKey(client, keys.right);
      place = (await pollUntil(focus, (f) => f !== place, wait)).last;
    }
    if (place !== SETTINGS_BUTTON) {
      check(SCREEN_CHECKS[2], at, false, `the header's Settings button never had the focus (focus ${place})`);
      return { checks, planned, error: null };
    }
    await pressKey(client, keys.ok);
    const settings = await pollUntil(focus, (f) => f === 'settings/items/0', wait);
    const rows = settings.met ? await pollUntil(() => readProbe<string | null>(client, SETTINGS_PROBE), (ids) => ids !== null && ids !== '', wait) : null;
    if (rows?.met === true) io.save('settings', io.capture());
    const settingsDetail = settings.met ? `the list holds ${JSON.stringify(rows?.last ?? null)}` : `the focus is ${settings.last}`;
    if (!check(SCREEN_CHECKS[2], at, settings.met && rows?.met === true, settingsDetail)) return { checks, planned, error: null };
    // The device's Back twice: Settings closes onto its button, then the header gives the list back.
    at = Date.now();
    io.back();
    const header = await pollUntil(focus, (f) => f === SETTINGS_BUTTON, wait);
    if (header.met) io.back();
    const list = header.met ? await pollUntil(focus, (f) => f.startsWith('live/channels/'), wait) : null;
    check(SCREEN_CHECKS[3], at, header.met && list?.met === true, header.met ? `after the header, the focus is ${list?.last ?? ''}` : `after Settings, the focus is ${header.last}`);
  } catch (failure) {
    return { checks, planned, error: failure instanceof Error ? failure.message : String(failure) };
  }
  return { checks, planned, error: null };
}

/** How the walk ends the WebView's renderer: as the low-memory killer does, then as a crash. */
export const RENDERER_ENDS = [
  { how: 'kill', crashed: false },
  { how: 'crash', crashed: true },
] as const;

/** The shell's line for a renderer gone and its WebView rebuilt (`LabloShell`, MainActivity.rendererGone). */
export const goneLine = (crashed: boolean): string => `renderer gone crashed=${crashed} rebuild=true`;

/** The checks `runRebuildChecks` makes, in order. */
export const REBUILD_CHECKS = [
  'the renderer killed (as low memory does): the shell opens the page again, and it plays',
  'the renderer crashed: the shell opens the page again, and it plays',
  "the device's Back leaves the app from its first screen",
] as const;

/**
 * Whether the app's window has the focus (`adb shell dumpsys window`: `mCurrentFocus=Window{… u0
 * net.lablo.player.dev/net.lablo.player.MainActivity}`, on API 28 and 36 alike).
 */
export function appOnTop(dump: string, appId: string): boolean {
  return dump.split('\n').some((line) => line.indexOf('mCurrentFocus=') !== -1 && line.indexOf(`${appId}/`) !== -1);
}

export interface RebuildIo extends Pick<PlayerIo, 'connections' | 'capture' | 'save'> {
  /** The shell's own log in the app's process (`LabloShell`), one line each. */
  readonly shellLog: () => string[];
  /** The shell's player log in the app's process (`LabloPlayer`), one line each. */
  readonly playerLog: () => string[];
  /** The app's process now (null: none). */
  readonly pid: () => number | null;
  /** A DevTools client on the app's page, once there is one again. */
  readonly reconnect: () => Promise<CdpClient>;
  /** The device's own Back. */
  readonly back: () => void;
  /** Whether the app's window has the focus (`appOnTop`). */
  readonly onTop: () => boolean;
}

export interface RebuildRun extends CheckRun {
  /** The client on the page the walk ended with: the caller closes it. */
  readonly client: CdpClient;
  /** The most streams the provider saw open at once while the renderer went and the page came back. */
  readonly mostOpen: number;
}

export interface RebuildOptions {
  readonly timeoutMs: number;
  /** How often the provider's open streams are read. */
  readonly sampleMs: number;
  /** How long DevTools may take to answer the renderer's last command (it may never). */
  readonly lastCommandMs?: number;
  /** How long one Back may take to move the focus, or the app away, before the next. */
  readonly backStepMs?: number;
}

/** Runs `REBUILD_CHECKS`, from the player the shell player's walk ended on. */
export async function runRebuildChecks(first: CdpClient, io: RebuildIo, options: RebuildOptions): Promise<RebuildRun> {
  const { checks, check } = checkList();
  const planned = REBUILD_CHECKS.length;
  const wait = options.timeoutMs;
  const lastCommandMs = options.lastCommandMs ?? 2_000;
  const backStepMs = options.backStepMs ?? 3_000;
  let client = first;
  const sampler = sampleConnections(io.connections, options.sampleMs);
  const done = async (error: string | null): Promise<RebuildRun> => ({ checks, planned, error, client, mostOpen: (await sampler.stop()).most });
  try {
    for (const [index, end] of RENDERER_ENDS.entries()) {
      const at = Date.now();
      const pid = io.pid();
      const line = goneLine(end.crashed);
      const goneBefore = linesWith(io.shellLog(), line);
      const resetsBefore = linesWith(io.playerLog(), 'reset');
      const framesBefore = linesWith(io.playerLog(), 'first frame token=');
      // The page's socket goes with its renderer: its answer may never come, and a late failure is no one's.
      const sent = client.send('Page.navigate', { url: `chrome://${end.how}/` }).catch(() => null);
      await Promise.race([sent, delay(lastCommandMs)]);
      client.close();
      const gone = await pollUntil(() => linesWith(io.shellLog(), line), (count) => count > goneBefore, wait);
      const resets = linesWith(io.playerLog(), 'reset') - resetsBefore;
      const same = io.pid() === pid && pid !== null;
      if (!gone.met || !same) {
        check(REBUILD_CHECKS[index]!, at, false, `${gone.met ? 'the shell rebuilt the page' : `the shell logged no "${line}"`}, the app's process ${pid ?? 'none'} → ${io.pid() ?? 'none'}`);
        return await done(null);
      }
      client = await io.reconnect();
      // The new page starts as after a launch: it plays the last channel in full screen (its `playing`
      // follows the shell's first frame, which the detail counts).
      const playing = await pollUntil(() => readProbe<PlayerSeen>(client, PLAYER_PROBE), (seen) => seen !== null && seen.open && seen.state === 'playing', wait);
      const framed = linesWith(io.playerLog(), 'first frame token=') - framesBefore;
      const open = await io.connections();
      if (index === 0 && playing.met) io.save('rebuilt', io.capture());
      const met = resets === 1 && playing.met && open === 1;
      if (!check(REBUILD_CHECKS[index]!, at, met, `${resets} player reset(s) logged, the page shows ${JSON.stringify(playing.last)}, ${framed} new first frame(s), ${open} stream(s) open`)) return await done(null);
    }
    // Back by the device until the app leaves: the player, the list, the rail, out.
    const at = Date.now();
    const trail: string[] = [];
    for (let i = 0; i < 6 && io.onTop(); i++) {
      const before = await focusOf(client);
      trail.push(before);
      io.back();
      await pollUntil(async () => ({ focus: await focusOf(client), top: io.onTop() }), (now) => now.focus !== before || !now.top, backStepMs);
    }
    const left = await pollUntil(() => io.onTop(), (top) => !top, wait);
    const closed = await pollUntil(io.connections, (open) => open === 0, wait);
    check(REBUILD_CHECKS[2], at, left.met && closed.met, `${left.met ? 'the app left' : 'the app is still on top'} (focus ${trail.join(' → ')}), ${closed.last} stream(s) open`);
  } catch (failure) {
    return await done(failure instanceof Error ? failure.message : String(failure));
  }
  return await done(null);
}

/** Why one of these walks failed (empty: it passed); `what` names it. */
export function checkFailures(what: string, run: CheckRun): string[] {
  const failures: string[] = [];
  const missed = run.checks.find((check) => !check.met);
  if (missed !== undefined) failures.push(`${what}, "${missed.label}": ${missed.detail}`);
  else if (run.checks.length < run.planned) failures.push(`${what}: stopped after ${run.checks.length} of ${run.planned} checks`);
  if (run.error !== null) failures.push(`${what}: ${run.error}`);
  return failures;
}

/** Why the rebuild's walk failed: its checks, and two streams open at once at any time. */
export function rebuildFailures(run: Pick<RebuildRun, 'checks' | 'planned' | 'error' | 'mostOpen'>): string[] {
  const failures = checkFailures('the rebuild after the renderer', run);
  if (run.mostOpen > 1) failures.push(`the rebuild after the renderer: the provider saw ${run.mostOpen} streams open at once`);
  return failures;
}
