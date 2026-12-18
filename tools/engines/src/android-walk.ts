/**
 * The Android emulator walk (RELAY step 101b, PLAN-3 §101b, ADR-020): the test copy
 * (`lablo-android-<v>-test.apk`, `net.lablo.player.dev`) on the API 28 TV emulator's WebView 66,
 * driven over the WebView's DevTools socket as the old-engine walks drive Chromium 68 (Playwright
 * needs WebView 105+). From a cleared app, by the remote's keys (sent as DevTools key events: the
 * shell's own keys come in 101c), setup against the mock provider: English, the terms, "New here",
 * the trial, "Your choices", the M3U link of the mock's test account (read from its
 * `/__lab/source`, so no credential is written here) typed into the form, "Add source", the done
 * screen with the mock's live channels, the one viewer's intro (`?intro=on`) and the live screen.
 * The steps are onboarding's own (`walkSteps`), cut after "Start watching"; 101d to 101g add
 * their checks here, 101h walks the rest.
 *
 * The pure parts are unit-tested (android-walk.test.ts); `tools/engines/android-walk.ts` runs it.
 */
import type { CdpClient } from './cdp';
import { chromeMajor } from './engines';
import type { StepRecord, WalkShot, WalkState, WalkStep } from './onboarding';
import { WALK_EXPRESSION, describeExpectation, describeState, screenFailures, stepLanded, stepStuck, typeText, untilConfigIdle, walkSteps, STALE_MARK } from './onboarding';
import { delay, pressKey, readProbe, waitForProbe, watchErrors } from './scenario';

/** The test copy's package (the debug build's `.dev` suffix) and its one activity. */
export const TEST_APP_ID = 'net.lablo.player.dev';
export const ACTIVITY = 'net.lablo.player.MainActivity';

/** The host WebViewAssetLoader serves the app's pages from (MainActivity.kt). */
export const ASSET_HOST = 'appassets.androidplatform.net';

/**
 * The page the walk opens: the app, with the one viewer's intro the test copy shows only on request,
 * and the system's keyboard (`keyboard=native`, as the old-engine walks): since step 101c a TV types
 * with the app's own, and the walk types the link as characters into the field.
 */
export const WALK_PAGE = 'web/index.html?intro=on&keyboard=native';

/** The address of an asset page, as the shell loads it. */
export const appUrl = (page: string): string => `https://${ASSET_HOST}/assets/${page}`;

/** WebView 66: the API 28 TV image's engine, the oldest the app supports on Android (PLAN-3 §2). */
export const ANDROID_ENGINE_MAJOR = 66;

/** The step the walk ends on: "Start watching" on the intro, which opens the live screen. */
export const LAST_STEP = 'start-watching';

/**
 * The WebView's DevTools socket in `/proc/net/unix` for the app's process: an abstract socket
 * `@webview_devtools_remote_<pid>` (a debug build turns it on). Null until the WebView opens it.
 */
export function devtoolsSocket(unix: string, pid: number): string | null {
  const name = `webview_devtools_remote_${pid}`;
  for (const line of unix.split('\n')) {
    const last = line.trim().split(/\s+/).pop();
    if (last === `@${name}`) return name;
  }
  return null;
}

/** The first process id `pidof` printed (null: the app isn't running). */
export function pidOf(output: string): number | null {
  const first = output.trim().split(/\s+/)[0] ?? '';
  return /^\d+$/.test(first) ? Number(first) : null;
}

/** The host port `adb forward tcp:0 …` picked, which it prints alone on its line. */
export function forwardedPort(output: string): number | null {
  const text = output.trim();
  if (!/^\d+$/.test(text)) return null;
  const port = Number(text);
  return port > 0 && port < 65_536 ? port : null;
}

