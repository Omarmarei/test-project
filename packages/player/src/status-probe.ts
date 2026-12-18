/**
 * The status probe: what the provider answers for a stream's URL, without downloading it.
 *
 * - **The probe:** an XHR GET that follows the redirects and is aborted as soon as the final
 *   answer's headers come (`readyState` 2), so no body is downloaded and the connection closes
 *   again; `responseURL` is the final URL (the lab's S4 `redirect-probe` row, step 15c2).
 * - **No answer** (a network error, the timeout, status 0, an XHR that can't be made) is `null`.
 *
 * Tizen's redirect probe (`@lablo/platform-tizen`, step 19) asks it before AVPlay opens a URL.
 * The controller's status check (`createStatusCheck`, RELAY step 42b) asks it after a failure
 * that hides the answer: AVPlay reports a 404 as a failed connection (or keeps asking for a
 * playlist until the open timeout), and a `<video>` as a network error or an unsupported source.
 */

import { NET_ROUTE, providerUrl, routedAnswer } from '@lablo/core';

/** The slice of `XMLHttpRequest` the probe uses (tests pass a fake). */
export interface ProbeXhr {
  readonly readyState: number;
  readonly status: number;
  readonly responseURL: string;
  timeout: number;
  onreadystatechange: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
  open(method: string, url: string, async: boolean): void;
  send(): void;
  abort(): void;
  /** Read only through Android's route (the TVs' fakes leave it out). */
  getResponseHeader?(name: string): string | null;
}

/** Where the URL ends up and the final answer's status. */
export interface ProbeAnswer {
  readonly finalUrl: string;
  readonly status: number;
}

/** `XMLHttpRequest.HEADERS_RECEIVED`. */
const HEADERS_RECEIVED = 2;

/** Headers usually come in well under a second; a three-302 chain took up to 4.1 s to play on the LG TV (S5). */
export const PROBE_TIMEOUT_MS = 5000;

/** The final answer for `url`, or `null` without one. */
export function probeUrl(url: string, xhr: ProbeXhr, timeoutMs: number): Promise<ProbeAnswer | null> {
  return new Promise((resolve) => {
    // Answers once: the handlers go, so the abort and anything after it find none.
    const end = (answer: ProbeAnswer | null): void => {
      xhr.onreadystatechange = null;
      xhr.onerror = null;
      xhr.ontimeout = null;
      resolve(answer);
    };
    xhr.onreadystatechange = () => {
      if (xhr.readyState < HEADERS_RECEIVED) return;
      const status = xhr.status;
      if (NET_ROUTE !== '' && status !== 0) {
        // Through Android's route the provider's status and last address come in its headers (step 101d; the TVs' builds drop this).
        const routed = routedAnswer(status, (name) => (xhr.getResponseHeader ? xhr.getResponseHeader(name) : null));
        end(routed === null ? null : { finalUrl: routed.finalUrl === null ? url : routed.finalUrl, status: routed.status });
      } else {
        end(status === 0 ? null : { finalUrl: xhr.responseURL === '' ? url : xhr.responseURL, status });
      }
      // After `end`: the abort's own state change (4, status 0) finds no handler.
      xhr.abort();
    };
    xhr.onerror = () => end(null);
    xhr.ontimeout = () => end(null);
    try {
      xhr.open('GET', providerUrl(url), true);
      xhr.timeout = timeoutMs;
      xhr.send();
    } catch {
      end(null);
    }
  });
}

export interface StatusCheckOptions {
  readonly timeoutMs?: number;
  readonly createXhr?: () => ProbeXhr;
}

/** The controller's `checkStatus`: the final answer's status for `url`, `null` without one. */
export function createStatusCheck(options: StatusCheckOptions = {}): (url: string) => Promise<number | null> {
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  const createXhr = options.createXhr ?? ((): ProbeXhr => new XMLHttpRequest() as unknown as ProbeXhr);
  return (url) => {
    let xhr: ProbeXhr;
    try {
      xhr = createXhr();
    } catch {
      return Promise.resolve(null);
    }
    return probeUrl(url, xhr, timeoutMs).then((answer) => (answer === null ? null : answer.status));
  };
}
