import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentwallGateway, PaymentwallPage, PaymentwallProduct } from './paymentwall';
import {
  PAYMENTWALL_ASSETS,
  PAYMENTWALL_CONTAINER,
  PAYMENTWALL_KEYUP_MS,
  PAYMENTWALL_LOAD_MS,
  PAYMENTWALL_PRODUCT_IDS,
  PAYMENTWALL_SDK_URL,
  PAYMENTWALL_SHOW_MS,
  PAYMENTWALL_USER_EXIT,
  createPaymentwallStore,
  householdHex,
  paymentwallPrice,
} from './paymentwall';

// RELAY step 75a2: LG's store, Paymentwall's Smart TV SDK, on a fake page and a fake gateway.

const NBSP = String.fromCharCode(160);
const KEY = 't_lablo_test_key';
/** A household id: 32 bytes 0..31 in base64url, and the same bytes as hex. */
const ID = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64url');
const HEX = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('hex');

describe('householdHex (the pingback\'s uid)', () => {
  it('writes the id\'s 32 bytes as 64 lowercase hex digits, as apps/web reads them back', () => {
    expect(householdHex(ID)).toBe(HEX);
    expect(HEX).toHaveLength(64);
    expect(householdHex('A'.repeat(43))).toBe('0'.repeat(64));
    expect(householdHex('_'.repeat(42) + '8')).toBe('f'.repeat(64));
    for (let n = 0; n < 50; n++) {
      const bytes = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 37 + n * 101) % 256));
      expect(householdHex(bytes.toString('base64url'))).toBe(bytes.toString('hex'));
    }
  });

  it('refuses anything else: another length, another alphabet, the spare bits set', () => {
    for (const id of ['', 'A'.repeat(42), 'A'.repeat(44), 'A'.repeat(42) + '+', 'A'.repeat(42) + '=', 'A'.repeat(42) + '/', 'A'.repeat(42) + 'B', 'A'.repeat(42) + 'C', 'A'.repeat(42) + 'D', '_'.repeat(43)]) {
      expect(householdHex(id), id).toBeNull();
    }
  });
});

describe('paymentwallPrice', () => {
  it('writes the amount in its currency, in English', () => {
    expect(paymentwallPrice({ amount: 19.99, currency: 'USD' })).toBe('$19.99');
    expect(paymentwallPrice({ amount: '73.49', currency: 'AED' })).toBe('AED' + NBSP + '73.49');
    expect(paymentwallPrice({ amount: 24.99, currency: 'CAD' })).toBe('CA$24.99');
    expect(paymentwallPrice({ amount: 15, currency: 'USD' })).toBe('$15.00');
    expect(paymentwallPrice({ amount: 0.01, currency: 'SAR' })).toBe('SAR' + NBSP + '0.01');
  });

  it('gives none without an amount above zero and a currency code', () => {
    const products: PaymentwallProduct[] = [
      { amount: 0, currency: 'USD' },
      { amount: -1, currency: 'USD' },
      { amount: 'abc', currency: 'USD' },
      { amount: '', currency: 'USD' },
      { amount: Infinity, currency: 'USD' },
      { amount: NaN, currency: 'USD' },
      { amount: true, currency: 'USD' },
      { currency: 'USD' },
      { amount: 19.99 },
      { amount: 19.99, currency: 'usd' },
      { amount: 19.99, currency: 'US' },
      { amount: 19.99, currency: 'USDD' },
      { amount: 19.99, currency: 840 },
    ];
    for (const product of products) expect(paymentwallPrice(product), JSON.stringify(product)).toBeNull();
  });
});

