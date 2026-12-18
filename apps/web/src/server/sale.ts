/**
 * The website's sale of a licence code (RELAY step 78w2, ADR-016 §F and §G). Our buy page (step
 * 78w3) asks `POST /v1/licence/order` for an order; the buyer pays in Paymentwall's widget; its
 * pingback (`licence.ts`'s `paymentwallPingback`, an order's `uid`) writes the code's voucher; the
 * code then redeems on a TV as any voucher. `GET /v1/licence/order/<id>` tells the page the state.
 *
 * - **An order names no buyer.** Its id (`o` and 32 hex characters) is Paymentwall's `uid`; it is
 *   not a secret (Paymentwall's dashboard shows it) and only reads the order's state.
 * - **The code** is a voucher code (12 Crockford characters), answered once in the order's reply
 *   and kept only as its hash. No `Voucher` row exists until the payment, so an unpaid code is an
 *   unknown voucher to a TV.
 * - **The switch and the prices are the price book's** (step 94e1, `price-book.ts`) once it holds
 *   a `web` row. Until then they are one env value, `LABLO_WEB_PRICES`: unset or empty, the sale
 *   is off (404); else JSON by country, each entry a currency and the price of
 *   one or both products, and of the upgrade (step 90b4: read and checked, sold from step 90c1).
 *   Malformed: a `LicenceSetupError` naming the variable (503).
 * - **A country sells only at a price of its own**: there is no default, so a country without an
 *   entry, or a buyer whose country isn't known, is offered nothing. **And only where Lablo is
 *   offered** (the live config's `offer`, `offeredIn`): elsewhere an order is refused
 *   (`not_offered`) and the page has no offers. A payment already made is never refused for it.
 * - **Every code is locked to its country** (step 90e): it redeems only on a TV in the country it
 *   was bought in (`codeLock`; the order keeps it as `lockedTo`, and the redeem route refuses other
 *   TVs). `HOUSEHOLD_ONLY_COUNTRIES` (decision 20's Q7, step 90b4) sell a code only with
 *   `lock: true` in their entry, else only to a TV's QR.
 * - **A TV's QR sells at the TV's country's price** (step 98c2, `householdCountry`), whatever the
 *   phone's address: the licence is the household's, so its TVs' country is where it is bought.
 * - **Same origin only:** our own page calls these routes, so they send no CORS header.
 * - **Rate limits** per caller address (through `rateKey`, never the address): orders (each makes a
 *   row), orders of a code in a day (`codes`), and state reads (the page polls).
 * - Unpaid orders are swept after `ORDER_UNPAID_KEPT_MS` by the next order and the daily job
 *   (`sweepUnpaidOrders`).
 * - **The buyer's address, optional** (decision 16, step 87b1): an order given with `email` (and
 *   `gift`) writes a `BuyerMail` row beside it, the code sealed for the code mail (`seal.ts`,
 *   `buyer-mail.ts`), in the same statement; Paymentwall's widget then carries the address. The
 *   order itself still names no buyer: the row goes with the order's sweep, its refund and the
 *   stop link. Without a mail setup (on Vercel until step 34) such an order answers 503.
 */
import { randomBytes } from 'node:crypto';
import type { LicenceProduct, OfferedCountries, WebProduct } from '@lablo/protocol';
import { bytes32, LICENCE_PRODUCTS, offeredIn, WEB_PRODUCTS } from '@lablo/protocol';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { PrismaClient } from '../generated/prisma/client';
import { newBuyerMailId } from './buyer-mail';
import { requestCountry, requestRegion } from './config';
import { db } from './db';
import { errorKind } from './health';
import type { BodySchema } from './http';
import { apiError, callerKey, json, otherSiteRefused, readBody } from './http';
import { householdCountry, newVoucherCode, refusalOf, upgradable, voucherHash } from './licence';
import { LicenceSetupError } from './licence-setup';
import { liveConfig } from './live-config';
import type { MailSetup } from './mail';
import { mailSetup } from './mail';
import { priceBook, PriceBookUnavailable } from './price-book';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { sealCode } from './seal';
import { panelSeal } from './admin-seal';
import { services } from './services';
import type { PaymentwallSetup } from './stores/paymentwall';
import { householdUid, paymentwallSetup, paymentwallWidgetUrl, pingbackOrderId } from './stores/paymentwall';
import { NO_PRICE, paidPrice } from './purchase-price';
import { STORE_PRODUCT_IDS } from './stores/products';
import { normalEmail } from './subscribe';

