/**
 * The licence service (ADR-016; RELAY steps 71b1, 71b2 and 71c1): `POST /v1/licence/check`,
 * `redeem`, `household`, `seat`, `seats`, `seat/remove`, `purchase`, `samsung` and `payment`. A TV proves who it is with `tvId` and `secret`,
 * and gets back a token the server signed: its state today (`trial`, `licensed`, `locked` or
 * `exempt`), the server's time, and how long the token holds.
 *
 * **The server keeps only hashes:** `tokenHash(tvId)` and `tokenHash(secret)` in `Trial`. The
 * first TV to send a `tvId` claims it; a later request with another secret is refused. A
 * household keeps `tokenHash(auth)`, a voucher the SHA-256 of its code, and a seat its label
 * sealed on the TV under a key the server never sees.
 *
 * **The state, in this order:**
 * 1. a licence that covers the TV (not refunded; a pass only before its end): its own, or one of
 *    its household's by `codeCover` (decision 20: a Home or a pass covers every TV on the code, a
 *    One the TV that paid for it or typed its code) → `licensed`, with what the code holds;
 * 2. no licence rule matches the request, or the first that does has the lock off → `exempt`;
 * 3. before the trial's end → `trial`; after it → `locked`.
 *
 * **The rule is today's,** matched as the TV matches them (`@lablo/protocol/rules`): the request's
 * platform and version, and the geo header's country until the TV's trial began. **From then, the
 * trial's own country** (`Trial.lockCountry`, step 78x3): a check from a country with the lock off
 * (a VPN, a trip) leaves the trial counting, then locked. Today's rules still decide, so a
 * platform, a version or the trial's country switched off gives `exempt`; its lock-on date stays,
 * so the same trial counts on if a lock is back.
 * The desktop dev app's `browser` platform is refused in production (`LicenceDeps.production`), and
 * so is `android` until its app sells (`PRODUCTION_PLATFORMS`, step 104c).
 *
 * **The lock-on date** (`Trial.lockFrom`) is written once, in one statement, with the request's
 * country, at its first check under a rule that locks: the later of the TV's first check and the
 * rule's `from`. A lock voucher's redeem writes its own date, and the country only with a first date.
 * The trial ends `trialDays` after it. A TV with no trial
 * (step 78x1a: its first request said `trial: false`, kept as `Trial.noTrial`) has 0 days there:
 * locked from its lock-on date wherever a rule locks.
 *
 * **A voucher** is used in one statement: its count goes up and the licence is written together,
 * or neither. The licence belongs to the TV's household if it has a seat, else to the TV, and
 * moves to the household the TV makes or joins later. A `lock` voucher (a reviewer's, step 71d)
 * writes no licence: in one statement it counts a use and ends the TV's trial. A website code
 * whose order is locked to a country (step 90e) is refused (403) on a TV of another country.
 *
 * **A household's seats change under its row's lock** (`SELECT … FOR UPDATE` in a transaction):
 * at most five, whatever the timing of the joins, and at most five removals in any 30 days
 * (`SEAT_REMOVALS`, step 78x4), whatever the timing of the removals.
 *
 * **A purchase** (step 71c1) gives the household the request proves a licence, kept with the hash
 * of the store's reference: the fake store's receipt (never in production), or Samsung's invoice,
 * found in the household's purchase list, verified, then applied once the licence is written.
 * **Passes stack:** a second pass adds a year to the latest end, worked out at each check.
 *
 * **Samsung's lists' CheckValues** (step 76a1, `POST /v1/licence/samsung`): the TV reads Samsung
 * Checkout's product list and its household's purchase list itself, and the server keys their
 * `CheckValue` with the DPI key, which never ships in the app. Nothing is written.
 *
 * **Paymentwall's pingback** (step 71c2, `GET /v1/licence/paymentwall`): once its query, its
 * source (on Vercel) and its signature hold, type 0 gives the household `uid` names a licence
 * kept with `ref`'s hash, and type 2 marks it refunded. For a website order's `uid` (step 78w2,
 * `sale.ts`), type 0 writes the order's code's voucher and type 2 closes it and refunds what it gave.
 *
 * Every TV call is rate-limited per caller address through `rateKey` (never the address), and new
 * TVs have a second, slower limit: a `Trial` row is kept for good. The pingback has no limit: it
 * refuses an unsigned request before any database or limiter call.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sha256, signLicenceToken, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import type { CodeLicence, Licence, LicencePolicy, LicenceProduct, LicenceTokenDoc, LicenceTokenResponse, OfferedCountries, RuleInput, Seat, SeatRemoveRefusal, TokenRefund } from '@lablo/protocol';
import type { BlockReason, LicenceWarn } from '@lablo/protocol';
import {
  BLOCK_REASONS,
  STOP_NOTICE_DAYS,
  bytes32,
  householdSeatRequestSchema,
  LICENCE_SEATS_MAX,
  licenceCheckRequestSchema,
  licenceRedeemRequestSchema,
  licenceRefundRequestSchema,
  licenceRuleFor,
  offeredIn,
  paymentStartRequestSchema,
  purchaseRequestSchema,
  RULE_DAY_MS,
  samsungListRequestSchema,
  SEAT_REMOVALS_DAYS,
  SEAT_REMOVALS_MAX,
  seatListRequestSchema,
  seatRemoveRequestSchema,
} from '@lablo/protocol';
import { RETENTION_DAYS } from '@lablo/protocol/legal-common';
import { refundRule } from '@lablo/protocol/refunds';
import type { PrismaClient } from '../generated/prisma/client';
import { agreedNow, paidTerms, recordAgreements } from './agreements';
import { codeMailLater } from './buyer-mail';
import { saleCompany } from './company';
import { requestCountry, requestRegion } from './config';
import { db } from './db';
import { errorKind } from './health';
import type { ApiError, BodyResult } from './http';
import { apiError, callerKey, clientIp, json, readBody, TV_CORS } from './http';
import type { LicenceSigner } from './licence-setup';
import { licenceSetup, LicenceSetupError } from './licence-setup';
import { liveConfig } from './live-config';
import type { MailSetup } from './mail';
import { mailSetup } from './mail';
import type { ReceiptOf } from './receipts';
import { receiptTokenFor } from './receipts';
import { alertFrom } from './ntfy-alert';
import type { EventPush, PaymentEvent } from './payment-alerts';
import { PaymentAlerts } from './payment-alerts';
import { paymentFloorUsd, PriceBookUnavailable } from './price-book';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { isListedAddress } from './ranges';
import { services } from './services';
import type { PaymentwallSetup } from './stores/paymentwall';
import { fromPaymentwall, paidAtLeast, PAYMENTWALL_PAID_PARAMS, PAYMENTWALL_TEST_ENV, paymentwallSetup, pingbackHouseholdId, pingbackOrderId, pingbackQuery, signedByPaymentwall, testPaymentsOpen } from './stores/paymentwall';
import type { PaidPrice } from './purchase-price';
import { NO_PRICE, paidPrice, paidUsd } from './purchase-price';
import { productOfStoreId, storeRefHash } from './stores/products';
import type { SamsungCheckout } from './stores/samsung-dpi';
import { samsungCheckout } from './stores/samsung-dpi';

/**
 * How long a token holds (the protocol allows 31 days). The TV checks every 12 h, so a week rides
 * out an outage or a holiday. A TV with a licence keeps it at least 60 days (`LICENCE_OFFLINE_DAYS`):
 * a refund or a removed seat reaches one that stays offline after that, unless it has the internet
 * and only our server is out of reach.
 */
export const LICENCE_TOKEN_LIFE_MS = 7 * RULE_DAY_MS;

/** A pass: a year from when it was given (a voucher of kind `pass`; a purchase, step 71c1). Passes stack. */
export const LICENCE_PASS_MS = 365 * RULE_DAY_MS;

/**
 * How long a household's payment start (`POST /v1/licence/payment`, step 90b1) names the TV that
 * Paymentwall's next purchase for the household covers. An older one names none: the One then
 * covers the code's earliest-added TV that no licence covers (`codeCover`).
 */
export const PAYMENT_START_MS = 7 * RULE_DAY_MS;

/**
 * What a voucher gives (step 71d; the admin CLI makes them; decision 20): `one` (a website code's
 * One), `home` (a website code's Home, a beta tester's (Q3), a reviewer's full app), `pass` (a year
 * from the redeem; a voucher kind only, Q2), or `lock` (a reviewer's: it shows the lock by ending
 * the TV's trial, and gives no licence).
 */
export const VOUCHER_KINDS = ['one', 'home', 'pass', 'lock'] as const;
export type VoucherKind = (typeof VOUCHER_KINDS)[number];

/**
 * How far back a `lock` voucher sets the TV's lock-on date: the config's largest `trialDays`
 * (365), so the trial is over under any rule that locks.
 */
export const LOCK_VOUCHER_BACK_MS = 365 * RULE_DAY_MS;

/**
 * A redeem-by day's end, as `Voucher.redeemBy` keeps it (step 94d1): the instant that day ends
 * anywhere on earth (UTC-12), so a code dated for its last day still redeems that day in every
 * time zone, GCC and North America included. A code redeems while the clock is before it. Null
 * for a text that isn't a real `YYYY-MM-DD` day.
 */
export function redeemByEnd(day: string): Date | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(day);
  if (match === null) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const start = new Date(Date.UTC(year, month - 1, date));
  if (start.getUTCFullYear() !== year || start.getUTCMonth() !== month - 1 || start.getUTCDate() !== date) return null;
  return new Date(Date.UTC(year, month - 1, date + 1, 12));
}

/** The day `redeemByEnd` made `end` from (`YYYY-MM-DD`): what a batch's CSV and cards print. */
export function redeemByDay(end: Date): string {
  return new Date(end.getTime() - 36 * 3_600_000).toISOString().slice(0, 10);
}

/** A licence request's body: the largest (a household's, with a sealed label) is under 1 KB. */
export const LICENCE_BODY_MAX_BYTES = 2048;

/**
 * The rate limits per caller address. A TV checks at its start and every 12 h (once in 30 days where nothing locks it), and many TVs may
 * share one address. New TVs are counted again, per day: each makes a row that is never deleted,
 * and so are new Lablo codes (`code`, step 98d2), whose sync slots are kept beside them.
 * A voucher is 60 bits, so redeems are few; the household's writes (create, join, removal) share
 * one limit, and its seat list has its own. A purchase reads Samsung's list, so it has its own too;
 * so do Samsung's CheckValues (a shelf asks one, a restore one per page of its purchase list).
 */
export const LICENCE_LIMITS: Readonly<Record<'check' | 'register' | 'redeem' | 'household' | 'code' | 'seats' | 'purchase' | 'store' | 'refund', { readonly scope: string; readonly rule: RateRule }>> = {
  check: { scope: 'licence-check', rule: { limit: 120, windowMs: 600_000 } },
  register: { scope: 'licence-register', rule: { limit: 100, windowMs: 86_400_000 } },
  redeem: { scope: 'licence-redeem', rule: { limit: 10, windowMs: 3_600_000 } },
  household: { scope: 'licence-household', rule: { limit: 30, windowMs: 600_000 } },
  code: { scope: 'licence-code-new', rule: { limit: 30, windowMs: 86_400_000 } },
  seats: { scope: 'licence-seats', rule: { limit: 60, windowMs: 600_000 } },
  purchase: { scope: 'licence-purchase', rule: { limit: 20, windowMs: 600_000 } },
  store: { scope: 'licence-store', rule: { limit: 60, windowMs: 600_000 } },
  refund: { scope: 'licence-refund', rule: { limit: 10, windowMs: 3_600_000 } },
};

export interface LicenceDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
  readonly signer: LicenceSigner;
  /** The signed config's licence policy; null when it has none. */
  readonly policy: LicencePolicy | null;
  /** Where Lablo is offered (the same config's `offer`); undefined: everywhere. */
  readonly offer?: OfferedCountries | undefined;
  /** On Vercel: a platform outside `PRODUCTION_PLATFORMS` (the desktop dev app's `browser`, `android` until step 104c) and the `fake` store are refused with 400. */
  readonly production: boolean;
  /** Samsung Checkout for a purchase; throws a `LicenceSetupError` while its env is unset or malformed. */
  readonly samsung: () => SamsungCheckout;
  /** Paymentwall's keys for its pingback; throws a `LicenceSetupError` while its env is unset or malformed. */
  readonly paymentwall: () => PaymentwallSetup;
  /** `PAYMENTWALL_TEST_UNTIL` (step 98c1): until when a test purchase counts in production; absent: never. */
  readonly testUntil?: string | undefined;
  /** The mail setup for the code mail after a website order's payment (step 87b1); asked only once a row is claimed. */
  readonly mail?: () => MailSetup;
  /**
   * Runs work after the answer has gone: `after()` from `next/server` in the pingback's route
   * (step 87b1). Unset (the tests that send no mail), the pingback mails nothing.
   */
  readonly later?: (task: () => Promise<void>) => void;
  /**
   * The sale, refund and payment-issue pushes (step 94f6a, payment-alerts.ts), sent through
   * `later` only: with either unset (the tests that check none), nothing is pushed.
   */
  readonly alerts?: EventPush;
}

/** Two stored hashes compared in constant time. */
function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** b64url(SHA-256) of a text: a voucher's code (the admin CLI keeps this, step 71d). */
export function voucherHash(code: string): string {
  return toBase64Url(sha256(utf8(code)));
}

/** Crockford's base32, the voucher's alphabet (no I, L, O or U). */
const VOUCHER_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const VOUCHER_CODE_LENGTH = 12;

/**
 * A new voucher code (the admin CLI's, step 71d, and a website order's, step 78w2): 12 random
 * bytes, each byte's low 5 bits a character (60 even bits).
 */
export function newVoucherCode(random: (n: number) => Uint8Array): string {
  const bytes = random(VOUCHER_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < VOUCHER_CODE_LENGTH; i++) code += VOUCHER_ALPHABET.charAt(bytes[i]! & 31);
  return code;
}

/** A voucher's licence's receipt: one TV's use of one voucher, so the same TV redeeming again finds it. */
export function voucherReceiptHash(codeHash: string, tvIdHash: string): string {
  return toBase64Url(sha256(utf8(`${codeHash}:${tvIdHash}`)));
}

