import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SamsungAsk, SamsungBilling, SamsungBuyData, SamsungKey, SamsungListData, SamsungZone } from './samsung-checkout';
import {
  SAMSUNG_BUY_MS,
  SAMSUNG_CALL_MS,
  SAMSUNG_CUSTOM_ID_MAX,
  SAMSUNG_INVOICE,
  SAMSUNG_PAGES_MAX,
  SAMSUNG_PAGE_SIZE,
  SAMSUNG_PRODUCT_IDS,
  SAMSUNG_TITLE_MAX,
  createSamsungStore,
  jsonText,
  samsungBilling,
  samsungPrice,
} from './samsung-checkout';

// RELAY step 76a2: Samsung Checkout on the TV (`webapis.billing`), on a fake billing and the
// server's keys (step 76a1's `POST /v1/licence/samsung`, through the licence worker).

const NBSP = String.fromCharCode(160);
/** A household id (43 base64url characters): the custom ID. */
const ID = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const KEY: SamsungKey = { appId: '3201234567890', zone: 'DEV', checkValue: 'products-check==' };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('jsonText (paymentDetails, written by hand)', () => {
  it('writes a JSON string that reads back as the text, in printable ASCII only', () => {
    expect(jsonText('LABLO_ONE')).toBe('"LABLO_ONE"');
    expect(jsonText('')).toBe('""');
    expect(jsonText('a"b' + String.fromCharCode(92) + 'c')).toBe('"a' + String.fromCharCode(92) + '"b' + String.fromCharCode(92, 92) + 'c"');
    expect(jsonText(String.fromCharCode(10))).toBe('"' + String.fromCharCode(92) + 'u000a"');
    expect(jsonText(String.fromCharCode(0x0644))).toBe('"' + String.fromCharCode(92) + 'u0644"');
    // Every UTF-16 code unit, in chunks: each reads back, and the text holds nothing outside ' '..'~'.
    for (let start = 0; start < 0x10000; start += 4096) {
      const units: number[] = [];
      for (let code = start; code < start + 4096; code++) units.push(code);
      const text = String.fromCharCode(...units);
      const written = jsonText(text);
      expect(JSON.parse(written)).toBe(text);
      for (let i = 0; i < written.length; i++) {
        const code = written.charCodeAt(i);
        expect(code >= 32 && code <= 126, String(code)).toBe(true);
      }
    }
    const title = 'Lablo «مدى الحياة» ' + String.fromCharCode(0xd83d, 0xdcfa);
    expect(JSON.parse(jsonText(title))).toBe(title);
  });
});

describe('samsungPrice', () => {
  it('writes the price in its currency, in English', () => {
    expect(samsungPrice(19.99, 'USD')).toBe('$19.99');
    expect(samsungPrice('73.49', 'AED')).toBe('AED' + NBSP + '73.49');
    expect(samsungPrice(24.99, 'CAD')).toBe('CA$24.99');
    expect(samsungPrice(15, 'USD')).toBe('$15.00');
    expect(samsungPrice(0.01, 'SAR')).toBe('SAR' + NBSP + '0.01');
  });

  it('gives none without a price above zero and a currency code', () => {
    const cases: ReadonlyArray<readonly [unknown, unknown]> = [
      [0, 'USD'],
      [-1, 'USD'],
      ['abc', 'USD'],
      ['', 'USD'],
      [Infinity, 'USD'],
      [NaN, 'USD'],
      [true, 'USD'],
      [undefined, 'USD'],
      [null, 'USD'],
      [19.99, undefined],
      [19.99, 'usd'],
      [19.99, 'US'],
      [19.99, 'USDD'],
      [19.99, 840],
    ];
    for (const [price, currency] of cases) expect(samsungPrice(price, currency), String(price) + ' ' + String(currency)).toBeNull();
  });
});

interface Item {
  readonly ItemID?: unknown;
  readonly ItemTitle?: unknown;
  readonly Price?: unknown;
  readonly CurrencyID?: unknown;
}

