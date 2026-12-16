/**
 * The limiter every route asks in production (RELAY step 98d1): this instance's own memory in front
 * of the shared one (Upstash), whose month has a fixed number of commands.
 *
 * - **A refusal is kept** until the moment the shared limiter gave. A refused call isn't counted, so
 *   nothing can change the answer before then: the decision is the one the shared limiter would
 *   give, and asks it nothing.
 * - **A rule counted `here`** (a poll, a report) never asks the shared limiter.
 * - **A day's share** of questions, per caller and in all (UTC days). Past it the rule holds still,
 *   counted in this instance's memory, where every call let in so far is counted as well.
 * - **When the shared limiter fails,** the same, and it is asked again after `SHARED_RETRY_MS`.
 *   `GET /v1/health` asks it each time (`ping`), so a failure shows there.
 *
 * A rule counted `shared` (what may be spent in all, whoever asks) is refused from memory as any
 * other and otherwise always asks: its caller fails when the shared limiter does.
 *
 * Each call and each question is told to the meter (call-meter.ts, step 98d2), which warns before a
 * plan's limit; never while the shared limiter is down.
 */
import type { CallMeter } from './call-meter';
import { errorKind } from './health';
import { callerOf, checkRule, MemoryRateLimiter, type RateDecision, type RateLimiter, type RateRule } from './rate-limit';

/**
 * The questions one instance may ask the shared limiter in a UTC day. Upstash's free month is
 * 500,000 commands and a question is at most 3 (`SLIDING_WINDOW_SCRIPT`): 5,376 questions a day.
 */
export const SHARED_ASKS_A_DAY = 4_000;
/** The same for one caller. */
export const SHARED_ASKS_A_CALLER = 400;
/** How long the shared limiter is left alone after it failed. */
export const SHARED_RETRY_MS = 30_000;
/** The refusals kept at most. */
export const REFUSALS_MAX = 20_000;

const DAY_MS = 86_400_000;

export interface LayeredOptions {
  readonly now?: () => number;
  readonly asksADay?: number;
  readonly asksACaller?: number;
  readonly meter?: Pick<CallMeter, 'called' | 'asked'>;
}

interface Refusal {
  readonly until: number;
  readonly limit: number;
  readonly windowMs: number;
}

export class LayeredRateLimiter implements RateLimiter {
  private readonly now: () => number;
  private readonly asksADay: number;
  private readonly asksACaller: number;
  private readonly here: MemoryRateLimiter;
  private readonly refusals = new Map<string, Refusal>();
  private day = -1;
  private asked = 0;
  private readonly askedBy = new Map<string, number>();
  private downUntil = -Infinity;
  private readonly meter: LayeredOptions['meter'];

  constructor(
    readonly shared: RateLimiter,
    options: LayeredOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.asksADay = options.asksADay ?? SHARED_ASKS_A_DAY;
    this.asksACaller = options.asksACaller ?? SHARED_ASKS_A_CALLER;
    this.here = new MemoryRateLimiter({ now: this.now });
    this.meter = options.meter;
  }

  async limit(key: string, rule: RateRule): Promise<RateDecision> {
    checkRule(rule);
    const now = this.now();
    if (this.downUntil <= now) await this.meter?.called();
    if (rule.counted === 'here') return this.here.limit(key, rule);
    const refusal = this.refusals.get(key);
    if (refusal !== undefined && refusal.until > now && refusal.limit === rule.limit && refusal.windowMs === rule.windowMs) {
      return { ok: false, retryAfterMs: refusal.until - now };
    }
    if (!this.mayAsk(key, rule, now)) return this.here.limit(key, rule);
    let decision: RateDecision;
    try {
      decision = await this.shared.limit(key, rule);
    } catch (error) {
      if (rule.counted === 'shared') throw error;
      if (this.downUntil <= now) console.error(`rate limiter: the shared one failed, counting here (${errorKind(error)})`);
      this.downUntil = now + SHARED_RETRY_MS;
      return this.here.limit(key, rule);
    }
    if (decision.ok) {
      // Counted here as well: the memory's count goes on from it if the shared limiter can't be asked.
      await this.here.limit(key, rule);
    } else {
      this.keep(key, { until: now + decision.retryAfterMs, limit: rule.limit, windowMs: rule.windowMs }, now);
    }
    await this.meter?.asked();
    return decision;
  }

  ping(): Promise<void> {
    return this.shared.ping();
  }

  /** Whether this question may go to the shared limiter; counts it when it does. */
  private mayAsk(key: string, rule: RateRule, now: number): boolean {
    const day = Math.floor(now / DAY_MS);
    if (day !== this.day) {
      this.day = day;
      this.asked = 0;
      this.askedBy.clear();
    }
    if (rule.counted !== 'shared') {
      const caller = callerOf(key);
      const byCaller = this.askedBy.get(caller) ?? 0;
      if (this.downUntil > now || this.asked >= this.asksADay || byCaller >= this.asksACaller) return false;
      this.askedBy.set(caller, byCaller + 1);
    }
    this.asked++;
    return true;
  }

  private keep(key: string, refusal: Refusal, now: number): void {
    if (this.refusals.size >= REFUSALS_MAX) {
      for (const [old, { until }] of this.refusals) if (until <= now) this.refusals.delete(old);
      if (this.refusals.size >= REFUSALS_MAX) this.refusals.delete(this.refusals.keys().next().value!);
    }
    this.refusals.delete(key);
    this.refusals.set(key, refusal);
  }
}