/** Counts the request against the caller's limit: null to go ahead, else the 429 answer. */
async function limited(deps: LicenceDeps, request: Request, which: keyof typeof LICENCE_LIMITS): Promise<Response | null> {
  const { scope, rule } = LICENCE_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, callerKey(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
}

/**
 * The platforms a production server answers a licence request for: the apps that sell. Android's
 * joins when its app sells (RELAY step 104c); until then it is refused there, as the desktop dev
 * app's `browser` is (step 100a).
 */
export const PRODUCTION_PLATFORMS: readonly string[] = ['tizen', 'webos'];

/** A request body that names the app: in production, only one of `PRODUCTION_PLATFORMS`. */
async function readAppBody<T extends { readonly platform: string }>(deps: LicenceDeps, request: Request, schema: Parameters<typeof readBody<T>>[2]): Promise<BodyResult<T>> {
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, schema, TV_CORS);
  if (body.ok && deps.production && PRODUCTION_PLATFORMS.indexOf(body.value.platform) === -1) return { ok: false, response: apiError(400, 'bad_request', TV_CORS) };
  return body;
}

/** The rule's input for a request: what the app says it is, and where the geo header says it is. */
function ruleInput(request: Request, body: { readonly platform: string; readonly appVersion: string }): RuleInput {
  return { platform: body.platform, version: body.appVersion, country: requestCountry(request.headers) };
}

type LicenceRow = { readonly kind: string; readonly until: Date | null; readonly createdAt: Date };

/**
 * What one owner's licence `rows` (not refunded) hold, whatever the date (decision 20,
 * `LICENCE_KINDS`): a Home (`home`, or an `upgrade` beside a `one`), how many Ones, and the end of
 * its passes stacked (step 71c1): in the order they were given, each starts at the later of its
 * own start and the previous end and lasts its own length (`until − createdAt`), so a second pass
 * adds a year to the latest end and a refunded one takes its year back. A kind this server doesn't
 * know counts as a pass by its dates, or not at all with none.
 */
function holdingOf(rows: readonly LicenceRow[]): { readonly home: boolean; readonly ones: number; readonly passUntil: number | null } {
  let home = false;
  let ones = 0;
  let upgrades = 0;
  const passes: { readonly from: number; readonly length: number }[] = [];
  for (const row of rows) {
    if (row.kind === 'home') home = true;
    else if (row.kind === 'one') ones += 1;
    else if (row.kind === 'upgrade') upgrades += 1;
    else if (row.until !== null) passes.push({ from: row.createdAt.getTime(), length: Math.max(0, row.until.getTime() - row.createdAt.getTime()) });
  }
  // An upgrade counts only beside a One of the same owner: a refunded One takes its Home back.
  if (upgrades > 0 && ones > 0) home = true;
  passes.sort((a, b) => a.from - b.from);
  let end: number | null = null;
  for (const pass of passes) end = Math.max(end ?? Number.NEGATIVE_INFINITY, pass.from) + pass.length;
  return { home, ones, passUntil: end };
}

/**
 * The licence `rows` (not refunded) add up to for their owner, whatever the date, or null with
 * none (`holdingOf`): a Home first, then a One, then the passes stacked.
 */
export function stackedLicence(rows: readonly LicenceRow[]): Licence | null {
  const held = holdingOf(rows);
  if (held.home) return { kind: 'home' };
  if (held.ones > 0) return { kind: 'one' };
  return held.passUntil === null ? null : { kind: 'pass', until: held.passUntil };
}

/** `licence` if it counts at `now` (any kind but a pass, or a stack that ends after now), else null: an ended pass is none. */
export function licenceAt(licence: Licence | null, now: number): Licence | null {
  return licence !== null && (licence.kind !== 'pass' || licence.until > now) ? licence : null;
}

/** A licence row as `codeCover` reads it: whose it is, and the TV that paid for it or typed its code. */
export type CoverRow = LicenceRow & { readonly id: bigint; readonly householdId: string | null; readonly tvIdHash: string | null; readonly coveredTvIdHash: string | null };

/**
 * What a Lablo code's licences cover at `now` (decision 20, Omar's Q1), for its TVs (`seats`,
 * their `tvIdHash`es, earliest added first) and `rows` (not refunded: the code's own, owned by
 * `householdId`, and its TVs' own):
 * - a TV's own licences cover it;
 * - the code's Home (or an upgrade beside a One) covers every TV, and so does its pass while it
 *   counts (stacked with the TV's own passes, as before);
 * - each of the code's Ones covers one TV, in the order they were bought: first the TV it names
 *   (`coveredTvIdHash`) when it is on the code and nothing of its own or an earlier One covers it;
 *   then each One left takes the earliest-added TV still uncovered. So when a One's TV leaves the
 *   code, the earliest-added TV no licence covers takes it.
 * Each TV gets the best that covers it (Home, then One, then a pass) in `covers`; `code` is what
 * the code itself holds, or null; `ones` says which TV each of the code's Ones went to, by the
 * licence's id (the admin desk's household page, step 94b1; a One that found no TV is absent).
 * A **blocked** TV (`blocked`, RELAY step 94c3a) takes none of the code's Ones: the one it names,
 * or would be handed, goes to the next TV.
 */
export function codeCover(
  seats: readonly string[],
  householdId: string,
  rows: readonly CoverRow[],
  now: number,
  blocked: ReadonlySet<string>,
): { readonly covers: ReadonlyMap<string, Licence>; readonly code: CodeLicence | null; readonly ones: ReadonlyMap<bigint, string> } {
  const codeRows = rows.filter((row) => row.householdId === householdId);
  const ownRows = (tv: string): CoverRow[] => rows.filter((row) => row.householdId === null && row.tvIdHash === tv);
  const code = holdingOf(codeRows);

  const taken = new Set(seats.filter((tv) => blocked.has(tv) || countingLicence(ownRows(tv), now) !== null));
  const onesFor = new Set<string>();
  const oneTvs = new Map<bigint, string>();
  const left: CoverRow[] = [];
  const ones = codeRows.filter((row) => row.kind === 'one').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const one of ones) {
    const tv = one.coveredTvIdHash;
    if (tv !== null && seats.includes(tv) && !taken.has(tv)) {
      taken.add(tv);
      onesFor.add(tv);
      oneTvs.set(one.id, tv);
    } else {
      left.push(one);
    }
  }
  for (const one of left) {
    const tv = seats.find((seat) => !taken.has(seat));
    if (tv === undefined) break;
    taken.add(tv);
    onesFor.add(tv);
    oneTvs.set(one.id, tv);
  }

  const covers = new Map<string, Licence>();
  for (const tv of seats) {
    const own = holdingOf(ownRows(tv));
    const home = own.home || code.home;
    const pass = holdingOf([...ownRows(tv), ...codeRows]).passUntil;
    const licence: Licence | null = home ? { kind: 'home' } : own.ones > 0 || onesFor.has(tv) ? { kind: 'one' } : pass !== null && pass > now ? { kind: 'pass', until: pass } : null;
    if (licence !== null) covers.set(tv, licence);
  }
  const held: CodeLicence | null =
    code.home ? { kind: 'home' } : code.ones > 0 ? { kind: 'one', ones: Math.min(code.ones, LICENCE_SEATS_MAX) } : code.passUntil !== null && code.passUntil > now ? { kind: 'pass', until: code.passUntil } : null;
  return { covers, code: held, ones: oneTvs };
}

/** The licence that counts among `rows` (not refunded) at `now`, or null (`stackedLicence`, then `licenceAt`). */
export function countingLicence(rows: readonly LicenceRow[], now: number): Licence | null {
  return licenceAt(stackedLicence(rows), now);
}

/** Whose licences: a TV's own (`tvIdHash`) or a household's. */
export type LicenceOwner = { readonly tvIdHash: string } | { readonly householdId: string };

/**
 * What the owners' licences, refunded ones left out, add up to whatever the date (step 87a1):
 * `stackedLicence` of their rows, so a reminder or a sweep sees the end of a pass that has ended.
 * The token's path takes it through `licenceAt`.
 */
/**
 * Whether a household may buy the upgrade (decision 20, step 90c1): its own licences, not refunded,
 * hold a One and no Home, as its TVs' tokens say (`codeLicence` `one`). A TV's own One doesn't
 * count: an upgrade counts only beside a One of the same owner (`holdingOf`).
 */
export async function upgradable(client: PrismaClient, householdId: string): Promise<boolean> {
  const held = holdingOf(await client.licence.findMany({ where: { householdId, refundedAt: null }, select: { kind: true, until: true, createdAt: true } }));
  return held.ones > 0 && !held.home;
}

export async function ownerLicence(client: PrismaClient, owners: readonly LicenceOwner[]): Promise<Licence | null> {
  return stackedLicence(await client.licence.findMany({ where: { refundedAt: null, OR: [...owners] }, select: { kind: true, until: true, createdAt: true } }));
}

/** What a request that may register its TV carries (`claimTv`). */
type ClaimBody = { readonly tvId: string; readonly secret: string; readonly platform: string; readonly trial?: boolean | undefined };

/** The TV a request proved it is: its row's key and what the trial counts from. */
interface KnownTv {
  readonly tvIdHash: string;
  readonly firstSeen: Date;
  readonly lockFrom: Date | null;
  /** The country its trial began in (step 78x3), written with `lockFrom`; null when that request had none. */
  readonly lockCountry: string | null;
  /** No free trial (step 78x1a): its trial lasts 0 days from its lock-on date. */
  readonly noTrial: boolean;
}

/** What `KnownTv` reads of a TV's row. */
const KNOWN_TV_FIELDS = { tvIdHash: true, firstSeen: true, lockFrom: true, lockCountry: true, noTrial: true } as const;

/**
 * Whether the admin panel refuses this request (RELAY step 94c3a, docs/design/admin-panel.md
 * "### 3. TVs, countries, blocking and abuse"): the TV is blocked (`Trial.blockedAt`), the
 * household it is seated in is frozen (`Household.frozenAt`), or the household the request names
 * is (a TV not seated there acts on it: a join, a removal, a purchase, a pingback). One read, and
 * the only place that decides: the routes the TV calls ask it before their first write (a 403
 * `blocked`, `blockedAnswer`), and `tokenFor` answers a check `locked` with `blocked: true`.
 */