/** A gateway as Paymentwall's: its products, and a form whose answers the test gives. */
function fakeGateway(prices: Partial<Record<string, PaymentwallProduct | 'fail' | 'throw' | 'never'>> = { LABLO_ONE: { amount: 12.99, currency: 'USD' }, LABLO_HOME: { amount: 24.99, currency: 'USD' } }) {
  const calls: string[] = [];
  let form: { params: { productId: string; userId: string; onExit: () => void }; success: () => void; failure: (error: unknown) => void } | null = null;
  const gateway: PaymentwallGateway & { gaAtInit?: unknown; initWith?: unknown; closes: number; throwOnShow: boolean; throwOnClose: boolean } = {
    _googleAnalyticsWebPropertyId: '',
    closes: 0,
    throwOnShow: false,
    throwOnClose: false,
    init(options) {
      calls.push('init');
      gateway.gaAtInit = gateway._googleAnalyticsWebPropertyId;
      gateway.initWith = options;
    },
    getProductDetails(params, onSuccess, onFailure) {
      calls.push('product ' + params.productId);
      const answer = prices[params.productId];
      if (answer === 'throw') throw new Error('getProductDetails error');
      if (answer === 'never') return;
      setTimeout(() => (answer === undefined || answer === 'fail' ? onFailure('[]') : onSuccess(answer)), 10);
    },
    showPaymentForm(params, success, failure) {
      calls.push('show');
      if (gateway.throwOnShow) throw new Error('no PWSmartPlatform');
      form = { params, success, failure };
    },
    onClose() {
      gateway.closes++;
      calls.push('close');
      if (gateway.throwOnClose) throw new Error('close failed');
      form?.params.onExit();
    },
  };
  return {
    gateway,
    calls,
    form: () => form,
    /** The viewer leaves the form, as Paymentwall: its onExit, then the failure. */
    leave() {
      gateway.onClose();
      form!.failure({ type: 'error', code: PAYMENTWALL_USER_EXIT, error: 'User cancelled payment process' });
    },
  };
}

