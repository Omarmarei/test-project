import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { LicenceSetupError } from '../src/server/licence-setup';
import type { CountryFlags, PayableRow, PriceBookDeps, PriceBookRead, WebPriceRow } from '../src/server/price-book';
import { bookPricesAt, homeSaleOn, leastUsd, paymentFloorUsd, PRICE_BOOK_CACHE_MS, PRICE_LAG_MS, priceBook, PriceBookUnavailable, priceRowsFromEnv, resetPriceBook } from '../src/server/price-book';
import { PAYMENTWALL_FLOOR_USD } from '../src/server/stores/paymentwall';
import type { SalePrices } from '../src/server/sale';
import { codeLock, saleOffers, salePricesFrom } from '../src/server/sale';

/**
 * The price book's parts that need no database (RELAY step 94e1): the live rows at an instant, the
 * countries' rules, the switch between the book and `LABLO_WEB_PRICES`, the 60 s cache, and the
 * env's value as book rows. price-book's reads against Postgres are in sale.web.test.ts.
 */

const T0 = Date.UTC(2026, 11, 13, 9, 0, 0);
const DAY = 86_400_000;

const row = (country: string, product: WebPriceRow['product'], currency: string, amount: string, validFrom = T0 - DAY, validTo: number | null = null): WebPriceRow => ({ country, product, currency, amount, validFrom, validTo });
const EGYPT: CountryFlags = { country: 'EG', lock: false, qrOnly: true };
const book = (rows: WebPriceRow[], countries: CountryFlags[] = [EGYPT]): PriceBookRead => ({ inCharge: true, rows, payable: [], countries, floors: {} });
const DEFAULT = [row('*', 'one', 'USD', '12.99'), row('*', 'home', 'USD', '24.99')];

