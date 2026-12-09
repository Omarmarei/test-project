/**
 * Resend, the mail provider (decision 17, RELAY step 88a): `ResendMailSender` is the `MailSender`
 * on Vercel (mail.ts `createMailSetup`). Read from Resend's docs, its OpenAPI file and its Node
 * client on 2026-12-09:
 *
 * - **One call a mail:** `POST https://api.resend.com/emails` with `Authorization: Bearer <key>`
 *   and a `User-Agent` (Resend answers 403 without one), the JSON body `{ from, to, reply_to,
 *   subject, text, headers }`; 200 and `{ id }` once it took the mail. The host is a constant here,
 *   the one this file's outbound-network exception allows (eslint.config.js `FETCH_ALLOWED_RULES`),
 *   and `serviceRequest` checks every call's origin before `fetch`. No SDK: its own requests would
 *   be out of the lint's sight.
 * - **A refusal** is Resend's `{ statusCode, message, name }`. It rejects with a `MailRefusal`
 *   whose `code` is all the callers log (health.ts `errorKind`):
 *   - `MAIL_QUOTA`: 429 `daily_quota_exceeded` or `monthly_quota_exceeded` (the free plan's 100
 *     a UTC day and 3,000 a month; Resend neither queues nor retries such a mail). The daily job
 *     starts no other mail that run (daily.ts).
 *   - `MAIL_RATE`: any other 429 (`rate_limit_exceeded`: 10 calls a second for the whole account),
 *     after one retry once its `retry-after` has passed.
 *   - `MAIL_REFUSED`: any other 4xx (a bad key, a sender off the verified domain, a bad field).
 *   - `MAIL_DOWN`: a 5xx, any other answer, a network error or no answer within 10 s.
 *   The message and the one log line name the status and Resend's error name, never the key, an
 *   address or a mail's words (Resend's own `message` can quote them, so it is never read).
 * - **Spacing:** one process starts at most a call every `RESEND_SPACING_MS` (5 a second, half the
 *   account's 10), in the order the mails came, so the daily job (a mail at most every 200 ms
 *   through its 40 s budget) and a route sending beside it in another process stay under the cap.
 * - **The count** (step 88b): a taken mail's answer carries the used counts (`quotaFrom`), and a
 *   `MAIL_QUOTA` refusal names its cap; both go to the `watch` (mail-meter.ts), which warns Omar.
 *   Whatever the watch does, the mail's outcome stays the same.
 */
import type { Mail, MailSender } from './mail';
import type { MailQuota, QuotaWatch } from './mail-meter';
import { drain, serviceRequest, ServiceError } from './service-request';

export const RESEND_ORIGIN = 'https://api.resend.com';
const PATH = '/emails';

/** How long one call may take before the mail counts as `MAIL_DOWN`. */
export const RESEND_TIMEOUT_MS = 10_000;
/** The least time between the starts of two calls from one process. */
export const RESEND_SPACING_MS = 200;
/** A rate refusal is retried once after its `retry-after`, unless that is longer than this. */
export const RESEND_RETRY_MAX_MS = 5_000;
/** The wait before that retry when the refusal names no `retry-after` (whole seconds) we can read. */
export const RESEND_RETRY_DEFAULT_MS = 1_000;
/** Resend refuses a call without a `User-Agent`; this names the app and nothing about the server. */
export const RESEND_USER_AGENT = 'lablo-web';

/** Resend's error names for a cap on the mails themselves, not on the calls. */
const QUOTA_NAMES: ReadonlySet<string> = new Set(['daily_quota_exceeded', 'monthly_quota_exceeded']);
/** What an error name may look like before it is written anywhere. */
const ERROR_NAME = /^[a-z_]{1,64}$/;

export type MailRefusalCode = 'MAIL_QUOTA' | 'MAIL_RATE' | 'MAIL_REFUSED' | 'MAIL_DOWN';

