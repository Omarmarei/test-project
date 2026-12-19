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
import type { StepRecord, WalkShot, WalkState } from './onboarding';
import { WALK_EXPRESSION, describeExpectation, describeState, screenFailures, stepLanded, stepStuck, typeText, untilConfigIdle, walkSteps, STALE_MARK } from './onboarding';
import { delay, pressKey, readProbe, waitForProbe, watchErrors } from './scenario';
import type { TouchIo, TouchStep } from './android-touch';
import { phoneSteps } from './android-touch';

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

/** The API level of that image: there the walk takes WebView 66 only, on a newer image no older one (step 101h). */
export const OLDEST_SDK = 28;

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

/**
 * Onboarding's steps in English, from the first start to the live screen. Off a TV (`tv`: `isTv`)
 * setup goes by taps (step 103a3c, android-touch.ts: `phoneSteps`), as a person sets a phone up.
 * The walk runs on a TV or a phone (CI's two images); a tablet is not walked.
 */
export function androidWalkSteps(link: string, tv = true): TouchStep[] {
  const steps = walkSteps('en', link, 'webos');
  const last = steps.findIndex((step) => step.id === LAST_STEP);
  if (last === -1) throw new Error(`onboarding's walk has no "${LAST_STEP}" step any more`);
  const walked = steps.slice(0, last + 1);
  return tv ? walked : phoneSteps(walked);
}

/** What the mock provider's playlist holds (`/__lab/source`): the done screen must show its live channels. */
export interface MockSource {
  readonly m3u: string;
  readonly live: number;
  readonly items: number;
}


export interface AndroidRun {
  readonly url: string;
  /** The steps that ran, in order; the walk stops at the first one that didn't land. */
  readonly steps: readonly StepRecord[];
  readonly planned: number;
  readonly exceptions: readonly string[];
  readonly screenshots: readonly string[];
  readonly screenshotError: string | null;
  /** A phone's tap or file pick that could not be made (the step it was for did not land). */
  readonly touchError: string | null;
  readonly durationMs: number;
}

/**
 * Whether the device is a TV: `pm list features` holds the TV launcher's feature (the API 28 TV
 * image's `ro.build.characteristics` says only `emulator`).
 */
export function isTv(features: string): boolean {
  return features.split('\n').some((line) => line.trim() === 'feature:android.software.leanback');
}

/**
 * The widest page the touch app draws, in CSS px: a large tablet's (PLAN-3 §102e, 800–1280). Wider is
 * Android's TV page (1920, or 1648 on a phone, its browser's smallest zoom), which a phone showed
 * at a quarter of its size until step 103b0 (PR #125's run).
 */
export const TOUCH_PAGE_MAX = 1280;

/**
 * Why the run failed (empty: it passed); `sdk` is the device's API level (`ro.build.version.sdk`).
 * The TV's canvas checks (`screenFailures`: 1920x1080, no scroll, the safe area, no label cut) hold a
 * TV only (`tv`: `isTv`): a phone shows the TV's layout until its own screens (step 103), and no
 * phone is 16:9 (PR #107's API 36 phone ran portrait, 1648x3660).
 */
export function evaluateAndroidRun(run: AndroidRun, source: Pick<MockSource, 'live' | 'items'>, sdk = OLDEST_SDK, tv = true): string[] {
  const failures: string[] = [];
  const missed = run.steps.find((step) => !step.met);
  if (missed !== undefined) {
    const saw = missed.state === null ? 'no page' : describeState(missed.state) + valueDiff(missed.expect.value, missed.state.value);
    failures.push(`"${missed.label}" did not land: expected ${describeExpectation(missed.expect)}; saw ${saw}`);
  } else if (run.steps.length < run.planned) {
    failures.push(`the walk stopped after ${run.steps.length} of ${run.planned} steps`);
  }
  const first = run.steps.find((step) => step.state !== null)?.state ?? null;
  const major = first === null ? null : chromeMajor(first.userAgent);
  if (first !== null && major === null) failures.push(`the page ran on an engine it could not name (${first.userAgent})`);
  else if (first !== null && major !== null && sdk <= OLDEST_SDK && major !== ANDROID_ENGINE_MAJOR) failures.push(`the page ran on Chromium ${major}, not WebView ${ANDROID_ENGINE_MAJOR}`);
  else if (first !== null && major !== null && major < ANDROID_ENGINE_MAJOR) failures.push(`the page ran on Chromium ${major}, older than WebView ${ANDROID_ENGINE_MAJOR}`);
  // A phone or tablet draws the touch app as wide as its screen (step 103b0), never Android's TV page.
  if (!tv && first !== null && first.viewport[0] > TOUCH_PAGE_MAX) {
    failures.push(`the touch app's page is ${first.viewport[0]} CSS px wide, a TV's layout: its viewport was not made the screen's (step 103b0)`);
  }
  for (const step of run.steps) {
    if (tv && step.met && step.layout !== null && step.state !== null) {
      for (const failure of screenFailures(step.state)) failures.push(`${step.layout}: ${failure}`);
    }
  }
  // The done screen after the link was added, or after the file was picked (the phone's file walk).
  const added = run.steps.find((step) => (step.id === 'add' || step.id === 'pick-file') && step.met)?.state ?? null;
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
  for (const exception of run.exceptions) failures.push(`page error: ${exception}`);
  if (run.screenshotError !== null) failures.push(`a screenshot failed: ${run.screenshotError}`);
  if (run.touchError !== null) failures.push(`a tap failed: ${run.touchError}`);
  return failures;
}