/** The link as a user types it: without `http://`, which the form adds. */
export const typedLink = (m3u: string): string => m3u.replace(/^http:\/\//, '');

/** Onboarding's steps in English, from the first start to the live screen. */
export function androidWalkSteps(link: string): WalkStep[] {
  const steps = walkSteps('en', link, 'webos');
  const last = steps.findIndex((step) => step.id === LAST_STEP);
  if (last === -1) throw new Error(`onboarding's walk has no "${LAST_STEP}" step any more`);
  return steps.slice(0, last + 1);
}

/** What the mock provider's playlist holds (`/__lab/source`): the done screen must show its live channels. */
export interface MockSource {
  readonly m3u: string;
  readonly live: number;
  readonly items: number;
}

/**
 * What the page may log on Android and still pass. WebView asks for its own poster
 * (`android-webview-video-poster:`) for a `<video>` without one, and the content policy refuses
 * it: the browser adapter's `<video>`, until 101e plays through the native player (no `<video>`
 * on Android any more; delete this entry then).
 */
export const ANDROID_KNOWN_ERRORS: readonly RegExp[] = [/^content policy: Refused to load the image 'android-webview-video-poster:/];

/** The page's errors that fail the walk: all but the known ones. */
export const walkErrors = (errors: readonly string[]): string[] => errors.filter((error) => !ANDROID_KNOWN_ERRORS.some((known) => known.test(error)));

export interface AndroidRun {
  readonly url: string;
  /** The steps that ran, in order; the walk stops at the first one that didn't land. */
  readonly steps: readonly StepRecord[];
  readonly planned: number;
  readonly exceptions: readonly string[];
  readonly screenshots: readonly string[];
  readonly screenshotError: string | null;
  readonly durationMs: number;
}

/** Why the run failed (empty: it passed). */
export function evaluateAndroidRun(run: AndroidRun, source: Pick<MockSource, 'live' | 'items'>): string[] {
  const failures: string[] = [];
  const missed = run.steps.find((step) => !step.met);
  if (missed !== undefined) {
    failures.push(`"${missed.label}" did not land: expected ${describeExpectation(missed.expect)}; saw ${missed.state === null ? 'no page' : describeState(missed.state)}`);
  } else if (run.steps.length < run.planned) {
    failures.push(`the walk stopped after ${run.steps.length} of ${run.planned} steps`);
  }
  const first = run.steps.find((step) => step.state !== null)?.state ?? null;
  const major = first === null ? null : chromeMajor(first.userAgent);
  if (first !== null && major !== ANDROID_ENGINE_MAJOR) {
    failures.push(`the page ran on ${major === null ? `an engine it could not name (${first.userAgent})` : `Chromium ${major}`}, not WebView ${ANDROID_ENGINE_MAJOR}`);
  }
  for (const step of run.steps) {
    if (step.met && step.layout !== null && step.state !== null) {
      for (const failure of screenFailures(step.state)) failures.push(`${step.layout}: ${failure}`);
    }
  }
  const added = run.steps.find((step) => step.id === 'add' && step.met)?.state ?? null;
  if (added !== null) {
    const counts = added.counts;
    if (counts === null) failures.push('the done screen shows no counts');
    else {
      const [live, films, series] = counts;
      if (live !== source.live) failures.push(`the done screen counts ${live} live channels, the mock lists ${source.live}`);
      if (live + films + series === 0 || live + films + series > source.items) {
        failures.push(`the done screen counts ${live + films + series} entries, the mock lists ${source.items}`);
      }
    }
  }
  for (const exception of walkErrors(run.exceptions)) failures.push(`page error: ${exception}`);
  if (run.screenshotError !== null) failures.push(`a screenshot failed: ${run.screenshotError}`);
  return failures;
}

export interface AndroidWalkOptions {
  readonly bootTimeoutMs: number;
  readonly keyTimeoutMs: number;
  readonly loadTimeoutMs: number;
  readonly liveTimeoutMs: number;
  /** Where a step's screenshot goes (null: none). */
  readonly screenshot: ((screen: WalkShot) => string) | null;
  /**
   * The device's screen as a PNG (`adb exec-out screencap -p`): WebView 66's DevTools never
   * answers `Page.captureScreenshot`, and the device's own screen shows the native video layer too.
   */
  readonly capture: () => Buffer;
  readonly save: (file: string, png: Buffer) => void;
}

/** Before a screenshot: the step's last animation ends. */
const SETTLE_MS = 400;

/**
 * Whether WebView in process `pid` gave up its DevTools server (`adb logcat -v time`: `E/chromium( 3410):
 * [ERROR:devtools_http_handler.cc(292)] Cannot start http server for devtools.`). That process never
 * answers DevTools again; it happened at a first start on CI's emulator (PR #100), so the walk opens
 * the app once more.
 */
export function devtoolsRefused(logcat: string, pid: number): boolean {
  const line = new RegExp(`\\(\\s*${pid}\\): \\[ERROR:devtools_http_handler\\.cc\\(\\d+\\)\\] Cannot start http server for devtools`);
  return logcat.split('\n').some((entry) => line.test(entry));
}

/** The focused field's text, as JSON (null when the focus isn't on a field). */
export const FIELD_VALUE = 'JSON.stringify((function(){var e=document.activeElement;return e&&typeof e.value==="string"?e.value:null})())';

/** How long the first character may take to show in the field before it is typed again, and how many times. */
export const FIRST_CHAR_WAIT_MS = 1_000;
export const FIRST_CHAR_TRIES = 3;

/**
 * Types `text` into the focused field once the field takes a character. On CI's software-GL emulator
 * the first character typed straight after OK can be lost while the field opens for editing (PR #100's
 * run: `27.0.0.1:8080/…` for `127.0.0.1:8080/…`); no person types that fast. So the first character
 * goes alone, the walk waits until the field shows it (typing it again if it never does), then types
 * the rest. A field that never takes it is left for the step's own check to report.
 */
export async function typeWhenReady(client: CdpClient, text: string, waitMs = FIRST_CHAR_WAIT_MS): Promise<void> {
  const first = text.slice(0, 1);
  if (first === '') return;
  for (let tries = 0; tries < FIRST_CHAR_TRIES; tries += 1) {
    await typeText(client, first);
    const shown = await waitForProbe<string | null>(client, FIELD_VALUE, (value) => value === first, waitMs);
    if (shown.met) break;
    // Typed but not shown: an empty field takes it again; one that kept something is left as it is.
    if (shown.state !== null && shown.state !== '') break;
  }
  await typeText(client, text.slice(1));
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Starts with a PNG file's eight bytes (`adb shell`, unlike `exec-out`, turns `\n` into `\r\n` and breaks them). */
export const isPng = (bytes: Uint8Array): boolean => bytes.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);

/**
 * Walks the steps in the page the client drives (the app opened at `url`, its data cleared). The
 * caller enables the Page, Runtime, Console and Log domains first.
 */
export async function runAndroidWalk(client: CdpClient, url: string, link: string, options: AndroidWalkOptions): Promise<AndroidRun> {
  const started = Date.now();
  const watch = watchErrors(client);
  const steps = androidWalkSteps(link);
  const records: StepRecord[] = [];
  const screenshots: string[] = [];
  let screenshotError: string | null = null;
  const timeouts = { boot: options.bootTimeoutMs, key: options.keyTimeoutMs, load: options.loadTimeoutMs, live: options.liveTimeoutMs };
  try {
    for (const step of steps) {
      const at = Date.now();
      if (step.navigate === true) {
        await untilConfigIdle(client);
        await readProbe<boolean>(client, STALE_MARK);
        await client.send('Page.navigate', { url });
      }
      if (step.before !== undefined) await readProbe<unknown>(client, step.before);
      for (const key of step.keys ?? []) await pressKey(client, key);
      if (step.type !== undefined) await typeWhenReady(client, step.type);
      const landed = await waitForProbe<WalkState>(
        client,
        WALK_EXPRESSION,
        (state) => state.href === url && !state.stale && (stepLanded(step, state) || stepStuck(step, state) || watch.erroredOut()),
        timeouts[step.wait],
      );
      const met = landed.state !== null && landed.state.href === url && !landed.state.stale && stepLanded(step, landed.state);
      records.push({ id: step.id, label: step.label, expect: step.expect, layout: step.layout ?? null, met, state: landed.state, ms: Date.now() - at });
      if (!met) break;
      if (step.shot !== undefined && options.screenshot !== null) {
        const file = options.screenshot(step.shot);
        await delay(SETTLE_MS);
        try {
          const png = options.capture();
          if (!isPng(png)) throw new Error(`the device's screen came back as ${png.length} bytes that are not a PNG`);
          options.save(file, png);
          screenshots.push(file);
        } catch (error) {
          screenshotError ??= error instanceof Error ? error.message : String(error);
        }
      }
    }
    return { url, steps: records, planned: steps.length, exceptions: watch.errors(), screenshots, screenshotError, durationMs: Date.now() - started };
  } finally {
    watch.stop();
  }
}