type Env = Readonly<Record<string, string | undefined>>;

/** The env value that switches the sale on and prices it. */
export const SALE_PRICES_ENV = 'LABLO_WEB_PRICES';

/** Where Paymentwall's widget sends the buyer after paying: our buy page (step 78w3), with `?order=<id>&lang=<lang>`. */
export const SALE_PAGE_PATH = '/buy';

/** How long an order never paid (nor refunded) is kept: the next order and the daily job delete older ones. */
export const ORDER_UNPAID_KEPT_MS = 30 * 86_400_000;

/** How many unpaid orders one sweep deletes at most. */
export const ORDER_SWEEP_MAX = 1000;

/**
 * Deletes at most `max` orders never paid (nor refunded) made more than `ORDER_UNPAID_KEPT_MS`
 * ago, the oldest first, and their buyers' rows with them (the foreign key cascades): each order's,
 * and the daily job's (step 87c). How many went.
 */
export function sweepUnpaidOrders(client: PrismaClient, now: number, max: number = ORDER_SWEEP_MAX): Promise<number> {
  return client.$executeRaw`
    DELETE FROM "WebOrder" WHERE "id" IN (
      SELECT "id" FROM "WebOrder"
      WHERE "paidAt" IS NULL AND "refundedAt" IS NULL AND "createdAt" < ${new Date(now - ORDER_UNPAID_KEPT_MS)}::timestamp(3)
      ORDER BY "createdAt", "id" LIMIT ${max}
    )`;
}

/** An order's body is `{product, lang}`, with an address (254 characters at most) and `gift`: well under this. */
export const ORDER_BODY_MAX_BYTES = 512;

/** Tries at a new order id and code when the random bytes repeat a kept order's. */
const ORDER_CREATE_ATTEMPTS = 3;

/** Each route's rate limit per caller: its scope and rule. */
export const SALE_LIMITS: Readonly<Record<'order' | 'codes' | 'state' | 'qr', { readonly scope: string; readonly rule: RateRule }>> = {
  /** New orders: each makes a row, kept up to 30 days. */
  order: { scope: 'sale-order', rule: { limit: 30, windowMs: 3_600_000 } },
  /**
   * New orders of a code in a day, paid or not (the server can't tell who paid): codes are for the
   * buyer and a few presents, not for selling on. An order is always one code. A TV's QR isn't counted.
   */
  codes: { scope: 'sale-codes', rule: { limit: 10, windowMs: 86_400_000 } },
  /** An order's state: the buy page polls it while the buyer pays. */
  state: { scope: 'sale-state', rule: { limit: 120, windowMs: 600_000, counted: 'here' } },
  /** The household read of a buy page opened by a TV's QR (step 98d1). */
  qr: { scope: 'sale-qr', rule: { limit: 60, windowMs: 600_000, counted: 'here' } },
};

/** The languages the buy page and Paymentwall's widget are shown in: the site's four (French and Spanish since step 84e2). */
export const SALE_LANGUAGES = ['en', 'ar', 'fr', 'es'] as const;
export type SaleLanguage = (typeof SALE_LANGUAGES)[number];

/** French's no-break space before a colon. */
const NB = String.fromCharCode(0xa0);

/**
 * Each product's name in Paymentwall's widget and on its receipt, in the page's language (decision
 * 20, step 90b4): the TV's and the buy page's name (`licence.one`, `buy.one`, …) and how many TVs
 * it covers, as a receipt read alone needs. The upgrade's (step 90c1) only a TV's QR sells.
 */
export const SALE_PRODUCT_NAMES: Readonly<Record<SaleLanguage, Readonly<Record<LicenceProduct, string>>>> = {
  en: { one: 'Lablo: One licence, for 1 TV', home: 'Lablo: Home licence, for up to 5 TVs', upgrade: 'Lablo: One to Home upgrade, for up to 5 TVs' },
  ar: { one: 'لابلو: ترخيص لتلفاز واحد', home: 'لابلو: ترخيص لكل أجهزة التلفاز، حتى 5', upgrade: 'لابلو: ترقية إلى ترخيص لكل أجهزة التلفاز، حتى 5' },
  fr: { one: `Lablo${NB}: licence One, pour 1 télé`, home: `Lablo${NB}: licence Home, jusqu’à 5 télés`, upgrade: `Lablo${NB}: passage de One à Home, jusqu’à 5 télés` },
  es: { one: 'Lablo: licencia One, para 1 televisor', home: 'Lablo: licencia Home, hasta 5 televisores', upgrade: 'Lablo: paso de One a Home, hasta 5 televisores' },
};

