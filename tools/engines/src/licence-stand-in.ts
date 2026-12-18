/**
 * A stand-in for apps/web's `POST /v1/licence/check` (RELAY step 71b1's route) over HTTP, in
 * memory (step 72b): the e2e's config server answers it on the origin the TV takes from `?api=`,
 * so the TV's licence worker meets a server that signs as the dev server does.
 *
 * - Until the test gives an answer (`next`), every check is 503: the TV keeps no token and counts
 *   its own trial where its config's rule locks (ADR-016 §E).
 * - An answer is a token doc's state (and its fields) for the asking TV: `tvIdHash` from the
 *   request's `tvId` (`tokenHash`, as the server), `serverNow` the stand-in's clock (or `at`: the
 *   server's time the test names, step 72d), a week's hold from then (or `holdMs`), signed with the
 *   dev licence key (`LICENCE_DEV_SEED_LABEL`), which the e2e's config lists in `tokenKeys`
 *   (`lockingLicence`).
 * - Or a status (`{status}`), answered with `{error}`.
 * - A body that isn't exactly the check's four fields, with or without its optional ones, is 400; the TV's CORS: any origin, an
 *   `OPTIONS` preflight for `content-type`.
 *
 * The test reads each request's body (`requests`): the no-plaintext check over the licence's.
 *
 * **The household's create** (`POST /v1/licence/household`, step 73a): a body that isn't exactly
 * the route's seven fields is 400; else `household` answers it as `next` answers a check (`null`:
 * 503), with one seat unless it names its seats.
 *
 * **The seats** (step 73b1), from an in-memory record of households as the server keeps them (the
 * id, the hash of `auth`, each seat's id, TV and sealed label, and when):
 * - a create that answers a token makes the household (the first `auth` claims it) and seats the TV;
 * - **the join** (`POST /v1/licence/seat`, the same seven fields): 404 for a household the stand-in
 *   doesn't know, 401 for another `auth`, 409 for a TV seated in another household or a sixth
 *   seat; else `join` answers it (`null`: `household`'s answer), the seats counted, and the TV is
 *   seated (a TV seated there already gets its new label);
 * - **the list** (`POST /v1/licence/seats`, exactly `tvId`, `secret`, `householdId`, `auth`) and
 *   **the removal** (`POST /v1/licence/seat/remove`, plus `seat`): 401 for a TV that never asked
 *   anything or another `auth`, 404 for an unknown household or seat; the seats in the order they
 *   came, `self` for the asking TV;
 * - `seat()` adds a TV the test sealed itself (another TV of the household);
 * - a check from a seated TV counts its household's seats, unless `next` names them.
 *
 * **A household's licence** (step 73c, as the server's `tokenFor`): `licensed()` gives a household
 * one (a purchase's or a voucher's; `null` takes it away, as a refund). A token answer (`next`,
 * `household`, `join`) for a TV seated there is then `licensed` with it; a TV with no seat (one
 * removed too) gets the answer as it is. No answer yet and a status stay as they are (the server
 * down).
 *
 * **A purchase and a voucher** (step 74a3, as the server's `purchaseLicence` and `redeemLicence`):
 * - **the purchase** (`POST /v1/licence/purchase`, the route's exact fields): `purchase` answers it
 *   as `household` answers a create (`null`: 503; a status: that, nothing kept); else 404 for a
 *   household the stand-in doesn't know, 401 for another `auth`, 409 for a receipt another
 *   household paid with; the household's licence (the product's kind, an upgrade as Home), once
 *   per receipt; the token for a seated TV `licensed` with it;
 * - **the voucher** (`POST /v1/licence/redeem`): `voucher()` adds one; `redeem` answers it the same
 *   way; 404 for no such voucher, 409 for one used; the voucher's licence becomes the TV's own,
 *   which its answers (and its later checks) say when its household has none. A reviewer's `lock`
 *   voucher (step 74b) is used up and keeps no licence: its answer is `redeem`'s as it is (the
 *   test says the trial is over, as the server ends it).
 *
 * **Samsung's lists' keys** (`POST /v1/licence/samsung`, step 76a3, as the server's step-76a1
 * route): the exact fields of the product list's ask or the purchase list's (else 400); `samsung`
 * set to a status answers it (the server's env unset: 503); 401 for a TV that never asked
 * anything (the ask doesn't make it known) or another `auth`, 404 for a household it doesn't know;
 * else the app id, the zone and the list's `CheckValue`, made with the stand-in's own made-up key
 * (`STAND_IN_SAMSUNG`) by Samsung's formula (`samsungCheckValue`), so a test recomputes it.
 *
 * **The payment start** (`POST /v1/licence/payment`, the route's exact fields, else 400): `payment`
 * set answers it (a status and its `error`, as the server's 403 `not_offered`); 401 for a TV that
 * never asked anything or another `auth`, 404 for a household it doesn't know, 409 for a TV with no
 * seat there; else 204. The TV pays only after that yes.
 *
 * **The money asked back** (`POST /v1/licence/refund-request`, the check's four fields, else 400):
 * `refund` answers it as `next` answers a check (`null`: 503; a status: that), 401 for a TV that
 * never asked anything. Any token answer may name its `refund` (protocol's `tokenRefundSchema`),
 * which only a `licensed` token then carries, as the server's.
 *
 * **A replaced code** (`replaced()`, as the panel's move): the old household's TVs lose their
 * seats, its licence goes to the new household, and a create, a join, a removal and a payment start
 * that name it are 410 `replaced`.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { sha256, signKeyPairFromSeed, signLicenceToken, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import type { BlockReason, CodeLicence, SealedLabel, TokenRefund } from '@lablo/protocol/licence';
import { LICENCE_DEV_SEED_LABEL, LICENCE_SEATS_MAX, SEAT_REMOVALS_DAYS, SEAT_REMOVALS_MAX, householdSeatRequestSchema, licenceCheckRequestSchema, licenceRedeemRequestSchema, licenceRefundRequestSchema, paymentStartRequestSchema, purchaseRequestSchema, samsungListRequestSchema, seatListRequestSchema, seatRemoveRequestSchema } from '@lablo/protocol/licence';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { StandInAnswer } from './pair-stand-in';

/** The check's route. */
export const LICENCE_CHECK_PATH = '/v1/licence/check';
/** The household's create (step 73a). */
export const LICENCE_HOUSEHOLD_PATH = '/v1/licence/household';
/** The join, the seat list and the removal (step 73b1). */
export const LICENCE_SEAT_PATH = '/v1/licence/seat';
export const LICENCE_SEATS_PATH = '/v1/licence/seats';
export const LICENCE_SEAT_REMOVE_PATH = '/v1/licence/seat/remove';
/** A store's purchase and a voucher (step 74a3). */
export const LICENCE_PURCHASE_PATH = '/v1/licence/purchase';
export const LICENCE_REDEEM_PATH = '/v1/licence/redeem';
/** Samsung's lists' keys (step 76a3). */
export const LICENCE_SAMSUNG_PATH = '/v1/licence/samsung';
/** This TV is about to pay at Paymentwall. */
export const LICENCE_PAYMENT_PATH = '/v1/licence/payment';
/** The money asked back. */
export const LICENCE_REFUND_PATH = '/v1/licence/refund-request';
const PATHS = [LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_SEAT_PATH, LICENCE_SEATS_PATH, LICENCE_SEAT_REMOVE_PATH, LICENCE_PURCHASE_PATH, LICENCE_REDEEM_PATH, LICENCE_SAMSUNG_PATH, LICENCE_PAYMENT_PATH, LICENCE_REFUND_PATH];