export async function refusalOf(client: Pick<PrismaClient, '$queryRaw'>, tvIdHash: string | null, householdId: string | null = null): Promise<boolean> {
  const rows = await client.$queryRaw<{ blocked: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM "Trial" WHERE "tvIdHash" = ${tvIdHash}::text AND "blockedAt" IS NOT NULL)
      OR EXISTS (SELECT 1 FROM "Seat" AS s JOIN "Household" AS h ON h."id" = s."householdId" WHERE s."tvIdHash" = ${tvIdHash}::text AND h."frozenAt" IS NOT NULL)
      OR EXISTS (SELECT 1 FROM "Household" WHERE "id" = ${householdId}::text AND "frozenAt" IS NOT NULL) AS "blocked"`;
  return rows[0]!.blocked;
}

/**
 * Why a refused TV is refused (legal Task 13), for its token: its own block's reason
 * (`Trial.blockedWhy`) first, else the reason its household was frozen (`Household.frozenWhy`);
 * null when neither was given one (a block from before the reasons were kept).
 */
export async function blockWhyOf(client: Pick<PrismaClient, '$queryRaw'>, tvIdHash: string): Promise<BlockReason | null> {
  const rows = await client.$queryRaw<{ why: string | null }[]>`
    SELECT COALESCE(
      (SELECT "blockedWhy" FROM "Trial" WHERE "tvIdHash" = ${tvIdHash}::text AND "blockedAt" IS NOT NULL),
      (SELECT h."frozenWhy" FROM "Seat" AS s JOIN "Household" AS h ON h."id" = s."householdId" WHERE s."tvIdHash" = ${tvIdHash}::text AND h."frozenAt" IS NOT NULL)
    ) AS "why"`;
  const why = rows[0]?.why ?? null;
  return BLOCK_REASONS.find((reason) => reason === why) ?? null;
}

/** A route's answer to a refused TV (step 94c3a): 403 `blocked`, and nothing more. */
function blockedAnswer(): Response {
  return apiError(403, 'blocked', TV_CORS);
}

/**
 * The TV's row, made at its first request: the first TV to send a `tvId` claims it for its
 * secret. A 401 for another secret; a 429 when this address has registered too many new TVs today.
 * A first request with `trial: false` (a TV that said "Not now" to its ID, step 78x1a) makes the
 * row with `noTrial`; later requests never change it.
 *
 * **`refuse`** (a route a block refuses, step 94c3a; the check passes none): `'blocked'` when
 * `refusalOf` refuses the TV or `refuse.householdId`, read before any write, so a refused request
 * makes no row either (a new TV isn't blocked, but the household it names may be frozen). A
 * known TV proves its secret first: another secret is a 401, never a 403.
 */
async function claimTv(deps: LicenceDeps, request: Request, body: ClaimBody, now: number): Promise<KnownTv | Response>;
async function claimTv(deps: LicenceDeps, request: Request, body: ClaimBody, now: number, refuse: { readonly householdId?: string }): Promise<KnownTv | Response | 'blocked'>;
async function claimTv(deps: LicenceDeps, request: Request, body: ClaimBody, now: number, refuse?: { readonly householdId?: string }): Promise<KnownTv | Response | 'blocked'> {
  // The schema took both as 32 bytes of base64url, so each has a hash.
  const tvIdHash = tokenHash(body.tvId)!;
  const secretHash = tokenHash(body.secret)!;
  const client = deps.db();
  const find = () => client.trial.findUnique({ where: { tvIdHash }, select: { secretHash: true, firstSeen: true, lockFrom: true, lockCountry: true, noTrial: true } });
  let row = await find();
  if (refuse !== undefined) {
    if (row !== null && !sameHash(row.secretHash, secretHash)) return apiError(401, 'unauthorized', TV_CORS);
    if (await refusalOf(client, tvIdHash, refuse.householdId)) return 'blocked';
  }
  if (row === null) {
    const refused = await limited(deps, request, 'register');
    if (refused !== null) return refused;
    // ON CONFLICT DO NOTHING: of two first requests at once, one row is made and both read it.
    await client.trial.createMany({ data: [{ tvIdHash, secretHash, platform: body.platform, firstSeen: new Date(now), noTrial: body.trial === false }], skipDuplicates: true });
    row = await find();
    if (row === null) throw new Error('the TV’s row is gone');
  }
  if (!sameHash(row.secretHash, secretHash)) return apiError(401, 'unauthorized', TV_CORS);
  return { tvIdHash, firstSeen: row.firstSeen, lockFrom: row.lockFrom, lockCountry: row.lockCountry, noTrial: row.noTrial };
}

/**
 * A TV that has made itself known (the seat list and the removal register nobody): its row's key,
 * or a 401 for an unknown `tvId` or another secret.
 */
async function knownTv(deps: LicenceDeps, body: { readonly tvId: string; readonly secret: string }): Promise<string | Response> {
  const tvIdHash = tokenHash(body.tvId)!;
  const row = await deps.db().trial.findUnique({ where: { tvIdHash }, select: { secretHash: true } });
  if (row === null || !sameHash(row.secretHash, tokenHash(body.secret)!)) return apiError(401, 'unauthorized', TV_CORS);
  return tvIdHash;
}

/**
 * The lock-on date as the row keeps it, written now if it never was: the later of first seen and
 * `from`, with `country` (the request's) as the trial's country (step 78x3).
 */
async function lockFromOf(client: PrismaClient, tv: KnownTv, from: number, country: string | null): Promise<number> {
  if (tv.lockFrom !== null) return tv.lockFrom.getTime();
  const mine = new Date(lockFromAt(tv, from));
  // One statement: a date another check wrote meanwhile stays, with its country, and is the one
  // answered. The SET's right-hand sides read the row as it was, so the CASE sees the old date.
  const rows = await client.$queryRaw<{ lockFrom: Date }[]>`
    UPDATE "Trial" SET "lockFrom" = COALESCE("lockFrom", ${mine}),
      "lockCountry" = CASE WHEN "lockFrom" IS NULL THEN ${country}::text ELSE "lockCountry" END
    WHERE "tvIdHash" = ${tv.tvIdHash}
    RETURNING "lockFrom"`;
  return rows[0]!.lockFrom.getTime();
}

/**
 * What the rules are matched with (step 78x3): the request's platform and version, and its
 * country until the TV's trial began; from then, the country it began in.
 */
function ruleInputOf(tv: Pick<KnownTv, 'lockFrom' | 'lockCountry'>, input: RuleInput): RuleInput {
  return tv.lockFrom === null ? input : { platform: input.platform, version: input.version, country: tv.lockCountry };
}

/** One of the licence policy's rules. */
export type LicenceRule = LicencePolicy['rules'][number];

/** The rule that decides a TV (`licenceRuleFor` on `ruleInputOf`), or null with no policy or no match: the lock is off. */
export function tvRuleOf(policy: LicencePolicy | null, tv: Pick<KnownTv, 'lockFrom' | 'lockCountry'>, input: RuleInput): LicenceRule | null {
  return policy === null ? null : licenceRuleFor(policy.rules, ruleInputOf(tv, input));
}

/** The lock-on date a TV's trial counts from under a rule switched on at `from`: the one written, else the later of its first sight and `from` (what `lockFromOf` writes). */
export function lockFromAt(tv: Pick<KnownTv, 'firstSeen' | 'lockFrom'>, from: number): number {
  return tv.lockFrom?.getTime() ?? Math.max(tv.firstSeen.getTime(), from);
}

/** What decides a TV's state (`licenceStateAt`). */
export interface TvStateFacts {
  /** `refusalOf` refuses it: the TV is blocked or its household frozen. */
  readonly refused: boolean;
  /** The licence that covers it at `now` (its own, or its code's: `codeCover`), or null. */
  readonly licence: Licence | null;
  /** `tvRuleOf`'s rule. */
  readonly rule: LicenceRule | null;
}

/** A TV's state before its trial is counted: `lock` means a rule locks it, and its trial decides (`trialStateAt`). */
export type TvStateStep = { readonly state: 'blocked' } | { readonly state: 'licensed'; readonly licence: Licence } | { readonly state: 'exempt' } | { readonly state: 'lock'; readonly from: number };

/**
 * The one definition of a TV's state (RELAY step 94f4, review line 4): the licence check answers
 * with it (`tokenFor`) and the admin panel's licences page counts with it. A refused TV is blocked
 * whatever it holds; then a licence; then no locking rule means exempt; else its trial decides.
 * Pure: it reads and writes nothing (the check writes the lock-on date, the panel only reads it).
 */
export function licenceStateAt(facts: TvStateFacts): TvStateStep {
  if (facts.refused) return { state: 'blocked' };
  if (facts.licence !== null) return { state: 'licensed', licence: facts.licence };
  if (facts.rule === null || !facts.rule.lock) return { state: 'exempt' };
  return { state: 'lock', from: facts.rule.from };
}

/** A locked TV's trial at `now`: `trialDays` from its lock-on date (none for a TV with no trial, step 78x1a). */
export function trialStateAt(lockFrom: number, noTrial: boolean, trialDays: number, now: number): { readonly state: 'trial'; readonly trialEnds: number } | { readonly state: 'locked' } {
  const trialEnds = lockFrom + (noTrial ? 0 : trialDays) * RULE_DAY_MS;
  return now < trialEnds ? { state: 'trial', trialEnds } : { state: 'locked' };
}

/**
 * The TV's token (check, redeem and the household's create and join answer it): its state at
 * `now` under the rule the request's `input` matches (with the trial's country once its trial
 * began: `ruleInputOf`), signed with the server's key. A seated TV's "last seen" moves to `now`.
 * A TV `refusalOf` refuses (step 94c3a) is `locked` with `blocked: true`, whatever it holds, and
 * its trial's lock-on date isn't written; `why` (legal Task 13, `blockWhyOf`) when the block has one.
 * A licence from a code the panel stopped counts until its end and carries `stopping` (terms 9.3,
 * `stoppingOf`; the first such answer starts its 30 days). A warning (terms 20.3, `warnOf`) rides
 * in any other answer while it runs.
 */
/**
 * The warning on a TV while it runs (terms 20.3, legal Task 13), for its token: its own
 * (`Trial.warnWhy`, `warnUntil`) first, else its household's; null when neither runs past `now`.
 */
export async function warnOf(client: Pick<PrismaClient, '$queryRaw'>, tvIdHash: string, householdId: string | null, now: number): Promise<LicenceWarn | null> {
  const at = new Date(now);
  const rows = await client.$queryRaw<{ why: string; until: Date }[]>`
    SELECT "why", "until" FROM (
      SELECT 0 AS "rank", "warnWhy" AS "why", "warnUntil" AS "until" FROM "Trial" WHERE "tvIdHash" = ${tvIdHash}::text AND "warnUntil" > ${at}
      UNION ALL
      SELECT 1 AS "rank", "warnWhy" AS "why", "warnUntil" AS "until" FROM "Household" WHERE "id" = ${householdId}::text AND "warnUntil" > ${at}
    ) AS "warns" ORDER BY "rank" LIMIT 1`;
  const row = rows[0];
  const why = row === undefined ? undefined : BLOCK_REASONS.find((reason) => reason === row.why);
  return row === undefined || why === undefined ? null : { why, until: row.until.getTime() };
}

export async function tokenFor(deps: LicenceDeps, tv: KnownTv, input: RuleInput, now: number): Promise<LicenceTokenResponse> {
  const client = deps.db();
  const seated = await client.seat.updateManyAndReturn({ where: { tvIdHash: tv.tvIdHash }, data: { seenAt: new Date(now) }, select: { householdId: true } });
  const householdId = seated.length === 0 ? null : seated[0]!.householdId;
  const refused = await refusalOf(client, tv.tvIdHash);
  let licence: Licence | null = null;
  let seats = 0;
  let codeLicence: CodeLicence | null = null;
  // Asked only when the answer is `licensed`: a TV the stop takes nothing from, or that isn't shown its licence, isn't told.
  let stoppingNow: () => Promise<number | null> = () => Promise.resolve(null);
  if (refused) {
    // A refused TV's licences aren't read: `licenceStateAt` answers blocked whatever it holds.
  } else if (householdId === null) {
    const rows = notEnded(await client.licence.findMany({ where: { refundedAt: null, tvIdHash: tv.tvIdHash }, select: { id: true, kind: true, until: true, createdAt: true, stoppedAt: true, stopEnds: true } }), now);
    licence = countingLicence(rows, now);
    stoppingNow = () => stoppingOf(client, rows, (kept) => countingLicence(kept, now) !== null, now);
  } else {
    const { tvs, blocked, rows, cover } = await coverOfCode(client, householdId, now);
    seats = Math.min(LICENCE_SEATS_MAX, tvs.length);
    licence = cover.covers.get(tv.tvIdHash) ?? null;
    codeLicence = cover.code;
    stoppingNow = () => stoppingOf(client, rows, (kept) => codeCover(tvs, householdId, kept, now, blocked).covers.has(tv.tvIdHash), now);
  }

  const step = licenceStateAt({ refused, licence, rule: tvRuleOf(deps.policy, tv, input) });
  if (step.state === 'blocked') {
    const why = await blockWhyOf(client, tv.tvIdHash);
    const doc: LicenceTokenDoc = { v: 1, tvIdHash: tv.tvIdHash, seats: 0, serverNow: now, expiresAt: now + LICENCE_TOKEN_LIFE_MS, state: 'locked', blocked: true, ...(why === null ? {} : { why }) };
    return signLicenceToken(JSON.stringify(doc), deps.signer.secretKey);
  }
  // Terms 20.3: a warning on this TV or its household rides in every state but a block.
  const warn = await warnOf(client, tv.tvIdHash, householdId, now);
  const base = { v: 1 as const, tvIdHash: tv.tvIdHash, seats, serverNow: now, expiresAt: now + LICENCE_TOKEN_LIFE_MS, ...(codeLicence === null ? {} : { codeLicence }), ...(warn === null ? {} : { warn }) };
  let doc: LicenceTokenDoc;
  if (step.state === 'licensed') {
    const paid = await paidLicencesOf(client, tv.tvIdHash, householdId);
    const refund = refundOf(deps, tv, paid, input, now);
    const receipt = receiptOfPaid(deps, paid);
    // Terms 9.3: a licence from a stopped code says when it ends, and the token holds no longer.
    const stopping = await stoppingNow();
    const stop = stopping === null ? {} : { stopping, expiresAt: Math.min(base.expiresAt, stopping) };
    doc = { ...base, state: 'licensed', licence: step.licence, ...(refund === null ? {} : { refund }), ...(receipt === null ? {} : { receipt }), ...stop };
  } else if (step.state === 'exempt') {
    doc = { ...base, state: 'exempt' };
  } else {
    // A TV with no trial (step 78x1a) is locked from its lock-on date: before a rule's `from`, free until it.
    const trial = trialStateAt(await lockFromOf(client, tv, step.from, input.country), tv.noTrial, deps.policy?.trialDays ?? 0, now);
    doc = trial.state === 'trial' ? { ...base, state: 'trial', trialEnds: trial.trialEnds } : { ...base, state: 'locked' };
  }
  return signLicenceToken(JSON.stringify(doc), deps.signer.secretKey);
}

const DAY_MS = 86_400_000;

/**
 * Until when a purchase made at `at` in `country` can be taken back for a change of mind
 * (`refundRule`), or null where there is no rule or no country. The day of the purchase isn't
 * counted, so the last day is a whole one.
 */
export function refundUntil(country: string | null, at: number): { readonly until: number; readonly used: boolean } | null {
  const rule = refundRule(country, at);
  return rule === null || rule === 'unknown' ? null : { until: at + (rule.days + 1) * DAY_MS, used: rule.used };
}

/** A paid licence a TV may ask the money back for, as `paidLicencesOf` reads it. */
interface PaidLicence {
  /** The store and the reference's hash its payment is known by (a website code's: its order's). */
  readonly store: string;
  readonly refHash: string;
  readonly householdId: string | null;
  readonly at: Date;
  readonly country: string | null;
  readonly amount: string | null;
  readonly currency: string | null;
  /** It came by a code typed on a TV (a website order's). */
  readonly typed: boolean;
  /** The money was asked for already. */
  readonly asked: boolean;
  /** Whose copy of the contract it has (`receipts.ts`): the licence's id, or for a code's, its order's. */
  readonly receiptId: string;
}

/**
 * The paid licences, not refunded, that this TV may ask the money back for: its own or its
 * household's (`householdId`), bought by this TV or by no TV the server knows. One that another TV
 * of the household bought is that TV's to ask for. A voucher counts when a website order paid for it.
 */
function paidLicencesOf(client: PrismaClient, tvIdHash: string, householdId: string | null): Promise<PaidLicence[]> {
  return client.$queryRaw<PaidLicence[]>`
    SELECT p.*, EXISTS (SELECT 1 FROM "PaymentIssue" AS i WHERE i."kind" = 'refund_asked' AND i."store" = p."store" AND i."refHash" = p."refHash") AS "asked"
    FROM (
      SELECT CASE WHEN l."store" = 'voucher' THEN 'paymentwall' ELSE l."store" END AS "store",
        CASE WHEN l."store" = 'voucher' THEN o."refHash" ELSE l."receiptHash" END AS "refHash",
        l."householdId" AS "householdId",
        CASE WHEN l."store" = 'voucher' THEN o."paidAt" ELSE l."createdAt" END AS "at",
        CASE WHEN l."store" = 'voucher' THEN o."country" ELSE l."country" END AS "country",
        CASE WHEN l."store" = 'voucher' THEN o."amount" ELSE l."amount" END AS "amount",
        CASE WHEN l."store" = 'voucher' THEN o."currency" ELSE l."currency" END AS "currency",
        l."store" = 'voucher' AS "typed",
        CASE WHEN l."store" = 'voucher' THEN o."id" ELSE l."id"::text END AS "receiptId"
      FROM "Licence" AS l LEFT JOIN "WebOrder" AS o ON o."codeHash" = l."voucherHash"
      WHERE l."refundedAt" IS NULL
        AND (l."tvIdHash" = ${tvIdHash} OR l."householdId" = ${householdId}::text)
        AND (l."coveredTvIdHash" IS NULL OR l."coveredTvIdHash" = ${tvIdHash})
        AND (l."store" <> 'voucher' OR o."paidAt" IS NOT NULL)
    ) AS p
    ORDER BY p."at", p."refHash"`;
}

/** `row`'s refund at `now`: null where its country gives none, or where it doesn't once the code was typed. */
function refundWindow(row: PaidLicence): { readonly until: number; readonly used: boolean } | null {
  const window = refundUntil(row.country, row.at.getTime());
  return window === null || (row.typed && !window.used) ? null : window;
}

/**
 * The token's `refund` (docs/runbooks/licence.md, "When a buyer wants the money back"): null when this
 * TV has nothing to ask for now; `asked` once it asked; else until when it may. `usedFrom` is there
 * where a licence that was used isn't paid back: from then on (the trial's end, or the purchase if
 * that is later) playing something uses it, which only the TV knows.
 */
function refundOf(deps: LicenceDeps, tv: KnownTv, paid: readonly PaidLicence[], input: RuleInput, now: number): TokenRefund | null {
  const rows = paid.flatMap((row) => {
    const window = refundWindow(row);
    return window === null || window.until <= now ? [] : [{ row, window }];
  });
  if (rows.length === 0) return null;
  const open = rows.filter(({ row }) => !row.asked);
  if (open.length === 0) return { state: 'asked' };
  // The one that stays open longest: a TV rarely has two.
  const last = open.reduce((a, b) => (b.window.until > a.window.until ? b : a));
  if (last.window.used) return { state: 'open', until: last.window.until };
  const rule = tvRuleOf(deps.policy, tv, input);
  // With no rule that locks the TV there was no trial to end: it counts from the purchase.
  const trialEnds = rule === null || !rule.lock ? 0 : lockFromAt(tv, rule.from) + (tv.noTrial ? 0 : (deps.policy?.trialDays ?? 0)) * RULE_DAY_MS;
  return { state: 'open', until: last.window.until, usedFrom: Math.max(trialEnds, last.row.at.getTime()) };
}

/**
 * The token's `receipt` (legal run Task 10 step 3): the copy of the latest paid licence this TV may
 * ask the money back for (`paidLicencesOf`), which its Licence page shows as a QR. None while no
 * company sells, or without the mail's secret to sign it with.
 */
function receiptOfPaid(deps: LicenceDeps, paid: readonly PaidLicence[]): string | null {
  const last = paid[paid.length - 1];
  if (last === undefined) return null;
  const of: ReceiptOf = last.receiptId.startsWith('o') ? { order: last.receiptId } : { licence: BigInt(last.receiptId) };
  return receiptTokenFor(of, { mail: deps.mail ?? mailSetup, company: () => saleCompany() });
}

/**
 * `POST /v1/licence/refund-request`: the TV's buyer changed their mind. Keeps one `refund_asked` issue for
 * each paid licence this TV may ask for whose days aren't over (the panel lists them; a person pays
 * the money back, which ends the licence), then answers the TV's token, whose `refund` says `asked`.
 * Asking again adds nothing. 409 `conflict` with no paid licence of this TV's, `none_here` where the
 * country of the purchase gives no refund for a change of mind, `too_late` once its days are over. A
 * blocked TV may ask too: what it paid is still its buyer's.
 */
export async function askRefund(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'refund');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, licenceRefundRequestSchema);
  if (!body.ok) return body.response;
  const tvIdHash = await knownTv(deps, body.value);
  if (tvIdHash instanceof Response) return tvIdHash;
  const now = deps.now();
  const client = deps.db();
  const seat = await client.seat.findUnique({ where: { tvIdHash }, select: { householdId: true } });
  const paid = await paidLicencesOf(client, tvIdHash, seat?.householdId ?? null);
  if (paid.length === 0) return apiError(409, 'conflict', TV_CORS);
  const ruled = paid.flatMap((row) => {
    const window = refundWindow(row);
    return window === null ? [] : [{ row, window }];
  });
  if (ruled.length === 0) return apiError(409, 'none_here', TV_CORS);
  const open = ruled.filter(({ window }) => window.until > now);
  if (open.length === 0) return apiError(409, 'too_late', TV_CORS);
  for (const { row } of open) {
    await paymentIssue(deps, 'refund_asked', row.store, row.refHash, { householdId: row.householdId, tvIdHash, price: paidPrice(row.amount, row.currency) }, now);
  }
  const tv = await client.trial.findUniqueOrThrow({ where: { tvIdHash }, select: KNOWN_TV_FIELDS });
  return json(await tokenFor(deps, tv, ruleInput(request, body.value), now), 200, TV_CORS);
}

/**
 * How long a TV's country is kept after its last check from there (RELAY step 94c2; the privacy
 * text promises it since 94c6: `RETENTION_DAYS.country`): the TV's next check deletes its older
 * ones, and the daily job (`sweepTvCountries`) those of a TV that checks no more.
 */
export const TV_COUNTRY_KEEP_MS = RETENTION_DAYS.country * RULE_DAY_MS;

/**
 * The daily job's part (step 94c6): deletes at most `max` countries, of any TV, not seen for
 * `TV_COUNTRY_KEEP_MS`, so a TV that stopped checking keeps no country past the privacy text's
 * days either. Answers how many it deleted.
 */
export async function sweepTvCountries(client: PrismaClient, now: number, max: number): Promise<number> {
  const stale = new Date(now - TV_COUNTRY_KEEP_MS);
  return client.$executeRaw`
    DELETE FROM "TvCountry" WHERE ("tvIdHash", "country") IN (
      SELECT "tvIdHash", "country" FROM "TvCountry" WHERE "lastSeen" < ${stale}::timestamp(3) ORDER BY "lastSeen", "tvIdHash", "country" LIMIT ${max}
    )`;
}

/**
 * What a check records about its TV (RELAY step 94c2, docs/design/admin-panel.md "### 3. TVs,
 * countries, blocking and abuse"), in one statement (each is a round trip to Neon):
 * - its last check and app version, always;
 * - the geo header's country, as `Trial.country` and one more check in `TvCountry`, only when the
 *   header has one: a country is never guessed;
 * - the store's country (`storeCountry`) when the request names one;
 * - `vpnSeenAt` when the request's address (`clientIp`: on Vercel its edge writes
 *   `x-forwarded-for`, replacing what the caller sent) is in the VPN and data-centre list. The
 *   address is read here, in memory, and never stored or logged: only that date is kept;
 * - and it deletes the TV's countries not seen for `TV_COUNTRY_KEEP_MS`, except the one it counts
 *   now (one statement must not change a row twice).
 */
async function recordCheck(client: PrismaClient, tvIdHash: string, request: Request, body: { readonly appVersion: string; readonly storeCountry?: string | undefined }, now: number): Promise<void> {
  const at = new Date(now);
  const country = requestCountry(request.headers);
  const store = body.storeCountry ?? null;
  const vpn = isListedAddress(clientIp(request.headers));
  const stale = new Date(now - TV_COUNTRY_KEEP_MS);
  await client.$executeRaw`
    WITH tv AS (
      UPDATE "Trial" SET "lastCheckAt" = ${at}::timestamp(3), "lastAppVersion" = ${body.appVersion}::text,
        "country" = COALESCE(${country}::text, "country"),
        "storeCountry" = COALESCE(${store}::text, "storeCountry"),
        "vpnSeenAt" = CASE WHEN ${vpn}::boolean THEN ${at}::timestamp(3) ELSE "vpnSeenAt" END
      WHERE "tvIdHash" = ${tvIdHash}
      RETURNING "tvIdHash"
    ), seen AS (
      INSERT INTO "TvCountry" ("tvIdHash", "country", "firstSeen", "lastSeen", "checks")
      SELECT "tvIdHash", ${country}::text, ${at}::timestamp(3), ${at}::timestamp(3), 1 FROM tv WHERE ${country}::text IS NOT NULL
      ON CONFLICT ("tvIdHash", "country") DO UPDATE SET "lastSeen" = EXCLUDED."lastSeen", "checks" = "TvCountry"."checks" + 1
    )
    DELETE FROM "TvCountry" WHERE "tvIdHash" = ${tvIdHash} AND "lastSeen" < ${stale}::timestamp(3)
      AND (${country}::text IS NULL OR "country" <> ${country}::text)`;
}

/**
 * `POST /v1/licence/check`: registers the TV at its first check, records the check
 * (`recordCheck`) and what the TV agreed to (`recordAgreements`), then answers its token. A TV we don't know yet, whose store says a country where
 * Lablo isn't offered, gets a 403 (`not_offered`) and no row; one we know goes on as before.
 */
export async function checkLicence(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'check');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, licenceCheckRequestSchema);
  if (!body.ok) return body.response;
  const now = deps.now();
  if (!offeredIn(deps.offer, body.value.storeCountry) && (await deps.db().trial.count({ where: { tvIdHash: tokenHash(body.value.tvId)! } })) === 0) return apiError(403, 'not_offered', TV_CORS);
  const tv = await claimTv(deps, request, body.value, now);
  if (tv instanceof Response) return tv;
  await recordCheck(deps.db(), tv.tvIdHash, request, body.value, now);
  await recordAgreements(deps.db(), tv.tvIdHash, body.value, requestCountry(request.headers), now);
  return json(await tokenFor(deps, tv, ruleInput(request, body.value), now), 200, TV_CORS);
}

/** True for Postgres's unique violation (`23505`), however the driver adapter wraps it. */
export function uniqueViolation(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; typeof e === 'object' && e !== null && depth < 5; depth++) {
    const fields = e as { code?: unknown; kind?: unknown; originalCode?: unknown; meta?: { code?: unknown; driverAdapterError?: unknown }; cause?: unknown };
    if (fields.code === '23505' || fields.originalCode === '23505' || fields.kind === 'UniqueConstraintViolation' || fields.meta?.code === '23505') return true;
    e = fields.cause ?? fields.meta?.driverAdapterError;
  }
  return false;
}

/**
 * Uses voucher `codeHash` for TV `tvIdHash`, in one statement: its count goes up while it is
 * under its limit and this TV has no licence from it yet, and the licence is written from it
 * (owned by the TV's household if it has a seat, else by the TV). Nothing written: this TV's use
 * exists already (`given`), or the voucher is unknown or used up. A `lock` voucher instead ends
 * the TV's trial (`ended`, with the lock-on date it wrote and the trial's country the row keeps).
 * **A website code locked to a country** (its order's `lockedTo`, step 90e) is `elsewhere`, with
 * nothing written, for a TV whose licence country (`where`) is another or unknown, unless this TV
 * holds its licence already (`given`).
 * **A code past its redeem-by date** (step 94d1) is `expired`, with nothing written, unless this TV
 * holds its licence already (`given`, as for `lockedTo`); a `lock` code past it is always `expired`.
 * Both statements check the date too, so a redeem racing the date's end can't pass it. Every use
 * sets the voucher's `lastUsedAt`.
 */
async function useVoucher(
  client: PrismaClient,
  tvIdHash: string,
  codeHash: string,
  now: number,
  country: string | null,
  where: string | null,
): Promise<'given' | { readonly ended: Date; readonly country: string | null } | 'unknown' | 'used' | 'elsewhere' | 'expired' | 'stopped'> {
  const found = await client.voucher.findUnique({ where: { codeHash }, select: { kind: true, redeemBy: true, closedAt: true, batch: { select: { closedAt: true } } } });
  if (found === null) return 'unknown';
  // The panel closed the code or its batch (terms 9.3, legal Task 13): `stopped`, never `used`.
  const stopped = found.closedAt !== null || (found.batch !== null && found.batch.closedAt !== null);
  const expired = found.redeemBy !== null && now >= found.redeemBy.getTime();
  if (found.kind === 'lock') return stopped ? 'stopped' : expired ? 'expired' : endTrial(client, tvIdHash, codeHash, now, country);
  const receiptHash = voucherReceiptHash(codeHash, tvIdHash);
  if (stopped) return (await client.licence.count({ where: { store: 'voucher', receiptHash } })) > 0 ? 'given' : 'stopped';
  if (expired) return (await client.licence.count({ where: { store: 'voucher', receiptHash } })) > 0 ? 'given' : 'expired';
  // An order's `lockedTo` is written with it and never changes, so reading it apart is safe.
  const order = await client.webOrder.findUnique({ where: { codeHash }, select: { lockedTo: true } });
  if (order !== null && order.lockedTo !== null && order.lockedTo !== where) {
    return (await client.licence.count({ where: { store: 'voucher', receiptHash } })) > 0 ? 'given' : 'elsewhere';
  }
  const at = new Date(now);
  const passEnd = new Date(now + LICENCE_PASS_MS);
  try {
    // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
    const rows = await client.$queryRaw<{ id: bigint }[]>`
      WITH used AS (
        UPDATE "Voucher" SET "uses" = "uses" + 1, "lastUsedAt" = ${at}::timestamp(3)
        WHERE "codeHash" = ${codeHash} AND "uses" < "maxUses"
          AND ("redeemBy" IS NULL OR "redeemBy" > ${at}::timestamp(3))
          AND NOT EXISTS (SELECT 1 FROM "Licence" WHERE "store" = 'voucher' AND "receiptHash" = ${receiptHash})
        RETURNING "codeHash", "kind"
      ), seated AS (
        SELECT "householdId" FROM "Seat" WHERE "tvIdHash" = ${tvIdHash}
      )
      INSERT INTO "Licence" ("householdId", "tvIdHash", "kind", "until", "store", "receiptHash", "voucherHash", "coveredTvIdHash", "createdAt", "termsVersion", "agreedAt")
      SELECT (SELECT "householdId" FROM seated),
             CASE WHEN EXISTS (SELECT 1 FROM seated) THEN NULL ELSE ${tvIdHash} END,
             used."kind",
             CASE WHEN used."kind" = 'pass' THEN ${passEnd}::timestamp(3) ELSE NULL END,
             'voucher', ${receiptHash}, used."codeHash", ${tvIdHash}, ${at}::timestamp(3), bought."termsVersion", bought."agreedAt"
      FROM used LEFT JOIN "WebOrder" AS bought ON bought."codeHash" = used."codeHash"
      RETURNING "id"`;
    if (rows.length > 0) return 'given';
  } catch (error) {
    // The same TV redeeming twice at once: the other statement wrote this receipt first.
    if (!uniqueViolation(error)) throw error;
  }
  return (await client.licence.count({ where: { store: 'voucher', receiptHash } })) > 0 ? 'given' : 'used';
}

/**
 * A `lock` voucher (a reviewer's, step 71d), in one statement: its count goes up while it is
 * under its limit, and the TV's lock-on date moves back by the config's largest `trialDays`, so
 * its trial is over wherever a rule locks (where none does, it stays `exempt`; a licence still
 * wins). No licence is written, so each redeem uses a use, the same TV's too. A first lock-on
 * date comes with `country` (the request's) as the trial's country (step 78x3); a trial that began
 * keeps its own.
 */
async function endTrial(client: PrismaClient, tvIdHash: string, codeHash: string, now: number, country: string | null): Promise<{ readonly ended: Date; readonly country: string | null } | 'used'> {
  const ended = new Date(now - LOCK_VOUCHER_BACK_MS);
  const at = new Date(now);
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  const rows = await client.$queryRaw<{ lockCountry: string | null }[]>`
    WITH used AS (
      UPDATE "Voucher" SET "uses" = "uses" + 1, "lastUsedAt" = ${at}::timestamp(3)
      WHERE "codeHash" = ${codeHash} AND "uses" < "maxUses"
        AND ("redeemBy" IS NULL OR "redeemBy" > ${at}::timestamp(3))
      RETURNING "codeHash"
    )
    UPDATE "Trial" SET "lockFrom" = ${ended}::timestamp(3),
      "lockCountry" = CASE WHEN "lockFrom" IS NULL THEN ${country}::text ELSE "lockCountry" END
    WHERE "tvIdHash" = ${tvIdHash} AND EXISTS (SELECT 1 FROM used)
    RETURNING "lockCountry"`;
  return rows.length === 0 ? 'used' : { ended, country: rows[0]!.lockCountry };
}

/**
 * The abuse watch's evidence of a refused redeem (step 94c5), each counter one statement: the TV's
 * `failedCodes` and its time, and, for a code that exists (`codeHash`; used up, or locked to another
 * country, or past its redeem-by date), the voucher's `failedTries`. A blocked TV never gets here (`claimTv` refused it first),
 * and the route's rate limit (`LICENCE_LIMITS.redeem`) bounds how fast they grow.
 */
async function countRefusedRedeem(client: PrismaClient, tvIdHash: string, codeHash: string | null, now: number): Promise<void> {
  await client.trial.update({ where: { tvIdHash }, data: { failedCodes: { increment: 1 }, failedTryAt: new Date(now) } });
  if (codeHash !== null) await client.voucher.updateMany({ where: { codeHash }, data: { failedTries: { increment: 1 } } });
}

/**
 * `POST /v1/licence/redeem`: a voucher's licence for the TV (or its household), then its token.
 * 404 for an unknown voucher, 409 for one used up (`stopped` for one the panel closed, or of a closed
 * batch, unless this TV holds its licence already), 403 (`other_country`, step 90e) for a website
 * code locked to a country other than the TV's licence country (`ruleInputOf`'s: its trial's
 * country once its trial began, else the request's), 410 (`expired`, step 94d1) for one past its
 * redeem-by date; the same TV again gets its token.
 */
export async function redeemLicence(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'redeem');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, licenceRedeemRequestSchema);
  if (!body.ok) return body.response;
  const now = deps.now();
  const tv = await claimTv(deps, request, body.value, now, {});
  if (tv === 'blocked') return blockedAnswer();
  if (tv instanceof Response) return tv;
  const input = ruleInput(request, body.value);
  const codeHash = voucherHash(body.value.code);
  const used = await useVoucher(deps.db(), tv.tvIdHash, codeHash, now, input.country, ruleInputOf(tv, input).country);
  if (used === 'unknown' || used === 'used' || used === 'elsewhere' || used === 'expired' || used === 'stopped') await countRefusedRedeem(deps.db(), tv.tvIdHash, used === 'unknown' ? null : codeHash, now);
  if (used === 'unknown') return apiError(404, 'not_found', TV_CORS);
  if (used === 'used') return apiError(409, 'conflict', TV_CORS);
  // A 409 still: an app from before reads it as a code used up.
  if (used === 'stopped') return apiError(409, 'stopped', TV_CORS);
  if (used === 'elsewhere') return apiError(403, 'other_country', TV_CORS);
  if (used === 'expired') return apiError(410, 'expired', TV_CORS);
  // A lock voucher moved the lock-on date the TV's row was read with, and may have written its country.
  const known = used === 'given' ? tv : { ...tv, lockFrom: used.ended, lockCountry: used.country };
  return json(await tokenFor(deps, known, input, now), 200, TV_CORS);
}

/** A seat's id: 16 random bytes, all another TV learns of this one. */
function newSeatId(): string {
  return toBase64Url(new Uint8Array(randomBytes(16)));
}

type Locked = { readonly householdId: string } | 'unknown' | 'unauthorized' | 'blocked' | 'replaced';

/**
 * The household's row, locked until the transaction ends; refused when unknown, for another auth,
 * or frozen (step 94c3a: read again under the lock, so a freeze can't race a join or a removal), or
 * once its licences moved to another household (`movedTo`: its code was replaced).
 */
async function lockHousehold(tx: Pick<PrismaClient, '$queryRaw'>, householdId: string, authHash: string): Promise<Locked> {
  const rows = await tx.$queryRaw<{ authHash: string; frozen: boolean; replaced: boolean }[]>`SELECT "authHash", "frozenAt" IS NOT NULL AS "frozen", "movedTo" IS NOT NULL AS "replaced" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  if (rows.length === 0) return 'unknown';
  if (!sameHash(rows[0]!.authHash, authHash)) return 'unauthorized';
  return rows[0]!.frozen ? 'blocked' : rows[0]!.replaced ? 'replaced' : { householdId };
}

