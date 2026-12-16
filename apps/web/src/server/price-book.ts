/**
 * The price book (RELAY step 94e1, docs/design/admin-panel.md "### 6. One price book"): the
 * website's prices from the `PriceBook` table's `web` rows and the countries' rules from
 * `PriceCountry`, in today's `SalePrices` shape, so `saleOffers`, `codeLock`, `saleModel` and
 * `createOrder` keep their logic.
 *
 * - **The switch, one rule:** the book is in charge once it holds any `web` row (live, scheduled or
 *   ended); `LABLO_WEB_PRICES` is then ignored, never merged. With no `web` row the env is read as
 *   before (the fallback for one release, EG still QR-only by `HOUSEHOLD_ONLY_COUNTRIES`).
 * - **Live:** a row is live while `validFrom <= now < validTo` (null: open). The sale is on while
 *   some country (or `*`) has a live row; a book of only scheduled or ended rows is off.
 * - **Sets, never per product:** a country's live rows replace `*`'s as a whole (`sale.ts`'s rule).
 * - **The flags** (`PriceCountry`): `lock` (step 90e) and `qrOnly` (step 90b4) apply whether or
 *   not the country has rows of its own; a flagged country without them takes `*`'s prices.
 * - **The cache:** one read is kept `PRICE_BOOK_CACHE_MS` per process, and the live rows are chosen
 *   from it at each call, so a scheduled row goes live at its `validFrom`. An order reads the book
 *   afresh (`fresh`): the cache may delay what a page shows, never what is charged. A failed read
 *   throws `PriceBookUnavailable` and is never cached; nothing falls back to the env after one.
 * - **What a payment must reach** (step 98c2, `paymentFloorUsd`): its product's floor, and
 *   two-thirds of the least US dollars its country may be paying for the product, from the `web`
 *   and `lg` rows (`leastUsd`).
 */
import type { LicenceProduct } from '@lablo/protocol';
import { LICENCE_PRODUCTS } from '@lablo/protocol';
import type { PrismaClient } from '../generated/prisma/client';
import { homeHasPrices } from '../home/home-words';
import { db } from './db';
import { errorKind } from './health';
import { LicenceSetupError } from './licence-setup';
import type { SaleEntry, SalePrices } from './sale';
import { PAYMENTWALL_FLOOR_USD } from './stores/paymentwall';
import { HOUSEHOLD_ONLY_COUNTRIES, SALE_PRICES_ENV, salePrices, salePricesFrom } from './sale';

/** How long one read of the book serves the pages of a process. */
export const PRICE_BOOK_CACHE_MS = 60_000;

/**
 * How long a price that ended still counts as one a buyer may be paying, and a country's new price
 * shares with the default's (step 98c2): LG's prices are set by hand in Paymentwall's area after
 * the book's (a portal task), so the two differ for some days.
 */
export const PRICE_LAG_MS = 14 * 86_400_000;

/** A `web` row of the book that had not ended when it was read. */
export interface WebPriceRow {
  /** `*` or ISO-2. */
  readonly country: string;
  readonly product: LicenceProduct;
  readonly currency: string;
  readonly amount: string;
  /** Epoch milliseconds. */
  readonly validFrom: number;
  /** Epoch milliseconds; null: open. */
  readonly validTo: number | null;
}

/** A `web` or `lg` row as a payment is measured against it (step 98c2): its US dollars, as a number. */
export interface PayableRow {
  readonly channel: 'web' | 'lg';
  /** `*` or ISO-2. */
  readonly country: string;
  readonly product: LicenceProduct;
  readonly usd: number;
  /** Epoch milliseconds. */
  readonly validFrom: number;
  /** Epoch milliseconds; null: open. */
  readonly validTo: number | null;
}

/** A country's rules (`PriceCountry`). */
export interface CountryFlags {
  readonly country: string;
  readonly lock: boolean;
  readonly qrOnly: boolean;
}

/** One read of the book. */
export interface PriceBookRead {
  /** The book holds a `web` row, live, scheduled or ended: it is in charge and the env is ignored. */
  readonly inCharge: boolean;
  /** Its `web` rows that had not ended at the read. */
  readonly rows: readonly WebPriceRow[];
  /** Its `web` and `lg` rows, the ones that ended less than `PRICE_LAG_MS` before the read too (step 98c2). */
  readonly payable: readonly PayableRow[];
  readonly countries: readonly CountryFlags[];
  /** `PriceFloor`'s US dollar minimum per product, as numbers (step 94e2); a product without a row is absent. */
  readonly floors: Readonly<Partial<Record<LicenceProduct, number>>>;
}

