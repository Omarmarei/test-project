/**
 * The buy page's flow (RELAY steps 78w3, 78w3c), without React: starting an order (the code kept
 * in the browser for 30 days before the buyer leaves for Paymentwall's widget, or no payment at
 * all), and the bounded poll of its state once Paymentwall sends the buyer back to
 * `/buy?order=<id>`. For a TV's QR (`/buy?h=<household>`, step 78w4a): the widget for that
 * household, nothing kept, and no poll (the TV is where the licence shows).
 */
import type { LicenceProduct, WebProduct } from '@lablo/protocol';
import type { BuyApi } from '../phone/api';
import type { Lang } from '../phone/lang';
import type { KeptOrder, StorageOf } from './keep';
import { KEPT_FOR_MS, keepOrder } from './keep';
import { isHouseholdId, isOrderId } from './order';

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
  /** As many codes ordered from this address as a day allows. */
  | { readonly kind: 'dayLimit' }
  /** The terms changed while the page was open: it has to load again to show the new ones. */
  | { readonly kind: 'agree' }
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
  | { readonly kind: 'unknown' }
  /** A TV's QR (step 78w4a): back from the widget, paid; the TV picks the licence up itself. */
  | { readonly kind: 'tvPaid' }
  /** A TV's QR whose household the page can't use: a malformed `h`, one the server doesn't know, or one whose country it doesn't know (the TV says it as it shows a new QR). */
  | { readonly kind: 'tvLink' };

/** A buyer's address for the code mail (step 87b2), as `normalEmail` gives it, and whether the code is a gift (the code mail's opening). */
export interface BuyerMailChoice {
  readonly email: string;
  readonly gift: boolean;
}

export type StartResult ={ readonly kind: 'leave'; readonly widget: string } | { readonly kind: 'storage' | 'limited' | 'dayLimit' | 'agree' | 'failed' | 'tvLink' };

/** A wait longer than this is the day's limit of codes, not the hour's of tries. */
const LONG_WAIT_S = 3600;

/**
 * The page's first view from its query: a TV's QR (`h`, step 78w4a) wins over an order; then the
 * offers, or, back from the widget, its paid view (`paid`) or the order's poll (`order`). `nowhere`:
 * the server knows no country for the household, so it has no price to show.
 */
export function firstView(order: string | null, household: string | null, paid: boolean, nowhere = false): BuyView {
  if (household !== null) {
    if (!isHouseholdId(household)) return { kind: 'tvLink' };
    return paid ? { kind: 'tvPaid' } : { kind: nowhere ? 'tvLink' : 'offers' };
  }
  if (order === null) return { kind: 'offers' };
  return isOrderId(order) ? { kind: 'confirming' } : { kind: 'unknown' };
}

/**
 * Asks for the widget for a TV's household (step 78w4a): `leave` for it, or why not. Nothing is
 * kept: there's no code, since the licence goes to the household. The server not knowing the
 * household (404) is `tvLink`.
 */
export async function startTvOrder(api: BuyApi, product: LicenceProduct, lang: Lang, household: string): Promise<StartResult> {
  const answer = await api.tvOrder(product, lang, household);
  if (answer.ok) return { kind: 'leave', widget: answer.value.widget };
  return { kind: answer.error === 'limited' ? 'limited' : answer.error === 'gone' ? 'tvLink' : answer.error === 'agree' ? 'agree' : 'failed' };
}

/**
 * Makes an order and keeps its code in the browser for 30 days from `now`: `leave` for the widget,
 * or why not. With `mail` (step 87b2: an address as `normalEmail` gives it, and the gift tick) the
 * order asks for the code mail, and the browser keeps the address beside the code.
 */
export async function startOrder(api: BuyApi, storage: StorageOf, product: WebProduct, lang: Lang, now: number, mail: BuyerMailChoice | null = null): Promise<StartResult> {
  const answer = await api.order(product, lang, mail ?? undefined);
  if (!answer.ok) return { kind: answer.error === 'agree' ? 'agree' : answer.error !== 'limited' ? 'failed' : answer.retryAfterS > LONG_WAIT_S ? 'dayLimit' : 'limited' };
  const { order, code, widget } = answer.value;
  const kept = { code, product, expires: now + KEPT_FOR_MS, ...(mail === null ? {} : { email: mail.email }) };
  return keepOrder(storage, order, kept) ? { kind: 'leave', widget } : { kind: 'storage' };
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
