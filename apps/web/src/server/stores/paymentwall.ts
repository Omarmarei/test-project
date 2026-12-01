/**
 * Paymentwall's pingback, the parts that need no database (RELAY step 71c2; ADR-016 §G;
 * docs/research/04-store-server-apis.md Part 2): its query, its source and its signature.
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
 * Env (step 34): `PAYMENTWALL_PROJECT_KEY` (the SDK's `key`, step 75a2) and
 * `PAYMENTWALL_SECRET_KEY`, both or none. They are read on the first pingback, so an unset or
 * malformed value answers 503 for the pingback only (the message names the variables) and the
 * checks go on.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { LicenceProduct } from '@lablo/protocol';
import { LicenceSetupError, requiredEnv } from '../licence-setup';

export const PAYMENTWALL_ENV = ['PAYMENTWALL_PROJECT_KEY', 'PAYMENTWALL_SECRET_KEY'] as const;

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

/** The version 3 signature of `params` under `secretKey` (every parameter but `sig`). */
export function pingbackSignature(params: ReadonlyMap<string, string>, secretKey: string): string {
  const names = [...params.keys()].filter((name) => name !== 'sig').sort();
  const base = names.map((name) => `${name}=${params.get(name)!}`).join('');
  return createHash('sha256').update(base + secretKey, 'utf8').digest('hex');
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
 * price is step 75b's sandbox question.
 */
export const PAYMENTWALL_FLOOR_USD: Readonly<Record<LicenceProduct, number>> = { pass: 5, lifetime: 15 };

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
