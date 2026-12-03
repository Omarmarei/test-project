/**
 * The buy page's flow (RELAY steps 78w3, 78w3c), without React: starting an order (the code kept
 * in the browser for 30 days before the buyer leaves for Paymentwall's widget, or no payment at
 * all), and the bounded poll of its state once Paymentwall sends the buyer back to
 * `/buy?order=<id>`.
 */
import type { LicenceProduct } from '@lablo/protocol';
import type { BuyApi } from '../phone/api';
import type { Lang } from '../phone/lang';
import type { KeptOrder, StorageOf } from './keep';
import { KEPT_FOR_MS, keepOrder } from './keep';
import { isOrderId } from './order';

/** How often the page asks for the order's state, and how many times before it says "late". */
export const POLL_EVERY_MS = 3000;
export const POLL_TRIES = 20;

/** What the page shows. */
export type BuyView =
  /** The offers, to pick one. */
  | { readonly kind: 'offers' }
  /** The order is being made. */
  | { readonly kind: 'ordering'; readonly product: LicenceProduct }
  /** The code is kept; the tab is on its way to the widget. */
  | { readonly kind: 'leaving' }
  /** This browser can't keep the code, so no payment started. */
  | { readonly kind: 'storage' }
  /** Too many orders from this address. */
  | { readonly kind: 'limited' }
  /** The order couldn't be made (no sale of it here now, the server, the network). */
  | { readonly kind: 'failed' }
  /** Back from the widget: asking for the order's state. */
  | { readonly kind: 'confirming' }
  /** Every try said pending (or failed). */
  | { readonly kind: 'late' }
  /** Paid, and this browser has the code. */
  | { readonly kind: 'paid'; readonly kept: KeptOrder }
  /** "I've saved it": the code left this browser; the page holds it until it's left, for "Show the code again". */
  | { readonly kind: 'saved'; readonly kept: KeptOrder }
  /** Paid, but this browser doesn't have the code. */
  | { readonly kind: 'lost' }
  | { readonly kind: 'refunded' }
  /** No such order (swept after 30 days, or a link that isn't one). */
  | { readonly kind: 'unknown' };

export type StartResult = { readonly kind: 'leave'; readonly widget: string } | { readonly kind: 'storage' | 'limited' | 'failed' };

/** Makes an order and keeps its code in the browser for 30 days from `now`: `leave` for the widget, or why not. */
export async function startOrder(api: BuyApi, storage: StorageOf, product: LicenceProduct, lang: Lang, now: number): Promise<StartResult> {
  const answer = await api.order(product, lang);
  if (!answer.ok) return { kind: answer.error === 'limited' ? 'limited' : 'failed' };
  const { order, code, widget } = answer.value;
  return keepOrder(storage, order, { code, product, expires: now + KEPT_FOR_MS }) ? { kind: 'leave', widget } : { kind: 'storage' };
}

export type PollResult = 'paid' | 'refunded' | 'unknown' | 'late' | 'stopped';

/**
 * Asks for the order's state up to `POLL_TRIES` times, `POLL_EVERY_MS` apart, until it's paid or
 * refunded; an unknown order ends it at once; a failed read (a 429 included) counts as a try.
 * `stop.stopped` (the page went away) ends it between tries.
 */
export async function pollOrder(api: BuyApi, order: string, wait: (ms: number) => Promise<void>, stop: { readonly stopped: boolean } = { stopped: false }): Promise<PollResult> {
  if (!isOrderId(order)) return 'unknown';
  for (let tries = 1; tries <= POLL_TRIES; tries++) {
    if (tries > 1) {
      await wait(POLL_EVERY_MS);
      if (stop.stopped) return 'stopped';
    }
    const answer = await api.state(order);
    if (answer.ok) {
      if (answer.value.state !== 'pending') return answer.value.state;
    } else if (answer.error === 'gone') return 'unknown';
  }
  return 'late';
}

/** The view for a finished poll: a paid order shows its code only where this browser kept it. */
export function viewAfterPoll(result: Exclude<PollResult, 'stopped'>, kept: KeptOrder | null): BuyView {
  if (result !== 'paid') return { kind: result };
  return kept === null ? { kind: 'lost' } : { kind: 'paid', kept };
}
