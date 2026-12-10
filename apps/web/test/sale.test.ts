import { afterEach, describe, expect, it, vi } from 'vitest';
import { LicenceSetupError } from '../src/server/licence-setup';
import {
  newOrderId,
  pageOrigin,
  ORDER_UNPAID_KEPT_MS,
  orderRequestSchema,
  resetSalePrices,
  SALE_LANGUAGES,
  SALE_LIMITS,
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
const PRICES = JSON.stringify({ '*': { currency: 'USD', one: '12.99', home: '24.99' }, SA: { currency: 'SAR', one: '49.00', home: '94.00' }, AE: { currency: 'AED', home: '92.00' } });

describe('the prices and the switch', () => {
  it('are one env value', () => {
    expect(SALE_PRICES_ENV).toBe('LABLO_WEB_PRICES');
  });

  it('switch the sale off when unset or empty', () => {
    expect(salePricesFrom({})).toBeNull();
    expect(salePricesFrom(env(undefined))).toBeNull();
    expect(salePricesFrom(env(''))).toBeNull();
  });

  it('give each country’s offers, in the products’ order, and the default elsewhere', () => {
    const prices = salePricesFrom(env(PRICES));
    expect(saleOffers(prices, 'SA')).toStrictEqual([
      { product: 'one', amount: '49.00', currency: 'SAR' },
      { product: 'home', amount: '94.00', currency: 'SAR' },
    ]);
    expect(saleOffers(prices, 'US')).toStrictEqual([
      { product: 'one', amount: '12.99', currency: 'USD' },
      { product: 'home', amount: '24.99', currency: 'USD' },
    ]);
    // No geo header: the default.
    expect(saleOffers(prices, null)).toStrictEqual(saleOffers(prices, 'US'));
    // A product left out of a country's entry isn't sold there, even if the default has it.
    expect(saleOffers(prices, 'AE')).toStrictEqual([{ product: 'home', amount: '92.00', currency: 'AED' }]);
    // The One first whatever the entry's order.
    const reversed = salePricesFrom(env(JSON.stringify({ '*': { home: '24.99', currency: 'USD', one: '12.99' } })));
    expect(saleOffers(reversed, null)).toStrictEqual(saleOffers(prices, 'US'));
  });

  it('offer nothing where no entry and no default name the country, and nothing at all while off', () => {
    const prices = salePricesFrom(env(JSON.stringify({ SA: { currency: 'SAR', one: '49.00' } })));
    expect(saleOffers(prices, 'US')).toStrictEqual([]);
    expect(saleOffers(prices, null)).toStrictEqual([]);
    expect(saleOffers(prices, 'SA')).toStrictEqual([{ product: 'one', amount: '49.00', currency: 'SAR' }]);
    expect(saleOffers(null, 'SA')).toStrictEqual([]);
  });

  it('take an amount of 1 to 6 digits with two decimals, above zero', () => {
    for (const amount of ['0.01', '1.00', '19.99', '999999.99', '000.30']) {
      const prices = salePricesFrom(env(JSON.stringify({ '*': { currency: 'USD', one: amount } })));
      expect(saleOffers(prices, null), amount).toStrictEqual([{ product: 'one', amount, currency: 'USD' }]);
    }
  });

  it('are refused malformed, naming the variable and never its value', () => {
    const refused = [
      'not json',
      '[]',
      'null',
      '"USD"',
      '{}',
      JSON.stringify({ '*': null }),
      JSON.stringify({ '*': [] }),
      JSON.stringify({ '*': { currency: 'USD' } }),
      JSON.stringify({ '*': { one: '12.99' } }),
      JSON.stringify({ '*': { currency: 'usd', one: '12.99' } }),
      JSON.stringify({ '*': { currency: 'USDT', one: '12.99' } }),
      JSON.stringify({ '*': { currency: 'USD', one: 12.99 } }),
      JSON.stringify({ '*': { currency: 'USD', home: 24.99 } }),
      JSON.stringify({ '*': { currency: 'USD', one: '12.9' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '12' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '12.999' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '1234567.00' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '-1.00' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '0.00' } }),
      JSON.stringify({ '*': { currency: 'USD', home: '0.00' } }),
      JSON.stringify({ '*': { currency: 'USD', one: ' 12.99' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '12.99', lock: '1.00' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '12.99', email: 'x' } }),
      // Decision 20: the website never sells an upgrade, and the old products' keys are gone.
      JSON.stringify({ '*': { currency: 'USD', one: '12.99', home: '24.99', upgrade: '12.00' } }),
      JSON.stringify({ '*': { currency: 'USD', upgrade: '12.00' } }),
      JSON.stringify({ '*': { currency: 'USD', pass: '19.99', lifetime: '49.99' } }),
      JSON.stringify({ '*': { currency: 'USD', one: '12.99', lifetime: '49.99' } }),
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
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en' })).toStrictEqual({ success: true, data: { product: 'one', lang: 'en', household: null, email: null, gift: false } });
    expect(orderRequestSchema.safeParse({ product: 'home', lang: 'ar' })).toStrictEqual({ success: true, data: { product: 'home', lang: 'ar', household: null, email: null, gift: false } });
  });

  // Step 78w4a: a TV's QR names its household.
  const HOME = `${'A'.repeat(42)}w`;
  it('takes a household too, for a TV’s QR: 43 base64url characters, the last one canonical', () => {
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', household: HOME })).toStrictEqual({ success: true, data: { product: 'one', lang: 'en', household: HOME, email: null, gift: false } });
    expect(orderRequestSchema.safeParse({ household: HOME, lang: 'ar', product: 'home' })).toStrictEqual({ success: true, data: { product: 'home', lang: 'ar', household: HOME, email: null, gift: false } });
    for (const household of [`${'A'.repeat(42)}B`, `${'A'.repeat(42)}`, `${'A'.repeat(43)}w`, `${'A'.repeat(41)}+w`, `${'A'.repeat(41)}=w`, null, 42, [HOME], ''])
      expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', household }), JSON.stringify(household)).toStrictEqual({ success: false });
    // Still exactly those keys.
    expect(orderRequestSchema.safeParse({ product: 'one', lang: 'en', household: HOME, email: 'buyer@example.com' })).toStrictEqual({ success: false });
    expect(orderRequestSchema.safeParse({ product: 'one', household: HOME })).toStrictEqual({ success: false });
    // Not even a TV's QR orders an upgrade yet (RELAY step 90c1 checks the household holds a One first).
    expect(orderRequestSchema.safeParse({ product: 'upgrade', lang: 'en', household: HOME })).toStrictEqual({ success: false });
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
    const data = (email: string | null, gift: boolean) => ({ success: true, data: { product: 'one', lang: 'fr', household: null, email, gift } });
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

  it('is off while the sale is off: the page answers 404, as the order route', () => {
    expect(saleModel(() => null, 'SA')).toStrictEqual({ kind: 'off' });
  });

  it('gives the country’s offers, else the default’s, else none', () => {
    expect(saleModel(prices, 'SA')).toStrictEqual({ kind: 'open', offers: saleOffers(prices(), 'SA') });
    expect(saleModel(prices, null)).toStrictEqual({ kind: 'open', offers: saleOffers(prices(), null) });
    expect(saleModel(prices, 'US')).toStrictEqual({ kind: 'open', offers: [{ product: 'one', amount: '12.99', currency: 'USD' }, { product: 'home', amount: '24.99', currency: 'USD' }] });
    const noDefault = () => salePricesFrom(env(JSON.stringify({ SA: { currency: 'SAR', one: '49.00' } })));
    expect(saleModel(noDefault, 'US')).toStrictEqual({ kind: 'open', offers: [] });
  });

  it('is unavailable while the prices are refused, and logs the variable, never the value', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const secretish = '{"*": {"currency": "usd", "one": "1.00"}}';
      expect(saleModel(() => salePricesFrom(env(secretish)), 'SA')).toStrictEqual({ kind: 'unavailable' });
      expect(log).toHaveBeenCalledTimes(1);
      const line = String(log.mock.calls[0]![0]);
      expect(line).toMatch(/^sale: the buy page's prices refused \(LicenceSetupError: LABLO_WEB_PRICES /);
      expect(line).not.toContain('usd');
    } finally {
      log.mockRestore();
    }
  });

  it('lets any other failure through', () => {
    const boom = new TypeError('boom');
    expect(() =>
      saleModel(() => {
        throw boom;
      }, 'SA'),
    ).toThrow(boom);
  });
});

describe('the sale’s constants', () => {
  // Decision 20 (step 90b1): the One and the Home, the words drafts until step 90b4. Never an upgrade: the website doesn't sell one.
  it('name each product in the site’s four languages (French and Spanish since step 84e2)', () => {
    expect(SALE_LANGUAGES).toEqual(['en', 'ar', 'fr', 'es']);
    expect(SALE_PRODUCT_NAMES.en).toStrictEqual({ one: 'Lablo: One, for 1 TV', home: 'Lablo: Home, for up to 5 TVs' });
    const nb = String.fromCharCode(0xa0);
    expect(SALE_PRODUCT_NAMES.fr).toStrictEqual({ one: `Lablo${nb}: One, pour 1 téléviseur`, home: `Lablo${nb}: Home, jusqu’à 5 téléviseurs` });
    expect(SALE_PRODUCT_NAMES.es).toStrictEqual({ one: 'Lablo: One, para 1 televisor', home: 'Lablo: Home, hasta 5 televisores' });
    // «لابلو: ترخيص لتلفزيون واحد» and «لابلو: ترخيص لحتى 5 أجهزة تلفزيون», built from their code points.
    const word = (...codes: number[]): string => String.fromCharCode(...codes);
    const lablo = word(0x644, 0x627, 0x628, 0x644, 0x648);
    const licence = word(0x62a, 0x631, 0x62e, 0x64a, 0x635);
    const tv = word(0x62a, 0x644, 0x641, 0x632, 0x64a, 0x648, 0x646);
    expect(SALE_PRODUCT_NAMES.ar).toStrictEqual({
      one: `${lablo}: ${licence} ${word(0x644)}${tv} ${word(0x648, 0x627, 0x62d, 0x62f)}`,
      home: `${lablo}: ${licence} ${word(0x644, 0x62d, 0x62a, 0x649)} 5 ${word(0x623, 0x62c, 0x647, 0x632, 0x629)} ${tv}`,
    });
  });

  it('send the buyer back to the buy page, keep an unpaid order 30 days, and limit each address', () => {
    expect(SALE_PAGE_PATH).toBe('/buy');
    expect(ORDER_UNPAID_KEPT_MS).toBe(30 * 86_400_000);
    expect(SALE_LIMITS).toStrictEqual({
      order: { scope: 'sale-order', rule: { limit: 30, windowMs: 3_600_000 } },
      state: { scope: 'sale-state', rule: { limit: 120, windowMs: 600_000 } },
    });
  });
});
