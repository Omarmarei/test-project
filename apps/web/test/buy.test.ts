import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import type { BuyPageProps } from '../src/buy/BuyPage';
import { BuyPage } from '../src/buy/BuyPage';
import { countryName } from '../src/buy/country-name';
import type { ApiResult, BuyApi, Fetcher } from '../src/phone/api';
import { createBuyApi, DEFAULT_RETRY_AFTER_S } from '../src/phone/api';
import { firstView, POLL_EVERY_MS, POLL_TRIES, pollOrder, startOrder, startTvOrder, viewAfterPoll } from '../src/buy/flow';
import { codeMailHref, groupVoucher, priceText } from '../src/buy/format';
import type { KeptOrder } from '../src/buy/keep';
import { BUY_KEY_PREFIX, forgetOrder, KEPT_FOR_MS, keepOrder, keptOrder, purgeKept } from '../src/buy/keep';
import type { OrderAnswer, OrderStateAnswer, TvOrderAnswer } from '../src/buy/order';
import { isHouseholdId, isOrderId, ORDER_WIDGET_URL, orderAnswerSchema, orderStateSchema, tvOrderAnswerSchema } from '../src/buy/order';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS, otherLangs } from '../src/phone/lang';
import { createMailSetup, mailOffered } from '../src/server/mail';
import { ORDER_UNPAID_KEPT_MS } from '../src/server/sale';
import { pingbackOrderId, PAYMENTWALL_WIDGET_URL } from '../src/server/stores/paymentwall';
import * as server from '../src/server/subscribe';
import { EMAIL_MAX, normalEmail } from '../src/subscribe/email';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * The buy page's browser side (RELAY steps 78w3, 78w3c): the order's answer checked, the code
 * kept in the browser's storage before the payment (30 days at most, purged after, removed once
 * the buyer has saved it), the price, the code and the mail to oneself as shown, the order's
 * start, and the bounded poll after Paymentwall sends the buyer back. Step 87b2: the optional
 * address (kept beside the code, sent with the order and the gift tick), and the page's box only
 * where the server can mail.
 */

const ORDER = `o${'0123456789abcdef'.repeat(2)}`;
const OTHER = `o${'f'.repeat(32)}`;
const CODE = '7K3M9QZT2W4X';
const WIDGET = `${PAYMENTWALL_WIDGET_URL}?key=k&uid=${ORDER}&sign=abc`;
// Decision 20 (step 90b1): a Home at the e2e server's Saudi price.
const ANSWER: OrderAnswer = { order: ORDER, code: CODE, amount: '94.00', currency: 'SAR', widget: WIDGET };
const NOW = Date.UTC(2026, 11, 3, 12);
const KEPT: KeptOrder = { code: CODE, product: 'home', expires: NOW + KEPT_FOR_MS };
/** A household id as a TV's QR names it (step 78w4a). */
const HOME = `${'A'.repeat(42)}w`;

/** A `localStorage` stand-in: a map, or one whose calls throw. */
function memoryStorage(fail: 'none' | 'set' | 'get' | 'lies' | 'remove' = 'none'): Storage & { readonly map: Map<string, string> } {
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
    removeItem: (key) => {
      if (fail === 'remove') throw new DOMException('denied', 'SecurityError');
      map.delete(key);
    },
  };
}

const blocked = () => {
  throw new DOMException('denied', 'SecurityError');
};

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
    ['an amount without decimals', { ...ANSWER, amount: '94' }],
    ['a currency that isn’t three capitals', { ...ANSWER, currency: 'sar' }],
    ['a missing field', { order: ORDER, code: CODE, amount: '94.00', currency: 'SAR' }],
    ['a number for text', { ...ANSWER, amount: 94 }],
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