const ONE: Item = { ItemID: 'LABLO_ONE', ItemTitle: 'Lablo One', Price: 12.99, CurrencyID: 'USD' };
const HOME: Item = { ItemID: 'LABLO_HOME', ItemTitle: 'Lablo Home', Price: 24.99, CurrencyID: 'USD' };
/** The upgrade (step 90c2), as the DPI portal lists it. */
const UPGRADE: Item = { ItemID: 'LABLO_HOME_UPGRADE', ItemTitle: 'Lablo One to Home', Price: 12, CurrencyID: 'USD' };

/** A product list's answer as `getProductsList` gives it: `apiResult`, a JSON string. */
function productList(items: readonly Item[], fields: Record<string, unknown> = {}): SamsungListData {
  return { apiResult: JSON.stringify({ CPStatus: '100000', CPResult: 'EOF', TotalCount: items.length, CheckValue: 'x', ItemDetails: items, ...fields }) };
}

interface Invoice {
  readonly InvoiceID?: unknown;
  readonly ItemID?: unknown;
  readonly CancelStatus?: unknown;
  readonly AppliedStatus?: unknown;
}

/** A purchase list's page: `hasNext:TRUE` when more follow. */
function purchaseList(invoices: readonly Invoice[], more: boolean, fields: Record<string, unknown> = {}): SamsungListData {
  return { apiResult: JSON.stringify({ CPStatus: '100000', CPResult: more ? 'hasNext:TRUE' : 'EOF', TotalCount: invoices.length, CheckValue: 'x', InvoiceDetails: invoices, ...fields }) };
}

const invoice = (id: string, item: string, cancelled: unknown = false, applied: unknown = false): Invoice => ({ InvoiceID: id, ItemID: item, CancelStatus: cancelled, AppliedStatus: applied });

type Answer<T> = T | 'error' | 'throw' | 'never';

/** A billing as `webapis.billing` and `productinfo`'s country: answers the test gives, and every call. */
function fakeBilling(options: { country?: unknown | 'throw'; products?: Answer<SamsungListData>; pages?: ReadonlyArray<Answer<SamsungListData>>; buy?: Answer<SamsungBuyData> } = {}) {
  const calls: Array<{ readonly call: string; readonly args: readonly unknown[] }> = [];
  const late: Array<() => void> = [];
  const settle = <T>(answer: Answer<T> | undefined, ok: (data: T) => void, fail: (error: unknown) => void): void => {
    if (answer === undefined || answer === 'error') fail({ name: 'Error', message: 'failed' });
    else if (answer === 'throw') throw new Error('billing threw');
    else if (answer === 'never') late.push(() => fail({ name: 'late' }));
    else ok(answer);
  };
  const billing: SamsungBilling = {
    country() {
      calls.push({ call: 'country', args: [] });
      if (options.country === 'throw') throw new Error('no country');
      return 'country' in options ? options.country : 'ae';
    },
    getProductsList(appId, countryCode, pageSize, pageNumber, checkValue, serverType, onsuccess, onerror) {
      calls.push({ call: 'getProductsList', args: [appId, countryCode, pageSize, pageNumber, checkValue, serverType] });
      settle(options.products ?? productList([HOME, ONE]), onsuccess, onerror);
    },
    getUserPurchaseList(appId, customId, countryCode, pageNumber, checkValue, serverType, onsuccess, onerror) {
      calls.push({ call: 'getUserPurchaseList', args: [appId, customId, countryCode, pageNumber, checkValue, serverType] });
      settle((options.pages ?? [purchaseList([], false)])[pageNumber - 1], onsuccess, onerror);
    },
    buyItem(appId, serverType, paymentDetails, onsuccess, onerror) {
      calls.push({ call: 'buyItem', args: [appId, serverType, paymentDetails] });
      settle(options.buy ?? { payResult: 'SUCCESS', payDetail: '{"InvoiceID":"DP0001"}' }, onsuccess, onerror);
    },
  };
  return { billing, calls, late, named: (call: string) => calls.filter((one) => one.call === call).map((one) => one.args) };
}

