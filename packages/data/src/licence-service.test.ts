import { createHash } from 'node:crypto';
import { backupCodeText, householdKeys, licenceKeys, newBoxKeyPair, openHouseholdLink, openSeatLabel, sealSeatLabel, sha256, signKeyPairFromSeed, signLicenceToken, toBase64Url, utf8 } from '@lablo/crypto';
import { LICENCE_DEV_SEED_LABEL, SAMSUNG_LIST_PAGES_MAX, householdSeatRequestSchema, licenceCheckRequestSchema, licenceRedeemRequestSchema, licenceRefundRequestSchema, paymentStartRequestSchema, purchaseRequestSchema, samsungListRequestSchema, seatListRequestSchema, seatRemoveRequestSchema } from '@lablo/protocol/licence';
import type { SealedPayloadWire } from '@lablo/protocol/pairing';
import { sealedPayloadSchema } from '@lablo/protocol/pairing';
import { tvDataRequestSchema } from '@lablo/protocol/tv-data';
import { tvIdLabel } from '@lablo/protocol/tv-id';
import { afterEach, describe, expect, it } from 'vitest';
import { BACKUP_MASTER_KEY, secretCheck } from './backup-master';
import type { ByteRequest, ByteTransport } from './bytes';
import { NetworkError } from './bytes';
import type { PolicyLicence } from './config-policy';
import { getValue, openDatabase, transact } from './idb';
import type { LicenceEvents, LicencePurchase, LicenceResult, LicenceRunRequest, LicenceSamsungRequest } from './licence-service';
import {
  LICENCE_ANSWER_MAX_BYTES,
  LICENCE_CLOCK_KEY,
  LICENCE_CONTACT_KEY,
  LICENCE_FIRST_KEY,
  LICENCE_HOUSEHOLD_KEY,
  LICENCE_MASTER_KEY,
  LICENCE_TIMEOUT_MS,
  LICENCE_TOKEN_KEY,
  LICENCE_USED_KEY,
  LicenceService,
  TV_DATA_ANSWER_MAX_BYTES,
  licenceHandlers,
} from './licence-service';
import type { RpcPort } from './rpc';
import { RpcClient, serveRpc } from './rpc';
import { STORE } from './schema';
import type { FakeResponse } from './test-support';
import { fakeTransport, freshFactory } from './test-support';
import type { Clock } from './throttle';
import { TV_ANSWERS_KEY } from './tv-answers';

// RELAY step 72a (ADR-016 §A and §E): the licence worker's service.

const DAY = 86_400_000;
/** A real day: the clock tells a server's time from a running time by `LICENCE_EPOCH_MS` (step 98b1). */
const T0 = Date.UTC(2027, 0, 10);
const DEV = signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL)));
const OTHER = signKeyPairFromSeed(sha256(utf8('another licence key')));
const KEY = toBase64Url(DEV.publicKey);
const POLICY: PolicyLicence = { lockFrom: 0, trialDays: 42, graceDays: 7, tokenKeys: [KEY], web: false };
const BASE = 'http://127.0.0.1:3100';
const REQUEST: LicenceRunRequest = { base: BASE, platform: 'webos', appVersion: '1.1.0', appId: 'com.lablo.iptv', secret: null, policy: POLICY, counted: 0 };
const DEVICE_ID = 'LGUDID-1';

/** The 32 bytes the service's `random` gives: the seed of a TV that said "Not now". */
const SEED = Uint8Array.from({ length: 32 }, (_, i) => (i * 29 + 7) & 255);
const SEED_KEYS = licenceKeys(SEED);
/** Its TV ID (step 94c4), as the result names it once the TV has keys (`tv-id.test.ts` pins the label's goldens). */
const TV_ID = tvIdLabel(SEED_KEYS.tvIdHash)!;

/** A master that says which secret, platform and app id it came from (32 bytes). */
function fakeMaster(secret: string, platform: string, appId: string): Uint8Array {
  return new Uint8Array(createHash('sha256').update(`${secret}|${platform}|${appId}`).digest());
}
const DEVICE_MASTER = fakeMaster(DEVICE_ID, 'webos', 'com.lablo.iptv');

/** A household key that says which code it came from (32 bytes; the real one is scrypt). */
function fakeHouseholdKey(code: string): Uint8Array {
  return new Uint8Array(createHash('sha256').update(`household|${code}`).digest());
}
/** The Lablo codes the service makes, in order (`newCode`). */
const CODES = [1, 2, 3].map((n) => backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 37 + n * 11) & 255)));
const DEVICE_KEYS = licenceKeys(DEVICE_MASTER);

/** A token doc's fields for `tvIdHash` (a trial by default), as the server writes them. */
function doc(fields: Record<string, unknown> = {}, tvIdHash = SEED_KEYS.tvIdHash): Record<string, unknown> {
  return { v: 1, tvIdHash, state: 'trial', seats: 0, serverNow: T0, expiresAt: T0 + 7 * DAY, trialEnds: T0 + 40 * DAY, ...fields };
}

/** The check's answer: `fields`' doc signed by `signer`. */
function answer(fields: Record<string, unknown> = {}, signer = DEV, tvIdHash = SEED_KEYS.tvIdHash): string {
  return JSON.stringify(signLicenceToken(JSON.stringify(doc(fields, tvIdHash)), signer.secretKey));
}

/** Lets pending promise callbacks run (fake-indexeddb answers on later tasks). */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A clock that moves only when told; `sleep`s resolve as it passes them. */
function manualClock(start = T0) {
  let now = start;
  const sleepers: { at: number; wake: () => void }[] = [];
  const clock: Clock = {
    now: () => now,
    sleep: (ms) => new Promise<void>((wake) => sleepers.push({ at: now + ms, wake })),
  };
  return {
    clock,
    set(to: number) {
      now = to;
    },
    async advance(ms: number) {
      now += ms;
      for (const s of sleepers.splice(0)) {
        if (s.at <= now) s.wake();
        else sleepers.push(s);
      }
      await settle();
    },
  };
}

interface Sent {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: string | undefined;
}

/** A `respond` that gives one answer per request, in turn (`recording` asks it twice a request); the last one after that. */
function inTurn(...answers: FakeResponse[]): () => FakeResponse {
  let asked = 0;
  return () => answers[Math.min(Math.floor(asked++ / 2), answers.length - 1)]!;
}

/** A transport that records each request's method and body, and answers from `respond` (or throws). */
function recording(respond: () => FakeResponse | 'offline') {
  const sent: Sent[] = [];
  const inner = fakeTransport(() => {
    const r = respond();
    return r === 'offline' ? {} : r;
  });
  const transport: ByteTransport & { cancelled(): number } = {
    get(url: string, request: ByteRequest = {}) {
      sent.push({ url, method: request.method, headers: { ...(request.headers ?? {}) }, body: request.body as string | undefined });
      if (respond() === 'offline') return Promise.reject(new NetworkError());
      return inner.get(url, request);
    },
    cancelled: () => inner.cancelled,
  };
  return { sent, transport };
}

const opened: IDBDatabase[] = [];
const ports: MessagePort[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
  for (const port of ports.splice(0)) port.close();
});

interface Options {
  factory?: IDBFactory;
  respond?: () => FakeResponse | 'offline';
  /** Makes each opened database refuse read-write transactions. */
  readOnly?: boolean;
  online?: () => boolean;
  ask?: (root: string) => Promise<unknown>;
}

function setup(options: Options = {}) {
  const factory = options.factory ?? freshFactory();
  const time = manualClock();
  const derived: string[] = [];
  const randoms: number[] = [];
  const codes: string[] = [];
  const keyed: string[] = [];
  const net = recording(options.respond ?? (() => ({ body: answer() })));
  const service = new LicenceService({
    openDb: async () => {
      const db = await openDatabase(factory);
      opened.push(db);
      if (options.readOnly) {
        const transaction = db.transaction.bind(db);
        db.transaction = ((stores: string | string[], mode?: IDBTransactionMode) => {
          if (mode === 'readwrite') throw new DOMException('refused', 'QuotaExceededError');
          return transaction(stores, mode);
        }) as IDBDatabase['transaction'];
      }
      return db;
    },
    transport: net.transport,
    clock: time.clock,
    online: options.online,
    ask: options.ask ?? (() => Promise.reject(new Error('no other server may be asked here'))),
    derive: (secret, platform, appId) => {
      derived.push(`${secret}|${platform}|${appId}`);
      return Promise.resolve(fakeMaster(secret, platform, appId));
    },
    random: (length) => {
      randoms.push(length);
      return SEED.slice(0, length);
    },
    newCode: () => {
      const code = CODES[codes.length]!;
      codes.push(code);
      return code;
    },
    deriveHousehold: (code) => {
      keyed.push(code);
      return Promise.resolve(fakeHouseholdKey(code));
    },
  });
  return { factory, time, derived, randoms, codes, keyed, sent: net.sent, cancelled: net.transport.cancelled, service };
}

async function kv(factory: IDBFactory, key: string): Promise<unknown> {
  const db = await openDatabase(factory);
  opened.push(db);
  return getValue(db, STORE.kv, key);
}

async function put(factory: IDBFactory, key: string, value: unknown): Promise<void> {
  const db = await openDatabase(factory);
  opened.push(db);
  await transact(db, STORE.kv, 'readwrite', (tx) => {
    tx.objectStore(STORE.kv).put(value, key);
  });
}

/** The status the service gives for a trial token from `answer()` at `now`. */
const trialAt = (now: number) => ({ state: 'trial', ends: T0 + 40 * DAY, reason: null, seats: 0, now, changesAt: T0 + 14 * DAY });