/** The answer to a household refusal. */
function refusedBy(outcome: 'unknown' | 'unauthorized' | 'blocked' | 'replaced' | 'elsewhere' | 'full' | 'missing'): Response {
  if (outcome === 'blocked') return blockedAnswer();
  if (outcome === 'replaced') return apiError(410, 'replaced', TV_CORS);
  if (outcome === 'unauthorized') return apiError(401, 'unauthorized', TV_CORS);
  if (outcome === 'unknown' || outcome === 'missing') return apiError(404, 'not_found', TV_CORS);
  return apiError(409, 'conflict', TV_CORS);
}

/**
 * Seats the TV in the household (`create`: making it first if no TV has), in one transaction
 * under the household row's lock: a TV seated there gets its new label; one seated in another
 * household, or a sixth, is refused (409). The TV's own licences move to the household.
 */
async function seatIn(deps: LicenceDeps, request: Request, create: boolean): Promise<Response> {
  const refused = await limited(deps, request, 'household');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, householdSeatRequestSchema);
  if (!body.ok) return body.response;
  const { householdId, auth, label } = body.value;
  const now = deps.now();
  const tv = await claimTv(deps, request, body.value, now, { householdId });
  if (tv === 'blocked') return blockedAnswer();
  if (tv instanceof Response) return tv;
  if (create && (await deps.db().household.count({ where: { id: householdId } })) === 0) {
    const tooMany = await limited(deps, request, 'code');
    if (tooMany !== null) return tooMany;
  }
  const authHash = tokenHash(auth)!;
  const outcome = await deps.db().$transaction(async (tx) => {
    const mine = await tx.seat.findUnique({ where: { tvIdHash: tv.tvIdHash }, select: { householdId: true } });
    if (mine !== null && mine.householdId !== householdId) return 'elsewhere' as const;
    // ON CONFLICT DO NOTHING: the first TV claims the id for its auth; a second create reads it.
    if (create) await tx.household.createMany({ data: [{ id: householdId, authHash, createdAt: new Date(now) }], skipDuplicates: true });
    const locked = await lockHousehold(tx, householdId, authHash);
    if (typeof locked === 'string') return locked;
    if (mine !== null) {
      await tx.seat.update({ where: { tvIdHash: tv.tvIdHash }, data: { labelNonce: label.nonce, labelCt: label.ct } });
    } else {
      // Under the row's lock, so two joins at once can't both count four.
      if ((await tx.seat.count({ where: { householdId } })) >= LICENCE_SEATS_MAX) {
        // The abuse watch's evidence (step 94c5): a code shared with more TVs than it seats.
        await tx.household.update({ where: { id: householdId }, data: { refusedJoins: { increment: 1 }, lastRefusedJoinAt: new Date(now) } });
        return 'full' as const;
      }
      await tx.seat.create({ data: { id: newSeatId(), householdId, tvIdHash: tv.tvIdHash, labelNonce: label.nonce, labelCt: label.ct, addedAt: new Date(now), seenAt: new Date(now) } });
    }
    await tx.licence.updateMany({ where: { tvIdHash: tv.tvIdHash }, data: { householdId, tvIdHash: null } });
    return 'seated' as const;
  });
  if (outcome !== 'seated') return refusedBy(outcome);
  return json(await tokenFor(deps, tv, ruleInput(request, body.value), now), 200, TV_CORS);
}

