/**
 * The sale, refund and payment-issue pushes (RELAY step 94f6a): one plain line to Omar's phone
 * through the alert push (ntfy-alert.ts, `alertFrom`), sent after the answer (`later` in
 * `LicenceDeps`, `after()` in the routes), so no answer waits on it. A failed push is logged by its
 * error's kind and never retried.
 *
 * - **The words:** what happened, the product, the channel, the country and the amount; never an
 *   email, a code, a household or a TV id (`PaymentEvent` has no field for them).
 * - **At most `EVENT_PUSHES_A_DAY` a Cairo day,** counted by the shared limiter (every instance
 *   together), then one `MORE_TODAY` push; the rest are on the panel only. With the limiter down
 *   the push goes anyway, logged: a lost sale push is worse than an extra one.
 */
import { cairoDay } from './cairo-day';
import { errorKind } from './health';
import type { AlertPush } from './ntfy-alert';
import type { RateLimiter } from './rate-limit';

export const EVENT_PUSHES_A_DAY = 50;

/** How long a day's count stays in the limiter: past its day, whatever the hour. */
const DAY_WINDOW_MS = 2 * 86_400_000;

/** A sale or a refund, or a payment kept as an issue for the panel (`PaymentIssue`). */
export type PaymentEvent =
  | {
      readonly kind: 'sale' | 'refund';
      readonly product: string;
      /** `web` (the website and the phone's QR), `lg` (LG's form) or `samsung`; null when a refund came before its purchase. */
      readonly channel: string | null;
      readonly country: string | null;
      /** The price in the buyer's currency, both or neither. */
      readonly amount: string | null;
      readonly currency: string | null;
      /** The US dollars a store reported, said when the price isn't known. */
      readonly usd: string | null;
      /** Paymentwall's test pingback (`is_test=1`). */
      readonly test?: boolean;
    }
  | { readonly kind: 'issue'; readonly issue: string; readonly store: string };

/** What takes an event; never rejects. The tests' fakes keep the events. */
export interface EventPush {
  push(event: PaymentEvent): Promise<void>;
}

/** An event's line. */
export function eventText(event: PaymentEvent): string {
  if (event.kind === 'issue') return `Lablo payment issue: ${event.issue} (${event.store}). Refund or apply it from the panel's home.`;
  const paid = event.amount !== null && event.currency !== null ? `${event.amount} ${event.currency}` : event.usd !== null ? `US$${event.usd}` : 'amount not known';
  return `Lablo ${event.test === true ? 'test ' : ''}${event.kind}: ${event.product}, ${event.channel ?? 'channel not known'}, ${event.country ?? 'country not known'}, ${paid}`;
}

/** The push after the day's last allowed one. */
export const MORE_TODAY = `Lablo: ${EVENT_PUSHES_A_DAY} sale, refund and issue pushes today. The rest are on the panel only until tomorrow (Cairo).`;

export interface PaymentAlertDeps {
  /** The shared limiter (services.ts); it may throw (no services setup). */
  readonly limiter: () => RateLimiter;
  /** The push, or why there is none (logged). */
  readonly alert: AlertPush | string;
  readonly now: () => number;
}

export class PaymentAlerts implements EventPush {
  readonly #deps: PaymentAlertDeps;

  constructor(deps: PaymentAlertDeps) {
    this.#deps = deps;
  }

  async push(event: PaymentEvent): Promise<void> {
    const text = await this.#allowed(eventText(event));
    if (text === null) return;
    const { alert } = this.#deps;
    if (typeof alert === 'string') {
      console.warn(`alerts: a ${event.kind} was not pushed (${alert})`);
      return;
    }
    try {
      await alert.push(text);
    } catch (error) {
      console.warn(`alerts: a ${event.kind} push failed (${errorKind(error)})`);
    }
  }

  /** `text` while the Cairo day has pushes left, `MORE_TODAY` for the one after them, then null. */
  async #allowed(text: string): Promise<string | null> {
    try {
      const decision = await this.#deps.limiter().limit(`alert-events:${cairoDay(this.#deps.now())}`, { limit: EVENT_PUSHES_A_DAY + 1, windowMs: DAY_WINDOW_MS });
      if (!decision.ok) return null;
      return decision.remaining === 0 ? MORE_TODAY : text;
    } catch (error) {
      console.warn(`alerts: the day's count failed (${errorKind(error)}); pushed anyway`);
      return text;
    }
  }
}