describe('LicenceService', () => {
  it('without a licence policy: exempt, with no check and no licence key chosen; the first start and the clock are kept', async () => {
    const t = setup();
    const result = await t.service.run({ ...REQUEST, policy: null, counted: 5 });
    expect(result).toEqual({ status: { state: 'exempt', ends: null, reason: null, seats: 0, now: T0, changesAt: null }, token: 'none', failure: null, household: false });
    expect(t.sent).toEqual([]);
    expect(t.randoms).toEqual([]);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toBeUndefined();
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0);
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: 0, counted: 5 });
  });

  it('with no device ID and no "Not now" (the platform gave none): a random seed of its own, kept, and a check with exactly the four fields', async () => {
    const t = setup();
    const result = await t.service.run(REQUEST);
    expect(result).toEqual({ status: trialAt(T0), token: 'fresh', failure: null, household: false, tvId: TV_ID, reach: 'answered' });
    expect(t.randoms).toEqual([32]);
    expect(t.derived).toEqual([]);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toEqual({ source: 'seed', master: toBase64Url(SEED) });
    expect(t.sent).toHaveLength(1);
    const sent = t.sent[0]!;
    expect([sent.url, sent.method, sent.headers]).toEqual([BASE + '/v1/licence/check', 'POST', { 'content-type': 'application/json' }]);
    // Exactly these fields, in this order: nothing else about the TV crosses the server.
    expect(sent.body).toBe(`{"tvId":"${SEED_KEYS.tvId}","secret":"${SEED_KEYS.secret}","platform":"webos","appVersion":"1.1.0"}`);
    expect(licenceCheckRequestSchema.safeParse(JSON.parse(sent.body!)).success).toBe(true);
    // The token is kept as it came, and its serverNow is the clock's floor.
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(answer()));
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: T0, counted: 0 });
  });

  it('sends the TV’s store country with the check, last (step 94c4); refuses one that isn’t two capitals', async () => {
    const t = setup();
    await t.service.run({ ...REQUEST, storeCountry: 'SA' });
    const body = t.sent[0]!.body!;
    expect(body).toBe(`{"tvId":"${SEED_KEYS.tvId}","secret":"${SEED_KEYS.secret}","platform":"webos","appVersion":"1.1.0","storeCountry":"SA"}`);
    expect(licenceCheckRequestSchema.parse(JSON.parse(body))).toMatchObject({ storeCountry: 'SA' });
    await t.service.run({ ...REQUEST, storeCountry: null });
    expect(t.sent[1]!.body).not.toContain('storeCountry');
    for (const bad of ['sa', 'SAU', '', 'S"', 7]) await expect(t.service.run({ ...REQUEST, storeCountry: bad as string }), String(bad)).rejects.toThrow(/store country/);
    expect(t.sent).toHaveLength(2);
  });

  it('keeps the licence key it chose: a later run with the device ID still sends the seed’s', async () => {
    const t = setup();
    await t.service.run(REQUEST);
    await t.service.run({ ...REQUEST, secret: DEVICE_ID });
    expect(t.derived).toEqual([]);
    expect(t.randoms).toEqual([32]);
    expect(t.sent.map((s) => (JSON.parse(s.body!) as { tvId: string }).tvId)).toEqual([SEED_KEYS.tvId, SEED_KEYS.tvId]);
  });

  it('after "Allow": the device ID’s master, the backup’s kept one when it is that ID’s (no scrypt); the ID is never sent', async () => {
    const t = setup({ respond: () => ({ body: answer({}, DEV, DEVICE_KEYS.tvIdHash) }) });
    await put(t.factory, BACKUP_MASTER_KEY, { source: 'device', check: secretCheck('webos', 'com.lablo.iptv', DEVICE_ID), master: toBase64Url(DEVICE_MASTER) });
    const result = await t.service.run({ ...REQUEST, secret: DEVICE_ID });
    expect(result.token).toBe('fresh');
    expect(t.derived).toEqual([]);
    expect(t.randoms).toEqual([]);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toEqual({ source: 'device', master: toBase64Url(DEVICE_MASTER) });
    const body = t.sent[0]!.body!;
    expect((JSON.parse(body) as { tvId: string }).tvId).toBe(DEVICE_KEYS.tvId);
    expect(body).not.toContain(DEVICE_ID);
    expect(body).not.toContain(toBase64Url(DEVICE_MASTER));
  });

  it('after "Allow" with no backup master for that ID (none, or the code’s): scrypt here, leaving the backup’s record as it was', async () => {
    for (const record of [undefined, { source: 'code', check: secretCheck('webos', 'com.lablo.iptv', 'ABCD'), master: toBase64Url(SEED) }]) {
      const t = setup({ respond: () => ({ body: answer({}, DEV, DEVICE_KEYS.tvIdHash) }) });
      if (record !== undefined) await put(t.factory, BACKUP_MASTER_KEY, record);
      expect((await t.service.run({ ...REQUEST, secret: DEVICE_ID })).token).toBe('fresh');
      expect(t.derived).toEqual([`${DEVICE_ID}|webos|com.lablo.iptv`]);
      expect(await kv(t.factory, LICENCE_MASTER_KEY)).toEqual({ source: 'device', master: toBase64Url(DEVICE_MASTER) });
      expect(await kv(t.factory, BACKUP_MASTER_KEY)).toEqual(record);
    }
  });

  it('gives the cached state first (`onCached`), then the check’s, with the licence’s kind and the code’s holding (step 90b3)', async () => {
    const t = setup({ respond: () => ({ body: answer({ serverNow: T0 + 1, state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 2 } }) }) });
    await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
    await put(t.factory, LICENCE_TOKEN_KEY, JSON.parse(answer()));
    const cached: LicenceResult[] = [];
    const result = await t.service.run(REQUEST, (r) => {
      cached.push(r);
      // Before the check went out.
      expect(t.sent).toEqual([]);
    });
    expect(cached).toEqual([{ status: trialAt(T0), token: 'cached', failure: null, household: false, tvId: TV_ID }]);
    expect(result).toEqual({ status: { state: 'licensed', ends: null, reason: null, seats: 0, now: T0 + 1, changesAt: T0 + 1 + 60 * DAY, kind: 'one', code: { kind: 'one', ones: 2 } }, token: 'fresh', failure: null, household: false, tvId: TV_ID, reach: 'answered' });
  });

  it('on any failure keeps the cached token and says why', async () => {
    const cases: [string, FakeResponse | 'offline', LicenceResult['failure']][] = [
      ['offline', 'offline', 'network'],
      ['a 500', { status: 500 }, 'status'],
      ['a 503', { status: 503, body: answer() }, 'status'],
      ['a 429', { status: 429 }, 'rate'],
      ['a 400', { status: 400 }, 'refused'],
      ['a 401', { status: 401 }, 'refused'],
      ['a 413', { status: 413 }, 'refused'],
      ['an answer past the cap', { body: answer() + ' '.repeat(LICENCE_ANSWER_MAX_BYTES) }, 'too-large'],
      ['a broken connection', { body: answer(), failAfter: 10 }, 'network'],
      ['no JSON', { body: 'not json' }, 'bad-token'],
      ['another shape', { body: '{"doc":"x"}' }, 'bad-token'],
      ['another key’s signature', { body: answer({}, OTHER) }, 'bad-token'],
      ['another TV’s token', { body: answer({}, DEV, DEVICE_KEYS.tvIdHash) }, 'bad-token'],
      ['a doc the protocol refuses', { body: answer({ expiresAt: T0 }) }, 'bad-token'],
      ['a token older than the cached one', { body: answer({ serverNow: T0 - 1 }) }, 'bad-token'],
    ];
    for (const [name, response, failure] of cases) {
      const t = setup({ respond: () => response });
      await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
      await put(t.factory, LICENCE_TOKEN_KEY, JSON.parse(answer()));
      expect(await t.service.run(REQUEST), name).toEqual({ status: trialAt(T0), token: 'cached', failure, household: false, tvId: TV_ID, reach: failure === 'network' ? 'checking' : 'us-down' });
      expect(await kv(t.factory, LICENCE_TOKEN_KEY), name).toEqual(JSON.parse(answer()));
    }
  });

  it('gives up on an answer that takes longer than the time limit, and cancels it', async () => {
    let wake = (): void => undefined;
    const t = setup({ respond: () => ({ body: answer(), beforeChunk: () => new Promise<void>((resolve) => (wake = resolve)) }) });
    const run = t.service.run(REQUEST);
    for (let i = 0; i < 50 && t.sent.length === 0; i++) await settle();
    await t.time.advance(LICENCE_TIMEOUT_MS - 1);
    let done = false;
    void run.then(() => (done = true));
    await settle();
    expect(done).toBe(false);
    await t.time.advance(1);
    expect(await run).toEqual({ status: { state: 'trial', ends: T0 + 42 * DAY, reason: null, seats: 0, now: T0 + LICENCE_TIMEOUT_MS, changesAt: T0 + 42 * DAY }, token: 'none', failure: 'timeout', household: false, tvId: TV_ID, reach: 'checking' });
    wake();
    await settle();
    expect(t.cancelled()).toBe(1);
  });

  it('drops a cached token whose key the config no longer lists, and one that isn’t a token', async () => {
    // The cached token is the dev key's; the config now lists only another.
    for (const record of [JSON.parse(answer()), { doc: 'x', sig: 'y' }, 'text', null]) {
      const t = setup({ respond: () => 'offline' });
      await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
      await put(t.factory, LICENCE_TOKEN_KEY, record);
      await put(t.factory, LICENCE_FIRST_KEY, T0);
      const result = await t.service.run({ ...REQUEST, policy: { ...POLICY, tokenKeys: [toBase64Url(OTHER.publicKey)] } });
      expect(result.token).toBe('none');
      expect(result.status.ends).toBe(T0 + 42 * DAY);
    }
  });

  it('counts time from the floor when the TV’s clock is set back: the largest serverNow plus the running time since', async () => {
    let online = true;
    const t = setup({ respond: () => (online ? { body: answer({ serverNow: T0 + 5 * DAY, expiresAt: T0 + 12 * DAY }) } : 'offline') });
    await t.service.run({ ...REQUEST, counted: 1_000 });
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: T0 + 5 * DAY, counted: 1_000 });
    online = false;
    // The clock set back 20 days, after 3 days of running time.
    t.time.set(T0 - 20 * DAY);
    const later = await t.service.run({ ...REQUEST, counted: 1_000 + 3 * DAY });
    expect(later.status.now).toBe(T0 + 8 * DAY);
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: T0 + 8 * DAY, counted: 1_000 + 3 * DAY });
    // Past the hold (expiry + 7 days) by running time alone: locked, it couldn't check.
    const locked = await t.service.run({ ...REQUEST, counted: 1_000 + 14 * DAY });
    expect(locked.status).toEqual({ state: 'locked', ends: null, reason: 'unchecked', seats: 0, now: T0 + 19 * DAY, changesAt: null });
    // A clock ahead of the floor is taken as it is, and doesn't move the floor.
    t.time.set(T0 + 100 * DAY);
    expect((await t.service.run({ ...REQUEST, counted: 1_000 + 14 * DAY })).status.now).toBe(T0 + 100 * DAY);
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: T0 + 19 * DAY, counted: 1_000 + 14 * DAY });
  });

  it('keeps the first start of its first run: offline, the trial counts from it', async () => {
    const t = setup({ respond: () => 'offline' });
    await t.service.run({ ...REQUEST, policy: null });
    t.time.set(T0 + 5 * DAY);
    const result = await t.service.run(REQUEST);
    expect(result).toEqual({ status: { state: 'trial', ends: T0 + 42 * DAY, reason: null, seats: 0, now: T0 + 5 * DAY, changesAt: T0 + 42 * DAY }, token: 'none', failure: 'network', household: false, tvId: TV_ID, reach: 'checking' });
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0);
  });

  it('a first start with the clock ahead moves to the day the clock is set right, and is kept there (step 98b1)', async () => {
    const t = setup({ respond: () => 'offline' });
    t.time.set(T0 + 70 * 365 * DAY);
    expect((await t.service.run(REQUEST)).status.ends).toBe(T0 + (70 * 365 + 42) * DAY);
    t.time.set(T0);
    const cached: LicenceResult[] = [];
    const right = await t.service.run(REQUEST, (found) => cached.push(found));
    expect(cached[0]!.status).toMatchObject({ state: 'trial', ends: T0 + 42 * DAY, now: T0 });
    expect(right.status).toEqual({ state: 'trial', ends: T0 + 42 * DAY, reason: null, seats: 0, now: T0, changesAt: T0 + 42 * DAY });
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0);
    // From then on that day stands: the trial ends 42 days after it.
    t.time.set(T0 + 42 * DAY);
    expect((await t.service.run(REQUEST)).status).toMatchObject({ state: 'locked', reason: 'unchecked', now: T0 + 42 * DAY });
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0);
  });

  it('a first start before the clock is set takes the first day it reads; a clock unset again for a moment moves nothing (step 98b1)', async () => {
    const t = setup({ respond: () => 'offline' });
    t.time.set(3 * DAY);
    await t.service.run(REQUEST);
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(3 * DAY);
    t.time.set(T0);
    expect((await t.service.run(REQUEST)).status).toMatchObject({ state: 'trial', ends: T0 + 42 * DAY, now: T0 });
    t.time.set(0);
    expect((await t.service.run(REQUEST)).status).toMatchObject({ state: 'trial', ends: T0 + 42 * DAY, now: T0 });
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0);
  });

  it('before its first answer, counts time from the first start by the running time when the clock stands still (step 98b1)', async () => {
    const t = setup({ respond: () => 'offline' });
    await t.service.run({ ...REQUEST, counted: 1_000 });
    const held = await t.service.run({ ...REQUEST, counted: 1_000 + 41 * DAY });
    expect(held.status).toMatchObject({ state: 'trial', ends: T0 + 42 * DAY, now: T0 + 41 * DAY });
    expect((await t.service.run({ ...REQUEST, counted: 1_000 + 42 * DAY })).status).toMatchObject({ state: 'locked', reason: 'unchecked', now: T0 + 42 * DAY });
    // What is kept is the running time alone, until a server's time comes.
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: 42 * DAY, counted: 1_000 + 42 * DAY });
  });

  it('with a server’s time kept and no first start, takes the trusted time as the first start', async () => {
    const t = setup({ respond: () => 'offline' });
    await put(t.factory, LICENCE_CLOCK_KEY, { floor: T0 + 3 * DAY, counted: 0 });
    expect((await t.service.run(REQUEST)).status.ends).toBe(T0 + 45 * DAY);
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0 + 3 * DAY);
  });

  it('takes the first answer’s time in place of its own count', async () => {
    let online = false;
    const t = setup({ respond: () => (online ? { body: answer({ serverNow: T0 + 2 * DAY, expiresAt: T0 + 9 * DAY }) } : 'offline') });
    await t.service.run(REQUEST);
    expect((await t.service.run({ ...REQUEST, counted: 5 * DAY })).status.now).toBe(T0 + 5 * DAY);
    online = true;
    expect((await t.service.run({ ...REQUEST, counted: 5 * DAY })).status.now).toBe(T0 + 2 * DAY);
    expect(await kv(t.factory, LICENCE_CLOCK_KEY)).toEqual({ floor: T0 + 2 * DAY, counted: 5 * DAY });
  });

  describe('what a failed check reached, and a licence past its days without our server', () => {
    const HOME = { state: 'licensed', licence: { kind: 'home' }, trialEnds: undefined };
    /** A TV with a licence checked at `T0` and one source, `days` later; `other`: whether its source's server answers (`null`: no source). */
    const tv = async (days: number, respond: () => FakeResponse | 'offline', other: boolean | null, options: Pick<Options, 'online'> & { fields?: Record<string, unknown> } = {}) => {
      const asked: string[] = [];
      const t = setup({
        respond,
        online: options.online,
        ask: (root) => {
          asked.push(root);
          return other === true ? Promise.resolve() : Promise.reject(new TypeError('Failed to fetch'));
        },
      });
      await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
      await put(t.factory, LICENCE_TOKEN_KEY, JSON.parse(answer(options.fields ?? HOME)));
      await put(t.factory, LICENCE_FIRST_KEY, T0);
      if (other !== null) {
        const db = await openDatabase(t.factory);
        opened.push(db);
        await transact(db, STORE.profile, 'readwrite', (tx) => {
          tx.objectStore(STORE.profile).put({ id: 'current', doc: { sources: [{ id: 's1', type: 'm3u', name: 's', url: 'http://tv.example.org/l.m3u', added: 1 }] } });
        });
      }
      t.time.set(T0 + days * DAY);
      return { ...t, asked };
    };
    const said = (result: LicenceResult) => [result.status.state, result.status.overdue === true, result.reach, result.failure];

    it('day 61, no answer from us nor from another server: locked; the cached state before it was not', async () => {
      const t = await tv(61, () => 'offline', false);
      const cached: LicenceResult[] = [];
      const result = await t.service.run(REQUEST, (found) => cached.push(found));
      expect(cached.map((one) => one.status.state)).toEqual(['licensed']);
      expect(result).toEqual({
        status: { state: 'locked', ends: null, reason: 'unchecked', seats: 0, now: T0 + 61 * DAY, changesAt: null, overdue: true },
        token: 'cached',
        failure: 'network',
        household: false,
        tvId: TV_ID,
        reach: 'no-internet',
      });
      expect(t.asked).toEqual(['http://tv.example.org/']);
      // Nothing of it is kept: the next run starts from the licence again.
      expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(answer(HOME)));
    });

    it('day 61, another server answers: the licence goes on', async () => {
      const t = await tv(61, () => 'offline', true);
      expect(said(await t.service.run(REQUEST))).toEqual(['licensed', true, 'us-down', 'network']);
    });

    it('day 61, our server answers an error: the licence goes on, and no other server is asked', async () => {
      for (const [status, failure] of [[500, 'status'], [403, 'status'], [401, 'refused'], [429, 'rate']] as const) {
        const t = await tv(61, () => ({ status }), false);
        expect(said(await t.service.run(REQUEST)), String(status)).toEqual(['licensed', true, 'us-down', failure]);
        expect(t.asked, String(status)).toEqual([]);
      }
    });

    it('day 61 with no server to ask: not known, so the licence goes on; the TV saying it is offline locks with no request', async () => {
      const t = await tv(61, () => 'offline', null);
      expect(said(await t.service.run(REQUEST))).toEqual(['licensed', true, 'checking', 'network']);
      const off = await tv(61, () => 'offline', true, { online: () => false });
      expect(said(await off.service.run(REQUEST))).toEqual(['locked', true, 'no-internet', 'network']);
      expect(off.asked).toEqual([]);
    });

    it('day 59: no other server is asked; the answer says what the check reached', async () => {
      const t = await tv(59, () => 'offline', false);
      expect(said(await t.service.run(REQUEST))).toEqual(['licensed', false, 'checking', 'network']);
      expect(t.asked).toEqual([]);
      const down = await tv(59, () => ({ status: 503 }), false);
      expect(said(await down.service.run(REQUEST))).toEqual(['licensed', false, 'us-down', 'status']);
      const well = await tv(59, () => ({ body: answer({ ...HOME, serverNow: T0 + 59 * DAY, expiresAt: T0 + 66 * DAY }) }), false);
      expect(said(await well.service.run(REQUEST))).toEqual(['licensed', false, 'answered', null]);
    });

    it('a trial past its hold is locked as before, and no other server is asked', async () => {
      const t = await tv(20, () => 'offline', true, { fields: {} });
      expect(said(await t.service.run(REQUEST))).toEqual(['locked', false, 'checking', 'network']);
      expect(t.asked).toEqual([]);
    });

    it('something asked for (a voucher) says nothing of our server within the days; past them it is worked out too', async () => {
      const early = await tv(59, () => ({ status: 503 }), false);
      expect(await early.service.run({ ...REQUEST, voucher: 'ABCDEFGHJKMN' })).not.toHaveProperty('reach');
      const late = await tv(61, () => 'offline', false);
      expect(said(await late.service.run({ ...REQUEST, voucher: 'ABCDEFGHJKMN' }))).toEqual(['locked', true, 'no-internet', 'network']);
    });
  });

  describe('what this TV agreed to', () => {
    const AGREED = { version: '2026-12-16', lang: 'ar', at: T0 - 5000, sentFor: null };
    const ABROAD = { version: '2026-12-16', lang: 'en', at: T0 - 4000, sentFor: null };
    const CHECK = '/v1/licence/check';
    const bodyOf = (sent: Sent): Record<string, unknown> => JSON.parse(sent.body!) as Record<string, unknown>;
    const agreedOf = async (factory: IDBFactory): Promise<unknown> => ((await kv(factory, TV_ANSWERS_KEY)) as { agreed?: unknown }).agreed;

    it('goes with the next check, once: marked with the number it went under when the token is good', async () => {
      const t = setup();
      await put(t.factory, TV_ANSWERS_KEY, { v: 1, agreed: AGREED, abroad: ABROAD, later: AGREED });
      await t.service.run(REQUEST);
      expect(t.sent.length).toBe(1);
      const body = bodyOf(t.sent[0]!);
      expect(body['agreed']).toEqual({ version: AGREED.version, lang: 'ar', at: AGREED.at });
      expect(body['abroad']).toEqual({ version: ABROAD.version, lang: 'en', at: ABROAD.at });
      expect(body).not.toHaveProperty('later');
      expect(licenceCheckRequestSchema.safeParse(body).success).toBe(true);
      expect(await kv(t.factory, TV_ANSWERS_KEY)).toEqual({ v: 1, agreed: { ...AGREED, sentFor: SEED_KEYS.tvIdHash }, abroad: { ...ABROAD, sentFor: SEED_KEYS.tvIdHash }, later: AGREED });
      await t.service.run(REQUEST);
      expect(bodyOf(t.sent[1]!)).not.toHaveProperty('agreed');
      expect(bodyOf(t.sent[1]!)).not.toHaveProperty('abroad');
    });

    it('goes again after a check that failed, or whose token is not good', async () => {
      const bad: readonly (FakeResponse | 'offline')[] = ['offline', { status: 503 }, { body: answer({}, OTHER) }, { body: answer({}, DEV, DEVICE_KEYS.tvIdHash) }];
      for (const first of bad) {
        let good = false;
        const t = setup({ respond: () => (good ? { body: answer() } : first) });
        await put(t.factory, TV_ANSWERS_KEY, { v: 1, agreed: AGREED });
        await t.service.run(REQUEST);
        expect(bodyOf(t.sent[0]!)).toHaveProperty('agreed');
        expect(await agreedOf(t.factory)).toEqual(AGREED);
        good = true;
        await t.service.run(REQUEST);
        expect(bodyOf(t.sent[1]!)).toHaveProperty('agreed');
        expect(await agreedOf(t.factory)).toEqual({ ...AGREED, sentFor: SEED_KEYS.tvIdHash });
      }
    });

    it("goes again under the TV's new number after a later yes to its ID", async () => {
      const t = setup({ respond: () => ({ body: answer({}, DEV, DEVICE_KEYS.tvIdHash) }) });
      await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED), trial: false });
      await put(t.factory, TV_ANSWERS_KEY, { v: 1, agreed: { ...AGREED, sentFor: SEED_KEYS.tvIdHash } });
      const result = await t.service.run({ ...REQUEST, secret: DEVICE_ID, allow: true });
      expect(result.failure).toBeNull();
      expect(bodyOf(t.sent[0]!)).toMatchObject({ tvId: DEVICE_KEYS.tvId, agreed: { version: AGREED.version } });
      expect(await agreedOf(t.factory)).toEqual({ ...AGREED, sentFor: DEVICE_KEYS.tvIdHash });
    });

    it('is not in a create or a voucher, which leave it to the next check', async () => {
      for (const beside of [{ household: { label: 'TV' } }, { voucher: '0123456789AB' }] as const) {
        const t = setup();
        await put(t.factory, TV_ANSWERS_KEY, { v: 1, agreed: AGREED });
        expect((await t.service.run({ ...REQUEST, ...beside })).failure).toBeNull();
        expect(t.sent[0]!.url.endsWith(CHECK)).toBe(false);
        expect(bodyOf(t.sent[0]!)).not.toHaveProperty('agreed');
        expect(await agreedOf(t.factory)).toEqual(AGREED);
      }
    });

    it('leaves out one that the server would refuse, and checks all the same', async () => {
      for (const broken of [{ version: '2026-12' }, { lang: 'en-XA' }, { at: -1 }, { at: 1.5 }]) {
        const t = setup();
        await put(t.factory, TV_ANSWERS_KEY, { v: 1, agreed: { ...AGREED, ...broken } });
        expect((await t.service.run(REQUEST)).failure).toBeNull();
        expect(bodyOf(t.sent[0]!), JSON.stringify(broken)).not.toHaveProperty('agreed');
      }
    });
  });

  describe('a run nobody asked for (`quiet`) where nothing locks the TV', () => {
    const FREE: LicenceRunRequest = { ...REQUEST, policy: { ...POLICY, lockFrom: null }, quiet: true };
    const EXEMPT = { state: 'exempt', trialEnds: undefined };
    /** A TV whose last check answered `fields` at `T0`, asked again `days` later. */
    const later = async (days: number, fields: Record<string, unknown> = EXEMPT, request: LicenceRunRequest = FREE, code = false, answers?: unknown): Promise<{ sent: number; result: LicenceResult }> => {
      const t = setup({ respond: () => ({ body: answer({ ...fields, serverNow: T0 + days * DAY, expiresAt: T0 + (days + 7) * DAY }) }) });
      await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
      await put(t.factory, LICENCE_TOKEN_KEY, JSON.parse(answer(fields)));
      await put(t.factory, LICENCE_FIRST_KEY, T0);
      if (answers !== undefined) await put(t.factory, TV_ANSWERS_KEY, answers);
      if (code) await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) });
      t.time.set(T0 + days * DAY);
      return { result: await t.service.run(request), sent: t.sent.length };
    };

    it('sends nothing for 30 days after its last check; the kept token is the answer, with no failure', async () => {
      for (const days of [0, 1, 13, 20, 29]) {
        const { sent, result } = await later(days);
        expect([sent, result.status.state, result.token, result.failure], String(days)).toEqual([0, 'exempt', 'cached', null]);
      }
      const { sent, result } = await later(30);
      expect([sent, result.status.state, result.token]).toEqual([1, 'exempt', 'fresh']);
    });

    it('checks at once when asked, where a rule locks, on a Lablo code, and with any other token', async () => {
      expect((await later(1, EXEMPT, { ...FREE, quiet: false })).sent, 'asked').toBe(1);
      expect((await later(1, EXEMPT, { ...FREE, quiet: undefined })).sent, 'asked, unsaid').toBe(1);
      expect((await later(1, EXEMPT, { ...FREE, policy: POLICY })).sent, 'a rule locks').toBe(1);
      expect((await later(1, EXEMPT, { ...FREE, policy: { ...POLICY, lockFrom: T0 + 300 * DAY } })).sent, 'a rule locks later').toBe(1);
      expect((await later(1, EXEMPT, FREE, true)).sent, 'on a code').toBe(1);
      expect((await later(1, { state: 'licensed', licence: { kind: 'home' }, trialEnds: undefined })).sent, 'licensed').toBe(1);
      expect((await later(1, {})).sent, 'a trial').toBe(1);
      expect((await later(1, { state: 'locked', trialEnds: undefined, blocked: true })).sent, 'blocked').toBe(1);
    });

    it('checks at once with an agreement still to send, and is quiet again once it went', async () => {
      const agreed = { version: '2026-12-16', lang: 'en', at: T0, sentFor: null as string | null };
      expect((await later(1, EXEMPT, FREE, false, { v: 1, agreed })).sent).toBe(1);
      expect((await later(1, EXEMPT, FREE, false, { v: 1, abroad: agreed })).sent).toBe(1);
      expect((await later(1, EXEMPT, FREE, false, { v: 1, agreed: { ...agreed, sentFor: SEED_KEYS.tvIdHash } })).sent).toBe(0);
      expect((await later(1, EXEMPT, FREE, false, { v: 1, policy: agreed, later: agreed })).sent).toBe(0);
    });

    it('checks when it has no token', async () => {
      const t = setup();
      await t.service.run(FREE);
      expect(t.sent).toHaveLength(1);
    });
  });

  describe('where no rule locks the TV, the last contact (step 98b2)', () => {
    const OFF: LicenceRunRequest = { ...REQUEST, policy: { ...POLICY, lockFrom: null } };
    const exempt = (now: number, until: number) => ({ state: 'exempt', ends: null, reason: null, seats: 0, now, changesAt: until });
    const lockedAt = (now: number) => ({ state: 'locked', ends: null, reason: 'unchecked', seats: 0, now, changesAt: null });

    it("a config since the last run counts, though the check fails: kept, it gives the trial's days from then; a run told of none keeps the one it has", async () => {
      const t = setup({ respond: () => 'offline' });
      expect((await t.service.run(OFF)).status).toEqual(exempt(T0, T0 + 42 * DAY));
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBeUndefined();
      t.time.set(T0 + 42 * DAY);
      expect((await t.service.run({ ...OFF, contact: false })).status).toEqual(lockedAt(T0 + 42 * DAY));
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBeUndefined();

      t.time.set(T0 + 50 * DAY);
      const cached: LicenceResult[] = [];
      const freed = await t.service.run({ ...OFF, contact: true }, (found) => cached.push(found));
      // Free before the check is sent.
      expect(cached[0]!.status).toEqual(exempt(T0 + 50 * DAY, T0 + 92 * DAY));
      expect(freed).toMatchObject({ status: exempt(T0 + 50 * DAY, T0 + 92 * DAY), failure: 'network' });
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0 + 50 * DAY);

      // Another start, told of none.
      const next = setup({ factory: t.factory, respond: () => 'offline' });
      next.time.set(T0 + 92 * DAY - 1);
      expect((await next.service.run(OFF)).status).toEqual(exempt(T0 + 92 * DAY - 1, T0 + 92 * DAY));
      next.time.set(T0 + 92 * DAY);
      expect((await next.service.run(OFF)).status).toEqual(lockedAt(T0 + 92 * DAY));
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0 + 50 * DAY);
    });

    it("the later of it and the token's answer counts", async () => {
      let online = true;
      const t = setup({ respond: () => (online ? { body: answer({ state: 'exempt', trialEnds: undefined }) } : 'offline') });
      expect((await t.service.run(OFF)).status).toEqual(exempt(T0, T0 + 14 * DAY));
      online = false;
      t.time.set(T0 + 14 * DAY);
      expect((await t.service.run(OFF)).status).toEqual(exempt(T0 + 14 * DAY, T0 + 42 * DAY));
      expect((await t.service.run({ ...OFF, contact: true })).status).toEqual(exempt(T0 + 14 * DAY, T0 + 56 * DAY));
    });

    it('is kept without a licence policy too, and where a rule locks it gives nothing', async () => {
      const t = setup({ respond: () => 'offline' });
      await t.service.run({ ...REQUEST, policy: null, contact: true });
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0);
      t.time.set(T0 + 42 * DAY);
      expect((await t.service.run({ ...REQUEST, contact: true })).status).toEqual(lockedAt(T0 + 42 * DAY));
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0 + 42 * DAY);
    });

    it('is kept in the trusted time: the running time where the clock stands still', async () => {
      const t = setup({ respond: () => 'offline' });
      await t.service.run({ ...OFF, counted: 0 });
      expect((await t.service.run({ ...OFF, counted: 30 * DAY, contact: true })).status).toEqual(exempt(T0 + 30 * DAY, T0 + 72 * DAY));
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0 + 30 * DAY);
    });

    it('kept with the clock ahead, it moves to the day the clock is set right; an unset clock moves nothing', async () => {
      const t = setup({ respond: () => 'offline' });
      t.time.set(T0 + 170 * DAY);
      await t.service.run({ ...OFF, contact: true });
      t.time.set(0);
      await t.service.run(OFF);
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0 + 170 * DAY);
      t.time.set(T0);
      expect((await t.service.run(OFF)).status).toEqual(exempt(T0, T0 + 42 * DAY));
      expect(await kv(t.factory, LICENCE_CONTACT_KEY)).toBe(T0);
      t.time.set(T0 + 42 * DAY);
      expect((await t.service.run(OFF)).status).toEqual(lockedAt(T0 + 42 * DAY));
    });
  });

  it('sends no check when it can’t keep the licence key it chose (a new seed each run would be a new TV)', async () => {
    const t = setup({ readOnly: true });
    expect(await t.service.run(REQUEST)).toEqual({ status: { state: 'trial', ends: T0 + 42 * DAY, reason: null, seats: 0, now: T0, changesAt: T0 + 42 * DAY }, token: 'none', failure: 'storage', household: false, reach: 'checking' });
    expect(t.sent).toEqual([]);
  });

  it('keeps its names and limits: the kv keys, 10 s and 4 KB', () => {
    expect([LICENCE_MASTER_KEY, LICENCE_TOKEN_KEY, LICENCE_CLOCK_KEY, LICENCE_FIRST_KEY, LICENCE_CONTACT_KEY, LICENCE_HOUSEHOLD_KEY]).toEqual(['licence.master', 'licence.token', 'licence.clock', 'licence.first', 'licence.contact', 'licence.household']);
    expect([LICENCE_TIMEOUT_MS, LICENCE_ANSWER_MAX_BYTES]).toEqual([10_000, 4096]);
  });

  it('takes an answer of exactly the cap, and refuses one byte more', async () => {
    const padded = (length: number) => answer() + ' '.repeat(length - answer().length);
    expect((await setup({ respond: () => ({ body: padded(LICENCE_ANSWER_MAX_BYTES) }) }).service.run(REQUEST)).token).toBe('fresh');
    expect((await setup({ respond: () => ({ body: padded(LICENCE_ANSWER_MAX_BYTES + 1) }) }).service.run(REQUEST)).failure).toBe('too-large');
  });

  it('gives the cached state first without a policy too: exempt', async () => {
    const t = setup();
    const cached: LicenceResult[] = [];
    await t.service.run({ ...REQUEST, policy: null }, (r) => cached.push(r));
    expect(cached).toEqual([{ status: { state: 'exempt', ends: null, reason: null, seats: 0, now: T0, changesAt: null }, token: 'none', failure: null, household: false }]);
  });

  it('chooses a new key when the kept one isn’t one (another source, the wrong length, not text)', async () => {
    for (const record of [{ source: 'code', master: toBase64Url(DEVICE_MASTER) }, { source: 'seed', master: toBase64Url(DEVICE_MASTER.slice(0, 16)) }, { source: 'device', master: 7 }]) {
      const t = setup();
      await put(t.factory, LICENCE_MASTER_KEY, record);
      expect((await t.service.run(REQUEST)).token, JSON.stringify(record)).toBe('fresh');
      expect(t.randoms).toEqual([32]);
      expect(await kv(t.factory, LICENCE_MASTER_KEY)).toEqual({ source: 'seed', master: toBase64Url(SEED) });
    }
  });

  it('refuses a request that isn’t one', async () => {
    const t = setup();
    const bad: Partial<Record<keyof LicenceRunRequest, unknown>>[] = [
      { base: 'ftp://host' },
      { base: BASE + '/' },
      { platform: 'android' },
      { appVersion: '1.1' },
      { appVersion: '1.1.0"' },
      { appId: '' },
      { secret: '' },
      { counted: -1 },
      { counted: NaN },
      { quiet: 1 },
      { quiet: true, voucher: 'ABCDEFGHJKMN' },
      { quiet: true, household: { label: 'TV' } },
      { quiet: true, allow: true },
      { contact: 'yes' },
      { contact: null },
      { contact: 1 },
      { policy: 'on' },
      // A create's label (step 73a): text of 1 to 160 UTF-8 bytes.
      { household: { label: '' } },
      { household: { label: 7 } },
      { household: {} },
      { household: 'make' },
      { household: { label: 'x'.repeat(161) } },
      { household: { label: 'ب'.repeat(81) } },
    ];
    for (const fields of bad) {
      await expect(t.service.run({ ...REQUEST, ...fields } as LicenceRunRequest), JSON.stringify(fields)).rejects.toThrow(TypeError);
    }
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: no free trial after "Not now" (step 78x1a)', () => {
  const DECLINED: LicenceRunRequest = { ...REQUEST, declined: true };
  const LOCKED = { state: 'locked', trialEnds: undefined };
  const lockedAnswer = (): FakeResponse => ({ body: answer(LOCKED) });
  /** The four fields and the flag, as every request that answers a token starts. */
  const APP = `{"tvId":"${SEED_KEYS.tvId}","secret":"${SEED_KEYS.secret}","platform":"webos","appVersion":"1.1.0","trial":false`;

  it('keeps the seed it chooses with `trial: false`, and its check sends the four fields, then `"trial":false`', async () => {
    const t = setup({ respond: lockedAnswer });
    const result = await t.service.run(DECLINED);
    // The server's `locked` says why on this TV: it has no free trial (step 78x1b).
    expect(result).toEqual({ status: { state: 'locked', ends: null, reason: 'no-trial', seats: 0, now: T0, changesAt: T0 + 14 * DAY }, token: 'fresh', failure: null, household: false, tvId: TV_ID, canAllow: true, reach: 'answered' });
    expect(t.randoms).toEqual([32]);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toEqual({ source: 'seed', master: toBase64Url(SEED), trial: false });
    expect(t.sent.map((s) => s.body)).toEqual([APP + '}']);
    expect(licenceCheckRequestSchema.parse(JSON.parse(t.sent[0]!.body!))).toMatchObject({ trial: false });
  });

  it('keeps that choice: later runs say it, with or without `declined`, with a device ID too', async () => {
    const t = setup({ respond: lockedAnswer });
    await t.service.run(DECLINED);
    await t.service.run(REQUEST);
    await t.service.run({ ...REQUEST, secret: DEVICE_ID, declined: false });
    expect(t.randoms).toEqual([32]);
    expect(t.derived).toEqual([]);
    expect(t.sent.map((s) => s.body)).toEqual([APP + '}', APP + '}', APP + '}']);
  });

  it('chooses as before without "Not now": a seed with a trial (the platform gave no ID), or the device ID’s master', async () => {
    for (const request of [REQUEST, { ...REQUEST, declined: false }]) {
      const t = setup();
      expect((await t.service.run(request)).status.state).toBe('trial');
      expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual({ source: 'seed', master: toBase64Url(SEED) });
      expect(t.sent[0]!.body).not.toContain('trial');
    }
    // "Not now" with a device ID can't happen (the ID is read only after "Allow"): the ID decides.
    const t = setup({ respond: () => ({ body: answer({}, DEV, DEVICE_KEYS.tvIdHash) }) });
    await t.service.run({ ...REQUEST, secret: DEVICE_ID, declined: true });
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual({ source: 'device', master: toBase64Url(DEVICE_MASTER) });
    expect(t.sent[0]!.body).not.toContain('trial');
  });

  it('reads a kept record’s `trial`: `false` is no trial, `true` or none a trial; anything else isn’t a record', async () => {
    const cases: [Record<string, unknown>, boolean][] = [
      [{ source: 'seed', master: toBase64Url(SEED), trial: false }, false],
      [{ source: 'seed', master: toBase64Url(SEED), trial: true }, true],
      [{ source: 'seed', master: toBase64Url(SEED) }, true],
      [{ source: 'device', master: toBase64Url(SEED), trial: false }, false],
    ];
    for (const [record, trial] of cases) {
      const t = setup();
      await put(t.factory, LICENCE_MASTER_KEY, record);
      await t.service.run(DECLINED);
      expect(t.randoms, JSON.stringify(record)).toEqual([]);
      expect(t.sent[0]!.body!.includes('"trial":false'), JSON.stringify(record)).toBe(!trial);
    }
    const t = setup();
    await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(DEVICE_MASTER), trial: 'no' });
    await t.service.run(REQUEST);
    expect(t.randoms).toEqual([32]);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual({ source: 'seed', master: toBase64Url(SEED) });
  });

  it('says it on every request that answers a token: the create, a join, a purchase and a voucher', async () => {
    const t = setup({ respond: lockedAnswer });
    await t.service.run({ ...DECLINED, household: { label: 'LG OLED55A1PVA' } });
    await t.service.run({ ...DECLINED, household: { label: 'LG OLED55A1PVA', code: CODES[1]! } });
    await t.service.run({ ...DECLINED, purchase: { country: 'SA', store: 'fake', product: 'home', receipt: 'fake-AbC_12-xyz' } });
    await t.service.run({ ...DECLINED, voucher: '0123456789AB' });
    expect(t.sent.map((s) => s.url.slice(BASE.length))).toEqual(['/v1/licence/household', '/v1/licence/seat', '/v1/licence/purchase', '/v1/licence/redeem']);
    const schemas = [householdSeatRequestSchema, householdSeatRequestSchema, purchaseRequestSchema, licenceRedeemRequestSchema];
    t.sent.forEach((s, i) => {
      expect(s.body!.startsWith(APP + ','), s.url).toBe(true);
      expect(schemas[i]!.parse(JSON.parse(s.body!)), s.url).toMatchObject({ trial: false });
    });
  });

  it('offline before its first token, where its rule locks: locked from its first start, never a trial', async () => {
    const t = setup({ respond: () => 'offline' });
    const result = await t.service.run(DECLINED);
    expect(result).toEqual({ status: { state: 'locked', ends: null, reason: 'no-trial', seats: 0, now: T0, changesAt: null }, token: 'none', failure: 'network', household: false, tvId: TV_ID, canAllow: true, reach: 'checking' });
    // The lock off for its rule: exempt, as any TV.
    expect((await t.service.run({ ...DECLINED, policy: { ...POLICY, lockFrom: null } })).status.state).toBe('exempt');
  });

  it('goes by what it would have chosen when it can’t keep the choice', async () => {
    const t = setup({ readOnly: true });
    expect((await t.service.run(DECLINED)).status).toEqual({ state: 'locked', ends: null, reason: 'no-trial', seats: 0, now: T0, changesAt: null });
    expect((await t.service.run(REQUEST)).status.state).toBe('trial');
    expect((await t.service.run({ ...DECLINED, secret: DEVICE_ID })).status.state).toBe('trial');
    expect(t.sent).toEqual([]);
  });

  it('refuses a `declined` that isn’t true or false', async () => {
    const t = setup();
    for (const declined of ['yes', 1, null]) {
      await expect(t.service.run({ ...REQUEST, declined } as unknown as LicenceRunRequest), String(declined)).rejects.toThrow(TypeError);
    }
    expect(t.sent).toEqual([]);
  });
});