/**
 * One country's entry: its currency, and the price of each product sold there. `upgrade` is the
 * price of a One's upgrade to Home, which only a TV's QR sells, to a code holding a One (step
 * 90c1). `lock` (step 90e): a household-only country sells codes too (every code is locked to its
 * country); kept only when true. `qrOnly` (step 94e1): set on every entry the price book
 * makes, which decides that rule (`PriceCountry`); absent on the env's, where
 * `HOUSEHOLD_ONLY_COUNTRIES` decides it.
 */
export interface SaleEntry {
  readonly currency: string;
  readonly one?: string;
  readonly home?: string;
  readonly upgrade?: string;
  readonly lock?: true;
  readonly qrOnly?: boolean;
}

/** The prices by country (two capital letters). */
export type SalePrices = ReadonlyMap<string, SaleEntry>;

/** What a country is offered: a product, its price and its currency. */
export interface SaleOffer {
  readonly product: LicenceProduct;
  readonly amount: string;
  readonly currency: string;
}

/**
 * The offers' order on `/buy`: Home first, as the TV's Buy screen (decision 20's Q4, step 90b3:
 * the study's anchor, US$24.99 for up to 5 TVs beside US$12.99 for one).
 */
export const SALE_OFFER_ORDER: readonly WebProduct[] = ['home', 'one'];

/** A TV's QR for a household that may upgrade (step 90c1): the upgrade in Home's place, then a One. */
export const QR_UPGRADE_ORDER: readonly LicenceProduct[] = ['upgrade', 'one'];

/**
 * Who buys on the website: a code (`/buy`), or a TV's household (its QR, `/buy?h=`, step 78w4a).
 */
export type SaleRoute = 'code' | 'household';

/**
 * The countries whose entry sells a website code only locked to the country (decision 20's Q7,
 * step 90b4; step 90e): a code at their price, typed on a TV anywhere, would undercut every other
 * price. Without `lock: true` in their entry they sell only to a TV's QR, and their buyers get no
 * code offer at all: an Egyptian buys on the TV, or from its QR. `saleOffers` reads this rule and
 * the entries' `lock`.
 */
export const HOUSEHOLD_ONLY_COUNTRIES: ReadonlySet<string> = new Set(['EG']);

