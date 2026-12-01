import { describe, expect, it } from 'vitest';
import { LICENCE_PRODUCTS, PURCHASE_STORES, SAMSUNG_LIST_PAGES_MAX, purchaseRequestSchema, storeRef } from '../packages/protocol/src/licence';
import { STORE_IDS, STORE_PRODUCTS } from '../packages/platform-api/src/index';
import { PAYMENTWALL_PRODUCT_IDS } from '../packages/platform-webos/src/paymentwall';
import { SAMSUNG_INVOICE, SAMSUNG_PAGES_MAX, SAMSUNG_PRODUCT_IDS } from '../packages/platform-tizen/src/samsung-checkout';
import { STORE_PRODUCT_IDS } from '../apps/web/src/server/stores/products';

// RELAY step 74a2: platform-api's `Store` imports no protocol, so its lists are pinned to the server's here.

describe("platform-api's store lists", () => {
  it('sells exactly the products the server licenses (Omar’s decision 2), in its order', () => {
    expect([...STORE_PRODUCTS]).toEqual([...LICENCE_PRODUCTS]);
    expect([...STORE_PRODUCTS]).toEqual(['pass', 'lifetime']);
  });

  it('names exactly the stores whose receipt the purchase route takes', () => {
    expect([...STORE_IDS]).toEqual([...PURCHASE_STORES]);
    expect([...STORE_IDS]).toEqual(['samsung', 'fake']);
    const fields = { tvId: 'A'.repeat(43), secret: 'A'.repeat(43), platform: 'browser', appVersion: '1.1.0', householdId: 'A'.repeat(43), auth: 'A'.repeat(43), country: 'SA', product: 'pass', receipt: 'r' };
    for (const store of STORE_IDS) expect(purchaseRequestSchema.safeParse({ ...fields, store }).success, store).toBe(true);
    expect(purchaseRequestSchema.safeParse({ ...fields, store: 'paymentwall' }).success).toBe(false);
  });

  it("has the TV ask Paymentwall for the products by the ids the server's pingback reads (step 75a2)", () => {
    expect(PAYMENTWALL_PRODUCT_IDS).toEqual(STORE_PRODUCT_IDS);
  });

  it("has the TV read Samsung's lists by the server's ids, pages and receipts (step 76a2)", () => {
    expect(SAMSUNG_PRODUCT_IDS).toEqual(STORE_PRODUCT_IDS);
    expect(SAMSUNG_PAGES_MAX).toBe(SAMSUNG_LIST_PAGES_MAX);
    const refs = ['DP0001', 'a-Z_9', 'x'.repeat(128), 'x'.repeat(129), '', 'DP 1', 'DP.1', 'DP/1', 'DP+1', 'DP=1', 'DP' + String.fromCharCode(10)];
    for (const ref of refs) expect(SAMSUNG_INVOICE.test(ref), ref).toBe(storeRef.safeParse(ref).success);
  });
});
