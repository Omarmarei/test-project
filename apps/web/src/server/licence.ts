/**
 * The licence service (ADR-016; RELAY step 71b1): `POST /v1/licence/check`. A TV proves who it is
 * with `tvId` and `secret`, and gets back a token the server signed: its state today (`trial`,
 * `licensed`, `locked` or `exempt`), the server's time, and how long the token holds.
 *
 * **The server keeps only hashes:** `tokenHash(tvId)` and `tokenHash(secret)` in `Trial`. The
 * first TV to send a `tvId` claims it; a later request with another secret is refused.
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
 *
 * **The lock-on date** (`Trial.lockFrom`) is written once, in one statement: the later of the
 * TV's first check and the rule's `from`. The trial ends `trialDays` after it.
 *
 * Every call is rate-limited per caller address through `rateKey` (never the address), and new
 * TVs have a second, slower limit: a `Trial` row is kept for good.
 */
import { timingSafeEqual } from 'node:crypto';
import { signLicenceToken, tokenHash } from '@lablo/crypto';
import type { Licence, LicencePolicy, LicenceTokenDoc, LicenceTokenResponse, RuleInput } from '@lablo/protocol';
import { LICENCE_SEATS_MAX, licenceCheckRequestSchema, licenceRuleFor, RULE_DAY_MS } from '@lablo/protocol';
import type { PrismaClient } from '../generated/prisma/client';
import { requestCountry } from './config';
import { db } from './db';
import { errorKind } from './health';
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

/** A licence request's body: the largest (a household's, with a sealed label) is under 1 KB. */
export const LICENCE_BODY_MAX_BYTES = 2048;

/**
 * The rate limits per caller address. A TV checks at its start and every 12 h, and many TVs may
 * share one address. New TVs are counted again, per day: each makes a row that is never deleted.
 */
export const LICENCE_LIMITS: Readonly<Record<'check' | 'register', { readonly scope: string; readonly rule: RateRule }>> = {
  check: { scope: 'licence-check', rule: { limit: 120, windowMs: 600_000 } },
  register: { scope: 'licence-register', rule: { limit: 100, windowMs: 86_400_000 } },
};

export interface LicenceDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
  readonly signer: LicenceSigner;
  /** The signed config's licence policy; null when it has none. */
  readonly policy: LicencePolicy | null;
}

/** Two stored hashes compared in constant time. */
function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Counts the request against the caller's limit: null to go ahead, else the 429 answer. */
async function limited(deps: LicenceDeps, request: Request, which: keyof typeof LICENCE_LIMITS): Promise<Response | null> {
  const { scope, rule } = LICENCE_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, clientIp(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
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
 * The TV's row, made at its first check: the first TV to send a `tvId` claims it for its secret.
 * A 401 for another secret; a 429 when this address has registered too many new TVs today.
 */
async function claimTv(deps: LicenceDeps, request: Request, tv: { tvIdHash: string; secretHash: string; platform: string }, now: number): Promise<KnownTv | Response> {
  const client = deps.db();
  const find = () => client.trial.findUnique({ where: { tvIdHash: tv.tvIdHash }, select: { secretHash: true, firstSeen: true, lockFrom: true } });
  let row = await find();
  if (row === null) {
    const refused = await limited(deps, request, 'register');
    if (refused !== null) return refused;
    // ON CONFLICT DO NOTHING: of two first checks at once, one row is made and both read it.
    await client.trial.createMany({ data: [{ tvIdHash: tv.tvIdHash, secretHash: tv.secretHash, platform: tv.platform, firstSeen: new Date(now) }], skipDuplicates: true });
    row = await find();
    if (row === null) throw new Error('the TV’s row is gone');
  }
  if (!sameHash(row.secretHash, tv.secretHash)) return apiError(401, 'unauthorized', TV_CORS);
  return { tvIdHash: tv.tvIdHash, firstSeen: row.firstSeen, lockFrom: row.lockFrom };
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
 * The TV's token (check answers it; so will redeem and the household's routes, step 71b2): its
 * state at `now` under the rule `input` matches, signed with the server's key. A seated TV's
 * "last seen" moves to `now`.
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
  const body = await readBody(request, LICENCE_BODY_MAX_BYTES, licenceCheckRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const { tvId, secret, platform, appVersion } = body.value;
  const now = deps.now();
  // The schema took both as 32 bytes of base64url, so each has a hash.
  const tv = await claimTv(deps, request, { tvIdHash: tokenHash(tvId)!, secretHash: tokenHash(secret)!, platform }, now);
  if (tv instanceof Response) return tv;
  const input: RuleInput = { platform, version: appVersion, country: requestCountry(request.headers) };
  return json(await tokenFor(deps, tv, input, now), 200, TV_CORS);
}

/** The process's dependencies: the database when asked, the services, the clock, the key and the policy. */
export function licenceDeps(): LicenceDeps {
  const { limiter, rateSecret } = services();
  const { signer, policy } = licenceSetup();
  return { db, limiter, rateSecret, now: Date.now, signer, policy };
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