const COUNTRY_KEY = /^[A-Z]{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
/** An amount: 1 to 6 digits and two decimals (above zero, checked apart). */
const AMOUNT = /^\d{1,6}\.\d{2}$/;
const ENTRY_KEYS: ReadonlySet<string> = new Set(['currency', 'lock', ...LICENCE_PRODUCTS]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A refused value: the message names the variable, and never the value. */
const refused = (why: string): LicenceSetupError => new LicenceSetupError(`${SALE_PRICES_ENV} ${why}`);

function entryOf(key: string, value: unknown): SaleEntry {
  const where = `the entry for ${key}`;
  if (!isRecord(value)) throw refused(`has ${where} that is not an object`);
  for (const name of Object.keys(value)) if (!ENTRY_KEYS.has(name)) throw refused(`has ${where} with a key other than currency, one, home, upgrade and lock`);
  const { currency, lock } = value;
  if (typeof currency !== 'string' || !CURRENCY.test(currency)) throw refused(`has ${where} without a currency of three capital letters`);
  if (lock !== undefined && typeof lock !== 'boolean') throw refused(`has ${where} with a lock that is not true or false`);
  const entry: { currency: string; one?: string; home?: string; upgrade?: string; lock?: true } = lock === true ? { currency, lock } : { currency };
  for (const product of LICENCE_PRODUCTS) {
    const amount = value[product];
    if (amount === undefined) continue;
    if (typeof amount !== 'string' || !AMOUNT.test(amount) || Number(amount) <= 0) throw refused(`has ${where} with a price that is not 1 to 6 digits and two decimals, above zero, as text`);
    entry[product] = amount;
  }
  if (entry.one === undefined && entry.home === undefined) throw refused(`has ${where} with no price for one or home`);
  return entry;
}

/**
 * The prices from the env: null while `LABLO_WEB_PRICES` is unset or empty (the sale is off),
 * else its entries; a `LicenceSetupError` when it is malformed.
 */
export function salePricesFrom(env: Env): SalePrices | null {
  const text = env[SALE_PRICES_ENV];
  if (text === undefined || text === '') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw refused('is not JSON');
  }
  if (!isRecord(parsed)) throw refused('is not a JSON object of countries');
  const keys = Object.keys(parsed);
  if (keys.length === 0) throw refused('has no entry');
  const prices = new Map<string, SaleEntry>();
  for (const key of keys) {
    if (!COUNTRY_KEY.test(key)) throw refused('has a key that is not two capital letters');
    prices.set(key, entryOf(key, parsed[key]));
  }
  return prices;
}

const kept = globalThis as typeof globalThis & { labloSalePrices?: { readonly value: SalePrices | null } };

/** The process's prices, read from the env on first use, off (null) included; a malformed value throws on every use. */
export function salePrices(env: Env = process.env): SalePrices | null {
  kept.labloSalePrices ??= { value: salePricesFrom(env) };
  return kept.labloSalePrices.value;
}

/** Forgets the process's prices (tests). */
export function resetSalePrices(): void {
  delete kept.labloSalePrices;
}

/**
 * The country a code bought from `country` is locked to (step 90e): `country` itself wherever it
 * has prices; null where nothing is sold. The order keeps it (`WebOrder.lockedTo`).
 */
export function codeLock(prices: SalePrices | null, country: string | null): string | null {
  return country !== null && prices?.has(country) === true ? country : null;
}

/**
 * What `country` is offered on `route` at its own entry's prices, Home first; nothing while the
 * sale is off, for a country without an entry, and for one that isn't known. A household-only
 * country's entry offers nothing to a code unless it has `lock: true` (step 90e). For
 * a household that may upgrade (`upgrade`: it holds a One and no Home, `upgradable`, step 90c1), a
 * TV's QR offers the upgrade in Home's place when it has a price there: it covers the same TVs for
 * less. A code is never offered the upgrade.
 */
export function saleOffers(prices: SalePrices | null, country: string | null, route: SaleRoute, upgrade = false): SaleOffer[] {
  if (prices === null) return [];
  const entry = country === null ? undefined : prices.get(country);
  if (entry === undefined) return [];
  // The book's entries say whether the country is QR-only (step 94e1); the env's leave it to the constant.
  if (route === 'code' && (entry.qrOnly ?? HOUSEHOLD_ONLY_COUNTRIES.has(country!)) && entry.lock !== true) return [];
  const offers: SaleOffer[] = [];
  const order: readonly LicenceProduct[] = route === 'household' && upgrade && entry.upgrade !== undefined ? QR_UPGRADE_ORDER : SALE_OFFER_ORDER;
  for (const product of order) {
    const amount = entry[product];
    if (amount !== undefined) offers.push({ product, amount, currency: entry.currency });
  }
  return offers;
}

/**
 * What the buy page shows (step 78w3): nothing while the sale is off (404), a notice while the
 * prices are refused, else the offers, with the country a code bought there is locked to (step
 * 90e; null on a TV's QR, which sells no code).
 */
export type SaleModel = { readonly kind: 'off' } | { readonly kind: 'unavailable' } | { readonly kind: 'open'; readonly offers: SaleOffer[]; readonly lockedTo: string | null };

/** What the buy page opened by a TV's QR (`/buy?h=`) reads of its household. */
export interface QrHousehold {
  /** Where its TVs are, whose price the page shows (`householdCountry`, step 98c2); null: not known, so nothing is offered. */
  readonly country: string | null;
  /** Whether it may buy the upgrade (`upgradable`, step 90c1). */
  readonly upgrade: boolean;
}

/**
 * The household a TV's QR names, or null for an id that isn't one and for a database failure,
 * which is logged by its kind. The page then shows the phone's country's offers without the
 * upgrade, and the order route, which reads the household again, says what it costs.
 */
export async function qrHousehold(client: () => PrismaClient, household: string | null, now: () => number = Date.now): Promise<QrHousehold | null> {
  if (household === null || !isHousehold(household)) return null;
  try {
    return { country: await householdCountry(client(), household, now()), upgrade: await upgradable(client(), household) };
  } catch (error) {
    console.error(`sale: the buy page could not read the household (${errorKind(error)})`);
    return null;
  }
}

/**
 * Whether a buy page opened by a TV's QR may read its household (step 98d1): false past the caller's
 * limit, or without the services' setup. The page is then the one of a failed read (`qrHousehold`).
 */
export async function qrReadAllowed(headers: Headers, from: () => Pick<SaleDeps, 'limiter' | 'rateSecret'> = services): Promise<boolean> {
  try {
    const { limiter, rateSecret } = from();
    const { scope, rule } = SALE_LIMITS.qr;
    return (await limiter.limit(rateKey(scope, callerKey(headers), rateSecret), rule)).ok;
  } catch (error) {
    console.error(`sale: the buy page's limit failed (${errorKind(error)})`);
    return false;
  }
}

/**
 * The buy page's model: `country`'s offers on `route` (none where Lablo isn't offered, by `offer`,
 * the live config's list), the upgrade among them for a household that may buy it (`upgrade`, step
 * 90c1). A refused `LABLO_WEB_PRICES` or price book,
 * or a book that can't be read (step 94e1), makes the page say "try later" and logs the error's
 * message, which names the variable or the book and never a value; any other failure goes on to
 * Next's error page.
 */
export async function saleModel(
  prices: () => SalePrices | null | Promise<SalePrices | null>,
  country: string | null,
  route: SaleRoute,
  upgrade = false,
  offer: () => Promise<OfferedCountries | undefined> = liveOffer,
): Promise<SaleModel> {
  let read: SalePrices | null;
  let offered: boolean;
  try {
    read = await prices();
    offered = offeredIn(await offer(), country);
  } catch (error) {
    if (!(error instanceof LicenceSetupError) && !(error instanceof PriceBookUnavailable)) throw error;
    console.error(`sale: the buy page's prices refused (${error.name}: ${error.message})`);
    return { kind: 'unavailable' };
  }
  if (read === null) return { kind: 'off' };
  const offers = offered ? saleOffers(read, country, route, upgrade) : [];
  return { kind: 'open', offers, lockedTo: route === 'code' && offers.length > 0 ? codeLock(read, country) : null };
}

/** Where Lablo is offered, as the live config lists it (`liveConfig` never throws); undefined: everywhere. */
export async function liveOffer(): Promise<OfferedCountries | undefined> {
  return (await liveConfig()).doc.offer;
}

/**
 * The buy page's origin, for the success URL (steps 78w3, 78w3c): the browser keeps the order's
 * code in that origin's `localStorage`, so the buyer must come back to exactly the origin the page
 * was read on. A browser sends `Origin` with every POST; it is taken when its host is the
 * request's `Host` (on Vercel only our own domains route here). Else (no browser, or a mismatch)
 * the request URL's origin, which `next start` writes as `localhost`.
 */
export function pageOrigin(request: Request): string {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (origin !== null && host !== null) {
    try {
      const url = new URL(origin);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin === origin && url.host === host) return origin;
    } catch {
      // Not an origin: the request URL's.
    }
  }
  return new URL(request.url).origin;
}