export interface AndroidWalkOptions {
  readonly bootTimeoutMs: number;
  readonly keyTimeoutMs: number;
  readonly loadTimeoutMs: number;
  readonly liveTimeoutMs: number;
  /** The device is a TV (`isTv`): set up by its remote's keys, a phone by taps (`androidWalkSteps`). */
  readonly tv: boolean;
  /** The phone's taps and file pick (android-touch.ts, `phoneTouch`); null on a TV, which has no tap step. */
  readonly touch: TouchIo | null;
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

/** How many times the walk puts a whole text in when the field ended up holding something else (the last by script). */
export const TYPE_TRIES = 3;

/**
 * The last try's way in: the focused field's text set by script, then the `input` event the app
 * reads (TextField's `onInput`), as JSON what the field then holds (null: the focus isn't on a field).
 */
export function setFieldValue(text: string): string {
  return `JSON.stringify((function(){var e=document.activeElement;if(!e||typeof e.value!=="string")return null;e.value=${JSON.stringify(text)};e.dispatchEvent(new Event("input",{bubbles:true}));return e.value})())`;
}

/** A retry types each character alone, this long after the last, as a person's remote would. */
export const PACED_CHAR_MS = 80;

const BACKSPACE = { key: 'Backspace', keyCode: 8 };

/** Each character alone, `PACED_CHAR_MS` apart: the field shows one before the next comes. */
async function typePaced(client: CdpClient, text: string): Promise<void> {
  for (const char of text) {
    await typeText(client, char);
    await delay(PACED_CHAR_MS);
  }
}

/**
 * Where a field's text first differs from the one expected, by place and length only: CI's log
 * masks the link's login, and on PR #104's run the expected and the seen link read the same there.
 */
export function valueDiff(expected: string | undefined, seen: string | null): string {
  if (expected === undefined || seen === null || seen === expected) return '';
  let at = 0;
  while (at < expected.length && at < seen.length && expected[at] === seen[at]) at += 1;
  return ` (the field differs from character ${at + 1}: ${seen.length} characters for ${expected.length})`;
}

/** The first character alone until the field shows it (typed again while it shows nothing), then the rest. */
async function typeFirstThenRest(client: CdpClient, text: string, waitMs: number): Promise<void> {
  const first = text.slice(0, 1);
  for (let tries = 0; tries < FIRST_CHAR_TRIES; tries += 1) {
    await typeText(client, first);
    const shown = await waitForProbe<string | null>(client, FIELD_VALUE, (value) => value === first, waitMs);
    if (shown.met) break;
    // Typed but not shown: an empty field takes it again; one that kept something is left as it is.
    if (shown.state !== null && shown.state !== '') break;
  }
  await typeText(client, text.slice(1));
}

/**
 * Types `text` into the focused field and makes sure the field holds it. On CI's software-GL emulator
 * the first character typed straight after OK can be lost while the field opens for editing (PR #100's
 * run: `27.0.0.1:8080/…` for `127.0.0.1:8080/…`); no person types that fast. So the first character
 * goes alone and the walk waits until the field shows it. That was not enough: on PR #103's run the
 * field showed the `1` and lost it as the rest came. So once all is typed the walk waits for the whole
 * text, and when the field holds something else it empties it with Backspace and types it again, up to
 * `TYPE_TRIES` times. On PR #104's run all three tries at full speed still came out wrong: so a retry
 * waits for the field to be empty (a Backspace can be lost too) and types each character alone,
 * `PACED_CHAR_MS` apart. On its next run the paced tries came out one character too long, at the end
 * (73 characters for 72), which only the emulator's input path can add: so the last try sets the text
 * by script (`setFieldValue`). The walk types into the page's field, not with the app's own keyboard
 * as a person would, so no check of the app rests on the keys. A field that never takes it is left
 * for the step's own check to report. Returns how the text went in when the first try missed ('' when
 * it didn't), for the walk's log.
 */
export async function typeWhenReady(client: CdpClient, text: string, waitMs = FIRST_CHAR_WAIT_MS): Promise<string> {
  if (text === '') return '';
  const missed: string[] = [];
  for (let tries = 1; ; tries += 1) {
    if (tries === 1) await typeFirstThenRest(client, text, waitMs);
    else if (tries < TYPE_TRIES) await typePaced(client, text);
    else await readProbe<string | null>(client, setFieldValue(text));
    const typed = await waitForProbe<string | null>(client, FIELD_VALUE, (value) => value === text, waitMs);
    if (typed.met) return tries === 1 ? '' : `${tries < TYPE_TRIES ? 'typed one character at a time' : 'set by script'} on try ${tries} (${missed.join('; ')})`;
    missed.push(`try ${tries}: ${typed.state === null ? 'no field has the focus' : valueDiff(text, typed.state).trim().slice(1, -1)}`);
    // The focus isn't on a field, or the last try: the step's own check says what the field holds.
    if (typed.state === null || tries >= TYPE_TRIES) return `not in after ${tries} tries (${missed.join('; ')})`;
    let left: string | null = typed.state;
    for (let round = 0; round < 2 && left !== null && left !== ''; round += 1) {
      for (let i = 0; i < left.length; i += 1) await pressKey(client, BACKSPACE);
      left = (await waitForProbe<string | null>(client, FIELD_VALUE, (value) => value === '', waitMs)).state;
    }
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Starts with a PNG file's eight bytes (`adb shell`, unlike `exec-out`, turns `\n` into `\r\n` and breaks them). */
export const isPng = (bytes: Uint8Array): boolean => bytes.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);

/**
 * Walks the steps in the page the client drives (the app opened at `url`, its data cleared). The
 * caller enables the Page, Runtime, Console and Log domains first.
 */
export async function runAndroidWalk(client: CdpClient, url: string, link: string, options: AndroidWalkOptions): Promise<AndroidRun> {
  return runAndroidSteps(client, url, androidWalkSteps(link, options.tv), options);
}

/** Walks `steps` (the setup walk's, or the phone's file walk: android-touch.ts, `fileSteps`) as `runAndroidWalk` does. */
export async function runAndroidSteps(client: CdpClient, url: string, steps: readonly TouchStep[], options: AndroidWalkOptions): Promise<AndroidRun> {
  const started = Date.now();
  const watch = watchErrors(client);
  const records: StepRecord[] = [];
  const screenshots: string[] = [];
  let screenshotError: string | null = null;
  let touchError: string | null = null;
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
      if (step.tap !== undefined || step.pick === true) {
        try {
          if (options.touch === null) throw new Error("the walk has no phone's touch");
          if (step.tap !== undefined) await options.touch.tap(step.tap);
          if (step.pick === true) await options.touch.pick();
        } catch (error) {
          touchError = `${step.label}: ${error instanceof Error ? error.message : String(error)}`;
          records.push({ id: step.id, label: step.label, expect: step.expect, layout: step.layout ?? null, met: false, state: await readProbe<WalkState>(client, WALK_EXPRESSION), ms: Date.now() - at });
          break;
        }
      }
      if (step.type !== undefined) {
        // How the text went in when the first try missed: CI's log shows how often the keys came out wrong.
        const typing = await typeWhenReady(client, step.type);
        if (typing !== '') console.log(`android walk: ${step.label}: ${typing}`);
      }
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
    return { url, steps: records, planned: steps.length, exceptions: watch.errors(), screenshots, screenshotError, touchError, durationMs: Date.now() - started };
  } finally {
    watch.stop();
  }
}

/**
 * The network route's walk (RELAY step 101d, PLAN-3 §101d: "the mock provider's fault scenarios
 * give the same results as on webOS"). A TV's page fetches a provider itself, with the engine's own
 * fetch; Android's page asks the shell's route (`/net/?u=`), which fetches it with OkHttp. The data
 * engine above both is the same code, so the results are the same when every answer is: each fault
 * a list, a panel or a guide can meet is asked once directly (Node's fetch, which follows redirects
 * and unpacks gzip as a TV's engine does) and once through the route from the app's page, and the
 * two must agree on having an answer, its status, its last address and its bytes.
 */
export interface RouteCase {
  readonly name: string;
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
}

/** What one request got: no answer (`error`), or the status, the last address and the body's length and FNV-1a hash. */
export interface RouteSeen {
  readonly error: boolean;
  readonly status: number;
  readonly finalUrl: string;
  readonly bytes: number;
  readonly hash: string;
}

export const NO_ANSWER: RouteSeen = { error: true, status: 0, finalUrl: '', bytes: 0, hash: '' };

/** FNV-1a, 32 bits, as hex: the body's fingerprint on both sides (the page's copy is in `routeProbe`). */
export function fnvHex(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
  return (h >>> 0).toString(16);
}

/** `url` with one mock fault (`?mock_fault=`, the mock provider's runbook). */
export const withFault = (url: string, fault: string): string => `${url}${url.includes('?') ? '&' : '?'}mock_fault=${encodeURIComponent(fault)}`;

/**
 * The cases, from the mock's M3U link (its test account) and the list's ETag (`null`: no refresh
 * case): the list, the panel and the guide as they come, a refresh answered 304, the errors a panel
 * gives, redirects, packed bodies, broken text, a body cut short, a dropped connection and slow headers.
 */
export function routeCases(m3u: string, etag: string | null): RouteCase[] {
  const link = new URL(m3u);
  const login = `username=${encodeURIComponent(link.searchParams.get('username') ?? '')}&password=${encodeURIComponent(link.searchParams.get('password') ?? '')}`;
  const panel = `${link.origin}/player_api.php?${login}`;
  const guide = `${link.origin}/xmltv.php?${login}`;
  const cases: RouteCase[] = [
    { name: 'the M3U list', url: m3u },
    { name: 'the panel', url: `${panel}&action=get_live_categories` },
    { name: 'the guide', url: guide },
  ];
  if (etag !== null) cases.push({ name: 'a refresh of an unchanged list (304)', url: m3u, headers: { 'If-None-Match': etag } });
  const faults: ReadonlyArray<readonly [string, string, string]> = [
    ['a refused login (401)', m3u, 'status:401'],
    ['a closed account (403)', m3u, 'status:403'],
    ['no such list (404)', m3u, 'status:404'],
    ['too many connections (509)', `${panel}&action=get_live_streams`, 'status:509'],
    ['three 302 redirects', m3u, 'redirect:hops=3'],
    ['a relative 301', m3u, 'redirect:status=301:relative=true'],
    ['two 307 redirects', `${panel}&action=get_live_streams`, 'redirect:hops=2:status=307'],
    ['a 308', guide, 'redirect:status=308'],
    ['a gzip-encoded guide', guide, 'gzip'],
    ['a raw gzip list', m3u, 'gzip:mode=raw'],
    ['a BOM and CRLF', m3u, 'bom,crlf'],
    ['invalid UTF-8', m3u, 'invalid-utf8'],
    ['broken M3U entries', m3u, 'malformed-m3u'],
    ['quirky JSON', `${panel}&action=get_live_streams`, 'json-quirks'],
    ['a body cut short', m3u, 'truncate:fraction=0.6'],
    ['a connection dropped before the answer', m3u, 'reset'],
    ['a connection dropped mid-body', guide, 'reset:after_bytes=2048'],
    ['slow headers', m3u, 'slow-headers:delay_ms=1500'],
  ];
  for (const [name, url, fault] of faults) cases.push({ name, url: withFault(url, fault) });
  return cases;
}

/**
 * The page's side, evaluated in the WebView (WebView 66: no `?.`, no arrow functions needed): one
 * fetch through the route, read as `providerTransport` reads it (`X-Lablo-Error`: no answer; the
 * status from `X-Lablo-Status`), resolving to a `RouteSeen` as JSON.
 */
export function routeProbe(route: string, request: RouteCase): string {
  return `(function(){
  var none = JSON.stringify(${JSON.stringify(NO_ANSWER)});
  return fetch(${JSON.stringify(route)} + encodeURIComponent(${JSON.stringify(request.url)}), { headers: ${JSON.stringify(request.headers ?? {})}, credentials: 'omit' }).then(function (res) {
    if (res.headers.get('x-lablo-error') !== null) return none;
    var status = Number(res.headers.get('x-lablo-status'));
    var finalUrl = res.headers.get('x-lablo-final-url') || '';
    return res.arrayBuffer().then(function (buffer) {
      var bytes = new Uint8Array(buffer), h = 0x811c9dc5;
      for (var i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
      return JSON.stringify({ error: false, status: status, finalUrl: finalUrl, bytes: bytes.length, hash: (h >>> 0).toString(16) });
    });
  }).catch(function () { return none; });
})()`;
}

/** The same request without the route (Node's fetch): what a TV's own fetch gets. */
export async function directSeen(request: RouteCase, fetchFn: typeof fetch = fetch): Promise<RouteSeen> {
  try {
    const res = await fetchFn(request.url, { headers: { ...request.headers }, redirect: 'follow' });
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { error: false, status: res.status, finalUrl: res.url, bytes: bytes.length, hash: fnvHex(bytes) };
  } catch {
    return NO_ANSWER;
  }
}

export interface RouteCheck {
  readonly name: string;
  readonly direct: RouteSeen;
  readonly routed: RouteSeen;
}

const describeSeen = (seen: RouteSeen): string => (seen.error ? 'no answer' : `${seen.status}, ${seen.bytes} bytes`);
/** An address as the WHATWG parser writes it (OkHttp and Node may spell the same one apart). */
const sameAddress = (a: string, b: string): boolean => {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return a === b;
  }
};