/** The stand-in's Samsung setup (step 76a3): made up, never a real DPI key or app. */
export const STAND_IN_SAMSUNG = { key: 'stand-in-dpi-key-76a3', appId: '3201911000001', zone: 'DEV' } as const;

/** A `CheckValue` as Samsung makes one: Base64 of HMAC-SHA256 under the key's text over `fields` joined with nothing between. */
export function samsungCheckValue(key: string, fields: readonly (string | number)[]): string {
  return createHmac('sha256', Buffer.from(key, 'utf8')).update(fields.join(''), 'utf8').digest('base64');
}

const DAY_MS = 86_400_000;
/** A token holds a week (the server's, ADR-016 §D). */
const HOLD_MS = 7 * DAY_MS;

const DEV_KEYS = signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL)));

/** The dev licence key's public half (base64url): what a config lists in `tokenKeys` for the dev server's tokens. */
export function devLicenceTokenKey(): string {
  return toBase64Url(DEV_KEYS.publicKey);
}

/** A config's `licence` block that locks every TV from `from`, with `trialDays` and `graceDays`, trusting the dev licence key. */
export function lockingLicence(trialDays: number, from: number, graceDays = 7): Record<string, unknown> {
  return { rules: [{ id: 'e2e-lock', match: {}, lock: true, from }], trialDays, graceDays, tokenKeys: [devLicenceTokenKey()] };
}