describe('the live prices at an instant', () => {
  it('take a row from its `validFrom` up to its `validTo`, to the millisecond, and are off with none live', () => {
    const read = book([row('*', 'one', 'USD', '12.99', T0, T0 + DAY)]);
    expect(bookPricesAt(read, T0 - 1)).toBeNull();
    expect(bookPricesAt(read, T0)?.get('*')).toStrictEqual({ currency: 'USD', one: '12.99', qrOnly: false });
    expect(bookPricesAt(read, T0 + DAY - 1)?.get('*')).toStrictEqual({ currency: 'USD', one: '12.99', qrOnly: false });
    expect(bookPricesAt(read, T0 + DAY)).toBeNull();
    expect(bookPricesAt(book([]), T0)).toBeNull();
  });

  it('replace `*` with a country’s rows as a set, never per product', () => {
    const prices = bookPricesAt(book([...DEFAULT, row('AE', 'home', 'AED', '92.00')]), T0);
    expect(prices?.get('AE')).toStrictEqual({ currency: 'AED', home: '92.00', qrOnly: false });
    expect(saleOffers(prices!, 'AE', 'code')).toStrictEqual([{ product: 'home', amount: '92.00', currency: 'AED' }]);
    expect(saleOffers(prices!, 'US', 'code')).toStrictEqual([
      { product: 'home', amount: '24.99', currency: 'USD' },
      { product: 'one', amount: '12.99', currency: 'USD' },
    ]);
  });

  it('refuse rows the panel never writes: two currencies live in one country, two prices of one product, an upgrade alone, a zero', () => {
    const cases: [WebPriceRow[], RegExp][] = [
      [[row('SA', 'one', 'SAR', '49.00'), row('SA', 'home', 'USD', '24.99')], /^the price book has live prices in two currencies for one country$/],
      [[row('SA', 'one', 'SAR', '49.00'), row('SA', 'one', 'SAR', '45.00')], /^the price book has two live prices for one product and country$/],
      [[row('SA', 'upgrade', 'SAR', '45.00')], /^the price book has a country with live prices but none for one or home$/],
      [[row('SA', 'one', 'SAR', '0.00')], /^the price book has a live price of zero$/],
    ];
    for (const [rows, message] of cases) {
      expect(() => bookPricesAt(book(rows), T0)).toThrow(LicenceSetupError);
      expect(() => bookPricesAt(book(rows), T0)).toThrow(message);
    }
    // An ended or scheduled row doesn't count against a live one.
    expect(bookPricesAt(book([row('SA', 'one', 'SAR', '49.00'), row('SA', 'home', 'USD', '24.99', T0 + DAY)]), T0)?.get('SA')).toStrictEqual({ currency: 'SAR', one: '49.00', qrOnly: false });
  });

  it('apply a country’s rules with or without rows of its own (94e review line 1), the default’s prices standing in', () => {
    const prices = bookPricesAt(book(DEFAULT, [EGYPT, { country: 'SA', lock: true, qrOnly: false }, { country: 'AE', lock: false, qrOnly: false }]), T0)!;
    // Egypt without rows: QR-only at the default's prices.
    expect(prices.get('EG')).toStrictEqual({ currency: 'USD', one: '12.99', home: '24.99', qrOnly: true });
    expect(saleOffers(prices, 'EG', 'code')).toStrictEqual([]);
    expect(saleOffers(prices, 'EG', 'household')).toStrictEqual(saleOffers(prices, 'US', 'household'));
    // Saudi Arabia without rows: its codes locked to it, at the default's prices.
    expect(codeLock(prices, 'SA')).toBe('SA');
    expect(saleOffers(prices, 'SA', 'code')).toStrictEqual(saleOffers(prices, 'US', 'code'));
    // A row with no rule set adds no entry.
    expect(prices.has('AE')).toBe(false);
    // With no default and no rows of its own, a rule sells nothing.
    expect(bookPricesAt(book([row('SA', 'one', 'SAR', '49.00')], [EGYPT]), T0)?.has('EG')).toBe(false);
  });

  it('let the book decide Egypt’s rule, not `HOUSEHOLD_ONLY_COUNTRIES`: cleared, its code sells; locked, it sells locked', () => {
    const egypt = [row('EG', 'one', 'EGP', '299.00'), row('EG', 'home', 'EGP', '499.00')];
    const cleared = bookPricesAt(book([...DEFAULT, ...egypt], [{ country: 'EG', lock: false, qrOnly: false }]), T0)!;
    expect(saleOffers(cleared, 'EG', 'code')).toMatchObject([{ currency: 'EGP' }, { currency: 'EGP' }]);
    expect(codeLock(cleared, 'EG')).toBeNull();
    const locked = bookPricesAt(book([...DEFAULT, ...egypt], [{ country: 'EG', lock: true, qrOnly: true }]), T0)!;
    expect(locked.get('EG')).toStrictEqual({ currency: 'EGP', one: '299.00', home: '499.00', lock: true, qrOnly: true });
    expect(saleOffers(locked, 'EG', 'code')).toMatchObject([{ currency: 'EGP' }, { currency: 'EGP' }]);
    expect(codeLock(locked, 'EG')).toBe('EG');
    // And the env's prices keep the constant: an EG entry without `lock` sells no code.
    const env = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ '*': { currency: 'USD', one: '12.99' }, EG: { currency: 'EGP', one: '299.00' } }) })!;
    expect(saleOffers(env, 'EG', 'code')).toStrictEqual([]);
  });
});

interface Fake {
  rows: WebPriceRow[];
  /** `lg` rows, and `web` ones with a dollar value of their own; `rows` above are all US$1.00. */
  priced: PayableRow[];
  anyWeb: boolean;
  countries: CountryFlags[];
  reads: number;
  fail: Error | null;
  /** `PriceFloor`'s rows; `usd` as Prisma gives a numeric(8,2): a Decimal, here an object with its text. */
  floors: { product: string; usd: { toString(): string } }[];
}

function fakeDb(fake: Fake): PrismaClient {
  const client = {
    priceBook: {
      findMany: () => {
        fake.reads += 1;
        if (fake.fail !== null) return Promise.reject(fake.fail);
        const all = [...fake.rows.map((one) => ({ ...one, channel: 'web', usd: '1.00' })), ...fake.priced.map((one) => ({ ...one, currency: 'USD', amount: one.usd.toFixed(2), usd: { toString: () => one.usd.toFixed(2) } }))];
        return Promise.resolve(all.map((one) => ({ ...one, validFrom: new Date(one.validFrom), validTo: one.validTo === null ? null : new Date(one.validTo) })));
      },
      findFirst: () => Promise.resolve(fake.anyWeb ? { id: 'p1' } : null),
    },
    priceCountry: { findMany: () => Promise.resolve(fake.countries) },
    priceFloor: { findMany: () => Promise.resolve(fake.floors) },
  };
  return client as unknown as PrismaClient;
}

