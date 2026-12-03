import { describe, expect, it, vi } from 'vitest';
import type { ApiResult, BuyApi, Fetcher } from '../src/phone/api';
import { createBuyApi, DEFAULT_RETRY_AFTER_S } from '../src/phone/api';
import { POLL_EVERY_MS, POLL_TRIES, pollOrder, startOrder, viewAfterPoll } from '../src/buy/flow';
import { groupVoucher, priceText } from '../src/buy/format';
import { BUY_KEY_PREFIX, keepOrder, keptOrder } from '../src/buy/keep';
import type { OrderAnswer, OrderStateAnswer } from '../src/buy/order';
import { isOrderId, ORDER_WIDGET_URL, orderAnswerSchema, orderStateSchema } from '../src/buy/order';
import { pingbackOrderId, PAYMENTWALL_WIDGET_URL } from '../src/server/stores/paymentwall';

/**
 * The buy page's browser side (RELAY step 78w3): the order's answer checked, the code kept in the
 * tab's storage before the payment, the price and the code as shown, the order's start, and the
 * bounded poll after Paymentwall sends the buyer back.
 */

const ORDER = `o${'0123456789abcdef'.repeat(2)}`;
const CODE = '7K3M9QZT2W4X';
const WIDGET = `${PAYMENTWALL_WIDGET_URL}?key=k&uid=${ORDER}&sign=abc`;
const ANSWER: OrderAnswer = { order: ORDER, code: CODE, amount: '185.00', currency: 'SAR', widget: WIDGET };

/** A `sessionStorage` stand-in: a map, or one whose calls throw. */
function memoryStorage(fail: 'none' | 'set' | 'get' | 'lies' = 'none'): Storage & { readonly map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (n) => [...map.keys()][n] ?? null,
    getItem: (key) => {
      if (fail === 'get') throw new DOMException('denied', 'SecurityError');
      return map.get(key) ?? null;
    },
    setItem: (key, value) => {
      if (fail === 'set') throw new DOMException('full', 'QuotaExceededError');
      // A storage that takes the write and keeps nothing.
      if (fail !== 'lies') map.set(key, value);
    },
    removeItem: (key) => void map.delete(key),
  };
}

describe('the order’s answer', () => {
  it('is checked whole: an order id, a voucher code, a price, and Paymentwall’s widget URL', () => {
    expect(orderAnswerSchema.safeParse(ANSWER)).toStrictEqual({ success: true, data: ANSWER });
  });

  it.each([
    ['another host’s URL', { ...ANSWER, widget: `https://example.com/api/subscription?uid=${ORDER}` }],
    ['the widget’s host on another path', { ...ANSWER, widget: 'https://api.paymentwall.com/api/other?uid=x' }],
    ['the widget’s URL over http', { ...ANSWER, widget: WIDGET.replace('https:', 'http:') }],
    ['the widget’s URL with no query', { ...ANSWER, widget: PAYMENTWALL_WIDGET_URL }],
    ['a host that only starts like it', { ...ANSWER, widget: `${PAYMENTWALL_WIDGET_URL}.example.com?uid=x` }],
    ['a lower-case code', { ...ANSWER, code: CODE.toLowerCase() }],
    ['a code with a U', { ...ANSWER, code: '7K3M9QZT2W4U' }],
    ['a short code', { ...ANSWER, code: CODE.slice(1) }],
    ['an order id that isn’t one', { ...ANSWER, order: ORDER.toUpperCase() }],
    ['an amount without decimals', { ...ANSWER, amount: '185' }],
    ['a currency that isn’t three capitals', { ...ANSWER, currency: 'sar' }],
    ['a missing field', { order: ORDER, code: CODE, amount: '185.00', currency: 'SAR' }],
    ['a number for text', { ...ANSWER, amount: 185 }],
    ['no object', 'order'],
    ['null', null],
  ])('refuses %s', (_, value) => {
    expect(orderAnswerSchema.safeParse(value).success).toBe(false);
  });

  it('opens only Paymentwall’s widget, the server’s own URL', () => {
    expect(ORDER_WIDGET_URL).toBe(PAYMENTWALL_WIDGET_URL);
  });

  it('reads an order’s state, and nothing else', () => {
    for (const state of ['pending', 'paid', 'refunded'] as const) expect(orderStateSchema.safeParse({ state })).toStrictEqual({ success: true, data: { state } });
    for (const value of [{ state: 'used' }, {}, { state: 1 }, null, 'paid']) expect(orderStateSchema.safeParse(value).success).toBe(false);
  });

  it('takes an order id as the server makes them, and only that', () => {
    for (const id of [ORDER, `o${'f'.repeat(32)}`]) {
      expect(isOrderId(id)).toBe(true);
      expect(pingbackOrderId(id)).toBe(id);
    }
    for (const id of [ORDER.toUpperCase(), `o${'A'.repeat(32)}`, ORDER.slice(0, -1), `${ORDER}0`, `x${ORDER.slice(1)}`, `${ORDER}\n`, '', undefined, null, 7]) {
      expect(isOrderId(id), String(id)).toBe(false);
      if (typeof id === 'string') expect(pingbackOrderId(id)).toBeNull();
    }
  });
});

