/**
 * The two products as the stores know them (RELAY step 71c1, ADR-016 §G): one id each, the same
 * at both stores. Samsung's invoice names it as its `ItemID`; Paymentwall's pingback as its
 * `goodsid` (the Smart TV SDK's `productId`, steps 71c2 and 75a2). Step 74's runbook registers them
 * in Samsung's DPI portal: the pass as a Consumable (a Limited Period item holds 90 days at most),
 * lifetime as a Non-consumable. If Samsung's portal gives ids of its own, they replace these here.
 */
import { sha256, toBase64Url, utf8 } from '@lablo/crypto';
import type { LicenceProduct } from '@lablo/protocol';
import { LICENCE_PRODUCTS } from '@lablo/protocol';

export const STORE_PRODUCT_IDS: Readonly<Record<LicenceProduct, string>> = { pass: 'LABLO_PASS_1Y', lifetime: 'LABLO_LIFETIME' };

/** The product a store's id names, or null for any other id. */
export function productOfStoreId(id: string): LicenceProduct | null {
  for (const product of LICENCE_PRODUCTS) if (STORE_PRODUCT_IDS[product] === id) return product;
  return null;
}

/**
 * What the server keeps of a store's reference (Samsung's invoice id, Paymentwall's `ref`, the
 * fake store's receipt): b64url(SHA-256) of its text, the licence's `receiptHash`.
 */
export function storeRefHash(ref: string): string {
  return toBase64Url(sha256(utf8(ref)));
}