/** The server's keys: the product list's `KEY`, each purchase page's its own check value. */
function fakeKeys(answer: (ask: SamsungAsk) => SamsungKey | null | 'throw' = (ask) => (ask.list === 'products' ? KEY : { ...KEY, checkValue: 'page-' + ask.page })) {
  const asks: SamsungAsk[] = [];
  const keys = (ask: SamsungAsk): Promise<SamsungKey | null> => {
    asks.push(ask);
    const given = answer(ask);
    return given === 'throw' ? Promise.reject(new Error('no worker')) : Promise.resolve(given);
  };
  return { keys, asks };
}

describe('the Samsung store: the shelf', () => {
  it('asks the server for the product list’s key in the TV’s country, then lists the products in our order at English prices', async () => {
    const fake = fakeBilling({ products: productList([HOME, { ItemID: 'OTHER', ItemTitle: 'x', Price: 1, CurrencyID: 'USD' }, ONE]) });
    const server = fakeKeys();
    const store = createSamsungStore({ billing: fake.billing, keys: server.keys });
    expect(store.id).toBe('samsung');
    expect(await store.products()).toEqual({ country: 'AE', offers: [{ product: 'one', price: '$12.99' }, { product: 'home', price: '$24.99' }] });
    expect(server.asks).toEqual([{ list: 'products', country: 'AE' }]);
    expect(fake.named('getProductsList')).toEqual([[KEY.appId, 'AE', SAMSUNG_PAGE_SIZE, 1, KEY.checkValue, 'DEV']]);
    expect(SAMSUNG_PAGE_SIZE).toBe(100);
    expect(SAMSUNG_PRODUCT_IDS).toEqual({ one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' });
  });

  it('lists the upgrade where Samsung sells it (step 90c2), after One and Home, and buys it by its item', async () => {
    const fake = fakeBilling({ products: productList([UPGRADE, HOME, ONE]), buy: { payResult: 'SUCCESS', payDetail: JSON.stringify({ InvoiceID: 'DP-up' }) } });
    const store = createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys });
    expect(await store.products()).toEqual({ country: 'AE', offers: [{ product: 'one', price: '$12.99' }, { product: 'home', price: '$24.99' }, { product: 'upgrade', price: '$12.00' }] });
    expect(await store.buy('upgrade', ID)).toEqual({ ok: true, receipt: 'DP-up' });
    expect(JSON.parse(fake.named('buyItem')[0]![2] as string)).toMatchObject({ OrderItemID: 'LABLO_HOME_UPGRADE', OrderTitle: 'Lablo One to Home', OrderTotal: '12', OrderCurrencyID: 'USD' });
  });

  it('reads an answer given as an object, and a status given as a number', async () => {
    const fake = fakeBilling({ products: { apiResult: { CPStatus: 100000, ItemDetails: [{ ...ONE, Price: '73.49', CurrencyID: 'AED' }] } } });
    const store = createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys });
    expect(await store.products()).toEqual({ country: 'AE', offers: [{ product: 'one', price: 'AED' + NBSP + '73.49' }] });
  });

  it('leaves out an item without a price above zero or a currency code', async () => {
    const fake = fakeBilling({ products: productList([{ ...ONE, Price: 0 }, HOME]) });
    const store = createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys });
    expect(await store.products()).toEqual({ country: 'AE', offers: [{ product: 'home', price: '$24.99' }] });
    const other = createSamsungStore({ billing: fakeBilling({ products: productList([ONE, { ...HOME, CurrencyID: 'usd' }]) }).billing, keys: fakeKeys().keys });
    expect(await other.products()).toEqual({ country: 'AE', offers: [{ product: 'one', price: '$12.99' }] });
  });

  it('has no shelf without the TV’s two-letter country, and asks nothing then', async () => {
    for (const country of [undefined, null, '', 'A', 'USA', 'a1', 840, 'throw']) {
      const fake = fakeBilling({ country });
      const server = fakeKeys();
      expect(await createSamsungStore({ billing: fake.billing, keys: server.keys }).products(), String(country)).toBeNull();
      expect(server.asks, String(country)).toEqual([]);
      expect(fake.named('getProductsList'), String(country)).toEqual([]);
    }
    const lower = fakeBilling({ country: 'sa' });
    expect((await createSamsungStore({ billing: lower.billing, keys: fakeKeys().keys }).products())?.country).toBe('SA');
  });

  it('has no shelf when the server gives no key, or fails, and calls Samsung for none then', async () => {
    for (const answer of [null, 'throw'] as const) {
      const fake = fakeBilling();
      expect(await createSamsungStore({ billing: fake.billing, keys: fakeKeys(() => answer).keys }).products()).toBeNull();
      expect(fake.named('getProductsList')).toEqual([]);
    }
  });

  it('has no shelf when Samsung’s list fails, throws, isn’t a success, or holds none of our products', async () => {
    const answers: Array<Answer<SamsungListData>> = [
      'error',
      'throw',
      productList([ONE, HOME], { CPStatus: '400111' }),
      productList([ONE, HOME], { CPStatus: undefined }),
      productList([ONE, HOME], { ItemDetails: undefined }),
      productList([ONE, HOME], { ItemDetails: { 0: ONE } }),
      productList([]),
      productList([{ ...ONE, ItemID: 'lablo_one' }]),
      // The old products' ids (before decision 20) are no longer ours.
      productList([{ ...ONE, ItemID: 'LABLO_PASS_1Y' }, { ...HOME, ItemID: 'LABLO_LIFETIME' }]),
      { apiResult: '{"CPStatus":"100000",' },
      { apiResult: '"100000"' },
      { apiResult: 'null' },
      { apiResult: 7 },
      {},
    ];
    for (const products of answers) {
      const store = createSamsungStore({ billing: fakeBilling({ products }).billing, keys: fakeKeys().keys });
      expect(await store.products(), JSON.stringify(products)).toBeNull();
    }
  });

  it('gives up on a list with no answer after SAMSUNG_CALL_MS', async () => {
    vi.useFakeTimers();
    const fake = fakeBilling({ products: 'never' });
    const store = createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys });
    let shelf: unknown = 'pending';
    void store.products().then((found) => {
      shelf = found;
    });
    await vi.advanceTimersByTimeAsync(SAMSUNG_CALL_MS - 1);
    expect(shelf).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(shelf).toBeNull();
    expect(SAMSUNG_CALL_MS).toBe(20_000);
    // Its late answer changes nothing.
    fake.late.forEach((answer) => answer());
  });
});

