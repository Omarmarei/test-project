/**
 * The licence service (ADR-016; RELAY steps 71b1 and 71b2): `POST /v1/licence/check`, `redeem`,
 * `household`, `seat`, `seats` and `seat/remove`. A TV proves who it is with `tvId` and `secret`,
 * and gets back a token the server signed: its state today (`trial`, `licensed`, `locked` or
 * `exempt`), the server's time, and how long the token holds.
 *
 * **The server keeps only hashes:** `tokenHash(tvId)` and `tokenHash(secret)` in `Trial`. The
 * first TV to send a `tvId` claims it; a later request with another secret is refused. A
 * household keeps `tokenHash(auth)`, a voucher the SHA-256 of its code, and a seat its label
 * sealed on the TV under a key the server never sees.
 *
 * **The state, in this order:**
 * 1. a licence that counts (the TV's own or its household's; not refunded; lifetime, or a pass
 *    whose end is after now) → `licensed`;
 * 2. no licence rule matches the request, or the first that does has the lock off → `exempt`;
 * 3. before the trial's end → `trial`; after it → `locked`.
 *
 * **The rule is today's:** the request's platform and version and the geo header's country,
 * matched as the TV matches them (`@lablo/protocol/rules`). A TV whose trial began is `exempt`
 * where the lock is off now; its lock-on date stays, so the same trial counts on if a lock is back.
 * The desktop dev app's `browser` platform is refused in production (`LicenceDeps.production`).
 *
 * **The lock-on date** (`Trial.lockFrom`) is written once, in one statement: the later of the
 * TV's first check and the rule's `from`. The trial ends `trialDays` after it.
 *
 * **A voucher** is used in one statement: its count goes up and the licence is written together,
 * or neither. The licence belongs to the TV's household if it has a seat, else to the TV, and
 * moves to the household the TV makes or joins later.
 *
 * **A household's seats change under its row's lock** (`SELECT … FOR UPDATE` in a transaction):
 * at most five, whatever the timing of the joins.
 *
 * Every call is rate-limited per caller address through `rateKey` (never the address), and new
 * TVs have a second, slower limit: a `Trial` row is kept for good.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sha256, signLicenceToken, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import type { Licence, LicencePolicy, LicenceTokenDoc, LicenceTokenResponse, RuleInput, Seat } from '@lablo/protocol';
import {
  householdSeatRequestSchema,
  LICENCE_SEATS_MAX,
  licenceCheckRequestSchema,
  licenceRedeemRequestSchema,
  licenceRuleFor,
  RULE_DAY_MS,
  seatListRequestSchema,
  seatRemoveRequestSchema,
} from '@lablo/protocol';
import type { PrismaClient } from '../generated/prisma/client';
import { requestCountry } from './config';
import { db } from './db';
import { errorKind } from './health';
import type { BodyResult } from './http';
import { apiError, clientIp, json, readBody, TV_CORS } from './http';
import type { LicenceSigner } from './licence-setup';
import { licenceSetup, LicenceSetupError } from './licence-setup';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

/**
 * How long a token holds (the protocol allows 31 days). The TV checks every 12 h, so a week rides
 * out an outage or a holiday; a refund or a removed seat reaches a TV that stays offline after at
 * most this plus the config's `graceDays`.
 */
export const LICENCE_TOKEN_LIFE_MS = 7 * RULE_DAY_MS;

/** A pass: a year from when it was given (a voucher of kind `pass`; step 71c's purchases). */
export const LICENCE_PASS_MS = 365 * RULE_DAY_MS;

/** A licence request's body: the largest (a household's, with a sealed label) is under 1 KB. */
export const LICENCE_BODY_MAX_BYTES = 2048;

/**
 * The rate limits per caller address. A TV checks at its start and every 12 h, and many TVs may
 * share one address. New TVs are counted again, per day: each makes a row that is never deleted.
 * A voucher is 60 bits, so redeems are few; the household's writes (create, join, removal) share
 * one limit, and its seat list has its own.
 */
export const LICENCE_LIMITS: Readonly<Record<'check' | 'register' | 'redeem' | 'household' | 'seats', { readonly scope: string; readonly rule: RateRule }>> = {
  check: { scope: 'licence-check', rule: { limit: 120, windowMs: 600_000 } },
  register: { scope: 'licence-register', rule: { limit: 100, windowMs: 86_400_000 } },
  redeem: { scope: 'licence-redeem', rule: { limit: 10, windowMs: 3_600_000 } },
  household: { scope: 'licence-household', rule: { limit: 30, windowMs: 600_000 } },
  seats: { scope: 'licence-seats', rule: { limit: 60, windowMs: 600_000 } },
};

