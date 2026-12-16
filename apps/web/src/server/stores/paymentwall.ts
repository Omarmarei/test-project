/**
 * Paymentwall's pingback, the parts that need no database (RELAY step 71c2; ADR-016 §G;
 * Lablo-docs/research/04-store-server-apis.md Part 2): its query, its source and its signature.
 * Paymentwall only calls in, so this file has no `fetch` (the outbound lint refuses one here).
 *
 * - **The query** is a GET's: at most `PINGBACK_QUERY_MAX_CHARS`, with `uid`, `goodsid`, `type`,
 *   `ref`, `sig` and `sign_version` `3`. **Its names are plain** (a letter, then letters, digits or
 *   underscores) and each comes once: PHP's `$_GET` renames `.` and spaces, nests `a[b]` and sorts
 *   digit names as numbers, so only plain names sort the same here as at Paymentwall.
 * - **The signature (version 3):** SHA-256 in lowercase hex over every parameter but `sig`, sorted
 *   by name, `name=value` joined with nothing between (empty values kept), the secret appended.
 *   It is compared in constant time.
 * - **The source:** Paymentwall's pingbacks come from `216.127.71.0/24` (its docs' one range; the
 *   SDKs' five older addresses are left out). On Vercel the edge writes `x-forwarded-for` itself,
 *   so the route checks it there, as a second check beside the signature.
 *
 * - **The uid** (step 75a1): Paymentwall's Smart TV SDK takes an "Alphanumeric, up to 64
 *   characters long" user id, so the LG sends the household id's 32 bytes as 64 lowercase hex
 *   characters; `pingbackHouseholdId` turns them back (a base64url id is taken as it is).
 * - **The price** (step 75a1): the SDK sends the amount from the TV unsigned, so a purchase must
 *   carry `REVENUE_PAYMENT` ("End-user payment in USD", a custom pingback parameter set in the
 *   project's settings) at or above its product's floor, `PAYMENTWALL_FLOOR_USD`.
 *
 * - **The website's orders** (step 78w2): an order's `uid` is `o` and 32 lowercase hex characters
 *   (`pingbackOrderId`), told apart from a household's by its shape. Its widget URL is built and
 *   signed here (`paymentwallWidgetUrl`): the browser opens it, and the server never calls out.
 *
 * Env (step 34): `PAYMENTWALL_PROJECT_KEY` (the SDK's `key`, step 75a2) and
 * `PAYMENTWALL_SECRET_KEY`, both or none. They are read on the first pingback, so an unset or
 * malformed value answers 503 for the pingback only (the message names the variables) and the
 * checks go on. `PAYMENTWALL_TEST_UNTIL` (step 98c1, optional): the last day a test purchase counts
 * on Vercel (`testPaymentsOpen`).
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { LicenceProduct } from '@lablo/protocol';
import { LicenceSetupError, requiredEnv } from '../licence-setup';

export const PAYMENTWALL_ENV = ['PAYMENTWALL_PROJECT_KEY', 'PAYMENTWALL_SECRET_KEY'] as const;

/** Optional (step 98c1): the last day, `YYYY-MM-DD` in UTC, a test purchase counts on Vercel. */
export const PAYMENTWALL_TEST_ENV = 'PAYMENTWALL_TEST_UNTIL';

/** The furthest day ahead `PAYMENTWALL_TEST_UNTIL` may name; a later one counts as a mistake, so test purchases stay closed. */
export const TEST_PAYMENTS_MAX_DAYS = 14;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/**
 * True while test purchases (`is_test=1`) count on Vercel: `until` (`PAYMENTWALL_TEST_UNTIL`) names
 * today or a day at most `TEST_PAYMENTS_MAX_DAYS` ahead. Unset, over, too far ahead or not a day:
 * false. So a test sale on the live site is opened for a day and closes by itself.
 */
export function testPaymentsOpen(until: string | undefined, now: number): boolean {
  if (until === undefined || !DAY.test(until)) return false;
  const left = Date.parse(`${until}T00:00:00Z`) + DAY_MS - now;
  return left > 0 && left <= (TEST_PAYMENTS_MAX_DAYS + 1) * DAY_MS;
}

export interface PaymentwallSetup {
  /** The project key: the Smart TV SDK's `key` (step 75a2). */
  readonly projectKey: string;
  /** The secret key: signs the pingback. */
  readonly secretKey: string;
}

/** The longest query a pingback may carry, in characters (Paymentwall's are a few hundred). */
export const PINGBACK_QUERY_MAX_CHARS = 4096;

/** A parameter's name: a letter, then letters, digits or underscores, at most 64. */
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const REQUIRED = ['uid', 'goodsid', 'type', 'ref', 'sig'] as const;
/** Paymentwall's pingback types are small numbers (0, 1, 2, 12–14, 200–203, 220). */
const TYPE = /^\d{1,3}$/;
const REF_MAX_CHARS = 256;

