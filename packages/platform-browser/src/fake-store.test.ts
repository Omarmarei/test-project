import { STORE_PRODUCTS } from '@lablo/platform-api';
import { describe, expect, it } from 'vitest';
import { FAKE_STORE_PRICES, createFakeStore } from './fake-store';

// RELAY step 74a2: the desktop's store, which e2e and `pnpm dev` buy in; the page's query steers it.

/** Random bytes that say how many receipts came before: 0x00…, then 0x01…. */
function counting() {
  let n = 0;
  return (length: number): Uint8Array => new Uint8Array(length).fill(n++);
}
const HOUSEHOLD = 'A'.repeat(43);
/** protocol's `storeRef`: what the purchase route takes. */
const STORE_REF = /^[A-Za-z0-9_-]{1,128}$/;

describe('createFakeStore', () => {
  it('keeps its made-up prices by value', () => {
    expect(FAKE_STORE_PRICES).toEqual({ one: 'US$12.99', home: 'US$24.99', upgrade: 'US$12.00' });
  });

  it('is the `fake` store, and sells every product at its made-up prices in the US by default (the upgrade too: step 90c2)', async () => {
    const store = createFakeStore({ search: '' });
    expect(store.id).toBe('fake');
    expect(await store.products()).toEqual({
      country: 'US',
      offers: [
        { product: 'one', price: 'US$12.99' },
        { product: 'home', price: 'US$24.99' },
        { product: 'upgrade', price: 'US$12.00' },
      ],
    });
  });

  it('takes the prices and the country from the page’s query, the store’s own text as it is', async () => {
    const search = '?country=SA&store-one=' + encodeURIComponent('٤٩ ر.س.') + '&store-home=' + encodeURIComponent('SAR 94,00') + '&store-upgrade=' + encodeURIComponent('SAR 45,00');
    expect(await createFakeStore({ search }).products()).toEqual({
      country: 'SA',
      offers: [
        { product: 'one', price: '٤٩ ر.س.' },
        { product: 'home', price: 'SAR 94,00' },
        { product: 'upgrade', price: 'SAR 45,00' },
      ],
    });
    // The old products' names (before decision 20) steer nothing.
    const old = '?store-pass=' + encodeURIComponent('SAR 1') + '&store-lifetime=';
    expect((await createFakeStore({ search: old }).products())!.offers).toEqual([
      { product: 'one', price: 'US$12.99' },
      { product: 'home', price: 'US$24.99' },
      { product: 'upgrade', price: 'US$12.00' },
    ]);
  });

  it('leaves out a product whose price is empty (a store that doesn’t sell it here), and can’t buy it', async () => {
    const store = createFakeStore({ search: '?store-one=&store-upgrade=', random: counting() });
    expect(await store.products()).toEqual({ country: 'US', offers: [{ product: 'home', price: 'US$24.99' }] });
    expect(await store.buy('one', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect((await store.buy('home', HOUSEHOLD)).ok).toBe(true);
    const noHome = createFakeStore({ search: '?store-home=&store-upgrade=', random: counting() });
    expect(await noHome.products()).toEqual({ country: 'US', offers: [{ product: 'one', price: 'US$12.99' }] });
    expect(await noHome.buy('home', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect((await noHome.buy('one', HOUSEHOLD)).ok).toBe(true);
    // Step 90c2: the upgrade alike.
    const noUpgrade = createFakeStore({ search: '?store-upgrade=', random: counting() });
    expect((await noUpgrade.products())!.offers.map((offer) => offer.product)).toEqual(['one', 'home']);
    expect(await noUpgrade.buy('upgrade', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect((await createFakeStore({ search: '', random: counting() }).buy('upgrade', HOUSEHOLD)).ok).toBe(true);
  });

  it('sells in the US where the query’s country isn’t two capital letters', async () => {
    for (const country of ['sa', 'SAU', '', 'S1']) expect((await createFakeStore({ search: '?country=' + country }).products())!.country, country).toBe('US');
  });

  it('buys: a receipt the purchase route takes, a new one each time; `restore` gives none of them (they were posted)', async () => {
    const store = createFakeStore({ search: '', random: counting() });
    expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
    const first = await store.buy('home', HOUSEHOLD);
    const second = await store.buy('one', HOUSEHOLD);
    expect(first).toEqual({ ok: true, receipt: 'fake-' + '00'.repeat(16) });
    expect(second).toEqual({ ok: true, receipt: 'fake-' + '01'.repeat(16) });
    for (const bought of [first, second]) expect(STORE_REF.test((bought as { receipt: string }).receipt)).toBe(true);
    expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
  });

  it('?store-held=<product>: holds one purchase the server doesn’t have, which the first `restore` gives (step 76a2)', async () => {
    for (const product of STORE_PRODUCTS) {
      const store = createFakeStore({ search: '?store-held=' + product, random: counting() });
      // (Made with the store: the first random bytes.)
      expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [{ product, receipt: 'fake-' + '00'.repeat(16) }], owned: [] });
      expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
      expect(await store.buy(product, HOUSEHOLD)).toEqual({ ok: true, receipt: 'fake-' + '01'.repeat(16) });
    }
    const named = createFakeStore({ search: '?store-held=home&country=SA', random: counting() });
    expect((await named.products())!.country).toBe('SA');
    expect((await named.restore(HOUSEHOLD)).receipts[0]!.receipt).toMatch(STORE_REF);
  });

  it('holds none for another product name, gives none for no household or a long one, nor where it can’t sell', async () => {
    for (const held of ['', 'month', 'One', 'LABLO_HOME', 'pass', 'lifetime', 'LABLO_HOME_UPGRADE']) expect(await createFakeStore({ search: '?store-held=' + held }).restore(HOUSEHOLD), held).toEqual({ receipts: [], owned: [] });
    const store = createFakeStore({ search: '?store-held=one' });
    expect(await store.restore('')).toEqual({ receipts: [], owned: [] });
    expect(await store.restore('x'.repeat(101))).toEqual({ receipts: [], owned: [] });
    expect((await store.restore('x'.repeat(100))).receipts).toHaveLength(1);
    expect(await createFakeStore({ search: '?store-held=one&store=none' }).restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
  });

  it('?store-owned=<product>: the account holds it for the household already, which every `restore` names (step 90b3b)', async () => {
    for (const product of STORE_PRODUCTS) {
      const store = createFakeStore({ search: '?store-owned=' + product, random: counting() });
      expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [product] });
      expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [product] });
    }
    const both = createFakeStore({ search: '?store-owned=one&store-held=home', random: counting() });
    expect(await both.restore(HOUSEHOLD)).toEqual({ receipts: [{ product: 'home', receipt: 'fake-' + '00'.repeat(16) }], owned: ['one'] });
    expect(await both.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: ['one'] });
    for (const owned of ['', 'One', 'LABLO_ONE', 'pass', 'Upgrade']) expect(await createFakeStore({ search: '?store-owned=' + owned }).restore(HOUSEHOLD), owned).toEqual({ receipts: [], owned: [] });
    const store = createFakeStore({ search: '?store-owned=one' });
    for (const id of ['', 'x'.repeat(101)]) expect(await store.restore(id), String(id.length)).toEqual({ receipts: [], owned: [] });
    expect(await createFakeStore({ search: '?store-owned=one&store=none' }).restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
  });

  it('draws its receipts from the platform’s CSPRNG by default', async () => {
    const store = createFakeStore({ search: '' });
    const a = await store.buy('one', HOUSEHOLD);
    const b = await store.buy('one', HOUSEHOLD);
    expect(a.ok && b.ok).toBe(true);
    const [ra, rb] = [(a as { receipt: string }).receipt, (b as { receipt: string }).receipt];
    expect(ra).toMatch(/^fake-[0-9a-f]{32}$/);
    expect(ra).not.toBe(rb);
  });

  it('?store=cancel: the viewer cancels each purchase; ?store=fail: the store fails it; neither is kept', async () => {
    const cancel = createFakeStore({ search: '?store=cancel' });
    expect(await cancel.products()).not.toBeNull();
    expect(await cancel.buy('one', HOUSEHOLD)).toEqual({ ok: false, failure: 'cancelled' });
    expect(await cancel.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
    const fail = createFakeStore({ search: '?store=fail' });
    expect(await fail.products()).not.toBeNull();
    expect(await fail.buy('home', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect(await fail.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
  });

  it('?store=none: it can’t sell here (no shelf), and a purchase fails', async () => {
    const store = createFakeStore({ search: '?store=none' });
    expect(await store.products()).toBeNull();
    expect(await store.buy('one', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect(await store.restore(HOUSEHOLD)).toEqual({ receipts: [], owned: [] });
  });

  it('fails a purchase for no household, or one longer than Samsung’s 100 characters, and a product it doesn’t sell', async () => {
    const store = createFakeStore({ search: '', random: counting() });
    expect(await store.buy('one', '')).toEqual({ ok: false, failure: 'failed' });
    expect(await store.buy('one', 'x'.repeat(101))).toEqual({ ok: false, failure: 'failed' });
    for (const other of ['month', 'pass', 'lifetime', 'LABLO_HOME_UPGRADE']) expect(await store.buy(other as 'one', HOUSEHOLD), other).toEqual({ ok: false, failure: 'failed' });
    expect((await store.buy('one', 'x'.repeat(100))).ok).toBe(true);
    expect((await store.buy('one', 'x')).ok).toBe(true);
  });

  it('sells every product platform-api names', async () => {
    const shelf = await createFakeStore({ search: '' }).products();
    expect(shelf!.offers.map((offer) => offer.product)).toEqual([...STORE_PRODUCTS]);
  });
});
