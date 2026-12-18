import { afterEach, describe, expect, it, vi } from 'vitest';
import { LicenceSetupError } from '../src/server/licence-setup';
import { PriceBookUnavailable } from '../src/server/price-book';
import {
  codeLock,
  HOUSEHOLD_ONLY_COUNTRIES,
  newOrderId,
  pageOrigin,
  ORDER_UNPAID_KEPT_MS,
  orderRequestSchema,
  resetSalePrices,
  SALE_LANGUAGES,
  SALE_LIMITS,
  SALE_OFFER_ORDER,
  SALE_PAGE_PATH,
  SALE_PRICES_ENV,
  SALE_PRODUCT_NAMES,
  saleModel,
  saleOffers,
  salePrices,
  salePricesFrom,
} from '../src/server/sale';
import { householdUid, pingbackHouseholdId, pingbackOrderId } from '../src/server/stores/paymentwall';

/**
 * The website's sale, the parts that need no database (RELAY step 78w2): the prices and the
 * switch (`LABLO_WEB_PRICES`), the offers for a country, the order's request and its id.
 */

const env = (value: string | undefined): Record<string, string | undefined> => ({ [SALE_PRICES_ENV]: value });
// Decision 20 (step 90b1): a One and a Home, at the e2e server's prices (web-db.ts), and a country that sells only the Home.
const PRICES = JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, SA: { currency: 'SAR', one: '49.00', home: '94.00' }, AE: { currency: 'AED', home: '92.00' } });

