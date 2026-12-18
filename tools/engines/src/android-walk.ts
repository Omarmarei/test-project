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