describe('the code kept in the tab', () => {
  it('is stored under its order, read back, and given back for that order only', () => {
    const storage = memoryStorage();
    expect(keepOrder(() => storage, ORDER, { code: CODE, product: 'lifetime' })).toBe(true);
    expect([...storage.map.keys()]).toStrictEqual([`${BUY_KEY_PREFIX}${ORDER}`]);
    expect(BUY_KEY_PREFIX).toBe('lablo.buy.');
    expect(keptOrder(() => storage, ORDER)).toStrictEqual({ code: CODE, product: 'lifetime' });
    expect(keptOrder(() => storage, `o${'f'.repeat(32)}`)).toBeNull();
  });

  it.each([
    ['the storage can’t be reached', 'get' as const],
    ['a write is refused', 'set' as const],
    ['a write keeps nothing', 'lies' as const],
  ])('is not kept when %s', (_, fail) => {
    expect(keepOrder(() => memoryStorage(fail), ORDER, { code: CODE, product: 'pass' })).toBe(false);
  });

  it('is not kept when the storage itself can’t be had (a blocked site)', () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    expect(keepOrder(blocked, ORDER, { code: CODE, product: 'pass' })).toBe(false);
    expect(keptOrder(blocked, ORDER)).toBeNull();
  });

  it('keeps nothing under an id that isn’t an order’s', () => {
    const storage = memoryStorage();
    expect(keepOrder(() => storage, 'lablo', { code: CODE, product: 'pass' })).toBe(false);
    expect(storage.map.size).toBe(0);
    expect(keptOrder(() => storage, 'lablo')).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['no JSON', '{'],
    ['another code', JSON.stringify({ code: 'not a code', product: 'pass' })],
    ['another product', JSON.stringify({ code: CODE, product: 'month' })],
    ['a missing product', JSON.stringify({ code: CODE })],
    ['no object', JSON.stringify([CODE, 'pass'])],
    ['null', 'null'],
  ])('gives nothing back for %s', (_, stored) => {
    const storage = memoryStorage();
    if (stored !== null) storage.map.set(`${BUY_KEY_PREFIX}${ORDER}`, stored);
    expect(keptOrder(() => storage, ORDER)).toBeNull();
  });
});

describe('the price and the code as shown', () => {
  it('give the price in the page’s language with Latin digits', () => {
    expect(priceText('en', '19.99', 'USD')).toBe('$19.99');
    // A no-break space keeps the currency on the amount's line.
    expect(priceText('en', '185.00', 'SAR')).toBe(`SAR${String.fromCharCode(0xa0)}185.00`);
    const arabic = priceText('ar', '185.00', 'SAR');
    expect(arabic).toContain('185.00');
    expect(arabic).not.toMatch(/[٠-٩]/);
    expect(arabic).toBe(new Intl.NumberFormat('ar-u-nu-latn', { style: 'currency', currency: 'SAR' }).format(185));
    // A currency's own decimals.
    expect(priceText('en', '1500.00', 'JPY')).toBe('¥1,500');
  });

  it('give the code in three groups of four, as a person copies it down', () => {
    expect(groupVoucher(CODE)).toBe('7K3M 9QZT 2W4X');
  });
});