describe('the prices and the switch', () => {
  it('are one env value', () => {
    expect(SALE_PRICES_ENV).toBe('LABLO_WEB_PRICES');
  });

  it('switch the sale off when unset or empty', () => {
    expect(salePricesFrom({})).toBeNull();
    expect(salePricesFrom(env(undefined))).toBeNull();
    expect(salePricesFrom(env(''))).toBeNull();
  });

  it('give each country’s own offers, Home first, on both routes, and nothing without a country', () => {
    const prices = salePricesFrom(env(PRICES));
    for (const route of ['code', 'household'] as const) {
      expect(saleOffers(prices, 'SA', route), route).toStrictEqual([
        { product: 'home', amount: '94.00', currency: 'SAR' },
        { product: 'one', amount: '49.00', currency: 'SAR' },
      ]);
      expect(saleOffers(prices, 'US', route), route).toStrictEqual([
        { product: 'home', amount: '24.99', currency: 'USD' },
        { product: 'one', amount: '12.99', currency: 'USD' },
      ]);
      // No geo header, or a country without a price of its own: nothing.
      expect(saleOffers(prices, null, route), route).toStrictEqual([]);
      expect(saleOffers(prices, 'KW', route), route).toStrictEqual([]);
      // A product left out of a country's entry isn't sold there.
      expect(saleOffers(prices, 'AE', route), route).toStrictEqual([{ product: 'home', amount: '92.00', currency: 'AED' }]);
    }
    // Home first whatever the entry's order (the TV's order, decision 20's Q4).
    expect(SALE_OFFER_ORDER).toStrictEqual(['home', 'one']);
    const reversed = salePricesFrom(env(JSON.stringify({ US: { one: '12.99', currency: 'USD', home: '24.99' } })));
    expect(saleOffers(reversed, 'US', 'code')).toStrictEqual(saleOffers(prices, 'US', 'code'));
  });

  it('offer nothing where no entry names the country, and nothing at all while off', () => {
    const prices = salePricesFrom(env(JSON.stringify({ SA: { currency: 'SAR', one: '49.00' } })));
    expect(saleOffers(prices, 'US', 'code')).toStrictEqual([]);
    expect(saleOffers(prices, null, 'household')).toStrictEqual([]);
    expect(saleOffers(prices, 'SA', 'code')).toStrictEqual([{ product: 'one', amount: '49.00', currency: 'SAR' }]);
    expect(saleOffers(null, 'SA', 'household')).toStrictEqual([]);
  });

  it('take an amount of 1 to 6 digits with two decimals, above zero', () => {
    for (const amount of ['0.01', '1.00', '19.99', '999999.99', '000.30']) {
      const prices = salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: amount } })));
      expect(saleOffers(prices, 'US', 'code'), amount).toStrictEqual([{ product: 'one', amount, currency: 'USD' }]);
    }
  });

  it('read and check the upgrade’s price, and offer it only to a TV’s QR for a household that may upgrade, in Home’s place (step 90c1)', () => {
    const prices = salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99', upgrade: '12.00' }, CA: { currency: 'CAD', home: '29.99', upgrade: '14.00' }, GB: { currency: 'GBP', one: '9.99', home: '19.99' } })));
    expect(prices!.get('US')).toStrictEqual({ currency: 'USD', one: '12.99', home: '24.99', upgrade: '12.00' });
    expect(prices!.get('CA')).toStrictEqual({ currency: 'CAD', home: '29.99', upgrade: '14.00' });
    const products = (country: string, route: 'code' | 'household', upgrade?: boolean) => saleOffers(prices, country, route, upgrade).map((offer) => [offer.product, offer.amount, offer.currency]);
    for (const route of ['code', 'household'] as const) {
      expect(products('US', route), route).toStrictEqual([
        ['home', '24.99', 'USD'],
        ['one', '12.99', 'USD'],
      ]);
      expect(products('CA', route), route).toStrictEqual([['home', '29.99', 'CAD']]);
    }
    // A household holding a One and no Home: the upgrade in Home's place, then a One.
    expect(products('US', 'household', true)).toStrictEqual([
      ['upgrade', '12.00', 'USD'],
      ['one', '12.99', 'USD'],
    ]);
    expect(products('CA', 'household', true)).toStrictEqual([['upgrade', '14.00', 'CAD']]);
    // No upgrade price there: Home and One, as before.
    expect(products('GB', 'household', true)).toStrictEqual([
      ['home', '19.99', 'GBP'],
      ['one', '9.99', 'GBP'],
    ]);
    // A code is never an upgrade.
    expect(products('US', 'code', true)).toStrictEqual([
      ['home', '24.99', 'USD'],
      ['one', '12.99', 'USD'],
    ]);
  });

  it('sell Egypt’s price only to a TV’s QR (decision 20’s Q7)', () => {
    expect([...HOUSEHOLD_ONLY_COUNTRIES]).toStrictEqual(['EG']);
    const prices = salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, EG: { currency: 'EGP', one: '299.00', home: '499.00' } })));
    expect(saleOffers(prices, 'EG', 'household')).toStrictEqual([
      { product: 'home', amount: '499.00', currency: 'EGP' },
      { product: 'one', amount: '299.00', currency: 'EGP' },
    ]);
    // No Egyptian code at Egypt's price.
    expect(saleOffers(prices, 'EG', 'code')).toStrictEqual([]);
    // Another country's codes are untouched.
    expect(saleOffers(prices, 'US', 'code')).toHaveLength(2);
    // Without an EG entry, Egypt is sold nothing on either route.
    const noEgypt = salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } })));
    for (const route of ['code', 'household'] as const) expect(saleOffers(noEgypt, 'EG', route), route).toStrictEqual([]);
  });

  it('sell every code locked to its country, Egypt’s where its entry says `lock: true` (step 90e)', () => {
    const prices = salePricesFrom(
      env(
        JSON.stringify({
          US: { currency: 'USD', one: '12.99', home: '24.99' },
          EG: { currency: 'EGP', one: '299.00', home: '499.00', lock: true },
          SA: { currency: 'SAR', one: '49.00', home: '94.00', lock: false },
          IN: { currency: 'INR', one: '499.00', lock: true },
        }),
      ),
    );
    // `lock` is kept only when true.
    expect(prices?.get('EG')).toStrictEqual({ currency: 'EGP', one: '299.00', home: '499.00', lock: true });
    expect(prices?.get('SA')).toStrictEqual({ currency: 'SAR', one: '49.00', home: '94.00' });
    expect(prices?.get('IN')).toStrictEqual({ currency: 'INR', one: '499.00', lock: true });
    // Egypt's codes sell at Egypt's price once locked, as its QR does.
    expect(saleOffers(prices, 'EG', 'code')).toStrictEqual([
      { product: 'home', amount: '499.00', currency: 'EGP' },
      { product: 'one', amount: '299.00', currency: 'EGP' },
    ]);
    expect(saleOffers(prices, 'EG', 'household')).toStrictEqual(saleOffers(prices, 'EG', 'code'));
    expect(saleOffers(prices, 'IN', 'code')).toStrictEqual([{ product: 'one', amount: '499.00', currency: 'INR' }]);
    // The country a code is locked to: the buyer's, wherever it has prices; else none.
    expect(codeLock(prices, 'EG')).toBe('EG');
    expect(codeLock(prices, 'IN')).toBe('IN');
    expect(codeLock(prices, 'SA')).toBe('SA');
    expect(codeLock(prices, 'US')).toBe('US');
    expect(codeLock(prices, 'KW')).toBeNull();
    expect(codeLock(prices, null)).toBeNull();
    expect(codeLock(null, 'EG')).toBeNull();
  });

  it('refuse a default entry ("*"), or a lock that is not true or false (step 90e)', () => {
    const cases: [string, string][] = [
      [JSON.stringify({ '*': { currency: 'USD', one: '12.99' } }), 'LABLO_WEB_PRICES has a key that is not two capital letters'],
      [JSON.stringify({ US: { currency: 'USD', one: '12.99' }, '*': { currency: 'USD', one: '12.99' } }), 'LABLO_WEB_PRICES has a key that is not two capital letters'],
      [JSON.stringify({ US: { currency: 'USD', one: '12.99' }, EG: { currency: 'EGP', one: '299.00', lock: 'true' } }), 'LABLO_WEB_PRICES has the entry for EG with a lock that is not true or false'],
      [JSON.stringify({ US: { currency: 'USD', one: '12.99' }, EG: { currency: 'EGP', one: '299.00', lock: 1 } }), 'LABLO_WEB_PRICES has the entry for EG with a lock that is not true or false'],
      [JSON.stringify({ US: { currency: 'USD', one: '12.99' }, EG: { currency: 'EGP', one: '299.00', lock: null } }), 'LABLO_WEB_PRICES has the entry for EG with a lock that is not true or false'],
      [JSON.stringify({ US: { currency: 'USD', one: '12.99' }, EG: { currency: 'EGP', one: '299.00', locked: true } }), 'LABLO_WEB_PRICES has the entry for EG with a key other than currency, one, home, upgrade and lock'],
    ];
    for (const [value, message] of cases) expect(() => salePricesFrom(env(value)), value).toThrow(new LicenceSetupError(message));
    // `lock: false` is dropped.
    expect(salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: '12.99', lock: false } })))?.get('US')).toStrictEqual({ currency: 'USD', one: '12.99' });
  });

  it('are refused malformed, naming the variable and never its value', () => {
    const refused = [
      'not json',
      '[]',
      'null',
      '"USD"',
      '{}',
      JSON.stringify({ US: null }),
      JSON.stringify({ US: [] }),
      JSON.stringify({ US: { currency: 'USD' } }),
      JSON.stringify({ US: { one: '12.99' } }),
      JSON.stringify({ US: { currency: 'usd', one: '12.99' } }),
      JSON.stringify({ US: { currency: 'USDT', one: '12.99' } }),
      JSON.stringify({ US: { currency: 'USD', one: 12.99 } }),
      JSON.stringify({ US: { currency: 'USD', home: 24.99 } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.9' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.999' } }),
      JSON.stringify({ US: { currency: 'USD', one: '1234567.00' } }),
      JSON.stringify({ US: { currency: 'USD', one: '-1.00' } }),
      JSON.stringify({ US: { currency: 'USD', one: '0.00' } }),
      JSON.stringify({ US: { currency: 'USD', home: '0.00' } }),
      JSON.stringify({ US: { currency: 'USD', one: ' 12.99' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.99', lock: '1.00' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.99', email: 'x' } }),
      // Decision 20: an entry sells a One or a Home (an upgrade alone sells nothing), each price as text; the old products' keys are gone.
      JSON.stringify({ US: { currency: 'USD', upgrade: '12.00' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.99', upgrade: 12 } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.99', upgrade: '0.00' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.99', upgrade: '12' } }),
      JSON.stringify({ US: { currency: 'USD', pass: '19.99', lifetime: '49.99' } }),
      JSON.stringify({ US: { currency: 'USD', one: '12.99', lifetime: '49.99' } }),
      JSON.stringify({ sa: { currency: 'SAR', one: '49.00' } }),
      JSON.stringify({ SAU: { currency: 'SAR', one: '49.00' } }),
      JSON.stringify({ '**': { currency: 'SAR', one: '49.00' } }),
      JSON.stringify({ '': { currency: 'SAR', one: '49.00' } }),
    ];
    for (const value of refused) {
      expect(() => salePricesFrom(env(value)), value).toThrow(LicenceSetupError);
      try {
        salePricesFrom(env(value));
      } catch (error) {
        expect((error as Error).message).toContain(SALE_PRICES_ENV);
        if (value.length > 3) expect((error as Error).message).not.toContain(value);
      }
    }
  });

  afterEach(() => resetSalePrices());

  it('give the process one reading, made on first use', () => {
    const first = salePrices(env(PRICES));
    expect(salePrices(env(undefined))).toBe(first);
    resetSalePrices();
    expect(salePrices(env(undefined))).toBeNull();
    // Off is kept too, so an unset env isn't read again on every order.
    expect(salePrices(env(PRICES))).toBeNull();
  });

  it('keep a malformed value refused on every use, not only the first', () => {
    expect(() => salePrices(env('not json'))).toThrow(LicenceSetupError);
    expect(() => salePrices(env('not json'))).toThrow(LicenceSetupError);
  });
});