const ENV_PRICES: SalePrices = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ '*': { currency: 'USD', one: '12.99' }, SA: { currency: 'SAR', one: '49.00' } }) })!;

function setup(over: Partial<Fake> = {}, envSaleOn = true): { fake: Fake; deps: PriceBookDeps; clock: { now: number } } {
  const fake: Fake = { rows: [], priced: [], anyWeb: false, countries: [EGYPT], reads: 0, fail: null, floors: [], ...over };
  const clock = { now: T0 };
  const deps: PriceBookDeps = { db: () => fakeDb(fake), now: () => clock.now, envPrices: () => ENV_PRICES, envSaleOn: () => envSaleOn };
  return { fake, deps, clock };
}

afterEach(() => {
  resetPriceBook();
  vi.restoreAllMocks();
});

describe('the switch and the cache', () => {
  it('read the env while the book has no web row, and ignore it, never merged, once it has one', async () => {
    const { fake, deps } = setup();
    expect(await priceBook({ deps })).toBe(ENV_PRICES);
    resetPriceBook();
    fake.rows = [row('*', 'one', 'USD', '9.99')];
    const prices = await priceBook({ deps });
    // The env's SA entry is gone; Egypt's rule makes its entry from the default's prices.
    expect([...prices!.keys()].sort()).toStrictEqual(['*', 'EG']);
    expect(saleOffers(prices, 'SA', 'code')).toStrictEqual([{ product: 'one', amount: '9.99', currency: 'USD' }]);
    // Only ended rows left (none read as not ended): still in charge, the sale off.
    resetPriceBook();
    fake.rows = [];
    fake.anyWeb = true;
    expect(await priceBook({ deps })).toBeNull();
  });

  it('keep one read for a minute, choosing the live rows at each call; an order reads afresh', async () => {
    const { fake, deps, clock } = setup({ rows: [row('*', 'one', 'USD', '9.99', T0 - DAY, T0 + 1000), row('*', 'one', 'USD', '8.99', T0 + 1000)] });
    expect(saleOffers(await priceBook({ deps }), null, 'code')).toMatchObject([{ amount: '9.99' }]);
    // The kept read's scheduled row goes live at its `validFrom`, with no new read.
    clock.now = T0 + 1000;
    expect(saleOffers(await priceBook({ deps }), null, 'code')).toMatchObject([{ amount: '8.99' }]);
    expect(fake.reads).toBe(1);
    fake.rows = [row('*', 'one', 'USD', '7.99')];
    clock.now = T0 + PRICE_BOOK_CACHE_MS - 1;
    expect(saleOffers(await priceBook({ deps }), null, 'code')).toMatchObject([{ amount: '8.99' }]);
    expect(saleOffers(await priceBook({ deps, fresh: true }), null, 'code')).toMatchObject([{ amount: '7.99' }]);
    expect(fake.reads).toBe(2);
    // The fresh read is kept from its own time.
    clock.now = T0 + 2 * PRICE_BOOK_CACHE_MS - 2;
    expect(saleOffers(await priceBook({ deps }), null, 'code')).toMatchObject([{ amount: '7.99' }]);
    expect(fake.reads).toBe(2);
    clock.now = T0 + 2 * PRICE_BOOK_CACHE_MS - 1;
    await priceBook({ deps });
    expect(fake.reads).toBe(3);
    // A clock moved back reads again rather than trust a read from its future.
    clock.now = T0;
    await priceBook({ deps });
    expect(fake.reads).toBe(4);
  });

  it('throw PriceBookUnavailable with the error’s kind only, never cache a failure, and never fall back to the env', async () => {
    const { fake, deps } = setup({ fail: Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), { code: 'ECONNREFUSED' }) });
    await expect(priceBook({ deps })).rejects.toThrow(PriceBookUnavailable);
    await expect(priceBook({ deps })).rejects.toThrow(/^the price book could not be read \(ECONNREFUSED\)$/);
    expect(fake.reads).toBe(2);
    fake.fail = null;
    expect(await priceBook({ deps })).toBe(ENV_PRICES);
    // A database that isn't set up fails the same way (db() throws without DATABASE_URL).
    const noUrl = setup();
    const unset: PriceBookDeps = {
      ...noUrl.deps,
      db: () => {
        throw new Error('DATABASE_URL is not set');
      },
    };
    resetPriceBook();
    await expect(priceBook({ deps: unset })).rejects.toThrow(/^the price book could not be read \(Error\)$/);
  });

  it('let a malformed env value’s LicenceSetupError through, as before the book', async () => {
    const { deps } = setup();
    const refused = new LicenceSetupError('LABLO_WEB_PRICES is not JSON');
    await expect(
      priceBook({
        deps: {
          ...deps,
          envPrices: () => {
            throw refused;
          },
        },
      }),
    ).rejects.toBe(refused);
  });
});