/** Why the route's answers differ from the direct ones (empty: they agree). */
export function routeFailures(checks: readonly RouteCheck[]): string[] {
  const failures: string[] = [];
  for (const { name, direct, routed } of checks) {
    const differs = direct.error !== routed.error || (!direct.error && (direct.status !== routed.status || direct.bytes !== routed.bytes || direct.hash !== routed.hash));
    if (differs) failures.push(`the route, ${name}: ${describeSeen(routed)}; a TV's fetch: ${describeSeen(direct)}`);
    else if (!direct.error && !sameAddress(direct.finalUrl, routed.finalUrl)) failures.push(`the route, ${name}: ended at ${routed.finalUrl}; a TV's fetch at ${direct.finalUrl}`);
  }
  return failures;
}

/**
 * Whether setup's lists and guide came through the route, from the app's process `pid` in
 * `adb logcat -v time` (read before the route checks, which ask the same addresses). The test copy,
 * a debug build, logs each request the route answers (`LabloNet`, `net GET <address>`); it would
 * also let the page fetch the mock itself (mixed content is allowed there), so only this log tells
 * the two apart.
 */
export function setupRouteFailures(logcat: string, pid: number, origin: string): string[] {
  const own = new RegExp(`/LabloNet\\(\\s*${pid}\\): net GET ${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`);
  const asked = logcat.split('\n').filter((line) => own.test(line));
  const failures: string[] = [];
  if (!asked.some((line) => line.includes('/player_api.php') || line.includes('/get.php'))) failures.push("setup's lists did not come through the network route");
  if (!asked.some((line) => line.includes('/xmltv.php'))) failures.push("setup's guide did not come through the network route");
  return failures;
}