/**
 * An order's request: a product and the page's language; for a TV's QR (step 78w4a), its household
 * too. Only a TV's QR may ask for the upgrade (step 90c1): a code is a One or a Home.
 */
export type OrderRequest =
  | {
      readonly product: WebProduct;
      readonly lang: SaleLanguage;
      /** An order of a code: no household. */
      readonly household: null;
      /** The address the code is mailed to (step 87b1), as `normalEmail` keeps it; null when none was given. */
      readonly email: string | null;
      /** The terms' version beside the button that was pressed; null when the page sent none. */
      readonly terms: string | null;
      /** "It's a gift" (with an address only): the code mail opens for a gift. */
      readonly gift: boolean;
    }
  | {
      readonly product: LicenceProduct;
      readonly lang: SaleLanguage;
      /** The household a TV's QR named (`/buy?h=`). */
      readonly household: string;
      readonly terms: string | null;
      readonly email: null;
      readonly gift: false;
    };

const isProduct = (value: unknown): value is WebProduct => (WEB_PRODUCTS as readonly unknown[]).includes(value);
const isQrProduct = (value: unknown): value is LicenceProduct => (LICENCE_PRODUCTS as readonly unknown[]).includes(value);
const isLanguage = (value: unknown): value is SaleLanguage => (SALE_LANGUAGES as readonly unknown[]).includes(value);
/** A household id as the protocol's `bytes32` takes it: 43 base64url characters, the last one canonical (so its hex names it again). */
const isHousehold = (value: unknown): value is string => bytes32.safeParse(value).success;