describe('the Paymentwall floor (step 94e2)', () => {
  const decimal = (text: string) => ({ toString: () => text });

  it('is PriceFloor’s row as a number, else PAYMENTWALL_FLOOR_USD’s, from the book’s kept read, whether or not the book is in charge', async () => {
    const { fake, deps, clock } = setup({ floors: [{ product: 'one', usd: decimal('10.00') }] });
    expect(await paymentFloorUsd('one', null, deps)).toBe(10);
    expect(await paymentFloorUsd('home', null, deps)).toBe(PAYMENTWALL_FLOOR_USD.home);
    // Kept with the book: the page's read serves the pingback, and a change shows within the minute.
    expect(await priceBook({ deps })).toBe(ENV_PRICES);
    fake.floors = [{ product: 'one', usd: decimal('9.00') }];
    expect(await paymentFloorUsd('one', null, deps)).toBe(10);
    expect(fake.reads).toBe(1);
    clock.now = T0 + PRICE_BOOK_CACHE_MS;
    expect(await paymentFloorUsd('one', null, deps)).toBe(9);
    expect(fake.reads).toBe(2);
  });

  it('throws PriceBookUnavailable when the book can’t be read, never the old floor; a floor the table refuses is the book’s error', async () => {
    const { fake, deps } = setup({ fail: new Error('down') });
    await expect(paymentFloorUsd('one', null, deps)).rejects.toThrow(PriceBookUnavailable);
    fake.fail = null;
    fake.floors = [{ product: 'one', usd: decimal('0.00') }];
    await expect(paymentFloorUsd('one', null, deps)).rejects.toThrow(LicenceSetupError);
    fake.floors = [{ product: 'pass', usd: decimal('3.00') }];
    await expect(paymentFloorUsd('one', null, deps)).rejects.toThrow(/^the price book has a floor it refuses$/);
  });
});