/** Asks each case directly and through the route from the page the client drives (the app's own, so the route is same-origin). */
export async function runRouteChecks(client: CdpClient, route: string, cases: readonly RouteCase[], direct: (request: RouteCase) => Promise<RouteSeen> = directSeen): Promise<RouteCheck[]> {
  const checks: RouteCheck[] = [];
  for (const request of cases) {
    const straight = await direct(request);
    let routed = NO_ANSWER;
    try {
      const reply = await client.send<{ result?: { value?: unknown } }>('Runtime.evaluate', { expression: routeProbe(route, request), awaitPromise: true, returnByValue: true });
      const value = reply.result?.value;
      if (typeof value === 'string') routed = JSON.parse(value) as RouteSeen;
    } catch {
      // The page went away: no answer, which the comparison reports.
    }
    checks.push({ name: request.name, direct: straight, routed });
  }
  return checks;
}

/**
 * The player's walk (RELAY step 101e, PLAN-3 §101e): from the live screen, OK opens the channel in
 * full screen and the shell's Media3 player shows its pictures; DOWN zaps three times, and the
 * provider never holds more than one of the app's streams open at once (a zap stops the last stream
 * before it opens the next: providers count connections); then, with the mock's `provider-errors`
 * scenario, the digit 3 tunes channel 3, whose stream answers 404, and the error card names
 * PRV-HTTP-404 with nothing left open at the provider.
 */
export interface PlayerSeen {
  /** The full-screen player is on screen. */
  readonly open: boolean;
  readonly state: string;
  readonly failure: string;
  /** The place in the channel list of what it plays (`data-playing`: an index, not the channel's number). */
  readonly playing: string;
  readonly plays: number;
}

/** The full-screen player as the page shows it (PlayerScreen's `data-*`), as JSON. */
export const PLAYER_PROBE = `JSON.stringify((function(){var p=document.querySelector('[data-testid=player]');if(p===null)return{open:false,state:'',failure:'',playing:'',plays:0};return{open:true,state:p.getAttribute('data-state')||'',failure:p.getAttribute('data-failure')||'',playing:p.getAttribute('data-playing')||'',plays:Number(p.getAttribute('data-plays'))||0}})())`;

/** The remote's keys the player's walk presses, as DevTools key events (the app reads `KeyboardEvent.key`). */
export const PLAYER_KEYS = {
  ok: { key: 'Enter', keyCode: 13 },
  down: { key: 'ArrowDown', keyCode: 40 },
  three: { key: '3', keyCode: 51 },
} as const;

/** The channel the `provider-errors` scenario answers 404 (stream 103) and the code its card shows. */
export const FAILED_CHANNEL = '3';
export const FAILED_CODE = 'PRV-HTTP-404';
export const FAILED_SCENARIO = 'provider-errors';

/** The provider's open streams in the mock's `/__mock/connections` (open streams by account). */
export function openStreams(snapshot: unknown): number {
  if (snapshot === null || typeof snapshot !== 'object') throw new Error(`the mock's connections are not an object: ${JSON.stringify(snapshot)}`);
  let open = 0;
  for (const value of Object.values(snapshot)) if (typeof value === 'number') open += value;
  return open;
}

/** How many first frames the shell's player logged in process `pid` (`adb logcat -v time`, `LabloPlayer`; debug builds only). */
export function firstFrames(logcat: string, pid: number): number {
  const line = new RegExp(`/LabloPlayer\\(\\s*${pid}\\): first frame token=\\d+`);
  return logcat.split('\n').filter((entry) => line.test(entry)).length;
}

export interface PlayerIo {
  /** The provider's open streams now (`openStreams` of the mock's `/__mock/connections`). */
  readonly connections: () => Promise<number>;
  /** `firstFrames` of the app's process now. */
  readonly firstFrames: () => number;
  /** Switches the mock's scenario (null: none). */
  readonly scenario: (name: string | null) => Promise<void>;
  /** The device's screen as a PNG, and where a named one goes (`player`, `player-failed`). */
  readonly capture: () => Buffer;
  readonly save: (name: string, png: Buffer) => void;
}

export interface PlayerOptions {
  /** How long a load may take to its first frame, or to its error card. */
  readonly playTimeoutMs: number;
  /** How long the provider may take to see the failed channel's streams closed. */
  readonly closeTimeoutMs: number;
  readonly sampleMs: number;
  readonly zaps: number;
}

export interface PlayerStep {
  readonly label: string;
  readonly met: boolean;
  readonly seen: PlayerSeen | null;
  /** The first frames logged by the end of the step. */
  readonly frames: number;
  readonly ms: number;
}

export interface PlayerRun {
  readonly steps: readonly PlayerStep[];
  readonly planned: number;
  /** The most streams the provider had open at one sample, from before OK to the error card. */
  readonly mostOpen: number;
  readonly samples: number;
  /** The provider's open streams once the error card showed (null: the card never did). */
  readonly openAfterFailure: number | null;
  readonly screenshotError: string | null;
  readonly error: string | null;
}

/** Reads the provider's open streams every `everyMs` until stopped, keeping the most seen at once. */
export function sampleConnections(read: () => Promise<number>, everyMs: number): { stop: () => Promise<{ most: number; samples: number }> } {
  let running = true;
  let most = 0;
  let samples = 0;
  const loop = (async () => {
    while (running) {
      try {
        most = Math.max(most, await read());
        samples += 1;
      } catch {
        // A sample the mock didn't answer counts for nothing; `samples` shows it.
      }
      await delay(everyMs);
    }
  })();
  return {
    stop: async () => {
      running = false;
      await loop;
      return { most, samples };
    },
  };
}

/**
 * Polls the page until the player shows what `landed` asks and the shell has logged at least
 * `frames` first frames (read only once the page has landed: each read is an adb call).
 */
async function untilPlayer(client: CdpClient, io: PlayerIo, landed: (seen: PlayerSeen) => boolean, frames: number, timeoutMs: number): Promise<Omit<PlayerStep, 'label' | 'ms'>> {
  const deadline = Date.now() + timeoutMs;
  let seen: PlayerSeen | null = null;
  let count = 0;
  while (Date.now() < deadline) {
    seen = (await readProbe<PlayerSeen>(client, PLAYER_PROBE)) ?? seen;
    if (seen !== null && landed(seen)) {
      count = io.firstFrames();
      if (count >= frames) return { met: true, seen, frames: count };
    }
    await delay(100);
  }
  return { met: false, seen, frames: count };
}

