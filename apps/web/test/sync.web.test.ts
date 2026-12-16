import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys, SyncEnvelope, SyncKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, openSection, sealSection, syncKeys, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import type { SyncSection } from '@lablo/protocol/sync';
import { SYNC_CT_MAX_BYTES, SYNC_HOUSEHOLD_MAX_BYTES, SYNC_PULL_MAX_BYTES, SYNC_PUSH_MAX_BYTES, SYNC_SECTIONS, SYNC_SLOTS_MAX, syncPullResponseSchema, syncPushResponseSchema } from '@lablo/protocol/sync';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import * as pullRouteModule from '../src/app/v1/sync/pull/route';
import * as pushRouteModule from '../src/app/v1/sync/push/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import type { BlobStore } from '../src/server/blob-store';
import { MemoryBlobStore } from '../src/server/blob-store';
import { createDb } from '../src/server/db';
import { MemoryRateLimiter, rateKey } from '../src/server/rate-limit';
import { resetServices, services } from '../src/server/services';
import type { SyncDeps } from '../src/server/sync';
import { pullSync, pushSync, SYNC_LIMITS, SYNC_READ_TRIES, SYNC_SWEEP_MAX, SYNC_TTL_MS, syncBlobKey, syncRoute, sweepSync } from '../src/server/sync';

/**
 * Sync's server against a real Postgres (RELAY step 80b2, ADR-018 §C and §D): the seat's proof,
 * the pull, the push and its compare-and-set (two pushes on one base, raced from a second
 * connection), the caps, the sweep, the rate limits, and "the server holds only ciphertext". The
 * test plays the TVs with `@lablo/crypto`'s `syncKeys` and `sealSection`, as the sync worker will
 * (step 80e).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let blobs: MemoryBlobStore;
let limiter: MemoryRateLimiter;

function deps(changes: Partial<SyncDeps> = {}): SyncDeps {
  return { db: () => client, blobs, limiter, rateSecret: 'r'.repeat(32), now: () => clock, ...changes };
}

interface Home extends HouseholdKeys {
  readonly sync: SyncKeys;
}

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
/** A household's keys, as a TV derives them from its Lablo code (a random key stands in for scrypt's). */
function newHome(): Home {
  const hk = new Uint8Array(randomBytes(32));
  return { ...householdKeys(hk), sync: syncKeys(hk, SYNC_SECTIONS) };
}

/** The TV's row, as its first licence check makes it. */
async function known(tv: LicenceKeys): Promise<void> {
  await client.trial.create({ data: { tvIdHash: tv.tvIdHash, secretHash: tokenHash(tv.secret)!, platform: 'webos', firstSeen: new Date(T0) } });
}

/** The household's row, as its create makes it. */
async function household(home: Home): Promise<void> {
  await client.household.create({ data: { id: home.householdId, authHash: tokenHash(home.auth)!, createdAt: new Date(T0) } });
}

let seatCount = 0;
async function seat(tv: LicenceKeys, home: Home): Promise<void> {
  seatCount += 1;
  await client.seat.create({ data: { id: `seat-${seatCount}`, householdId: home.householdId, tvIdHash: tv.tvIdHash, labelNonce: 'n'.repeat(32), labelCt: 'c'.repeat(40) } });
}