describe("LicenceService: allowing the TV's ID later (step 96y)", () => {
  const DECLINED: LicenceRunRequest = { ...REQUEST, declined: true };
  const ALLOW: LicenceRunRequest = { ...REQUEST, secret: DEVICE_ID, allow: true };
  const LOCKED = { state: 'locked', trialEnds: undefined };
  const NO_TRIAL_SEED = { source: 'seed', master: toBase64Url(SEED), trial: false };
  const DEVICE_RECORD = { source: 'device', master: toBase64Url(DEVICE_MASTER) };
  const DEVICE_TV_ID = tvIdLabel(DEVICE_KEYS.tvIdHash)!;
  const asDevice = (fields: Record<string, unknown> = {}): FakeResponse => ({ body: answer(fields, DEV, DEVICE_KEYS.tvIdHash) });

  /** A TV that said "Not now" and has its first `locked` token; `then` answers what comes after. */
  async function declined(...then: FakeResponse[]) {
    const t = setup({ respond: inTurn({ body: answer(LOCKED) }, ...then) });
    // Offered from the very run that chose the seed.
    expect((await t.service.run(DECLINED)).canAllow).toBe(true);
    return t;
  }

  it('checks as the device ID, and on its token keeps that identity in place of the seed: a trial, no `"trial":false`', async () => {
    const t = await declined(asDevice({ serverNow: T0 + 5 }));
    const cached: LicenceResult[] = [];
    const result = await t.service.run(ALLOW, (found) => cached.push(found));
    // The seed's own state first, then the device ID's.
    expect(cached.map((found) => [found.status.state, found.canAllow, found.tvId])).toEqual([['locked', true, TV_ID]]);
    expect(result).toEqual({ status: { state: 'trial', ends: T0 + 40 * DAY, reason: null, seats: 0, now: T0 + 5, changesAt: T0 + 14 * DAY }, token: 'fresh', failure: null, household: false, tvId: DEVICE_TV_ID });
    expect(t.derived).toEqual([`${DEVICE_ID}|webos|com.lablo.iptv`]);
    expect(t.sent[1]).toMatchObject({ url: `${BASE}/v1/licence/check`, body: `{"tvId":"${DEVICE_KEYS.tvId}","secret":"${DEVICE_KEYS.secret}","platform":"webos","appVersion":"1.1.0"}` });
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual(DEVICE_RECORD);
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(asDevice({ serverNow: T0 + 5 }).body as string));
    expect(await kv(t.factory, LICENCE_FIRST_KEY)).toBe(T0);
    // Later runs are the device ID's, whatever they carry.
    const later = await t.service.run(DECLINED);
    expect(t.sent[2]!.body).toBe(t.sent[1]!.body);
    expect(later).toMatchObject({ status: { state: 'trial' }, tvId: DEVICE_TV_ID });
    expect(later.canAllow).toBeUndefined();
  });

  it('takes the kept backup’s master when it is that ID’s, with nothing derived', async () => {
    const t = await declined(asDevice());
    const other = fakeMaster('kept', 'webos', 'com.lablo.iptv');
    const keys = licenceKeys(other);
    await put(t.factory, BACKUP_MASTER_KEY, { source: 'device', check: secretCheck('webos', 'com.lablo.iptv', DEVICE_ID), master: toBase64Url(other) });
    await t.service.run(ALLOW);
    expect(t.derived).toEqual([]);
    expect(t.sent[1]!.body).toContain(`"tvId":"${keys.tvId}"`);
  });

  it('an ID whose trial is used up: the answer is kept, and the lock says the trial ended', async () => {
    const t = await declined(asDevice(LOCKED));
    const result = await t.service.run(ALLOW);
    expect(result).toMatchObject({ status: { state: 'locked', reason: 'over' }, failure: null, tvId: DEVICE_TV_ID });
    expect(result.canAllow).toBeUndefined();
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual(DEVICE_RECORD);
  });

  it('keeps the seed and its token when the check fails, the token is bad, or the ID is blocked', async () => {
    const cases: [string, FakeResponse][] = [
      ['status', { status: 500, body: '' }],
      ['rate', { status: 429, body: '' }],
      ['refused', { status: 401, body: '' }],
      ['bad-token', { body: answer({}, OTHER, DEVICE_KEYS.tvIdHash) }],
      // The seed's own token isn't the device ID's.
      ['bad-token', { body: answer() }],
      // Older than the kept one.
      ['bad-token', asDevice({ serverNow: T0 - 1 })],
      ['blocked', asDevice({ ...LOCKED, blocked: true })],
    ];
    for (const [failure, response] of cases) {
      const t = await declined(response);
      const before = await kv(t.factory, LICENCE_TOKEN_KEY);
      const result = await t.service.run(ALLOW);
      expect(result, failure).toMatchObject({ status: { state: 'locked', reason: 'no-trial' }, token: 'cached', failure, tvId: TV_ID, canAllow: true });
      expect(t.sent, failure).toHaveLength(2);
      expect(await kv(t.factory, LICENCE_MASTER_KEY), failure).toStrictEqual(NO_TRIAL_SEED);
      expect(await kv(t.factory, LICENCE_TOKEN_KEY), failure).toEqual(before);
    }
  });

  it('keeps the seed when the new identity can’t be kept', async () => {
    const t = await declined(asDevice());
    const readOnly = setup({ factory: t.factory, readOnly: true, respond: () => asDevice() });
    expect(await readOnly.service.run(ALLOW)).toMatchObject({ status: { state: 'locked', reason: 'no-trial' }, token: 'cached', failure: 'storage', tvId: TV_ID, canAllow: true });
    expect(readOnly.sent).toHaveLength(1);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual(NO_TRIAL_SEED);
  });

  it('refuses, with nothing sent, without an ID, with a Lablo code kept, on a licence, blocked, offline too long, or with no lock here', async () => {
    const licensed = { state: 'licensed', trialEnds: undefined, licence: { kind: 'one' } };
    const cases: [string, Partial<LicenceRunRequest>, Record<string, unknown>, string | null][] = [
      ['no ID', { secret: null }, LOCKED, null],
      ['a code', {}, LOCKED, CODES[0]!],
      ['a licence', {}, licensed, null],
      ['a pass that runs', {}, { ...licensed, licence: { kind: 'pass', until: T0 + DAY } }, null],
      ['blocked', {}, { ...LOCKED, blocked: true }, null],
      ['past the hold', {}, { ...licensed, serverNow: T0 - 20 * DAY, expiresAt: T0 - 13 * DAY }, null],
      ['no lock here', { policy: { ...POLICY, lockFrom: null } }, { state: 'exempt', trialEnds: undefined }, null],
      ['no config', { policy: null }, LOCKED, null],
      ['never online', { policy: { ...POLICY, neverOnline: true, tokenKeys: [] } }, LOCKED, null],
    ];
    for (const [name, fields, token, code] of cases) {
      const t = setup();
      await put(t.factory, LICENCE_MASTER_KEY, NO_TRIAL_SEED);
      await put(t.factory, LICENCE_TOKEN_KEY, JSON.parse(answer(token)));
      if (code !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code });
      const result = await t.service.run({ ...ALLOW, ...fields });
      expect(result.failure, name).toBe('refused');
      expect(result.canAllow, name).toBe(name === 'no ID' ? true : undefined);
      expect(t.sent, name).toEqual([]);
      expect(await kv(t.factory, LICENCE_MASTER_KEY), name).toStrictEqual(NO_TRIAL_SEED);
    }
  });

  it('may after a pass that ended, and while free until a rule’s later day', async () => {
    const pass = { state: 'licensed', trialEnds: undefined, licence: { kind: 'pass', until: T0 - 1 }, serverNow: T0 - DAY, expiresAt: T0 + 6 * DAY };
    for (const [token, fields] of [[pass, {}], [{ trialEnds: T0 + 2 * DAY }, { policy: { ...POLICY, lockFrom: T0 + 2 * DAY } }]] as const) {
      const t = setup({ respond: () => asDevice() });
      await put(t.factory, LICENCE_MASTER_KEY, NO_TRIAL_SEED);
      await put(t.factory, LICENCE_TOKEN_KEY, JSON.parse(answer(token)));
      expect(await t.service.run({ ...ALLOW, ...fields })).toMatchObject({ status: { state: 'trial' }, failure: null });
      expect(await kv(t.factory, LICENCE_MASTER_KEY)).toStrictEqual(DEVICE_RECORD);
    }
  });

  it('is the check on a TV that has its ID’s identity already, and refused on a seed with a trial', async () => {
    const t = setup({ respond: () => asDevice() });
    await put(t.factory, LICENCE_MASTER_KEY, DEVICE_RECORD);
    expect(await t.service.run(ALLOW)).toMatchObject({ status: { state: 'trial' }, token: 'fresh', failure: null });
    const trial = setup();
    expect((await trial.service.run(REQUEST)).canAllow).toBeUndefined();
    expect(await trial.service.run(ALLOW)).toMatchObject({ failure: 'refused' });
    expect(trial.sent).toHaveLength(1);
  });

  it('refuses an `allow` that isn’t true or false, or beside a create, a purchase or a voucher', async () => {
    const t = setup();
    const beside = [{ allow: 'yes' }, { allow: 1 }, { allow: true, household: { label: 'TV' } }, { allow: true, voucher: '0123456789AB' }, { allow: true, purchase: { country: 'SA', store: 'fake', product: 'home', receipt: 'fake-AbC_12-xyz' } }];
    for (const fields of beside) await expect(t.service.run({ ...ALLOW, ...fields } as unknown as LicenceRunRequest), JSON.stringify(fields)).rejects.toThrow(TypeError);
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: the household (step 73a)', () => {
  const LABEL = 'LG OLED55A1PVA';
  const MAKE: LicenceRunRequest = { ...REQUEST, household: { label: LABEL } };
  /** The same, with a code typed at this TV. */
  const TYPED: LicenceRunRequest = { ...REQUEST, household: { label: LABEL, code: CODES[1]! } };
  /** The create's answer: a trial on one seat. */
  const seated = (fields: Record<string, unknown> = {}) => ({ body: answer({ seats: 1, ...fields }) });

  it('makes the household: a new code and its key kept before the request, then exactly the seven fields, the label sealed; the token taken', async () => {
    let keptFirst: unknown = 'not read';
    const t = setup({ respond: () => seated() });
    const result = await t.service.run(MAKE, () => undefined);
    expect(result).toEqual({ status: { ...trialAt(T0), seats: 1 }, token: 'fresh', failure: null, household: true, tvId: TV_ID });
    expect(t.codes).toEqual([CODES[0]]);
    expect(t.keyed).toEqual([CODES[0]]);
    const key = fakeHouseholdKey(CODES[0]!);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[0], key: toBase64Url(key) });
    // The create in place of the check: nothing else went.
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/household', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'label']);
    expect(householdSeatRequestSchema.safeParse(body).success).toBe(true);
    const keys = householdKeys(key);
    expect([body.tvId, body.secret, body.platform, body.appVersion, body.householdId, body.auth]).toEqual([SEED_KEYS.tvId, SEED_KEYS.secret, 'webos', '1.1.0', keys.householdId, keys.auth]);
    const label = body.label as { nonce: string; ct: string };
    expect(Object.keys(label)).toEqual(['nonce', 'ct']);
    expect(openSeatLabel(label, keys.labelKey)).toBe(LABEL);
    // The code, the key and the label in the clear never cross.
    for (const secret of [CODES[0]!, toBase64Url(key), LABEL, toBase64Url(keys.labelKey)]) expect(t.sent[0]!.body).not.toContain(secret);
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(seated().body));
    keptFirst = await kv(t.factory, LICENCE_FIRST_KEY);
    expect(keptFirst).toBe(T0);
  });

  it('keeps the code before it sends: a failed create keeps it, and the next try sends the same household', async () => {
    let fail = true;
    const t = setup({ respond: () => (fail ? { status: 503 } : seated()) });
    const failed = await t.service.run(MAKE);
    expect([failed.failure, failed.household, failed.token]).toEqual(['status', true, 'none']);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) });
    fail = false;
    const made = await t.service.run(MAKE);
    expect([made.failure, made.household, made.status.seats]).toEqual([null, true, 1]);
    // One code made, one key derived; both requests name the same household.
    expect(t.codes).toEqual([CODES[0]]);
    expect(t.keyed).toEqual([CODES[0]]);
    const ids = t.sent.map((s) => (JSON.parse(s.body!) as { householdId: string }).householdId);
    expect(ids).toEqual([householdKeys(fakeHouseholdKey(CODES[0]!)).householdId, householdKeys(fakeHouseholdKey(CODES[0]!)).householdId]);
    // Each label sealed afresh (a new nonce each time).
    const nonces = t.sent.map((s) => (JSON.parse(s.body!) as { label: { nonce: string } }).label.nonce);
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  it('says `conflict` for a 409 (a sixth seat, or a TV seated in another household); the other failures as the check', async () => {
    const cases: [FakeResponse | 'offline', LicenceResult['failure']][] = [
      [{ status: 409 }, 'conflict'],
      [{ status: 404 }, 'status'],
      [{ status: 401 }, 'refused'],
      [{ status: 429 }, 'rate'],
      ['offline', 'network'],
      [{ body: answer({ seats: 1 }, OTHER) }, 'bad-token'],
    ];
    for (const [response, failure] of cases) {
      const t = setup({ respond: () => response });
      const result = await t.service.run(MAKE);
      expect([result.failure, result.household], JSON.stringify(response)).toEqual([failure, true]);
    }
  });

  it('forgets this TV’s yes to the sync with a new code, made or joined: it was for the TVs on the old one; the other answers stay', async () => {
    const yes = { yes: true, at: 1, lang: 'en' };
    for (const run of [MAKE, TYPED]) {
      for (const before of [undefined, { code: CODES[2], key: toBase64Url(fakeHouseholdKey(CODES[2]!)) }]) {
        // (A make keeps a kept code: only a join changes it.)
        if (run === MAKE && before !== undefined) continue;
        const t = setup({ respond: () => seated() });
        if (before !== undefined) await put(t.factory, LICENCE_HOUSEHOLD_KEY, before);
        await put(t.factory, TV_ANSWERS_KEY, { v: 1, backup: yes, sync: yes });
        expect((await t.service.run(run)).failure).toBeNull();
        expect(await kv(t.factory, TV_ANSWERS_KEY)).toEqual({ v: 1, backup: yes });
      }
    }
  });

  it('keeps that yes with the code kept already: a create on it, its key derived, the same code typed again; and after a join that failed', async () => {
    const answers = { v: 1, sync: { yes: true, at: 1, lang: 'en' } };
    const joined = TYPED.household!.code!;
    const cases: [LicenceRunRequest, unknown, FakeResponse][] = [
      [MAKE, { code: CODES[1], key: toBase64Url(fakeHouseholdKey(CODES[1]!)) }, seated()],
      [MAKE, { code: CODES[2] }, seated()],
      [TYPED, { code: joined, key: toBase64Url(fakeHouseholdKey(joined)) }, seated()],
      [TYPED, { code: CODES[2], key: toBase64Url(fakeHouseholdKey(CODES[2]!)) }, { status: 404 }],
    ];
    for (const [run, household, response] of cases) {
      const t = setup({ respond: () => response });
      await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
      await put(t.factory, TV_ANSWERS_KEY, answers);
      await t.service.run(run);
      expect(await kv(t.factory, TV_ANSWERS_KEY)).toEqual(answers);
    }
  });

  it('uses a kept code that has no key yet (a restore brought it): its key derived and kept, no new code', async () => {
    const t = setup({ respond: () => seated() });
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[2] });
    expect((await t.service.run(MAKE)).failure).toBeNull();
    expect(t.codes).toEqual([]);
    expect(t.keyed).toEqual([CODES[2]]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[2], key: toBase64Url(fakeHouseholdKey(CODES[2]!)) });
    expect((JSON.parse(t.sent[0]!.body!) as { householdId: string }).householdId).toBe(householdKeys(fakeHouseholdKey(CODES[2]!)).householdId);
  });

  it('uses a kept code and key as they are: no scrypt', async () => {
    const t = setup({ respond: () => seated() });
    const key = toBase64Url(fakeHouseholdKey(CODES[1]!));
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[1], key });
    expect((await t.service.run(MAKE)).failure).toBeNull();
    expect([t.codes, t.keyed]).toEqual([[], []]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[1], key });
  });

  it('makes a new code where the kept record isn’t one (not a code, a key of the wrong length, not an object)', async () => {
    for (const record of [{ code: 'ABC' }, { code: CODES[1]!.toLowerCase() }, { code: CODES[1], key: toBase64Url(new Uint8Array(16)) }, { code: 7 }, 'text', null]) {
      const t = setup({ respond: () => seated() });
      await put(t.factory, LICENCE_HOUSEHOLD_KEY, record);
      expect((await t.service.run(MAKE)).failure, JSON.stringify(record)).toBeNull();
      expect(t.codes, JSON.stringify(record)).toEqual([CODES[0]]);
      expect((await kv(t.factory, LICENCE_HOUSEHOLD_KEY)) as { code: string }).toEqual({ code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) });
    }
  });

  it('without a licence policy: no household made and nothing sent (no key could verify its token)', async () => {
    const t = setup({ respond: () => seated() });
    const result = await t.service.run({ ...MAKE, policy: null });
    expect(result).toEqual({ status: { state: 'exempt', ends: null, reason: null, seats: 0, now: T0, changesAt: null }, token: 'none', failure: 'refused', household: false });
    expect([t.sent, t.codes, t.keyed]).toEqual([[], [], []]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toBeUndefined();
  });

  it('can’t keep the code: nothing sent (a code the TV can’t show again would be lost)', async () => {
    const t = setup({ readOnly: true, respond: () => seated() });
    const result = await t.service.run(MAKE);
    expect([result.failure, result.household]).toEqual(['storage', false]);
    expect(t.sent).toEqual([]);
    // The licence key kept already (so only the household's write fails): still nothing sent, no check in its place.
    const kept = setup({ readOnly: true, respond: () => seated() });
    await put(kept.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
    const refused = await kept.service.run(MAKE);
    expect([refused.failure, refused.household, refused.token]).toEqual(['storage', false, 'none']);
    expect(kept.sent).toEqual([]);
  });

  it('a check says whether a code is kept, the cached state too; it never sends the household', async () => {
    const t = setup();
    expect((await t.service.run(REQUEST)).household).toBe(false);
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[1] });
    const cached: LicenceResult[] = [];
    const result = await t.service.run(REQUEST, (r) => cached.push(r));
    expect([cached[0]!.household, result.household]).toEqual([true, true]);
    for (const sent of t.sent) expect(sent.url).toBe(BASE + '/v1/licence/check');
    // Without a policy too.
    expect((await t.service.run({ ...REQUEST, policy: null })).household).toBe(true);
  });

  it('`code()` gives the kept code (a restored one too), or null', async () => {
    const t = setup({ respond: () => seated() });
    expect(await t.service.code()).toBeNull();
    await t.service.run(MAKE);
    expect(await t.service.code()).toBe(CODES[0]);
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[2] });
    expect(await t.service.code()).toBe(CODES[2]);
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: 'not one' });
    expect(await t.service.code()).toBeNull();
  });
});

