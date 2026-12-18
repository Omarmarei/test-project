import type { LicenceSamsungResult } from '@lablo/data/client';
import type { SamsungAsk, SamsungBilling } from '@lablo/platform-tizen/checkout';
import { describe, expect, it } from 'vitest';
import { SAMSUNG_QUERY, checkoutStore, samsungKey } from './samsung-store';

// RELAY step 76a2: licence.js's Samsung store, its key from the household host's `samsungList`.

const KEYED: LicenceSamsungResult = { ok: true, appId: '3201234567890', zone: 'PRD', checkValue: 'cv==' };

/** A billing whose product list answers our two items, recording the calls' app id, check value and zone. */
function billing(): SamsungBilling & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const items = [
    { ItemID: 'LABLO_ONE', ItemTitle: 'Lablo One', Price: 12.99, CurrencyID: 'USD' },
    { ItemID: 'LABLO_HOME', ItemTitle: 'Lablo Home', Price: 24.99, CurrencyID: 'USD' },
  ];
  return {
    calls,
    country: () => 'US',
    getProductsList: (appId, country, size, page, checkValue, zone, onsuccess) => {
      calls.push([appId, checkValue, zone]);
      onsuccess({ apiResult: JSON.stringify({ CPStatus: '100000', ItemDetails: items }) });
    },
    getUserPurchaseList: (appId, customId, country, page, checkValue, zone, onsuccess) => {
      calls.push([appId, checkValue, zone, page]);
      onsuccess({ apiResult: JSON.stringify({ CPStatus: '100000', CPResult: 'EOF', InvoiceDetails: [] }) });
    },
    buyItem: () => undefined,
  };
}

describe('samsungKey', () => {
  it('is the answer’s app id, zone and check value; none for a failure', () => {
    expect(samsungKey(KEYED)).toEqual({ appId: '3201234567890', zone: 'PRD', checkValue: 'cv==' });
    for (const failure of ['refused', 'unknown', 'network', 'status'] as const) expect(samsungKey({ ok: false, failure } as LicenceSamsungResult)).toBeNull();
  });
});

describe('checkoutStore', () => {
  it('makes Samsung’s store asking the host for each list’s key, and using it', async () => {
    const asks: SamsungAsk[] = [];
    const fake = billing();
    const store = checkoutStore(fake, (ask) => {
      asks.push(ask);
      return Promise.resolve(KEYED);
    })!;
    expect(store.id).toBe('samsung');
    expect((await store.products())?.offers.map((offer) => offer.product)).toEqual(['one', 'home']);
    expect(await store.restore('A'.repeat(43))).toEqual({ receipts: [], owned: [] });
    expect(asks).toEqual([
      { list: 'products', country: 'US' },
      { list: 'purchases', country: 'US', page: 1 },
    ]);
    expect(fake.calls).toEqual([
      ['3201234567890', 'cv==', 'PRD'],
      ['3201234567890', 'cv==', 'PRD', 1],
    ]);
  });

  it('has no shelf when the host’s answer is a failure', async () => {
    const fake = billing();
    const store = checkoutStore(fake, () => Promise.resolve({ ok: false, failure: 'refused' }))!;
    expect(await store.products()).toBeNull();
    expect(fake.calls).toEqual([]);
  });

  it('says when its last product list was refused for this TV’s kept terms (`agree`, Task 10): until the next list, whose answer replaces it; a purchase list’s answer changes nothing', async () => {
    const answers: LicenceSamsungResult[] = [{ ok: false, failure: 'agree' }, KEYED, { ok: false, failure: 'refused' }, { ok: false, failure: 'agree' }, { ok: false, failure: 'refused' }];
    const store = checkoutStore(billing(), () => Promise.resolve(answers.shift()!))!;
    expect(store.agreeFirst()).toBe(false);
    expect(await store.products()).toBeNull();
    expect(store.agreeFirst()).toBe(true);
    expect(await store.products()).not.toBeNull();
    expect(store.agreeFirst()).toBe(false);
    expect(await store.products()).toBeNull();
    expect(store.agreeFirst()).toBe(false);
    expect(await store.products()).toBeNull();
    expect(store.agreeFirst()).toBe(true);
    // (A purchase list's refusal leaves the shelf's answer as it was.)
    await store.restore('A'.repeat(43)).catch(() => undefined);
    expect(store.agreeFirst()).toBe(true);
  });

  it('is none without billing or the host’s ask', () => {
    expect(checkoutStore(null, () => Promise.resolve(KEYED))).toBeUndefined();
    expect(checkoutStore(billing(), undefined)).toBeUndefined();
  });

  it('takes the desktop’s `?store=samsung` only as a whole value', () => {
    for (const search of ['?store=samsung', '?a=1&store=samsung', '?store=samsung&country=SA']) expect(SAMSUNG_QUERY.test(search), search).toBe(true);
    for (const search of ['', '?store=samsungx', '?store=paymentwall', '?mystore=samsung', '?store=Samsung']) expect(SAMSUNG_QUERY.test(search), search).toBe(false);
  });
});