describe('the order’s request', () => {
  it('takes a product and a language, nothing else', () => {
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en' })).toStrictEqual({ success: true, data: { product: 'one', lang: 'en', household: null, terms: null, email: null, gift: false } });
    expect(orderRequestSchema.safeParse({ product: 'home', lang: 'ar' })).toStrictEqual({ success: true, data: { product: 'home', lang: 'ar', household: null, terms: null, email: null, gift: false } });
  });

  it('takes the version of the terms beside the button, a day, for a code and for a TV’s QR', () => {
    const terms = '2026-12-16';
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', terms })).toStrictEqual({ success: true, data: { product: 'one', lang: 'en', household: null, terms, email: null, gift: false } });
    const household = `${'A'.repeat(42)}w`;
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', terms, household })).toStrictEqual({ success: true, data: { product: 'one', lang: 'en', household, terms, email: null, gift: false } });
    for (const bad of ['', '2026-12', 'x2026-12-16', 20261216, null, [terms]]) expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', terms: bad }), String(bad)).toStrictEqual({ success: false });
  });

  // Step 78w4a: a TV's QR names its household.
  const HOME = `${'A'.repeat(42)}w`;
  it('takes a household too, for a TV’s QR: 43 base64url characters, the last one canonical', () => {
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', household: HOME })).toStrictEqual({ success: true, data: { product: 'one', lang: 'en', household: HOME, terms: null, email: null, gift: false } });
    expect(orderRequestSchema.safeParse({ household: HOME, lang: 'ar', product: 'home' })).toStrictEqual({ success: true, data: { product: 'home', lang: 'ar', household: HOME, terms: null, email: null, gift: false } });
    for (const household of [`${'A'.repeat(42)}B`, `${'A'.repeat(42)}`, `${'A'.repeat(43)}w`, `${'A'.repeat(41)}+w`, `${'A'.repeat(41)}=w`, null, 42, [HOME], ''])
      expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', household }), JSON.stringify(household)).toStrictEqual({ success: false });
    // Still exactly those keys.
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', household: HOME, terms: null, email: 'buyer@example.com' })).toStrictEqual({ success: false });
    expect(orderRequestSchema.safeParse({ product: 'one', household: HOME })).toStrictEqual({ success: false });
    // A TV's QR may order the upgrade (step 90c1; the route checks the household holds a One), and nothing else a store doesn't sell.
    expect(orderRequestSchema.safeParse({ product: 'upgrade', lang: 'en', household: HOME })).toStrictEqual({ success: true, data: { product: 'upgrade', lang: 'en', household: HOME, terms: null, email: null, gift: false } });
    for (const product of ['pass', 'lifetime', 'lock', 'UPGRADE', null])
      expect(orderRequestSchema.safeParse({ product, lang: 'en', household: HOME }), String(product)).toStrictEqual({ success: false });
    expect(orderRequestSchema.safeParse({ lang: 'en', household: HOME })).toStrictEqual({ success: false });
  });

  it('gives Paymentwall a household as 64 lowercase hex characters, which the pingback reads back', () => {
    const id = Buffer.from(Uint8Array.from({ length: 32 }, (_, i) => i * 8 + 3)).toString('base64url');
    const uid = householdUid(id);
    expect(uid).toMatch(/^[0-9a-f]{64}$/);
    expect(uid).toBe(Buffer.from(id, 'base64url').toString('hex'));
    expect(uid.startsWith('030b131b')).toBe(true);
    expect(pingbackHouseholdId(uid)).toBe(id);
    expect(pingbackOrderId(uid)).toBeNull();
  });

  it('refuses another product or language, a missing one, an extra field, or no object', () => {
    for (const body of [
      { product: 'lock', lang: 'en' },
      { product: 'HOME', lang: 'en' },
      // Decision 20: the old products, and the upgrade, which a website code never is.
      { product: 'pass', lang: 'en' },
      { product: 'lifetime', lang: 'en' },
      { product: 'upgrade', lang: 'en' },
      { product: 'one', lang: 'de' },
      { product: 'one', lang: 'EN' },
      { product: 'one' },
      { lang: 'en' },
      { product: 'one', lang: 'en', name: 'A buyer' },
      { product: 'one', lang: 'en', email: 'buyer@example.com', name: 'A buyer' },
      { product: ['one'], lang: 'en' },
      { product: 'one', lang: null },
      null,
      [],
      'one',
      42,
    ])
      expect(orderRequestSchema.safeParse(body), JSON.stringify(body)).toStrictEqual({ success: false });
  });

  // Step 87b1 (decision 16): the buyer's address for the code mail, optional, and "It's a gift" with it.
  it('takes an address, kept trimmed and lower-cased, and a gift tick with it', () => {
    const data = (email: string | null, gift: boolean) => ({ success: true, data: { product: 'one', lang: 'fr', household: null, terms: null, email, gift } });
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'fr', email: ' Buyer@Example.COM ' })).toStrictEqual(data('buyer@example.com', false));
    expect(orderRequestSchema.safeParse({ gift: true, email: 'buyer@example.com', lang: 'fr', product: 'one' })).toStrictEqual(data('buyer@example.com', true));
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'fr', email: 'buyer@example.com', gift: false })).toStrictEqual(data('buyer@example.com', false));
    for (const extra of [
      { email: '' },
      { email: 'no-at-sign.example.com' },
      { email: 'buyer@example' },
      { email: 'a"b@example.com' },
      { email: `buyer${String.fromCharCode(10)}@example.com` },
      { email: `${'a'.repeat(65)}@example.com` },
      { email: null },
      { email: ['buyer@example.com'] },
      { gift: true },
      { gift: false },
      { email: 'buyer@example.com', gift: 'yes' },
      { email: 'buyer@example.com', gift: 1 },
      { email: 'buyer@example.com', gift: null },
    ])
      expect(orderRequestSchema.safeParse({ product: 'one', lang: 'fr', ...extra }), JSON.stringify(extra)).toStrictEqual({ success: false });
  });
});