/** The book could not be read: the database's error kind only, never its message. */
export class PriceBookUnavailable extends Error {
  constructor(kind: string) {
    super(`the price book could not be read (${kind})`);
    this.name = 'PriceBookUnavailable';
  }
}

/** Rows the panel's writes refuse (94e2) found in the book: the message never quotes a value. */
const bookRefused = (why: string): LicenceSetupError => new LicenceSetupError(`the price book ${why}`);

const isProduct = (value: string): value is LicenceProduct => (LICENCE_PRODUCTS as readonly string[]).includes(value);

/** Reads the book's `web` and `lg` rows that a page, an order or a payment may need at `now`, whether it holds any `web` row, and the countries' rules. */
export async function readPriceBook(client: PrismaClient, now: number): Promise<PriceBookRead> {
  const rows = await client.priceBook.findMany({
    where: { channel: { in: ['web', 'lg'] }, OR: [{ validTo: null }, { validTo: { gt: new Date(now - PRICE_LAG_MS) } }] },
    select: { channel: true, country: true, product: true, currency: true, amount: true, usd: true, validFrom: true, validTo: true },
  });
  // Only ended rows left: the book is still in charge (the sale is then off, never the env's).
  const inCharge = rows.some((row) => row.channel === 'web') || (await client.priceBook.findFirst({ where: { channel: 'web' }, select: { id: true } })) !== null;
  const countries = await client.priceCountry.findMany({ select: { country: true, lock: true, qrOnly: true } });
  const web: WebPriceRow[] = [];
  const payable: PayableRow[] = [];
  for (const { channel, country, product, currency, amount, usd, ...row } of rows) {
    if (!isProduct(product)) throw bookRefused('has a row of another product');
    const validFrom = row.validFrom.getTime();
    const validTo = row.validTo?.getTime() ?? null;
    payable.push({ channel: channel === 'lg' ? 'lg' : 'web', country, product, usd: Number(String(usd)), validFrom, validTo });
    if (channel === 'web' && (validTo === null || validTo > now)) web.push({ country, product, currency, amount, validFrom, validTo });
  }
  const floors: Partial<Record<LicenceProduct, number>> = {};
  for (const floor of await client.priceFloor.findMany({ select: { product: true, usd: true } })) {
    // `numeric(8,2)` comes as a Decimal: compared as a number, never as text ('9.00' > '10.00').
    const usd = Number(String(floor.usd));
    if (!isProduct(floor.product) || !(usd > 0)) throw bookRefused('has a floor it refuses');
    floors[floor.product] = usd;
  }
  return { inCharge, rows: web, payable, countries, floors };
}

type EntryDraft = { currency: string; one?: string; home?: string; upgrade?: string };

/** `base`'s prices with `flags`' rules: `lock` only when true (as the env's), `qrOnly` always (the book decides it). */
function entryWith(base: EntryDraft, flags: CountryFlags | undefined): SaleEntry {
  const entry: { currency: string; one?: string; home?: string; upgrade?: string; lock?: true; qrOnly: boolean } = { currency: base.currency, qrOnly: flags?.qrOnly === true };
  for (const product of LICENCE_PRODUCTS) {
    const amount = base[product];
    if (amount !== undefined) entry[product] = amount;
  }
  if (flags?.lock === true) entry.lock = true;
  return entry;
}

/**
 * The website's prices at `now` from one read of a book in charge: null while no country has a
 * live row (the sale is off). Throws a `LicenceSetupError` for rows the panel refuses to write: one
 * country's live rows in two currencies, two for one product, a set with neither One nor Home, an
 * amount of zero.
 */