/** An API whose answers are given in order; it records each call. */
function scriptedApi(orders: ApiResult<OrderAnswer>[], states: ApiResult<OrderStateAnswer>[] = []): BuyApi & { readonly calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    order: async (product, lang) => {
      calls.push(`order ${product} ${lang}`);
      return orders.shift()!;
    },
    state: async (id) => {
      calls.push(`state ${id}`);
      return states.shift()!;
    },
  };
}

const ok = <T>(value: T): ApiResult<T> => ({ ok: true, value });
const pending = ok<OrderStateAnswer>({ state: 'pending' });

describe('starting an order', () => {
  it('keeps the code, then goes to the widget', async () => {
    const storage = memoryStorage();
    const api = scriptedApi([ok(ANSWER)]);
    expect(await startOrder(api, () => storage, 'lifetime', 'ar')).toStrictEqual({ kind: 'leave', widget: WIDGET });
    expect(api.calls).toStrictEqual(['order lifetime ar']);
    expect(keptOrder(() => storage, ORDER)).toStrictEqual({ code: CODE, product: 'lifetime' });
  });

  it('keeps the product it asked for', async () => {
    const storage = memoryStorage();
    await startOrder(scriptedApi([ok(ANSWER)]), () => storage, 'pass', 'en');
    expect(keptOrder(() => storage, ORDER)?.product).toBe('pass');
  });

  it('doesn’t start a payment whose code this tab can’t keep', async () => {
    expect(await startOrder(scriptedApi([ok(ANSWER)]), () => memoryStorage('set'), 'pass', 'en')).toStrictEqual({ kind: 'storage' });
  });

  it.each([
    ['too many tries', { ok: false, error: 'limited', retryAfterS: 60 } as const, 'limited'],
    ['no sale of it here', { ok: false, error: 'gone' } as const, 'failed'],
    ['a conflict', { ok: false, error: 'conflict' } as const, 'failed'],
    ['no answer', { ok: false, error: 'network' } as const, 'failed'],
  ])('says so on %s, keeping nothing', async (_, answer, kind) => {
    const storage = memoryStorage();
    expect(await startOrder(scriptedApi([answer]), () => storage, 'pass', 'en')).toStrictEqual({ kind });
    expect(storage.map.size).toBe(0);
  });
});

describe('the poll after paying', () => {
  /** A `wait` that records each delay and returns at once. */
  function waits(): { wait: (ms: number) => Promise<void>; delays: number[] } {
    const delays: number[] = [];
    return { delays, wait: async (ms) => void delays.push(ms) };
  }

  it('asks every 3 s, at most 20 times', () => {
    expect([POLL_EVERY_MS, POLL_TRIES]).toStrictEqual([3000, 20]);
  });

  it('stops at paid, having waited between tries only', async () => {
    const api = scriptedApi([], [pending, pending, ok({ state: 'paid' })]);
    const { wait, delays } = waits();
    expect(await pollOrder(api, ORDER, wait)).toBe('paid');
    expect(api.calls).toStrictEqual([`state ${ORDER}`, `state ${ORDER}`, `state ${ORDER}`]);
    expect(delays).toStrictEqual([3000, 3000]);
  });

  it('stops at refunded', async () => {
    expect(await pollOrder(scriptedApi([], [pending, ok({ state: 'refunded' })]), ORDER, waits().wait)).toBe('refunded');
  });

  it('stops at an unknown order at once', async () => {
    const api = scriptedApi([], [{ ok: false, error: 'gone' }, pending]);
    const { wait, delays } = waits();
    expect(await pollOrder(api, ORDER, wait)).toBe('unknown');
    expect([api.calls.length, delays]).toStrictEqual([1, []]);
  });

  it('counts a failed read, a 429 included, as a try, and goes on', async () => {
    const states: ApiResult<OrderStateAnswer>[] = [{ ok: false, error: 'network' }, { ok: false, error: 'limited', retryAfterS: DEFAULT_RETRY_AFTER_S }, ok({ state: 'paid' })];
    expect(await pollOrder(scriptedApi([], states), ORDER, waits().wait)).toBe('paid');
  });

  it('gives up as late after 20 tries, with 19 waits', async () => {
    const api = scriptedApi([], Array.from({ length: 25 }, () => pending));
    const { wait, delays } = waits();
    expect(await pollOrder(api, ORDER, wait)).toBe('late');
    expect([api.calls.length, delays.length]).toStrictEqual([20, 19]);
  });

  it('reads nothing for an id that isn’t an order’s', async () => {
    const api = scriptedApi([], [pending]);
    expect(await pollOrder(api, 'o123', waits().wait)).toBe('unknown');
    expect(api.calls).toStrictEqual([]);
  });

  it('stops when told to, between tries', async () => {
    const api = scriptedApi([], Array.from({ length: 5 }, () => pending));
    const stop = { stopped: false };
    const wait = async () => {
      stop.stopped = true;
    };
    expect(await pollOrder(api, ORDER, wait, stop)).toBe('stopped');
    expect(api.calls.length).toBe(1);
  });
});

