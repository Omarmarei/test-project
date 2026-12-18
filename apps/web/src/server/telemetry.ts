/**
 * Telemetry (architecture.md §3.2 and §3.4; RELAY step 33a): `POST /v1/telemetry` takes a batch
 * of events from one install and keeps each event the protocol can read as one row.
 *
 * **It keeps only what the schema keeps.** Never a URL, a host, a channel or VOD name, a login or
 * an IP address:
 * - each event is read on its own (`readTelemetryEvents`): one the server can't read, from a newer
 *   app say, is dropped and counted, and fields it doesn't know are stripped from the rest;
 * - a crash's stack, the one free text, is scrubbed again here (`scrubText`; the TV scrubbed it
 *   first, with the user's own logins, which the server never knows);
 * - the caller's address is used only for the rate limit, through `rateKey`.
 *
 * Rows live `TELEMETRY_TTL_MS` (90 days, §3.2 "Retention"); each post sweeps a bounded number of
 * older ones first. Every answer carries the TV's CORS and `no-store`.
 *
 * **What it keeps has a bound** (step 98d2), since the licences live in the same database: a UTC day
 * keeps so much of all callers and of one (`DayRoom`; past it 429, and the TV keeps its events), a
 * `capability` keeps `PROBES_MAX` probes, and the daily job lets the oldest days go early when the
 * table holds more than `TELEMETRY_KEEP_BYTES` (`trimTelemetry`).
 */
import type { TelemetryEvent } from '@lablo/protocol';
import { readTelemetryEvents, scrubText, TELEMETRY_BODY_MAX_BYTES, telemetryBatchSchema, telemetryEraseRequestSchema } from '@lablo/protocol';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import type { Amount } from './day-room';
import { DayRoom } from './day-room';
import { db } from './db';
import { errorKind } from './health';
import { apiError, callerKey, json, readBody, TV_CORS } from './http';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

/** How long an event is kept after it was received: 90 days. */
export const TELEMETRY_TTL_MS = 90 * 86_400_000;
/** How many old events one post may sweep. */
export const TELEMETRY_SWEEP_MAX = 1000;

/**
 * The rate limit per caller. A TV sends at most every 15 minutes and when it is hidden; several
 * TVs may share one address. Each instance counts its own (step 98d1).
 */
export const TELEMETRY_LIMIT: { readonly scope: string; readonly rule: RateRule } = { scope: 'telemetry', rule: { limit: 60, windowMs: 600_000, counted: 'here' } };

/** What a UTC day keeps of all callers: about 30 MB of the database with the indexes. */
export const TELEMETRY_DAY_ALL: Amount = { rows: 40_000, bytes: 20_000_000 };
/** What it keeps of one caller; a home's TVs send a few hundred events a day. */
export const TELEMETRY_DAY_CALLER: Amount = { rows: 5_000, bytes: 2_000_000 };
/** The probes a `capability` keeps: the app sends 4. */
export const PROBES_MAX = 16;
/** What the table may hold after the daily job, rows and indexes: under a third of Neon's free 1 GB. */
export const TELEMETRY_KEEP_BYTES = 300_000_000;
/** How many events one trim deletes at most: more than a day keeps. */
export const TELEMETRY_TRIM_MAX = 50_000;
/** What a row costs beside its own values: its header and its three index entries. */
export const TELEMETRY_ROW_BYTES = 120;

export interface TelemetryDeps {
  readonly db: () => PrismaClient;
  /** What the day still has room for. */
  readonly room: DayRoom;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
}

/** What a row's `data` keeps of an event: its fields but `kind` and `at`, a crash's stack scrubbed. */
export function eventData(event: TelemetryEvent): Prisma.InputJsonObject {
  const data: Record<string, unknown> = {};
  for (const key of Object.keys(event)) {
    if (key !== 'kind' && key !== 'at') data[key] = (event as unknown as Record<string, unknown>)[key];
  }
  if (event.kind === 'crash') data.stack = scrubText(event.stack);
  if (event.kind === 'capability') data.probes = firstProbes(event.probes);
  return data as Prisma.InputJsonObject;
}

/** The first `PROBES_MAX` of the probes (a loop: no `Object.fromEntries` needed). */
function firstProbes(probes: Readonly<Record<string, boolean | number>>): Record<string, boolean | number> {
  const kept: Record<string, boolean | number> = {};
  for (const name of Object.keys(probes).slice(0, PROBES_MAX)) kept[name] = probes[name]!;
  return kept;
}

/** The events received since `since`, and the bytes of their fields. */
export async function telemetryHeld(client: PrismaClient, since: Date): Promise<Amount> {
  const rows = await client.$queryRaw<{ rows: number; bytes: bigint }[]>`
    SELECT count(*)::int AS "rows", coalesce(sum(pg_column_size("data")), 0)::bigint AS "bytes" FROM "TelemetryEvent" WHERE "receivedAt" >= ${since}`;
  return { rows: rows[0]!.rows, bytes: Number(rows[0]!.bytes) };
}

/**
 * Deletes at most `max` events received `TELEMETRY_TTL_MS` or more ago, the oldest first. How many
 * went.
 */
