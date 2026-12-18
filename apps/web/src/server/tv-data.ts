/**
 * "Your data" on the TV (legal run, Task 11): what the server keeps about one TV, the page a phone
 * opens to read and print it, and the TV's own erase.
 *
 * - `POST /v1/tv/data` (`tvData`): the TV proves itself (and, when it has a Lablo code, its
 *   household) and gets `TvHeld` and a signed page address good for 10 minutes (`/data/<token>`).
 * - `POST /v1/tv/erase` (`eraseTv`): in one transaction, clears the TV's records
 *   (`clearTvRecordsIn`), unlinks its payment issues and frees its seat. The seat goes through
 *   the same count as `seat/remove` (5 in 30 days), so erasing can't rotate a Home round many TVs:
 *   over it, the seat stays with its name erased, and the answer says so (`seat`). When this was its
 *   household's last TV, the household's data goes too (`eraseHouseholdDataIn`: the stored files
 *   first, then the rows). It keeps the TV's number with "had its trial", its "I agree"s, and a
 *   licence that counts with its code (`kept`). The backup is the TV's own delete, and the usage
 *   reports are `POST /v1/telemetry/erase` (`telemetry.ts`).
 *
 * A TV blocked by the panel, or seated in (or naming) a frozen household, is answered 403 `blocked`
 * and nothing is erased: the TV shows the address to write to.
 */
import { timingSafeEqual } from 'node:crypto';
import { tokenHash } from '@lablo/crypto';
import type { TvDataRequest, TvEraseKept, TvEraseResponse, TvHeld } from '@lablo/protocol';
import { TV_DATA_PAGE_MS, TV_DATA_TOKEN, TV_ERASE_KEPT, tvDataRequestSchema } from '@lablo/protocol';
import type { PrismaClient } from '../generated/prisma/client';
import type { BlobStore } from './blob-store';
import { db } from './db';
import { BlobDeleteFailed, buyerRowsOf, clearTvRecordsIn, eraseHouseholdDataIn, ordersOf } from './erase';
import { errorKind } from './health';
import { apiError, callerKey, json, readBody, TV_CORS } from './http';
import { LICENCE_BODY_MAX_BYTES, refusalOf, seatRemovalsAt } from './licence';
import { mailSetup } from './mail';
import type { TokenPurpose } from './mail-token';
import { signedId, signedIdOf } from './mail-token';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

/** Both routes, from one address: a TV asks a few times as its owner reads the page. */
export const TV_DATA_LIMIT: { readonly scope: string; readonly rule: RateRule } = { scope: 'tv-data', rule: { limit: 20, windowMs: 600_000 } };

/** How long an erase's one transaction may take, its stored files included. */
export const TV_ERASE_TIMEOUT_MS = 30_000;

/** The page's token: its own label, so a token for another purpose never passes. */
export const TV_DATA_PAGE: TokenPurpose = { label: 'tv-data', shape: TV_DATA_TOKEN };

/**
 * A seat's name once erased while the seat must stay: a sealed box no key opens (zero bytes), so
 * the household's TVs show it with no name.
 */
export const ERASED_LABEL = { labelNonce: 'A'.repeat(32), labelCt: 'A'.repeat(22) } as const;

export interface TvDataDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
  readonly blobs: () => BlobStore;
  /** The key that signs the page's token (the mail secret); null while there is none. */
  readonly secret: () => string | null;
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Who asks: the TV's key, whether it has a row, and the household it proved (null for none or an unknown one). */
interface Asker {
  readonly tvIdHash: string;
  readonly known: boolean;
  readonly householdId: string | null;
}