/**
 * A config's `licence.web` (RELAY step 78w4b2b): one rule for every TV, the website's QR on the Buy
 * screen `on` or off. This is where the dev rule lives: in the tests' own signed configs (the e2e
 * config server's, the API front's), never in the committed config/config.json, which step 34
 * signs with the production key (runbook config.md).
 */
export function webEveryTv(on: boolean): Record<string, unknown>[] {
  return [{ id: 'e2e-web', match: {}, on }];
}

/**
 * A token's own fields: its seats, its hold, and the server's time it is signed at (`at`, default
 * the stand-in's clock): a token signed days ago, or a server whose clock agrees with a TV's clock
 * a test has set on (step 72d).
 */
interface StandInToken {
  readonly seats?: number;
  readonly holdMs?: number;
  readonly at?: number;
  /** What the TV's Lablo code holds (the token's `codeLicence`, step 90b3), sent as given; none by default. */
  readonly codeLicence?: CodeLicence;
  /** A `locked` token's `blocked` (step 94c4): the panel blocked this TV or froze its household. */
  readonly blocked?: true;
  /** A blocked token's `why` (legal Task 13), sent beside `blocked` only. */
  readonly why?: BlockReason;
  /** The money back, on the token when it is `licensed` (the test's, or its household's licence). */
  readonly refund?: TokenRefund;
  /** A `licensed` token's `stopping` (terms 9.3, legal Task 13): the licence came from a stopped code and ends then. */
  readonly stopping?: number;
  /** The token's `warn` (terms 20.3, legal Task 13), in any state: a warning with its reason, until its date. */
  readonly warn?: { readonly why: BlockReason; readonly until: number };
}

/** What the next checks get: a token's state, or a status. */
export type LicenceStandInNext =
  | (StandInToken & { readonly state: 'trial'; readonly trialEnds: number })
  | (StandInToken & { readonly state: 'licensed'; readonly licence: StandInLicence })
  | (StandInToken & { readonly state: 'locked' | 'exempt' })
  | { readonly status: number };

/** A request the stand-in answered: its route, its parsed body (or the text), and the status. */
export interface LicenceStandInRequest {
  readonly path: string;
  readonly body: unknown;
  readonly status: number;
}

const TV_CORS: Readonly<Record<string, string>> = { 'access-control-allow-origin': '*' };
const PREFLIGHT: Readonly<Record<string, string>> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '600',
};

function json(status: number, text: string): StandInAnswer {
  return { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...TV_CORS }, body: text };
}

/** Whether `url` (a request's path and query) is one of the licence's routes the stand-in answers. */
export function licencePath(url: string): boolean {
  return PATHS.indexOf(url.split('?')[0]!) !== -1;
}

/** A seat as the stand-in keeps it (step 73b1). */
export interface StandInSeat {
  readonly seat: string;
  /** The TV's `tvId` (`null`: a TV the test added). */
  readonly tvId: string | null;
  label: SealedLabel;
  readonly addedAt: number;
  seenAt: number;
}

/**
 * A household's licence (step 73c; decision 20): a pass until a time (a voucher's), a One or a
 * Home. The stand-in gives the household's licence to each of its TVs: it doesn't count which TVs
 * a One covers (the server's `codeCover` does, proven in apps/web's tests).
 */
export type StandInLicence = { readonly kind: 'pass'; readonly until: number } | { readonly kind: 'one' } | { readonly kind: 'home' };