/** Runs the player's walk in the page the client drives, on the live screen the setup walk ended on. */
export async function runPlayerChecks(client: CdpClient, io: PlayerIo, options: PlayerOptions): Promise<PlayerRun> {
  const steps: PlayerStep[] = [];
  const planned = options.zaps + 2;
  const sampler = sampleConnections(io.connections, options.sampleMs);
  let openAfterFailure: number | null = null;
  let screenshotError: string | null = null;
  let error: string | null = null;
  let scenarioOn = false;
  const shoot = (name: string): void => {
    try {
      const png = io.capture();
      if (!isPng(png)) throw new Error(`the device's screen came back as ${png.length} bytes that are not a PNG`);
      io.save(name, png);
    } catch (failure) {
      screenshotError ??= failure instanceof Error ? failure.message : String(failure);
    }
  };
  const step = async (label: string, keys: ReadonlyArray<{ key: string; keyCode: number }>, landed: (seen: PlayerSeen) => boolean, frames: number): Promise<PlayerStep> => {
    const at = Date.now();
    for (const key of keys) await pressKey(client, key);
    const landedAs = await untilPlayer(client, io, landed, frames, options.playTimeoutMs);
    const done = { label, ...landedAs, ms: Date.now() - at };
    steps.push(done);
    return done;
  };
  try {
    // OK takes the preview over (no new load when it already played), so any first frame counts here.
    let last = await step('OK opens the channel in full screen', [PLAYER_KEYS.ok], (seen) => seen.open && seen.state === 'playing', 1);
    if (last.met) shoot('player');
    for (let zap = 1; last.met && last.seen !== null && zap <= options.zaps; zap += 1) {
      const before = last.seen;
      last = await step(`DOWN zaps (${zap} of ${options.zaps})`, [PLAYER_KEYS.down], (seen) => seen.open && seen.state === 'playing' && seen.plays > before.plays && seen.playing !== before.playing, last.frames + 1);
    }
    if (last.met && last.seen !== null) {
      const before = last.seen;
      await io.scenario(FAILED_SCENARIO);
      scenarioOn = true;
      last = await step(`the digit ${FAILED_CHANNEL} tunes a channel that answers 404`, [PLAYER_KEYS.three], (seen) => seen.open && seen.plays > before.plays && seen.state === 'failed' && seen.failure === FAILED_CODE, 0);
      if (last.met) {
        shoot('player-failed');
        const deadline = Date.now() + options.closeTimeoutMs;
        do {
          openAfterFailure = await io.connections();
          if (openAfterFailure === 0) break;
          await delay(100);
        } while (Date.now() < deadline);
      }
    }
  } catch (failure) {
    error = failure instanceof Error ? failure.message : String(failure);
  }
  const sampled = await sampler.stop();
  if (scenarioOn) {
    try {
      await io.scenario(null);
    } catch (failure) {
      error ??= `switching the mock's scenario off: ${failure instanceof Error ? failure.message : String(failure)}`;
    }
  }
  return { steps, planned, mostOpen: sampled.most, samples: sampled.samples, openAfterFailure, screenshotError, error };
}

const describePlayer = (step: PlayerStep): string => {
  const seen = step.seen;
  if (seen === null) return 'no page';
  if (!seen.open) return 'no full-screen player';
  return `play ${seen.plays} (list place ${seen.playing || '?'}) ${seen.state || 'with no state'}${seen.failure === '' ? '' : ` (${seen.failure})`}, ${step.frames} first frame(s) logged`;
};

/** Why the player's walk failed (empty: it passed). */
export function playerFailures(run: PlayerRun): string[] {
  const failures: string[] = [];
  const missed = run.steps.find((step) => !step.met);
  if (missed !== undefined) failures.push(`the player, "${missed.label}" did not land: saw ${describePlayer(missed)}`);
  else if (run.steps.length < run.planned) failures.push(`the player's walk stopped after ${run.steps.length} of ${run.planned} steps`);
  if (run.samples === 0) failures.push("the mock's open streams were never read");
  else if (run.mostOpen === 0 && run.steps.some((step) => step.met)) failures.push('the provider never had a stream open while the player played: the count proves nothing');
  if (run.mostOpen > 1) failures.push(`the provider had ${run.mostOpen} of the app's streams open at once while the player zapped; a zap closes the last first`);
  if (run.openAfterFailure !== null && run.openAfterFailure !== 0) failures.push(`the provider still had ${run.openAfterFailure} stream(s) open after the error card`);
  if (run.error !== null) failures.push(`the player's walk: ${run.error}`);
  if (run.screenshotError !== null) failures.push(`a player screenshot failed: ${run.screenshotError}`);
  return failures;
}

/**
 * The shell's player beyond a channel (RELAY step 101f part 4), once the player's walk passed, on
 * its error card: the digit 2 plays channel 2 and the shell's stats move; HOME closes its stream at
 * the provider and the launcher's intent opens it again with a new first frame; then film 206
 * (`multi-audio`, the third tile of Movies): its English SRT track's cues reach the page's overlay,
 * its PGS track's the shell draws (`picture cues n=1`; the menu's style rows show under the SRT
 * only, step 101f2); its AC3, E-AC3 and MP2 tracks, picked in the audio menu, play through
 * FFmpeg's decoders (`audio decoder ffmpeg…-ac3`, step 101g: the API 28 image has no Dolby or MP2
 * decoder of its own) with the stats naming the sound and the clock moving; and the info bar's
 * Picture button gives the shell each fit (`fit cover`, `fill`, `fill`, `contain`: Zoom, Stretch,
 * 4:3, Fit again, as it was). The shell's log is a debug build's.
 */
export const SHELL_PLAYER_KEYS = {
  ...PLAYER_KEYS,
  two: { key: '2', keyCode: 50 },
  up: { key: 'ArrowUp', keyCode: 38 },
  left: { key: 'ArrowLeft', keyCode: 37 },
  right: { key: 'ArrowRight', keyCode: 39 },
  back: { key: 'Escape', keyCode: 27 },
  subtitles: { key: 'ClosedCaptionToggle', keyCode: 0 },
  audio: { key: 'MediaAudioTrack', keyCode: 0 },
} as const;

/** Where the focus is: the screen, its zone and the index (`live/header/1`, `player/actions/2`). */
export const FOCUS_PROBE = `JSON.stringify((function(){var r=document.querySelector('#app > [data-screen]');return r===null?null:r.getAttribute('data-screen')+'/'+r.getAttribute('data-zone')+'/'+r.getAttribute('data-index')})())`;
/** The shell's stats (`playerStats`), as it answers them. */
export const STATS_PROBE = `JSON.stringify((function(){try{return LabloShell.playerStats()}catch(e){return null}})())`;
/** Movies' tile titles. */
export const TILES_PROBE = `JSON.stringify((function(){var t=document.querySelectorAll('[data-testid=movies-grid] .z-tile__title');var out=[];for(var i=0;i<t.length;i++)out.push(t[i].textContent||'');return out})())`;
/** The subtitle menu's rows (null: closed), Off first. */
export const TEXT_MENU_PROBE = `JSON.stringify((function(){var l=document.querySelector('[data-testid=tracks-text-list]');if(l===null)return null;var out=[];var items=l.querySelectorAll('[data-testid^=tracks-text-]');for(var i=0;i<items.length;i++){var e=items[i];out.push({text:(e.textContent||'').replace(/[\\u2066-\\u2069]/g,''),selected:e.getAttribute('data-selected')==='true'})}return out})())`;
/** The overlay's cues on screen now. */
export const CUES_PROBE = `JSON.stringify((function(){var c=document.querySelectorAll('[data-testid=subtitle-cue]');var out=[];for(var i=0;i<c.length;i++)out.push((c[i].textContent||'').replace(/[\\u2066-\\u2069]/g,''));return out})())`;
/** The audio menu's rows on screen (null: closed), each with its place in the whole list (the list shows five from `data-top`). */
export const AUDIO_MENU_PROBE = `JSON.stringify((function(){var l=document.querySelector('[data-testid=tracks-audio-list]');if(l===null)return null;var top=Number(l.getAttribute('data-top'))||0;var out=[];var items=l.querySelectorAll('[data-testid^=tracks-audio-]');for(var i=0;i<items.length;i++){var e=items[i];out.push({index:top+i,text:(e.textContent||'').replace(/[\\u2066-\\u2069]/g,''),selected:e.getAttribute('data-selected')==='true'})}return out})())`;
/** The shell's clock (`playerPosition`), in ms. */
export const POSITION_PROBE = `JSON.stringify((function(){try{return LabloShell.playerPosition()}catch(e){return null}})())`;
/** Whether the track menu shows its style rows (Size, Timing). */
export const STYLE_PROBE = `JSON.stringify(document.querySelector('[data-testid=tracks-style]')!==null)`;
/** Whether the info bar's Picture button has the focus (null: not on screen). */
export const PICTURE_BUTTON_PROBE = `JSON.stringify((function(){var b=document.querySelector('[data-testid=player-picture]');return b===null?null:b.className.indexOf('is-focused')!==-1})())`;