export function bookPricesAt(read: PriceBookRead, now: number): SalePrices | null {
  const sets = new Map<string, EntryDraft>();
  for (const row of read.rows) {
    if (row.validFrom > now || (row.validTo !== null && row.validTo <= now)) continue;
    if (!(Number(row.amount) > 0)) throw bookRefused('has a live price of zero');
    const set = sets.get(row.country);
    if (set === undefined) {
      sets.set(row.country, { currency: row.currency, [row.product]: row.amount });
      continue;
    }
    if (set.currency !== row.currency) throw bookRefused('has live prices in two currencies for one country');
    if (set[row.product] !== undefined) throw bookRefused('has two live prices for one product and country');
    set[row.product] = row.amount;
  }
  if (sets.size === 0) return null;
  const flagsOf = new Map(read.countries.map((flags) => [flags.country, flags]));
  const prices = new Map<string, SaleEntry>();
  for (const [country, set] of sets) {
    if (set.one === undefined && set.home === undefined) throw bookRefused('has a country with live prices but none for one or home');
    prices.set(country, entryWith(set, flagsOf.get(country)));
  }
  // A flagged country without rows of its own: `*`'s prices under its rules.
  const star = sets.get('*');
  for (const flags of read.countries) {
    if (star !== undefined && !sets.has(flags.country) && (flags.lock || flags.qrOnly)) prices.set(flags.country, entryWith(star, flags));
  }
  return prices;
}

/** What `priceBook` and `homeSaleOn` read: the database, the clock, and the env's prices (the fallback). */
export interface PriceBookDeps {
  readonly db: () => PrismaClient;
  readonly now: () => number;
  /** `LABLO_WEB_PRICES`'s prices: null while unset; throws a `LicenceSetupError` while malformed. */
  readonly envPrices: () => SalePrices | null;
  /** Whether `LABLO_WEB_PRICES` is set (`homeHasPrices`): the home page's switch while the book isn't in charge. */
  readonly envSaleOn: () => boolean;
}

const liveDeps: PriceBookDeps = { db, now: Date.now, envPrices: () => salePrices(), envSaleOn: () => homeHasPrices() };

const kept = globalThis as typeof globalThis & { labloPriceBook?: { readonly read: PriceBookRead; readonly at: number } };

/** The book's read: the kept one while under `PRICE_BOOK_CACHE_MS` old, unless `fresh`. A failure throws `PriceBookUnavailable` and keeps the last good read. */
async function bookRead(deps: Pick<PriceBookDeps, 'db' | 'now'>, fresh: boolean): Promise<PriceBookRead> {
  const now = deps.now();
  const last = kept.labloPriceBook;
  if (!fresh && last !== undefined && now >= last.at && now - last.at < PRICE_BOOK_CACHE_MS) return last.read;
  let read: PriceBookRead;
  try {
    read = await readPriceBook(deps.db(), now);
  } catch (error) {
    if (error instanceof LicenceSetupError) throw error;
    throw new PriceBookUnavailable(errorKind(error));
  }
  kept.labloPriceBook = { read, at: now };
  return read;
}

/**
 * The website's prices now: the book's once it is in charge, else `LABLO_WEB_PRICES`'s; null while
 * the sale is off. `fresh`: read the book now (an order), else from the process's kept read (a
 * page). Throws `PriceBookUnavailable` when the book can't be read, and a `LicenceSetupError` for a
 * malformed env value or book.
 */
export async function priceBook(options: { readonly fresh?: boolean; readonly deps?: PriceBookDeps } = {}): Promise<SalePrices | null> {
  const deps = options.deps ?? liveDeps;
  const read = await bookRead(deps, options.fresh === true);
  return read.inCharge ? bookPricesAt(read, deps.now()) : deps.envPrices();
}

/**
 * Whether the home page is in its "with prices" state (step 89d): the book in charge with a live
 * row, else `LABLO_WEB_PRICES` set. A failed read takes the last good read at any age, else
 * "without prices": never the env after an error. Rows the panel refuses still show the section,
 * as a malformed env value does, and leave the error to `/buy`.
 */
export async function homeSaleOn(deps: PriceBookDeps = liveDeps): Promise<boolean> {
  let read: PriceBookRead;
  try {
    read = await bookRead(deps, false);
  } catch (error) {
    const last = kept.labloPriceBook;
    console.error(`price book: the home page ${last === undefined ? 'shows no prices' : 'keeps the last read'} (${error instanceof Error ? error.name : 'unknown'})`);
    if (last === undefined) return false;
    read = last.read;
  }
  if (!read.inCharge) return deps.envSaleOn();
  try {
    return bookPricesAt(read, deps.now()) !== null;
  } catch (error) {
    if (!(error instanceof LicenceSetupError)) throw error;
    return true;
  }
}

