/**
 * How many calls the site takes, and the warnings before a plan's limit (RELAY step 98d2). Each
 * call that asks for a limit is a function run on Vercel (1,000,000 a month on Hobby), and each
 * question to the shared limiter is up to `COMMANDS_AN_ASK` commands at Upstash (500,000 a month on
 * the free plan, which sends no mail before the end).
 *
 * - **The count:** each instance counts in memory and adds `METER_STEP` at a time to a shared count
 *   (one entry in the shared limiter, the mail meter's way). An instance that ends loses what it had
 *   not added, so quiet days count low; a busy one, which is what matters here, doesn't. The count
 *   stops at the last warning, so its entry has a bound however many calls come.
 * - **The warnings,** each pushed once (warn-once.ts): a UTC day's calls at each of `CALLS_A_DAY_WARN`
 *   (an even share of the month is 33,000 a day), a month's commands at each of `COMMANDS_WARN_PERCENT`.
 * - **Never in a call's way:** nothing here throws, and a call in `METER_STEP` waits for the count.
 */
import { errorKind } from './health';
import type { AlertPush } from './ntfy-alert';
import type { RateLimiter } from './rate-limit';
import { WarnOnce } from './warn-once';

/** The calls, or the questions, an instance counts before it adds them to the shared count. */
export const METER_STEP = 200;
/** A UTC day's calls that are worth a look. */
export const CALLS_A_DAY_WARN = [50_000, 200_000] as const;
/** Upstash's free month. */
export const COMMANDS_A_MONTH = 500_000;
/** The commands of one question at most (`SLIDING_WINDOW_SCRIPT`: the script and what it calls). */
export const COMMANDS_AN_ASK = 3;
/** The shares of the month's commands that warn, in percent. */
export const COMMANDS_WARN_PERCENT = [50, 80] as const;

const DAY_MS = 86_400_000;
/** How long a day's count stays in the limiter: past its day, whatever the hour. */
const DAY_WINDOW_MS = 2 * DAY_MS;
/** The same for a month's. */
const MONTH_WINDOW_MS = 32 * DAY_MS;

export interface CallMeterDeps {
  /** The shared limiter itself, not the layers in front of it. */
  readonly limiter: RateLimiter;
  readonly alert: AlertPush | string;
  readonly now: () => number;
}

const grouped = (count: number): string => count.toLocaleString('en-US');

/** The words of each warning. */
export const callWarning = {
  day: (calls: number): string => `Lablo site: ${grouped(calls)} calls today (UTC). Vercel's free month is 1,000,000. Look at its traffic (runbook web.md, "Near a plan's limit").`,
  commands: (percent: number): string => `Lablo site: ${percent}% of Upstash's ${grouped(COMMANDS_A_MONTH)} commands this month are used (runbook web.md, "Near a plan's limit").`,
};

export class CallMeter {
  readonly #deps: CallMeterDeps;
  readonly #warnings: WarnOnce;
  #calls = 0;
  #asks = 0;

  constructor(deps: CallMeterDeps) {
    this.#deps = deps;
    this.#warnings = new WarnOnce({ name: 'calls', limiter: () => deps.limiter, alert: deps.alert });
  }

  /** One call that asked for a limit. */
  async called(): Promise<void> {
    this.#calls += 1;
    if (this.#calls < METER_STEP) return;
    this.#calls = 0;
    const day = new Date(this.#deps.now()).toISOString().slice(0, 10);
    const calls = await this.#add(`calls:${day}`, DAY_WINDOW_MS, CALLS_A_DAY_WARN[CALLS_A_DAY_WARN.length - 1]!);
    const passed = CALLS_A_DAY_WARN.filter((at) => calls >= at).pop();
    if (passed !== undefined) await this.#warnings.warn(`day-${passed}:${day}`, DAY_WINDOW_MS, callWarning.day(calls));
  }

  /** One question to the shared limiter. */
  async asked(): Promise<void> {
    this.#asks += 1;
    if (this.#asks < METER_STEP) return;
    this.#asks = 0;
    const month = new Date(this.#deps.now()).toISOString().slice(0, 7);
    const commands = (await this.#add(`asks:${month}`, MONTH_WINDOW_MS, COMMANDS_A_MONTH / COMMANDS_AN_ASK)) * COMMANDS_AN_ASK;
    const passed = COMMANDS_WARN_PERCENT.filter((percent) => commands * 100 >= COMMANDS_A_MONTH * percent).pop();
    if (passed !== undefined) await this.#warnings.warn(`commands-${passed}:${month}`, MONTH_WINDOW_MS, callWarning.commands(passed));
  }

  /** Adds `METER_STEP` under `key`: the shared count with it, which stops at `most` (rounded up to a step), or 0 when the limiter fails. */
  async #add(key: string, windowMs: number, most: number): Promise<number> {
    const limit = Math.ceil(most / METER_STEP);
    try {
      const decision = await this.#deps.limiter.limit(key, { limit, windowMs, counted: 'shared' });
      return (decision.ok ? limit - decision.remaining : limit) * METER_STEP;
    } catch (error) {
      console.warn(`calls: the count failed (${errorKind(error)})`);
      return 0;
    }
  }
}