describe('the view after the poll', () => {
  it('shows the code where this tab kept it, and says so where it didn’t', () => {
    expect(viewAfterPoll('paid', { code: CODE, product: 'pass' })).toStrictEqual({ kind: 'paid', code: CODE, product: 'pass' });
    expect(viewAfterPoll('paid', null)).toStrictEqual({ kind: 'lost' });
  });

  it.each(['refunded', 'unknown', 'late'] as const)('%s: the same view, with or without the code', (result) => {
    expect(viewAfterPoll(result, { code: CODE, product: 'pass' })).toStrictEqual({ kind: result });
    expect(viewAfterPoll(result, null)).toStrictEqual({ kind: result });
  });
});

describe('the page’s requests', () => {
  function fetcherOf(response: Response | Error): { fetcher: Fetcher; calls: [string, RequestInit][] } {
    const calls: [string, RequestInit][] = [];
    return {
      calls,
      fetcher: async (path, init) => {
        calls.push([path, init]);
        if (response instanceof Error) throw response;
        return response;
      },
    };
  }

  const PRIVATE = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };

  it('post the order to the page’s own origin, privately, with the product and the language only', async () => {
    const { fetcher, calls } = fetcherOf(Response.json(ANSWER, { status: 201 }));
    expect(await createBuyApi(fetcher).order('lifetime', 'ar')).toStrictEqual({ ok: true, value: ANSWER });
    expect(calls).toStrictEqual([['/v1/licence/order', { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body: '{"product":"lifetime","lang":"ar"}' }]]);
  });

  it('read an order’s state, privately', async () => {
    const { fetcher, calls } = fetcherOf(Response.json({ state: 'paid' }));
    expect(await createBuyApi(fetcher).state(ORDER)).toStrictEqual({ ok: true, value: { state: 'paid' } });
    expect(calls).toStrictEqual([[`/v1/licence/order/${ORDER}`, { method: 'GET', ...PRIVATE }]]);
  });

  it('put only an order id in a URL', () => {
    const { fetcher, calls } = fetcherOf(Response.json({ state: 'paid' }));
    for (const id of ['../health', `${ORDER}?x=1`, 'o1']) expect(() => createBuyApi(fetcher).state(id)).toThrow(RangeError);
    expect(calls).toStrictEqual([]);
  });

  it.each([
    ['404', new Response('{}', { status: 404 }), { ok: false, error: 'gone' }],
    ['429', new Response('{}', { status: 429, headers: { 'retry-after': '90' } }), { ok: false, error: 'limited', retryAfterS: 90 }],
    ['503', new Response('{}', { status: 503 }), { ok: false, error: 'network' }],
    ['an answer the schema refuses', Response.json({ ...ANSWER, widget: 'https://example.com/?x' }, { status: 201 }), { ok: false, error: 'network' }],
    ['no connection', new TypeError('Failed to fetch'), { ok: false, error: 'network' }],
  ])('turn an order’s %s into its failure', async (_, response, expected) => {
    expect(await createBuyApi(fetcherOf(response).fetcher).order('pass', 'en')).toStrictEqual(expected);
  });

  it('use the browser’s fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ state: 'pending' }));
    try {
      expect(await createBuyApi().state(ORDER)).toStrictEqual({ ok: true, value: { state: 'pending' } });
      expect(spy).toHaveBeenCalledWith(`/v1/licence/order/${ORDER}`, { method: 'GET', ...PRIVATE });
    } finally {
      spy.mockRestore();
    }
  });
});