/** `POST /v1/licence/household`: makes the household (the first TV claims its id) and seats the TV. */
export function createHousehold(deps: LicenceDeps, request: Request): Promise<Response> {
  return seatIn(deps, request, true);
}

/** `POST /v1/licence/seat`: a TV that holds the code takes a seat (at most five). */
export function joinHousehold(deps: LicenceDeps, request: Request): Promise<Response> {
  return seatIn(deps, request, false);
}

/**
 * What a Lablo code's licences cover at `now` as a check reads it (decision 20): the code's TVs,
 * earliest added first, those of them that are blocked, and `codeCover` over every unrefunded
 * licence of the code or of one of its TVs. `tokenFor` and the seat list (`seatsOf`, RELAY step
 * 96m1) read the same rows, so a seat the list shows covered is one whose own check says so.
 */
async function coverOfCode(
  client: PrismaClient,
  householdId: string,
  now: number,
): Promise<{ readonly tvs: readonly string[]; readonly blocked: ReadonlySet<string>; readonly rows: readonly (CoverRow & StopRow)[]; readonly cover: ReturnType<typeof codeCover> }> {
  const seatRows = await client.seat.findMany({ where: { householdId }, select: { tvIdHash: true, trial: { select: { blockedAt: true } } }, orderBy: [{ addedAt: 'asc' }, { id: 'asc' }] });
  const tvs = seatRows.map((seat) => seat.tvIdHash);
  const blocked = new Set(seatRows.filter((seat) => seat.trial.blockedAt !== null).map((seat) => seat.tvIdHash));
  const rows = notEnded(
    await client.licence.findMany({
      where: { refundedAt: null, OR: [{ householdId }, { tvIdHash: { in: tvs } }] },
      select: { id: true, householdId: true, tvIdHash: true, coveredTvIdHash: true, kind: true, until: true, createdAt: true, stoppedAt: true, stopEnds: true },
    }),
    now,
  );
  return { tvs, blocked, rows, cover: codeCover(tvs, householdId, rows, now, blocked) };
}

/** A licence row's stop (terms 9.3, legal Task 13): when the panel stopped its code, and its end once a TV was told. */
export type StopRow = { readonly id: bigint; readonly stoppedAt: Date | null; readonly stopEnds: Date | null };

/** The rows that still count at `now`: a stopped licence until its end (`stopEnds`), then no longer. */
export function notEnded<T extends StopRow>(rows: readonly T[], now: number): T[] {
  return rows.filter((row) => row.stopEnds === null || row.stopEnds.getTime() > now);
}

/**
 * When this TV's licence ends because the panel stopped the code that gave it (terms 9.3), or
 * null: `rows` count at `now` (`notEnded`) and cover it, and `covers` says whether the rows that
 * aren't stopped would cover it alone. When they would, the TV loses nothing and isn't told.
 * Otherwise this check tells it: each stopped row without an end gets one now, `STOP_NOTICE_DAYS`
 * from now (a row another check ended first keeps its own), and the licence ends at the latest of
 * the stopped rows' ends.
 */
export async function stoppingOf<T extends StopRow>(client: PrismaClient, rows: readonly T[], covers: (kept: readonly T[]) => boolean, now: number): Promise<number | null> {
  const stopped = rows.filter((row) => row.stoppedAt !== null);
  if (stopped.length === 0 || covers(rows.filter((row) => row.stoppedAt === null))) return null;
  const ends = now + STOP_NOTICE_DAYS * DAY_MS;
  const fresh = stopped.filter((row) => row.stopEnds === null).map((row) => row.id);
  if (fresh.length > 0) await client.licence.updateMany({ where: { id: { in: fresh }, stopEnds: null }, data: { stopEnds: new Date(ends) } });
  return Math.max(...stopped.map((row) => row.stopEnds?.getTime() ?? ends));
}

/**
 * The household's seats in the order they came (then by id, byte by byte), the caller's marked,
 * and whether a licence covers each at `now` (`covered`, step 96m1: what its own check would say;
 * never a blocked TV, nor any TV of a frozen household, whose checks answer `blocked`).
 */
async function seatsOf(client: PrismaClient, householdId: string, caller: string, now: number): Promise<Seat[]> {
  const rows = await client.$queryRaw<{ id: string; tvIdHash: string; labelNonce: string; labelCt: string; addedAt: Date; seenAt: Date }[]>`
    SELECT "id", "tvIdHash", "labelNonce", "labelCt", "addedAt", "seenAt" FROM "Seat"
    WHERE "householdId" = ${householdId}
    ORDER BY "addedAt", "id" COLLATE "C"
    LIMIT ${LICENCE_SEATS_MAX}`;
  const household = await client.household.findUnique({ where: { id: householdId }, select: { frozenAt: true } });
  const { blocked, cover } = await coverOfCode(client, householdId, now);
  const frozen = household === null || household.frozenAt !== null;
  return rows.map((row) => ({
    seat: row.id,
    label: { nonce: row.labelNonce, ct: row.labelCt },
    addedAt: row.addedAt.getTime(),
    seenAt: row.seenAt.getTime(),
    self: row.tvIdHash === caller,
    covered: !frozen && !blocked.has(row.tvIdHash) && cover.covers.has(row.tvIdHash),
  }));
}