/** A store with a shelf read, and its billing. */
async function shelved(options: Parameters<typeof fakeBilling>[0] = {}, key: SamsungKey = KEY) {
  const fake = fakeBilling(options);
  const server = fakeKeys((ask) => (ask.list === 'products' ? key : { ...key, checkValue: 'page-' + ask.page }));
  const store = createSamsungStore({ billing: fake.billing, keys: server.keys });
  expect(await store.products()).not.toBeNull();
  return { ...fake, store, asks: server.asks };
}

describe('the Samsung store: a purchase', () => {
  it('buys the shelf’s item for the household: the order’s five fields, then the invoice id as the receipt', async () => {
    const t = await shelved();
    expect(await t.store.buy('home', ID)).toEqual({ ok: true, receipt: 'DP0001' });
    const [args] = t.named('buyItem');
    expect(args!.slice(0, 2)).toEqual([KEY.appId, 'DEV']);
    const details = args![2] as string;
    expect(JSON.parse(details)).toEqual({ OrderItemID: 'LABLO_HOME', OrderTitle: 'Lablo Home', OrderTotal: '24.99', OrderCurrencyID: 'USD', OrderCustomID: ID });
    expect(Object.keys(JSON.parse(details) as object)).toEqual(['OrderItemID', 'OrderTitle', 'OrderTotal', 'OrderCurrencyID', 'OrderCustomID']);
    const one = await shelved({ buy: { payResult: 'SUCCESS', payDetail: { InvoiceID: 'DP0002' } } });
    expect(await one.store.buy('one', ID)).toEqual({ ok: true, receipt: 'DP0002' });
    expect(JSON.parse(one.named('buyItem')[0]![2] as string)).toMatchObject({ OrderItemID: 'LABLO_ONE', OrderTitle: 'Lablo One', OrderTotal: '12.99' });
  });

  it('uses the shelf’s app id and zone', async () => {
    const t = await shelved({}, { appId: '3209999999999', zone: 'PRD', checkValue: 'c' });
    await t.store.buy('one', ID);
    expect(t.named('buyItem')[0]!.slice(0, 2)).toEqual(['3209999999999', 'PRD']);
  });

  it('writes the total as Samsung’s sample does (`Price.toString()`), and the title cut to SAMSUNG_TITLE_MAX', async () => {
    const title = '"Lablo" ' + 'ل'.repeat(150);
    const t = await shelved({ products: productList([{ ...ONE, Price: 20, ItemTitle: title }, { ...HOME, Price: '49.90' }]) });
    await t.store.buy('one', ID);
    await t.store.buy('home', ID);
    const [one, home] = t.named('buyItem').map((args) => JSON.parse(args[2] as string) as Record<string, string>);
    expect(one!.OrderTotal).toBe('20');
    expect(one!.OrderTitle).toBe(title.slice(0, SAMSUNG_TITLE_MAX));
    expect(home!.OrderTotal).toBe('49.90');
    expect(SAMSUNG_TITLE_MAX).toBe(100);
  });

  it('names the item by its id when it has no title', async () => {
    const t = await shelved({ products: productList([{ ...ONE, ItemTitle: undefined }, { ...HOME, ItemTitle: '' }]) });
    await t.store.buy('one', ID);
    await t.store.buy('home', ID);
    expect(t.named('buyItem').map((args) => (JSON.parse(args[2] as string) as Record<string, string>).OrderTitle)).toEqual(['LABLO_ONE', 'LABLO_HOME']);
  });

  it('is cancelled on CANCEL, and fails on anything else', async () => {
    expect(await (await shelved({ buy: { payResult: 'CANCEL' } })).store.buy('one', ID)).toEqual({ ok: false, failure: 'cancelled' });
    for (const buy of [{ payResult: 'FAILED' }, { payResult: 'cancel' }, { payResult: '' }, {}, 'error', 'throw'] as Array<Answer<SamsungBuyData>>) {
      expect(await (await shelved({ buy })).store.buy('one', ID), JSON.stringify(buy)).toEqual({ ok: false, failure: 'failed' });
    }
  });

  it('fails with no call before a shelf, for a product not on it, or a custom ID out of 1..SAMSUNG_CUSTOM_ID_MAX', async () => {
    const none = fakeBilling();
    expect(await createSamsungStore({ billing: none.billing, keys: fakeKeys().keys }).buy('one', ID)).toEqual({ ok: false, failure: 'failed' });
    expect(none.named('buyItem')).toEqual([]);
    const one = await shelved({ products: productList([ONE]) });
    expect(await one.store.buy('home', ID)).toEqual({ ok: false, failure: 'failed' });
    for (const id of ['', 'a'.repeat(SAMSUNG_CUSTOM_ID_MAX + 1)]) expect(await one.store.buy('one', id)).toEqual({ ok: false, failure: 'failed' });
    expect(one.named('buyItem')).toEqual([]);
    expect(await one.store.buy('one', 'a'.repeat(SAMSUNG_CUSTOM_ID_MAX))).toEqual({ ok: true, receipt: 'DP0001' });
    expect(SAMSUNG_CUSTOM_ID_MAX).toBe(100);
  });

  it('sells nothing after a shelf read that found none', async () => {
    const fake = fakeBilling();
    let products: Answer<SamsungListData> = productList([ONE, HOME]);
    const billing: SamsungBilling = { ...fake.billing, getProductsList: (...args) => (products === 'error' ? args[7]({}) : args[6](products as SamsungListData)) };
    const store = createSamsungStore({ billing, keys: fakeKeys().keys });
    expect(await store.products()).not.toBeNull();
    products = 'error';
    expect(await store.products()).toBeNull();
    expect(await store.buy('one', ID)).toEqual({ ok: false, failure: 'failed' });
    expect(fake.named('buyItem')).toEqual([]);
  });

  it('paid without a readable invoice id: the purchase list’s unapplied invoice of that product', async () => {
    const pages = [purchaseList([invoice('DP-old', 'LABLO_ONE', false, true), invoice('DP-other', 'LABLO_ONE'), invoice('DP-new', 'LABLO_HOME')], false)];
    for (const payDetail of [undefined, '', 'DP-new', '{"InvoiceID":"DP new"}', '{"InvoiceID":7}', '{', { InvoiceID: 'x'.repeat(129) }, null]) {
      const t = await shelved({ buy: { payResult: 'SUCCESS', payDetail }, pages });
      expect(await t.store.buy('home', ID), String(payDetail)).toEqual({ ok: true, receipt: 'DP-new' });
      expect(t.asks.slice(1)).toEqual([{ list: 'purchases', country: 'AE', page: 1 }]);
    }
    const none = await shelved({ buy: { payResult: 'SUCCESS' }, pages: [purchaseList([invoice('DP-other', 'LABLO_ONE')], false)] });
    expect(await none.store.buy('home', ID)).toEqual({ ok: false, failure: 'failed' });
  });

  it('fails a purchase with no answer after SAMSUNG_BUY_MS (its invoice comes back by restore)', async () => {
    vi.useFakeTimers();
    const t = await shelved({ buy: 'never' });
    let bought: unknown = 'pending';
    void t.store.buy('one', ID).then((answer) => {
      bought = answer;
    });
    await vi.advanceTimersByTimeAsync(SAMSUNG_BUY_MS - 1);
    expect(bought).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(bought).toEqual({ ok: false, failure: 'failed' });
    expect(SAMSUNG_BUY_MS).toBe(15 * 60_000);
    t.late.forEach((answer) => answer());
  });
});