/** A page whose script loads when the test says (or at once), with its platform file. */
function fakePage(gateway: PaymentwallGateway | undefined, options: { load?: 'ok' | 'error' | 'never'; platform?: 'after' | 'before' | 'never' } = {}) {
  const log: string[] = [];
  let platformReady: (() => void) | null = null;
  const keyups = new Set<() => void>();
  let shown = false;
  const page: PaymentwallPage & { loads: number } = {
    loads: 0,
    load(url) {
      page.loads++;
      log.push('load ' + url);
      const mode = options.load ?? 'ok';
      if (mode === 'never') return new Promise<void>(() => undefined);
      if (mode === 'error') return Promise.reject(new Error('net::ERR_FAILED'));
      if ((options.platform ?? 'after') === 'before') platformReady?.();
      return Promise.resolve().then(() => {
        if ((options.platform ?? 'after') === 'after') setTimeout(() => platformReady?.(), 5);
      });
    },
    gateway: () => gateway,
    onPlatform(ready) {
      platformReady = ready;
    },
    container: () => PAYMENTWALL_CONTAINER,
    showForm(open) {
      log.push(open ? 'form on' : 'form off');
    },
    formShown: () => shown,
    onKeyUp(listener) {
      keyups.add(listener);
      return () => keyups.delete(listener);
    },
  };
  return {
    page,
    log,
    keyup: () => {
      for (const listener of [...keyups]) listener();
    },
    listening: () => keyups.size,
    show: () => {
      shown = true;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('createPaymentwallStore: the SDK and the shelf', () => {
  it('loads the SDK at the first shelf, Google Analytics off before init, then reads both products', async () => {
    const pw = fakeGateway();
    const page = fakePage(pw.gateway);
    const store = createPaymentwallStore({ key: KEY, page: page.page });
    expect(store.id).toBe('paymentwall');
    expect(page.page.loads).toBe(0);
    const shelf = store.products();
    await vi.advanceTimersByTimeAsync(100);
    await expect(shelf).resolves.toEqual({ country: null, offers: [{ product: 'one', price: '$12.99' }, { product: 'home', price: '$24.99' }] });
    expect(page.log).toEqual(['load ' + PAYMENTWALL_SDK_URL, 'form off']);
    expect(PAYMENTWALL_SDK_URL).toBe('https://api.paymentwall.com/js/pwsmart/ver/pwsmart.1.4.js');
    expect(PAYMENTWALL_SDK_URL.indexOf(PAYMENTWALL_ASSETS)).toBe(0);
    expect(pw.gateway.gaAtInit).toBe(false);
    expect(pw.gateway.initWith).toEqual({ key: KEY, brand: 'lgtv', lang: 'en', containerId: PAYMENTWALL_CONTAINER });
    // (Step 90c2: the upgrade asked too; this gateway doesn't sell it, so it isn't offered.)
    expect(pw.calls).toEqual(['init', 'product LABLO_ONE', 'product LABLO_HOME', 'product LABLO_HOME_UPGRADE']);
    // The next opening reads the shelf again, from the SDK loaded once.
    const again = store.products();
    await vi.advanceTimersByTimeAsync(100);
    expect((await again)?.offers).toHaveLength(2);
    expect(page.page.loads).toBe(1);
  });

  it('takes the products by apps/web\'s ids', () => {
    expect(PAYMENTWALL_PRODUCT_IDS).toEqual({ one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' });
  });

  it('waits for the platform file too, whichever comes first', async () => {
    const pw = fakeGateway();
    const page = fakePage(pw.gateway, { platform: 'never' });
    const store = createPaymentwallStore({ key: KEY, page: page.page });
    let shelf: unknown = 'pending';
    void store.products().then((found) => (shelf = found));
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_LOAD_MS - 1);
    expect(shelf).toBe('pending');
    expect(pw.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(shelf).toBeNull();

    const early = fakeGateway();
    const before = fakePage(early.gateway, { platform: 'before' });
    const found = createPaymentwallStore({ key: KEY, page: before.page }).products();
    await vi.advanceTimersByTimeAsync(100);
    expect((await found)?.offers).toHaveLength(2);
    // Its gateway set up once, when both are in.
    expect(early.calls.filter((call) => call === 'init')).toEqual(['init']);
  });

  it('gives no shelf when the SDK fails to load, comes without its gateway, or never comes; the next opening tries again', async () => {
    const failing = fakePage(fakeGateway().gateway, { load: 'error' });
    const store = createPaymentwallStore({ key: KEY, page: failing.page });
    await expect(store.products()).resolves.toBeNull();
    await expect(store.products()).resolves.toBeNull();
    expect(failing.page.loads).toBe(2);

    const empty = fakePage(undefined);
    const none = createPaymentwallStore({ key: KEY, page: empty.page }).products();
    await vi.advanceTimersByTimeAsync(100);
    await expect(none).resolves.toBeNull();

    const slow = fakePage(fakeGateway().gateway, { load: 'never' });
    const late = createPaymentwallStore({ key: KEY, page: slow.page });
    let shelf: unknown = 'pending';
    void late.products().then((found) => (shelf = found));
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_LOAD_MS - 1);
    expect(shelf).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(shelf).toBeNull();
    void late.products();
    expect(slow.page.loads).toBe(2);
  });

  it('leaves out a product Paymentwall fails, throws on, never answers or prices badly; none left: no shelf', async () => {
    const shelfOf = async (prices: Parameters<typeof fakeGateway>[0]) => {
      const page = fakePage(fakeGateway(prices).gateway);
      const shelf = createPaymentwallStore({ key: KEY, page: page.page }).products();
      await vi.advanceTimersByTimeAsync(PAYMENTWALL_LOAD_MS + 100);
      return shelf;
    };
    const home = { amount: 24.99, currency: 'USD' };
    for (const one of ['fail', 'throw', 'never', { amount: 0, currency: 'USD' }] as const) {
      expect(await shelfOf({ LABLO_ONE: one, LABLO_HOME: home }), JSON.stringify(one)).toEqual({ country: null, offers: [{ product: 'home', price: '$24.99' }] });
    }
    expect(await shelfOf({ LABLO_ONE: { amount: 12.99, currency: 'USD' }, LABLO_HOME: 'fail' })).toEqual({ country: null, offers: [{ product: 'one', price: '$12.99' }] });
    expect(await shelfOf({ LABLO_ONE: 'fail', LABLO_HOME: 'never' })).toBeNull();
  });

  it('waits for a product\'s answer up to its time', async () => {
    const pw = fakeGateway({ LABLO_ONE: 'never', LABLO_HOME: { amount: 24.99, currency: 'USD' } });
    const page = fakePage(pw.gateway);
    let shelf: unknown = 'pending';
    void createPaymentwallStore({ key: KEY, page: page.page }).products().then((found) => (shelf = found));
    await vi.advanceTimersByTimeAsync(100);
    expect(shelf).toBe('pending');
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_LOAD_MS - 200);
    expect(shelf).toBe('pending');
    await vi.advanceTimersByTimeAsync(200);
    expect(shelf).toEqual({ country: null, offers: [{ product: 'home', price: '$24.99' }] });
  });
});

describe('createPaymentwallStore: a purchase', () => {
  /** A store loaded (its shelf read), its form not open yet. */
  async function loaded() {
    const pw = fakeGateway();
    const page = fakePage(pw.gateway);
    const store = createPaymentwallStore({ key: KEY, page: page.page });
    const shelf = store.products();
    await vi.advanceTimersByTimeAsync(100);
    await shelf;
    page.log.length = 0;
    pw.calls.length = 0;
    return { pw, page, store };
  }

  it('opens the form at the OK key\'s keyup, with the product and the household id in hex', async () => {
    const { pw, page, store } = await loaded();
    let answer: unknown = 'pending';
    void store.buy('home', ID).then((paid) => (answer = paid));
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_KEYUP_MS - 1);
    expect(pw.calls).toEqual([]);
    expect(page.listening()).toBe(1);
    page.keyup();
    expect(pw.calls).toEqual(['show']);
    expect(page.listening()).toBe(0);
    expect(page.log).toEqual(['form on']);
    expect(pw.form()!.params.productId).toBe('LABLO_HOME');
    expect(pw.form()!.params.userId).toBe(HEX);
    // Nothing more at the keyup's time limit.
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_KEYUP_MS);
    expect(pw.calls).toEqual(['show']);
    // Paid: the answer only once the form closes.
    pw.form()!.success();
    await vi.advanceTimersByTimeAsync(0);
    expect(answer).toBe('pending');
    pw.form()!.params.onExit();
    await vi.advanceTimersByTimeAsync(0);
    expect(answer).toEqual({ ok: true });
    expect(page.log).toEqual(['form on', 'form off']);
  });

  it('opens it after its time limit when no keyup comes, and stops listening', async () => {
    const { pw, page, store } = await loaded();
    void store.buy('one', ID);
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_KEYUP_MS - 1);
    expect(pw.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(pw.calls).toEqual(['show']);
    expect(pw.form()!.params.productId).toBe('LABLO_ONE');
    expect(page.listening()).toBe(0);
    page.keyup();
    expect(pw.calls).toEqual(['show']);
  });

  it('answers cancelled when the viewer leaves, and its failure after that changes nothing', async () => {
    const { pw, page, store } = await loaded();
    const answer = store.buy('one', ID);
    await vi.advanceTimersByTimeAsync(0);
    page.keyup();
    pw.leave();
    await expect(answer).resolves.toEqual({ ok: false, failure: 'cancelled' });
    expect(page.log).toEqual(['form on', 'form off']);
    expect(pw.gateway.closes).toBe(1);
  });

  it('closes the form after another failure, or when it throws, and answers failed', async () => {
    for (const error of [{ type: 'error', code: 1001, error: 'Product is not found' }, undefined, 'error', null]) {
      const { pw, page, store } = await loaded();
      const answer = store.buy('one', ID);
      await vi.advanceTimersByTimeAsync(0);
      page.keyup();
      pw.form()!.failure(error);
      await expect(answer, JSON.stringify(error)).resolves.toEqual({ ok: false, failure: 'failed' });
      expect(pw.gateway.closes).toBe(1);
      expect(page.log).toEqual(['form on', 'form off']);
    }
    const { pw, page, store } = await loaded();
    pw.gateway.throwOnShow = true;
    const answer = store.buy('one', ID);
    await vi.advanceTimersByTimeAsync(0);
    page.keyup();
    await expect(answer).resolves.toEqual({ ok: false, failure: 'failed' });
    expect(pw.gateway.closes).toBe(1);
    expect(page.log).toEqual(['form on', 'form off']);
  });

  it('answers failed even when closing the form throws', async () => {
    const { pw, page, store } = await loaded();
    pw.gateway.throwOnClose = true;
    const answer = store.buy('one', ID);
    await vi.advanceTimersByTimeAsync(0);
    page.keyup();
    pw.form()!.failure({ type: 'error', code: 1001 });
    await expect(answer).resolves.toEqual({ ok: false, failure: 'failed' });
    expect(page.log).toEqual(['form on', 'form off']);
  });

  it('closes a form that isn\'t up in its time, as failed; one that is up stays open', async () => {
    const stuck = await loaded();
    let answer: unknown = 'pending';
    void stuck.store.buy('one', ID).then((paid) => (answer = paid));
    await vi.advanceTimersByTimeAsync(0);
    stuck.page.keyup();
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_SHOW_MS - 1);
    expect(stuck.pw.gateway.closes).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(stuck.pw.gateway.closes).toBe(1);
    expect(answer).toEqual({ ok: false, failure: 'failed' });

    const up = await loaded();
    let open: unknown = 'pending';
    void up.store.buy('one', ID).then((paid) => (open = paid));
    await vi.advanceTimersByTimeAsync(0);
    up.page.keyup();
    up.page.show();
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_SHOW_MS * 2);
    expect(up.pw.gateway.closes).toBe(0);
    expect(open).toBe('pending');
    // Paid after the time: still paid (the timer is gone with the answer).
    up.pw.form()!.success();
    up.pw.form()!.params.onExit();
    await vi.advanceTimersByTimeAsync(0);
    expect(open).toEqual({ ok: true });

    const quick = await loaded();
    void quick.store.buy('one', ID);
    await vi.advanceTimersByTimeAsync(0);
    quick.page.keyup();
    quick.pw.leave();
    await vi.advanceTimersByTimeAsync(PAYMENTWALL_SHOW_MS);
    expect(quick.pw.gateway.closes).toBe(1);
  });

  it('answers failed for an id that isn\'t a household\'s, and when the SDK can\'t load, with no form', async () => {
    const { pw, page, store } = await loaded();
    await expect(store.buy('one', 'A'.repeat(42))).resolves.toEqual({ ok: false, failure: 'failed' });
    expect(page.listening()).toBe(0);
    expect(pw.calls).toEqual([]);

    const failing = fakePage(fakeGateway().gateway, { load: 'error' });
    await expect(createPaymentwallStore({ key: KEY, page: failing.page }).buy('one', ID)).resolves.toEqual({ ok: false, failure: 'failed' });
    expect(failing.log).toEqual(['load ' + PAYMENTWALL_SDK_URL]);
  });

  it('loads the SDK for a purchase too, and holds no purchase of its own', async () => {
    const pw = fakeGateway();
    const page = fakePage(pw.gateway);
    const store = createPaymentwallStore({ key: KEY, page: page.page });
    const answer = store.buy('home', ID);
    await vi.advanceTimersByTimeAsync(100);
    page.keyup();
    expect(pw.calls).toEqual(['init', 'show']);
    pw.leave();
    await expect(answer).resolves.toEqual({ ok: false, failure: 'cancelled' });
    await expect(store.restore(ID)).resolves.toEqual({ receipts: [], owned: [] });
  });

  it('pins its times by value', () => {
    expect([PAYMENTWALL_LOAD_MS, PAYMENTWALL_SHOW_MS, PAYMENTWALL_KEYUP_MS, PAYMENTWALL_USER_EXIT]).toEqual([20_000, 30_000, 300, 1000]);
    expect(PAYMENTWALL_CONTAINER).toBe('lablo-paymentwall');
  });
});