describe('the code kept in this browser', () => {
  it('is stored under its order with its expiry, read back, and given back for that order only', () => {
    const storage = memoryStorage();
    expect(keepOrder(() => storage, ORDER, KEPT)).toBe(true);
    expect([...storage.map.entries()]).toStrictEqual([[`${BUY_KEY_PREFIX}${ORDER}`, JSON.stringify({ code: CODE, product: 'home', expires: NOW + KEPT_FOR_MS })]]);
    expect(BUY_KEY_PREFIX).toBe('lablo.buy.');
    expect(keptOrder(() => storage, ORDER, NOW)).toStrictEqual(KEPT);
    expect(keptOrder(() => storage, OTHER, NOW)).toBeNull();
  });

  it('keeps the address its code is mailed to beside it, and an entry without one exactly as before (step 87b2)', () => {
    const storage = memoryStorage();
    const mailed: KeptOrder = { ...KEPT, email: 'buyer@example.com' };
    expect(keepOrder(() => storage, ORDER, mailed)).toBe(true);
    expect(storage.map.get(`${BUY_KEY_PREFIX}${ORDER}`)).toBe(JSON.stringify({ code: CODE, product: 'home', expires: NOW + KEPT_FOR_MS, email: 'buyer@example.com' }));
    expect(keptOrder(() => storage, ORDER, NOW)).toStrictEqual(mailed);
    // Without an address: no `email` key at all, so an entry reads as it did before.
    keepOrder(() => storage, OTHER, KEPT);
    expect(storage.map.get(`${BUY_KEY_PREFIX}${OTHER}`)).toBe(JSON.stringify({ code: CODE, product: 'home', expires: NOW + KEPT_FOR_MS }));
    expect(keptOrder(() => storage, OTHER, NOW)).toStrictEqual(KEPT);
  });

  it.each([
    ['not an address', 'nobody'],
    ['not as the order keeps it (upper case)', 'Buyer@Example.com'],
    ['not a string', 42],
  ])('drops an address that is %s, never the code', (_, email) => {
    const storage = memoryStorage();
    storage.setItem(`${BUY_KEY_PREFIX}${ORDER}`, JSON.stringify({ code: CODE, product: 'home', expires: NOW + KEPT_FOR_MS, email }));
    expect(keptOrder(() => storage, ORDER, NOW)).toStrictEqual(KEPT);
    purgeKept(() => storage, NOW);
    expect(storage.map.size).toBe(1);
  });

  it('is kept for 30 days, as long as the server keeps an unpaid order', () => {
    expect(KEPT_FOR_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(KEPT_FOR_MS).toBe(ORDER_UNPAID_KEPT_MS);
  });

  it('is given back until its expiry, and not from then on', () => {
    const storage = memoryStorage();
    keepOrder(() => storage, ORDER, KEPT);
    expect(keptOrder(() => storage, ORDER, KEPT.expires - 1)).toStrictEqual(KEPT);
    expect(keptOrder(() => storage, ORDER, KEPT.expires)).toBeNull();
    expect(keptOrder(() => storage, ORDER, KEPT.expires + 1)).toBeNull();
  });

  it.each([
    ['the storage can’t be reached', 'get' as const],
    ['a write is refused', 'set' as const],
    ['a write keeps nothing', 'lies' as const],
  ])('is not kept when %s', (_, fail) => {
    expect(keepOrder(() => memoryStorage(fail), ORDER, KEPT)).toBe(false);
  });

  it('is not kept when the storage itself can’t be had (a blocked site)', () => {
    expect(keepOrder(blocked, ORDER, KEPT)).toBe(false);
    expect(keptOrder(blocked, ORDER, NOW)).toBeNull();
  });

  it('keeps nothing under an id that isn’t an order’s', () => {
    const storage = memoryStorage();
    expect(keepOrder(() => storage, 'lablo', KEPT)).toBe(false);
    expect(storage.map.size).toBe(0);
    expect(keptOrder(() => storage, 'lablo', NOW)).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['no JSON', '{'],
    ['another code', JSON.stringify({ code: 'not a code', product: 'one', expires: NOW + 1 })],
    ['another product', JSON.stringify({ code: CODE, product: 'month', expires: NOW + 1 })],
    // Decision 20: the old products, and the upgrade, which a website code never is.
    ['a pass', JSON.stringify({ code: CODE, product: 'pass', expires: NOW + 1 })],
    ['a lifetime', JSON.stringify({ code: CODE, product: 'lifetime', expires: NOW + 1 })],
    ['an upgrade', JSON.stringify({ code: CODE, product: 'upgrade', expires: NOW + 1 })],
    ['a missing product', JSON.stringify({ code: CODE, expires: NOW + 1 })],
    ['a missing expiry', JSON.stringify({ code: CODE, product: 'one' })],
    ['an expiry that isn’t a number', JSON.stringify({ code: CODE, product: 'one', expires: String(NOW + 1) })],
    ['no object', JSON.stringify([CODE, 'one', NOW + 1])],
    ['null', 'null'],
  ])('gives nothing back for %s', (_, stored) => {
    const storage = memoryStorage();
    if (stored !== null) storage.map.set(`${BUY_KEY_PREFIX}${ORDER}`, stored);
    expect(keptOrder(() => storage, ORDER, NOW)).toBeNull();
  });

  it('is removed for its order only, once the buyer has saved it', () => {
    const storage = memoryStorage();
    keepOrder(() => storage, ORDER, KEPT);
    keepOrder(() => storage, OTHER, KEPT);
    forgetOrder(() => storage, ORDER);
    expect(keptOrder(() => storage, ORDER, NOW)).toBeNull();
    expect([...storage.map.keys()]).toStrictEqual([`${BUY_KEY_PREFIX}${OTHER}`]);
  });

  it('is removed without a throw where the storage throws', () => {
    expect(() => forgetOrder(blocked, ORDER)).not.toThrow();
    const refusing = memoryStorage('remove');
    keepOrder(() => refusing, ORDER, KEPT);
    expect(() => forgetOrder(() => refusing, ORDER)).not.toThrow();
  });
});

describe('the purge when the page loads', () => {
  const LIVE = `o${'1'.repeat(32)}`;
  const OLD = `o${'2'.repeat(32)}`;
  const BROKEN = `o${'3'.repeat(32)}`;

  it('removes this page’s entries that are past their expiry, unreadable, or not an order’s, and nothing else', () => {
    const storage = memoryStorage();
    keepOrder(() => storage, LIVE, { ...KEPT, expires: NOW + 1 });
    keepOrder(() => storage, OLD, { ...KEPT, expires: NOW });
    storage.map.set(`${BUY_KEY_PREFIX}${BROKEN}`, '{');
    storage.map.set(`${BUY_KEY_PREFIX}draft`, JSON.stringify(KEPT));
    // Not the page's: another key of the origin, and one without the prefix's dot.
    storage.map.set('lablo.theme', 'dark');
    storage.map.set('lablo.buy', 'kept');
    purgeKept(() => storage, NOW);
    expect([...storage.map.keys()].sort()).toStrictEqual(['lablo.buy', `${BUY_KEY_PREFIX}${LIVE}`, 'lablo.theme']);
    expect(keptOrder(() => storage, LIVE, NOW)).toStrictEqual({ ...KEPT, expires: NOW + 1 });
  });

  it('removes every expired entry, however many are next to each other', () => {
    const storage = memoryStorage();
    for (const order of [LIVE, OLD, BROKEN]) keepOrder(() => storage, order, { ...KEPT, expires: NOW - 1 });
    purgeKept(() => storage, NOW);
    expect(storage.map.size).toBe(0);
  });

  it.each([
    ['the storage can’t be had', null],
    ['a read throws', 'get' as const],
    ['a removal throws', 'remove' as const],
  ])('removes nothing, and doesn’t throw, when %s', (_, fail) => {
    if (fail === null) {
      expect(() => purgeKept(blocked, NOW)).not.toThrow();
      return;
    }
    const storage = memoryStorage(fail);
    storage.map.set(`${BUY_KEY_PREFIX}${OLD}`, JSON.stringify({ ...KEPT, expires: NOW }));
    storage.map.set(`${BUY_KEY_PREFIX}${LIVE}`, JSON.stringify({ ...KEPT, expires: NOW + 1 }));
    expect(() => purgeKept(() => storage, NOW)).not.toThrow();
    expect(storage.map.size).toBe(2);
  });
});

describe('the price and the code as shown', () => {
  it('give the price in the page’s language with Latin digits', () => {
    expect(priceText('en', '12.99', 'USD')).toBe('$12.99');
    // A no-break space keeps the currency on the amount's line.
    expect(priceText('en', '94.00', 'SAR')).toBe(`SAR${String.fromCharCode(0xa0)}94.00`);
    const arabic = priceText('ar', '94.00', 'SAR');
    expect(arabic).toContain('94.00');
    expect(arabic).not.toMatch(/[٠-٩]/);
    expect(arabic).toBe(new Intl.NumberFormat('ar-u-nu-latn', { style: 'currency', currency: 'SAR' }).format(94));
    // A currency's own decimals.
    expect(priceText('en', '1500.00', 'JPY')).toBe('¥1,500');
    // French and Spanish in Lablo's markets' formats (step 84e2): fr-CA's comma and no-break
    // spaces, es-US's commas.
    const nb = String.fromCharCode(0xa0);
    expect(priceText('fr', '1234.50', 'CAD')).toBe(`1${nb}234,50${nb}$`);
    expect(priceText('fr', '24.99', 'USD')).toBe(`24,99${nb}$${nb}US`);
    expect(priceText('es', '1234.50', 'USD')).toBe('$1,234.50');
    expect(priceText('es', '94.00', 'SAR')).toBe(`SAR${nb}94.00`);
  });

  it('give the code in three groups of four, as a person copies it down', () => {
    expect(groupVoucher(CODE)).toBe('7K3M 9QZT 2W4X');
  });
});

/** A `mailto:` link's address and its fields, decoded. */
function mailParts(href: string): { address: string; names: string[]; subject: string; body: string } {
  const match = /^mailto:([^?]*)\?(.*)$/.exec(href);
  expect(match).not.toBeNull();
  const fields = (match![2] ?? '').split('&').map((field) => field.split('='));
  const value = (name: string) => decodeURIComponent(fields.find(([key]) => key === name)?.[1] ?? '');
  return { address: match![1] ?? '', names: fields.map(([key]) => key ?? ''), subject: value('subject'), body: value('body') };
}

describe('the mail to oneself', () => {
  it.each([
    ['en', 'home'],
    ['en', 'one'],
    ['ar', 'home'],
    ['ar', 'one'],
    ['fr', 'one'],
    ['es', 'home'],
  ] as const)('in %s for a %s: no address, a subject without the code, and the code with the TV’s path in the body', (lang, product) => {
    const href = codeMailHref(lang, CODE, product);
    const { address, names, subject, body } = mailParts(href);
    expect(address).toBe('');
    expect(names).toStrictEqual(['subject', 'body']);
    expect(subject).toBe(t(lang, 'buy.mailSubject'));
    expect(subject).not.toContain(CODE.slice(0, 4));
    expect(body.split('\r\n')).toStrictEqual([
      t(lang, 'buy.mailIntro'),
      groupVoucher(CODE),
      '',
      // The product's name; neither a One nor a Home ends, so no line about when a year starts (decision 20).
      t(lang, product === 'one' ? 'buy.one' : 'buy.home'),
      '',
      t(lang, 'buy.use'),
      t(lang, 'buy.useLocked'),
    ]);
    // Encoded whole: no space, plus, line break or bare colon left in the link after `mailto:`.
    expect(href.slice('mailto:'.length)).not.toMatch(/[ +\r\n:]/);
    // Short enough for any mail app (Arabic takes six characters a letter once encoded).
    expect(href.length).toBeLessThan(2000);
  });

  it('is the subject and the body each through encodeURIComponent, lines joined by CRLF', () => {
    const lines = [t('en', 'buy.mailIntro'), '7K3M 9QZT 2W4X', '', t('en', 'buy.home'), '', t('en', 'buy.use'), t('en', 'buy.useLocked')];
    expect(codeMailHref('en', CODE, 'home')).toBe(`mailto:?subject=${encodeURIComponent(t('en', 'buy.mailSubject'))}&body=${encodeURIComponent(lines.join('\r\n'))}`);
  });
});

/** An API whose answers are given in order; it records each call. */
function scriptedApi(orders: ApiResult<OrderAnswer>[], states: ApiResult<OrderStateAnswer>[] = [], tvOrders: ApiResult<TvOrderAnswer>[] = []): BuyApi & { readonly calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    order: async (product, lang, mail) => {
      calls.push(`order ${product} ${lang}${mail === undefined ? '' : ` ${mail.email} ${mail.gift ? 'gift' : 'own'}`}`);
      return orders.shift()!;
    },
    tvOrder: async (product, lang, household) => {
      calls.push(`tv ${product} ${lang} ${household}`);
      return tvOrders.shift()!;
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
  it('keeps the code for 30 days from the order, then goes to the widget', async () => {
    const storage = memoryStorage();
    const api = scriptedApi([ok(ANSWER)]);
    expect(await startOrder(api, () => storage, 'home', 'ar', NOW)).toStrictEqual({ kind: 'leave', widget: WIDGET });
    expect(api.calls).toStrictEqual(['order home ar']);
    expect(keptOrder(() => storage, ORDER, NOW)).toStrictEqual({ code: CODE, product: 'home', expires: NOW + KEPT_FOR_MS });
  });

  it('keeps the product it asked for', async () => {
    const storage = memoryStorage();
    await startOrder(scriptedApi([ok(ANSWER)]), () => storage, 'one', 'en', NOW);
    expect(keptOrder(() => storage, ORDER, NOW)?.product).toBe('one');
  });

  it('doesn’t start a payment whose code this browser can’t keep', async () => {
    expect(await startOrder(scriptedApi([ok(ANSWER)]), () => memoryStorage('set'), 'one', 'en', NOW)).toStrictEqual({ kind: 'storage' });
    expect(await startOrder(scriptedApi([ok(ANSWER)]), () => memoryStorage('set'), 'one', 'en', NOW, { email: 'buyer@example.com', gift: false })).toStrictEqual({ kind: 'storage' });
  });

  it.each([
    [false, 'own'],
    [true, 'gift'],
  ])('with an address (gift %s): asks for the code mail, and keeps the address beside the code (step 87b2)', async (gift, said) => {
    const storage = memoryStorage();
    const api = scriptedApi([ok(ANSWER)]);
    expect(await startOrder(api, () => storage, 'one', 'fr', NOW, { email: 'buyer@example.com', gift })).toStrictEqual({ kind: 'leave', widget: WIDGET });
    expect(api.calls).toStrictEqual([`order one fr buyer@example.com ${said}`]);
    expect(keptOrder(() => storage, ORDER, NOW)).toStrictEqual({ code: CODE, product: 'one', expires: NOW + KEPT_FOR_MS, email: 'buyer@example.com' });
  });

  it.each([
    ['too many tries', { ok: false, error: 'limited', retryAfterS: 3600 } as const, 'limited'],
    ['the day’s codes all ordered', { ok: false, error: 'limited', retryAfterS: 3601 } as const, 'dayLimit'],
    ['no sale of it here', { ok: false, error: 'gone' } as const, 'failed'],
    ['a conflict', { ok: false, error: 'conflict' } as const, 'failed'],
    ['no answer', { ok: false, error: 'network' } as const, 'failed'],
    ['terms that changed while the page was open', { ok: false, error: 'agree' } as const, 'agree'],
  ])('says so on %s, keeping nothing', async (_, answer, kind) => {
    const storage = memoryStorage();
    expect(await startOrder(scriptedApi([answer]), () => storage, 'one', 'en', NOW)).toStrictEqual({ kind });
    expect(storage.map.size).toBe(0);
  });
});

describe('a TV’s QR (step 78w4a)', () => {
  const TV_ANSWER: TvOrderAnswer = { amount: '94.00', currency: 'SAR', widget:`${PAYMENTWALL_WIDGET_URL}?key=k&uid=${'ab'.repeat(32)}&sign=abc` };

  it('names a household as the server takes it: 43 base64url characters, the last one canonical', () => {
    expect(isHouseholdId(HOME)).toBe(true);
    expect(isHouseholdId(`${'_-'.repeat(21)}0`)).toBe(true);
    for (const id of [`${'A'.repeat(42)}B`, HOME.slice(1), `${HOME}A`, `${'A'.repeat(41)}+w`, `${'A'.repeat(41)}/w`, `${'A'.repeat(41)}=w`, 'ab'.repeat(32), '', null, 7]) expect(isHouseholdId(id), String(id)).toBe(false);
  });

  it('checks its answer whole: a price and Paymentwall’s widget, nothing about an order', () => {
    expect(tvOrderAnswerSchema.safeParse(TV_ANSWER)).toStrictEqual({ success: true, data: TV_ANSWER });
    expect(tvOrderAnswerSchema.safeParse({ ...TV_ANSWER, order: ORDER, code: CODE })).toStrictEqual({ success: true, data: TV_ANSWER });
    for (const value of [
      { ...TV_ANSWER, widget: 'https://example.com/api/subscription?uid=x' },
      { ...TV_ANSWER, widget: PAYMENTWALL_WIDGET_URL },
      { ...TV_ANSWER, amount: '94' },
      { ...TV_ANSWER, currency: 'sar' },
      { amount: '94.00', currency: 'SAR' },
      { ...TV_ANSWER, amount: 94 },
      null,
      'widget',
    ])
      expect(tvOrderAnswerSchema.safeParse(value).success, JSON.stringify(value)).toBe(false);
  });

  it('opens on the offers, its paid view back from the widget, or says a malformed link doesn’t work; it wins over an order', () => {
    expect(firstView(null, HOME, false)).toStrictEqual({ kind: 'offers' });
    expect(firstView(null, HOME, true)).toStrictEqual({ kind: 'tvPaid' });
    expect(firstView(ORDER, HOME, false)).toStrictEqual({ kind: 'offers' });
    for (const bad of [`${'A'.repeat(42)}B`, '', 'x']) {
      expect(firstView(null, bad, false)).toStrictEqual({ kind: 'tvLink' });
      expect(firstView(ORDER, bad, true)).toStrictEqual({ kind: 'tvLink' });
    }
    // A household the server has no country for: no price, so a new QR; paid already stays paid.
    expect(firstView(null, HOME, false, true)).toStrictEqual({ kind: 'tvLink' });
    expect(firstView(null, HOME, true, true)).toStrictEqual({ kind: 'tvPaid' });
    // Without one, as before: the offers, the order's poll, or no such order.
    expect(firstView(null, null, false)).toStrictEqual({ kind: 'offers' });
    expect(firstView(null, null, true)).toStrictEqual({ kind: 'offers' });
    expect(firstView(ORDER, null, false)).toStrictEqual({ kind: 'confirming' });
    expect(firstView('o1', null, false)).toStrictEqual({ kind: 'unknown' });
  });

  it('asks for the household’s widget and goes to it, keeping nothing', async () => {
    const api = scriptedApi([], [], [ok(TV_ANSWER)]);
    expect(await startTvOrder(api, 'home', 'ar', HOME)).toStrictEqual({ kind: 'leave', widget: TV_ANSWER.widget });
    expect(api.calls).toStrictEqual([`tv home ar ${HOME}`]);
  });

  it.each([
    ['a household the server doesn’t know', { ok: false, error: 'gone' } as const, 'tvLink'],
    ['too many tries', { ok: false, error: 'limited', retryAfterS: 60 } as const, 'limited'],
    ['a conflict', { ok: false, error: 'conflict' } as const, 'failed'],
    ['no answer', { ok: false, error: 'network' } as const, 'failed'],
    ['terms that changed while the page was open', { ok: false, error: 'agree' } as const, 'agree'],
  ])('says so on %s', async (_, answer, kind) => {
    expect(await startTvOrder(scriptedApi([], [], [answer]), 'one', 'en', HOME)).toStrictEqual({ kind });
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
  it('shows the code where this browser kept it, and says so where it didn’t', () => {
    expect(viewAfterPoll('paid', KEPT)).toStrictEqual({ kind: 'paid', kept: KEPT });
    expect(viewAfterPoll('paid', null)).toStrictEqual({ kind: 'lost' });
  });

  it.each(['refunded', 'unknown', 'late'] as const)('%s: the same view, with or without the code', (result) => {
    expect(viewAfterPoll(result, KEPT)).toStrictEqual({ kind: result });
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

  it('post the order to the page’s own origin, privately, with the product, the language and the terms’ version only', async () => {
    const { fetcher, calls } = fetcherOf(Response.json(ANSWER, { status: 201 }));
    expect(await createBuyApi(fetcher).order('home', 'ar')).toStrictEqual({ ok: true, value: ANSWER });
    expect(calls).toStrictEqual([['/v1/licence/order', { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body: `{"product":"home","lang":"ar","terms":"${TERMS_VERSION}"}` }]]);
  });

  it.each([
    [false, `{"product":"one","lang":"es","terms":"${TERMS_VERSION}","email":"buyer@example.com","gift":false}`],
    [true, `{"product":"one","lang":"es","terms":"${TERMS_VERSION}","email":"buyer@example.com","gift":true}`],
  ])('post an order with an address and the gift tick (%s), privately (step 87b2)', async (gift, body) => {
    const { fetcher, calls } = fetcherOf(Response.json(ANSWER, { status: 201 }));
    expect(await createBuyApi(fetcher).order('one', 'es', { email: 'buyer@example.com', gift })).toStrictEqual({ ok: true, value: ANSWER });
    expect(calls).toStrictEqual([['/v1/licence/order', { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body }]]);
  });

  it('post a TV’s order with its household, privately (step 78w4a)', async () => {
    const answer = { amount: '12.99', currency: 'USD', widget: WIDGET };
    const { fetcher, calls } = fetcherOf(Response.json(answer, { status: 201 }));
    expect(await createBuyApi(fetcher).tvOrder('one', 'en', HOME)).toStrictEqual({ ok: true, value: answer });
    expect(calls).toStrictEqual([['/v1/licence/order', { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body: `{"product":"one","lang":"en","terms":"${TERMS_VERSION}","household":"${HOME}"}` }]]);
    expect(await createBuyApi(fetcherOf(new Response('{}', { status: 404 })).fetcher).tvOrder('one', 'en', HOME)).toStrictEqual({ ok: false, error: 'gone' });
    // Terms that changed while the page was open: said as such; any other refusal is a failure.
    const refused = (body: string) => createBuyApi(fetcherOf(new Response(body, { status: 403 })).fetcher).order('one', 'en');
    expect(await refused('{"error":"agree_first"}')).toStrictEqual({ ok: false, error: 'agree' });
    for (const body of ['{"error":"not_offered"}', 'not json', '']) expect(await refused(body), body).toStrictEqual({ ok: false, error: 'network' });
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
    expect(await createBuyApi(fetcherOf(response).fetcher).order('one', 'en')).toStrictEqual(expected);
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

describe('the page’s address box (step 87b2)', () => {
  // Decision 20 (step 90b1): a Home and a One, at the e2e server's default prices, in the server's order (Home first, step 90b4).
  const OFFERS: BuyPageProps['model'] = {
    kind: 'open',
    offers: [
      { product: 'home', amount: '24.99', currency: 'USD' },
      { product: 'one', amount: '12.99', currency: 'USD' },
    ],
  };
  const page = (props: Partial<BuyPageProps> = {}) =>
    parse(renderToStaticMarkup(createElement(BuyPage, { lang: 'en' as Lang, model: OFFERS, order: null, contact: LEGAL_CONTACT, ...props }))).querySelector(testId('buy'))!;

  it.each(LANGS)('in %s where the server can mail: before the offers, empty, its label, line and gift tick (unticked); the privacy line says the address is optional', (lang) => {
    const root = page({ lang, mail: true });
    const box = root.querySelector(testId('buy-email-box'))!;
    expect(box).not.toBeNull();
    const input = box.querySelector(testId('buy-email'))!;
    expect(input.attrs).toMatchObject({ id: 'buy-email', type: 'email', name: 'email', dir: 'ltr', autoComplete: 'email', inputMode: 'email', autoCapitalize: 'none', spellCheck: 'false', maxLength: String(EMAIL_MAX), value: '', 'aria-describedby': 'buy-email-line' });
    expect([input.attrs['aria-invalid'], input.attrs.disabled]).toStrictEqual([undefined, undefined]);
    expect(box.querySelector((e) => e.tag === 'label' && e.attrs.for === 'buy-email')?.textContent).toBe(t(lang, 'buy.emailLabel'));
    expect(box.querySelector((e) => e.attrs.id === 'buy-email-line')?.textContent).toBe(t(lang, 'buy.emailLine'));
    const gift = box.querySelector(testId('buy-gift'))!;
    expect(gift.attrs.type).toBe('checkbox');
    expect(gift.attrs.checked).toBeUndefined();
    expect(box.querySelector((e) => e.tag === 'label' && e.querySelector(testId('buy-gift')) !== null)?.textContent).toBe(t(lang, 'buy.gift'));
    // Nothing shown back and nothing said while the box is empty.
    expect(box.querySelector(testId('buy-email-to'))).toBeNull();
    expect(box.querySelector(testId('buy-email-bad'))).toBeNull();
    // Typed first, then a Buy pressed.
    const ids = root.querySelectorAll((e) => ['buy-email-box', 'buy-offer-one', 'buy-offer-home'].includes(e.attrs['data-testid'] ?? '')).map((e) => e.attrs['data-testid']);
    expect(ids).toStrictEqual(['buy-email-box', 'buy-offer-home', 'buy-offer-one']);
    expect(root.querySelector(testId('buy-privacy'))?.textContent).toBe(t(lang, 'buy.privacy'));
  });

  it.each([false, undefined])('where the server can’t mail (mail %s: on Vercel until step 34): no box, and the privacy line says nothing is asked', (mail) => {
    const root = page(mail === undefined ? {} : { mail });
    expect(root.getAttribute('data-view')).toBe('offers');
    expect(root.querySelector(testId('buy-email-box'))).toBeNull();
    expect(root.querySelector(tag('input'))).toBeNull();
    expect(root.querySelector(testId('buy-privacy'))?.textContent).toBe(t('en', 'buy.privacyNoEmail'));
  });

  it.each(LANGS)('in %s for a code locked to the buyer’s country (step 90e): a line under the promise and the refund and one under the gift tick, each naming the country', (lang) => {
    const name = countryName(lang, 'EG');
    const root = page({ lang, mail: true, locked: name });
    expect(root.querySelector(testId('buy-locked'))?.textContent).toBe(t(lang, 'buy.locked', { country: name }));
    expect(root.querySelector(testId('buy-email-box'))!.querySelector(testId('buy-gift-locked'))?.textContent).toBe(t(lang, 'buy.giftLocked', { country: name }));
    expect(t(lang, 'buy.locked', { country: name })).toContain(name);
    expect(t(lang, 'buy.giftLocked', { country: name })).toContain(name);
    // Under the promise, before the offers.
    const ids = root.querySelectorAll((e) => ['buy-promise', 'buy-locked', 'buy-offer-home'].includes(e.attrs['data-testid'] ?? '')).map((e) => e.attrs['data-testid']);
    expect(ids).toStrictEqual(['buy-promise', 'buy-locked', 'buy-offer-home']);
    // Where the server can't mail, the line alone.
    const noBox = page({ lang, locked: name });
    expect([noBox.querySelector(testId('buy-locked'))?.textContent, noBox.querySelector(testId('buy-gift-locked'))]).toStrictEqual([t(lang, 'buy.locked', { country: name }), null]);
  });

  it('says no lock where none is (null or absent), nor on a TV’s QR, which sells no code (step 90e)', () => {
    for (const root of [page({ mail: true }), page({ mail: true, locked: null }), page({ mail: true, household: HOME, locked: 'Egypt' })]) {
      expect([root.querySelector(testId('buy-locked')), root.querySelector(testId('buy-gift-locked'))]).toStrictEqual([null, null]);
    }
  });

  it('names a country in the page’s language from the server’s ICU, else gives its code (step 90e)', () => {
    expect(LANGS.map((lang) => countryName(lang, 'EG'))).toStrictEqual(['Egypt', 'مصر', 'Égypte', 'Egipto']);
    expect(countryName('en', 'SA')).toBe('Saudi Arabia');
    expect(countryName('en', 'not a code')).toBe('not a code');
  });

  it('not on a TV’s QR (step 87f2 adds it with the TV’s link), nor where nothing is sold', () => {
    for (const root of [page({ mail: true, household: HOME }), page({ mail: true, model: { kind: 'open', offers: [] } })]) {
      expect(root.getAttribute('data-view')).toBe('offers');
      expect(root.querySelector(testId('buy-email-box'))).toBeNull();
      expect(root.querySelector(testId('buy-privacy'))?.textContent).toBe(t('en', 'buy.privacyNoEmail'));
    }
    expect(page({ mail: true, household: 'x' }).querySelector(testId('buy-email-box'))).toBeNull();
  });

  it.each(LANGS)('in %s (step 89e): the title, then the one status line every view keeps, empty on the offers and with its words while confirming; the offers a list, each Buy described by its card’s name; support’s address left untranslated', (lang) => {
    const mainOf = (root: El) => root.querySelector(tag('main'))!.children.filter((child): child is El => typeof child !== 'string');
    const offers = mainOf(page({ lang }));
    expect(offers.slice(0, 2).map((e) => [e.tag, e.attrs['data-testid'], e.getAttribute('role'), e.textContent])).toStrictEqual([
      ['h1', 'buy-title', null, t(lang, 'buy.title')],
      ['p', 'buy-status', 'status', ''],
    ]);
    expect(mainOf(page({ lang, order: ORDER })).map((e) => [e.tag, e.attrs['data-testid'], e.getAttribute('role'), e.textContent])).toStrictEqual([
      ['h1', 'buy-title', null, t(lang, 'buy.title')],
      ['p', 'buy-status', 'status', t(lang, 'buy.confirming')],
    ]);
    const root = page({ lang });
    expect(root.querySelector((e) => e.tag === 'ul' && e.getAttribute('class') === 'buy__offers')?.getAttribute('role')).toBe('list');
    // Decision 20: each card's name and line; only the Home's card carries the accent's class. On a TV's QR the One's line
    // says it covers the TV that showed the QR (step 90b1); the Home's is the same there.
    const tvRoot = page({ lang, household: HOME });
    // Q4's promise (step 90b4; the TV's own words, test/buy-words.test.ts), before the offers on both routes, then the refund where the buyer is.
    for (const each of [root, tvRoot]) {
      const ids = each.querySelectorAll((e) => ['buy-promise', 'buy-refund', 'buy-offer-home', 'buy-offer-one'].includes(e.attrs['data-testid'] ?? '')).map((e) => e.attrs['data-testid']);
      expect(ids).toStrictEqual(['buy-promise', 'buy-refund', 'buy-offer-home', 'buy-offer-one']);
      expect(each.querySelector(testId('buy-promise'))!.textContent).toBe(t(lang, 'buy.promise'));
      expect(each.querySelector(testId('buy-refund'))!.textContent).toBe(t(lang, 'buy.refundUnknown'));
    }
    for (const [refund, key] of [['EG', 'buy.refundEgypt'], ['QA', 'buy.refundQatar'], ['SA', 'buy.refundSaudiArabia'], ['none', 'buy.refundNone']] as const) {
      expect(page({ lang, refund }).querySelector(testId('buy-refund'))!.textContent, refund).toBe(t(lang, key));
    }
    // Saudi Arabia's warranty (from 26 May 2027: `warrantyLine`), after the refund in the box; none without it.
    expect(root.querySelector(testId('buy-warranty'))).toBeNull();
    const saudi = page({ lang, refund: 'SA', warranty: 'SA' });
    expect(saudi.querySelector(testId('buy-warranty'))!.textContent).toBe(t(lang, 'buy.boxWarrantySA'));
    const facts = saudi.querySelectorAll((e) => ['buy-refund', 'buy-warranty', 'buy-box-terms'].includes(e.attrs['data-testid'] ?? '')).map((e) => e.attrs['data-testid']);
    expect(facts).toStrictEqual(['buy-refund', 'buy-warranty', 'buy-box-terms']);
    for (const product of ['one', 'home'] as const) {
      const card = root.querySelector(testId(`buy-offer-${product}`))!;
      const name = card.querySelector(tag('h2'))!;
      expect([name.getAttribute('id'), name.textContent]).toStrictEqual([`buy-name-${product}`, t(lang, product === 'one' ? 'buy.one' : 'buy.home')]);
      expect(card.querySelector(testId(`buy-${product}`))!.getAttribute('aria-describedby')).toBe(`buy-name-${product}`);
      expect(card.querySelector(tag('p'))!.textContent).toBe(t(lang, product === 'one' ? 'buy.oneLine' : 'buy.homeLine'));
      expect(card.getAttribute('class')!.split(' ').includes('buy__offer--home')).toBe(product === 'home');
      const tvCard = tvRoot.querySelector(testId(`buy-offer-${product}`))!;
      expect(tvCard.querySelector(tag('h2'))!.textContent).toBe(name.textContent);
      expect(tvCard.querySelector(tag('p'))!.textContent).toBe(t(lang, product === 'one' ? 'buy.tvOneLine' : 'buy.homeLine'));
    }
    // A TV's licence paid: support's address, as a mail link the browser's translator leaves alone.
    const paid = page({ lang, household: HOME, paid: true });
    expect(paid.getAttribute('data-view')).toBe('tvPaid');
    const mail = paid.querySelector((e) => e.tag === 'a' && e.getAttribute('href') === `mailto:${LEGAL_CONTACT}`)!;
    expect([mail.getAttribute('dir'), mail.getAttribute('translate'), mail.textContent]).toStrictEqual(['ltr', 'no', LEGAL_CONTACT]);
  });

  it('checks an address with the order’s route’s own rule', () => {
    expect(server.normalEmail).toBe(normalEmail);
    expect(server.EMAIL_MAX).toBe(EMAIL_MAX);
  });

  it('is offered where the mail setup holds, and not where it throws (on Vercel until step 34, or a short secret)', () => {
    expect(mailOffered(() => createMailSetup({}))).toBe(true);
    expect(mailOffered(() => createMailSetup({ VERCEL: '1' }))).toBe(false);
    expect(mailOffered(() => createMailSetup({ LABLO_MAIL_SECRET: 'short' }))).toBe(false);
  });
});

// Step 87f2's reminders box on `/buy?h=&m=` went with decision 20's Q6 (step 90b4): a TV's QR asks no address, and an old QR's `m` is dropped.
describe('a TV’s QR asks no address (Q6, step 90b4)', () => {
  const OFFERS: BuyPageProps['model'] = {
    kind: 'open',
    offers: [
      { product: 'home', amount: '24.99', currency: 'USD' },
      { product: 'one', amount: '12.99', currency: 'USD' },
    ],
  };
  const page = (props: Partial<BuyPageProps> = {}) =>
    parse(renderToStaticMarkup(createElement(BuyPage, { lang: 'en' as Lang, model: OFFERS, order: null, contact: LEGAL_CONTACT, mail: true, household: HOME, ...props }))).querySelector(testId('buy'))!;

  it.each(LANGS)('in %s: no form and no reminders box before the offers, the privacy line without an address, the language links with the household alone', (lang) => {
    for (const root of [page({ lang }), page({ lang, paid: true })]) {
      expect(root.querySelector(tag('form'))).toBeNull();
      expect(root.querySelector(testId('buy-remind'))).toBeNull();
    }
    const root = page({ lang });
    expect(root.querySelector(testId('buy-privacy'))?.textContent).toBe(t(lang, 'buy.privacyNoEmail'));
    for (const other of otherLangs(lang)) expect(root.querySelector(testId(`buy-switch-${other}`))?.getAttribute('href')).toBe(`/buy?lang=${other}&h=${HOME}`);
  });
});