describe('LicenceService: joining by the Lablo code (step 73b1)', () => {
  const LABEL = 'Samsung UA32T5300AUXEG';
  const JOIN: LicenceRunRequest = { ...REQUEST, household: { label: LABEL, code: CODES[1]! } };
  const seated = (fields: Record<string, unknown> = {}) => ({ body: answer({ seats: 2, ...fields }) });

  it('joins with the typed code: its key derived, exactly the seven fields to `/seat` (never the create), the code kept once the token is taken', async () => {
    const t = setup({ respond: () => seated() });
    const result = await t.service.run(JOIN);
    expect(result).toEqual({ status: { ...trialAt(T0), seats: 2 }, token: 'fresh', failure: null, household: true, tvId: TV_ID });
    // No new code: the typed one's key.
    expect([t.codes, t.keyed]).toEqual([[], [CODES[1]]]);
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/seat', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'label']);
    expect(householdSeatRequestSchema.safeParse(body).success).toBe(true);
    const key = fakeHouseholdKey(CODES[1]!);
    const keys = householdKeys(key);
    expect([body.tvId, body.secret, body.householdId, body.auth]).toEqual([SEED_KEYS.tvId, SEED_KEYS.secret, keys.householdId, keys.auth]);
    expect(openSeatLabel(body.label as { nonce: string; ct: string }, keys.labelKey)).toBe(LABEL);
    for (const secret of [CODES[1]!, toBase64Url(key), LABEL, toBase64Url(keys.labelKey)]) expect(t.sent[0]!.body).not.toContain(secret);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[1], key: toBase64Url(key) });
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(seated().body));
  });

  it('keeps nothing when the join gives no token: `unknown` for a 404 (no household has the code), `conflict` for a 409, the others as the check', async () => {
    const cases: [FakeResponse | 'offline', LicenceResult['failure']][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 409 }, 'conflict'],
      [{ status: 401 }, 'refused'],
      [{ status: 400 }, 'refused'],
      [{ status: 429 }, 'rate'],
      [{ status: 503 }, 'status'],
      ['offline', 'network'],
      [{ body: answer({ seats: 2 }, OTHER) }, 'bad-token'],
    ];
    for (const [response, failure] of cases) {
      const t = setup({ respond: () => response });
      const result = await t.service.run(JOIN);
      expect([result.failure, result.household, result.token], JSON.stringify(response)).toEqual([failure, false, 'none']);
      expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY), JSON.stringify(response)).toBeUndefined();
    }
  });

  it('a blocked TV’s join (403 `blocked`, step 94c4) keeps no code: its check’s token is taken, the state is the blocked lock', async () => {
    const t = setup({ respond: inTurn({ status: 403, body: JSON.stringify({ error: 'blocked' }) }, { body: answer({ state: 'locked', blocked: true }) }) });
    const result = await t.service.run(JOIN);
    expect([result.failure, result.household, result.token, result.status.reason]).toEqual(['blocked', false, 'fresh', 'blocked']);
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/seat', BASE + '/v1/licence/check']);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toBeUndefined();
  });

  it('a failed join leaves a kept code as it was; one that works replaces it', async () => {
    let status = 404;
    const t = setup({ respond: () => (status === 200 ? seated() : { status }) });
    const mine = { code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) };
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, mine);
    const failed = await t.service.run(JOIN);
    expect([failed.failure, failed.household]).toEqual(['unknown', true]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(mine);
    status = 200;
    expect((await t.service.run(JOIN)).failure).toBeNull();
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[1], key: toBase64Url(fakeHouseholdKey(CODES[1]!)) });
  });

  it('a join that can’t keep the code after its token says `storage` (the seat stands, the token is taken)', async () => {
    const t = setup({ readOnly: true, respond: () => seated() });
    await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
    const result = await t.service.run(JOIN);
    expect([result.failure, result.household, result.token, result.status.seats]).toEqual(['storage', false, 'fresh', 2]);
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/seat']);
  });

  it('without a licence policy: no join sent', async () => {
    const t = setup({ respond: () => seated() });
    const result = await t.service.run({ ...JOIN, policy: null });
    expect([result.failure, result.household]).toEqual(['refused', false]);
    expect([t.sent, t.keyed]).toEqual([[], []]);
  });

  it('refuses a code that isn’t exactly a TV’s (licence.js reads the typed text first)', async () => {
    for (const code of [CODES[1]!.toLowerCase(), CODES[1]!.slice(0, 4) + '-' + CODES[1]!.slice(4), 'ABC', 7, '']) {
      const t = setup();
      await expect(t.service.run({ ...REQUEST, household: { label: LABEL, code: code as string } }), String(code)).rejects.toThrow(TypeError);
      expect(t.sent).toEqual([]);
    }
  });
});