describe('the order’s id', () => {
  it('is o and 16 random bytes in lowercase hex: an order’s uid', () => {
    const id = newOrderId(() => Uint8Array.from({ length: 16 }, (_, i) => i * 17));
    expect(id).toBe('o00112233445566778899aabbccddeeff');
    expect(pingbackOrderId(id)).toBe(id);
    expect(newOrderId(() => new Uint8Array(16).fill(255))).toBe(`o${'f'.repeat(32)}`);
  });

  it('asks for 16 bytes', () => {
    const asked: number[] = [];
    newOrderId((n) => {
      asked.push(n);
      return new Uint8Array(n);
    });
    expect(asked).toStrictEqual([16]);
  });
});

describe('the buy page’s origin, for the success URL (step 78w3)', () => {
  const at = (headers: Record<string, string>, url = 'http://localhost:3101/v1/licence/order') => pageOrigin(new Request(url, { method: 'POST', headers }));

  it('is the browser’s Origin when its host is the request’s Host', () => {
    expect(at({ origin: 'http://127.0.0.1:3101', host: '127.0.0.1:3101' })).toBe('http://127.0.0.1:3101');
    expect(at({ origin: 'https://lablo.example', host: 'lablo.example' }, 'https://lablo-abc.vercel.app/v1/licence/order')).toBe('https://lablo.example');
  });

  it.each([
    ['no Origin', { host: '127.0.0.1:3101' }],
    ['no Host', { origin: 'http://127.0.0.1:3101' }],
    ['another host', { origin: 'https://evil.example', host: 'lablo.example' }],
    ['another port', { origin: 'http://127.0.0.1:3102', host: '127.0.0.1:3101' }],
    ['an opaque origin', { origin: 'null', host: '127.0.0.1:3101' }],
    ['an Origin with a path', { origin: 'http://127.0.0.1:3101/buy', host: '127.0.0.1:3101' }],
    ['an Origin with a trailing slash', { origin: 'http://127.0.0.1:3101/', host: '127.0.0.1:3101' }],
    ['an Origin with a user', { origin: 'http://me@127.0.0.1:3101', host: '127.0.0.1:3101' }],
    ['another scheme', { origin: 'ftp://127.0.0.1:3101', host: '127.0.0.1:3101' }],
    ['no URL at all', { origin: 'lablo', host: 'lablo' }],
  ])('is the request URL’s with %s', (_, headers) => {
    expect(at(headers)).toBe('http://localhost:3101');
  });
});

