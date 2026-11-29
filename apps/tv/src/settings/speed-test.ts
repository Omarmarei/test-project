/**
 * The connection speed test's measurement (RELAY step 64a, PLAN-2 §6.12): Settings › "Check the
 * connection" downloads Lablo's speed test file (the signed config's `speedTest`: an https link on
 * Lablo's storage and its size) and reads the speed. Nothing is sent: the result stays on the page.
 *
 * - **One XHR GET** as a blob: the bytes stay out of the page's heap, the code reads only
 *   `loaded` (the XHR path the subtitle loader already runs on the TVs). The link gets `t=` the
 *   time, so the TV's own HTTP cache never answers (the CDN's cache key ignores the query).
 * - **It ends** at the load, at the file's size, at `SPEED_LIMIT_MS` (then `abort()`), or at
 *   `cancel()` (the page closing). A status outside 2xx at the headers, a network error
 *   (offline, DNS, CORS), or no byte by the end is a failure.
 * - **The speed** runs from the first progress sample to the last, so the connection's set-up and
 *   the server's first answer stay out. A window under `SPEED_MIN_WINDOW_MS` (a fast link finishing
 *   the file at once) takes the bytes over the whole time from the send.
 * - **No progress callback:** the page's bar runs over the 8 s in CSS (step 64b), so nothing
 *   repaints during the download.
 *
 * Main-safe as the settings are (settings.js).
 */

/** The test's longest run. */
export const SPEED_LIMIT_MS = 8000;
/** A shorter window between the first and last samples takes the whole time from the send. */
export const SPEED_MIN_WINDOW_MS = 500;

/**
 * The verdict's floors in Mbit/s. Sources (read 2026-11-29): Netflix help, node 306 (720p "3 Mbps
 * or higher", 1080p "5 Mbps or higher", 4K "15 Mbps or higher"); YouTube help, answer 78358 ("HD
 * 1080p | 5 Mbps", "4K UHD | 20 Mbps"). Lablo asks more for HD and 4K: a provider's channel is one
 * fixed bitrate (no ladder to step down to), it is live (a few seconds of buffer), and the test
 * measures one connection to Lablo's storage, not to the provider's server. SD's is Netflix's 720p.
 */
export const SPEED_UHD_MBPS = 25;
export const SPEED_HD_MBPS = 10;
export const SPEED_SD_MBPS = 3;

/** What the speed is enough for: 4K, HD (1080p), SD, or too slow for smooth video. */
export type SpeedVerdict = 'uhd' | 'hd' | 'sd' | 'slow';

/** The config's file (the policy's `speedTest`). */
export interface SpeedFile {
  readonly url: string;
  /** Its size: the most the test downloads. */
  readonly bytes: number;
}

/** The test's result: the speed in Mbit/s, or why there is none (`status`: the HTTP status, else 0). */
export type SpeedResult = { readonly state: 'measured'; readonly mbps: number } | { readonly state: 'failed'; readonly why: 'status' | 'network' | 'no-data'; readonly status: number };

/** The parts of `XMLHttpRequest` the test uses (tests pass a fake). */
export interface SpeedXhr {
  readonly readyState: number;
  readonly status: number;
  responseType: XMLHttpRequestResponseType;
  onreadystatechange: (() => void) | null;
  onprogress: ((event: { readonly loaded: number }) => void) | null;
  onload: ((event: { readonly loaded: number }) => void) | null;
  onerror: (() => void) | null;
  open(method: string, url: string, async: boolean): void;
  send(): void;
  abort(): void;
}

export interface SpeedOptions {
  readonly createXhr?: () => SpeedXhr;
  /** The clock for the samples (default `performance.now`: a TV's clock may be set mid-test). */
  readonly now?: () => number;
}

export interface SpeedRun {
  /** The result; `null` once cancelled. */
  readonly result: Promise<SpeedResult | null>;
  /** Stops the test (the page closing). */
  cancel(): void;
}

const HEADERS_RECEIVED = 2;

/** What `mbps` is enough for. */
export function speedVerdict(mbps: number): SpeedVerdict {
  if (mbps >= SPEED_UHD_MBPS) return 'uhd';
  if (mbps >= SPEED_HD_MBPS) return 'hd';
  return mbps >= SPEED_SD_MBPS ? 'sd' : 'slow';
}

/** The file's link with `t=` the time added: the TV's own HTTP cache never answers. */
export function speedUrl(url: string, time: number): string {
  return `${url}${url.indexOf('?') === -1 ? '?' : '&'}t=${time}`;
}

interface Sample {
  readonly at: number;
  readonly loaded: number;
}

/** Downloads `file` for at most `SPEED_LIMIT_MS` and reads the speed. */
export function measureSpeed(file: SpeedFile, options: SpeedOptions = {}): SpeedRun {
  const xhr = options.createXhr === undefined ? (new XMLHttpRequest() as SpeedXhr) : options.createXhr();
  const now = options.now ?? (() => performance.now());
  let finish: (result: SpeedResult | null) => void = () => undefined;
  const result = new Promise<SpeedResult | null>((resolve) => {
    finish = resolve;
  });
  const sent = now();
  let first: Sample | null = null;
  let last: Sample = { at: sent, loaded: 0 };
  let settled = false;

  const end = (outcome: SpeedResult | null): void => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    xhr.abort();
    finish(outcome);
  };

  const measured = (): SpeedResult => {
    if (first === null) return { state: 'failed', why: 'no-data', status: 0 };
    const window = last.at - first.at;
    const mbps = window >= SPEED_MIN_WINDOW_MS ? ((last.loaded - first.loaded) * 8) / (window * 1000) : (last.loaded * 8) / (Math.max(1, last.at - sent) * 1000);
    return { state: 'measured', mbps };
  };

  const sample = (loaded: number): void => {
    if (loaded <= 0) return;
    last = { at: now(), loaded };
    if (first === null) first = last;
    if (loaded >= file.bytes) end(measured());
  };

  const timer = setTimeout(() => end(measured()), SPEED_LIMIT_MS);
  xhr.open('GET', speedUrl(file.url, Date.now()), true);
  xhr.responseType = 'blob';
  xhr.onreadystatechange = () => {
    const status = xhr.status;
    if (xhr.readyState === HEADERS_RECEIVED && (status < 200 || status > 299)) end({ state: 'failed', why: 'status', status });
  };
  xhr.onprogress = (event) => sample(event.loaded);
  xhr.onload = (event) => {
    sample(event.loaded);
    end(measured());
  };
  xhr.onerror = () => end({ state: 'failed', why: 'network', status: 0 });
  xhr.send();
  return { result, cancel: () => end(null) };
}