export class MailRefusal extends Error {
  readonly code: MailRefusalCode;

  /** `detail`: the status and Resend's error name (`429 daily_quota_exceeded`), or the service error's code. */
  constructor(code: MailRefusalCode, detail: string) {
    super(`${code} (${detail})`);
    this.name = 'MailRefusal';
    this.code = code;
  }
}

export interface ResendSetup {
  /** `RESEND_API_KEY`. */
  readonly key: string;
  /** `LABLO_MAIL_FROM`, such as `Lablo <hello@mail.lablo.net>`: on the domain Resend verified. */
  readonly from: string;
  /** `LABLO_MAIL_REPLY_TO`, or null: the sending domain has no inbox, so replies go here. */
  readonly replyTo: string | null;
}

export interface ResendOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly timeoutMs?: number;
  readonly spacingMs?: number;
  /** Told of each taken mail's counts and each cap refusal (step 88b); none in the tests that leave it out. */
  readonly watch?: QuotaWatch;
}

/** The used count in one of Resend's quota headers: digits only, else null (the format is in no spec). */
function usedCount(headers: Headers, name: string): number | null {
  const value = headers.get(name)?.trim() ?? '';
  return /^\d{1,9}$/.test(value) ? Number(value) : null;
}

/** The used counts a taken mail's answer carries: `x-resend-daily-quota` (the free plan only) and `x-resend-monthly-quota`. */
export function quotaFrom(headers: Headers): MailQuota {
  return { day: usedCount(headers, 'x-resend-daily-quota'), month: usedCount(headers, 'x-resend-monthly-quota') };
}

const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Resend's error name in a refusal's body, when it reads as one; null otherwise. */
async function errorNameOf(response: Response): Promise<string | null> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }
  const name = typeof body === 'object' && body !== null ? (body as { name?: unknown }).name : undefined;
  return typeof name === 'string' && ERROR_NAME.test(name) ? name : null;
}

/** A rate refusal's wait before its retry: `retry-after`'s whole seconds, else the default; null when that is too long to wait. */
function retryWait(response: Response): number | null {
  const header = response.headers.get('retry-after');
  const ms = header !== null && /^\d{1,4}$/.test(header.trim()) ? Number(header.trim()) * 1000 : RESEND_RETRY_DEFAULT_MS;
  return ms <= RESEND_RETRY_MAX_MS ? ms : null;
}

/** What one call came to: taken, or refused (with the wait before a retry, for a rate refusal that has one). */
type Outcome = { readonly ok: true } | { readonly ok: false; readonly refusal: MailRefusal; readonly retryMs: number | null };

export class ResendMailSender implements MailSender {
  private readonly setup: ResendSetup;
  private readonly post: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly spacingMs: number;
  private readonly watch: QuotaWatch | null;
  /** When the next call may start. */
  private nextStart = 0;

  constructor(setup: ResendSetup, options: ResendOptions = {}) {
    this.setup = setup;
    this.post = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? realSleep;
    this.timeoutMs = options.timeoutMs ?? RESEND_TIMEOUT_MS;
    this.spacingMs = options.spacingMs ?? RESEND_SPACING_MS;
    this.watch = options.watch ?? null;
  }

  /** Tells the watch, if any, and never lets it change the mail's outcome. */
  private async tell(what: (watch: QuotaWatch) => Promise<void>): Promise<void> {
    if (this.watch === null) return;
    try {
      await what(this.watch);
    } catch {
      console.warn('mail: the quota watch failed');
    }
  }

  /** Takes the next start in turn (at once, before any wait, so calls keep their order) and waits for it. */
  private async turn(): Promise<void> {
    const now = this.now();
    const start = Math.max(now, this.nextStart);
    this.nextStart = start + this.spacingMs;
    if (start > now) await this.sleep(start - now);
  }