/**
 * The least US dollars a buyer in `country` (null: not known) may be paying for `product` at `now`,
 * null while the book prices it nowhere (step 98c2). A payment doesn't say whether it is the
 * website's or LG's, so it is the lower of the two channels' prices. In each, the country's own
 * rows count: live, scheduled, or ended less than `PRICE_LAG_MS` ago. The default's (`*`) count
 * with them until a row of the country's own has been live for `PRICE_LAG_MS`.
 */
export function leastUsd(payable: readonly PayableRow[], product: LicenceProduct, country: string | null, now: number): number | null {
  const prices: number[] = [];
  for (const channel of ['web', 'lg'] as const) {
    const rows = payable.filter((row) => row.channel === channel && row.product === product && (row.validTo === null || row.validTo > now - PRICE_LAG_MS));
    const own = rows.filter((row) => row.country === country);
    const settled = own.some((row) => row.validFrom <= now - PRICE_LAG_MS && (row.validTo === null || row.validTo > now));
    for (const row of settled ? own : [...own, ...rows.filter((one) => one.country === '*')]) prices.push(row.usd);
  }
  return prices.length === 0 ? null : Math.min(...prices);
}

/**
 * The least a Paymentwall purchase of `product` from `country` (null: not known, so the default's
 * price) may have paid, in US dollars. The higher of two:
 * - the product's floor (step 94e2, review line 3): `PriceFloor`'s row, else
 *   `PAYMENTWALL_FLOOR_USD` while the table has no row for it;
 * - two-thirds of the country's price (`leastUsd`, step 98c2), to the cent below: the room the
 *   panel's floor rule leaves too, since a row's `usd` is typed once and its currency may fall.
 *
 * From the kept read (a minute at most). Throws `PriceBookUnavailable` when the book can't be read
 * (the pingback answers 503 and Paymentwall resends), never "no row".
 */
export async function paymentFloorUsd(product: LicenceProduct, country: string | null, deps: Pick<PriceBookDeps, 'db' | 'now'> = liveDeps): Promise<number> {
  const read = await bookRead(deps, false);
  const floor = read.floors[product] ?? PAYMENTWALL_FLOOR_USD[product];
  const least = leastUsd(read.payable, product, country, deps.now());
  // In cents: 24.99 * 200 is a hair off in binary, so it is rounded before its third is cut.
  return least === null ? floor : Math.max(floor, Math.floor(Math.round(least * 200) / 3) / 100);
}

/** Forgets the process's kept read (tests). */
export function resetPriceBook(): void {
  delete kept.labloPriceBook;
}

/** A book row drawn from `LABLO_WEB_PRICES` (the panel's "copy from the env", 94e2): its dollars only on a USD row (the panel asks for the others'). */
export interface PriceRowDraft {
  readonly product: LicenceProduct;
  readonly channel: 'web';
  readonly country: string;
  readonly currency: string;
  readonly amount: string;
  readonly usd: string | null;
}

/**
 * `LABLO_WEB_PRICES`'s value as book rows and country rules (94e review line 1): each entry's
 * prices; a `lock: true` entry's country locked; a household-only country with an entry (EG)
 * QR-only, as the env sells it. Empty for an empty value; a `LicenceSetupError` when malformed.
 */
export function priceRowsFromEnv(value: string): { readonly rows: PriceRowDraft[]; readonly countries: CountryFlags[] } {
  const prices = salePricesFrom({ [SALE_PRICES_ENV]: value });
  const rows: PriceRowDraft[] = [];
  const countries: CountryFlags[] = [];
  for (const [country, entry] of prices ?? []) {
    for (const product of LICENCE_PRODUCTS) {
      const amount = entry[product];
      if (amount !== undefined) rows.push({ product, channel: 'web', country, currency: entry.currency, amount, usd: entry.currency === 'USD' ? amount : null });
    }
    const qrOnly = HOUSEHOLD_ONLY_COUNTRIES.has(country);
    if (entry.lock === true || qrOnly) countries.push({ country, lock: entry.lock === true, qrOnly });
  }
  return { rows, countries };
}