/** Film 206's tile (its name has this word) and its subtitle rows, by their labels. */
export const FILM_WORD = 'اختبار';
export const FILM_TILE = 2;
export const srtRow = (text: string): boolean => text.indexOf('English') !== -1 && text.indexOf('PGS') === -1 && text.indexOf('DVB') === -1;
export const pgsRow = (text: string): boolean => text.indexOf('PGS') !== -1;
/** The fits the Picture button gives from Fit: Zoom, Stretch, 4:3 (a stretch too), and Fit again. */
export const FIT_CYCLE = ['cover', 'fill', 'fill', 'contain'] as const;

export interface MenuRow {
  readonly text: string;
  readonly selected: boolean;
}

/** The shell's stats as the page reads them, the figures the walk checks. */
interface StatsSeen {
  readonly width: number;
  readonly height: number;
  readonly videoCodec: string;
  readonly audioCodec: string;
  readonly decodedFrames: number | null;
}

/** Why two readings of the shell's stats, a second apart on a playing channel, are wrong (null: they are right). */
export function statsWrong(first: string | null, second: string | null): string | null {
  const read = (value: string | null): StatsSeen | null => {
    try {
      return value === null ? null : (JSON.parse(value) as StatsSeen);
    } catch {
      return null;
    }
  };
  const a = read(first);
  const b = read(second);
  if (a === null || b === null) return `the shell answered no stats (${String(first)}, ${String(second)})`;
  if (!(b.width > 0 && b.height > 0)) return `no picture size (${b.width} × ${b.height})`;
  if (b.videoCodec === '' || b.audioCodec === '') return `a codec unnamed (video "${b.videoCodec}", sound "${b.audioCodec}")`;
  if (a.decodedFrames === null || b.decodedFrames === null || b.decodedFrames <= a.decodedFrames) return `the frames shown did not grow (${String(a.decodedFrames)} → ${String(b.decodedFrames)})`;
  return null;
}

/** The fits the shell logged (`fit <fit>`), in order. */
export function fitsLogged(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const fit = / fit (\w+)$/.exec(line.trim());
    if (fit !== null) out.push(fit[1]!);
  }
  return out;
}

/**
 * Film 206's sounds FFmpeg plays (step 101g): the audio menu's row by its label's end, FFmpeg's
 * decoder name's end (Media3 asks its MPEG audio decoder, `mp3`, for layer 2 too) and the stats' name.
 */
export const FFMPEG_SOUNDS = [
  { row: '(AC3)', decoder: 'ac3', codec: 'AC3' },
  { row: '(E-AC3)', decoder: 'eac3', codec: 'EAC3' },
  { row: '(MP2)', decoder: 'mp3', codec: 'MP2' },
] as const;
export type FfmpegSound = (typeof FFMPEG_SOUNDS)[number];
/** How long each sound plays, and the least its clock must move in that time. */
export const SOUND_PLAY_MS = 2_000;

/** The sound decoders the shell logged (`audio decoder <name>`), in order. */
export function decodersLogged(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const named = / audio decoder (\S+)$/.exec(line.trim());
    if (named !== null) out.push(named[1]!);
  }
  return out;
}

/** Whether `name` is FFmpeg's decoder for `sound` (`ffmpegLavc61.19.101-eac3`: Media3 names it by libavcodec's version). */
export const ffmpegFor = (name: string, sound: FfmpegSound): boolean => name.indexOf('ffmpeg') === 0 && name.slice(-(sound.decoder.length + 1)) === `-${sound.decoder}`;

/** What the walk saw after picking a sound: the decoders logged since, the stats' sound, the clock before and after its play, the page. */
export interface SoundSeen {
  readonly decoders: readonly string[];
  readonly audioCodec: string;
  readonly fromMs: number | null;
  readonly toMs: number | null;
  readonly player: PlayerSeen | null;
}

/** Why a sound did not play through FFmpeg (null: it did). */
export function soundWrong(sound: FfmpegSound, seen: SoundSeen, playMs = SOUND_PLAY_MS): string | null {
  const head = `${sound.codec}:`;
  if (!seen.decoders.some((name) => ffmpegFor(name, sound))) return `${head} no FFmpeg decoder logged (${seen.decoders.join(', ') || 'none'})`;
  if (seen.audioCodec !== sound.codec) return `${head} the stats name the sound "${seen.audioCodec}"`;
  if (seen.player === null || seen.player.state !== 'playing') return `${head} the page shows ${JSON.stringify(seen.player)}`;
  if (seen.fromMs === null || seen.toMs === null || seen.toMs - seen.fromMs < playMs / 2) return `${head} the clock went from ${String(seen.fromMs)} to ${String(seen.toMs)} ms in ${playMs} ms`;
  return null;
}

/** The stats' sound name (`AC3`), '' when the stats aren't there. */
export function statsAudio(value: string | null): string {
  try {
    return value === null ? '' : String((JSON.parse(value) as { audioCodec?: unknown }).audioCodec ?? '');
  } catch {
    return '';
  }
}

export interface AudioRow extends MenuRow {
  /** Its place in the whole list. */
  readonly index: number;
}

/** How many of the shell's log lines hold `part` (`picture cues n=1`, `stopped seq=`). */
export const linesWith = (lines: readonly string[], part: string): number => lines.filter((line) => line.trim().indexOf(part) !== -1).length;

export interface ShellPlayerIo extends Pick<PlayerIo, 'connections' | 'capture' | 'save'> {
  /** The shell's player log in the app's process (`LabloPlayer`), one line each. */
  readonly playerLog: () => string[];
  /** The remote's HOME (the app goes to the background). */
  readonly home: () => void;
  /** The launcher's intent again (the activity comes back; `singleTask`). */
  readonly launch: () => void;
}

export interface ShellCheck {
  readonly label: string;
  readonly met: boolean;
  /** What the walk saw when it didn't. */
  readonly detail: string;
  readonly ms: number;
}

export interface ShellPlayerRun {
  readonly checks: readonly ShellCheck[];
  readonly planned: number;
  readonly error: string | null;
}