describe('the buy page’s model (step 78w3)', () => {
  const prices = () => salePricesFrom(env(PRICES));

  it('is off while the sale is off: the page answers 404, as the order route', async () => {
    expect(await saleModel(() => null, 'SA', 'code')).toStrictEqual({ kind: 'off' });
    expect(await saleModel(() => null, 'EG', 'household')).toStrictEqual({ kind: 'off' });
    // The price book's read is a promise (step 94e1).
    expect(await saleModel(() => Promise.resolve(null), 'SA', 'code')).toStrictEqual({ kind: 'off' });
  });

  it('gives the country’s offers, else none', async () => {
    expect(await saleModel(prices, 'SA', 'code')).toStrictEqual({ kind: 'open', offers: saleOffers(prices(), 'SA', 'code'), lockedTo: 'SA' });
    expect(await saleModel(() => Promise.resolve(prices()), 'SA', 'code')).toStrictEqual({ kind: 'open', offers: saleOffers(prices(), 'SA', 'code'), lockedTo: 'SA' });
    expect(await saleModel(prices, null, 'code')).toStrictEqual({ kind: 'open', offers: [], lockedTo: null });
    expect(await saleModel(prices, 'US', 'code')).toStrictEqual({ kind: 'open', offers: [{ product: 'home', amount: '24.99', currency: 'USD' }, { product: 'one', amount: '12.99', currency: 'USD' }], lockedTo: 'US' });
    const noDefault = () => salePricesFrom(env(JSON.stringify({ SA: { currency: 'SAR', one: '49.00' } })));
    expect(await saleModel(noDefault, 'US', 'code')).toStrictEqual({ kind: 'open', offers: [], lockedTo: null });
  });

  it('gives no offers where Lablo isn’t offered, on both routes, and the country’s own where it is', async () => {
    const only = (...countries: string[]) => () => Promise.resolve({ countries });
    for (const route of ['code', 'household'] as const) {
      expect(await saleModel(prices, 'SA', route, false, only('US', 'AE')), route).toStrictEqual({ kind: 'open', offers: [], lockedTo: null });
      expect(await saleModel(prices, 'SA', route, false, only('US', 'SA')), route).toMatchObject({ offers: saleOffers(prices(), 'SA', route) });
    }
    expect(await saleModel(() => null, 'SA', 'code', false, only('US'))).toStrictEqual({ kind: 'off' });
  });

  it('gives the route’s offers: Egypt’s only to a TV’s QR (Q7)', async () => {
    const withEgypt = () => salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, EG: { currency: 'EGP', one: '299.00', home: '499.00' } })));
    expect(await saleModel(withEgypt, 'EG', 'code')).toStrictEqual({ kind: 'open', offers: [], lockedTo: null });
    expect(await saleModel(withEgypt, 'EG', 'household')).toStrictEqual({ kind: 'open', offers: saleOffers(withEgypt(), 'EG', 'household'), lockedTo: null });
    expect(await saleModel(withEgypt, 'EG', 'household')).toMatchObject({ offers: [{ currency: 'EGP' }, { currency: 'EGP' }] });
  });

  it('names the country a code is locked to, on the code route only (step 90e)', async () => {
    const locked = () => salePricesFrom(env(JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, EG: { currency: 'EGP', one: '299.00', home: '499.00', lock: true } })));
    expect(await saleModel(locked, 'EG', 'code')).toStrictEqual({ kind: 'open', offers: saleOffers(locked(), 'EG', 'code'), lockedTo: 'EG' });
    expect(await saleModel(locked, 'EG', 'code')).toMatchObject({ offers: [{ currency: 'EGP' }, { currency: 'EGP' }] });
    // A TV's QR sells no code: nothing to lock.
    expect(await saleModel(locked, 'EG', 'household')).toMatchObject({ kind: 'open', lockedTo: null });
    expect(await saleModel(locked, 'US', 'code')).toMatchObject({ kind: 'open', lockedTo: 'US' });
  });

  it('is unavailable while the prices are refused, and logs the variable, never the value', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const secretish = '{"US": {"currency": "usd", "one": "1.00"}}';
      expect(await saleModel(() => salePricesFrom(env(secretish)), 'SA', 'code')).toStrictEqual({ kind: 'unavailable' });
      expect(log).toHaveBeenCalledTimes(1);
      const line = String(log.mock.calls[0]![0]);
      expect(line).toMatch(/^sale: the buy page's prices refused \(LicenceSetupError: LABLO_WEB_PRICES /);
      expect(line).not.toContain('usd');
    } finally {
      log.mockRestore();
    }
  });

  it('is unavailable while the price book can’t be read (step 94e1), and logs its kind only', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await saleModel(() => Promise.reject(new PriceBookUnavailable('ECONNREFUSED')), 'SA', 'code')).toStrictEqual({ kind: 'unavailable' });
      expect(log.mock.calls.map((call) => String(call[0]))).toStrictEqual(["sale: the buy page's prices refused (PriceBookUnavailable: the price book could not be read (ECONNREFUSED))"]);
    } finally {
      log.mockRestore();
    }
  });

  it('lets any other failure through', async () => {
    const boom = new TypeError('boom');
    await expect(
      saleModel(() => {
        throw boom;
      }, 'SA', 'code'),
    ).rejects.toBe(boom);
    await expect(saleModel(() => Promise.reject(boom), 'SA', 'code')).rejects.toBe(boom);
  });
});