export interface LicenceDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
  readonly signer: LicenceSigner;
  /** The signed config's licence policy; null when it has none. */
  readonly policy: LicencePolicy | null;
  /** On Vercel: the desktop dev app's `browser` platform is refused with 400. */
  readonly production: boolean;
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

/** A voucher's licence's receipt: one TV's use of one voucher, so the same TV redeeming again finds it. */
export function voucherReceiptHash(codeHash: string, tvIdHash: string): string {
  return toBase64Url(sha256(utf8(`${codeHash}:${tvIdHash}`)));
}

/** Counts the request against the caller's limit: null to go ahead, else the 429 answer. */
async function limited(deps: LicenceDeps, request: Request, which: keyof typeof LICENCE_LIMITS): Promise<Response | null> {
  const { scope, rule } = LICENCE_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, clientIp(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
}

/** A request body that names the app: the desktop dev app's `browser` is refused in production. */
async function readAppBody<T extends { readonly platform: string }>(deps: LicenceDeps, request: Request, schema: Parameters<typeof readBody<T>>[2]): Promise<BodyResult<T>> {
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, schema, TV_CORS);
  if (body.ok && deps.production && body.value.platform === 'browser') return { ok: false, response: apiError(400, 'bad_request', TV_CORS) };
  return body;
}

/** The rule's input for a request: what the app says it is, and where the geo header says it is. */
function ruleInput(request: Request, body: { readonly platform: string; readonly appVersion: string }): RuleInput {
  return { platform: body.platform, version: body.appVersion, country: requestCountry(request.headers) };
}

/**
 * The licence that counts among `rows` (not refunded) at `now`, or null: lifetime if there is
 * one, else the pass that ends last, if that is after now. A kind this server doesn't know counts
 * by its end date.
 */
export function countingLicence(rows: readonly { readonly kind: string; readonly until: Date | null }[], now: number): Licence | null {
  let until = now;
  for (const row of rows) {
    if (row.kind === 'lifetime') return { kind: 'lifetime' };
    if (row.until !== null && row.until.getTime() > until) until = row.until.getTime();
  }
  return until > now ? { kind: 'pass', until } : null;
}

/** The TV a request proved it is: its row's key and what the trial counts from. */
interface KnownTv {
  readonly tvIdHash: string;
  readonly firstSeen: Date;
  readonly lockFrom: Date | null;
}

/**
 * The TV's row, made at its first request: the first TV to send a `tvId` claims it for its
 * secret. A 401 for another secret; a 429 when this address has registered too many new TVs today.
 */