/**
 * `POST /v1/licence/seats`: the household's TVs, to a TV that holds its code (seated or not, so a
 * new TV can free a dead TV's seat). 401 for an unknown TV or another auth, 404 for no household.
 */
export async function listSeats(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'seats');
  if (refused !== null) return refused;
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, seatListRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const tvIdHash = await knownTv(deps, body.value);
  if (tvIdHash instanceof Response) return tvIdHash;
  const client = deps.db();
  const row = await client.household.findUnique({ where: { id: body.value.householdId }, select: { authHash: true } });
  if (row === null) return refusedBy('unknown');
  if (!sameHash(row.authHash, tokenHash(body.value.auth)!)) return refusedBy('unauthorized');
  return json({ seats: await seatsOf(client, body.value.householdId, tvIdHash, deps.now()) }, 200, TV_CORS);
}

/**
 * A household's removals (step 78x4): at most `limit` in any `windowMs`, so a Lablo code shared
 * online can't rotate strangers through its five seats (joins need no cap: a household never has
 * more than five seats, so its joins are at most five plus its removals). Counted on
 * `seat/remove`, the caller's own seat too; support's `seat-remove` doesn't count, and its
 * `removals-reset` forgets them.
 */
export const SEAT_REMOVALS: { readonly limit: number; readonly windowMs: number } = { limit: SEAT_REMOVALS_MAX, windowMs: SEAT_REMOVALS_DAYS * RULE_DAY_MS };

/**
 * The removal times that still count at `now` (under `SEAT_REMOVALS.windowMs` old, oldest
 * first), and when one more removal is allowed: `null` while fewer than the limit count. A
 * removal exactly a window old no longer counts.
 */
export function seatRemovalsAt(times: readonly Date[], now: number): { readonly counted: Date[]; readonly until: number | null } {
  const counted = times.filter((at) => at.getTime() > now - SEAT_REMOVALS.windowMs).sort((a, b) => a.getTime() - b.getTime());
  const over = counted.length - SEAT_REMOVALS.limit;
  return { counted, until: over < 0 ? null : counted[over]!.getTime() + SEAT_REMOVALS.windowMs };
}

/**
 * `POST /v1/licence/seat/remove`: frees a seat of the household (any, the caller's own too) and
 * answers the list. The removed TV keeps its row, the household its licences; an empty household
 * stays, for the code to join again. Past `SEAT_REMOVALS`, refused (409, with `until`), writing
 * nothing; a seat that isn't there (404) counts nothing.
 */
export async function removeSeat(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'household');
  if (refused !== null) return refused;
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, seatRemoveRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const tvIdHash = await knownTv(deps, body.value);
  if (tvIdHash instanceof Response) return tvIdHash;
  const { householdId, seat } = body.value;
  const now = deps.now();
  const client = deps.db();
  // Step 94c3a: a blocked TV, or one seated in a frozen household; the household named here is
  // read under its lock, after its auth (`lockHousehold`).
  if (await refusalOf(client, tvIdHash)) return blockedAnswer();
  const outcome = await client.$transaction(async (tx) => {
    const locked = await lockHousehold(tx, householdId, tokenHash(body.value.auth)!);
    if (typeof locked === 'string') return locked;
    // Under the row's lock, so two removals at once can't both count four.
    const { seatRemovals } = await tx.household.findUniqueOrThrow({ where: { id: householdId }, select: { seatRemovals: true } });
    const { counted, until } = seatRemovalsAt(seatRemovals, now);
    if (until !== null) return { until };
    const gone = await tx.seat.deleteMany({ where: { id: seat, householdId } });
    if (gone.count === 0) return 'missing' as const;
    await tx.household.update({ where: { id: householdId }, data: { seatRemovals: { set: [...counted, new Date(now)] } } });
    return 'removed' as const;
  });
  if (typeof outcome === 'object') return json({ error: 'conflict', until: outcome.until } satisfies SeatRemoveRefusal, 409, TV_CORS);
  if (outcome !== 'removed') return refusedBy(outcome);
  return json({ seats: await seatsOf(client, householdId, tvIdHash, now) }, 200, TV_CORS);
}

/**
 * `POST /v1/licence/purchase` (step 71c1): a licence for the household the request proves, then
 * the TV's token. The fake store takes its receipt as it comes (refused in production). Samsung's
 * invoice must be in the household's purchase list (its `CustomID`), not cancelled, and of the
 * product asked for; it is verified, the licence written, then applied if Samsung lists it
 * unapplied (a failed apply answers 503 and keeps the licence, so the TV's retry applies it).
 * 404 for an unknown household or invoice, 401 for another `auth`, 409 for an invoice that can't
 * count or a receipt another household holds. The licence is the household's: a TV not seated
 * there sees it in its token once it joins.
 */
export async function purchaseLicence(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'purchase');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, purchaseRequestSchema);
  if (!body.ok) return body.response;
  const { householdId, auth, country, store, product, receipt } = body.value;
  if (deps.production && store === 'fake') return apiError(400, 'bad_request', TV_CORS);
  // Before anything is written: a Samsung purchase while its env is unset answers 503.
  const samsung = store === 'samsung' ? deps.samsung() : null;
  const now = deps.now();
  const tv = await claimTv(deps, request, body.value, now, { householdId });
  if (tv instanceof Response) return tv;
  const client = deps.db();
  const home = await client.household.findUnique({ where: { id: householdId }, select: { authHash: true, movedTo: true } });
  if (home === null) return refusedBy('unknown');
  if (!sameHash(home.authHash, tokenHash(auth)!)) return refusedBy('unauthorized');
  // Paid on a code that was replaced meanwhile: the licence goes where the household's others went.
  const ownerId = home.movedTo ?? householdId;

  let unapplied = false;
  // Step 94e4 (review line 8): Samsung's price for the invoice (before promotions), when it reads.
  let price: PaidPrice | null = null;
  if (samsung !== null) {
    const invoice = await samsung.findInvoice(householdId, country, receipt);
    if (invoice === null) return apiError(404, 'not_found', TV_CORS);
    if (invoice.cancelled || productOfStoreId(invoice.itemId) !== product) return apiError(409, 'conflict', TV_CORS);
    await samsung.verify(householdId, country, receipt);
    unapplied = !invoice.applied;
    price = invoice.price;
  }
  const receiptHash = storeRefHash(receipt);
  // Step 94c3a: paid, then refused. The invoice is real (verified), so it is kept as an issue for
  // the admin panel, not applied, and no licence is written.
  // `claimTv` asked about the household the TV named; the one the licence would go to counts too.
  if (tv === 'blocked' || (ownerId !== householdId && (await refusalOf(client, null, ownerId)))) {
    await paymentIssue(deps, 'blocked', store, receiptHash, { householdId: ownerId, tvIdHash: tokenHash(body.value.tvId)!, price }, now);
    return blockedAnswer();
  }
  // ON CONFLICT DO NOTHING: a retry, or two at once, keep the one row; it tells whose it is. The
  // TV that bought it is the one a One covers (decision 20, Omar's Q1). No product sold ends.
  // The purchase country is Samsung's store country, whose list held the invoice (step 98c2): its
  // price is that country's, and the daily re-read asks for the same list. Else the request's geo
  // country (step 94e4).
  const paid = { ...(price ?? NO_PRICE), country: samsung === null ? requestCountry(request.headers) : country };
  const at = { createdAt: new Date(now), ...paidTerms(body.value.agreed, now) };
  const region = paid.country === requestCountry(request.headers) ? requestRegion(request.headers) : null;
  const made = await client.licence.createMany({ data: [{ householdId: ownerId, kind: product, until: null, store, receiptHash, coveredTvIdHash: tv.tvIdHash, ...at, ...paid, region }], skipDuplicates: true });
  const kept = await client.licence.findUnique({ where: { store_receiptHash: { store, receiptHash } }, select: { householdId: true } });
  if (kept?.householdId !== ownerId) return apiError(409, 'conflict', TV_CORS);
  if (samsung !== null && unapplied) await samsung.apply(householdId, country, receipt);
  // Step 94f6a: a Samsung sale's push, once (a retry or a restore wrote nothing).
  if (samsung !== null && made.count > 0) alertLater(deps, () => Promise.resolve({ kind: 'sale', product, channel: 'samsung', country: paid.country, amount: paid.amount, currency: paid.currency, usd: null }));
  return json(await tokenFor(deps, tv, ruleInput(request, body.value), now), 200, TV_CORS);
}

/**
 * `POST /v1/licence/samsung` (step 76a1): what the TV needs to read one of Samsung Checkout's lists
 * itself: the app id, the zone and the list's `CheckValue`. The product list's for the TV's country
 * to any TV the server knows; the household's purchase list's (its id as the `CustomID`, one page)
 * to a TV that proves the household. The product list is refused (403, `not_offered`) for a country
 * where Lablo isn't offered: it is the one call before Samsung's own checkout. The purchases stay
 * readable there, for what was paid before. 503 while Samsung's env is unset (before the database), 401 for
 * an unknown TV or another secret or auth, 404 for no household. Nothing is written or registered.
 */
export async function samsungList(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'store');
  if (refused !== null) return refused;
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, samsungListRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const samsung = deps.samsung();
  const tvIdHash = await knownTv(deps, body.value);
  if (tvIdHash instanceof Response) return tvIdHash;
  const ask = body.value;
  // Step 94c3a: a blocked TV, or a frozen household (after its auth), gets no shelf, so it can't
  // start a purchase.
  if (ask.list === 'products') {
    if (await refusalOf(deps.db(), tvIdHash)) return blockedAnswer();
    if (saleCompany() === null || !offeredIn(deps.offer, ask.country)) return apiError(403, 'not_offered', TV_CORS);
    // Task 10: Samsung's own checkout runs on the TV, so the last word before it is this list's.
    return agreedNow(ask.agreed) ? json(samsung.productsKey(ask.country), 200, TV_CORS) : apiError(403, 'agree_first', TV_CORS);
  }
  const home = await deps.db().household.findUnique({ where: { id: ask.householdId }, select: { authHash: true } });
  if (home === null) return refusedBy('unknown');
  if (!sameHash(home.authHash, tokenHash(ask.auth)!)) return refusedBy('unauthorized');
  if (await refusalOf(deps.db(), tvIdHash, ask.householdId)) return blockedAnswer();
  return json(samsung.purchasesKey(ask.householdId, ask.country, ask.page), 200, TV_CORS);
}

/**
 * `POST /v1/licence/payment` (decision 20, step 90b1, Omar's Q1): a TV seated in the household is
 * about to pay at Paymentwall (LG's form, or "Buy on your phone"'s QR), whose pingback names only
 * the household. The TV becomes the household's payment start (one row per household, the latest
 * start's), which the pingback reads while it is under `PAYMENT_START_MS` old: the licence it
 * writes covers that TV. 204 with no body; 401 for an unknown TV or another auth, 404 for no
 * household, 409 for a TV not seated there, and for `product: 'upgrade'` on a household that
 * holds no One or holds a Home (`upgradable`, step 90c1). 403 (`not_offered`), with nothing
 * written, where Lablo isn't offered: by the country the request comes from, and by the one the
 * TV's store last said. The purchase rate limit. Step 94e4: the start keeps the TV request's geo country (the purchase country, and the QR's price's since
 * step 98c2) and clears a QR's price.
 */
export async function startPayment(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'purchase');
  if (refused !== null) return refused;
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, paymentStartRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const tvIdHash = await knownTv(deps, body.value);
  if (tvIdHash instanceof Response) return tvIdHash;
  const { householdId, auth } = body.value;
  const client = deps.db();
  const home = await client.household.findUnique({ where: { id: householdId }, select: { authHash: true, movedTo: true } });
  if (home === null) return refusedBy('unknown');
  if (!sameHash(home.authHash, tokenHash(auth)!)) return refusedBy('unauthorized');
  if (await refusalOf(client, tvIdHash, householdId)) return blockedAnswer();
  if (home.movedTo !== null) return refusedBy('replaced');
  const seat = await client.seat.findUnique({ where: { tvIdHash }, select: { householdId: true } });
  if (seat?.householdId !== householdId) return refusedBy('elsewhere');
  // Step 90c1: the upgrade starts only for a code holding a One and no Home; nothing written.
  if (body.value.product === 'upgrade' && !(await upgradable(client, householdId))) return apiError(409, 'conflict', TV_CORS);
  const at = new Date(deps.now());
  // Step 94e4 (review line 8): the TV's geo country, where this purchase is made (a QR's order is
  // priced by it, step 98c2); a start clears an earlier QR's price, as LG's form signs none.
  const country = requestCountry(request.headers);
  const store = await client.trial.findUnique({ where: { tvIdHash }, select: { storeCountry: true } });
  if (saleCompany() === null || !offeredIn(deps.offer, country) || !offeredIn(deps.offer, store?.storeCountry)) return apiError(403, 'not_offered', TV_CORS);
  // Task 10: the box beside the pay button, on the TV (or, for a QR, the terms the TV agreed to last).
  if (!agreedNow(body.value.agreed)) return apiError(403, 'agree_first', TV_CORS);
  const { termsVersion, agreedAt } = paidTerms(body.value.agreed, at.getTime());
  const region = requestRegion(request.headers);
  // One statement, so two starts at once leave one row: the later write's.
  await client.$executeRaw`
    INSERT INTO "PaymentStart" ("householdId", "tvIdHash", "createdAt", "country", "region", "termsVersion", "agreedAt")
    VALUES (${householdId}, ${tvIdHash}, ${at}::timestamp(3), ${country}, ${region}, ${termsVersion}, ${agreedAt}::timestamp(3))
    ON CONFLICT ("householdId") DO UPDATE SET "tvIdHash" = EXCLUDED."tvIdHash", "createdAt" = EXCLUDED."createdAt",
      "country" = EXCLUDED."country", "region" = EXCLUDED."region", "termsVersion" = EXCLUDED."termsVersion", "agreedAt" = EXCLUDED."agreedAt",
      "amount" = NULL, "currency" = NULL`;
  return new Response(null, { status: 204, headers: { ...TV_CORS, 'cache-control': 'no-store' } });
}