export async function sweepTelemetry(deps: Pick<TelemetryDeps, 'db'>, now: number, max: number = TELEMETRY_SWEEP_MAX): Promise<number> {
  const cutoff = new Date(now - TELEMETRY_TTL_MS);
  return deps.db().$executeRaw`
    DELETE FROM "TelemetryEvent" WHERE "id" IN (
      SELECT "id" FROM "TelemetryEvent" WHERE "receivedAt" <= ${cutoff} ORDER BY "receivedAt", "id" LIMIT ${max}
    )`;
}

/**
 * When the table holds more than `keep` bytes, deletes its oldest events until the rest fit, whole
 * hours at a time and at most `max` rows. How many went. The size on disk answers first: it is never
 * under what the rows hold (the space of deleted rows is used again, not given back).
 */
export async function trimTelemetry(deps: Pick<TelemetryDeps, 'db'>, keep: number = TELEMETRY_KEEP_BYTES, max: number = TELEMETRY_TRIM_MAX): Promise<number> {
  const client = deps.db();
  const size = await client.$queryRaw<{ bytes: bigint }[]>`SELECT pg_total_relation_size('"TelemetryEvent"')::bigint AS "bytes"`;
  if (Number(size[0]!.bytes) <= keep) return 0;
  const hours = await client.$queryRaw<{ end: Date; bytes: bigint }[]>`
    SELECT date_trunc('hour', e."receivedAt") + interval '1 hour' AS "end", sum(pg_column_size(e.*) + ${TELEMETRY_ROW_BYTES}::int)::bigint AS "bytes"
    FROM "TelemetryEvent" AS e GROUP BY 1 ORDER BY 1 DESC`;
  let held = 0;
  for (const hour of hours) {
    held += Number(hour.bytes);
    if (held <= keep) continue;
    return client.$executeRaw`
      DELETE FROM "TelemetryEvent" WHERE "id" IN (
        SELECT "id" FROM "TelemetryEvent" WHERE "receivedAt" < ${hour.end} ORDER BY "receivedAt", "id" LIMIT ${max}
      )`;
  }
  return 0;
}

/** `POST /v1/telemetry`: the batch's readable events, one row each. */
export async function postTelemetry(deps: TelemetryDeps, request: Request): Promise<Response> {
  const caller = rateKey(TELEMETRY_LIMIT.scope, callerKey(request.headers), deps.rateSecret);
  const decision = await deps.limiter.limit(caller, TELEMETRY_LIMIT.rule);
  if (!decision.ok) return apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
  const wait = await deps.room.wait(caller);
  if (wait !== null) return apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds({ ok: false, retryAfterMs: wait }) });
  const body = await readBody(request, TELEMETRY_BODY_MAX_BYTES, telemetryBatchSchema, TV_CORS);
  if (!body.ok) return body.response;
  const { installId, platform, appVersion } = body.value;
  const { events, dropped } = readTelemetryEvents(body.value.events);
  const now = deps.now();
  await sweepTelemetry(deps, now);
  if (events.length > 0) {
    const receivedAt = new Date(now);
    const data = events.map((event) => ({ installId, kind: event.kind, platform, appVersion, data: eventData(event), at: new Date(event.at), receivedAt }));
    await deps.db().telemetryEvent.createMany({ data });
    deps.room.add(caller, { rows: data.length, bytes: data.reduce((bytes, row) => bytes + Buffer.byteLength(JSON.stringify(row.data)), 0) });
  }
  return json({ state: 'stored', stored: events.length, dropped }, 200, TV_CORS);
}

/** The erase's body: one install number. */
const TELEMETRY_ERASE_MAX_BYTES = 256;

/**
 * `POST /v1/telemetry/erase` ("Your data", legal run Task 11): every report of the install goes.
 * Counted with the reports themselves; the answer is the same whether any were kept.
 */
export async function eraseTelemetry(deps: TelemetryDeps, request: Request): Promise<Response> {
  const decision = await deps.limiter.limit(rateKey(TELEMETRY_LIMIT.scope, callerKey(request.headers), deps.rateSecret), TELEMETRY_LIMIT.rule);
  if (!decision.ok) return apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
  const body = await readBody(request, TELEMETRY_ERASE_MAX_BYTES, telemetryEraseRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  await deps.db().telemetryEvent.deleteMany({ where: { installId: body.value.installId } });
  return new Response(null, { status: 204, headers: { ...TV_CORS, 'cache-control': 'no-store' } });
}

/** A day's room over the table itself. */
export function telemetryRoom(client: () => PrismaClient, now: () => number): DayRoom {
  return new DayRoom({ all: TELEMETRY_DAY_ALL, caller: TELEMETRY_DAY_CALLER, read: (since) => telemetryHeld(client(), since), now });
}

/** This instance's: it lives as long as the process. */
const room = telemetryRoom(db, () => Date.now());

/** The process's dependencies: the database when asked, the day's room, the services and the clock. */
export function telemetryDeps(): TelemetryDeps {
  const { limiter, rateSecret } = services();
  return { db, room, limiter, rateSecret, now: Date.now };
}

/**
 * Runs the route's operation: 503 when the database or a service is missing or fails. Only the
 * error's kind reaches the log (no body is ever logged).
 */
export async function telemetryRoute(operation: (deps: TelemetryDeps) => Promise<Response>, deps: () => TelemetryDeps = telemetryDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    console.error(`telemetry: post failed (${errorKind(error)})`);
    return apiError(503, 'unavailable', TV_CORS);
  }
}