async function claimTv(deps: LicenceDeps, request: Request, body: { readonly tvId: string; readonly secret: string; readonly platform: string }, now: number): Promise<KnownTv | Response> {
  // The schema took both as 32 bytes of base64url, so each has a hash.
  const tvIdHash = tokenHash(body.tvId)!;
  const secretHash = tokenHash(body.secret)!;
  const client = deps.db();
  const find = () => client.trial.findUnique({ where: { tvIdHash }, select: { secretHash: true, firstSeen: true, lockFrom: true } });
  let row = await find();
  if (row === null) {
    const refused = await limited(deps, request, 'register');
    if (refused !== null) return refused;
    // ON CONFLICT DO NOTHING: of two first requests at once, one row is made and both read it.
    await client.trial.createMany({ data: [{ tvIdHash, secretHash, platform: body.platform, firstSeen: new Date(now) }], skipDuplicates: true });
    row = await find();
    if (row === null) throw new Error('the TV’s row is gone');
  }
  if (!sameHash(row.secretHash, secretHash)) return apiError(401, 'unauthorized', TV_CORS);
  return { tvIdHash, firstSeen: row.firstSeen, lockFrom: row.lockFrom };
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

/** The lock-on date as the row keeps it, written now if it never was: the later of first seen and `from`. */
async function lockFromOf(client: PrismaClient, tv: KnownTv, from: number): Promise<number> {
  if (tv.lockFrom !== null) return tv.lockFrom.getTime();
  const mine = new Date(Math.max(tv.firstSeen.getTime(), from));
  // One statement: a date another check wrote meanwhile stays, and is the one answered.
  const rows = await client.$queryRaw<{ lockFrom: Date }[]>`
    UPDATE "Trial" SET "lockFrom" = COALESCE("lockFrom", ${mine})
    WHERE "tvIdHash" = ${tv.tvIdHash}
    RETURNING "lockFrom"`;
  return rows[0]!.lockFrom.getTime();
}

/**
 * The TV's token (check, redeem and the household's create and join answer it): its state at
 * `now` under the rule `input` matches, signed with the server's key. A seated TV's "last seen"
 * moves to `now`.
 */
export async function tokenFor(deps: LicenceDeps, tv: KnownTv, input: RuleInput, now: number): Promise<LicenceTokenResponse> {
  const client = deps.db();
  const seated = await client.seat.updateManyAndReturn({ where: { tvIdHash: tv.tvIdHash }, data: { seenAt: new Date(now) }, select: { householdId: true } });
  const householdId = seated.length === 0 ? null : seated[0]!.householdId;
  const seats = householdId === null ? 0 : Math.min(LICENCE_SEATS_MAX, await client.seat.count({ where: { householdId } }));
  const owners = householdId === null ? [{ tvIdHash: tv.tvIdHash }] : [{ tvIdHash: tv.tvIdHash }, { householdId }];
  const licence = countingLicence(await client.licence.findMany({ where: { refundedAt: null, OR: owners }, select: { kind: true, until: true } }), now);

  const base = { v: 1 as const, tvIdHash: tv.tvIdHash, seats, serverNow: now, expiresAt: now + LICENCE_TOKEN_LIFE_MS };
  let doc: LicenceTokenDoc;
  const rule = deps.policy === null ? null : licenceRuleFor(deps.policy.rules, input);
  if (licence !== null) {
    doc = { ...base, state: 'licensed', licence };
  } else if (deps.policy === null || rule === null || !rule.lock) {
    doc = { ...base, state: 'exempt' };
  } else {
    const trialEnds = (await lockFromOf(client, tv, rule.from)) + deps.policy.trialDays * RULE_DAY_MS;
    doc = now < trialEnds ? { ...base, state: 'trial', trialEnds } : { ...base, state: 'locked' };
  }
  return signLicenceToken(JSON.stringify(doc), deps.signer.secretKey);
}

/** `POST /v1/licence/check`: registers the TV at its first check, then answers its token. */
export async function checkLicence(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'check');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, licenceCheckRequestSchema);
  if (!body.ok) return body.response;
  const now = deps.now();
  const tv = await claimTv(deps, request, body.value, now);
  if (tv instanceof Response) return tv;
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
 * exists already (`given`), or the voucher is unknown or used up.
 */
async function useVoucher(client: PrismaClient, tvIdHash: string, codeHash: string, now: number): Promise<'given' | 'unknown' | 'used'> {
  const receiptHash = voucherReceiptHash(codeHash, tvIdHash);
  const at = new Date(now);
  const passEnd = new Date(now + LICENCE_PASS_MS);
  try {
    // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
    const rows = await client.$queryRaw<{ id: bigint }[]>`
      WITH used AS (
        UPDATE "Voucher" SET "uses" = "uses" + 1
        WHERE "codeHash" = ${codeHash} AND "uses" < "maxUses"
          AND NOT EXISTS (SELECT 1 FROM "Licence" WHERE "store" = 'voucher' AND "receiptHash" = ${receiptHash})
        RETURNING "codeHash", "kind"
      ), seated AS (
        SELECT "householdId" FROM "Seat" WHERE "tvIdHash" = ${tvIdHash}
      )
      INSERT INTO "Licence" ("householdId", "tvIdHash", "kind", "until", "store", "receiptHash", "voucherHash", "createdAt")
      SELECT (SELECT "householdId" FROM seated),
             CASE WHEN EXISTS (SELECT 1 FROM seated) THEN NULL ELSE ${tvIdHash} END,
             used."kind",
             CASE WHEN used."kind" = 'lifetime' THEN NULL ELSE ${passEnd}::timestamp(3) END,
             'voucher', ${receiptHash}, used."codeHash", ${at}::timestamp(3)
      FROM used
      RETURNING "id"`;
    if (rows.length > 0) return 'given';
  } catch (error) {
    // The same TV redeeming twice at once: the other statement wrote this receipt first.
    if (!uniqueViolation(error)) throw error;
  }
  if ((await client.licence.count({ where: { store: 'voucher', receiptHash } })) > 0) return 'given';
  return (await client.voucher.count({ where: { codeHash } })) === 0 ? 'unknown' : 'used';
}

/**
 * `POST /v1/licence/redeem`: a voucher's licence for the TV (or its household), then its token.
 * 404 for an unknown voucher, 409 for one used up; the same TV again gets its token.
 */