describe('the Samsung store: restore', () => {
  it('reads the household’s purchase list page by page, a key for each: our unapplied, uncancelled invoices, and the products applied', async () => {
    const fake = fakeBilling({
      pages: [
        purchaseList([invoice('DP1', 'LABLO_ONE'), invoice('DP2', 'LABLO_HOME', true), invoice('DP3', 'LABLO_HOME', false, true), invoice('DP4', 'OTHER')], true),
        purchaseList([invoice('DP5', 'LABLO_HOME', 'false', 'false'), invoice('DP6', 'LABLO_ONE', 'true'), invoice('DP7', 'LABLO_ONE', false, 'true'), invoice('DP1', 'LABLO_ONE')], false),
      ],
    });
    const server = fakeKeys();
    const store = createSamsungStore({ billing: fake.billing, keys: server.keys });
    expect(await store.restore(ID)).toEqual({
      receipts: [
        { product: 'one', receipt: 'DP1' },
        { product: 'home', receipt: 'DP5' },
      ],
      owned: ['home', 'one'],
    });
    expect(server.asks).toEqual([
      { list: 'purchases', country: 'AE', page: 1 },
      { list: 'purchases', country: 'AE', page: 2 },
    ]);
    expect(fake.named('getUserPurchaseList')).toEqual([
      [KEY.appId, ID, 'AE', 1, 'page-1', 'DEV'],
      [KEY.appId, ID, 'AE', 2, 'page-2', 'DEV'],
    ]);
  });

  it('leaves out an invoice id the server wouldn’t take (protocol’s storeRef)', async () => {
    const ids: unknown[] = ['DP 1', 'DP.1', '', 'x'.repeat(129), 7, null, undefined];
    const fake = fakeBilling({ pages: [purchaseList([...ids.map((id) => ({ InvoiceID: id, ItemID: 'LABLO_ONE', CancelStatus: false, AppliedStatus: false })), invoice('x'.repeat(128), 'LABLO_ONE')], false)] });
    expect(await createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys }).restore(ID)).toEqual({ receipts: [{ product: 'one', receipt: 'x'.repeat(128) }], owned: [] });
    expect(SAMSUNG_INVOICE.test('a-Z_9')).toBe(true);
  });

  it('names a product as owned once, from an applied invoice not cancelled, whatever its invoice id (step 90b3b)', async () => {
    const applied = [invoice('DP1', 'LABLO_ONE', false, true), invoice('DP1', 'LABLO_ONE', 'false', 'true'), { InvoiceID: 'DP 2', ItemID: 'LABLO_ONE', CancelStatus: false, AppliedStatus: true }, invoice('DP3', 'OTHER', false, true)];
    const one = fakeBilling({ pages: [purchaseList(applied, false)] });
    expect(await createSamsungStore({ billing: one.billing, keys: fakeKeys().keys }).restore(ID)).toEqual({ receipts: [], owned: ['one'] });
    const cancelled = fakeBilling({ pages: [purchaseList([invoice('DP4', 'LABLO_ONE', true, true), invoice('DP5', 'LABLO_HOME', 'true', 'true'), invoice('DP6', 'LABLO_ONE', true)], false)] });
    expect(await createSamsungStore({ billing: cancelled.billing, keys: fakeKeys().keys }).restore(ID)).toEqual({ receipts: [], owned: [] });
    const unapplied = fakeBilling({ pages: [purchaseList([invoice('DP7', 'LABLO_ONE', false, 'false'), invoice('DP8', 'LABLO_HOME', false, true)], false)] });
    expect(await createSamsungStore({ billing: unapplied.billing, keys: fakeKeys().keys }).restore(ID)).toEqual({ receipts: [{ product: 'one', receipt: 'DP7' }], owned: ['home'] });
  });

  it('stops after SAMSUNG_PAGES_MAX pages', async () => {
    const pages = Array.from({ length: SAMSUNG_PAGES_MAX + 2 }, (_, i) => purchaseList([invoice('DP' + (i + 1), 'LABLO_ONE')], true));
    const fake = fakeBilling({ pages });
    const found = await createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys }).restore(ID);
    expect(found.receipts).toHaveLength(SAMSUNG_PAGES_MAX);
    expect(fake.named('getUserPurchaseList')).toHaveLength(SAMSUNG_PAGES_MAX);
    expect(SAMSUNG_PAGES_MAX).toBe(20);
  });

  it('gives none for "Your Invoice Not Found", after one page', async () => {
    const fake = fakeBilling({ pages: [{ apiResult: JSON.stringify({ CPStatus: '100000', CPResult: 'Your Invoice Not Found', TotalCount: 0 }) }, purchaseList([invoice('DP9', 'LABLO_ONE')], false)] });
    expect(await createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys }).restore(ID)).toEqual({ receipts: [], owned: [] });
    expect(fake.named('getUserPurchaseList')).toHaveLength(1);
  });

  it('stops at a failure with what it found before', async () => {
    const first = purchaseList([invoice('DP1', 'LABLO_ONE'), invoice('DP0', 'LABLO_HOME', false, true)], true);
    const third = purchaseList([invoice('DP3', 'LABLO_ONE'), invoice('DP4', 'LABLO_ONE', false, true)], false);
    const before = { receipts: [{ product: 'one', receipt: 'DP1' }], owned: ['home'] };
    for (const second of ['error', 'throw', purchaseList([invoice('DP2', 'LABLO_ONE')], true, { CPStatus: '400111' }), { apiResult: '{' }] as Array<Answer<SamsungListData>>) {
      const fake = fakeBilling({ pages: [first, second, third] });
      expect(await createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys }).restore(ID), JSON.stringify(second)).toEqual(before);
    }
    for (const answer of [null, 'throw'] as const) {
      const fake = fakeBilling({ pages: [first, third] });
      const keys = fakeKeys((ask) => (ask.list === 'purchases' && ask.page === 2 ? answer : KEY));
      expect(await createSamsungStore({ billing: fake.billing, keys: keys.keys }).restore(ID)).toEqual(before);
      expect(fake.named('getUserPurchaseList')).toHaveLength(1);
    }
  });

  it('stops at a page with no answer after SAMSUNG_CALL_MS', async () => {
    vi.useFakeTimers();
    const fake = fakeBilling({ pages: [purchaseList([invoice('DP1', 'LABLO_ONE')], true), 'never'] });
    let found: unknown = 'pending';
    void createSamsungStore({ billing: fake.billing, keys: fakeKeys().keys })
      .restore(ID)
      .then((given) => {
        found = given;
      });
    await vi.advanceTimersByTimeAsync(SAMSUNG_CALL_MS - 1);
    expect(found).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(found).toEqual({ receipts: [{ product: 'one', receipt: 'DP1' }], owned: [] });
  });

  it('asks nothing without the TV’s country or with a custom ID out of 1..SAMSUNG_CUSTOM_ID_MAX', async () => {
    for (const [country, id] of [['USA', ID], ['throw', ID], ['ae', ''], ['ae', 'a'.repeat(SAMSUNG_CUSTOM_ID_MAX + 1)]] as const) {
      const fake = fakeBilling({ country, pages: [purchaseList([invoice('DP1', 'LABLO_ONE')], false)] });
      const server = fakeKeys();
      expect(await createSamsungStore({ billing: fake.billing, keys: server.keys }).restore(id), country + ' ' + id.length).toEqual({ receipts: [], owned: [] });
      expect(server.asks).toEqual([]);
      expect(fake.named('getUserPurchaseList')).toEqual([]);
    }
  });
});