describe('LicenceService: the seat list and the removal (step 73b1)', () => {
  const SEAT_A = toBase64Url(new Uint8Array(16).fill(1));
  const SEAT_B = toBase64Url(new Uint8Array(16).fill(2));
  const SEAT_C = toBase64Url(new Uint8Array(16).fill(3));
  const KEPT_KEY = fakeHouseholdKey(CODES[0]!);
  const kept = { code: CODES[0], key: toBase64Url(KEPT_KEY) };
  const master = { source: 'seed', master: toBase64Url(SEED) };

  /**
   * The server's list: two labels sealed under `key`'s label key, one under another household's;
   * the first covered, the second not, the third as a server before step 96m1 sends it (no `covered`).
   */
  function list(key: Uint8Array = KEPT_KEY): string {
    const labelKey = householdKeys(key).labelKey;
    const foreign = householdKeys(fakeHouseholdKey(CODES[2]!)).labelKey;
    return JSON.stringify({
      seats: [
        { seat: SEAT_A, label: sealSeatLabel('LG OLED55A1PVA', labelKey), addedAt: T0 - 2 * DAY, seenAt: T0 - DAY, self: true, covered: true },
        { seat: SEAT_B, label: sealSeatLabel('غرفة الجلوس', labelKey), addedAt: T0 - DAY, seenAt: T0, self: false, covered: false },
        { seat: SEAT_C, label: sealSeatLabel('Not ours', foreign), addedAt: T0, seenAt: T0, self: false },
      ],
    });
  }
  const opened = [
    { seat: SEAT_A, label: 'LG OLED55A1PVA', addedAt: T0 - 2 * DAY, seenAt: T0 - DAY, self: true, covered: true },
    { seat: SEAT_B, label: 'غرفة الجلوس', addedAt: T0 - DAY, seenAt: T0, self: false, covered: false },
    { seat: SEAT_C, label: null, addedAt: T0, seenAt: T0, self: false, covered: false },
  ];

  async function ready(respond: () => FakeResponse | 'offline' = () => ({ body: list() }), household: unknown = kept) {
    const t = setup({ respond });
    await put(t.factory, LICENCE_MASTER_KEY, master);
    if (household !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
    return t;
  }

  it('lists the seats: exactly the TV’s and the household’s four fields, each label opened with the label key (null when it doesn’t open)', async () => {
    const t = await ready();
    expect(await t.service.seats({ base: BASE })).toEqual({ ok: true, seats: opened });
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/seats', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'householdId', 'auth']);
    expect(seatListRequestSchema.safeParse(body).success).toBe(true);
    const keys = householdKeys(KEPT_KEY);
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, householdId: keys.householdId, auth: keys.auth });
    // The kept key: no scrypt.
    expect(t.keyed).toEqual([]);
  });

  it('removes a seat: the four fields and the seat to `/seat/remove`, the answer’s list opened', async () => {
    const t = await ready();
    expect(await t.service.remove({ base: BASE, seat: SEAT_B })).toEqual({ ok: true, seats: opened });
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/seat/remove']);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'householdId', 'auth', 'seat']);
    expect(seatRemoveRequestSchema.safeParse(body).success).toBe(true);
    expect(body.seat).toBe(SEAT_B);
  });

  it('a typed code names the household (a TV with no seat freeing one on a full code): its key derived, the kept record untouched', async () => {
    const typedKey = fakeHouseholdKey(CODES[1]!);
    const t = await ready(() => ({ body: list(typedKey) }), null);
    const result = await t.service.seats({ base: BASE, code: CODES[1]! });
    expect(result.ok && result.seats.map((s) => s.label)).toEqual(['LG OLED55A1PVA', 'غرفة الجلوس', null]);
    expect(t.keyed).toEqual([CODES[1]]);
    expect((JSON.parse(t.sent[0]!.body!) as { householdId: string }).householdId).toBe(householdKeys(typedKey).householdId);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toBeUndefined();
    expect((await t.service.remove({ base: BASE, seat: SEAT_C, code: CODES[1]! })).ok).toBe(true);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toBeUndefined();
  });

  it('a kept code with no key (a restore’s): its key derived once and kept', async () => {
    const t = await ready(undefined, { code: CODES[0] });
    expect((await t.service.seats({ base: BASE })).ok).toBe(true);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(kept);
    expect((await t.service.seats({ base: BASE })).ok).toBe(true);
    expect(t.keyed).toEqual([CODES[0]]);
  });

  it('sends nothing without the TV’s kept key or a household (`refused`)', async () => {
    const none = setup({ respond: () => ({ body: list() }) });
    await put(none.factory, LICENCE_HOUSEHOLD_KEY, kept);
    expect(await none.service.seats({ base: BASE })).toEqual({ ok: false, failure: 'refused' });
    expect(await none.service.remove({ base: BASE, seat: SEAT_A })).toEqual({ ok: false, failure: 'refused' });
    const empty = await ready(undefined, null);
    expect(await empty.service.seats({ base: BASE })).toEqual({ ok: false, failure: 'refused' });
    expect(await empty.service.remove({ base: BASE, seat: SEAT_A })).toEqual({ ok: false, failure: 'refused' });
    expect([none.sent, empty.sent, none.keyed, empty.keyed]).toEqual([[], [], [], []]);
  });

  it('says why a list or a removal failed: `unknown` for 404 (no household, the seat gone), an answer that isn’t a list `status`', async () => {
    const cases: [FakeResponse | 'offline', string][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 401 }, 'refused'],
      [{ status: 413 }, 'refused'],
      [{ status: 429 }, 'rate'],
      // A 409 means only a removal past the household's cap (step 78x4): without `until` it isn't one.
      [{ status: 409 }, 'status'],
      [{ status: 500 }, 'status'],
      ['offline', 'network'],
      [{ body: '{"seats":"none"}' }, 'status'],
      [{ body: 'not json' }, 'status'],
      [{ body: JSON.stringify({ seats: [...(JSON.parse(list()) as { seats: unknown[] }).seats, ...(JSON.parse(list()) as { seats: unknown[] }).seats] }) }, 'status'],
      [{ body: 'x'.repeat(LICENCE_ANSWER_MAX_BYTES + 1) }, 'too-large'],
    ];
    for (const [response, failure] of cases) {
      const t = await ready(() => response);
      expect(await t.service.seats({ base: BASE }), JSON.stringify(response).slice(0, 60)).toEqual({ ok: false, failure });
      expect(await t.service.remove({ base: BASE, seat: SEAT_A }), JSON.stringify(response).slice(0, 60)).toEqual({ ok: false, failure });
    }
  });

  it('reads a removal’s 409 (step 78x4): `conflict` with when one more removal is allowed; a 409 without it, or to the list, is `status`', async () => {
    const until = Date.UTC(2026, 11, 31, 9);
    const capped = await ready(() => ({ status: 409, body: JSON.stringify({ error: 'conflict', until }) }));
    expect(await capped.service.remove({ base: BASE, seat: SEAT_A })).toEqual({ ok: false, failure: 'conflict', until });
    expect(await capped.service.seats({ base: BASE })).toEqual({ ok: false, failure: 'status' });
    for (const body of ['{"error":"conflict"}', '{"error":"conflict","until":-1}', '{"error":"not_found","until":1}', 'not json', `{"error":"conflict","until":${until},"x":"${'x'.repeat(LICENCE_ANSWER_MAX_BYTES)}"}`]) {
      const t = await ready(() => ({ status: 409, body }));
      expect(await t.service.remove({ base: BASE, seat: SEAT_A }), body.slice(0, 40)).toEqual({ ok: false, failure: 'status' });
    }
  });

  it('gives up after the time limit (`timeout`)', async () => {
    let wake = (): void => undefined;
    const t = await ready(() => ({ body: list(), beforeChunk: () => new Promise<void>((resolve) => (wake = resolve)) }));
    const pending = t.service.seats({ base: BASE });
    for (let i = 0; i < 50 && t.sent.length === 0; i++) await settle();
    await t.time.advance(LICENCE_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, failure: 'timeout' });
    wake();
    await settle();
    expect(t.cancelled()).toBe(1);
  });

  it('refuses a request that isn’t one: the base, a code, a seat', async () => {
    const t = await ready();
    await expect(t.service.seats({ base: 'ftp://x' })).rejects.toThrow(TypeError);
    await expect(t.service.seats({ base: BASE, code: CODES[1]!.toLowerCase() })).rejects.toThrow(TypeError);
    await expect(t.service.remove({ base: BASE, seat: 'short' })).rejects.toThrow(TypeError);
    await expect(t.service.remove({ base: BASE, seat: SEAT_A + 'A' })).rejects.toThrow(TypeError);
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: the payment start (decision 20, step 90b1)', () => {
  const KEPT_KEY = fakeHouseholdKey(CODES[0]!);
  const kept = { code: CODES[0], key: toBase64Url(KEPT_KEY) };
  const master = { source: 'seed', master: toBase64Url(SEED) };
  const HOUSEHOLD = householdKeys(KEPT_KEY);
  const started = (): FakeResponse => ({ status: 204 });

  async function ready(respond: () => FakeResponse | 'offline' = started, household: unknown = kept) {
    const t = setup({ respond });
    await put(t.factory, LICENCE_MASTER_KEY, master);
    if (household !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
    return t;
  }

  it('posts exactly the TV’s and the kept household’s four fields to `/v1/licence/payment`; a 204 is done', async () => {
    const t = await ready();
    expect(await t.service.paymentStart({ base: BASE })).toEqual({ ok: true });
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/payment', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'householdId', 'auth']);
    expect(paymentStartRequestSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, householdId: HOUSEHOLD.householdId, auth: HOUSEHOLD.auth });
    expect(t.keyed).toEqual([]);
    expect(t.sent[0]!.body).not.toContain(CODES[0]!);
  });

  it('names the product last when one is given (the upgrade, step 90c2), and refuses an unknown one, sending nothing', async () => {
    for (const product of ['upgrade', 'home', 'one'] as const) {
      const t = await ready();
      expect(await t.service.paymentStart({ base: BASE, product }), product).toEqual({ ok: true });
      const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
      expect(Object.keys(body), product).toEqual(['tvId', 'secret', 'householdId', 'auth', 'product']);
      expect(body, product).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, householdId: HOUSEHOLD.householdId, auth: HOUSEHOLD.auth, product });
      expect(paymentStartRequestSchema.safeParse(body).success, product).toBe(true);
    }
    const t = await ready();
    for (const product of ['pass', 'lifetime', 'Upgrade', '', 'upgrade"}']) {
      await expect(t.service.paymentStart({ base: BASE, product: product as 'one' }), product).rejects.toThrow(TypeError);
    }
    expect(t.sent).toEqual([]);
  });

  it('Task 10: the box’s agreement goes last; none given, the terms this TV agreed to last (`tv.answers`); a broken one sends nothing', async () => {
    const box = { version: '2026-12-16', lang: 'fr', at: 1_797_000_000_000 };
    const t = await ready();
    expect(await t.service.paymentStart({ base: BASE, product: 'upgrade', agreed: box })).toEqual({ ok: true });
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'householdId', 'auth', 'product', 'agreed']);
    expect(body['agreed']).toEqual(box);
    expect(paymentStartRequestSchema.safeParse(body).success).toBe(true);
    // None given: the kept one, without what only the TV keeps.
    const k = await ready();
    await put(k.factory, TV_ANSWERS_KEY, { v: 1, agreed: { version: '2026-12-16', lang: 'ar', at: 1_796_000_000_000, sentFor: 'x' } });
    expect(await k.service.paymentStart({ base: BASE })).toEqual({ ok: true });
    expect((JSON.parse(k.sent[0]!.body!) as Record<string, unknown>)['agreed']).toEqual({ version: '2026-12-16', lang: 'ar', at: 1_796_000_000_000 });
    // None kept either: none sent.
    const n = await ready();
    expect(await n.service.paymentStart({ base: BASE })).toEqual({ ok: true });
    expect(Object.keys(JSON.parse(n.sent[0]!.body!) as Record<string, unknown>)).not.toContain('agreed');
    const b = await ready();
    for (const agreed of [{ ...box, version: '16-12-2026' }, { ...box, lang: 'de' }, { ...box, at: 1.5 }, { ...box, at: -1 }, { ...box, version: '2026-12-16"' }]) {
      await expect(b.service.paymentStart({ base: BASE, agreed }), JSON.stringify(agreed)).rejects.toThrow(TypeError);
    }
    expect(b.sent).toEqual([]);
  });

  it('a kept code with no key (a restore’s): its key derived once and kept, then the start posted', async () => {
    const t = await ready(undefined, { code: CODES[0] });
    expect(await t.service.paymentStart({ base: BASE })).toEqual({ ok: true });
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(kept);
    expect((JSON.parse(t.sent[0]!.body!) as { householdId: string }).householdId).toBe(HOUSEHOLD.householdId);
  });

  it('sends nothing without the TV’s kept key or a household (`refused`)', async () => {
    const none = setup({ respond: started });
    await put(none.factory, LICENCE_HOUSEHOLD_KEY, kept);
    expect(await none.service.paymentStart({ base: BASE })).toEqual({ ok: false, failure: 'refused' });
    const empty = await ready(undefined, null);
    expect(await empty.service.paymentStart({ base: BASE })).toEqual({ ok: false, failure: 'refused' });
    expect([none.sent, empty.sent]).toEqual([[], []]);
  });

  it('says why not: `unknown` for 404, `conflict` for 409 (no seat there), and a 200 is no 204 (`status`)', async () => {
    const cases: [FakeResponse | 'offline', string][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 409 }, 'conflict'],
      [{ status: 409, body: JSON.stringify({ error: 'conflict' }) }, 'conflict'],
      [{ status: 400 }, 'refused'],
      [{ status: 401 }, 'refused'],
      [{ status: 429 }, 'rate'],
      [{ status: 503 }, 'status'],
      [{ status: 200 }, 'status'],
      [{ status: 200, body: '{}' }, 'status'],
      [{ status: 403, body: JSON.stringify({ error: 'not_offered' }) }, 'not-offered'],
      [{ status: 403, body: JSON.stringify({ error: 'not-offered' }) }, 'status'],
      // Task 10: the terms now published weren't what the TV sent.
      [{ status: 403, body: JSON.stringify({ error: 'agree_first' }) }, 'agree'],
      [{ status: 403 }, 'status'],
      ['offline', 'network'],
    ];
    for (const [response, failure] of cases) {
      const t = await ready(() => response);
      expect(await t.service.paymentStart({ base: BASE }), JSON.stringify(response)).toEqual({ ok: false, failure });
    }
  });

  it('gives up after the time limit (`timeout`)', async () => {
    let wake = (): void => undefined;
    const t = await ready(() => ({ body: '{}', beforeChunk: () => new Promise<void>((resolve) => (wake = resolve)) }));
    const pending = t.service.paymentStart({ base: BASE });
    for (let i = 0; i < 50 && t.sent.length === 0; i++) await settle();
    await t.time.advance(LICENCE_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, failure: 'timeout' });
    wake();
    await settle();
    expect(t.cancelled()).toBe(1);
  });

  it('refuses a base that isn’t the API’s origin, sending nothing', async () => {
    const t = await ready();
    for (const base of ['ftp://x', BASE + '/', BASE + '/v1', '']) await expect(t.service.paymentStart({ base }), base).rejects.toThrow(TypeError);
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: Samsung’s lists’ CheckValues (step 76a1)', () => {
  const KEPT_KEY = fakeHouseholdKey(CODES[0]!);
  const kept = { code: CODES[0], key: toBase64Url(KEPT_KEY) };
  const master = { source: 'seed', master: toBase64Url(SEED) };
  const CHECK_VALUE = 'R4dBBjAxbWOuFba0Yya4dSg1VBCby9XHeoff8NtaEuA=';
  const KEYED = { appId: '3201911019876', zone: 'DEV', checkValue: CHECK_VALUE };

  async function ready(respond: () => FakeResponse | 'offline' = () => ({ body: JSON.stringify(KEYED) }), household: unknown = kept) {
    const t = setup({ respond });
    await put(t.factory, LICENCE_MASTER_KEY, master);
    if (household !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
    return t;
  }

  const sentBody = (t: { sent: Sent[] }, i = 0): Record<string, unknown> => JSON.parse(t.sent[i]!.body!) as Record<string, unknown>;

  it('asks the product list’s for the TV’s country with the TV’s two fields only, and answers the key', async () => {
    const t = await ready();
    expect(await t.service.samsungList({ base: BASE, list: 'products', country: 'AE' })).toEqual({ ok: true, ...KEYED });
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/samsung', 'POST', { 'content-type': 'application/json' }]]);
    const body = sentBody(t);
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'country', 'list']);
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, country: 'AE', list: 'products' });
    expect(samsungListRequestSchema.safeParse(body).success).toBe(true);
    // No household needed, none derived.
    expect(t.keyed).toEqual([]);
  });

  it('Task 10: the product list carries the terms this TV agreed to last (`tv.answers`), the purchase list never; the server’s `agree_first` is `agree`', async () => {
    const t = await ready();
    await put(t.factory, TV_ANSWERS_KEY, { v: 1, agreed: { version: '2026-12-16', lang: 'es', at: 1_796_000_000_000, sentFor: null } });
    expect(await t.service.samsungList({ base: BASE, list: 'products', country: 'AE' })).toEqual({ ok: true, ...KEYED });
    expect(Object.keys(sentBody(t))).toEqual(['tvId', 'secret', 'country', 'list', 'agreed']);
    expect(sentBody(t)['agreed']).toEqual({ version: '2026-12-16', lang: 'es', at: 1_796_000_000_000 });
    expect(samsungListRequestSchema.safeParse(sentBody(t)).success).toBe(true);
    expect(await t.service.samsungList({ base: BASE, list: 'purchases', country: 'AE', page: 1 })).toEqual({ ok: true, ...KEYED });
    expect(Object.keys(sentBody(t, 1))).not.toContain('agreed');
    const r = await ready(() => ({ status: 403, body: JSON.stringify({ error: 'agree_first' }) }));
    expect(await r.service.samsungList({ base: BASE, list: 'products', country: 'AE' })).toEqual({ ok: false, failure: 'agree' });
  });

  it('needs no household for the product list', async () => {
    const t = await ready(undefined, null);
    expect(await t.service.samsungList({ base: BASE, list: 'products', country: 'US' })).toEqual({ ok: true, ...KEYED });
    expect(sentBody(t)).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, country: 'US', list: 'products' });
  });

  it('asks the purchase list’s for the kept household and the page: the TV’s and the household’s fields', async () => {
    const t = await ready();
    expect(await t.service.samsungList({ base: BASE, list: 'purchases', country: 'US', page: 3 })).toEqual({ ok: true, ...KEYED });
    const body = sentBody(t);
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'householdId', 'auth', 'country', 'list', 'page']);
    const keys = householdKeys(KEPT_KEY);
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, householdId: keys.householdId, auth: keys.auth, country: 'US', list: 'purchases', page: 3 });
    expect(samsungListRequestSchema.safeParse(body).success).toBe(true);
    expect((await t.service.samsungList({ base: BASE, list: 'purchases', country: 'US', page: SAMSUNG_LIST_PAGES_MAX })).ok).toBe(true);
    expect(sentBody(t, 1).page).toBe(20);
  });

  it('derives and keeps a restored code’s key once, as the seat list does', async () => {
    const t = await ready(undefined, { code: CODES[0] });
    expect((await t.service.samsungList({ base: BASE, list: 'purchases', country: 'AE', page: 1 })).ok).toBe(true);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(kept);
    expect((await t.service.samsungList({ base: BASE, list: 'purchases', country: 'AE', page: 2 })).ok).toBe(true);
    expect(t.keyed).toEqual([CODES[0]]);
  });

  it('sends nothing without the TV’s kept key, nor for the purchase list without a household (`refused`)', async () => {
    const none = setup();
    await put(none.factory, LICENCE_HOUSEHOLD_KEY, kept);
    expect(await none.service.samsungList({ base: BASE, list: 'products', country: 'AE' })).toEqual({ ok: false, failure: 'refused' });
    expect(await none.service.samsungList({ base: BASE, list: 'purchases', country: 'AE', page: 1 })).toEqual({ ok: false, failure: 'refused' });
    const empty = await ready(undefined, null);
    expect(await empty.service.samsungList({ base: BASE, list: 'purchases', country: 'AE', page: 1 })).toEqual({ ok: false, failure: 'refused' });
    expect([none.sent, empty.sent, none.keyed, empty.keyed]).toEqual([[], [], [], []]);
  });

  it('says why not: `unknown` for 404 (no household), an answer that isn’t a key `status`', async () => {
    const cases: [FakeResponse | 'offline', string][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 401 }, 'refused'],
      [{ status: 400 }, 'refused'],
      [{ status: 429 }, 'rate'],
      [{ status: 503 }, 'status'],
      ['offline', 'network'],
      [{ status: 403, body: JSON.stringify({ error: 'not_offered' }) }, 'not-offered'],
      [{ body: JSON.stringify({ ...KEYED, zone: 'DUMMY' }) }, 'status'],
      [{ body: JSON.stringify({ ...KEYED, checkValue: CHECK_VALUE.slice(0, -1) }) }, 'status'],
      [{ body: JSON.stringify({ appId: KEYED.appId, zone: 'PRD' }) }, 'status'],
      [{ body: 'not json' }, 'status'],
      [{ body: 'x'.repeat(LICENCE_ANSWER_MAX_BYTES + 1) }, 'too-large'],
    ];
    for (const [response, failure] of cases) {
      const t = await ready(() => response);
      expect(await t.service.samsungList({ base: BASE, list: 'products', country: 'AE' }), JSON.stringify(response).slice(0, 60)).toEqual({ ok: false, failure });
      expect(await t.service.samsungList({ base: BASE, list: 'purchases', country: 'AE', page: 1 }), JSON.stringify(response).slice(0, 60)).toEqual({ ok: false, failure });
    }
  });

  it('answers only the key’s three fields', async () => {
    const t = await ready(() => ({ body: JSON.stringify({ ...KEYED, key: 'never', householdId: 'x' }) }));
    expect(await t.service.samsungList({ base: BASE, list: 'products', country: 'AE' })).toEqual({ ok: true, ...KEYED });
  });

  it('gives up after the time limit (`timeout`)', async () => {
    let wake = (): void => undefined;
    const t = await ready(() => ({ body: JSON.stringify(KEYED), beforeChunk: () => new Promise<void>((resolve) => (wake = resolve)) }));
    const pending = t.service.samsungList({ base: BASE, list: 'products', country: 'AE' });
    for (let i = 0; i < 50 && t.sent.length === 0; i++) await settle();
    await t.time.advance(LICENCE_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, failure: 'timeout' });
    wake();
    await settle();
    expect(t.cancelled()).toBe(1);
  });

  it('refuses an ask that isn’t one: the base, the list, the country, the page', async () => {
    const t = await ready();
    const asks: unknown[] = [
      { base: 'ftp://x', list: 'products', country: 'AE' },
      { base: BASE, list: 'availability', country: 'AE' },
      { base: BASE, list: 'products', country: 'ae' },
      { base: BASE, list: 'products', country: 'UAE' },
      { base: BASE, list: 'products' },
      { base: BASE, list: 'purchases', country: 'AE' },
      { base: BASE, list: 'purchases', country: 'AE', page: 0 },
      { base: BASE, list: 'purchases', country: 'AE', page: SAMSUNG_LIST_PAGES_MAX + 1 },
      { base: BASE, list: 'purchases', country: 'AE', page: 1.5 },
      { base: BASE, list: 'purchases', country: 'AE', page: '1' },
    ];
    for (const ask of asks) await expect(t.service.samsungList(ask as LicenceSamsungRequest), JSON.stringify(ask)).rejects.toThrow(TypeError);
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: sending the code to a new TV (step 73b2b1)', () => {
  /** The code the new TV shows on its link screen (8 Crockford characters). */
  const PAIR = 'ABCD2345';
  const NEW_TV = newBoxKeyPair();
  const KEY_ANSWER = { tvPk: toBase64Url(NEW_TV.publicKey), exp: T0 + 600_000, purpose: 'link' };
  const kept = { code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) };

  interface Answers {
    key?: FakeResponse | 'offline';
    payload?: FakeResponse | 'offline';
    status?: FakeResponse | 'offline';
  }

  /** A service whose transport answers each link route from `answers` (by the request's path). */
  async function ready(answers: Answers = {}, household: unknown = kept) {
    const holder: { sent: Sent[] } = { sent: [] };
    const t = setup({
      respond: () => {
        const url = holder.sent[holder.sent.length - 1]!.url;
        if (url.endsWith('/payload')) return answers.payload ?? { body: '{"state":"sent"}' };
        if (url.endsWith('/status')) return answers.status ?? { body: '{"state":"sent"}' };
        return answers.key ?? { body: JSON.stringify(KEY_ANSWER) };
      },
    });
    holder.sent = t.sent;
    if (household !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
    return t;
  }

  it('sends the kept code sealed to the new TV’s key: the key from `GET /v1/link/:code`, the box to its payload, nothing else in the body', async () => {
    const t = await ready();
    expect(await t.service.link({ base: BASE, pairCode: PAIR })).toEqual({ ok: true });
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([
      [`${BASE}/v1/link/${PAIR}`, 'GET', {}],
      [`${BASE}/v1/link/${PAIR}/payload`, 'POST', { 'content-type': 'application/json' }],
    ]);
    const body = JSON.parse(t.sent[1]!.body!) as SealedPayloadWire;
    expect(Object.keys(body)).toEqual(['phonePk', 'nonce', 'ct']);
    expect(sealedPayloadSchema.safeParse(body).success).toBe(true);
    expect(openHouseholdLink(body, NEW_TV.secretKey)).toBe(CODES[0]);
    // Only the new TV's key opens it; the code and the household key are in no request.
    expect(openHouseholdLink(body, newBoxKeyPair().secretKey)).toBeNull();
    for (const sent of t.sent) for (const secret of [CODES[0]!, kept.key]) expect(sent.url + (sent.body ?? '')).not.toContain(secret);
    // The code's text is what goes: no scrypt, no licence key chosen, the record untouched.
    expect([t.keyed, t.randoms]).toEqual([[], []]);
    expect(await kv(t.factory, LICENCE_MASTER_KEY)).toBeUndefined();
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(kept);
  });

  it('sends a restore’s `{code}` as it is (no key derived)', async () => {
    const t = await ready({}, { code: CODES[1] });
    expect(await t.service.link({ base: BASE, pairCode: PAIR })).toEqual({ ok: true });
    expect(openHouseholdLink(JSON.parse(t.sent[1]!.body!) as SealedPayloadWire, NEW_TV.secretKey)).toBe(CODES[1]);
    expect(t.keyed).toEqual([]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[1] });
  });

  it('sends nothing without a kept code (`refused`): none, or a record that isn’t one', async () => {
    for (const household of [null, { code: CODES[0]!.toLowerCase() }, { code: CODES[0], key: 'short' }, 'text']) {
      const t = await ready({}, household);
      expect([household, await t.service.link({ base: BASE, pairCode: PAIR })]).toEqual([household, { ok: false, failure: 'refused' }]);
      expect(t.sent).toEqual([]);
    }
  });

  it('says why the key gave no box: `unknown` for 404 or a session that isn’t a link’s, and the others as the seats; no payload sent', async () => {
    const cases: [FakeResponse | 'offline', string][] = [
      [{ status: 404 }, 'unknown'],
      [{ body: JSON.stringify({ ...KEY_ANSWER, purpose: 'add' }) }, 'unknown'],
      [{ body: JSON.stringify({ ...KEY_ANSWER, purpose: 'check' }) }, 'unknown'],
      [{ status: 429 }, 'rate'],
      [{ status: 400 }, 'refused'],
      [{ status: 500 }, 'status'],
      ['offline', 'network'],
      [{ body: JSON.stringify({ ...KEY_ANSWER, tvPk: 'short' }) }, 'status'],
      [{ body: 'not json' }, 'status'],
      [{ body: 'x'.repeat(LICENCE_ANSWER_MAX_BYTES + 1) }, 'too-large'],
    ];
    for (const [key, failure] of cases) {
      const t = await ready({ key });
      expect([JSON.stringify(key).slice(0, 60), await t.service.link({ base: BASE, pairCode: PAIR })]).toEqual([JSON.stringify(key).slice(0, 60), { ok: false, failure }]);
      expect(t.sent.map((s) => s.url)).toEqual([`${BASE}/v1/link/${PAIR}`]);
    }
  });

  it('says why the box wasn’t taken: `unknown` for 404 (the code ended), `used` for 409 (sent before), and the others', async () => {
    const cases: [FakeResponse | 'offline', string][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 409 }, 'used'],
      [{ status: 429 }, 'rate'],
      [{ status: 413 }, 'refused'],
      [{ status: 503 }, 'status'],
      ['offline', 'network'],
      [{ body: 'x'.repeat(LICENCE_ANSWER_MAX_BYTES + 1) }, 'too-large'],
    ];
    for (const [payload, failure] of cases) {
      const t = await ready({ payload });
      expect([JSON.stringify(payload).slice(0, 60), await t.service.link({ base: BASE, pairCode: PAIR })]).toEqual([JSON.stringify(payload).slice(0, 60), { ok: false, failure }]);
      expect(t.sent).toHaveLength(2);
    }
  });

  it('gives up after the time limit (`timeout`), for the key as for the payload', async () => {
    for (const which of ['key', 'payload'] as const) {
      let wake = (): void => undefined;
      const stall: FakeResponse = { body: which === 'key' ? JSON.stringify(KEY_ANSWER) : '{"state":"sent"}', beforeChunk: () => new Promise<void>((resolve) => (wake = resolve)) };
      const t = await ready({ [which]: stall });
      const pending = t.service.link({ base: BASE, pairCode: PAIR });
      for (let i = 0; i < 50 && t.sent.length < (which === 'key' ? 1 : 2); i++) await settle();
      await t.time.advance(LICENCE_TIMEOUT_MS);
      expect([which, await pending]).toEqual([which, { ok: false, failure: 'timeout' }]);
      wake();
      await settle();
      expect(t.cancelled()).toBe(1);
      expect(t.sent).toHaveLength(which === 'key' ? 1 : 2);
    }
  });

  it('follows the new TV (`linkProgress`): open, sent, received, done with its status; 404 is `ended`; a failure says why', async () => {
    let status: FakeResponse | 'offline' = {};
    const t = setup({ respond: () => status });
    const cases: [FakeResponse | 'offline', unknown][] = [
      [{ body: JSON.stringify({ state: 'open', exp: T0 + 600_000 }) }, { state: 'open' }],
      [{ body: '{"state":"sent"}' }, { state: 'sent' }],
      [{ body: '{"state":"received"}' }, { state: 'received' }],
      [{ body: '{"state":"done","status":"joined"}' }, { state: 'done', status: 'joined' }],
      [{ body: '{"state":"done","status":"full"}' }, { state: 'done', status: 'full' }],
      [{ status: 404 }, { state: 'ended' }],
      [{ status: 429 }, { state: 'failed', failure: 'rate' }],
      [{ status: 500 }, { state: 'failed', failure: 'status' }],
      ['offline', { state: 'failed', failure: 'network' }],
      [{ body: '{"state":"done","status":"bogus"}' }, { state: 'failed', failure: 'status' }],
      [{ body: '{"state":"later"}' }, { state: 'failed', failure: 'status' }],
      [{ body: 'x'.repeat(LICENCE_ANSWER_MAX_BYTES + 1) }, { state: 'failed', failure: 'too-large' }],
    ];
    for (const [answer, progress] of cases) {
      status = answer;
      expect([JSON.stringify(answer).slice(0, 60), await t.service.linkProgress({ base: BASE, pairCode: PAIR })]).toEqual([JSON.stringify(answer).slice(0, 60), progress]);
    }
    expect(t.sent.every((s) => s.url === `${BASE}/v1/link/${PAIR}/status` && s.method === 'GET' && s.body === undefined)).toBe(true);
    expect(t.sent).toHaveLength(cases.length);
  });

  it('refuses a request that isn’t one before anything is sent: the base, a pairing code that isn’t 8 Crockford characters', async () => {
    const t = await ready();
    const bad = [
      { base: 'ftp://x', pairCode: PAIR },
      { base: `${BASE}/v1`, pairCode: PAIR },
      { base: BASE, pairCode: PAIR.toLowerCase() },
      { base: BASE, pairCode: PAIR.slice(1) },
      { base: BASE, pairCode: `${PAIR}0` },
      { base: BASE, pairCode: 'ABCD234I' },
      { base: BASE, pairCode: 'ABCD-234' },
      { base: BASE, pairCode: 12345678 as unknown as string },
    ];
    for (const request of bad) {
      await expect(t.service.link(request), JSON.stringify(request)).rejects.toThrow(TypeError);
      await expect(t.service.linkProgress(request), JSON.stringify(request)).rejects.toThrow(TypeError);
    }
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: a purchase and a voucher (step 74a2)', () => {
  const KEPT_KEY = fakeHouseholdKey(CODES[0]!);
  const kept = { code: CODES[0], key: toBase64Url(KEPT_KEY) };
  const PURCHASE: LicencePurchase = { country: 'SA', store: 'fake', product: 'home', receipt: 'fake-AbC_12-xyz' };
  const BUY: LicenceRunRequest = { ...REQUEST, purchase: PURCHASE };
  const VOUCHER = '0123456789AB';
  const REDEEM: LicenceRunRequest = { ...REQUEST, voucher: VOUCHER };
  /** The answer: this TV licensed by a Home, in a household of two. */
  const licensed = (): FakeResponse => ({ body: answer({ state: 'licensed', licence: { kind: 'home' }, seats: 2 }) });

  async function ready(respond: () => FakeResponse | 'offline' = licensed, household: unknown = kept) {
    const t = setup({ respond });
    if (household !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
    return t;
  }

  it('buys for the kept household: the check’s four fields, the household’s two and the purchase’s four to `/purchase`; the token taken as a check’s', async () => {
    const t = await ready();
    const cached: LicenceResult[] = [];
    const result = await t.service.run(BUY, (r) => cached.push(r));
    expect(cached.map((r) => [r.token, r.household])).toEqual([['none', true]]);
    expect([result.status.state, result.status.seats, result.token, result.failure, result.household]).toEqual(['licensed', 2, 'fresh', null, true]);
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/purchase', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'country', 'store', 'product', 'receipt']);
    expect(purchaseRequestSchema.safeParse(body).success).toBe(true);
    const keys = householdKeys(KEPT_KEY);
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, platform: 'webos', appVersion: '1.1.0', householdId: keys.householdId, auth: keys.auth, country: 'SA', store: 'fake', product: 'home', receipt: PURCHASE.receipt });
    // The code and its key never cross; no household made, no key derived.
    for (const secret of [CODES[0]!, kept.key]) expect(t.sent[0]!.body).not.toContain(secret);
    expect([t.codes, t.keyed]).toEqual([[], []]);
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(licensed().body as string));
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(kept);
  });

  it('Task 10: a purchase with the box’s agreement sends it last; a broken one is refused on the TV', async () => {
    const t = await ready();
    const agreed = { version: '2026-12-16', lang: 'en', at: 1_797_000_000_000 };
    await t.service.run({ ...REQUEST, purchase: { ...PURCHASE, agreed } });
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'country', 'store', 'product', 'receipt', 'agreed']);
    expect(body['agreed']).toEqual(agreed);
    expect(purchaseRequestSchema.safeParse(body).success).toBe(true);
    await expect(t.service.run({ ...REQUEST, purchase: { ...PURCHASE, agreed: { ...agreed, lang: 'xx' } } })).rejects.toThrow(TypeError);
    expect(t.sent).toHaveLength(1);
  });

  it('buys in Samsung’s store too, a One, and the upgrade from One to Home', async () => {
    for (const product of ['one', 'upgrade'] as const) {
      const t = await ready();
      expect((await t.service.run({ ...REQUEST, purchase: { country: 'US', store: 'samsung', product, receipt: '1234567890' } })).failure, product).toBeNull();
      const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
      expect([body.country, body.store, body.product, body.receipt], product).toEqual(['US', 'samsung', product, '1234567890']);
    }
  });

  it('buys for a restore’s kept code: its key derived and kept first, no new code', async () => {
    const t = await ready(licensed, { code: CODES[2] });
    expect((await t.service.run(BUY)).failure).toBeNull();
    expect([t.codes, t.keyed]).toEqual([[], [CODES[2]]]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[2], key: toBase64Url(fakeHouseholdKey(CODES[2]!)) });
    expect((JSON.parse(t.sent[0]!.body!) as { householdId: string }).householdId).toBe(householdKeys(fakeHouseholdKey(CODES[2]!)).householdId);
  });

  it('sends no purchase without a kept household (`refused`): the household is made first, by a create', async () => {
    for (const record of [null, { code: 'ABC' }, 'text']) {
      const t = await ready(licensed, record);
      const result = await t.service.run(BUY);
      expect([result.failure, result.token, result.household], JSON.stringify(record)).toEqual(['refused', 'none', false]);
      expect([t.sent, t.codes, t.keyed], JSON.stringify(record)).toEqual([[], [], []]);
    }
  });

  it('says why a purchase gave no token: `unknown` for a 404 (no such household), `conflict` for a 409 (a receipt another household holds), the others as the check', async () => {
    const cases: [FakeResponse | 'offline', LicenceResult['failure']][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 409 }, 'conflict'],
      [{ status: 401 }, 'refused'],
      [{ status: 400 }, 'refused'],
      [{ status: 429 }, 'rate'],
      [{ status: 503 }, 'status'],
      ['offline', 'network'],
      [{ body: answer({ state: 'licensed', licence: { kind: 'home' } }, OTHER) }, 'bad-token'],
    ];
    for (const [response, failure] of cases) {
      const t = await ready(() => response);
      const result = await t.service.run(BUY);
      expect([result.failure, result.token, result.household], JSON.stringify(response)).toEqual([failure, 'none', true]);
      expect(await kv(t.factory, LICENCE_TOKEN_KEY), JSON.stringify(response)).toBeUndefined();
      expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY), JSON.stringify(response)).toEqual(kept);
    }
  });

  it('takes a purchase’s token only when it is no older than the kept one, as a check’s', async () => {
    const t = await ready(() => ({ body: answer({ state: 'licensed', licence: { kind: 'home' }, serverNow: T0 - DAY, expiresAt: T0 + DAY }) }));
    const newer = JSON.parse(answer({ serverNow: T0 })) as unknown;
    await put(t.factory, LICENCE_TOKEN_KEY, newer);
    const result = await t.service.run(BUY);
    expect([result.failure, result.token, result.status.state]).toEqual(['bad-token', 'cached', 'trial']);
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(newer);
  });

  it('redeems a voucher: the check’s four fields and the code to `/redeem`, no household needed; the token taken', async () => {
    const t = await ready(licensed, null);
    const result = await t.service.run(REDEEM);
    expect([result.status.state, result.token, result.failure, result.household]).toEqual(['licensed', 'fresh', null, false]);
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/licence/redeem', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, platform: 'webos', appVersion: '1.1.0', code: VOUCHER });
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'code']);
    expect(licenceRedeemRequestSchema.safeParse(body).success).toBe(true);
    expect(await kv(t.factory, LICENCE_TOKEN_KEY)).toEqual(JSON.parse(licensed().body as string));
    // A kept household is left as it is, and said.
    const home = await ready();
    expect((await home.service.run(REDEEM)).household).toBe(true);
    expect(await kv(home.factory, LICENCE_HOUSEHOLD_KEY)).toEqual(kept);
    expect(home.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/redeem']);
  });

  it('says why a voucher gave no token: `unknown` for a 404 (no such voucher), `used` for a 409 (used up), `stopped` for a 409 that says so, `country` for a 403 (step 90e: locked to another country), `expired` for a 410 (step 94d1: past its redeem-by date), the others as the check', async () => {
    const cases: [FakeResponse | 'offline', LicenceResult['failure']][] = [
      [{ status: 404 }, 'unknown'],
      [{ status: 409 }, 'used'],
      [{ status: 409, body: '{"error":"conflict"}' }, 'used'],
      // A code the panel closed (terms 9.3, legal Task 13); a body that isn't JSON reads as used up.
      [{ status: 409, body: '{"error":"stopped"}' }, 'stopped'],
      [{ status: 409, body: 'stopped' }, 'used'],
      [{ status: 403 }, 'country'],
      [{ status: 410 }, 'expired'],
      [{ status: 401 }, 'refused'],
      [{ status: 400 }, 'refused'],
      [{ status: 429 }, 'rate'],
      [{ status: 503 }, 'status'],
      ['offline', 'network'],
      [{ body: answer({ state: 'licensed', licence: { kind: 'home' } }, OTHER) }, 'bad-token'],
    ];
    for (const [response, failure] of cases) {
      const t = await ready(() => response, null);
      const result = await t.service.run(REDEEM);
      expect([result.failure, result.token], JSON.stringify(response)).toEqual([failure, 'none']);
      expect(await kv(t.factory, LICENCE_TOKEN_KEY), JSON.stringify(response)).toBeUndefined();
    }
  });

  it('a blocked TV (step 94c4): a voucher’s or a purchase’s 403 `blocked` is `blocked`, not `country`; its check follows at once, so the state is the blocked lock', async () => {
    const blockedToken = answer({ state: 'locked', blocked: true, seats: 0 });
    for (const [request, route] of [
      [REDEEM, '/v1/licence/redeem'],
      [BUY, '/v1/licence/purchase'],
    ] as const) {
      const t = await ready(inTurn({ status: 403, body: JSON.stringify({ error: 'blocked' }) }, { body: blockedToken }));
      const result = await t.service.run(request);
      expect([result.failure, result.token, result.status.state, result.status.reason], route).toEqual(['blocked', 'fresh', 'locked', 'blocked']);
      expect(t.sent.map((s) => s.url), route).toEqual([BASE + route, BASE + '/v1/licence/check']);
      expect(await kv(t.factory, LICENCE_TOKEN_KEY), route).toEqual(JSON.parse(blockedToken));
    }
    // Its check failing too still says `blocked`, with no token.
    const t = await ready(inTurn({ status: 403, body: JSON.stringify({ error: 'blocked' }) }, { status: 503 }));
    expect([(await t.service.run(REDEEM)).failure, t.sent.length]).toEqual(['blocked', 2]);
    // Any other 403 body is a voucher's `country` (step 90e), with no second request.
    for (const body of [JSON.stringify({ error: 'country' }), 'not json', JSON.stringify(['blocked'])]) {
      const other = await ready(() => ({ status: 403, body }));
      expect([(await other.service.run(REDEEM)).failure, other.sent.length], body).toEqual(['country', 1]);
    }
  });

  it('a check refused where Lablo isn’t offered says so: an answer from our server, so this TV isn’t without it', async () => {
    const t = await ready(() => ({ status: 403, body: JSON.stringify({ error: 'not_offered' }) }));
    const result = await t.service.run(REQUEST);
    expect([result.failure, result.reach, result.token]).toEqual(['not-offered', 'answered', 'none']);
  });

  it('a check’s 409 and 404 stay as they were (`conflict`, `status`): only a purchase, a voucher or a join reads them', async () => {
    for (const [status, failure] of [
      [409, 'conflict'],
      [404, 'status'],
      // Step 90e: only a voucher's 403 names a country.
      [403, 'status'],
    ] as const) {
      const t = await ready(() => ({ status }));
      expect((await t.service.run(REQUEST)).failure).toBe(failure);
    }
  });

  it('without a licence policy: no purchase or voucher sent (no key could verify the token)', async () => {
    for (const request of [BUY, REDEEM]) {
      const t = await ready();
      const result = await t.service.run({ ...request, policy: null });
      expect([result.status.state, result.failure, result.token], request.voucher ?? 'buy').toEqual(['exempt', 'refused', 'none']);
      expect(t.sent).toEqual([]);
    }
  });

  it('sends nothing when it can’t keep the licence key it chose (`storage`)', async () => {
    for (const request of [BUY, REDEEM]) {
      const t = setup({ readOnly: true, respond: licensed });
      const result = await t.service.run(request);
      expect(result.failure, request.voucher ?? 'buy').toBe('storage');
      expect(t.sent).toEqual([]);
    }
  });

  it('refuses a request that isn’t one before anything is sent: a purchase’s country, store, product or receipt; a voucher; two asks at once', async () => {
    const bad: LicenceRunRequest[] = [
      { ...REQUEST, purchase: { ...PURCHASE, country: 'sa' } },
      { ...REQUEST, purchase: { ...PURCHASE, country: 'SAU' } },
      { ...REQUEST, purchase: { ...PURCHASE, country: '' } },
      { ...REQUEST, purchase: { ...PURCHASE, store: 'paymentwall' as 'fake' } },
      { ...REQUEST, purchase: { ...PURCHASE, product: 'month' as 'one' } },
      // The old products (before decision 20): the pass is a voucher only, `lifetime` is Home's old name.
      { ...REQUEST, purchase: { ...PURCHASE, product: 'pass' as 'one' } },
      { ...REQUEST, purchase: { ...PURCHASE, product: 'lifetime' as 'home' } },
      { ...REQUEST, purchase: { ...PURCHASE, receipt: '' } },
      { ...REQUEST, purchase: { ...PURCHASE, receipt: 'a/b' } },
      { ...REQUEST, purchase: { ...PURCHASE, receipt: 'a"b' } },
      { ...REQUEST, purchase: { ...PURCHASE, receipt: 'x'.repeat(129) } },
      { ...REQUEST, purchase: 'fake' as unknown as LicencePurchase },
      { ...REQUEST, voucher: '0123456789ab' },
      { ...REQUEST, voucher: '0123456789AI' },
      { ...REQUEST, voucher: '0123456789A' },
      { ...REQUEST, voucher: '0123456789ABC' },
      { ...REQUEST, voucher: 7 as unknown as string },
      { ...REQUEST, purchase: PURCHASE, voucher: VOUCHER },
      { ...REQUEST, purchase: PURCHASE, household: { label: 'LG OLED55A1PVA' } },
      { ...REQUEST, voucher: VOUCHER, household: { label: 'LG OLED55A1PVA' } },
    ];
    for (const request of bad) {
      const t = await ready();
      await expect(t.service.run(request), JSON.stringify([request.purchase, request.voucher])).rejects.toThrow(TypeError);
      expect(t.sent).toEqual([]);
    }
    // At the receipt's limits: 128 characters, and 1.
    for (const receipt of ['x'.repeat(128), 'x']) {
      const t = await ready();
      expect((await t.service.run({ ...REQUEST, purchase: { ...PURCHASE, receipt } })).failure, receipt).toBeNull();
    }
    // A `null` ask is no ask: a check.
    const t = await ready(() => ({ body: answer() }));
    expect((await t.service.run({ ...REQUEST, purchase: null, voucher: null, household: null })).failure).toBeNull();
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/check']);
  });

  it('`householdId()` gives the kept household’s id for the store (Samsung’s CustomID): a restore’s code gets its key derived and kept; none kept: null; nothing sent', async () => {
    const t = await ready(licensed, null);
    expect(await t.service.householdId()).toBeNull();
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, kept);
    expect(await t.service.householdId()).toBe(householdKeys(KEPT_KEY).householdId);
    expect(t.keyed).toEqual([]);
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[2] });
    expect(await t.service.householdId()).toBe(householdKeys(fakeHouseholdKey(CODES[2]!)).householdId);
    expect(t.keyed).toEqual([CODES[2]]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[2], key: toBase64Url(fakeHouseholdKey(CODES[2]!)) });
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, { code: 'not one' });
    expect(await t.service.householdId()).toBeNull();
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: a new code, and a code that was replaced', () => {
  const LABEL = 'LG OLED55A1PVA';
  const FRESH: LicenceRunRequest = { ...REQUEST, household: { label: LABEL, fresh: true } };
  const OLD = '0'.repeat(26);
  const OLD_KEY = fakeHouseholdKey(OLD);
  const kept = { code: OLD, key: toBase64Url(OLD_KEY) };
  const MINE = toBase64Url(new Uint8Array(16).fill(1));
  const THEIRS = toBase64Url(new Uint8Array(16).fill(2));
  const AGAIN = T0 + 9 * DAY;
  const yes = { yes: true, at: T0, lang: 'en' };
  const row = (seat: string, self: boolean) => ({ seat, label: sealSeatLabel('TV', householdKeys(OLD_KEY).labelKey), addedAt: T0, seenAt: T0, self });
  const list = (...rows: unknown[]): FakeResponse => ({ body: JSON.stringify({ seats: rows }) });
  const seated: FakeResponse = { body: answer({ seats: 1 }) };
  const idOf = (body: string | undefined) => (JSON.parse(body!) as { householdId: string }).householdId;

  async function ready(...answers: FakeResponse[]) {
    const t = setup({ respond: inTurn(...answers) });
    await put(t.factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(SEED) });
    await put(t.factory, LICENCE_HOUSEHOLD_KEY, kept);
    await put(t.factory, TV_ANSWERS_KEY, { v: 1, sync: yes, backup: yes });
    return t;
  }

  it('frees this TV’s own seat on the kept code, then makes a household of a new code, kept in its place; a yes to the sync goes with the old one', async () => {
    const t = await ready(list(row(THEIRS, false), row(MINE, true)), list(row(THEIRS, false)), seated);
    const result = await t.service.run(FRESH);
    expect([result.failure, result.household, result.status.seats, result.until]).toEqual([null, true, 1, undefined]);
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/seats', BASE + '/v1/licence/seat/remove', BASE + '/v1/licence/household']);
    expect((JSON.parse(t.sent[1]!.body!) as { seat: string }).seat).toBe(MINE);
    const old = householdKeys(OLD_KEY).householdId;
    expect(t.sent.map((s) => idOf(s.body))).toEqual([old, old, householdKeys(fakeHouseholdKey(CODES[0]!)).householdId]);
    expect(await kv(t.factory, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) });
    expect(await kv(t.factory, TV_ANSWERS_KEY)).toEqual({ v: 1, backup: yes });
  });

  it('has no seat to free on a code the server doesn’t know, that was replaced, or whose seat is gone: the new code is made', async () => {
    for (const answers of [[{ status: 404 }], [{ status: 410 }], [list(row(THEIRS, false))], [list(row(MINE, true)), { status: 404 }], [list(row(MINE, true)), { status: 410 }]] as FakeResponse[][]) {
      const t = await ready(...answers, seated);
      const result = await t.service.run(FRESH);
      expect([result.failure, await t.service.code()], JSON.stringify(answers)).toEqual([null, CODES[0]]);
    }
  });

  it('leaves everything as it was when the seat can’t be freed: why, and past the household’s cap when one more may be', async () => {
    const cases: [FakeResponse[], LicenceResult['failure'], number | undefined][] = [
      [[list(row(MINE, true)), { status: 409, body: JSON.stringify({ error: 'conflict', until: AGAIN }) }], 'conflict', AGAIN],
      [[{ status: 503 }], 'status', undefined],
      [[list(row(MINE, true)), { status: 429 }], 'rate', undefined],
    ];
    for (const [answers, failure, until] of cases) {
      const t = await ready(...answers);
      const result = await t.service.run(FRESH);
      expect([result.failure, result.until, result.household], String(failure)).toEqual([failure, until, true]);
      expect(t.sent.length).toBe(answers.length);
      expect([t.codes, await kv(t.factory, LICENCE_HOUSEHOLD_KEY)]).toEqual([[], kept]);
    }
  });

  it('keeps the new code when its create fails after the old seat went: the next create sends it', async () => {
    const t = await ready(list(row(MINE, true)), list(), { status: 503 }, seated);
    const failed = await t.service.run(FRESH);
    expect([failed.failure, failed.household]).toEqual(['status', true]);
    expect((await t.service.run({ ...REQUEST, household: { label: LABEL } })).failure).toBeNull();
    const made = householdKeys(fakeHouseholdKey(CODES[0]!)).householdId;
    expect(t.sent.slice(2).map((s) => [s.url, idOf(s.body)])).toEqual([
      [BASE + '/v1/licence/household', made],
      [BASE + '/v1/licence/household', made],
    ]);
  });

  it('a create on a replaced code (410) says so and forgets the code; a typed one leaves the kept code alone', async () => {
    const t = await ready({ status: 410 });
    const result = await t.service.run({ ...REQUEST, household: { label: LABEL } });
    expect([result.failure, result.household]).toEqual(['replaced', false]);
    expect([await t.service.code(), await kv(t.factory, TV_ANSWERS_KEY)]).toEqual([null, { v: 1, backup: yes }]);
    const u = await ready({ status: 410 });
    const join = await u.service.run({ ...REQUEST, household: { label: LABEL, code: CODES[1]! } });
    expect([join.failure, join.household]).toEqual(['replaced', true]);
    expect([await kv(u.factory, LICENCE_HOUSEHOLD_KEY), await kv(u.factory, TV_ANSWERS_KEY)]).toEqual([kept, { v: 1, sync: yes, backup: yes }]);
    // A payment start on it says so too.
    expect(await u.service.paymentStart({ base: BASE })).toEqual({ ok: false, failure: 'replaced' });
  });

  it('refuses a new code that is also a typed one', async () => {
    const t = setup();
    await expect(t.service.run({ ...REQUEST, household: { label: LABEL, fresh: true, code: CODES[1]! } })).rejects.toThrow(TypeError);
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: the money asked back', () => {
  const UNTIL = T0 + 15 * DAY;
  const licensed = (refund?: unknown, fields: Record<string, unknown> = {}): FakeResponse => ({
    body: answer({ state: 'licensed', licence: { kind: 'one' }, trialEnds: undefined, ...(refund === undefined ? {} : { refund }), ...fields }),
  });

  it('says what the token says: until when, or that it was asked; nothing once the days are over', async () => {
    const t = setup({ respond: () => licensed({ state: 'open', until: UNTIL }) });
    expect((await t.service.run(REQUEST)).refund).toEqual({ state: 'open', until: UNTIL });
    const asked = setup({ respond: () => licensed({ state: 'asked' }) });
    expect((await asked.service.run(REQUEST)).refund).toEqual({ state: 'asked' });
    const none = setup({ respond: () => licensed() });
    expect(await none.service.run(REQUEST)).not.toHaveProperty('refund');
    // The kept token's, at its last moment and after it.
    const late = setup({ respond: inTurn(licensed({ state: 'open', until: UNTIL }), { status: 503 }) });
    await late.service.run(REQUEST);
    late.time.set(UNTIL - 1);
    expect((await late.service.run(REQUEST)).refund).toEqual({ state: 'open', until: UNTIL });
    late.time.set(UNTIL);
    expect(await late.service.run(REQUEST)).not.toHaveProperty('refund');
  });

  it('passes on the buyer’s copy of the contract (`receipt`) of a licensed token, kept or fresh; a token of another state has none', async () => {
    const receipt = `42.${'Ab_-'.repeat(10)}xyz`;
    const t = setup({ respond: inTurn(licensed(undefined, { receipt }), { status: 503 }) });
    expect((await t.service.run(REQUEST)).receipt).toBe(receipt);
    // The kept token's, while the server doesn't answer.
    expect((await t.service.run(REQUEST)).receipt).toBe(receipt);
    expect(await setup({ respond: () => licensed() }).service.run(REQUEST)).not.toHaveProperty('receipt');
    const trial = setup({ respond: () => ({ body: answer({ receipt }) }) });
    expect(await trial.service.run(REQUEST)).not.toHaveProperty('receipt');
  });

  it('asks with the check’s four fields in place of the check, and takes the token, which says `asked`', async () => {
    const t = setup({ respond: () => licensed({ state: 'asked' }) });
    const result = await t.service.run({ ...REQUEST, refund: true });
    expect([result.failure, result.refund, result.token]).toEqual([null, { state: 'asked' }, 'fresh']);
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/licence/refund-request']);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(licenceRefundRequestSchema.parse(body)).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, platform: 'webos', appVersion: '1.1.0' });
  });

  it('a 409 is `conflict`, and the check after it brings the token that offers it no more; another failure keeps the offer', async () => {
    const t = setup({ respond: inTurn(licensed({ state: 'open', until: UNTIL }), { status: 409 }, licensed()) });
    await t.service.run(REQUEST);
    const late = await t.service.run({ ...REQUEST, refund: true });
    expect([late.failure, late.refund, late.token]).toEqual(['conflict', undefined, 'fresh']);
    expect(t.sent.map((s) => s.url.slice(BASE.length))).toEqual(['/v1/licence/check', '/v1/licence/refund-request', '/v1/licence/check']);
    const u = setup({ respond: inTurn(licensed({ state: 'open', until: UNTIL }), { status: 503 }) });
    await u.service.run(REQUEST);
    const failed = await u.service.run({ ...REQUEST, refund: true });
    expect([failed.failure, failed.refund]).toEqual(['status', { state: 'open', until: UNTIL }]);
  });

  it('where a used licence isn’t paid back, its first use ends the offer for good; a later licence has its own', async () => {
    let usedFrom = T0 + DAY;
    const t = setup({ respond: () => licensed({ state: 'open', until: UNTIL, usedFrom }) });
    const open = { state: 'open', until: UNTIL, usedFrom };
    expect((await t.service.run(REQUEST)).refund).toEqual(open);
    await t.service.used(usedFrom);
    expect(await t.service.run(REQUEST)).not.toHaveProperty('refund');
    // A rule with no `usedFrom` pays a used one back too.
    const both = setup({ factory: t.factory, respond: () => licensed({ state: 'open', until: UNTIL }) });
    expect((await both.service.run(REQUEST)).refund).toEqual({ state: 'open', until: UNTIL });
    usedFrom = T0 + 2 * DAY;
    expect((await t.service.run(REQUEST)).refund).toEqual({ state: 'open', until: UNTIL, usedFrom });
    await expect(t.service.used(NaN)).rejects.toThrow(TypeError);
  });

  it('is one thing at a time, never quiet, and nothing without a policy', async () => {
    const t = setup();
    await expect(t.service.run({ ...REQUEST, refund: true, voucher: '0123456789AB' })).rejects.toThrow(TypeError);
    await expect(t.service.run({ ...REQUEST, refund: true, quiet: true })).rejects.toThrow(TypeError);
    await expect(t.service.run({ ...REQUEST, refund: 'yes' as unknown as boolean })).rejects.toThrow(TypeError);
    expect((await t.service.run({ ...REQUEST, refund: true, policy: null })).failure).toBe('refused');
    expect(t.sent).toEqual([]);
  });
});