/** A household as the stand-in keeps it: its `auth`'s hash, its seats in the order they came, and its licence. */
export interface StandInHousehold {
  readonly authHash: string;
  readonly seats: StandInSeat[];
  /** What its seated TVs are licensed by (step 73c; `null`: nothing). */
  licence: StandInLicence | null;
  /** Its removals' times, the last `SEAT_REMOVALS_DAYS` days' (step 78x4, as the server's `Household.seatRemovals`). */
  readonly removals: number[];
  /** Its licences moved to another household: its code is replaced. */
  replaced?: true;
}

/** What a replaced code's household answers. */
const REPLACED: [number, string] = [410, '{"error":"replaced"}'];

const FOUR_FIELDS = 'auth,householdId,secret,tvId';
const SEVEN_FIELDS = 'appVersion,auth,householdId,label,platform,secret,tvId';
const PURCHASE_FIELDS = 'appVersion,auth,country,householdId,platform,product,receipt,secret,store,tvId';
const REDEEM_FIELDS = 'appVersion,code,platform,secret,tvId';
/** The payment start that names the upgrade (without: `FOUR_FIELDS`). */
const PAYMENT_UPGRADE_FIELDS = 'auth,householdId,product,secret,tvId';
const SAMSUNG_PRODUCTS_FIELDS = 'country,list,secret,tvId';
const SAMSUNG_PURCHASES_FIELDS = 'auth,country,householdId,list,page,secret,tvId';

function keysOf(parsed: unknown): string {
  return typeof parsed === 'object' && parsed !== null ? Object.keys(parsed).sort().join(',') : '';
}

/**
 * The keys of a request that answers a token (a check, a create or a join, a purchase, a voucher),
 * without its optional `trial` (step 78x1b: a TV with no free trial sends `"trial":false`; the
 * schema checks it is a boolean). The stand-in answers what the test gives either way: the test
 * reads the flag in `requests`.
 */
/**
 * `keys` without the optional `agreed` (legal Task 10): the box beside the pay button, which a
 * payment start, a store's purchase and Samsung's product list may carry.
 */
function withoutAgreed(keys: string): string {
  return keys
    .split(',')
    .filter((key) => key !== 'agreed')
    .join(',');
}

function appKeysOf(parsed: unknown): string {
  return typeof parsed === 'object' && parsed !== null
    ? Object.keys(parsed)
        .filter((key) => key !== 'trial')
        .sort()
        .join(',')
    : '';
}

/**
 * A check's: `appKeysOf`, without what only a check may bring (`licenceCheckRequestSchema`): the
 * country of the TV's store, and what the TV agreed to (the test reads them in `requests`).
 */
function checkKeysOf(parsed: unknown): string {
  return appKeysOf(parsed)
    .split(',')
    .filter((key) => key !== 'storeCountry' && key !== 'agreed' && key !== 'abroad')
    .join(',');
}