/** Reads and proves the request: a 401 for another TV's secret or another household's auth. */
async function askerOf(deps: TvDataDeps, request: Request): Promise<Asker | Response> {
  const { scope, rule } = TV_DATA_LIMIT;
  const decision = await deps.limiter.limit(rateKey(scope, callerKey(request.headers), deps.rateSecret), rule);
  if (!decision.ok) return apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
  const body = await readBody<TvDataRequest>(request, LICENCE_BODY_MAX_BYTES, tvDataRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  // The schema took each as 32 bytes of base64url, so each has a hash.
  const tvIdHash = tokenHash(body.value.tvId)!;
  const client = deps.db();
  const tv = await client.trial.findUnique({ where: { tvIdHash }, select: { secretHash: true } });
  if (tv !== null && !sameHash(tv.secretHash, tokenHash(body.value.secret)!)) return apiError(401, 'unauthorized', TV_CORS);
  let householdId: string | null = null;
  if (body.value.householdId !== undefined && body.value.auth !== undefined) {
    const home = await client.household.findUnique({ where: { id: body.value.householdId }, select: { authHash: true } });
    if (home !== null && !sameHash(home.authHash, tokenHash(body.value.auth)!)) return apiError(401, 'unauthorized', TV_CORS);
    if (home !== null) householdId = body.value.householdId;
  }
  return { tvIdHash, known: tv !== null, householdId };
}

const at = (date: Date | null): number | null => (date === null ? null : date.getTime());

/**
 * Everything kept about the TV `tvIdHash`, and its household's counts when `householdId` is one it
 * proved. Never a hash of a secret, and never a household's contents (`tv-data.web.test.ts` walks
 * the schema: a new column is listed here or named as left out there).
 */
export async function heldOf(client: PrismaClient, tvIdHash: string, householdId: string | null): Promise<TvHeld> {
  const tv = await client.trial.findUnique({ where: { tvIdHash } });
  const countries = await client.tvCountry.findMany({ where: { tvIdHash }, orderBy: { country: 'asc' } });
  const seat = await client.seat.findUnique({ where: { tvIdHash } });
  const licences = await client.licence.findMany({ where: { OR: [{ tvIdHash }, ...(householdId === null ? [] : [{ householdId }])] }, orderBy: { id: 'asc' } });
  const agreements = await client.termsAgreement.findMany({ where: { tvIdHash }, orderBy: [{ receivedAt: 'asc' }, { kind: 'asc' }] });
  return {
    tv:
      tv === null
        ? null
        : {
            platform: tv.platform,
            firstSeen: tv.firstSeen.getTime(),
            lockFrom: at(tv.lockFrom),
            lockCountry: tv.lockCountry,
            noTrial: tv.noTrial,
            blockedAt: at(tv.blockedAt),
            blockedWhy: tv.blockedWhy,
            warnWhy: tv.warnWhy,
            warnUntil: at(tv.warnUntil),
            lastCheckAt: at(tv.lastCheckAt),
            lastAppVersion: tv.lastAppVersion,
            country: tv.country,
            storeCountry: tv.storeCountry,
            vpnSeenAt: at(tv.vpnSeenAt),
            failedCodes: tv.failedCodes,
            failedTryAt: at(tv.failedTryAt),
          },
    countries: countries.map((row) => ({ country: row.country, firstSeen: row.firstSeen.getTime(), lastSeen: row.lastSeen.getTime(), checks: row.checks })),
    seat: seat === null ? null : { seat: seat.id, addedAt: seat.addedAt.getTime(), seenAt: seat.seenAt.getTime(), labelSealed: true },
    licences: licences.map((row) => ({
      id: row.id.toString(),
      kind: row.kind,
      store: row.store,
      until: at(row.until),
      createdAt: row.createdAt.getTime(),
      refundedAt: at(row.refundedAt),
      stoppedAt: at(row.stoppedAt),
      stopEnds: at(row.stopEnds),
      amount: row.amount,
      currency: row.currency,
      usd: row.usd === null ? null : row.usd.toFixed(2),
      country: row.country,
      region: row.region,
      channel: row.channel,
      termsVersion: row.termsVersion,
      agreedAt: at(row.agreedAt),
      of: row.tvIdHash === tvIdHash ? 'tv' : 'household',
    })),
    agreements: agreements.map((row) => ({ kind: row.kind, version: row.version, lang: row.lang, agreedAt: row.agreedAt.getTime(), receivedAt: row.receivedAt.getTime(), country: row.country, storeCountry: row.storeCountry })),
    household: householdId === null ? null : await householdHeld(client, householdId),
  };
}

async function householdHeld(client: PrismaClient, householdId: string): Promise<TvHeld['household']> {
  const home = await client.household.findUnique({ where: { id: householdId }, select: { createdAt: true } });
  if (home === null) return null;
  const sync = await client.syncSlot.aggregate({ where: { householdId }, _count: { _all: true }, _sum: { size: true } });
  const start = await client.paymentStart.findUnique({ where: { householdId }, select: { createdAt: true } });
  return {
    createdAt: home.createdAt.getTime(),
    tvs: await client.seat.count({ where: { householdId } }),
    syncCopies: sync._count._all,
    syncBytes: sync._sum.size ?? 0,
    mails: await client.buyerMail.count({ where: buyerRowsOf(householdId, await ordersOf(client, householdId)) }),
    paymentStarted: start === null ? null : start.createdAt.getTime(),
  };
}

/** What a page's token names: the TV, its household when it proved one, and the end time. */
export interface TvDataPageOf {
  readonly tvIdHash: string;
  readonly householdId: string | null;
  readonly until: number;
}

/** The page's token: good until `until`. */
export function tvDataPageToken(of: TvDataPageOf, secret: string): string {
  return signedId(TV_DATA_PAGE, `d${of.until.toString(36)}~${of.tvIdHash}${of.householdId === null ? '' : `~${of.householdId}`}`, secret);
}

/** What a signed token names, or null; `expired` once its time has passed. */
export function tvDataPageOf(token: string, secret: string, now: number): TvDataPageOf | 'expired' | null {
  const id = signedIdOf(TV_DATA_PAGE, token, secret);
  if (id === null) return null;
  const [end = '', tvIdHash = '', householdId] = id.slice(1).split('~');
  const until = parseInt(end, 36);
  if (!Number.isSafeInteger(until)) return null;
  return now >= until ? 'expired' : { tvIdHash, householdId: householdId ?? null, until };
}

/** `POST /v1/tv/data`: what is kept, and the page's address. */
export async function tvData(deps: TvDataDeps, request: Request): Promise<Response> {
  const asker = await askerOf(deps, request);
  if (asker instanceof Response) return asker;
  const held = await heldOf(deps.db(), asker.tvIdHash, asker.householdId);
  const secret = deps.secret();
  const page = secret === null ? null : `/data/${tvDataPageToken({ tvIdHash: asker.tvIdHash, householdId: asker.householdId, until: deps.now() + TV_DATA_PAGE_MS }, secret)}`;
  return json({ held, page }, 200, TV_CORS);
}

/** What the erase did inside its transaction. */
type Erased = { readonly kept: TvEraseKept[] } | 'blocked';

/** `POST /v1/tv/erase`: see the file's comment. */
export async function eraseTv(deps: TvDataDeps, request: Request): Promise<Response> {
  const asker = await askerOf(deps, request);
  if (asker instanceof Response) return asker;
  if (!asker.known) return json({ kept: [] } satisfies TvEraseResponse, 200, TV_CORS);
  const { tvIdHash } = asker;
  const client = deps.db();
  if (await refusalOf(client, tvIdHash, asker.householdId)) return apiError(403, 'blocked', TV_CORS);
  const now = deps.now();
  try {
    const erased = await client.$transaction(async (tx): Promise<Erased> => {
      let seatKept = false;
      const seat = await tx.seat.findUnique({ where: { tvIdHash }, select: { id: true, householdId: true } });
      if (seat !== null) {
        // Under the household's lock, as a removal: two erases at once can't both count four.
        const rows = await tx.$queryRaw<{ frozen: boolean; seatRemovals: Date[] }[]>`SELECT "frozenAt" IS NOT NULL AS "frozen", "seatRemovals" FROM "Household" WHERE "id" = ${seat.householdId} FOR UPDATE`;
        const home = rows[0];
        if (home === undefined || home.frozen) return 'blocked';
        const { counted, until } = seatRemovalsAt(home.seatRemovals, now);
        if (until !== null) {
          await tx.seat.update({ where: { id: seat.id }, data: ERASED_LABEL });
          seatKept = true;
        } else {
          await tx.seat.delete({ where: { id: seat.id } });
          await tx.household.update({ where: { id: seat.householdId }, data: { seatRemovals: { set: [...counted, new Date(now)] } } });
          if ((await tx.seat.count({ where: { householdId: seat.householdId } })) === 0) await eraseHouseholdDataIn(tx, seat.householdId, deps.blobs());
        }
      }
      await tx.paymentIssue.updateMany({ where: { tvIdHash }, data: { tvIdHash: null } });
      await clearTvRecordsIn(tx, [tvIdHash]);
      const homes = [...new Set([seat?.householdId, asker.householdId].filter((id): id is string => typeof id === 'string'))];
      const licences = await tx.licence.count({ where: { refundedAt: null, OR: [{ tvIdHash }, ...(homes.length === 0 ? [] : [{ householdId: { in: homes } }])] } });
      const kept: Readonly<Record<TvEraseKept, boolean>> = { 'trial-used': true, licence: licences > 0, agreement: (await tx.termsAgreement.count({ where: { tvIdHash } })) > 0, seat: seatKept };
      return { kept: TV_ERASE_KEPT.filter((what) => kept[what]) };
    }, { timeout: TV_ERASE_TIMEOUT_MS });
    if (erased === 'blocked') return apiError(403, 'blocked', TV_CORS);
    return json({ kept: erased.kept } satisfies TvEraseResponse, 200, TV_CORS);
  } catch (error) {
    // The files that went stay gone and the rows stay: pressing again finishes.
    if (error instanceof BlobDeleteFailed) return apiError(503, 'unavailable', TV_CORS);
    throw error;
  }
}

/** The process's dependencies. */
export function tvDataDeps(): TvDataDeps {
  const { blobs, limiter, rateSecret } = services();
  return { db, limiter, rateSecret, now: Date.now, blobs: () => blobs, secret: pageSecret };
}

/** The mail secret, or null while the mail setup can't be made. */
export function pageSecret(): string | null {
  try {
    return mailSetup().secret;
  } catch {
    return null;
  }
}

/** Runs a route's operation: 503 when the database or a service is missing or fails (only the error's kind is logged). */
export async function tvDataRoute(name: string, operation: (deps: TvDataDeps) => Promise<Response>, deps: () => TvDataDeps = tvDataDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    console.error(`tv-data: ${name} failed (${errorKind(error)})`);
    return apiError(503, 'unavailable', TV_CORS);
  }
}