describe('LicenceService: "Your data" (legal run, Task 11)', () => {
  const KEPT_KEY = fakeHouseholdKey(CODES[0]!);
  const kept = { code: CODES[0], key: toBase64Url(KEPT_KEY) };
  const master = { source: 'seed', master: toBase64Url(SEED) };
  const HOUSEHOLD = householdKeys(KEPT_KEY);
  const PAGE = '/data/dkz3x1~' + 'A'.repeat(43) + '~' + 'B'.repeat(43) + '.' + 'C'.repeat(43);
  const row = { platform: 'webos', firstSeen: T0, lockFrom: null, lockCountry: null, noTrial: false, blockedAt: null, lastCheckAt: T0, lastAppVersion: '1.2.0', country: 'AE', storeCountry: null, vpnSeenAt: null, failedCodes: 0, failedTryAt: null };
  const country = (code: string) => ({ country: code, firstSeen: T0, lastSeen: T0, checks: 3 });
  const licence = { id: 'L1', kind: 'home', store: 'web', until: null, createdAt: T0, refundedAt: null, stoppedAt: null, stopEnds: null, amount: '24.99', currency: 'USD', usd: '24.99', country: 'AE', region: null, channel: null, termsVersion: '2026-12-16', agreedAt: T0, of: 'household' };
  const agreement = { kind: 'agreed', version: '2026-12-16', lang: 'en', agreedAt: T0, receivedAt: T0, country: 'AE', storeCountry: null };
  const home = { createdAt: T0, tvs: 2, syncCopies: 3, mails: 1, paymentStarted: null };
  const held = (countries = [country('AE'), country('SA')], household: unknown = home) => ({ tv: row, countries, seat: { seat: 'S', addedAt: T0, seenAt: T0, labelSealed: true }, licences: [licence], agreements: [agreement], household });
  const answer = (body: unknown): FakeResponse => ({ body: JSON.stringify(body) });

  async function ready(respond: () => FakeResponse | 'offline', household: unknown = kept, withMaster = true) {
    const t = setup({ respond });
    if (withMaster) await put(t.factory, LICENCE_MASTER_KEY, master);
    if (household !== null) await put(t.factory, LICENCE_HOUSEHOLD_KEY, household);
    return t;
  }

  it('posts exactly the TV’s two fields, and the kept household’s two when there is one, to `/v1/tv/data`; answers the counts and the page', async () => {
    const t = await ready(() => answer({ held: held(), page: PAGE }));
    expect(await t.service.data({ base: BASE })).toEqual({ ok: true, held: { tv: true, countries: 2, seat: true, licences: 1, agreements: 1, household: { tvs: 2, syncCopies: 3, mails: 1 } }, page: PAGE });
    expect(t.sent.map((s) => [s.url, s.method, s.headers])).toEqual([[BASE + '/v1/tv/data', 'POST', { 'content-type': 'application/json' }]]);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, householdId: HOUSEHOLD.householdId, auth: HOUSEHOLD.auth });
    expect(Object.keys(body)).toEqual(['tvId', 'secret', 'householdId', 'auth']);
    expect(tvDataRequestSchema.safeParse(body).success).toBe(true);
    expect(t.sent[0]!.body).not.toContain(CODES[0]!);
    // No code kept: the TV's two fields alone, and a TV that never checked is counted as such.
    const n = await ready(() => answer({ held: { tv: null, countries: [], seat: null, licences: [], agreements: [], household: null }, page: null }), null);
    expect(await n.service.data({ base: BASE })).toEqual({ ok: true, held: { tv: false, countries: 0, seat: false, licences: 0, agreements: 0, household: null }, page: null });
    const alone = JSON.parse(n.sent[0]!.body!) as Record<string, unknown>;
    expect(Object.keys(alone)).toEqual(['tvId', 'secret']);
    expect(tvDataRequestSchema.safeParse(alone).success).toBe(true);
  });

  it('no TV key kept: nothing sent, nothing held with us; the erase likewise keeps nothing', async () => {
    const t = await ready(() => answer({ held: held(), page: PAGE }), kept, false);
    expect(await t.service.data({ base: BASE })).toEqual({ ok: true, held: null, page: null });
    expect(await t.service.erase({ base: BASE })).toEqual({ ok: true, kept: [] });
    expect(t.sent).toEqual([]);
    await expect(t.service.data({ base: BASE + '/v1' })).rejects.toThrow(TypeError);
    await expect(t.service.erase({ base: 'file://x' })).rejects.toThrow(TypeError);
  });

  it('reads an answer longer than the licence’s (many countries) up to its own limit; past it, `too-large`', async () => {
    const many: ReturnType<typeof country>[] = [];
    for (let i = 0; i < 100; i++) many.push(country(String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26))));
    const long = JSON.stringify({ held: held(many), page: PAGE });
    expect(long.length).toBeGreaterThan(LICENCE_ANSWER_MAX_BYTES);
    expect(long.length).toBeLessThan(TV_DATA_ANSWER_MAX_BYTES);
    const t = await ready(() => ({ body: long }));
    expect(await t.service.data({ base: BASE })).toMatchObject({ ok: true, held: { countries: 100 } });
    const huge = await ready(() => ({ body: '{"pad":"' + 'x'.repeat(TV_DATA_ANSWER_MAX_BYTES) + '"}' }));
    expect(await huge.service.data({ base: BASE })).toEqual({ ok: false, failure: 'too-large' });
  });

  it('an answer that isn’t one is `status`: a page that isn’t the server’s, a count that isn’t one, a list that isn’t one', async () => {
    const bad: unknown[] = [
      { held: held(), page: 'https://elsewhere.example/data/x' },
      { held: held(), page: PAGE + 'x' },
      { held: held(), page: '/data/' + PAGE },
      { held: held(), page: 3 },
      { held: held([], { ...home, tvs: -1 }), page: PAGE },
      { held: held([], { ...home, mails: 1.5 }), page: PAGE },
      { held: held([], { ...home, syncCopies: '3' }), page: PAGE },
      { held: { ...held(), countries: {} }, page: PAGE },
      { held: { ...held(), licences: null }, page: PAGE },
      { held: { ...held(), agreements: 'none' }, page: PAGE },
      { held: { ...held(), tv: [] }, page: PAGE },
      { held: { ...held(), seat: 'S' }, page: PAGE },
      { held: null, page: PAGE },
      [],
      'held',
    ];
    for (const body of bad) {
      const t = await ready(() => answer(body));
      expect(await t.service.data({ base: BASE }), JSON.stringify(body)).toEqual({ ok: false, failure: 'status' });
    }
  });

  it('erases at `/v1/tv/erase` with the same fields; answers what stayed, `blocked` for the panel’s block, `status` for an answer that isn’t one', async () => {
    const t = await ready(() => answer({ kept: ['trial-used', 'agreement', 'seat'] }));
    expect(await t.service.erase({ base: BASE })).toEqual({ ok: true, kept: ['trial-used', 'agreement', 'seat'] });
    expect(t.sent.map((s) => s.url)).toEqual([BASE + '/v1/tv/erase']);
    const body = JSON.parse(t.sent[0]!.body!) as Record<string, unknown>;
    expect(body).toEqual({ tvId: SEED_KEYS.tvId, secret: SEED_KEYS.secret, householdId: HOUSEHOLD.householdId, auth: HOUSEHOLD.auth });
    expect(tvDataRequestSchema.safeParse(body).success).toBe(true);
    const blocked = await ready(() => ({ status: 403, body: JSON.stringify({ error: 'blocked' }) }));
    expect(await blocked.service.erase({ base: BASE })).toEqual({ ok: false, failure: 'blocked' });
    expect(await blocked.service.data({ base: BASE })).toEqual({ ok: false, failure: 'blocked' });
    for (const odd of [{ kept: ['everything'] }, { kept: 'seat' }, {}]) {
      const o = await ready(() => answer(odd));
      expect(await o.service.erase({ base: BASE }), JSON.stringify(odd)).toEqual({ ok: false, failure: 'status' });
    }
    const off = await ready(() => 'offline');
    expect(await off.service.erase({ base: BASE })).toEqual({ ok: false, failure: 'network' });
    const rate = await ready(() => ({ status: 429 }));
    expect(await rate.service.data({ base: BASE })).toEqual({ ok: false, failure: 'rate' });
  });
});