  private async call(body: string): Promise<Outcome> {
    await this.turn();
    const headers = { authorization: `Bearer ${this.setup.key}`, 'content-type': 'application/json', 'user-agent': RESEND_USER_AGENT };
    let response: Response;
    try {
      response = await serviceRequest('RESEND', this.post, RESEND_ORIGIN, `${RESEND_ORIGIN}${PATH}`, { method: 'POST', headers, body }, this.timeoutMs);
    } catch (error) {
      return { ok: false, refusal: new MailRefusal('MAIL_DOWN', error instanceof ServiceError ? error.code : 'RESEND_NETWORK'), retryMs: null };
    }
    if (response.ok) {
      const quota = quotaFrom(response.headers);
      await drain(response);
      await this.tell((watch) => watch.taken(quota));
      return { ok: true };
    }
    const { status } = response;
    const retryMs = status === 429 ? retryWait(response) : null;
    const name = await errorNameOf(response);
    const detail = name === null ? String(status) : `${status} ${name}`;
    if (status === 429 && name !== null && QUOTA_NAMES.has(name)) {
      await this.tell((watch) => watch.capped(name === 'daily_quota_exceeded' ? 'day' : 'month'));
      return { ok: false, refusal: new MailRefusal('MAIL_QUOTA', detail), retryMs: null };
    }
    if (status === 429) return { ok: false, refusal: new MailRefusal('MAIL_RATE', detail), retryMs };
    return { ok: false, refusal: new MailRefusal(status >= 400 && status < 500 ? 'MAIL_REFUSED' : 'MAIL_DOWN', detail), retryMs: null };
  }

  async send(mail: Mail): Promise<void> {
    const { from, replyTo } = this.setup;
    const body = JSON.stringify({ from, to: [mail.to], ...(replyTo === null ? {} : { reply_to: replyTo }), subject: mail.subject, text: mail.text, headers: mail.headers });
    let outcome = await this.call(body);
    if (!outcome.ok && outcome.retryMs !== null) {
      // Every call from this process waits out the refusal, the retry first in line.
      this.nextStart = Math.max(this.nextStart, this.now() + outcome.retryMs);
      outcome = await this.call(body);
    }
    if (outcome.ok) return;
    console.warn(`mail: Resend refused a mail: ${outcome.refusal.message}`);
    throw outcome.refusal;
  }
}

type Env = Readonly<Record<string, string | undefined>>;

/** `RESEND_API_KEY`: `re_` and printable characters, no spaces. */
const KEY = /^re_[!-~]{8,200}$/;
/** An address as a sender's or a reply's: plain ASCII, the domain with a dot. */
const ADDRESS = '[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9-]{1,63}[.])+[A-Za-z]{2,63}';
/** `LABLO_MAIL_FROM`: an address, or a name of printable ASCII (no quote or angle bracket) then the address in angle brackets. */
const FROM = new RegExp(`^(?:[ !#-;=?-~]{1,64} <${ADDRESS}>|${ADDRESS})$`);
const REPLY_TO = new RegExp(`^${ADDRESS}$`);

/**
 * Resend's setup from the env, once mail.ts found every name it needs set. An error names the
 * variable, never its value.
 */
export function resendSetupFrom(env: Env): ResendSetup {
  const key = env.RESEND_API_KEY ?? '';
  const from = env.LABLO_MAIL_FROM ?? '';
  const replyTo = env.LABLO_MAIL_REPLY_TO ?? '';
  if (!KEY.test(key)) throw new Error('RESEND_API_KEY is not a Resend key (re_ and printable characters, no spaces)');
  if (!FROM.test(from)) throw new Error('LABLO_MAIL_FROM is not a sender, such as Lablo <hello@mail.example> or hello@mail.example');
  if (replyTo !== '' && !REPLY_TO.test(replyTo)) throw new Error('LABLO_MAIL_REPLY_TO is not an address, such as info@example.com');
  return { key, from, replyTo: replyTo === '' ? null : replyTo };
}
