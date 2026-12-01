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
    expect(FAKE_STORE_PRICES).toEqual({ pass: 'US$19.99', lifetime: 'US$49.99' });
  });

  it('is the `fake` store, and sells both products at its made-up prices in the US by default', async () => {
    const store = createFakeStore({ search: '' });
    expect(store.id).toBe('fake');
    expect(await store.products()).toEqual({
      country: 'US',
      offers: [
        { product: 'pass', price: 'US$19.99' },
        { product: 'lifetime', price: 'US$49.99' },
      ],
    });
  });

  it('takes the prices and the country from the page’s query, the store’s own text as it is', async () => {
    const search = '?country=SA&store-pass=' + encodeURIComponent('٧٥ ر.س.') + '&store-lifetime=' + encodeURIComponent('SAR 199,00');
    expect(await createFakeStore({ search }).products()).toEqual({
      country: 'SA',
      offers: [
        { product: 'pass', price: '٧٥ ر.س.' },
        { product: 'lifetime', price: 'SAR 199,00' },
      ],
    });
  });

  it('leaves out a product whose price is empty (a store that doesn’t sell it here), and can’t buy it', async () => {
    const store = createFakeStore({ search: '?store-pass=', random: counting() });
    expect(await store.products()).toEqual({ country: 'US', offers: [{ product: 'lifetime', price: 'US$49.99' }] });
    expect(await store.buy('pass', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect((await store.buy('lifetime', HOUSEHOLD)).ok).toBe(true);
  });

  it('sells in the US where the query’s country isn’t two capital letters', async () => {
    for (const country of ['sa', 'SAU', '', 'S1']) expect((await createFakeStore({ search: '?country=' + country }).products())!.country, country).toBe('US');
  });

  it('buys: a receipt the purchase route takes, a new one each time; `restore` gives none of them (they were posted)', async () => {
    const store = createFakeStore({ search: '', random: counting() });
    expect(await store.restore(HOUSEHOLD)).toEqual([]);
    const first = await store.buy('lifetime', HOUSEHOLD);
    const second = await store.buy('pass', HOUSEHOLD);
    expect(first).toEqual({ ok: true, receipt: 'fake-' + '00'.repeat(16) });
    expect(second).toEqual({ ok: true, receipt: 'fake-' + '01'.repeat(16) });
    for (const bought of [first, second]) expect(STORE_REF.test((bought as { receipt: string }).receipt)).toBe(true);
    expect(await store.restore(HOUSEHOLD)).toEqual([]);
  });

  it('?store-held=<product>: holds one purchase the server doesn’t have, which the first `restore` gives (step 76a2)', async () => {
    for (const product of STORE_PRODUCTS) {
      const store = createFakeStore({ search: '?store-held=' + product, random: counting() });
      // (Made with the store: the first random bytes.)
      expect(await store.restore(HOUSEHOLD)).toEqual([{ product, receipt: 'fake-' + '00'.repeat(16) }]);
      expect(await store.restore(HOUSEHOLD)).toEqual([]);
      expect(await store.buy(product, HOUSEHOLD)).toEqual({ ok: true, receipt: 'fake-' + '01'.repeat(16) });
    }
    const named = createFakeStore({ search: '?store-held=lifetime&country=SA', random: counting() });
    expect((await named.products())!.country).toBe('SA');
    expect((await named.restore(HOUSEHOLD))[0]!.receipt).toMatch(STORE_REF);
  });

  it('holds none for another product name, gives none for no household or a long one, nor where it can’t sell', async () => {
    for (const held of ['', 'month', 'Pass', 'LABLO_LIFETIME']) expect(await createFakeStore({ search: '?store-held=' + held }).restore(HOUSEHOLD), held).toEqual([]);
    const store = createFakeStore({ search: '?store-held=pass' });
    expect(await store.restore('')).toEqual([]);
    expect(await store.restore('x'.repeat(101))).toEqual([]);
    expect(await store.restore('x'.repeat(100))).toHaveLength(1);
    expect(await createFakeStore({ search: '?store-held=pass&store=none' }).restore(HOUSEHOLD)).toEqual([]);
  });

  it('draws its receipts from the platform’s CSPRNG by default', async () => {
    const store = createFakeStore({ search: '' });
    const a = await store.buy('pass', HOUSEHOLD);
    const b = await store.buy('pass', HOUSEHOLD);
    expect(a.ok && b.ok).toBe(true);
    const [ra, rb] = [(a as { receipt: string }).receipt, (b as { receipt: string }).receipt];
    expect(ra).toMatch(/^fake-[0-9a-f]{32}$/);
    expect(ra).not.toBe(rb);
  });

  it('?store=cancel: the viewer cancels each purchase; ?store=fail: the store fails it; neither is kept', async () => {
    const cancel = createFakeStore({ search: '?store=cancel' });
    expect(await cancel.products()).not.toBeNull();
    expect(await cancel.buy('pass', HOUSEHOLD)).toEqual({ ok: false, failure: 'cancelled' });
    expect(await cancel.restore(HOUSEHOLD)).toEqual([]);
    const fail = createFakeStore({ search: '?store=fail' });
    expect(await fail.products()).not.toBeNull();
    expect(await fail.buy('lifetime', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect(await fail.restore(HOUSEHOLD)).toEqual([]);
  });

  it('?store=none: it can’t sell here (no shelf), and a purchase fails', async () => {
    const store = createFakeStore({ search: '?store=none' });
    expect(await store.products()).toBeNull();
    expect(await store.buy('pass', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect(await store.restore(HOUSEHOLD)).toEqual([]);
  });

  it('fails a purchase for no household, or one longer than Samsung’s 100 characters, and a product it doesn’t sell', async () => {
    const store = createFakeStore({ search: '', random: counting() });
    expect(await store.buy('pass', '')).toEqual({ ok: false, failure: 'failed' });
    expect(await store.buy('pass', 'x'.repeat(101))).toEqual({ ok: false, failure: 'failed' });
    expect(await store.buy('month' as 'pass', HOUSEHOLD)).toEqual({ ok: false, failure: 'failed' });
    expect((await store.buy('pass', 'x'.repeat(100))).ok).toBe(true);
    expect((await store.buy('pass', 'x')).ok).toBe(true);
  });

  it('sells every product platform-api names', async () => {
    const shelf = await createFakeStore({ search: '' }).products();
    expect(shelf!.offers.map((offer) => offer.product)).toEqual([...STORE_PRODUCTS]);
  });
});