/** The checks `runShellPlayerChecks` makes, in order. */
export const SHELL_PLAYER_CHECKS = [
  'the digit 2 plays channel 2, and the shell gives its stats',
  'HOME closes the stream at the provider',
  'back in the app, the stream opens again with a new first frame',
  "film 206's English SRT cues reach the page, and the menu styles them",
  "film 206's PGS cues are drawn by the shell, and the menu has no style for them",
  "film 206's AC3, E-AC3 and MP2 play through FFmpeg",
  'the Picture button gives the shell each fit',
] as const;

/** Polls `read` until `ok` says yes or `ms` go by; the last reading either way. */
export async function pollUntil<T>(read: () => Promise<T> | T, ok: (value: T) => boolean, ms: number): Promise<{ met: boolean; last: T }> {
  const deadline = Date.now() + ms;
  let last = await read();
  while (!ok(last) && Date.now() < deadline) {
    await delay(150);
    last = await read();
  }
  return { met: ok(last), last };
}

/** Runs `runShellPlayerChecks`' checks in the page the client drives, from the player's error card. */
export async function runShellPlayerChecks(client: CdpClient, io: ShellPlayerIo, options: { readonly timeoutMs: number; readonly soundMs?: number }): Promise<ShellPlayerRun> {
  const checks: ShellCheck[] = [];
  const keys = SHELL_PLAYER_KEYS;
  const wait = options.timeoutMs;
  const player = (): Promise<PlayerSeen | null> => readProbe<PlayerSeen>(client, PLAYER_PROBE);
  const focus = async (): Promise<string> => (await readProbe<string | null>(client, FOCUS_PROBE)) ?? '';
  const frames = (): number => linesWith(io.playerLog(), 'first frame token=');
  const check = (label: string, at: number, met: boolean, detail: string): boolean => {
    checks.push({ label, met, detail: met ? '' : detail, ms: Date.now() - at });
    return met;
  };
  const press = async (key: { key: string; keyCode: number }, times = 1): Promise<void> => {
    for (let i = 0; i < times; i++) {
      await pressKey(client, key);
      await delay(300);
    }
  };
  /**
   * Opens the subtitle menu, picks the row `want` names, and with `style` waits for the menu to
   * show its style rows or not (step 101f2), then closes it; null when all of it went so.
   */
  const pickSubtitles = async (want: (text: string, index: number) => boolean, style?: boolean): Promise<string | null> => {
    await pressKey(client, keys.subtitles);
    const menu = await pollUntil(() => readProbe<MenuRow[] | null>(client, TEXT_MENU_PROBE), (rows) => rows !== null && rows.length >= 2, wait);
    const rows = menu.last ?? [];
    const target = rows.findIndex((row, index) => want(row.text, index));
    if (target < 0) return `no such row in the subtitle menu (${rows.map((row) => row.text).join(', ') || 'closed'})`;
    const from = Number((await focus()).split('/')[2] ?? '0');
    await press(target > from ? keys.down : keys.up, Math.abs(target - from));
    await pressKey(client, keys.ok);
    const picked = await pollUntil(() => readProbe<MenuRow[] | null>(client, TEXT_MENU_PROBE), (now) => now?.[target]?.selected === true, wait);
    const styled = style === undefined ? null : await pollUntil(() => readProbe<boolean>(client, STYLE_PROBE), (shows) => shows === style, wait);
    await pressKey(client, keys.subtitles);
    // A menu left open takes the next keys (PR #105's CI: the Picture button's walk then pressed OK on "Off").
    const closed = await pollUntil(() => readProbe<MenuRow[] | null>(client, TEXT_MENU_PROBE), (now) => now === null, wait);
    if (!picked.met) return `row ${target} never showed as picked`;
    if (styled !== null && !styled.met) return `the menu ${style === true ? 'showed no' : 'still showed its'} style rows under row ${target}`;
    return closed.met ? null : `the subtitle key did not close the menu after row ${target} (focus ${await focus()})`;
  };
  const audioRows = async (): Promise<AudioRow[] | null> => readProbe<AudioRow[] | null>(client, AUDIO_MENU_PROBE);
  /** Opens the audio menu, picks the row `want` names (Down shows the rows below the five), and closes it; null when all of it went so. */
  const pickAudio = async (want: (text: string) => boolean): Promise<string | null> => {
    await pressKey(client, keys.audio);
    let rows = (await pollUntil(audioRows, (now) => now !== null && now.length >= 2, wait)).last ?? [];
    let target = rows.find((row) => want(row.text))?.index ?? -1;
    for (let i = 0; i < 8 && target < 0 && rows.length > 0; i++) {
      await press(keys.down);
      rows = (await audioRows()) ?? [];
      target = rows.find((row) => want(row.text))?.index ?? -1;
    }
    if (target < 0) return `no such row in the audio menu (${rows.map((row) => row.text).join(', ') || 'closed'})`;
    const from = Number((await focus()).split('/')[2] ?? '0');
    await press(target > from ? keys.down : keys.up, Math.abs(target - from));
    await pressKey(client, keys.ok);
    const picked = await pollUntil(audioRows, (now) => (now ?? []).some((row) => row.index === target && row.selected), wait);
    await pressKey(client, keys.audio);
    const closed = await pollUntil(audioRows, (now) => now === null, wait);
    if (!picked.met) return `audio row ${target} never showed as picked`;
    return closed.met ? null : `the audio key did not close the menu after row ${target} (focus ${await focus()})`;
  };
  /** Picks `sound` and lets it play: why it did not play through FFmpeg, or null. */
  const playSound = async (sound: FfmpegSound): Promise<string | null> => {
    const before = decodersLogged(io.playerLog()).length;
    const picked = await pickAudio((text) => text.indexOf(sound.row) !== -1);
    if (picked !== null) return `${sound.codec}: ${picked}`;
    const decoders = await pollUntil(() => decodersLogged(io.playerLog()).slice(before), (names) => names.some((name) => ffmpegFor(name, sound)), wait);
    const named = await pollUntil(() => readProbe<string | null>(client, STATS_PROBE), (value) => statsAudio(value) === sound.codec, wait);
    await pollUntil(player, (seen) => seen !== null && seen.state === 'playing', wait);
    const fromMs = await readProbe<number | null>(client, POSITION_PROBE);
    const playMs = options.soundMs ?? SOUND_PLAY_MS;
    await delay(playMs);
    const toMs = await readProbe<number | null>(client, POSITION_PROBE);
    return soundWrong(sound, { decoders: decoders.last, audioCodec: statsAudio(named.last), fromMs, toMs, player: await player() }, playMs);
  };
  try {
    // Channel 2 plays, and the shell's figures move.
    let at = Date.now();
    const before = (await player())?.plays ?? 0;
    const framesBefore = frames();
    await pressKey(client, keys.two);
    const tuned = await pollUntil(player, (seen) => seen !== null && seen.state === 'playing' && seen.plays > before, wait);
    const framed = await pollUntil(frames, (count) => count > framesBefore, wait);
    let wrong: string | null = `the page shows ${JSON.stringify(tuned.last)}, ${framed.last - framesBefore} new first frame(s) logged`;
    if (tuned.met && framed.met) {
      const first = await readProbe<string | null>(client, STATS_PROBE);
      await delay(1_000);
      wrong = statsWrong(first, await readProbe<string | null>(client, STATS_PROBE));
    }
    if (!check(SHELL_PLAYER_CHECKS[0], at, wrong === null, wrong ?? '')) return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    // HOME: the shell releases the player, and the provider sees no stream.
    at = Date.now();
    const stopsBefore = linesWith(io.playerLog(), 'stopped seq=');
    io.home();
    const stopped = await pollUntil(() => linesWith(io.playerLog(), 'stopped seq='), (count) => count > stopsBefore, wait);
    const closed = await pollUntil(io.connections, (open) => open === 0, wait);
    if (!check(SHELL_PLAYER_CHECKS[1], at, stopped.met && closed.met, `${stopped.last - stopsBefore} stop(s) logged, ${closed.last} stream(s) open at the provider`)) return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    // Back: the same channel opens again (the controller waits for its new first frame).
    at = Date.now();
    const backFrom = frames();
    io.launch();
    const reopened = await pollUntil(frames, (count) => count > backFrom, wait);
    const playing = await pollUntil(player, (seen) => seen !== null && seen.state === 'playing', wait);
    const open = await io.connections();
    if (!check(SHELL_PLAYER_CHECKS[2], at, reopened.met && playing.met && open === 1, `${reopened.last - backFrom} new first frame(s), the page shows ${JSON.stringify(playing.last)}, ${open} stream(s) open`)) return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    // To Movies' third tile, film 206, and play it.
    at = Date.now();
    for (let i = 0; i < 6 && !(await focus()).startsWith('live/'); i++) await press(keys.back);
    for (let i = 0; i < 25 && !(await focus()).startsWith('live/header/'); i++) await press(keys.up);
    let place = await focus();
    for (let i = 0; i < 4 && place.startsWith('live/header/') && place !== 'live/header/1'; i++) {
      await press(place < 'live/header/1' ? keys.right : keys.left);
      place = await focus();
    }
    await pressKey(client, keys.ok);
    const grid = await pollUntil(() => readProbe<string[]>(client, TILES_PROBE), (titles) => (titles?.[FILM_TILE] ?? '').indexOf(FILM_WORD) !== -1, wait);
    await press(keys.right, FILM_TILE);
    const onFilm = await focus();
    await pressKey(client, keys.ok);
    const page = await pollUntil(focus, (f) => f === 'movie/actions/0', wait);
    await delay(500);
    await pressKey(client, keys.ok);
    const film = await pollUntil(player, (seen) => seen !== null && seen.open && seen.state === 'playing', wait);
    if (!grid.met || onFilm !== `movies/grid/${FILM_TILE}` || !page.met || !film.met) {
      check(SHELL_PLAYER_CHECKS[3], at, false, `film 206 did not play: the header ${place}, the tiles ${JSON.stringify(grid.last)}, on ${onFilm}, then ${page.last}, the page shows ${JSON.stringify(film.last)}`);
      return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    }
    // Its English SRT: the cues come up to the page's overlay.
    const srt = await pickSubtitles(srtRow, true);
    const cue = srt === null ? await pollUntil(() => readProbe<string[]>(client, CUES_PROBE), (cues) => (cues ?? []).some((text) => text.indexOf('English') !== -1), wait) : null;
    if (cue?.met === true) io.save('subtitle', io.capture());
    if (!check(SHELL_PLAYER_CHECKS[3], at, cue?.met === true, srt ?? `no English cue on screen (${JSON.stringify(cue?.last)})`)) return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    // Its PGS track: the shell draws the pictures, and says so.
    at = Date.now();
    const shownBefore = linesWith(io.playerLog(), 'picture cues n=1');
    const pgs = await pickSubtitles(pgsRow, false);
    // (No screen: the info bar covers the picture's lower part, and the picture cue with it.)
    const drawn = pgs === null ? await pollUntil(() => linesWith(io.playerLog(), 'picture cues n=1'), (count) => count > shownBefore, wait) : null;
    // Subtitles off again (the menu's first row), as a fresh install has them.
    const off = await pickSubtitles((_text, index) => index === 0);
    if (!check(SHELL_PLAYER_CHECKS[4], at, drawn?.met === true && off === null, pgs ?? off ?? 'the shell logged no picture cue')) return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    // Its AC3, E-AC3 and MP2: FFmpeg decodes each, and the clock (the sound's) moves on.
    at = Date.now();
    let unheard: string | null = null;
    for (const sound of FFMPEG_SOUNDS) {
      unheard = await playSound(sound);
      if (unheard !== null) break;
    }
    if (!check(SHELL_PLAYER_CHECKS[5], at, unheard === null, unheard ?? '')) return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    // The Picture button: each of its four presses gives the shell a fit, the last Fit again.
    at = Date.now();
    const trail: string[] = [];
    for (let i = 0; i < 10 && (await readProbe<boolean | null>(client, PICTURE_BUTTON_PROBE)) !== true; i++) {
      const f = await focus();
      trail.push(f);
      const button = /^player\/actions\/(\d+)$/.exec(f);
      if (button !== null) await press(Number(button[1]) < 2 ? keys.right : keys.left);
      else await press(f.startsWith('player/') ? keys.down : keys.ok);
    }
    // No OK presses away from the button: say where the focus went instead.
    if ((await readProbe<boolean | null>(client, PICTURE_BUTTON_PROBE)) !== true) {
      check(SHELL_PLAYER_CHECKS[6], at, false, `the Picture button never had the focus (focus ${trail.join(' → ')} → ${await focus()})`);
      return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
    }
    const fitsBefore = fitsLogged(io.playerLog()).length;
    for (let i = 0; i < FIT_CYCLE.length; i++) {
      await pressKey(client, keys.ok);
      await pollUntil(() => fitsLogged(io.playerLog()).length, (count) => count > fitsBefore + i, wait);
    }
    const fits = fitsLogged(io.playerLog()).slice(fitsBefore);
    check(SHELL_PLAYER_CHECKS[6], at, fits.join(' ') === FIT_CYCLE.join(' '), `the shell logged ${fits.length === 0 ? 'no fit' : fits.join(', ')}`);
  } catch (failure) {
    return { checks, planned: SHELL_PLAYER_CHECKS.length, error: failure instanceof Error ? failure.message : String(failure) };
  }
  return { checks, planned: SHELL_PLAYER_CHECKS.length, error: null };
}

/** Why the shell player's walk failed (empty: it passed). */
export function shellPlayerFailures(run: ShellPlayerRun): string[] {
  const failures: string[] = [];
  const missed = run.checks.find((check) => !check.met);
  if (missed !== undefined) failures.push(`the shell's player, "${missed.label}": ${missed.detail}`);
  else if (run.checks.length < run.planned) failures.push(`the shell player's walk stopped after ${run.checks.length} of ${run.planned} checks`);
  if (run.error !== null) failures.push(`the shell player's walk: ${run.error}`);
  return failures;
}