/** The keys an order of a code may have (step 87b1): `product` and `lang`, then `email` and `gift` if given. */
const ORDER_KEYS: ReadonlySet<string> = new Set(['product', 'lang', 'terms', 'email', 'gift']);
/** And those of a TV's QR. */
const QR_KEYS: ReadonlySet<string> = new Set(['product', 'lang', 'terms', 'household']);
const TERMS_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The order's body, checked by hand (only our own page sends it): `product` and `lang`, or exactly
 * those and `household` (step 78w4a, a TV's QR, whose product may also be the upgrade, step 90c1);
 * for an order of a code, also an optional `email` (an address `normalEmail` takes) and `gift` (a
 * boolean, with an address only). Both take `terms`, the version of the terms beside the button.
 * Nothing else.
 */
export const orderRequestSchema: BodySchema<OrderRequest> = {
  safeParse(value) {
    if (!isRecord(value)) return { success: false };
    const { product, lang, household, email, gift } = value;
    if (!isLanguage(lang)) return { success: false };
    if (value.terms !== undefined && (typeof value.terms !== 'string' || !TERMS_DAY.test(value.terms))) return { success: false };
    const terms = value.terms ?? null;
    const keys = Object.keys(value);
    if (keys.includes('household')) {
      return keys.every((key) => QR_KEYS.has(key)) && isQrProduct(product) && isHousehold(household) ? { success: true, data: { product, lang, household, terms, email: null, gift: false } } : { success: false };
    }
    if (!isProduct(product) || !keys.every((key) => ORDER_KEYS.has(key))) return { success: false };
    const address = typeof email === 'string' ? normalEmail(email) : null;
    if (email !== undefined && address === null) return { success: false };
    if (gift !== undefined && (typeof gift !== 'boolean' || address === null)) return { success: false };
    return { success: true, data: { product, lang, household: null, terms, email: address, gift: gift === true } };
  },
};

/** A new order id: `o` and 16 random bytes in lowercase hex (Paymentwall's `uid`). */
export function newOrderId(random: (n: number) => Uint8Array): string {
  return `o${Buffer.from(random(16)).toString('hex')}`;
}

export interface SaleDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
  readonly random: (n: number) => Uint8Array;
  /**
   * The prices, read afresh for each order (`priceBook({ fresh: true })`, step 94e1); null while
   * the sale is off; throws a `LicenceSetupError` while malformed, `PriceBookUnavailable` when the
   * book can't be read.
   */
  readonly prices: () => SalePrices | null | Promise<SalePrices | null>;
  /** Where Lablo is offered (`liveOffer`); undefined: everywhere. */
  readonly offer: () => Promise<OfferedCountries | undefined>;
  /** Paymentwall's keys; throws a `LicenceSetupError` while its env is unset or malformed. */
  readonly paymentwall: () => PaymentwallSetup;
  /** The mail setup, asked only for an order given with an address (its code is sealed with the secret); throws on Vercel until step 34. */
  readonly mail: () => MailSetup;
}