export class LicenceStandIn {
  /** What the next checks get (`null`: 503). */
  next: LicenceStandInNext | null = null;
  /** What the next creates get (`null`: 503); one seat unless it names its seats (step 73a). */
  household: LicenceStandInNext | null = null;
  /** What the next joins get (`null`: `household`'s answer); the seats counted unless it names them (step 73b1). */
  join: LicenceStandInNext | null = null;
  /** What the next purchases get (`null`: 503; step 74a3). */
  purchase: LicenceStandInNext | null = null;
  /** What the next vouchers get (`null`: 503; step 74a3). */
  redeem: LicenceStandInNext | null = null;
  /** What the next asks for Samsung's lists' keys get: a status (the server's env unset: 503), or `null`: the keys (step 76a3). */
  samsung: { readonly status: number } | null = null;
  /** What the next payment starts get: a refusal, or `null`: the server's own answer (204 for a seated TV). */
  payment: { readonly status: number; readonly error: string } | null = null;
  /** What the next asks for the money back get (`null`: 503). */
  refund: LicenceStandInNext | null = null;
  /** The receipts taken, and the household each paid for (step 74a3). */
  readonly receipts = new Map<string, string>();
  /** The vouchers the test gave: each one's licence (`lock`: a reviewer's, none; step 74b), `null` once used (step 74a3), `stopped` once the panel closed it (terms 9.3). */
  readonly vouchers = new Map<string, StandInLicence | 'lock' | 'stopped' | null>();
  /** The TVs' own licences, by `tvId` (a voucher's, step 74a3). */
  readonly tvLicences = new Map<string, StandInLicence>();
  /** The households by id (step 73b1). */
  readonly households = new Map<string, StandInHousehold>();
  /** Every TV that asked anything (the server registers a TV at its first check, create or join). */
  readonly tvs = new Set<string>();
  /** Every request but the preflights, in order. */
  readonly requests: LicenceStandInRequest[] = [];

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The answer to one request on the check's path. */
  answer(method: string, url: string, body: Uint8Array): Promise<StandInAnswer> {
    if (method === 'OPTIONS') return Promise.resolve({ status: 204, headers: PREFLIGHT, body: '' });
    if (method !== 'POST') return Promise.resolve(json(405, '{"error":"method"}'));
    const text = new TextDecoder().decode(body);
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Kept as text: refused below.
    }
    const path = url.split('?')[0]!;
    const [status, answer] =
      path === LICENCE_HOUSEHOLD_PATH
        ? this.create(parsed)
        : path === LICENCE_SEAT_PATH
          ? this.joinOne(parsed)
          : path === LICENCE_SEATS_PATH
            ? this.list(parsed, false)
            : path === LICENCE_SEAT_REMOVE_PATH
              ? this.list(parsed, true)
              : path === LICENCE_PURCHASE_PATH
                ? this.buy(parsed)
                : path === LICENCE_REDEEM_PATH
                  ? this.use(parsed)
                  : path === LICENCE_SAMSUNG_PATH
                    ? this.samsungKey(parsed)
                    : path === LICENCE_PAYMENT_PATH
                      ? this.start(parsed)
                      : path === LICENCE_REFUND_PATH
                        ? this.askRefund(parsed)
                        : this.handle(parsed);
    this.requests.push({ path, body: parsed, status });
    return Promise.resolve(json(status, answer));
  }

  /** Adds a seat the test sealed itself (another TV of the household), making the household if new. */
  seat(householdId: string, auth: string, label: SealedLabel, at: number = this.now()): StandInSeat {
    const household = this.householdOf(householdId, auth);
    const seat: StandInSeat = { seat: toBase64Url(new Uint8Array(randomBytes(16))), tvId: null, label, addedAt: at, seenAt: at };
    household.seats.push(seat);
    return seat;
  }

  /** Gives the household `householdId` a licence, or takes it away (`null`, as a refund): its seated TVs' answers say it (step 73c). */
  licensed(householdId: string, licence: StandInLicence | null): void {
    const household = this.households.get(householdId);
    if (household === undefined) throw new Error('the stand-in has no such household');
    household.licence = licence;
  }

  /** Moves the household `from`'s licence to `to` and replaces its code, as the panel's move does. */
  replaced(from: string, to: string): void {
    const [old, home] = [this.households.get(from), this.households.get(to)];
    if (old === undefined || home === undefined) throw new Error('the stand-in has no such household');
    home.licence = old.licence;
    old.licence = null;
    old.seats.splice(0);
    old.replaced = true;
  }

  /** A voucher the TV can redeem (step 74a3): its code (12 Crockford characters) and the licence it gives (`lock`: none, step 74b). */
  voucher(code: string, licence: StandInLicence | 'lock'): void {
    this.vouchers.set(code, licence);
  }

  private householdOf(householdId: string, auth: string): StandInHousehold {
    let household = this.households.get(householdId);
    if (household === undefined) {
      household = { authHash: tokenHash(auth)!, seats: [], licence: null, removals: [] };
      this.households.set(householdId, household);
    }
    return household;
  }

  /** The household the TV `tvId` is seated in, if any. */
  private seatOf(tvId: string): { householdId: string; seat: StandInSeat } | null {
    for (const [householdId, household] of this.households) {
      for (const seat of household.seats) if (seat.tvId === tvId) return { householdId, seat };
    }
    return null;
  }

  /** Seats the TV (a TV seated there already gets its new label), or why not. */
  private seatIn(householdId: string, tvId: string, label: SealedLabel): 'seated' | 'elsewhere' | 'full' {
    const mine = this.seatOf(tvId);
    if (mine !== null && mine.householdId !== householdId) return 'elsewhere';
    if (mine !== null) {
      mine.seat.label = label;
      return 'seated';
    }
    const household = this.households.get(householdId)!;
    if (household.seats.length >= LICENCE_SEATS_MAX) return 'full';
    const at = this.now();
    household.seats.push({ seat: toBase64Url(new Uint8Array(randomBytes(16))), tvId, label, addedAt: at, seenAt: at });
    return 'seated';
  }

  private create(parsed: unknown): [number, string] {
    const request = householdSeatRequestSchema.safeParse(parsed);
    if (!request.success || appKeysOf(parsed) !== SEVEN_FIELDS) return [400, '{"error":"invalid"}'];
    this.tvs.add(request.data.tvId);
    const next = this.household;
    if (next === null || 'status' in next) return this.token(request.data.tvId, next);
    const { householdId, auth, tvId, label } = request.data;
    const known = this.households.get(householdId);
    if (known !== undefined && known.authHash !== tokenHash(auth)) return [401, '{"error":"unauthorized"}'];
    if (known?.replaced === true) return REPLACED;
    this.householdOf(householdId, auth);
    const seated = this.seatIn(householdId, tvId, label);
    if (seated !== 'seated') return [409, '{"error":"conflict"}'];
    return this.token(tvId, this.forTv(tvId, next));
  }

  private start(parsed: unknown): [number, string] {
    const request = paymentStartRequestSchema.safeParse(parsed);
    if (!request.success || withoutAgreed(keysOf(parsed)) !== (request.data.product === undefined ? FOUR_FIELDS : PAYMENT_UPGRADE_FIELDS)) return [400, '{"error":"invalid"}'];
    if (this.payment !== null) return [this.payment.status, JSON.stringify({ error: this.payment.error })];
    const { householdId, auth, tvId } = request.data;
    if (!this.tvs.has(tvId)) return [401, '{"error":"unauthorized"}'];
    const household = this.households.get(householdId);
    if (household === undefined) return [404, '{"error":"not_found"}'];
    if (household.authHash !== tokenHash(auth)) return [401, '{"error":"unauthorized"}'];
    if (household.replaced === true) return REPLACED;
    if (this.seatOf(tvId)?.householdId !== householdId) return [409, '{"error":"conflict"}'];
    // As the server (Task 10): no start without the terms now published, its last refusal.
    return request.data.agreed?.version === TERMS_VERSION ? [204, ''] : [403, '{"error":"agree_first"}'];
  }

  private joinOne(parsed: unknown): [number, string] {
    const request = householdSeatRequestSchema.safeParse(parsed);
    if (!request.success || appKeysOf(parsed) !== SEVEN_FIELDS) return [400, '{"error":"invalid"}'];
    const { householdId, auth, tvId, label } = request.data;
    this.tvs.add(tvId);
    const next = this.join ?? this.household;
    if (next !== null && 'status' in next) return this.token(tvId, next);
    const household = this.households.get(householdId);
    if (household === undefined) return [404, '{"error":"not_found"}'];
    if (household.authHash !== tokenHash(auth)) return [401, '{"error":"unauthorized"}'];
    if (household.replaced === true) return REPLACED;
    if (next === null) return [503, '{"error":"unavailable"}'];
    const seated = this.seatIn(householdId, tvId, label);
    if (seated !== 'seated') return [409, '{"error":"conflict"}'];
    return this.token(tvId, this.forTv(tvId, next));
  }

  /** The seat list, or a removal then the list. */
  private list(parsed: unknown, remove: boolean): [number, string] {
    const request = remove ? seatRemoveRequestSchema.safeParse(parsed) : seatListRequestSchema.safeParse(parsed);
    if (!request.success || keysOf(parsed) !== (remove ? 'auth,householdId,seat,secret,tvId' : FOUR_FIELDS)) return [400, '{"error":"invalid"}'];
    const { householdId, auth, tvId } = request.data;
    if (!this.tvs.has(tvId)) return [401, '{"error":"unauthorized"}'];
    const household = this.households.get(householdId);
    if (household === undefined) return [404, '{"error":"not_found"}'];
    if (household.authHash !== tokenHash(auth)) return [401, '{"error":"unauthorized"}'];
    if (remove) {
      if (household.replaced === true) return REPLACED;
      // The household's cap first, as the server's `SEAT_REMOVALS` (step 78x4).
      const window = SEAT_REMOVALS_DAYS * 86_400_000;
      const counted = household.removals.filter((when) => when > this.now() - window);
      if (counted.length >= SEAT_REMOVALS_MAX) return [409, JSON.stringify({ error: 'conflict', until: counted[counted.length - SEAT_REMOVALS_MAX]! + window })];
      const seat = (request.data as unknown as { seat: string }).seat;
      const at = household.seats.findIndex((one) => one.seat === seat);
      if (at === -1) return [404, '{"error":"not_found"}'];
      household.seats.splice(at, 1);
      household.removals.splice(0, household.removals.length, ...counted, this.now());
    }
    // `covered` (step 96m2): as `forTv` licenses a seated TV, the household's licence, else the TV's own.
    const covered = (one: StandInSeat): boolean => household.licence !== null || (one.tvId !== null && this.tvLicences.has(one.tvId));
    const seats = household.seats.map((one) => ({ seat: one.seat, label: one.label, addedAt: one.addedAt, seenAt: one.seenAt, self: one.tvId === tvId, covered: covered(one) }));
    return [200, JSON.stringify({ seats })];
  }

  /** A store's purchase for the household (step 74a3). */
  private buy(parsed: unknown): [number, string] {
    const request = purchaseRequestSchema.safeParse(parsed);
    if (!request.success || withoutAgreed(appKeysOf(parsed)) !== PURCHASE_FIELDS) return [400, '{"error":"invalid"}'];
    const { tvId, householdId, auth, product, receipt } = request.data;
    this.tvs.add(tvId);
    const next = this.purchase;
    if (next === null || 'status' in next) return this.token(tvId, next);
    const household = this.households.get(householdId);
    if (household === undefined) return [404, '{"error":"not_found"}'];
    if (household.authHash !== tokenHash(auth)) return [401, '{"error":"unauthorized"}'];
    const paid = this.receipts.get(receipt);
    if (paid !== undefined && paid !== householdId) return [409, '{"error":"conflict"}'];
    if (paid === undefined) {
      this.receipts.set(receipt, householdId);
      // An upgrade is the household's Home (the server holds it to a One first); a One never
      // takes a Home's place (the server's best licence: Home, then One, then a pass).
      if (household.licence?.kind !== 'home') household.licence = { kind: product === 'one' ? 'one' : 'home' };
    }
    return this.token(tvId, this.forTv(tvId, next));
  }

  /** A voucher redeemed: the TV's own licence (step 74a3). */
  private use(parsed: unknown): [number, string] {
    const request = licenceRedeemRequestSchema.safeParse(parsed);
    if (!request.success || appKeysOf(parsed) !== REDEEM_FIELDS) return [400, '{"error":"invalid"}'];
    const { tvId, code } = request.data;
    this.tvs.add(tvId);
    const next = this.redeem;
    if (next === null || 'status' in next) return this.token(tvId, next);
    const licence = this.vouchers.get(code);
    if (licence === undefined) return [404, '{"error":"not_found"}'];
    if (licence === null) return [409, '{"error":"conflict"}'];
    if (licence === 'stopped') return [409, '{"error":"stopped"}'];
    this.vouchers.set(code, null);
    if (licence !== 'lock') this.tvLicences.set(tvId, licence);
    return this.token(tvId, this.forTv(tvId, next));
  }

  /** Samsung's list's key (step 76a3): the product list's for a TV it knows, the purchase list's page for the household's proof. */
  private samsungKey(parsed: unknown): [number, string] {
    const request = samsungListRequestSchema.safeParse(parsed);
    if (!request.success || withoutAgreed(keysOf(parsed)) !== (request.data.list === 'products' ? SAMSUNG_PRODUCTS_FIELDS : SAMSUNG_PURCHASES_FIELDS)) return [400, '{"error":"invalid"}'];
    if (this.samsung !== null) return [this.samsung.status, '{"error":"stand-in"}'];
    // As the server (Task 10): no product list without the terms now published.
    if (request.data.list === 'products' && request.data.agreed?.version !== TERMS_VERSION) return [403, '{"error":"agree_first"}'];
    const ask = request.data;
    // As the server: nothing registered, so a TV that never asked anything stays unknown.
    if (!this.tvs.has(ask.tvId)) return [401, '{"error":"unauthorized"}'];
    const { key, appId, zone } = STAND_IN_SAMSUNG;
    if (ask.list === 'products') return [200, JSON.stringify({ appId, zone, checkValue: samsungCheckValue(key, [appId, ask.country]) })];
    const household = this.households.get(ask.householdId);
    if (household === undefined) return [404, '{"error":"not_found"}'];
    if (household.authHash !== tokenHash(ask.auth)) return [401, '{"error":"unauthorized"}'];
    // Samsung's purchase list: `AppID + CustomID + CountryCode + ItemType ("2", all items) + PageNumber`.
    return [200, JSON.stringify({ appId, zone, checkValue: samsungCheckValue(key, [appId, ask.householdId, ask.country, '2', ask.page]) })];
  }

  /** The money asked back for a licence of this TV's. */
  private askRefund(parsed: unknown): [number, string] {
    const request = licenceRefundRequestSchema.safeParse(parsed);
    if (!request.success || appKeysOf(parsed) !== 'appVersion,platform,secret,tvId') return [400, '{"error":"invalid"}'];
    const { tvId } = request.data;
    if (!this.tvs.has(tvId)) return [401, '{"error":"unauthorized"}'];
    return this.token(tvId, this.forTv(tvId, this.refund));
  }

  private handle(parsed: unknown): [number, string] {
    const request = licenceCheckRequestSchema.safeParse(parsed);
    if (!request.success || checkKeysOf(parsed) !== 'appVersion,platform,secret,tvId') return [400, '{"error":"invalid"}'];
    this.tvs.add(request.data.tvId);
    return this.token(request.data.tvId, this.forTv(request.data.tvId, this.next));
  }

  /**
   * `next` for the TV `tvId` as the server answers it: seated in a household with a licence,
   * `licensed` with it (step 73c); a seated TV's token counts its household's seats unless the
   * answer names them. No answer and a status stay.
   */
  private forTv(tvId: string, next: LicenceStandInNext | null): LicenceStandInNext | null {
    if (next === null || 'status' in next) return next;
    const own = this.tvLicences.get(tvId) ?? null;
    const mine = this.seatOf(tvId);
    if (mine === null) return own === null ? next : ({ ...next, state: 'licensed', licence: own } as LicenceStandInNext);
    const household = this.households.get(mine.householdId)!;
    const seats = next.seats ?? household.seats.length;
    // The household's licence, else the TV's own (a voucher's, step 74a3).
    const licence = household.licence ?? own;
    return licence === null ? { ...next, seats } : ({ ...next, state: 'licensed', licence, seats } as LicenceStandInNext);
  }

  /** `next`'s answer for the TV `tvId`: a token signed with the dev licence key, a status, or 503. */
  private token(tvId: string, next: LicenceStandInNext | null): [number, string] {
    if (next === null) return [503, '{"error":"unavailable"}'];
    if ('status' in next) return [next.status, '{"error":"stand-in"}'];
    const serverNow = next.at ?? this.now();
    const base = { v: 1, tvIdHash: tokenHash(tvId), state: next.state, seats: next.seats ?? 0, serverNow, expiresAt: serverNow + (next.holdMs ?? HOLD_MS), ...(next.codeLicence === undefined ? {} : { codeLicence: next.codeLicence }), ...(next.warn === undefined ? {} : { warn: next.warn }) };
    const doc = next.state === 'trial' ? { ...base, trialEnds: next.trialEnds } : next.state === 'licensed' ? { ...base, licence: next.licence, ...(next.refund === undefined ? {} : { refund: next.refund }), ...(next.stopping === undefined ? {} : { stopping: next.stopping }) } : next.state === 'locked' && next.blocked === true ? { ...base, blocked: true, ...(next.why === undefined ? {} : { why: next.why }) } : base;
    return [200, JSON.stringify(signLicenceToken(JSON.stringify(doc), DEV_KEYS.secretKey))];
  }
}

/** Answers one check from `standIn` once its body is in. */
export function answerLicence(standIn: LicenceStandIn, request: IncomingMessage, response: ServerResponse): void {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    void standIn.answer(request.method ?? 'GET', request.url ?? '', new Uint8Array(Buffer.concat(chunks))).then((answer) => {
      response.writeHead(answer.status, answer.headers);
      response.end(answer.body);
    });
  });
}