export type PingbackQuery =
  | { readonly ok: true; readonly params: ReadonlyMap<string, string> }
  /** `size` past the cap, `version` for a signature version other than 3, `query` for the rest. */
  | { readonly ok: false; readonly why: 'size' | 'query' | 'version' };

/** The pingback's parameters from its URL, decoded as PHP's `$_GET` decodes them, or why not. */
export function pingbackQuery(url: string): PingbackQuery {
  const search = new URL(url).search;
  if (search.length > PINGBACK_QUERY_MAX_CHARS + 1) return { ok: false, why: 'size' };
  const params = new Map<string, string>();
  for (const [name, value] of new URLSearchParams(search)) {
    if (!PARAM_NAME.test(name) || params.has(name)) return { ok: false, why: 'query' };
    params.set(name, value);
  }
  for (const name of REQUIRED) if (!params.has(name)) return { ok: false, why: 'query' };
  const ref = params.get('ref')!;
  if (!TYPE.test(params.get('type')!) || ref === '' || ref.length > REF_MAX_CHARS) return { ok: false, why: 'query' };
  if (params.get('sign_version') !== '3') return { ok: false, why: 'version' };
  return { ok: true, params };
}

/** Version 3: SHA-256 in lowercase hex over `names`' `name=value`, sorted, joined with nothing between, the secret appended. */
function signatureV3(params: ReadonlyMap<string, string>, names: readonly string[], secretKey: string): string {
  const base = [...names].sort().map((name) => `${name}=${params.get(name)!}`).join('');
  return createHash('sha256').update(base + secretKey, 'utf8').digest('hex');
}

/** The version 3 signature of `params` under `secretKey` (every parameter but `sig`). */
export function pingbackSignature(params: ReadonlyMap<string, string>, secretKey: string): string {
  return signatureV3(params, [...params.keys()].filter((name) => name !== 'sig'), secretKey);
}

/** A widget call's version 3 signature under `secretKey`: over every parameter it sends (step 78w2). */
export function widgetSignature(params: ReadonlyMap<string, string>, secretKey: string): string {
  return signatureV3(params, [...params.keys()], secretKey);
}

