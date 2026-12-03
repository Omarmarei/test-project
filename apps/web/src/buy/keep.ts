/**
 * The order's code, kept in this browser until the buyer has it (RELAY steps 78w3, 78w3c). The
 * tab goes to Paymentwall's widget and comes back to `/buy?order=<id>`, perhaps in another tab (a
 * bank's or a payment app's), so the code is in `localStorage`, under its order, for 30 days at
 * most: each entry holds its expiry, the page purges expired entries when it loads, and "I've
 * saved it" removes the entry. Nothing is kept anywhere else: the server has only the code's hash.
 * Any failure counts as "not kept" (a blocked site throws even on `window.localStorage`), and a
 * write is read back before the page relies on it.
 */
import type { LicenceProduct } from '@lablo/protocol';
import { isOrderId, isProduct, isVoucherCode } from './order';

/** Each order's key is this and its id. */
export const BUY_KEY_PREFIX = 'lablo.buy.';

/** How long the browser keeps an order's code: 30 days, as long as the server keeps an unpaid order. */
export const KEPT_FOR_MS = 30 * 86_400_000;

/** What the browser keeps for an order: the code, the product it buys, and when to forget it (ms since 1970). */
export interface KeptOrder {
  readonly code: string;
  readonly product: LicenceProduct;
  readonly expires: number;
}

/** The browser's storage; may throw (a blocked site). */
export type StorageOf = () => Storage;

/** Keeps `kept` for `order` and reads it back: true only when the browser now holds it. */
export function keepOrder(storage: StorageOf, order: string, kept: KeptOrder): boolean {
  if (!isOrderId(order)) return false;
  const text = JSON.stringify({ code: kept.code, product: kept.product, expires: kept.expires });
  try {
    const store = storage();
    store.setItem(`${BUY_KEY_PREFIX}${order}`, text);
    return store.getItem(`${BUY_KEY_PREFIX}${order}`) === text;
  } catch {
    return false;
  }
}

/** A stored entry's order, if it's still to be kept at `now`: a code, a product, and an expiry after `now`. */
function liveEntry(text: string | null, now: number): KeptOrder | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { code, product, expires } = value as Record<string, unknown>;
  if (!isVoucherCode(code) || !isProduct(product) || typeof expires !== 'number' || expires <= now) return null;
  return { code, product, expires };
}

/** What the browser kept for `order`, or null (none, unreadable, expired at `now`, or not a code and a product). */
export function keptOrder(storage: StorageOf, order: string, now: number): KeptOrder | null {
  if (!isOrderId(order)) return null;
  let text: string | null;
  try {
    text = storage().getItem(`${BUY_KEY_PREFIX}${order}`);
  } catch {
    return null;
  }
  return liveEntry(text, now);
}

/** Removes `order`'s entry ("I've saved it"); a storage that throws keeps it until the purge. */
export function forgetOrder(storage: StorageOf, order: string): void {
  try {
    storage().removeItem(`${BUY_KEY_PREFIX}${order}`);
  } catch {
    // Kept until it expires.
  }
}

/**
 * Removes this page's entries that are no longer to be kept at `now` (expired, unreadable, or
 * under a key that isn't an order's); the origin's other keys stay. A storage that throws stops
 * the purge where it is.
 */
export function purgeKept(storage: StorageOf, now: number): void {
  try {
    const store = storage();
    const keys: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key !== null && key.startsWith(BUY_KEY_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      if (!isOrderId(key.slice(BUY_KEY_PREFIX.length)) || liveEntry(store.getItem(key), now) === null) store.removeItem(key);
    }
  } catch {
    // What's left is purged on a later load.
  }
}
