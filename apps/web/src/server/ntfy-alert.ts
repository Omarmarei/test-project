/**
 * The mail warning's push (RELAY step 88b, decision 17): one `POST` of plain text to a topic on
 * ntfy.sh (`LABLO_ALERT_NTFY_URL`, `https://ntfy.sh/<topic>`), which Omar's phone subscribes to.
 * Never through the mail provider: it may be the very thing at its cap (mail-meter.ts).
 *
 * The topic is the secret (whoever knows it can read and post): the URL is never logged, and a
 * failure names only an `NTFY_*` code. The host is a constant here, the one this file's
 * outbound-network exception allows (eslint.config.js `FETCH_ALLOWED_RULES`), the env's URL must be
 * on it, and `serviceRequest` checks every call's origin before `fetch`.
 */
import { drain, serviceRequest, ServiceError } from './service-request';

export const NTFY_ORIGIN = 'https://ntfy.sh';

/** How long one push may take: it holds up the mail that crossed the line (mail-meter.ts). */
export const NTFY_TIMEOUT_MS = 5_000;

/** A topic URL: ntfy.sh's origin, then one topic of letters, digits, `_` and `-` (ntfy's own rule, at most 64). */
const TOPIC_URL = /^https:\/\/ntfy\.sh\/[A-Za-z0-9_-]{1,64}$/;

export interface AlertPush {
  /** Resolves once the push was taken; rejects with a `ServiceError` (`NTFY_HTTP_429`, `NTFY_TIMEOUT`, …) otherwise. */
  push(text: string): Promise<void>;
}

export class NtfyAlert implements AlertPush {
  private readonly url: string;
  private readonly send: typeof fetch;
  private readonly timeoutMs: number;

  constructor(url: string, send: typeof fetch = fetch, timeoutMs: number = NTFY_TIMEOUT_MS) {
    if (!TOPIC_URL.test(url)) throw new RangeError('not a topic URL on ntfy.sh');
    this.url = url;
    this.send = send;
    this.timeoutMs = timeoutMs;
  }

  async push(text: string): Promise<void> {
    const response = await serviceRequest('NTFY', this.send, NTFY_ORIGIN, this.url, { method: 'POST', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: text }, this.timeoutMs);
    await drain(response);
    if (!response.ok) throw new ServiceError(`NTFY_HTTP_${response.status}`);
  }
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The push `LABLO_ALERT_NTFY_URL` names, or why there is none (unset, or not a topic URL on
 * ntfy.sh): a reason names the variable, never its value. Neither stops the mail.
 */
export function alertFrom(env: Env, send: typeof fetch = fetch): AlertPush | string {
  const url = env.LABLO_ALERT_NTFY_URL ?? '';
  if (url === '') return 'LABLO_ALERT_NTFY_URL is not set';
  if (!TOPIC_URL.test(url)) return 'LABLO_ALERT_NTFY_URL is not a topic URL on ntfy.sh';
  return new NtfyAlert(url, send);
}