describe('the least a payment may be in its country (step 98c2)', () => {
  const OLD = T0 - PRICE_LAG_MS;
  const paid = (channel: PayableRow['channel'], country: string, usd: number, validFrom = OLD, validTo: number | null = null, product: PayableRow['product'] = 'home'): PayableRow => ({ channel, country, product, usd, validFrom, validTo });
  const least = (rows: PayableRow[], country: string | null): number | null => leastUsd(rows, 'home', country, T0);

  it('is the country’s own price, else the default’s; a country that isn’t known has the default’s', () => {
    const rows = [paid('lg', '*', 24.99), paid('lg', 'EG', 10), paid('lg', '*', 12.99, OLD, null, 'one')];
    expect(least(rows, 'EG')).toBe(10);
    expect(least(rows, 'SA')).toBe(24.99);
    expect(least(rows, null)).toBe(24.99);
    expect(leastUsd(rows, 'one', 'EG', T0)).toBe(12.99);
    expect(leastUsd(rows, 'upgrade', 'EG', T0)).toBeNull();
    expect(least([], 'EG')).toBeNull();
  });

  it('is the lower of the website’s and LG’s, each with its own default', () => {
    // A country dearer than the default on the website and without a row at LG: LG sells at the default's.
    const rows = [paid('web', '*', 24.99), paid('web', 'KW', 45), paid('lg', '*', 20)];
    expect(least(rows, 'KW')).toBe(20);
    expect(least([...rows, paid('lg', 'KW', 40)], 'KW')).toBe(40);
    expect(least([...rows, paid('lg', 'KW', 50)], 'KW')).toBe(45);
  });

  it('counts a price that ended for PRICE_LAG_MS more, a scheduled one already, and the default’s until the country’s own has been live as long', () => {
    expect(least([paid('lg', '*', 12, OLD, T0 - PRICE_LAG_MS + 1), paid('lg', '*', 24, T0 - PRICE_LAG_MS + 1)], 'SA')).toBe(12);
    expect(least([paid('lg', '*', 12, OLD - 1, T0 - PRICE_LAG_MS), paid('lg', '*', 24, T0 - PRICE_LAG_MS)], 'SA')).toBe(24);
    expect(least([paid('lg', '*', 24), paid('lg', '*', 12, T0 + DAY)], 'SA')).toBe(12);
    // Egypt's own, cheaper: from the day it is written, with the default's beside it.
    expect(least([paid('lg', '*', 24), paid('lg', 'EG', 10, OLD + 1)], 'EG')).toBe(10);
    expect(least([paid('lg', '*', 24), paid('lg', 'EG', 10, T0 + DAY)], 'EG')).toBe(10);
    // Kuwait's own, dearer: alone once live for that long, and only while live.
    expect(least([paid('lg', '*', 24), paid('lg', 'KW', 40, OLD)], 'KW')).toBe(40);
    expect(least([paid('lg', '*', 24), paid('lg', 'KW', 40, OLD + 1)], 'KW')).toBe(24);
    expect(least([paid('lg', '*', 24), paid('lg', 'KW', 40, OLD, T0)], 'KW')).toBe(24);
    expect(least([paid('lg', '*', 24), paid('lg', 'KW', 40, OLD, T0 + 1)], 'KW')).toBe(40);
  });

  it('makes the floor two-thirds of it, to the cent below, where that is above the product’s own floor', async () => {
    const { fake, deps } = setup({ priced: [paid('lg', '*', 24.99), paid('lg', 'EG', 6), paid('web', 'EG', 30), paid('web', 'KW', 45)] });
    expect(await paymentFloorUsd('home', 'SA', deps)).toBe(16.66);
    // Dearer on the website only: LG still sells there at its default's price.
    expect(await paymentFloorUsd('home', 'KW', deps)).toBe(16.66);
    expect(await paymentFloorUsd('home', null, deps)).toBe(16.66);
    // Egypt's two-thirds (US$4) are under the Home's own floor (US$5).
    expect(await paymentFloorUsd('home', 'EG', deps)).toBe(PAYMENTWALL_FLOOR_USD.home);
    // A product the book prices nowhere keeps its own.
    expect(await paymentFloorUsd('one', 'SA', deps)).toBe(PAYMENTWALL_FLOOR_USD.one);
    resetPriceBook();
    fake.floors = [{ product: 'home', usd: { toString: () => '3.50' } }];
    expect(await paymentFloorUsd('home', 'EG', deps)).toBe(4);
    // To the cent below where it isn't whole (10.00, 1.00); a price binary holds a hair under isn't cut a cent short.
    for (const [usd, floor] of [[10, 6.66], [1, 0.66], [12.99, 8.66], [4.35, 2.9], [1.11, 0.74], [8.7, 5.8]] as const) {
      resetPriceBook();
      fake.floors = [{ product: 'home', usd: { toString: () => '0.30' } }];
      fake.priced = [paid('lg', '*', usd)];
      expect(await paymentFloorUsd('home', 'SA', deps), String(usd)).toBe(floor);
    }
  });

  it('never puts an LG row, or a website’s that ended, among the prices the website sells at', async () => {
    const { deps } = setup({ priced: [paid('lg', '*', 24.99), paid('web', '*', 20, OLD, T0 - 1)] });
    // The ended website row keeps the book in charge: the sale is off, never the env's.
    expect(await priceBook({ deps })).toBeNull();
    resetPriceBook();
    const lgOnly = setup({ priced: [paid('lg', '*', 24.99)] });
    expect(await priceBook({ deps: lgOnly.deps })).toBe(ENV_PRICES);
  });
});