/** A household's payment start as the pingback reads it: the TV, and the price and country (step 94e4). */
interface PaymentStartRead {
  readonly tvIdHash: string;
  readonly price: PaidPrice | null;
  readonly country: string | null;
  readonly region: string | null;
  /** What the buyer agreed to on the TV, or on the phone that its QR opened. */
  readonly termsVersion: string | null;
  readonly agreedAt: Date | null;
}

/** A household's payment start at `now` (`null`: none, or `PAYMENT_START_MS` old or more). */
async function paymentStartAt(client: PrismaClient, householdId: string, now: number): Promise<PaymentStartRead | null> {
  const start = await client.paymentStart.findUnique({ where: { householdId }, select: { tvIdHash: true, createdAt: true, amount: true, currency: true, country: true, region: true, termsVersion: true, agreedAt: true } });
  if (start === null || now - start.createdAt.getTime() >= PAYMENT_START_MS) return null;
  return { tvIdHash: start.tvIdHash, price: paidPrice(start.amount, start.currency), country: start.country, region: start.region, termsVersion: start.termsVersion, agreedAt: start.agreedAt };
}

/** The country of the household's TV that checked last, of those whose country is known (`recordCheck`); null with none. */
async function seatsCountry(client: PrismaClient, householdId: string): Promise<string | null> {
  const rows = await client.$queryRaw<{ country: string }[]>`
    SELECT t."country" AS "country" FROM "Seat" AS s JOIN "Trial" AS t ON t."tvIdHash" = s."tvIdHash"
    WHERE s."householdId" = ${householdId} AND t."country" IS NOT NULL
    ORDER BY t."lastCheckAt" DESC NULLS LAST, t."tvIdHash" LIMIT 1`;
  return rows[0]?.country ?? null;
}

/**
 * The country a household buys in (step 98c2): its TVs', never the phone's that opened its QR. Its
 * payment start's (`startPayment`: the TV that is about to pay), else the one of its TV that
 * checked last; null when neither is known, and then it has no price.
 */
export async function householdCountry(client: PrismaClient, householdId: string, now: number): Promise<string | null> {
  return (await paymentStartAt(client, householdId, now))?.country ?? (await seatsCountry(client, householdId));
}

/**
 * The payments that wait for a person, which the admin panel lists (`PaymentIssue`, CHECK
 * `PaymentIssue_kind`):
 * - no licence was written: `blocked` for a blocked TV or a frozen household (RELAY step 94c3a),
 *   `under_floor` for a Paymentwall purchase under its product's floor (step 94e2, review line 3;
 *   Paymentwall resends it), `paid_twice` for a second payment of a paid website order (step 94f3),
 *   `unknown_order` for one of a household, an order or a product the server doesn't have;
 * - `paid_late`: a website order paid after its code could still be mailed (`ORDER_LATE_MS`), so its
 *   buyer may never have seen the code;
 * - `refund_asked`: the buyer asked for the money back on a TV (`askRefund`);
 * - `samsung_cancelled`: Samsung took the payment back (the daily re-read, samsung-recheck.ts).
 */
export const PAYMENT_ISSUES = ['blocked', 'under_floor', 'paid_twice', 'unknown_order', 'paid_late', 'refund_asked', 'samsung_cancelled'] as const;
export type PaymentIssueKind = (typeof PAYMENT_ISSUES)[number];

/** Whose payment an issue is, and what was paid, as far as the store said. */
interface IssueOf {
  readonly householdId: string | null;
  readonly tvIdHash: string | null;
  readonly price: PaidPrice | null;
}

/** Keeps a payment's issue: its reference's hash only; a repeat (a restore, a resent pingback) adds nothing. */
async function paymentIssue(deps: LicenceDeps, kind: PaymentIssueKind, store: string, refHash: string, { householdId, tvIdHash, price }: IssueOf, now: number): Promise<void> {
  const made = await deps.db().paymentIssue.createMany({ data: [{ kind, store, refHash, householdId, tvIdHash, at: new Date(now), ...(price ?? NO_PRICE) }], skipDuplicates: true });
  if (made.count > 0) alertLater(deps, () => Promise.resolve({ kind: 'issue', issue: kind, store }));
}

/**
 * Pushes what happened once the answer has gone (step 94f6a): `event` runs inside `deps.later`
 * (it may read the database there; null pushes nothing), and only when `deps.alerts` is set too.
 * A failed read is logged by its kind; the push itself never rejects.
 */
function alertLater(deps: LicenceDeps, event: () => Promise<PaymentEvent | null>): void {
  const { later, alerts } = deps;
  if (later === undefined || alerts === undefined) return;
  later(async () => {
    try {
      const made = await event();
      if (made !== null) await alerts.push(made);
    } catch (error) {
      console.warn(`licence: an alert's read failed (${errorKind(error)})`);
    }
  });
}

/** A web order's sale or refund for its push, read after the answer: channel `web`. */
async function orderEvent(deps: LicenceDeps, kind: 'sale' | 'refund', orderId: string): Promise<PaymentEvent | null> {
  const order = await deps.db().webOrder.findUnique({ where: { id: orderId }, select: { kind: true, amount: true, currency: true, usd: true, country: true } });
  return order === null ? null : { kind, product: order.kind, channel: 'web', country: order.country, amount: order.amount, currency: order.currency, usd: order.usd === null ? null : order.usd.toFixed(2) };
}

/**
 * The floor check of a Paymentwall purchase (type 0) before any write (step 94e2): null when it
 * paid at least `product`'s minimum in `country`, where it was bought (`paymentFloorUsd`, step
 * 98c2), else the refusal. A failed read of the floor answers 503 (Paymentwall resends); a
 * payment under it (or with no plain amount) answers 400 as before and is kept as an
 * `under_floor` issue, unless a test.
 */
async function floorRefusal(deps: LicenceDeps, params: ReadonlyMap<string, string>, product: LicenceProduct, country: string | null, householdId: string | null): Promise<Response | null> {
  let floor: number;
  try {
    floor = await paymentFloorUsd(product, country, deps);
  } catch (error) {
    if (!(error instanceof PriceBookUnavailable) && !(error instanceof LicenceSetupError)) throw error;
    return pingbackRefused(503, 'unavailable', `floor: ${error.name}`);
  }
  if (paidAtLeast(params.get('REVENUE_PAYMENT'), floor)) return null;
  if (params.get('is_test') !== '1') await paymentIssue(deps, 'under_floor', 'paymentwall', storeRefHash(params.get('ref')!), { householdId, tvIdHash: null, price: pingbackPrice(params) }, deps.now());
  return pingbackRefused(400, 'bad_request', 'price');
}

/**
 * What a purchase pingback says was paid in the buyer's currency (step 94e4): the optional custom
 * parameters `PAID_AMOUNT` and `PAID_CURRENCY` (`PAYMENTWALL_PAID_PARAMS`), null without both.
 */
function pingbackPaidPrice(params: ReadonlyMap<string, string>): PaidPrice | null {
  return paidPrice(params.get(PAYMENTWALL_PAID_PARAMS.amount), params.get(PAYMENTWALL_PAID_PARAMS.currency));
}

/** What a pingback says was paid, for an issue: in the buyer's currency, else its US dollars. */
function pingbackPrice(params: ReadonlyMap<string, string>): PaidPrice | null {
  return pingbackPaidPrice(params) ?? paidPrice(paidUsd(params.get('REVENUE_PAYMENT')), 'USD');
}

/**
 * A pingback for something the server doesn't have (`why`: the household, the order or the
 * product): 404 when live (Paymentwall resends, and its dashboard shows it), and a payment (type 0)
 * is kept as an `unknown_order` issue, since nobody got a licence for it. `OK` with nothing written
 * for a test pingback.
 */
async function pingbackUnknown(deps: LicenceDeps, params: ReadonlyMap<string, string>, type: '0' | '2', why: string): Promise<Response> {
  if (params.get('is_test') === '1') {
    console.info(`licence: paymentwall test pingback changed nothing (${why})`);
    return pingbackOk();
  }
  if (type === '0') await paymentIssue(deps, 'unknown_order', 'paymentwall', storeRefHash(params.get('ref')!), { householdId: null, tvIdHash: null, price: pingbackPrice(params) }, deps.now());
  return pingbackRefused(404, 'not_found', why);
}

/**
 * Tells the phone when a refund left a paid upgrade with no One beside it: it counts for nothing
 * now, so its price goes back too (the panel's red list names it, with its amount).
 */
function upgradeAloneLater(deps: LicenceDeps, licence: { readonly voucherHash: string } | { readonly receiptHash: string }): void {
  alertLater(deps, async () => {
    const client = deps.db();
    const owners = await client.licence.findMany({ where: { ...licence, kind: 'one', householdId: { not: null } }, select: { householdId: true } });
    for (const { householdId } of owners) {
      const kinds = (await client.licence.findMany({ where: { householdId, refundedAt: null, kind: { in: ['one', 'upgrade'] } }, select: { kind: true, store: true } }));
      const upgrade = kinds.find((row) => row.kind === 'upgrade');
      if (upgrade !== undefined && !kinds.some((row) => row.kind === 'one')) return { kind: 'issue', issue: 'upgrade_alone', store: upgrade.store };
    }
    return null;
  });
}

