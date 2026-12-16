/**
 * The day's mail count and its warnings (RELAY step 88b, decision 17). Resend's free plan takes
 * 100 mails a UTC day and 3,000 a month, then refuses them (`MAIL_QUOTA`, resend-sender.ts). Omar
 * switches to ZeptoMail by hand (runbook web.md, "Switching mail provider"), so he is told first.
 *
 * - **The count:** after each mail Resend took, the used counts its answer carries
 *   (`x-resend-daily-quota`, on the free plan only, and `x-resend-monthly-quota`). They count every
 *   mail of the account, the dashboard's too. A count the answer lacks is kept here instead, in the
 *   services' limiter (Upstash on Vercel, so every instance shares it) under the UTC day or month.
 * - **The warnings,** each pushed once (warn-once.ts) by whichever instance sees it first: the day
 *   at `LABLO_MAIL_WARN_AT` (default 80) and at its cap of 100, the month at 2,400. A refusal for
 *   the day's or the month's cap warns too, in case no count showed it.
 * - **Never in a mail's way:** nothing here throws. What goes wrong is one log line naming an error's
 *   kind, never the topic URL, an address or a key.
 */
import { errorKind } from './health';
import type { AlertPush } from './ntfy-alert';
import type { RateLimiter } from './rate-limit';
import { WarnOnce } from './warn-once';

/** Resend's free plan: mails a UTC day, then mails a UTC month. */
export const MAIL_DAY_CAP = 100;
export const MAIL_MONTH_CAP = 3_000;
/** The day's warning, unless `LABLO_MAIL_WARN_AT` names another count (1 to 99). */
export const MAIL_WARN_AT = 80;
/** The month's warning. */
export const MAIL_MONTH_WARN_AT = 2_400;

const DAY_MS = 86_400_000;
/** How long a day's count or warning stays in the limiter: past its day, whatever the hour. */
const DAY_WINDOW_MS = 2 * DAY_MS;
/** The same for a month's. */
const MONTH_WINDOW_MS = 32 * DAY_MS;
/** The limiter counts a key's entries up to this many: more than any month could take. */
export const COUNT_CEILING = 1_000_000;

/** The used counts Resend's answer gave after a mail it took; null for one it lacked. */
export interface MailQuota {
  readonly day: number | null;
  readonly month: number | null;
}

/** Which cap a `MAIL_QUOTA` refusal named. */
export type QuotaCap = 'day' | 'month';

/** What the sender tells (resend-sender.ts `watch`); neither ever rejects. */
export interface QuotaWatch {
  /** Resend took a mail. */
  taken(quota: MailQuota): Promise<void>;
  /** Resend refused a mail for a cap. */
  capped(cap: QuotaCap): Promise<void>;
}

export interface MeterDeps {
  /** The shared limiter (services.ts), asked only for a count an answer lacks and for a warning due. It may throw (no services setup). */
  readonly limiter: () => RateLimiter;
  /** The push, or why there is none (said in each warning's log line). */
  readonly alert: AlertPush | string;
  /** The day's warning count (`warnAtFrom`). */
  readonly warnAt: number;
  readonly now: () => number;
}

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const utcMonth = (ms: number): string => new Date(ms).toISOString().slice(0, 7);
const grouped = (count: number): string => count.toLocaleString('en-US');

/** The words of each warning. */
export const warningText = {
  day: (count: number): string => `Lablo mail: ${grouped(count)} of ${grouped(MAIL_DAY_CAP)} sent today. Plan the switch to ZeptoMail (runbook web.md).`,
  dayCap: (): string => `Lablo mail: today's cap of ${grouped(MAIL_DAY_CAP)} is reached. Mails fail until 00:00 UTC; the daily job sends the code mails again tomorrow.`,
  month: (count: number): string => `Lablo mail: ${grouped(count)} of ${grouped(MAIL_MONTH_CAP)} sent this month. Plan the switch to ZeptoMail (runbook web.md).`,
  monthCap: (): string => `Lablo mail: this month's cap of ${grouped(MAIL_MONTH_CAP)} is reached. Mails fail until the 1st (UTC): switch to ZeptoMail now (runbook web.md).`,
};

export class MailMeter implements QuotaWatch {
  readonly #deps: MeterDeps;
  readonly #warnings: WarnOnce;
  /** The latest day's count this process saw, and its UTC day. */
  #latest: { readonly day: string; readonly count: number } | null = null;

  constructor(deps: MeterDeps) {
    this.#deps = deps;
    this.#warnings = new WarnOnce({ name: 'mail', limiter: deps.limiter, alert: deps.alert });
  }

  async taken(quota: MailQuota): Promise<void> {
    const now = this.#deps.now();
    const day = utcDay(now);
    const month = utcMonth(now);
    const dayCount = quota.day ?? (await this.#count(`mail-sent:${day}`, DAY_WINDOW_MS));
    const monthCount = quota.month ?? (await this.#count(`mail-sent-month:${month}`, MONTH_WINDOW_MS));
    if (dayCount !== null) {
      this.#note(day, dayCount);
      if (dayCount >= this.#deps.warnAt) await this.#warnings.warn(`day:${day}`, DAY_WINDOW_MS, warningText.day(dayCount));
      if (dayCount >= MAIL_DAY_CAP) await this.#warnings.warn(`day-cap:${day}`, DAY_WINDOW_MS, warningText.dayCap());
    }
    if (monthCount !== null && monthCount >= MAIL_MONTH_WARN_AT) await this.#warnings.warn(`month:${month}`, MONTH_WINDOW_MS, warningText.month(monthCount));
  }

  async capped(cap: QuotaCap): Promise<void> {
    const now = this.#deps.now();
    if (cap === 'day') {
      const day = utcDay(now);
      this.#note(day, MAIL_DAY_CAP);
      await this.#warnings.warn(`day-cap:${day}`, DAY_WINDOW_MS, warningText.dayCap());
    } else {
      await this.#warnings.warn(`month-cap:${utcMonth(now)}`, MONTH_WINDOW_MS, warningText.monthCap());
    }
  }

  /** The mails counted today (UTC) as this process last saw them; null when it saw none today. */
  today(): number | null {
    const latest = this.#latest;
    return latest !== null && latest.day === utcDay(this.#deps.now()) ? latest.count : null;
  }

  #note(day: string, count: number): void {
    const latest = this.#latest;
    this.#latest = { day, count: latest !== null && latest.day === day ? Math.max(latest.count, count) : count };
  }

  /** One more mail under `key`, and the count with it; null when the limiter fails. */
  async #count(key: string, windowMs: number): Promise<number | null> {
    try {
      const decision = await this.#deps.limiter().limit(key, { limit: COUNT_CEILING, windowMs, counted: 'shared' });
      return decision.ok ? COUNT_CEILING - decision.remaining : null;
    } catch (error) {
      console.warn(`mail: the count failed (${errorKind(error)})`);
      return null;
    }
  }
}

type Env = Readonly<Record<string, string | undefined>>;

/** `LABLO_MAIL_WARN_AT`, a whole number from 1 to 99; unset or anything else is `MAIL_WARN_AT` (the latter logged, never the value). */
export function warnAtFrom(env: Env): number {
  const value = env.LABLO_MAIL_WARN_AT ?? '';
  if (value === '') return MAIL_WARN_AT;
  if (/^[1-9][0-9]?$/.test(value)) return Number(value);
  console.warn(`mail: LABLO_MAIL_WARN_AT is not a whole number from 1 to 99: the warning comes at ${MAIL_WARN_AT}`);
  return MAIL_WARN_AT;
}