describe('the sale’s constants', () => {
  // Decision 20 (step 90b1): the One and the Home, the words drafts until step 90b4; the upgrade, which only a TV's QR sells, since step 90c1.
  it('name each product in the site’s four languages (French and Spanish since step 84e2)', () => {
    expect(SALE_LANGUAGES).toEqual(['en', 'ar', 'fr', 'es']);
    // Step 90b4: the TV's and the buy page's names, and how many TVs each covers.
    expect(SALE_PRODUCT_NAMES.en).toStrictEqual({ one: 'Lablo: One licence, for 1 TV', home: 'Lablo: Home licence, for up to 5 TVs', upgrade: 'Lablo: One to Home upgrade, for up to 5 TVs' });
    const nb = String.fromCharCode(0xa0);
    expect(SALE_PRODUCT_NAMES.fr).toStrictEqual({ one: `Lablo${nb}: licence One, pour 1 télé`, home: `Lablo${nb}: licence Home, jusqu’à 5 télés`, upgrade: `Lablo${nb}: passage de One à Home, jusqu’à 5 télés` });
    expect(SALE_PRODUCT_NAMES.es).toStrictEqual({ one: 'Lablo: licencia One, para 1 televisor', home: 'Lablo: licencia Home, hasta 5 televisores', upgrade: 'Lablo: paso de One a Home, hasta 5 televisores' });
    expect(SALE_PRODUCT_NAMES.ar).toStrictEqual({ one: 'لابلو: ترخيص لتلفاز واحد', home: 'لابلو: ترخيص لكل أجهزة التلفاز، حتى 5', upgrade: 'لابلو: ترقية إلى ترخيص لكل أجهزة التلفاز، حتى 5' });
  });

  it('send the buyer back to the buy page, keep an unpaid order 30 days, and limit each address', () => {
    expect(SALE_PAGE_PATH).toBe('/buy');
    expect(ORDER_UNPAID_KEPT_MS).toBe(30 * 86_400_000);
    expect(SALE_LIMITS).toStrictEqual({
      order: { scope: 'sale-order', rule: { limit: 30, windowMs: 3_600_000 } },
      codes: { scope: 'sale-codes', rule: { limit: 10, windowMs: 86_400_000 } },
      state: { scope: 'sale-state', rule: { limit: 120, windowMs: 600_000, counted: 'here' } },
      qr: { scope: 'sale-qr', rule: { limit: 60, windowMs: 600_000, counted: 'here' } },
    });
  });
});