describe('the home page’s switch', () => {
  it('is the env’s while the book has no web row, and a live row’s once it has one', async () => {
    expect(await homeSaleOn(setup({}, true).deps)).toBe(true);
    resetPriceBook();
    expect(await homeSaleOn(setup({}, false).deps)).toBe(false);
    resetPriceBook();
    expect(await homeSaleOn(setup({ rows: [row('*', 'one', 'USD', '9.99')] }, false).deps)).toBe(true);
    resetPriceBook();
    expect(await homeSaleOn(setup({ rows: [row('*', 'one', 'USD', '9.99', T0 + DAY)] }, true).deps)).toBe(false);
    resetPriceBook();
    // Rows the panel refuses show the section and leave the error to /buy, as a malformed env value.
    expect(await homeSaleOn(setup({ rows: [row('SA', 'upgrade', 'SAR', '45.00')] }, false).deps)).toBe(true);
  });

  it('keeps the last good read at any age when a read fails, else shows no prices, never the env’s', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = setup({ fail: new Error('down') }, true);
    expect(await homeSaleOn(failing.deps)).toBe(false);
    const { fake, deps, clock } = setup({ rows: [row('*', 'one', 'USD', '9.99')] }, false);
    expect(await homeSaleOn(deps)).toBe(true);
    fake.fail = new Error('down');
    clock.now = T0 + 10 * DAY;
    expect(await homeSaleOn(deps)).toBe(true);
    expect(log.mock.calls.map((call) => String(call[0]))).toStrictEqual(['price book: the home page shows no prices (PriceBookUnavailable)', 'price book: the home page keeps the last read (PriceBookUnavailable)']);
  });
});

describe('LABLO_WEB_PRICES as book rows (the panel’s “copy from the env”)', () => {
  it('gives each entry’s prices, its dollars on USD rows only, a lock’s country locked and Egypt QR-only', () => {
    const value = JSON.stringify({
      '*': { currency: 'USD', one: '12.99', home: '24.99' },
      SA: { currency: 'SAR', one: '49.00', home: '94.00', upgrade: '45.00', lock: true },
      EG: { currency: 'EGP', one: '299.00' },
    });
    const { rows, countries } = priceRowsFromEnv(value);
    expect(rows).toStrictEqual([
      { product: 'one', channel: 'web', country: '*', currency: 'USD', amount: '12.99', usd: '12.99' },
      { product: 'home', channel: 'web', country: '*', currency: 'USD', amount: '24.99', usd: '24.99' },
      { product: 'one', channel: 'web', country: 'SA', currency: 'SAR', amount: '49.00', usd: null },
      { product: 'home', channel: 'web', country: 'SA', currency: 'SAR', amount: '94.00', usd: null },
      { product: 'upgrade', channel: 'web', country: 'SA', currency: 'SAR', amount: '45.00', usd: null },
      { product: 'one', channel: 'web', country: 'EG', currency: 'EGP', amount: '299.00', usd: null },
    ]);
    expect(countries).toStrictEqual([
      { country: 'SA', lock: true, qrOnly: false },
      { country: 'EG', lock: false, qrOnly: true },
    ]);
    // The same sale from the rows as from the env, country by country and route by route.
    const env = salePricesFrom({ LABLO_WEB_PRICES: value })!;
    const asBook = bookPricesAt(book(rows.map((one) => row(one.country, one.product, one.currency, one.amount)), countries), T0)!;
    for (const country of ['SA', 'EG', 'US', null]) {
      for (const route of ['code', 'household'] as const) expect(saleOffers(asBook, country, route), `${country} ${route}`).toStrictEqual(saleOffers(env, country, route));
      expect(codeLock(asBook, country)).toBe(codeLock(env, country));
    }
  });

  it('gives nothing for an empty value and the env’s refusal for a malformed one', () => {
    expect(priceRowsFromEnv('')).toStrictEqual({ rows: [], countries: [] });
    expect(() => priceRowsFromEnv('not json')).toThrow(LicenceSetupError);
    expect(() => priceRowsFromEnv(JSON.stringify({ '*': { currency: 'USD', one: '12.99', lock: true } }))).toThrow(/lock: true/);
  });
});