describe('licenceHandlers', () => {
  it('serves `run` over RPC: the cached state as an event, then the check’s answer', async () => {
    const factory = freshFactory();
    const transport = fakeTransport(() => ({ body: answer() }));
    const channel = new MessageChannel();
    ports.push(channel.port1, channel.port2);
    serveRpc(
      channel.port1 as unknown as RpcPort,
      licenceHandlers({
        openDb: async () => {
          const db = await openDatabase(factory);
          opened.push(db);
          return db;
        },
        transport,
        random: (length) => SEED.slice(0, length),
        clock: manualClock().clock,
      }),
    );
    const client = new RpcClient<ReturnType<typeof licenceHandlers>, LicenceEvents>(channel.port2 as unknown as RpcPort);
    const events: LicenceResult[] = [];
    client.on('cached', (r) => events.push(r));
    const result = await client.call('run', REQUEST);
    expect(events).toEqual([{ status: { state: 'trial', ends: T0 + 42 * DAY, reason: null, seats: 0, now: T0, changesAt: T0 + 42 * DAY }, token: 'none', failure: null, household: false, tvId: TV_ID }]);
    expect(result).toEqual({ status: trialAt(T0), token: 'fresh', failure: null, household: false, tvId: TV_ID, reach: 'answered' });
    // `code` (step 73a) and `householdId` (step 74a2): none kept here.
    expect(await client.call('code')).toBeNull();
    expect(await client.call('householdId')).toBeNull();
    await client.call('used', T0);
    expect(await kv(factory, LICENCE_USED_KEY)).toBe(T0);
    // `seats` and `remove` (step 73b1): no household kept here, so nothing sent.
    expect(await client.call('seats', { base: BASE })).toEqual({ ok: false, failure: 'refused' });
    expect(await client.call('remove', { base: BASE, seat: toBase64Url(new Uint8Array(16)) })).toEqual({ ok: false, failure: 'refused' });
    // With a household kept, each to its own route (the answer here isn't a list: `status`).
    await put(factory, LICENCE_HOUSEHOLD_KEY, { code: CODES[0], key: toBase64Url(fakeHouseholdKey(CODES[0]!)) });
    expect(await client.call('seats', { base: BASE })).toEqual({ ok: false, failure: 'status' });
    expect(await client.call('remove', { base: BASE, seat: toBase64Url(new Uint8Array(16)) })).toEqual({ ok: false, failure: 'status' });
    // `link` and `linkProgress` (step 73b2b1): the answer here is no key and no progress (`status`).
    expect(await client.call('link', { base: BASE, pairCode: 'ABCD2345' })).toEqual({ ok: false, failure: 'status' });
    expect(await client.call('linkProgress', { base: BASE, pairCode: 'ABCD2345' })).toEqual({ state: 'failed', failure: 'status' });
    // `householdId` (step 74a2): the kept household's; a purchase and a voucher are runs.
    expect(await client.call('householdId')).toBe(householdKeys(fakeHouseholdKey(CODES[0]!)).householdId);
    expect((await client.call('run', { ...REQUEST, purchase: { country: 'SA', store: 'fake', product: 'one', receipt: 'fake-1' } })).failure).toBeNull();
    expect((await client.call('run', { ...REQUEST, voucher: '0123456789AB' })).failure).toBeNull();
    // `samsungList` (step 76a1): the answer here is no key (`status`).
    expect(await client.call('samsungList', { base: BASE, list: 'products', country: 'AE' })).toEqual({ ok: false, failure: 'status' });
    expect(await client.call('samsungList', { base: BASE, list: 'purchases', country: 'AE', page: 1 })).toEqual({ ok: false, failure: 'status' });
    // `paymentStart` (step 90b1): the answer here is a 200, not its 204 (`status`).
    expect(await client.call('paymentStart', { base: BASE })).toEqual({ ok: false, failure: 'status' });
    expect(transport.requests.map((r) => r.url)).toEqual([
      BASE + '/v1/licence/check',
      BASE + '/v1/licence/seats',
      BASE + '/v1/licence/seat/remove',
      BASE + '/v1/link/ABCD2345',
      BASE + '/v1/link/ABCD2345/status',
      BASE + '/v1/licence/purchase',
      BASE + '/v1/licence/redeem',
      BASE + '/v1/licence/samsung',
      BASE + '/v1/licence/samsung',
      BASE + '/v1/licence/payment',
    ]);
    client.close();
  });
});
