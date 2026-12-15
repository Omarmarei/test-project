/**
 * The phone remote's typed code (ADR-017 "The typed code", RELAY step 78a2a). The TV gives a room
 * on the relay and a public key of that room's (step 78a2b's T2, never the QR's T) and shows the
 * short code it gets back; the phone page `/r` reads the room and the key for a typed code and
 * joins the room as a QR's phone would. The TV asks its user with the six digits before it lets in
 * a phone that came this way, so a server that hands out a key of its own gains nothing unseen.
 *
 * - **What the server keeps:** the code's SHA-256, the room id and the public key, for the code's
 *   `REMOTE_CODE_TTL_MS`. It never learns whether a phone joined, and the relay never sees the code.
 * - **The code** is pairing's (8 Crockford characters, 40 bits, `newPairCode`) in a namespace of its
 *   own: a pairing code typed on `/r` is unknown there, and the other way round.
 * - **Rate limits** per caller address (through `rateKey`, never the address): the TV's new codes,
 *   and the phone's reads, each read a guess.
 * - `createRemoteCode` answers any origin (the TV app); `remoteTarget` is the phone page's, same
 *   origin only.
 */
import { randomBytes } from 'node:crypto';
import { pairCode } from '@lablo/protocol';
import type { RemoteCodeResponse, RemoteTargetResponse } from '@lablo/protocol/relay';
import { REMOTE_CODE_TTL_MS, remoteCodeRequestSchema } from '@lablo/protocol/relay';
import type { PrismaClient } from '../generated/prisma/client';
import { db } from './db';
import { errorKind } from './health';
import { apiError, callerKey, json, readBody, TV_CORS } from './http';
import { codeHash, newPairCode, PAIR_CREATE_ATTEMPTS, PAIR_SMALL_BODY_BYTES } from './pair';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

const WINDOW_MS = 600_000;

/** Each route's rate limit per caller: its scope and rule. */
export const REMOTE_LIMITS: Readonly<Record<'create' | 'code', { readonly scope: string; readonly rule: RateRule }>> = {
  /** New codes (the TV: one per room, and one every few minutes while a code shows, step 78a2b). */
  create: { scope: 'remote-new', rule: { limit: 20, windowMs: WINDOW_MS } },
  /** A typed code read (the phone page). Each is a guess. */
  code: { scope: 'remote-code', rule: { limit: 30, windowMs: WINDOW_MS } },
};

export interface RemoteCodeDeps {
  readonly db: PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
  readonly random: (bytes: number) => Uint8Array;
}

function isUniqueClash(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
}

/** Counts the request against the caller's limit: null to go ahead, else the 429 answer. */
async function limited(deps: RemoteCodeDeps, request: Request, which: keyof typeof REMOTE_LIMITS, headers?: Readonly<Record<string, string>>): Promise<Response | null> {
  const { scope, rule } = REMOTE_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, callerKey(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { ...headers, 'retry-after': retryAfterSeconds(decision) });
}

/** Deletes the codes that have ended. How many went. */
export async function sweepRemoteCodes(deps: Pick<RemoteCodeDeps, 'db'>, now: number): Promise<number> {
  const { count } = await deps.db.remoteCode.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
  return count;
}

/** `POST /v1/remote`: a room and its key in; the code and its end out. */
export async function createRemoteCode(deps: RemoteCodeDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'create', TV_CORS);
  if (refused !== null) return refused;
  const body = await readBody(request, PAIR_SMALL_BODY_BYTES, remoteCodeRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const now = deps.now();
  await sweepRemoteCodes(deps, now);
  for (let attempt = 1; ; attempt++) {
    const code = newPairCode(deps.random(5));
    const exp = now + REMOTE_CODE_TTL_MS;
    try {
      await deps.db.remoteCode.create({
        data: { codeHash: codeHash(code), room: body.value.room, tvPk: body.value.tvPk, createdAt: new Date(now), expiresAt: new Date(exp) },
      });
    } catch (error) {
      // Another live code has these characters: make another.
      if (attempt < PAIR_CREATE_ATTEMPTS && isUniqueClash(error)) continue;
      throw error;
    }
    const answer: RemoteCodeResponse = { code, exp };
    return json(answer, 201, TV_CORS);
  }
}

/** `GET /v1/remote/:code`: the room and the TV's key for a typed code, while it works (same origin only). */
export async function remoteTarget(deps: RemoteCodeDeps, request: Request, code: string): Promise<Response> {
  const refused = await limited(deps, request, 'code');
  if (refused !== null) return refused;
  if (!pairCode.safeParse(code).success) return apiError(404, 'not_found');
  const row = await deps.db.remoteCode.findUnique({ where: { codeHash: codeHash(code) } });
  if (row === null || row.expiresAt.getTime() <= deps.now()) return apiError(404, 'not_found');
  const answer: RemoteTargetResponse = { room: row.room, tvPk: row.tvPk, exp: row.expiresAt.getTime() };
  return json(answer);
}

/** The process's dependencies: the database, the rate limiter, the clock and node's random bytes. */
export function remoteCodeDeps(): RemoteCodeDeps {
  const { limiter, rateSecret } = services();
  return { db: db(), limiter, rateSecret, now: Date.now, random: (bytes) => new Uint8Array(randomBytes(bytes)) };
}

/** Runs a route's operation: 503 when the database or a service is missing or fails (only the error's kind is logged). */
export async function remoteCodeRoute(
  name: string,
  operation: (deps: RemoteCodeDeps) => Promise<Response>,
  headers?: Readonly<Record<string, string>>,
  deps: () => RemoteCodeDeps = remoteCodeDeps,
): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    console.error(`remote: ${name} failed (${errorKind(error)})`);
    return apiError(503, 'unavailable', headers);
  }
}