export async function redeemLicence(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'redeem');
  if (refused !== null) return refused;
  const body = await readAppBody(deps, request, licenceRedeemRequestSchema);
  if (!body.ok) return body.response;
  const now = deps.now();
  const tv = await claimTv(deps, request, body.value, now);
  if (tv instanceof Response) return tv;
  const used = await useVoucher(deps.db(), tv.tvIdHash, voucherHash(body.value.code), now);
  if (used === 'unknown') return apiError(404, 'not_found', TV_CORS);
  if (used === 'used') return apiError(409, 'conflict', TV_CORS);
  return json(await tokenFor(deps, tv, ruleInput(request, body.value), now), 200, TV_CORS);
}

/** A seat's id: 16 random bytes, all another TV learns of this one. */
function newSeatId(): string {
  return toBase64Url(new Uint8Array(randomBytes(16)));
}

type Locked = { readonly householdId: string } | 'unknown' | 'unauthorized';

/** The household's row, locked until the transaction ends; refused when unknown or for another auth. */
async function lockHousehold(tx: Pick<PrismaClient, '$queryRaw'>, householdId: string, authHash: string): Promise<Locked> {
  const rows = await tx.$queryRaw<{ authHash: string }[]>`SELECT "authHash" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  if (rows.length === 0) return 'unknown';
  return sameHash(rows[0]!.authHash, authHash) ? { householdId } : 'unauthorized';
}

/** The answer to a household refusal. */
function refusedBy(outcome: 'unknown' | 'unauthorized' | 'elsewhere' | 'full' | 'missing'): Response {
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
  const tv = await claimTv(deps, request, body.value, now);
  if (tv instanceof Response) return tv;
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
      if ((await tx.seat.count({ where: { householdId } })) >= LICENCE_SEATS_MAX) return 'full' as const;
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

/** The household's seats in the order they came (then by id, byte by byte), the caller's marked. */
async function seatsOf(client: PrismaClient, householdId: string, caller: string): Promise<Seat[]> {
  const rows = await client.$queryRaw<{ id: string; tvIdHash: string; labelNonce: string; labelCt: string; addedAt: Date; seenAt: Date }[]>`
    SELECT "id", "tvIdHash", "labelNonce", "labelCt", "addedAt", "seenAt" FROM "Seat"
    WHERE "householdId" = ${householdId}
    ORDER BY "addedAt", "id" COLLATE "C"
    LIMIT ${LICENCE_SEATS_MAX}`;
  return rows.map((row) => ({ seat: row.id, label: { nonce: row.labelNonce, ct: row.labelCt }, addedAt: row.addedAt.getTime(), seenAt: row.seenAt.getTime(), self: row.tvIdHash === caller }));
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
  return json({ seats: await seatsOf(client, body.value.householdId, tvIdHash) }, 200, TV_CORS);
}

/**
 * `POST /v1/licence/seat/remove`: frees a seat of the household (any, the caller's own too) and
 * answers the list. The removed TV keeps its row, the household its licences; an empty household
 * stays, for the code to join again.
 */
export async function removeSeat(deps: LicenceDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'household');
  if (refused !== null) return refused;
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, seatRemoveRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const tvIdHash = await knownTv(deps, body.value);
  if (tvIdHash instanceof Response) return tvIdHash;
  const { householdId, seat } = body.value;
  const client = deps.db();
  const outcome = await client.$transaction(async (tx) => {
    const locked = await lockHousehold(tx, householdId, tokenHash(body.value.auth)!);
    if (typeof locked === 'string') return locked;
    const gone = await tx.seat.deleteMany({ where: { id: seat, householdId } });
    return gone.count === 0 ? ('missing' as const) : ('removed' as const);
  });
  if (outcome !== 'removed') return refusedBy(outcome);
  return json({ seats: await seatsOf(client, householdId, tvIdHash) }, 200, TV_CORS);
}

/** The process's dependencies: the database when asked, the services, the clock, the key and the policy. */
export function licenceDeps(): LicenceDeps {
  const { limiter, rateSecret } = services();
  const { signer, policy, production } = licenceSetup();
  return { db, limiter, rateSecret, now: Date.now, signer, policy, production };
}

/**
 * Runs a route's operation: 503 when the database, a service or the setup is missing or fails.
 * Only the error's kind reaches the log (a driver's message can name the host; no body is ever
 * logged), except a refused setup's own message, which names a variable and never a value.
 */
export async function licenceRoute(name: string, operation: (deps: LicenceDeps) => Promise<Response>, deps: () => LicenceDeps = licenceDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    const why = error instanceof LicenceSetupError ? `${error.name}: ${error.message}` : errorKind(error);
    console.error(`licence: ${name} failed (${why})`);
    return apiError(503, 'unavailable', TV_CORS);
  }
}
