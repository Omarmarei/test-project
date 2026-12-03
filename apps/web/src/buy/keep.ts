/**
 * The order's code, kept in the tab while the buyer pays (RELAY step 78w3). The tab goes to
 * Paymentwall's widget and comes back to `/buy?order=<id>`; `sessionStorage` lives as long as the
 * tab, so the page that comes back can show the code. Nothing is kept anywhere else: the server
 * has only the code's hash. Any failure counts as "not kept" (a blocked site throws even on
 * `window.sessionStorage`), and a write is read back before the page relies on it.
 */
import type { LicenceProduct } from '@lablo/protocol';
import { isOrderId, isProduct, isVoucherCode } from './order';

/** Each order's key is this and its id. */
export const BUY_KEY_PREFIX = 'lablo.buy.';

/** What the tab keeps for an order: the code and the product it buys. */
export interface KeptOrder {
  readonly code: string;
  readonly product: LicenceProduct;
}

/** The tab's storage; may throw (a blocked site). */
export type StorageOf = () => Storage;

/** Keeps `kept` for `order` and reads it back: true only when the tab now holds it. */
export function keepOrder(storage: StorageOf, order: string, kept: KeptOrder): boolean {
  if (!isOrderId(order)) return false;
  const text = JSON.stringify({ code: kept.code, product: kept.product });
  try {
    const store = storage();
    store.setItem(`${BUY_KEY_PREFIX}${order}`, text);
    return store.getItem(`${BUY_KEY_PREFIX}${order}`) === text;
  } catch {
    return false;
  }
}

/** What the tab kept for `order`, or null (none, unreadable, or not a code and a product). */
export function keptOrder(storage: StorageOf, order: string): KeptOrder | null {
  if (!isOrderId(order)) return null;
  let value: unknown;
  try {
    const text = storage().getItem(`${BUY_KEY_PREFIX}${order}`);
    if (text === null) return null;
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { code, product } = value as Record<string, unknown>;
  return isVoucherCode(code) && isProduct(product) ? { code, product } : null;
}