/** A household and `count` TVs seated in it. */
async function seated(count = 1): Promise<{ home: Home; tvs: LicenceKeys[] }> {
  const home = newHome();
  await household(home);
  const tvs: LicenceKeys[] = [];
  for (let i = 0; i < count; i++) {
    const tv = newTv();
    await known(tv);
    await seat(tv, home);
    tvs.push(tv);
  }
  return { home, tvs };
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly cors: string | null;
  readonly cache: string | null;
  readonly retryAfter: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return { status: r.status, body: await r.json(), cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control'), retryAfter: r.headers.get('retry-after') };
}

const TV_ANSWER = { cors: '*', cache: 'no-store' };
const refusal = (status: number, error: string): Answer => ({ status, body: { error }, ...TV_ANSWER, retryAfter: null });

let addresses = 0;
/** A sync request from its own address (the routes' limits are per address), unless one is given. */
function request(path: 'pull' | 'push', body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  return new Request(`http://localhost:3100/v1/sync/${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

const proof = (tv: LicenceKeys, home: Home) => ({ tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth });

type PushSlots = Record<string, { base: number; envelope: SyncEnvelope }>;
const pull = (tv: LicenceKeys, home: Home, have: Record<string, number> = {}, d: SyncDeps = deps(), ip?: string): Promise<Answer> =>
  answer(pullSync(d, request('pull', { ...proof(tv, home), have }, ip)));
const push = (tv: LicenceKeys, home: Home, slots: PushSlots, d: SyncDeps = deps(), ip?: string): Promise<Answer> =>
  answer(pushSync(d, request('push', { ...proof(tv, home), slots }, ip)));

const slotOf = (home: Home, section: SyncSection): string => home.sync.slots[section]!;
/** A section's document sealed as the TV seals it (the gzip is the TV's: plain JSON here). */
const sealed = (home: Home, section: SyncSection, doc: unknown): SyncEnvelope => sealSection(utf8(JSON.stringify(doc)), home.sync.keys[section]!);
const opened = (home: Home, section: SyncSection, envelope: SyncEnvelope): unknown => JSON.parse(new TextDecoder().decode(openSection(envelope, home.sync.keys[section]!)!));
const doc = (n: number) => ({ v: 1, section: 'fav', rev: n, pruned: 0, items: { [`c${n}`]: { t: T0 + n } }, registers: {} });

/** The size the server keeps of an envelope: its JSON's bytes. */
const sizeOf = (envelope: SyncEnvelope): number => utf8(JSON.stringify(envelope)).length;
/** `{"v":1,"nonce":"<32>","ct":"<ct>"}`: 58 bytes around the ciphertext's characters. */
const ENVELOPE_OVERHEAD = 58;
/** An envelope whose JSON is exactly `size` bytes: the server never opens one. */
function envelopeOf(size: number, fill = 'A'): SyncEnvelope {
  const ct = size - ENVELOPE_OVERHEAD;
  if (ct % 4 === 1 || ct < 22) throw new RangeError(`no base64url text is ${ct} characters`);
  return { v: 1, nonce: 'B'.repeat(32), ct: fill.repeat(ct) };
}
/** A slot id of the household's own that no section has (the server can't tell). */
const otherSlot = (): string => toBase64Url(new Uint8Array(randomBytes(32)));

/** The household's rows as Prisma reads them, by slot. */
async function rows(home: Home): Promise<Record<string, { rev: number; blob: string; size: number; updatedAt: Date }>> {
  const found = await client.syncSlot.findMany({ where: { householdId: home.householdId } });
  return Object.fromEntries(found.map((row) => [row.slot, { rev: row.rev, blob: row.blob, size: row.size, updatedAt: row.updatedAt }]));
}

/** The household's sync floor (ADR-018 §D, step 80e3). */
async function floorOf(home: Home): Promise<number> {
  return (await client.household.findUniqueOrThrow({ where: { id: home.householdId }, select: { syncFloor: true } })).syncFloor;
}

/** The blob a slot's row names. */
async function blobOf(home: Home, slot: string): Promise<unknown> {
  const row = (await rows(home))[slot]!;
  const bytes = await blobs.get(syncBlobKey(home.householdId, slot, row.blob));
  return bytes === null ? null : JSON.parse(new TextDecoder().decode(bytes));
}

/** A pull's or push's 200, as the protocol reads it. */
function pulled(got: Answer): ReturnType<typeof syncPullResponseSchema.parse> {
  expect(got).toMatchObject({ status: 200, ...TV_ANSWER });
  return syncPullResponseSchema.parse(got.body);
}
function pushedOk(got: Answer): ReturnType<typeof syncPushResponseSchema.parse> {
  expect(got).toMatchObject({ status: 200, ...TV_ANSWER });
  return syncPushResponseSchema.parse(got.body);
}

async function wipe(): Promise<void> {
  for (const table of ['SyncSlot', 'Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
}

/** Until a connection waits on a lock (licence-household.web.test.ts's). */
async function untilWaiting(watcher: pg.Client): Promise<void> {
  for (let waited = 0; waited < 250; waited++) {
    const { rows: found } = await watcher.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
    if ((found as { n: number }[])[0]!.n > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('nothing waited on a lock');
}

/** Runs `hold` in a transaction on a second connection, then `meanwhile` until it waits on that transaction's locks, then commits. */
async function whileHeld<T>(hold: (held: pg.Client) => Promise<void>, meanwhile: () => Promise<T>): Promise<T> {
  const holder = new pg.Client({ connectionString: url });
  const watcher = new pg.Client({ connectionString: url });
  await holder.connect();
  await watcher.connect();
  try {
    await holder.query('BEGIN');
    await hold(holder);
    const waiting = meanwhile();
    await untilWaiting(watcher);
    await holder.query('COMMIT');
    return await waiting;
  } finally {
    await holder.end();
    await watcher.end();
  }
}

/** The household's row locked, as a push or the sweep locks it. */
const lockOf = (held: pg.Client, home: Home) => held.query('SELECT 1 FROM "Household" WHERE "id" = $1 FOR UPDATE', [home.householdId]);
/** A timestamp as node-postgres should send it (it would send a Date as local time). */
const pgTime = (ms: number): string => new Date(ms).toISOString().replace('Z', '');

/** The blob store with a hook before each `get` (the hook may write through the store itself). */
function hooked(beforeGet: (call: number) => Promise<void>): BlobStore {
  let calls = 0;
  return {
    put: (key, bytes) => blobs.put(key, bytes),
    get: async (key) => {
      calls += 1;
      await beforeGet(calls);
      return blobs.get(key);
    },
    delete: (key) => blobs.delete(key),
    presignPut: (key, size, ttlMs) => blobs.presignPut(key, size, ttlMs),
    presignGet: (key, ttlMs) => blobs.presignGet(key, ttlMs),
    ping: () => blobs.ping(),
  };
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await wipe();
  await client.$disconnect();
  await raw.end();
});

beforeEach(async () => {
  await wipe();
  clock = T0;
  blobs = new MemoryBlobStore({ now: () => clock });
  limiter = new MemoryRateLimiter({ now: () => clock });
});

afterEach(() => vi.restoreAllMocks());

describe('the seat’s proof (ADR-018 §C)', () => {
  /** Each refusal, on both routes, and nothing written. */
  async function refusedBoth(tv: LicenceKeys, home: Home, expected: Answer): Promise<void> {
    const slot = slotOf(home, 'fav');
    expect(await pull(tv, home)).toStrictEqual(expected);
    expect(await push(tv, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } })).toStrictEqual(expected);
    expect([await client.syncSlot.count(), blobs.size]).toStrictEqual([0, 0]);
  }

  it('answers a TV seated in the household, with its auth', async () => {
    const { home, tvs } = await seated();
    expect(pulled(await pull(tvs[0]!, home))).toStrictEqual({ now: T0, floor: 0, slots: {} });
  });

  it('refuses a TV the server has never seen (401), before the household', async () => {
    const { home } = await seated();
    await refusedBoth(newTv(), home, refusal(401, 'unauthorized'));
    await refusedBoth(newTv(), newHome(), refusal(401, 'unauthorized'));
  });

  it('refuses another secret for a known TV (401), another known TV’s too', async () => {
    const { home, tvs } = await seated(2);
    const other = (await seated()).tvs[0]!;
    for (const { secret } of [newTv(), other, tvs[1]!]) await refusedBoth({ ...tvs[0]!, secret }, home, refusal(401, 'unauthorized'));
  });

  it('answers 404 for a household the server doesn’t know, to a known TV', async () => {
    const { tvs } = await seated();
    await refusedBoth(tvs[0]!, newHome(), refusal(404, 'not_found'));
  });

  it('refuses another auth for the household (401), another household’s too', async () => {
    const { home, tvs } = await seated();
    const other = (await seated()).home;
    for (const { auth } of [newHome(), other]) await refusedBoth(tvs[0]!, { ...home, auth }, refusal(401, 'unauthorized'));
  });

  it('refuses a TV seated in another household, though it holds this one’s code (401)', async () => {
    const { home } = await seated();
    const { tvs } = await seated();
    await refusedBoth(tvs[0]!, home, refusal(401, 'unauthorized'));
  });

  it('refuses a known TV with no seat: one only typed the code to see its TVs (401)', async () => {
    const { home } = await seated();
    const tv = newTv();
    await known(tv);
    await refusedBoth(tv, home, refusal(401, 'unauthorized'));
  });

  it('refuses a removed TV at its next call (401): it stops syncing, and the household’s slots stay', async () => {
    const { home, tvs } = await seated(2);
    const [kept, removed] = tvs as [LicenceKeys, LicenceKeys];
    const slot = slotOf(home, 'fav');
    pushedOk(await push(removed, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    await client.seat.delete({ where: { tvIdHash: removed.tvIdHash } });
    expect(await pull(removed, home)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await push(removed, home, { [slot]: { base: 1, envelope: sealed(home, 'fav', doc(2)) } })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(pulled(await pull(kept, home)).slots[slot]).toMatchObject({ rev: 1 });
  });

  it('refuses a TV the panel blocked, and each TV of a household it froze (403), once they have proved who they are; what is kept stays, and they sync on when it ends (step 98e1)', async () => {
    const { home, tvs } = await seated(2);
    const [tv, other] = tvs as [LicenceKeys, LicenceKeys];
    const slot = slotOf(home, 'fav');
    const slots = (base: number): PushSlots => ({ [slot]: { base, envelope: sealed(home, 'fav', doc(base + 1)) } });
    pushedOk(await push(tv, home, slots(0)));
    const block = (blockedAt: Date | null) => client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt } });
    const freeze = (frozenAt: Date | null) => client.household.update({ where: { id: home.householdId }, data: { frozenAt } });

    await block(new Date(T0));
    expect([await pull(tv, home), await push(tv, home, slots(1))]).toStrictEqual([refusal(403, 'blocked'), refusal(403, 'blocked')]);
    expect(pulled(await pull(other, home)).slots[slot]).toMatchObject({ rev: 1 });
    await block(null);

    await freeze(new Date(T0));
    for (const each of tvs) expect([await pull(each, home), await push(each, home, slots(1))]).toStrictEqual([refusal(403, 'blocked'), refusal(403, 'blocked')]);
    // Without the proof the answer tells nothing of the freeze.
    expect(await pull({ ...tv, secret: newTv().secret }, home)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await pull(tv, { ...home, auth: newHome().auth })).toStrictEqual(refusal(401, 'unauthorized'));
    await freeze(null);
    expect(pulled(await pull(tv, home)).slots[slot]).toMatchObject({ rev: 1 });
    pushedOk(await push(tv, home, slots(1)));
  });
});

describe('the bodies', () => {
  it('refuse a pull over 4 KB and a push over 1 MB (413), JSON that isn’t (400), and what the schema refuses (400)', async () => {
    const { home, tvs } = await seated();
    const tv = tvs[0]!;
    const pad = (bytes: number) => ' '.repeat(bytes);
    const pullBody = JSON.stringify({ ...proof(tv, home), have: {} });
    expect(await answer(pullSync(deps(), request('pull', pullBody + pad(SYNC_PULL_MAX_BYTES - pullBody.length))))).toMatchObject({ status: 200 });
    expect(await answer(pullSync(deps(), request('pull', pullBody + pad(SYNC_PULL_MAX_BYTES - pullBody.length + 1))))).toStrictEqual(refusal(413, 'too_large'));
    const pushBody = JSON.stringify({ ...proof(tv, home), slots: { [slotOf(home, 'fav')]: { base: 0, envelope: envelopeOf(200) } } });
    expect(await answer(pushSync(deps(), request('push', pushBody + pad(SYNC_PUSH_MAX_BYTES - pushBody.length + 1))))).toStrictEqual(refusal(413, 'too_large'));
    expect(await answer(pushSync(deps(), request('push', pushBody + pad(SYNC_PUSH_MAX_BYTES - pushBody.length))))).toMatchObject({ status: 200 });
    expect(await answer(pullSync(deps(), request('pull', '{"tvId":')))).toStrictEqual(refusal(400, 'bad_request'));
    // No slot, a revision of 0 in `have`, 17 slots, an envelope of another format.
    expect(await answer(pushSync(deps(), request('push', { ...proof(tv, home), slots: {} })))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await pull(tv, home, { [slotOf(home, 'fav')]: 0 })).toStrictEqual(refusal(400, 'bad_request'));
    const seventeen = Object.fromEntries(Array.from({ length: SYNC_SLOTS_MAX + 1 }, () => [otherSlot(), { base: 0, envelope: envelopeOf(200) }]));
    expect(await push(tv, home, seventeen)).toStrictEqual(refusal(400, 'bad_request'));
    expect(await push(tv, home, { [otherSlot()]: { base: 0, envelope: { ...envelopeOf(200), v: 2 as 1 } } })).toStrictEqual(refusal(400, 'bad_request'));
    expect(await client.syncSlot.count()).toBe(1);
  });
});

describe('POST /v1/sync/push', () => {
  it('stores a new slot at revision 1: the envelope in its blob, the row with its size and the push’s time', async () => {
    const { home, tvs } = await seated();
    const slot = slotOf(home, 'fav');
    const envelope = sealed(home, 'fav', doc(1));
    expect(pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope } }))).toStrictEqual({ now: T0, slots: { [slot]: { state: 'stored', rev: 1 } } });
    const row = (await rows(home))[slot]!;
    expect(row).toMatchObject({ rev: 1, size: sizeOf(envelope), updatedAt: new Date(T0) });
    expect(row.blob).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(blobs.keys()).toStrictEqual([syncBlobKey(home.householdId, slot, row.blob)]);
    expect(await blobOf(home, slot)).toStrictEqual(envelope);
  });

  it('keeps only the envelope’s own fields: what else the TV sent never reaches the blob', async () => {
    const { home, tvs } = await seated();
    const slot = slotOf(home, 'fav');
    const envelope = sealed(home, 'fav', doc(1));
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: { ...envelope, note: 'stray-marker' } as SyncEnvelope } }));
    expect(await blobOf(home, slot)).toStrictEqual(envelope);
    expect(Buffer.from((await blobs.get(blobs.keys()[0]!))!).toString('latin1')).not.toContain('stray-marker');
  });

  it('moves a slot from its base to the next revision under a new blob, and the old blob goes', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    const first = (await rows(home))[slot]!.blob;
    clock = T0 + 60_000;
    const second = sealed(home, 'fav', doc(2));
    expect(pushedOk(await push(tvs[1]!, home, { [slot]: { base: 1, envelope: second } }))).toStrictEqual({ now: T0 + 60_000, slots: { [slot]: { state: 'stored', rev: 2 } } });
    const row = (await rows(home))[slot]!;
    expect(row).toMatchObject({ rev: 2, size: sizeOf(second), updatedAt: new Date(T0 + 60_000) });
    expect(row.blob).not.toBe(first);
    expect(blobs.keys()).toStrictEqual([syncBlobKey(home.householdId, slot, row.blob)]);
    expect(await blobOf(home, slot)).toStrictEqual(second);
  });

  it('answers a push on a stale base with a conflict and the revision now, writing no blob', async () => {
    const { home, tvs } = await seated();
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 1, envelope: sealed(home, 'fav', doc(2)) } }));
    const before = await rows(home);
    const puts = vi.spyOn(blobs, 'put');
    expect(pushedOk(await push(tvs[0]!, home, { [slot]: { base: 1, envelope: sealed(home, 'fav', doc(3)) } })).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 2 } });
    expect(pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(3)) } })).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 2 } });
    expect(pushedOk(await push(tvs[0]!, home, { [slot]: { base: 5, envelope: sealed(home, 'fav', doc(3)) } })).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 2 } });
    // A base for a slot the household doesn't have: the revision now is 0.
    const other = slotOf(home, 'lineup');
    expect(pushedOk(await push(tvs[0]!, home, { [other]: { base: 3, envelope: sealed(home, 'lineup', doc(1)) } })).slots).toStrictEqual({ [other]: { state: 'conflict', rev: 0 } });
    expect(puts).not.toHaveBeenCalled();
    expect(await rows(home)).toStrictEqual(before);
    expect(blobs.size).toBe(1);
  });

  it('checks and writes each slot on its own: one stored, one in conflict, in one push', async () => {
    const { home, tvs } = await seated();
    const [fav, lineup, watch] = [slotOf(home, 'fav'), slotOf(home, 'lineup'), slotOf(home, 'watch')];
    pushedOk(await push(tvs[0]!, home, { [fav]: { base: 0, envelope: sealed(home, 'fav', doc(1)) }, [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(1)) } }));
    const got = pushedOk(
      await push(tvs[0]!, home, {
        [fav]: { base: 1, envelope: sealed(home, 'fav', doc(2)) },
        [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(2)) },
        [watch]: { base: 0, envelope: sealed(home, 'watch', doc(1)) },
      }),
    );
    expect(got.slots).toStrictEqual({ [fav]: { state: 'stored', rev: 2 }, [lineup]: { state: 'conflict', rev: 1 }, [watch]: { state: 'stored', rev: 1 } });
    expect(Object.fromEntries(Object.entries(await rows(home)).map(([slot, row]) => [slot, row.rev]))).toStrictEqual({ [fav]: 2, [lineup]: 1, [watch]: 1 });
    expect(blobs.size).toBe(3);
  });

  it('writes its own household’s slot only, where another has one of the same id (step 98e1)', async () => {
    const a = await seated();
    const b = await seated();
    const slot = slotOf(a.home, 'fav');
    const envelope = (n: number): SyncEnvelope => sealed(a.home, 'fav', doc(n));
    pushedOk(await push(a.tvs[0]!, a.home, { [slot]: { base: 0, envelope: envelope(1) } }));
    pushedOk(await push(b.tvs[0]!, b.home, { [slot]: { base: 0, envelope: envelope(2) } }));
    const before = await client.syncSlot.findMany({ where: { householdId: a.home.householdId } });
    pushedOk(await push(b.tvs[0]!, b.home, { [slot]: { base: 1, envelope: envelope(3) } }));
    expect(await client.syncSlot.findMany({ where: { householdId: a.home.householdId } })).toStrictEqual(before);
    expect(opened(a.home, 'fav', pulled(await pull(a.tvs[0]!, a.home)).slots[slot]!.envelope!)).toStrictEqual(doc(1));
    expect(pulled(await pull(b.tvs[0]!, b.home)).slots[slot]).toMatchObject({ rev: 2 });
  });

  it('keeps no TV in the row: its six columns name none', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    const { rows: found } = await raw.query(`SELECT row_to_json(t)::text AS j FROM "SyncSlot" t`);
    const text = (found as { j: string }[]).map((row) => row.j).join('\n');
    for (const tv of tvs) for (const value of [tv.tvId, tv.tvIdHash, tv.secret]) expect(text).not.toContain(value);
    expect(Object.keys(JSON.parse((found as { j: string }[])[0]!.j) as object).sort()).toStrictEqual(['blob', 'householdId', 'rev', 'size', 'slot', 'updatedAt']);
  });
});

describe('two pushes on one base (a second connection holds the household)', () => {
  it('give one `stored` and one `conflict` with the revision now; the losing blob goes, the winner’s stays', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    const winner = (await rows(home))[slot]!.blob;
    // The other push, as the server makes it: under the household's lock, its row moved to 2.
    const answered = await whileHeld(
      async (held) => {
        await lockOf(held, home);
        await held.query('UPDATE "SyncSlot" SET "rev" = 2, "updatedAt" = $1 WHERE "householdId" = $2 AND "slot" = $3', [pgTime(T0 + 1000), home.householdId, slot]);
      },
      () => push(tvs[1]!, home, { [slot]: { base: 1, envelope: sealed(home, 'fav', doc(2)) } }),
    );
    expect(pushedOk(answered).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 2 } });
    expect((await rows(home))[slot]).toMatchObject({ rev: 2, blob: winner });
    expect(blobs.keys()).toStrictEqual([syncBlobKey(home.householdId, slot, winner)]);
  });

  it('on base 0: a row made meanwhile wins, and this push is a conflict at revision 1', async () => {
    const { home, tvs } = await seated();
    const slot = slotOf(home, 'fav');
    const answered = await whileHeld(
      async (held) => {
        await lockOf(held, home);
        await held.query('INSERT INTO "SyncSlot" ("householdId", "slot", "rev", "blob", "size", "updatedAt") VALUES ($1, $2, 1, $3, 100, $4)', [home.householdId, slot, 'w'.repeat(22), pgTime(T0)]);
      },
      () => push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }),
    );
    expect(pushedOk(answered).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 1 } });
    expect((await rows(home))[slot]).toMatchObject({ rev: 1, blob: 'w'.repeat(22), size: 100 });
    expect(blobs.size).toBe(0);
  });

  it('on the floor: a sweep that raised it meanwhile makes this push a conflict at the new floor (step 80e3)', async () => {
    const { home, tvs } = await seated();
    const slot = slotOf(home, 'fav');
    const answered = await whileHeld(
      async (held) => {
        await lockOf(held, home);
        await held.query('UPDATE "Household" SET "syncFloor" = 4 WHERE "id" = $1', [home.householdId]);
      },
      () => push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }),
    );
    expect(pushedOk(answered).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 4 } });
    expect(await rows(home)).toStrictEqual({});
    expect(blobs.size).toBe(0);
  });

  it('at once from two TVs: exactly one is stored', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    for (const base of [0, 1]) {
      const both = await Promise.all(tvs.map((tv, i) => push(tv, home, { [slot]: { base, envelope: sealed(home, 'fav', doc(10 * base + i)) } })));
      const states = both.map((got) => pushedOk(got).slots[slot]!);
      expect(states.map((state) => state.state).sort()).toStrictEqual(['conflict', 'stored']);
      expect(states.map((state) => state.rev)).toStrictEqual([base + 1, base + 1]);
    }
    expect(blobs.keys()).toStrictEqual([syncBlobKey(home.householdId, slot, (await rows(home))[slot]!.blob)]);
  });
});

describe('the caps (413)', () => {
  it('store up to 16 slots; a 17th is refused whole', async () => {
    const { home, tvs } = await seated();
    const sixteen: PushSlots = Object.fromEntries(Array.from({ length: SYNC_SLOTS_MAX }, () => [otherSlot(), { base: 0, envelope: envelopeOf(200) }]));
    expect(Object.values(pushedOk(await push(tvs[0]!, home, sixteen)).slots)).toHaveLength(16);
    const kept = await rows(home);
    const [first] = Object.keys(sixteen);
    expect(await push(tvs[0]!, home, { [first!]: { base: 1, envelope: envelopeOf(300) }, [otherSlot()]: { base: 0, envelope: envelopeOf(200) } })).toStrictEqual(refusal(413, 'too_large'));
    expect(await rows(home)).toStrictEqual(kept);
    expect(blobs.size).toBe(16);
    // A slot already there may still change.
    expect(pushedOk(await push(tvs[0]!, home, { [first!]: { base: 1, envelope: envelopeOf(300) } })).slots).toStrictEqual({ [first!]: { state: 'stored', rev: 2 } });
  });

  it('store up to 2 MB together, a slot replaced counting at its new size; a byte more is refused whole', async () => {
    const { home, tvs } = await seated();
    const biggest = SYNC_CT_MAX_BYTES * (4 / 3) + ENVELOPE_OVERHEAD;
    expect(sizeOf(envelopeOf(biggest))).toBe(biggest);
    const big = Array.from({ length: 4 }, otherSlot);
    for (const slot of big) pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: envelopeOf(biggest) } }));
    const last = otherSlot();
    const rest = SYNC_HOUSEHOLD_MAX_BYTES - 4 * biggest;
    expect(pushedOk(await push(tvs[0]!, home, { [last]: { base: 0, envelope: envelopeOf(rest) } })).slots[last]).toStrictEqual({ state: 'stored', rev: 1 });
    expect(Object.values(await rows(home)).reduce((sum, row) => sum + row.size, 0)).toBe(SYNC_HOUSEHOLD_MAX_BYTES);
    // At the cap: the same size again is stored (a replaced slot counts once), one byte more isn't.
    expect(pushedOk(await push(tvs[0]!, home, { [last]: { base: 1, envelope: envelopeOf(rest, 'Q') } })).slots[last]).toStrictEqual({ state: 'stored', rev: 2 });
    expect(await push(tvs[0]!, home, { [last]: { base: 2, envelope: envelopeOf(rest + 1) } })).toStrictEqual(refusal(413, 'too_large'));
    expect(await push(tvs[0]!, home, { [otherSlot()]: { base: 0, envelope: envelopeOf(100) } })).toStrictEqual(refusal(413, 'too_large'));
    expect((await rows(home))[last]).toMatchObject({ rev: 2, size: rest });
    expect(blobs.size).toBe(5);
  });

  it('are checked again under the household’s lock: slots added meanwhile refuse this push, and its blob goes', async () => {
    const { home, tvs } = await seated();
    const answered = await whileHeld(
      async (held) => {
        await lockOf(held, home);
        await held.query('INSERT INTO "SyncSlot" ("householdId", "slot", "rev", "blob", "size", "updatedAt") VALUES ($1, $2, 1, $3, $4, $5)', [home.householdId, otherSlot(), 'w'.repeat(22), SYNC_HOUSEHOLD_MAX_BYTES - 150, pgTime(T0)]);
      },
      () => push(tvs[0]!, home, { [slotOf(home, 'fav')]: { base: 0, envelope: envelopeOf(200) } }),
    );
    expect(answered).toStrictEqual(refusal(413, 'too_large'));
    expect(Object.keys(await rows(home))).toHaveLength(1);
    expect(blobs.size).toBe(0);
  });
});

describe('POST /v1/sync/pull', () => {
  it('answers each of the household’s slots: its envelope where the TV’s revision differs, none where it is the same', async () => {
    const { home, tvs } = await seated(2);
    const [fav, lineup] = [slotOf(home, 'fav'), slotOf(home, 'lineup')];
    const favDoc = { ...doc(1), items: { c1: { t: T0, list: 'Family' } } };
    pushedOk(await push(tvs[0]!, home, { [fav]: { base: 0, envelope: sealed(home, 'fav', favDoc) }, [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(1)) } }));
    clock = T0 + 60_000;
    pushedOk(await push(tvs[0]!, home, { [lineup]: { base: 1, envelope: sealed(home, 'lineup', doc(2)) } }));
    clock = T0 + 120_000;
    const all = pulled(await pull(tvs[1]!, home));
    expect(all.now).toBe(T0 + 120_000);
    // A household never swept: its floor is 0.
    expect(all.floor).toBe(0);
    expect(Object.keys(all.slots).sort()).toStrictEqual([fav, lineup].sort());
    expect(all.slots[fav]).toMatchObject({ rev: 1, at: T0 });
    expect(all.slots[lineup]).toMatchObject({ rev: 2, at: T0 + 60_000 });
    // The envelopes open with their sections' keys, only theirs.
    expect(opened(home, 'fav', all.slots[fav]!.envelope!)).toStrictEqual(favDoc);
    expect(opened(home, 'lineup', all.slots[lineup]!.envelope!)).toStrictEqual(doc(2));
    expect(openSection(all.slots[fav]!.envelope!, home.sync.keys.lineup!)).toBeNull();
    // The TV has fav at 1 and lineup at 1: only lineup's envelope comes.
    const some = pulled(await pull(tvs[1]!, home, { [fav]: 1, [lineup]: 1, [otherSlot()]: 4 }));
    expect(some.slots).toStrictEqual({ [fav]: { rev: 1, at: T0 }, [lineup]: { rev: 2, at: T0 + 60_000, envelope: all.slots[lineup]!.envelope } });
  });

  it('answers only its own household’s slots', async () => {
    const a = await seated();
    const b = await seated();
    pushedOk(await push(a.tvs[0]!, a.home, { [slotOf(a.home, 'fav')]: { base: 0, envelope: sealed(a.home, 'fav', doc(1)) } }));
    expect(pulled(await pull(b.tvs[0]!, b.home)).slots).toStrictEqual({});
    expect(Object.keys(pulled(await pull(a.tvs[0]!, a.home)).slots)).toStrictEqual([slotOf(a.home, 'fav')]);
  });

  it('meets a blob a push has just replaced: it reads the row again and answers the new revision', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    const second = sealed(home, 'fav', doc(2));
    const store = hooked(async (call) => {
      // Between the pull's read of the row and of its blob, another TV's push replaces both.
      if (call === 1) pushedOk(await push(tvs[0]!, home, { [slot]: { base: 1, envelope: second } }));
    });
    expect(pulled(await pull(tvs[1]!, home, {}, deps({ blobs: store }))).slots).toStrictEqual({ [slot]: { rev: 2, at: T0, envelope: second } });
  });

  it('meets a replaced blob at the TV’s own new revision: no envelope then', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    const store = hooked(async (call) => {
      if (call === 1) pushedOk(await push(tvs[0]!, home, { [slot]: { base: 1, envelope: sealed(home, 'fav', doc(2)) } }));
    });
    expect(pulled(await pull(tvs[0]!, home, { [slot]: 2 }, deps({ blobs: store }))).slots).toStrictEqual({ [slot]: { rev: 2, at: T0 } });
  });

  it('meets a slot swept meanwhile: it leaves the slot out, with the floor it read before the slots', async () => {
    const { home, tvs } = await seated();
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    clock = T0 + SYNC_TTL_MS;
    const store = hooked(async (call) => {
      if (call === 1) expect(await sweepSync(deps(), clock)).toBe(1);
    });
    // The answer is as before the sweep, less the slot: the TV's push on floor 0 is then a
    // conflict at the new floor, and it pulls again.
    expect(pulled(await pull(tvs[0]!, home, {}, deps({ blobs: store })))).toStrictEqual({ now: clock, floor: 0, slots: {} });
    expect(await floorOf(home)).toBe(1);
    expect(pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } })).slots).toStrictEqual({ [slot]: { state: 'conflict', rev: 1 } });
  });

  it('gives up on a slot that changes under each of its reads, and on a row whose blob is missing (503 at the route)', async () => {
    const { home, tvs } = await seated(2);
    const slot = slotOf(home, 'fav');
    pushedOk(await push(tvs[0]!, home, { [slot]: { base: 0, envelope: sealed(home, 'fav', doc(1)) } }));
    let rev = 1;
    const busy = hooked(async () => {
      pushedOk(await push(tvs[0]!, home, { [slot]: { base: rev, envelope: sealed(home, 'fav', doc(rev + 1)) } }));
      rev += 1;
    });
    await expect(pullSync(deps({ blobs: busy }), request('pull', { ...proof(tvs[1]!, home), have: {} }))).rejects.toThrow('a sync slot kept changing');
    expect(rev).toBe(1 + SYNC_READ_TRIES);
    await blobs.delete(blobs.keys()[0]!);
    await expect(pullSync(deps(), request('pull', { ...proof(tvs[1]!, home), have: {} }))).rejects.toThrow('a sync slot’s blob is missing');
  });
});

describe('a failure', () => {
  it('of a blob write leaves the row and the old blob as they were, and no new blob', async () => {
    const { home, tvs } = await seated();
    const [fav, lineup] = [slotOf(home, 'fav'), slotOf(home, 'lineup')];
    const first = sealed(home, 'fav', doc(1));
    pushedOk(await push(tvs[0]!, home, { [fav]: { base: 0, envelope: first } }));
    const before = await rows(home);
    const keys = blobs.keys();
    let puts = 0;
    const failing: BlobStore = {
      ...hooked(() => Promise.resolve()),
      put: async (key, bytes) => {
        puts += 1;
        // The second slot's write fails: the first slot's new blob is already written.
        if (puts === 2) throw new Error('the store is down');
        await blobs.put(key, bytes);
      },
    };
    await expect(pushSync(deps({ blobs: failing }), request('push', { ...proof(tvs[0]!, home), slots: { [fav]: { base: 1, envelope: sealed(home, 'fav', doc(2)) }, [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(1)) } } }))).rejects.toThrow('the store is down');
    expect(puts).toBe(2);
    expect(await rows(home)).toStrictEqual(before);
    expect(blobs.keys()).toStrictEqual(keys);
    expect(pulled(await pull(tvs[0]!, home)).slots[fav]).toMatchObject({ rev: 1, envelope: first });
  });

  it('of the database after the blobs are written leaves no new blob', async () => {
    const { home, tvs } = await seated();
    const failing = (): PrismaClient => new Proxy(client, { get: (target, key) => (key === '$transaction' ? () => Promise.reject(new Error('the database is down')) : Reflect.get(target, key)) });
    await expect(pushSync(deps({ db: failing }), request('push', { ...proof(tvs[0]!, home), slots: { [slotOf(home, 'fav')]: { base: 0, envelope: envelopeOf(200) } } }))).rejects.toThrow('the database is down');
    expect([await client.syncSlot.count(), blobs.size]).toStrictEqual([0, 0]);
  });
});

describe('the sweep', () => {
  /** A household with one slot written at `at`. */
  async function slotAt(at: number): Promise<{ home: Home; tvs: LicenceKeys[] }> {
    const made = await seated();
    clock = at;
    pushedOk(await push(made.tvs[0]!, made.home, { [slotOf(made.home, 'fav')]: { base: 0, envelope: sealed(made.home, 'fav', doc(1)) } }));
    return made;
  }

  it('deletes a household’s slots and blobs 180 days after its latest push, not a millisecond before', async () => {
    expect(SYNC_TTL_MS).toBe(180 * DAY);
    const idle = await slotAt(T0);
    const lineup = slotOf(idle.home, 'lineup');
    clock = T0 + DAY;
    pushedOk(await push(idle.tvs[0]!, idle.home, { [lineup]: { base: 0, envelope: sealed(idle.home, 'lineup', doc(1)) } }));
    const recent = await slotAt(T0 + 2 * DAY);
    // A slot unchanged for 180 days stays while the household's latest push is younger.
    expect(await sweepSync(deps(), T0 + 180 * DAY)).toBe(0);
    expect(await sweepSync(deps(), T0 + 181 * DAY - 1)).toBe(0);
    expect(await sweepSync(deps(), T0 + 181 * DAY)).toBe(2);
    expect(await rows(idle.home)).toStrictEqual({});
    expect(Object.keys(await rows(recent.home))).toHaveLength(1);
    expect(blobs.keys()).toStrictEqual([syncBlobKey(recent.home.householdId, slotOf(recent.home, 'fav'), (await rows(recent.home))[slotOf(recent.home, 'fav')]!.blob)]);
    // The household, its seats and its TVs stay: only sync's slots go.
    expect(await client.seat.count({ where: { householdId: idle.home.householdId } })).toBe(1);
  });

  it('runs at each push, of any household, at most 20 households, the longest idle first', async () => {
    expect(SYNC_SWEEP_MAX).toBe(20);
    const homes = [];
    for (let i = 0; i < 3; i++) homes.push(await slotAt(T0 + i * 1000));
    expect(await sweepSync(deps(), T0 + 200 * DAY, 2)).toBe(2);
    expect(Object.keys(await rows(homes[0]!.home))).toHaveLength(0);
    expect(Object.keys(await rows(homes[1]!.home))).toHaveLength(0);
    expect(Object.keys(await rows(homes[2]!.home))).toHaveLength(1);
    // Another household's push sweeps the last one.
    const other = await slotAt(T0 + 200 * DAY);
    expect(Object.keys(await rows(homes[2]!.home))).toHaveLength(0);
    expect(blobs.size).toBe(1);
    expect(Object.keys(await rows(other.home))).toHaveLength(1);
  });

  it('never refuses the push it runs in: the store’s failure is one log line', async () => {
    await slotAt(T0);
    vi.spyOn(blobs, 'delete').mockRejectedValue(new TypeError('https://files.example/secret'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const other = await slotAt(T0 + 200 * DAY);
    expect(errors.mock.calls).toStrictEqual([['sync: the sweep failed (TypeError)']]);
    expect(Object.keys(await rows(other.home))).toHaveLength(1);
  });

  it('keeps a household that pushed while the sweep waited on its lock', async () => {
    const { home } = await slotAt(T0);
    const slot = slotOf(home, 'fav');
    const now = T0 + 200 * DAY;
    const swept = await whileHeld(
      async (held) => {
        await lockOf(held, home);
        await held.query('UPDATE "SyncSlot" SET "updatedAt" = $1 WHERE "householdId" = $2 AND "slot" = $3', [pgTime(now), home.householdId, slot]);
      },
      () => sweepSync(deps(), now),
    );
    expect(swept).toBe(0);
    expect(Object.keys(await rows(home))).toStrictEqual([slot]);
    expect(blobs.size).toBe(1);
  });

  it('raises the household’s floor to the highest revision it deletes, and the pull answers it (step 80e3)', async () => {
    const { home, tvs } = await seated();
    const [fav, lineup] = [slotOf(home, 'fav'), slotOf(home, 'lineup')];
    pushedOk(await push(tvs[0]!, home, { [fav]: { base: 0, envelope: sealed(home, 'fav', doc(1)) }, [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(1)) } }));
    for (const n of [1, 2]) pushedOk(await push(tvs[0]!, home, { [fav]: { base: n, envelope: sealed(home, 'fav', doc(n + 1)) } }));
    expect(await floorOf(home)).toBe(0);
    expect(await sweepSync(deps(), T0 + 181 * DAY)).toBe(2);
    expect(await floorOf(home)).toBe(3);
    // The TV's revisions are all at or below the floor: no slot, so no envelope either.
    clock = T0 + 181 * DAY;
    expect(pulled(await pull(tvs[0]!, home, { [fav]: 3, [lineup]: 1 }))).toStrictEqual({ now: clock, floor: 3, slots: {} });
    // The slots start again above it, and the next sweep raises it again.
    const fourth = sealed(home, 'lineup', doc(4));
    expect(pushedOk(await push(tvs[0]!, home, { [lineup]: { base: 3, envelope: fourth } })).slots).toStrictEqual({ [lineup]: { state: 'stored', rev: 4 } });
    expect(pulled(await pull(tvs[0]!, home)).slots).toStrictEqual({ [lineup]: { rev: 4, at: clock, envelope: fourth } });
    expect(await sweepSync(deps(), clock + 181 * DAY)).toBe(1);
    expect(await floorOf(home)).toBe(4);
  });

  it('meets a TV back after 180 days at its own push: on the latest revision it is stored above it, on an older one a conflict at the floor', async () => {
    const { home, tvs } = await slotAt(T0);
    const [fav, lineup] = [slotOf(home, 'fav'), slotOf(home, 'lineup')];
    pushedOk(await push(tvs[0]!, home, { [fav]: { base: 1, envelope: sealed(home, 'fav', doc(2)) }, [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(1)) } }));
    clock = T0 + 200 * DAY;
    // Its push sweeps the household first (floor 2): fav was made on the household's latest
    // revision, so it is stored above the floor; lineup on revision 1 is a conflict at the floor.
    const pushed = await push(tvs[0]!, home, { [fav]: { base: 2, envelope: sealed(home, 'fav', doc(3)) }, [lineup]: { base: 1, envelope: sealed(home, 'lineup', doc(2)) } });
    expect(pushedOk(pushed).slots).toStrictEqual({ [fav]: { state: 'stored', rev: 3 }, [lineup]: { state: 'conflict', rev: 2 } });
    expect(await floorOf(home)).toBe(2);
    expect(Object.keys(await rows(home))).toStrictEqual([fav]);
    expect(blobs.size).toBe(1);
    // On base 0 lineup is a conflict too; on the floor it is stored above it.
    expect(pushedOk(await push(tvs[0]!, home, { [lineup]: { base: 0, envelope: sealed(home, 'lineup', doc(1)) } })).slots).toStrictEqual({ [lineup]: { state: 'conflict', rev: 2 } });
    expect(pushedOk(await push(tvs[0]!, home, { [lineup]: { base: 2, envelope: sealed(home, 'lineup', doc(3)) } })).slots).toStrictEqual({ [lineup]: { state: 'stored', rev: 3 } });
    expect(pulled(await pull(tvs[0]!, home, { [fav]: 3, [lineup]: 3 }))).toStrictEqual({ now: clock, floor: 2, slots: { [fav]: { rev: 3, at: clock }, [lineup]: { rev: 3, at: clock } } });
  });

  it('keeps the floor when another sweep took the household’s slots while this one waited on its lock', async () => {
    const { home } = await slotAt(T0);
    const now = T0 + 200 * DAY;
    const swept = await whileHeld(
      async (held) => {
        await lockOf(held, home);
        await held.query('DELETE FROM "SyncSlot" WHERE "householdId" = $1', [home.householdId]);
        await held.query('UPDATE "Household" SET "syncFloor" = 1 WHERE "id" = $1', [home.householdId]);
      },
      () => sweepSync(deps(), now),
    );
    expect(swept).toBe(0);
    expect(await floorOf(home)).toBe(1);
  });
});

describe('the rate limits', () => {
  const limitedAnswer = (retryAfter: string): Answer => ({ status: 429, body: { error: 'rate_limited' }, ...TV_ANSWER, retryAfter });

  it('are 60 pulls and 60 pushes in 10 minutes per address', () => {
    expect(SYNC_LIMITS).toStrictEqual({
      pull: { scope: 'sync-pull', rule: { limit: 60, windowMs: 600_000, counted: 'here' } },
      push: { scope: 'sync-push', rule: { limit: 60, windowMs: 600_000 } },
    });
  });

  it('refuse the 61st pull from one address before its body is read, while its pushes count apart', async () => {
    const { home, tvs } = await seated();
    const tv = tvs[0]!;
    const ip = '192.0.2.7';
    for (let i = 0; i < 60; i++) expect((await pull(tv, home, {}, deps(), ip)).status).toBe(200);
    expect(await pull(tv, home, {}, deps(), ip)).toStrictEqual(limitedAnswer('600'));
    expect(await answer(pullSync(deps(), request('pull', 'not json', ip)))).toStrictEqual(limitedAnswer('600'));
    expect((await pull(tv, home, {}, deps(), '192.0.2.8')).status).toBe(200);
    for (let i = 0; i < 60; i++) expect((await answer(pushSync(deps(), request('push', 'not json', ip)))).status).toBe(400);
    expect(await answer(pushSync(deps(), request('push', 'not json', ip)))).toStrictEqual(limitedAnswer('600'));
    clock += 600_000;
    expect((await pull(tv, home, {}, deps(), ip)).status).toBe(200);
  });

  it('count through `rateKey`: never the address itself', async () => {
    const { home, tvs } = await seated();
    const keys: string[] = [];
    const spy = { limit: (key: string) => (keys.push(key), Promise.resolve({ ok: true as const, remaining: 1 })), ping: () => Promise.resolve() };
    await pull(tvs[0]!, home, {}, deps({ limiter: spy }), '203.0.113.77');
    await push(tvs[0]!, home, { [slotOf(home, 'fav')]: { base: 0, envelope: envelopeOf(200) } }, deps({ limiter: spy }), '203.0.113.77');
    const secret = 'r'.repeat(32);
    expect(keys).toStrictEqual([rateKey('sync-pull', '203.0.113.77', secret), rateKey('sync-push', '203.0.113.77', secret)]);
    expect(keys.join()).not.toContain('203.0.113');
  });
});

describe('the routes', () => {
  const saved = process.env.DATABASE_URL;

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetServices();
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    resetServices();
  });

  it('answer the preflight with POST and the JSON body’s header', () => {
    for (const route of [pullRouteModule, pushRouteModule]) {
      const response = route.OPTIONS();
      expect([
        response.status,
        response.headers.get('access-control-allow-origin'),
        response.headers.get('access-control-allow-methods'),
        response.headers.get('access-control-allow-headers'),
      ]).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
    }
  });

  /**
   * "What crosses the server" (ADR-018 §D): sections carrying a source's server, login and name, a
   * list's name and a channel's name, pushed by one TV and pulled by another through the routes and
   * the process's services. Every row of every table, every blob and every log line is searched.
   */
  it('push and pull through the process’s services, holding only ciphertext', async () => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const { home, tvs } = await seated(2);
    const sources = { v: 1, section: 'sources', rev: 1, pruned: 0, items: { s1: { t: T0, type: 'xtream', server: 'http://panel.example:8080', username: 'marker-user', password: 'marker-pass', name: 'Marker Source' } }, registers: {} };
    const fav = { v: 1, section: 'fav', rev: 1, pruned: 0, items: { l1: { t: T0, name: 'Marker List', channels: ['Marker Channel'] } }, registers: {} };
    const needles = ['panel.example', 'marker-user', 'marker-pass', 'Marker Source', 'Marker List', 'Marker Channel', toBase64Url(home.sync.keys.sources!), toBase64Url(home.sync.idKey), tvs[0]!.secret, home.auth];
    const store = services().blobs as MemoryBlobStore;

    async function held(): Promise<string> {
      const parts: string[] = [...logged];
      const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
      for (const { tablename } of tables.rows) parts.push(JSON.stringify((await raw.query(`SELECT row_to_json(t) AS j FROM "${tablename}" t`)).rows));
      for (const key of store.keys()) parts.push(key, Buffer.from((await store.get(key))!).toString('latin1'));
      return parts.join('\n');
    }

    const envelopes = { sources: sealed(home, 'sources', sources), fav: sealed(home, 'fav', fav) };
    const body = { ...proof(tvs[0]!, home), slots: { [slotOf(home, 'sources')]: { base: 0, envelope: envelopes.sources }, [slotOf(home, 'fav')]: { base: 0, envelope: envelopes.fav } } };
    const started = Date.now();
    const stored = pushedOk(await answer(pushRouteModule.POST(request('push', body))));
    expect(stored.slots).toStrictEqual({ [slotOf(home, 'sources')]: { state: 'stored', rev: 1 }, [slotOf(home, 'fav')]: { state: 'stored', rev: 1 } });
    // The process's own clock.
    expect([stored.now >= started, stored.now <= Date.now()]).toStrictEqual([true, true]);
    const got = pulled(await answer(pullRouteModule.POST(request('pull', { ...proof(tvs[1]!, home), have: {} }))));
    expect(opened(home, 'sources', got.slots[slotOf(home, 'sources')]!.envelope!)).toStrictEqual(sources);
    expect(opened(home, 'fav', got.slots[slotOf(home, 'fav')]!.envelope!)).toStrictEqual(fav);

    const after = await held();
    // The search sees the rows and the blobs: it finds what they do hold.
    expect(after).toContain(home.householdId);
    expect(after).toContain(envelopes.sources.ct);
    expect(after).toContain(slotOf(home, 'fav'));
    expect(leaks(after, needles)).toStrictEqual([]);
    expect(leaks(JSON.stringify(got), needles)).toStrictEqual([]);
    // The controls: the documents themselves carry every marker.
    expect(leaks(JSON.stringify([sources, fav]), needles.slice(0, 6))).toStrictEqual(needles.slice(0, 6));
    expect(logged).toStrictEqual([]);
  });

  it('answer 503 with CORS when the database is missing, logging only the call and the error’s kind', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    const { home, tvs } = { home: newHome(), tvs: [newTv()] };
    const down = refusal(503, 'unavailable');
    expect(await answer(pullRouteModule.POST(request('pull', { ...proof(tvs[0]!, home), have: {} })))).toStrictEqual(down);
    expect(await answer(pushRouteModule.POST(request('push', { ...proof(tvs[0]!, home), slots: { [slotOf(home, 'fav')]: { base: 0, envelope: envelopeOf(200) } } })))).toStrictEqual(down);
    expect(errors.mock.calls).toStrictEqual([['sync: pull failed (Error)'], ['sync: push failed (Error)']]);
  });

  it('answer 503 for a failing service, never logging its message', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = (): SyncDeps => {
      throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:6379'), { code: 'ECONNREFUSED' });
    };
    expect(await answer(syncRoute('push', () => Promise.resolve(new Response('{}')), failing))).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['sync: push failed (ECONNREFUSED)']]);
  });
});