/** The pingback's answer: `OK`, as plain text. Paymentwall resends anything else every 30 minutes. */
function pingbackOk(): Response {
  return new Response('OK', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

/** A pingback refused, logged by its reason only (never a value, an address, `uid` or `ref`). */
function pingbackRefused(status: number, error: ApiError, why: string): Response {
  console.warn(`licence: paymentwall refused (${why})`);
  return apiError(status, error);
}

/**
 * `GET /v1/licence/paymentwall` (step 71c2): Paymentwall's pingback. In this order, each before
 * any database work: the query (400, or 413 past its cap), the source on Vercel (401 outside
 * Paymentwall's range), the env (503 via `licenceRoute`) and the version 3 signature (401).
 *
 * - **Type 0** gives the household `uid` names (its id, or its 64 hex characters: the LG's, step
 *   75a1) the licence `goodsid` names, kept with `ref`'s hash (no end: no product ends since decision 20) and the TV
 *   of the household's payment start, if under `PAYMENT_START_MS` old (`startPayment`, step 90b1:
 *   the TV a One covers); a repeat `ref` writes nothing. **It must carry what was paid:** `REVENUE_PAYMENT` at or above the
 *   product's floor and two-thirds of its price in the household's country (`householdCountry`,
 *   step 98c2), otherwise 400 and nothing written (the price comes from the TV unsigned).
 *   **Blocked** (step 94c3a, `refusalOf`: the household is frozen, or the payment start's TV is
 *   blocked): `OK`, no licence, and a `PaymentIssue` row for the admin panel.
 *   **What was paid** (step 94e4): the licence keeps `REVENUE_PAYMENT`'s dollars, its payment
 *   start's country, and the price `PAID_AMOUNT`/`PAID_CURRENCY` give, else the start's (a QR's
 *   signed price); a purchase its refund came before takes them where its row has none.
 * - **Type 2** marks it refunded in one statement, writing it refunded if its purchase never came,
 *   so the purchase arriving later adds nothing; a second refund keeps the first date.
 * - **Any other type** answers `OK` and changes nothing.
 *   It goes by `ref` alone where its licence is here, whatever household holds it now.
 * - **An unknown household or product:** `pingbackUnknown`. A household whose code was replaced
 *   (`movedTo`) stands for the one its licences moved to.
 * - **A test purchase in production** (`is_test=1`, type 0; step 98c1) counts only while
 *   `PAYMENTWALL_TEST_UNTIL` says so (`testPaymentsOpen`); else `OK` with nothing written or read.
 *
 * No CORS header: only Paymentwall's server calls it.
 */
export async function paymentwallPingback(deps: LicenceDeps, request: Request): Promise<Response> {
  const query = pingbackQuery(request.url);
  if (!query.ok) return query.why === 'size' ? pingbackRefused(413, 'too_large', 'size') : pingbackRefused(400, 'bad_request', query.why);
  if (deps.production && !fromPaymentwall(clientIp(request.headers))) return pingbackRefused(401, 'unauthorized', 'source');
  if (!signedByPaymentwall(query.params, deps.paymentwall().secretKey)) return pingbackRefused(401, 'unauthorized', 'signature');
  const field = (name: string): string => query.params.get(name)!;

  const type = field('type');
  if (type !== '0' && type !== '2') {
    console.info(`licence: paymentwall type ${type} changed nothing`);
    return pingbackOk();
  }
  if (type === '0' && query.params.get('is_test') === '1' && deps.production && !testPaymentsOpen(deps.testUntil, deps.now())) {
    console.info('licence: paymentwall test pingback changed nothing (test purchases are closed)');
    return pingbackOk();
  }
  const product = productOfStoreId(field('goodsid'));
  const orderId = pingbackOrderId(field('uid'));
  if (orderId !== null) return orderPingback(deps, query.params, type, product, orderId, new URL(request.url).origin);
  const now = deps.now();
  const at = new Date(now);
  const receiptHash = storeRefHash(field('ref'));
  if (type === '2') {
    // By the payment first: its licence may have moved to another household since.
    const known = await refundKept(deps, receiptHash, at, field('is_test') === '1');
    if (known) return pingbackOk();
  }
  const uid = pingbackHouseholdId(field('uid'));
  if (product === null) return pingbackUnknown(deps, query.params, type, 'product');
  // A uid that can't be a household id is unknown without reading for one.
  const householdId = bytes32.safeParse(uid).success ? await heldBy(deps.db(), uid) : null;
  if (householdId === null) return pingbackUnknown(deps, query.params, type, 'household');
  const client = deps.db();
  // No product sold ends (decision 20): the rows have no `until`.
  if (type === '0') {
    // The TV that started the payment is the one a One covers (decision 20, Omar's Q1).
    const start = await paymentStartAt(client, householdId, now);
    // Where it was bought, as `householdCountry` says it, from this read of the start.
    const country = start?.country ?? (await seatsCountry(client, householdId));
    const refusal = await floorRefusal(deps, query.params, product, country, householdId);
    if (refusal !== null) return refusal;
    const coveredTvIdHash = start?.tvIdHash ?? null;
    // Step 94c3a: paid for a frozen household or from a blocked TV: answered as ever (no resends),
    // no licence, an issue for the admin panel. A refund (type 2) is still recorded below.
    if (await refusalOf(client, coveredTvIdHash, householdId)) {
      await paymentIssue(deps, 'blocked', 'paymentwall', receiptHash, { householdId, tvIdHash: coveredTvIdHash, price: pingbackPaidPrice(query.params) ?? start?.price ?? pingbackPrice(query.params) }, now);
      console.warn('licence: paymentwall payment refused (blocked): no licence, kept as a payment issue');
      return pingbackOk();
    }
    // Step 94e4 (review line 8): what was paid, as the pingback says it (else the price the QR
    // signed), its US dollars, and the household's country.
    const price = pingbackPaidPrice(query.params) ?? start?.price ?? null;
    const usd = paidUsd(query.params.get('REVENUE_PAYMENT'));
    // Step 94f2 (review line 5): a start that carries a price is the phone's QR order (LG's form
    // clears it), so the sale is the website's; else LG's. The amount can't tell them apart.
    const channel = start !== null && start.price !== null ? 'web' : 'lg';
    // A resent purchase adds nothing. One its refund came before (the refund wrote the row) takes
    // what was paid where the row has none; a ref another household holds is left alone.
    // `xmax = 0` is true for a row this statement inserted, false for one it updated (step 94f6a).
    const written = await client.$queryRaw<{ inserted: boolean }[]>`
      INSERT INTO "Licence" ("householdId", "kind", "until", "store", "receiptHash", "coveredTvIdHash", "createdAt", "amount", "currency", "usd", "country", "channel", "region", "termsVersion", "agreedAt")
      VALUES (${householdId}, ${product}, NULL, 'paymentwall', ${receiptHash}, ${coveredTvIdHash}, ${at}::timestamp(3), ${price?.amount ?? null}, ${price?.currency ?? null}, ${usd}::numeric, ${country}, ${channel}, ${start?.region ?? null}, ${start?.termsVersion ?? null}, ${start?.agreedAt ?? null}::timestamp(3))
      ON CONFLICT ("store", "receiptHash") DO UPDATE SET
        "usd" = COALESCE("Licence"."usd", EXCLUDED."usd"),
        "country" = COALESCE("Licence"."country", EXCLUDED."country"),
        "region" = CASE WHEN "Licence"."country" IS NULL THEN EXCLUDED."region" ELSE "Licence"."region" END,
        "termsVersion" = CASE WHEN "Licence"."termsVersion" IS NULL THEN EXCLUDED."termsVersion" ELSE "Licence"."termsVersion" END,
        "agreedAt" = CASE WHEN "Licence"."termsVersion" IS NULL THEN EXCLUDED."agreedAt" ELSE "Licence"."agreedAt" END,
        "channel" = COALESCE("Licence"."channel", EXCLUDED."channel"),
        "amount" = CASE WHEN "Licence"."amount" IS NULL THEN EXCLUDED."amount" ELSE "Licence"."amount" END,
        "currency" = CASE WHEN "Licence"."amount" IS NULL THEN EXCLUDED."currency" ELSE "Licence"."currency" END
      WHERE "Licence"."householdId" = EXCLUDED."householdId"
      RETURNING ("xmax" = 0) AS inserted`;
    // The sale's push, for a new row only: not a resend, nor a purchase its refund came before.
    if (written[0]?.inserted === true) {
      const sale: PaymentEvent = { kind: 'sale', product, channel, country, amount: price?.amount ?? null, currency: price?.currency ?? null, usd, test: field('is_test') === '1' };
      alertLater(deps, () => Promise.resolve(sale));
    }
  } else {
    // Its purchase never came (`refundKept` found no licence): written refunded, so the purchase
    // arriving later adds nothing. One that arrived since, or another refund, wrote the row first:
    // then it is marked as any other.
    const test = field('is_test') === '1';
    const made = await client.licence.createMany({ data: [{ householdId, kind: product, until: null, store: 'paymentwall', receiptHash, refundedAt: at, createdAt: at }], skipDuplicates: true });
    if (made.count === 0) await refundKept(deps, receiptHash, at, test);
    else alertLater(deps, () => Promise.resolve({ kind: 'refund', product, channel: null, country: null, amount: null, currency: null, usd: null, test }));
  }
  return pingbackOk();
}

/** The household `id`'s licences are in now: itself, or the one they moved to when its code was replaced; null for one the server doesn't have. */
async function heldBy(client: PrismaClient, id: string): Promise<string | null> {
  const row = await client.household.findUnique({ where: { id }, select: { movedTo: true } });
  if (row === null) return null;
  if (row.movedTo === null) return id;
  return (await client.household.count({ where: { id: row.movedTo } })) === 0 ? null : row.movedTo;
}

/**
 * Marks the licence of a Paymentwall payment refunded at `at`, found by the payment alone; a second
 * refund keeps the first date. False when the server has no licence for it.
 */
async function refundKept(deps: LicenceDeps, receiptHash: string, at: Date, test: boolean): Promise<boolean> {
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  // `fresh`: this refund set the date (a second refund keeps the first), for its push (step 94f6a).
  const refunded = await deps.db().$queryRaw<{ fresh: boolean; kind: string; amount: string | null; currency: string | null; usd: string | null; country: string | null; channel: string | null }[]>`
    UPDATE "Licence" SET "refundedAt" = COALESCE("refundedAt", ${at}::timestamp(3))
    WHERE "store" = 'paymentwall' AND "receiptHash" = ${receiptHash}
    RETURNING ("refundedAt" = ${at}::timestamp(3)) AS fresh, "kind", "amount", "currency", "usd"::text AS usd, "country", "channel"`;
  const row = refunded[0];
  if (row === undefined) return false;
  if (row.fresh) {
    alertLater(deps, () => Promise.resolve({ kind: 'refund', product: row.kind, channel: row.channel, country: row.country, amount: row.amount, currency: row.currency, usd: row.usd, test }));
    upgradeAloneLater(deps, { receiptHash });
  }
  return true;
}

/**
 * How long after its making a website order's payment is late: past this its code can't be taken for
 * shown or mailed any more (its browser and its mail keep it as long), so a payment is kept as `paid_late`
 * unless the code is still there to mail.
 */
export const ORDER_LATE_MS = 7 * DAY_MS;

/**
 * The pingback for a website order's `uid` (step 78w2; `sale.ts` makes the orders), after the
 * checks `paymentwallPingback` makes first. An unknown order, or a product other than the
 * order's, is refused as a household's (404 live, `OK` with nothing written for a test pingback).
 *
 * - **Type 0**, in one statement: the order takes this `ref`'s hash and its payment time where it
 *   has no `ref` yet, and its code's voucher is written from it (the order's kind, one use). A
 *   resent `ref` writes nothing. Another `ref` for a paid order (a second payment of one order)
 *   writes nothing and is logged: support refunds it in Paymentwall's dashboard. Then, after the
 *   answer (`deps.later`), the code mail to the address given with the order, if any (step 87b1,
 *   `deliverCodeMail`): a resent `ref` tries it again, and it goes at most once. The answer is
 *   `OK` whatever the mail does. A payment `ORDER_LATE_MS` after the order, with no code left to
 *   mail, is kept as a `paid_late` issue: support gives the buyer the code.
 * - **Type 2**, in one transaction of four statements: the order takes its refund time (and the
 *   `ref`'s hash if its payment never came) where its `ref` is none or this one; its voucher is
 *   closed; then every licence the voucher gave is refunded; then the buyer's row (its address and
 *   sealed code, step 87b1) is deleted. The voucher is closed first, so a redeem waiting on its
 *   row finds it used up; the refund is a later statement, so under READ COMMITTED it sees a
 *   redeem that committed while the close waited. A refund of another `ref` changes nothing; a
 *   refund before the payment leaves no voucher, and the late payment adds none.
 */
async function orderPingback(deps: LicenceDeps, params: ReadonlyMap<string, string>, type: '0' | '2', product: LicenceProduct | null, orderId: string, origin: string): Promise<Response> {
  const client = deps.db();
  const order = product === null ? null : await client.webOrder.findUnique({ where: { id: orderId }, select: { kind: true, country: true, createdAt: true, amount: true, currency: true } });
  const unknown = product === null ? 'product' : order === null ? 'order' : order.kind !== product ? 'product' : null;
  if (unknown !== null) return pingbackUnknown(deps, params, type, unknown);
  if (type === '0') {
    const refusal = await floorRefusal(deps, params, product!, order!.country, null);
    if (refusal !== null) return refusal;
  }

  const at = new Date(deps.now());
  const refHash = storeRefHash(params.get('ref')!);
  if (type === '0') {
    // Step 94e4: the US dollars paid (the order holds the price and country since `createOrder`).
    const usd = paidUsd(params.get('REVENUE_PAYMENT'));
    // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
    const paid = await client.$queryRaw<{ codeHash: string }[]>`
      WITH paid AS (
        UPDATE "WebOrder" SET "refHash" = ${refHash}, "paidAt" = ${at}::timestamp(3), "usd" = ${usd}::numeric
        WHERE "id" = ${orderId} AND "refHash" IS NULL
        RETURNING "codeHash", "kind", "adminSealedCode", "adminSealKeyId"
      )
      INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt", "sealedCode", "sealKeyId")
      SELECT "codeHash", "kind", 1, 0, ${at}::timestamp(3), "adminSealedCode", "adminSealKeyId" FROM paid
      RETURNING "codeHash"`;
    if (paid.length === 0) {
      const kept = await client.webOrder.findUnique({ where: { id: orderId }, select: { refHash: true } });
      if (kept !== null && kept.refHash !== refHash) {
        console.warn('licence: paymentwall order paid twice (refund the second payment in Paymentwall)');
        // The panel's red list (step 94f3, review line 12): one row per second payment.
        await paymentIssue(deps, 'paid_twice', 'paymentwall', refHash, { householdId: null, tvIdHash: null, price: pingbackPrice(params) }, at.getTime());
        return pingbackOk();
      }
      // Step 94e4 (review line 8): an order its refund came before still takes its dollars.
      if (kept !== null) await client.$executeRaw`UPDATE "WebOrder" SET "usd" = COALESCE("usd", ${usd}::numeric) WHERE "id" = ${orderId} AND "refHash" = ${refHash}`;
    } else {
      const late = at.getTime() - order!.createdAt.getTime() > ORDER_LATE_MS && (await client.buyerMail.count({ where: { orderId, sealedCode: { not: null } } })) === 0;
      if (late) await paymentIssue(deps, 'paid_late', 'paymentwall', refHash, { householdId: null, tvIdHash: null, price: paidPrice(order!.amount, order!.currency) }, at.getTime());
      // Step 94f6a: the sale's push, once (this payment made the voucher).
      alertLater(deps, () => orderEvent(deps, 'sale', orderId));
    }
    const { later, mail } = deps;
    if (later !== undefined && mail !== undefined) codeMailLater(later, { db: deps.db, mail, now: deps.now }, orderId, origin);
    return pingbackOk();
  }
  const fresh = await client.$transaction(async (tx) => {
    // `fresh`: this refund set the date (a second one keeps the first), for its push (step 94f6a).
    const closed = await tx.$queryRaw<{ codeHash: string; fresh: boolean }[]>`
      UPDATE "WebOrder" SET "refHash" = COALESCE("refHash", ${refHash}), "refundedAt" = COALESCE("refundedAt", ${at}::timestamp(3))
      WHERE "id" = ${orderId} AND ("refHash" IS NULL OR "refHash" = ${refHash})
      RETURNING "codeHash", ("refundedAt" = ${at}::timestamp(3)) AS fresh`;
    if (closed.length === 0) {
      console.info('licence: paymentwall order refund of another payment changed nothing');
      return null;
    }
    const codeHash = closed[0]!.codeHash;
    await tx.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = ${codeHash}`;
    await tx.$executeRaw`UPDATE "Licence" SET "refundedAt" = ${at}::timestamp(3) WHERE "voucherHash" = ${codeHash} AND "refundedAt" IS NULL`;
    await tx.buyerMail.deleteMany({ where: { orderId } });
    return closed[0]!.fresh ? codeHash : null;
  });
  if (fresh !== null) {
    alertLater(deps, () => orderEvent(deps, 'refund', orderId));
    upgradeAloneLater(deps, { voucherHash: fresh });
  }
  return pingbackOk();
}

/**
 * The process's dependencies: the database when asked, the services, the clock, the key, the
 * policy, the stores' setups and the mail setup. `later` is the pingback route's (`after()`).
 * The policy is the live config's (step 94f1): the newest release that passes, or the bundled file.
 */
export async function licenceDeps(): Promise<LicenceDeps> {
  const { limiter, rateSecret } = services();
  const { signer, production } = licenceSetup();
  const { policy, doc } = await liveConfig();
  // Step 94f6a: the routes that set `later` (`after()`) push their sales, refunds and issues, once
  // `LABLO_ALERT_NTFY_URL` names a topic (unset in development and the tests: no `after()` then).
  const push = alertFrom(process.env);
  const alerts = typeof push === 'string' ? {} : { alerts: new PaymentAlerts({ limiter: () => limiter, alert: push, now: Date.now }) };
  return { db, limiter, rateSecret, now: Date.now, signer, policy, offer: doc.offer, production, samsung: () => samsungCheckout(), paymentwall: () => paymentwallSetup(), testUntil: process.env[PAYMENTWALL_TEST_ENV], mail: () => mailSetup(), ...alerts };
}

/**
 * Runs a route's operation: 503 when the database, a service or the setup is missing or fails.
 * Only the error's kind reaches the log (a driver's message can name the host; no body is ever
 * logged), except a refused setup's own message, which names a variable and never a value. The
 * 503 carries `headers`: the TV's CORS, or none for Paymentwall's pingback.
 */
export async function licenceRoute(
  name: string,
  operation: (deps: LicenceDeps) => Promise<Response>,
  deps: () => LicenceDeps | Promise<LicenceDeps> = licenceDeps,
  headers: Readonly<Record<string, string>> = TV_CORS,
): Promise<Response> {
  try {
    return await operation(await deps());
  } catch (error) {
    const why = error instanceof LicenceSetupError ? `${error.name}: ${error.message}` : errorKind(error);
    console.error(`licence: ${name} failed (${why})`);
    return apiError(503, 'unavailable', headers);
  }
}
