/**
 * The redirect probe (architecture.md §2 "Redirect handling (Tizen)", RELAY step 19): AVPlay can
 * freeze on an HTTP 302, so before AVPlay opens a URL the probe finds where it really is. The
 * controller calls it before every load (`ControllerOptions.resolveUrl`).
 *
 * - **The probe:** an XHR GET that follows the redirects and is aborted as soon as the final
 *   answer's headers come (`readyState` 2), so no body is downloaded and the connection closes
 *   again; `responseURL` is the final URL (the lab's S4 `redirect-probe` row, step 15c2).
 * - **Per source** (`RedirectMemory`): `unknown` until a probe answered; `redirects` probes
 *   before every play (a redirect target often carries a short-lived token) and gives AVPlay
 *   the final URL; `none` skips the probe from then on, unless the controller asks for a fresh
 *   one (`fresh`: the ladder's re-probe rung, after AVPlay didn't prepare in time).
 * - **An error status** (4xx, 5xx) on the probe rejects as `http` with the status, which tells
 *   the error card more than AVPlay's "connection failed".
 * - **No answer** (a network error, the timeout, status 0) gives the URL as it is: AVPlay tries
 *   it and fails on its own if the provider is down, and a probe that can't run on some TV
 *   never stops playback.
 *
 * Every probe opens a provider connection for a moment; with `none` remembered, later plays
 * don't. On a one-connection account the probe's connection may not have closed on the panel's
 * side before AVPlay opens: the on-TV check (step 21) says whether that happens.
 */

import type { RedirectMemory, RedirectMode } from '@lablo/platform-api';
import type { PlaybackError, ProbeXhr } from '@lablo/player';
import { PROBE_TIMEOUT_MS, probeUrl } from '@lablo/player';

export type { ProbeXhr, RedirectMemory, RedirectMode };
export { PROBE_TIMEOUT_MS };

/** What the probe learned per source, for the app's run (the app hands the platform the profile's, step 20c1). */
export class MemoryRedirectMemory implements RedirectMemory {
  private readonly modes = new Map<string, 'none' | 'redirects'>();

  mode(src: string): RedirectMode {
    return this.modes.get(src) ?? 'unknown';
  }

  remember(src: string, mode: 'none' | 'redirects'): void {
    this.modes.set(src, mode);
  }
}

export interface RedirectProbeOptions {
  readonly memory?: RedirectMemory;
  readonly timeoutMs?: number;
  readonly createXhr?: () => ProbeXhr;
}

/**
 * The redirect probe as the controller's `resolveUrl(url, src, fresh)`: the URL to give AVPlay.
 * Rejects with an `http` `PlaybackError` when the final answer is an error status.
 */
export function createRedirectProbe(options: RedirectProbeOptions = {}): (url: string, src: string, fresh: boolean) => Promise<string> {
  const memory = options.memory ?? new MemoryRedirectMemory();
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  const createXhr = options.createXhr ?? ((): ProbeXhr => new XMLHttpRequest() as unknown as ProbeXhr);
  return (url, src, fresh) => {
    if (!fresh && memory.mode(src) === 'none') return Promise.resolve(url);
    return probeUrl(url, createXhr(), timeoutMs).then((answer) => {
      if (answer === null) return url;
      if (answer.status >= 400) {
        const error: PlaybackError = { kind: 'http', code: 'PROBE_HTTP', status: answer.status };
        return Promise.reject<string>(error);
      }
      memory.remember(src, answer.finalUrl === url ? 'none' : 'redirects');
      return answer.finalUrl;
    });
  };
}
