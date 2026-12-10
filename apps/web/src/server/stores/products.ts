/**
 * The products as the stores know them (RELAY step 71c1, ADR-016 §G; decision 20, step 90b1): one
 * id each, the same at both stores. Samsung's invoice names it as its `ItemID`; Paymentwall's
 * pingback as its `goodsid` (the Smart TV SDK's `productId`, steps 71c2 and 75a2). Samsung's DPI
 * portal lists all three as Non-consumables (Omar's Q5). If Samsung's portal gives ids of its own,
 * they replace these here.
 */
import { sha256, toBase64Url, utf8 } from '@lablo/crypto';
import type { LicenceProduct } from '@lablo/protocol';
import { LICENCE_PRODUCTS } from '@lablo/protocol';

export const STORE_PRODUCT_IDS: Readonly<Record<LicenceProduct, string>> = { one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' };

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