describe('samsungBilling (the webapis side)', () => {
  const ZONE: SamsungZone = 'DEV';

  function webapis() {
    const seen: Array<{ readonly self: unknown; readonly call: string; readonly args: readonly unknown[] }> = [];
    const billing = {
      getProductsList(...args: unknown[]) {
        seen.push({ self: this, call: 'getProductsList', args });
      },
      getUserPurchaseList(...args: unknown[]) {
        seen.push({ self: this, call: 'getUserPurchaseList', args });
      },
      buyItem(...args: unknown[]) {
        seen.push({ self: this, call: 'buyItem', args });
      },
    };
    const productinfo = {
      ProductInfoConfigKey: { CONFIG_KEY_SERVICE_COUNTRY: 7 },
      getSystemConfig(key: unknown) {
        seen.push({ self: this, call: 'getSystemConfig', args: [key] });
        return 'US';
      },
    };
    return { seen, billing, productinfo };
  }

  it('is null without webapis, billing, one of its three calls, or productinfo’s getSystemConfig', () => {
    expect(samsungBilling({})).toBeNull();
    const { billing, productinfo } = webapis();
    expect(samsungBilling({ webapis: { productinfo } })).toBeNull();
    expect(samsungBilling({ webapis: { billing } })).toBeNull();
    expect(samsungBilling({ webapis: { billing, productinfo: { ProductInfoConfigKey: productinfo.ProductInfoConfigKey } } })).toBeNull();
    for (const call of ['getProductsList', 'getUserPurchaseList', 'buyItem'] as const) {
      expect(samsungBilling({ webapis: { billing: { ...billing, [call]: undefined }, productinfo } }), call).toBeNull();
    }
  });

  it('reads the service country by its key, and passes each call through to billing as its method', () => {
    const api = webapis();
    const billing = samsungBilling({ webapis: { billing: api.billing, productinfo: api.productinfo } })!;
    expect(billing.country()).toBe('US');
    const ok = (): void => undefined;
    const fail = (): void => undefined;
    billing.getProductsList('app', 'US', 100, 1, 'cv', ZONE, ok, fail);
    billing.getUserPurchaseList('app', ID, 'US', 2, 'cv2', ZONE, ok, fail);
    billing.buyItem('app', ZONE, '{}', ok, fail);
    expect(api.seen).toEqual([
      { self: api.productinfo, call: 'getSystemConfig', args: [7] },
      { self: api.billing, call: 'getProductsList', args: ['app', 'US', 100, 1, 'cv', ZONE, ok, fail] },
      { self: api.billing, call: 'getUserPurchaseList', args: ['app', ID, 'US', 2, 'cv2', ZONE, ok, fail] },
      { self: api.billing, call: 'buyItem', args: ['app', ZONE, '{}', ok, fail] },
    ]);
  });
});