/** True when the pingback's `sig` is its version 3 signature under `secretKey`, compared in constant time. */
export function signedByPaymentwall(params: ReadonlyMap<string, string>, secretKey: string): boolean {
  const given = Buffer.from(params.get('sig') ?? '', 'utf8');
  const expected = Buffer.from(pingbackSignature(params, secretKey), 'utf8');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The least a purchase may have paid, in US dollars (step 75a1): far below any real price, so a
 * price set per country in Paymentwall's dashboard needs no change here. A backstop against an
 * amount changed on the TV; whether Paymentwall holds a registered product to its dashboard
 * price is step 75b's sandbox question. Step 90b1: one per product, under the lowest local price
 * (Egypt's EGP 299, 499 and 200, about US$6, 10 and 4 in December 2026) with room for the pound
 * to fall by a third; the pingback names no country, so a floor can't be per country. Step 94e2:
 * the admin panel's `PriceFloor` row wins (`paymentFloorUsd` in `price-book.ts`); these are the
 * floors while the table has no row for the product.
 */
export const PAYMENTWALL_FLOOR_USD: Readonly<Record<LicenceProduct, number>> = { one: 3, home: 5, upgrade: 2 };

/**
 * Optional custom pingback parameters (RELAY step 94e4, an omar-checklist item): what the buyer
 * paid in their own currency. Without both, an LG purchase keeps only `REVENUE_PAYMENT`'s dollars
 * (and a QR's purchase the price its widget signed).
 */
export const PAYMENTWALL_PAID_PARAMS = { amount: 'PAID_AMOUNT', currency: 'PAID_CURRENCY' } as const;

/** An amount: 1 to 7 digits, then at most 6 decimals. */
const AMOUNT = /^\d{1,7}(?:\.\d{1,6})?$/;

/** True when `paid` (a pingback's `REVENUE_PAYMENT`) is an amount of at least `floorUsd`. */
export function paidAtLeast(paid: string | undefined, floorUsd: number): boolean {
  return paid !== undefined && AMOUNT.test(paid) && Number(paid) >= floorUsd;
}

/** A household id's 32 bytes as the LG sends them: 64 lowercase hex characters. */
const HEX_UID = /^[0-9a-f]{64}$/;

/** The household id a pingback's `uid` names: 64 hex characters as base64url (step 75a1); anything else as it is. */
export function pingbackHouseholdId(uid: string): string {
  return HEX_UID.test(uid) ? Buffer.from(uid, 'hex').toString('base64url') : uid;
}

/**
 * A household id (43 base64url characters) as Paymentwall's `uid` for the website's widget, the
 * TV's QR path (step 78w4a): its 32 bytes as 64 lowercase hex characters, the LG's form, since a
 * `uid` is alphanumeric and base64url's `-` and `_` aren't. `pingbackHouseholdId` reads it back.
 */
export function householdUid(householdId: string): string {
  return Buffer.from(householdId, 'base64url').toString('hex');
}

/** A website order's id as its `uid` (step 78w2): `o` and 16 random bytes in lowercase hex. */
const ORDER_UID = /^o[0-9a-f]{32}$/;

/** The order a pingback's `uid` names (step 78w2), or null when it isn't an order's. */
export function pingbackOrderId(uid: string): string | null {
  return ORDER_UID.test(uid) ? uid : null;
}

/** Paymentwall's widget call (Lablo-docs/research/04 Part 2 §4): the browser opens it; the server never calls it. */
export const PAYMENTWALL_WIDGET_URL = 'https://api.paymentwall.com/api/subscription';

/**
 * The widget the website's order opens: `pw`, Paymentwall's widget for a one-time product of the
 * call's own price (mobile-ready). Paymentwall confirms it, and that one project serves both the
 * LG and the website (RELAY 78w1's questions).
 */
export const PAYMENTWALL_WEB_WIDGET = 'pw';

/** What a website order's widget call names (step 78w2). */
export interface WidgetOrder {
  /** The order's id (`o` and 32 hex characters). */
  readonly uid: string;
  /** `LABLO_ONE` or `LABLO_HOME`: the pingback's `goodsid`. */
  readonly productId: string;
  /** The product's name, in the page's language. */
  readonly name: string;
  /** The price, with two decimals, in `currency` (ISO 4217). */
  readonly amount: string;
  readonly currency: string;
  /** The widget's language: `en` or `ar`. */
  readonly lang: string;
  /** When the order was made (ms): the call holds 60 minutes from it. */
  readonly at: number;
  /** Where the widget sends the buyer after paying: our buy page. */
  readonly successUrl: string;
  /** The address the buyer gave for the code mail (decision 16, step 87b1); null or absent when none. */
  readonly email?: string | null;
}

/**
 * The widget URL for a website order, signed with `setup`'s secret (version 3). **The buyer's
 * email only when they gave one** (decision 16, step 87b1; Paymentwall's docs mark `email`
 * required, and the buyer then gets Paymentwall's own receipt too), **and nothing else about the
 * buyer**. Without it, whether Paymentwall's form asks the buyer itself is RELAY 78w1's question.
 * `history[registration_date]` (also marked required) is the order's own time: the order is the
 * only "user" there is. `ts` makes Paymentwall refuse the URL after 60 minutes.
 */
export function paymentwallWidgetUrl(setup: PaymentwallSetup, order: WidgetOrder): string {
  const seconds = String(Math.floor(order.at / 1000));
  const params = new Map<string, string>([
    ['key', setup.projectKey],
    ['uid', order.uid],
    ['widget', PAYMENTWALL_WEB_WIDGET],
    ['ps', 'all'],
    ['ag_external_id', order.productId],
    ['ag_name', order.name],
    ['ag_type', 'fixed'],
    ['amount', order.amount],
    ['currencyCode', order.currency],
    ['lang', order.lang],
    ...(order.email === undefined || order.email === null ? [] : [['email', order.email] as const]),
    ['history[registration_date]', seconds],
    ['ts', seconds],
    ['success_url', order.successUrl],
    ['sign_version', '3'],
  ]);
  params.set('sign', widgetSignature(params, setup.secretKey));
  return `${PAYMENTWALL_WIDGET_URL}?${new URLSearchParams([...params]).toString()}`;
}

/** `216.127.71.0/24`, written as Vercel writes an address (an IPv4-mapped IPv6 form taken too). */
const RANGE = /^(?:::ffff:)?216\.127\.71\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/i;

/** True for an address in Paymentwall's pingback range. */
export function fromPaymentwall(address: string): boolean {
  return RANGE.test(address);
}

type Env = Readonly<Record<string, string | undefined>>;

/** A key as Paymentwall's dashboard shows it: printable, no spaces. */
const KEY = /^[\x21-\x7e]{8,256}$/;

/** Paymentwall's setup from the env; a `LicenceSetupError` naming the variables, never a value. */
export function paymentwallSetupFrom(env: Env): PaymentwallSetup {
  const values = requiredEnv(env, PAYMENTWALL_ENV, 'Paymentwall');
  for (const name of PAYMENTWALL_ENV) if (!KEY.test(values[name])) throw new LicenceSetupError(`${name} is not a key (8 to 256 printable characters, no spaces)`);
  return { projectKey: values.PAYMENTWALL_PROJECT_KEY, secretKey: values.PAYMENTWALL_SECRET_KEY };
}

const kept = globalThis as typeof globalThis & { labloPaymentwallSetup?: PaymentwallSetup };

/** The process's setup, made from the env on first use (the pingback's `deps.paymentwall`). */
export function paymentwallSetup(env: Env = process.env): PaymentwallSetup {
  kept.labloPaymentwallSetup ??= paymentwallSetupFrom(env);
  return kept.labloPaymentwallSetup;
}

/** Forgets the process's setup (tests). */
export function resetPaymentwallSetup(): void {
  delete kept.labloPaymentwallSetup;
}