/** Counts the request against the caller's limit: null to go ahead, else the 429 answer. */
async function limited(deps: SaleDeps, request: Request, which: keyof typeof SALE_LIMITS): Promise<Response | null> {
  const { scope, rule } = SALE_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, callerKey(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
}

function isUniqueClash(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
}

/**
 * `POST /v1/licence/order`: `{product, lang}` in; `{order, code, amount, currency, widget}` out
 * (201), the widget URL signed for the buyer's country's price. 404 while the sale is off or the
 * product has no price there (a household-only country's code included, unless its entry has
 * `lock`: Q7, step 90e); 403 for another site's page, and `not_offered` for a country that isn't
 * on the config's list, and `agree_first` without the terms now published (`TERMS_VERSION`), whose
 * version and time the order, or the household's payment start, keeps; 400 or 413 for a body refused; 429 past the limit; 503 (via
 * `saleRoute`) when the prices, Paymentwall's keys or the database fail. Nothing is written
 * before the prices and the keys hold.
 *
 * **The country lock** (step 90e): the order keeps `codeLock`'s country as `lockedTo`, and the
 * redeem route refuses its code on a TV of another country.
 *
 * **With `email`** (step 87b1): the order and its `BuyerMail` row (the address, the page's
 * language, `gift`, the code sealed for the row) in one statement, and the widget carries the
 * address. 503 while the mail setup fails (on Vercel until step 34), before anything is written.
 *
 * **For a TV's QR** (`household`, step 78w4a): `{amount, currency, widget}` (201), the widget's
 * `uid` the household (64 hex, the LG's form) and its success URL `/buy?h=<id>&paid=1`, at the
 * price of the household's TVs' country (`householdCountry`, step 98c2; not known: 404),
 * which the pingback measures the payment against too; 404 for a
 * household the server doesn't know, 409 for the upgrade (step 90c1) to a household that holds no
 * One or holds a Home (`upgradable`). No order and no code: the pingback's household branch (71c2)
 * gives the household the licence, which its TVs' next check reads. The only write is the price
 * and country on the household's payment start (step 94e4), for that licence.
 *
 * **What was charged** (step 94e4): an order keeps the offer's amount and currency (the ones the
 * widget signs) and the request's geo country (`requestCountry`); its pingback adds the dollars,
 * measured against that country's price.
 */
export async function createOrder(deps: SaleDeps, request: Request): Promise<Response> {
  const otherSite = otherSiteRefused(request);
  if (otherSite !== null) return otherSite;
  const refusedHere = await limited(deps, request, 'order');
  if (refusedHere !== null) return refusedHere;
  const body = await readBody(request, ORDER_BODY_MAX_BYTES, orderRequestSchema);
  if (!body.ok) return body.response;
  const { product, lang, household, terms, email, gift } = body.value;
  const prices = await deps.prices();
  if (prices === null) return apiError(404, 'not_found');
  const now = deps.now();
  const client = deps.db();
  const country = household === null ? requestCountry(request.headers) : await householdCountry(client, household, now);
  if (!offeredIn(await deps.offer(), country)) return apiError(403, 'not_offered');
  // The upgrade is offered here only to ask its price; whether this household may buy it is read below.
  const offer = saleOffers(prices, country, household === null ? 'code' : 'household', product === 'upgrade').find((one) => one.product === product);
  if (offer === undefined) return apiError(404, 'not_found');
  // Before anything is written or paid: the box beside the button showed the terms now published.
  if (terms !== TERMS_VERSION) return apiError(403, 'agree_first');
  const agreed = { termsVersion: terms, agreedAt: new Date(now) };
  const setup = deps.paymentwall();
  // Before any write: without a mail setup, an order given with an address is refused (503).
  const secret = email === null ? null : deps.mail().secret;
  if (household !== null) {
    // A TV's QR (step 78w4a): Paymentwall's `uid` is the household, as the LG's, so the pingback's
    // household branch gives it the licence. No order, no code: nothing is written here.
    if ((await client.household.count({ where: { id: household } })) === 0) return apiError(404, 'not_found');
    // Step 94c3a: a frozen household's QR opens no payment (a plain website order names no TV or
    // household, so it stays open).
    if (await refusalOf(client, null, household)) return apiError(403, 'blocked');
    // Step 90c1: the upgrade only for a household holding a One and no Home.
    if (product === 'upgrade' && !(await upgradable(client, household))) return apiError(409, 'conflict');
    // Step 94e4 (review line 8): the price this widget signs and its country go on the TV's payment
    // start (`startPayment`), which the pingback copies to the licence. No start: nothing.
    await client.paymentStart.updateMany({ where: { householdId: household }, data: { ...(paidPrice(offer.amount, offer.currency) ?? NO_PRICE), country, ...agreed } });
    const widget = paymentwallWidgetUrl(setup, {
      uid: householdUid(household),
      productId: STORE_PRODUCT_IDS[product],
      name: SALE_PRODUCT_NAMES[lang][product],
      amount: offer.amount,
      currency: offer.currency,
      lang,
      at: now,
      successUrl: `${pageOrigin(request)}${SALE_PAGE_PATH}?h=${household}&paid=1&lang=${lang}`,
    });
    return json({ amount: offer.amount, currency: offer.currency, widget }, 201);
  }
  const tooMany = await limited(deps, request, 'codes');
  if (tooMany !== null) return tooMany;
  await sweepUnpaidOrders(client, now);
  // Step 90e: the code redeems only on a TV in the buyer's country.
  const lockedTo = codeLock(prices, country);
  for (let attempt = 1; ; attempt++) {
    const id = newOrderId(deps.random);
    const code = newVoucherCode(deps.random);
    const at = new Date(now);
    // The buyer's row is written with the order (a nested create is one statement's work).
    const buyerId = email === null ? null : newBuyerMailId(deps.random);
    const buyerMail = buyerId === null ? {} : { buyerMail: { create: { id: buyerId, email: email!, lang, gift, sealedCode: sealCode(code, buyerId, secret!), createdAt: at } } };
    try {
      // Step 94d1: the code sealed for the admin panel; its `Voucher` row copies it when paid.
      const { sealedCode: adminSealedCode, sealKeyId: adminSealKeyId } = panelSeal(code);
      // Step 94e4: the price the widget signs and the buyer's country; the pingback adds the dollars.
      const price = paidPrice(offer.amount, offer.currency) ?? NO_PRICE;
      await client.webOrder.create({ data: { id, kind: product, codeHash: voucherHash(code), createdAt: at, lockedTo, adminSealedCode, adminSealKeyId, ...price, country, region: requestRegion(request.headers), ...agreed, ...buyerMail } });
    } catch (error) {
      // Another order has this id or code: make others.
      if (attempt < ORDER_CREATE_ATTEMPTS && isUniqueClash(error)) continue;
      throw error;
    }
    const widget = paymentwallWidgetUrl(setup, {
      uid: id,
      productId: STORE_PRODUCT_IDS[product],
      name: SALE_PRODUCT_NAMES[lang][product],
      amount: offer.amount,
      currency: offer.currency,
      lang,
      at: now,
      email,
      // Back in the language the buyer read the page in (step 78w3), whatever the browser's own.
      successUrl: `${pageOrigin(request)}${SALE_PAGE_PATH}?order=${id}&lang=${lang}`,
    });
    return json({ order: id, code, amount: offer.amount, currency: offer.currency, widget }, 201);
  }
}

/** An order's state: `refunded` once refunded, else `paid` once paid, else `pending`. */
export type OrderState = 'pending' | 'paid' | 'refunded';

/** `GET /v1/licence/order/<id>`: `{state}`; 404 for an unknown order or an id that can't be one (before any database read). */
export async function orderState(deps: SaleDeps, request: Request, id: string): Promise<Response> {
  const refusedHere = await limited(deps, request, 'state');
  if (refusedHere !== null) return refusedHere;
  const orderId = pingbackOrderId(id);
  if (orderId === null) return apiError(404, 'not_found');
  const row = await deps.db().webOrder.findUnique({ where: { id: orderId }, select: { paidAt: true, refundedAt: true } });
  if (row === null) return apiError(404, 'not_found');
  const state: OrderState = row.refundedAt !== null ? 'refunded' : row.paidAt !== null ? 'paid' : 'pending';
  return json({ state });
}

/** The process's dependencies: the database when asked, the services, the clock, node's random bytes, the prices, Paymentwall's keys and the mail setup. */
export function saleDeps(): SaleDeps {
  const { limiter, rateSecret } = services();
  return { db, limiter, rateSecret, now: Date.now, random: (n) => new Uint8Array(randomBytes(n)), prices: () => priceBook({ fresh: true }), offer: liveOffer, paymentwall: () => paymentwallSetup(), mail: () => mailSetup() };
}

/**
 * Runs a route's operation: 503 (no CORS header) when the database, a service or the setup is
 * missing or fails. Only the error's kind reaches the log, except a refused setup's own message,
 * which names a variable and never a value.
 */
export async function saleRoute(name: string, operation: (deps: SaleDeps) => Promise<Response>, deps: () => SaleDeps = saleDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    // The book's own message carries the database's error kind only (step 94e1).
    const why = error instanceof LicenceSetupError || error instanceof PriceBookUnavailable ? `${error.name}: ${error.message}` : errorKind(error);
    console.error(`sale: ${name} failed (${why})`);
    return apiError(503, 'unavailable');
  }
}
