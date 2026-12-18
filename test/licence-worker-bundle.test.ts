// The licence worker as the TV runs it (RELAY step 72a): `packages/data/src/licence.worker.ts`
// bundled by the TV pipeline (Rollup IIFE, Babel chrome 68, core-js, the ES2019 gate), checked
// against the worker budget, then started in fresh realms that stand in for Chromium 68 workers
// (none of the newer APIs Chromium 68 lacks, no `globalThis`, no code generation). IndexedDB is
// fake-indexeddb, shared by the runs as a TV's database is; the realm's `fetch` answers tokens the
// dev licence key signed, as a dev server does. After "Allow", the real scrypt derives the shared
// backup vector's master, so the `tvId` sent is the licence vector's.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { backupCodeText, deriveHouseholdKey, householdKeys, licenceKeys, newBoxKeyPair, openHouseholdLink, openSeatLabel, sha256, signKeyPairFromSeed, signLicenceToken, toBase64Url, utf8 } from '@lablo/crypto';
import type { LicenceResult, LicenceRunRequest, RpcPort } from '@lablo/data';
import { createLicenceClient, getValue, LICENCE_HOUSEHOLD_KEY, LICENCE_MASTER_KEY, openDatabase, STORE, transact } from '@lablo/data';
import { LICENCE_DEV_SEED_LABEL, householdSeatRequestSchema, licenceCheckRequestSchema, licenceRedeemRequestSchema, purchaseRequestSchema } from '@lablo/protocol/licence';
import { tvIdLabel } from '@lablo/protocol/tv-id';
import { describe, expect, it } from 'vitest';
import { freshFactory } from '../packages/data/src/test-support';
import { checkBudget, formatBudget } from '../tools/build/src/budgets';
import { bundleIife } from '../tools/build/src/bundle';
import { CHROMIUM_68_MISSING, pipe } from './realm-support';

const DAY = 86_400_000;
const DEV = signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL)));
const VECTORS = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'packages', 'crypto', 'test', 'vectors.json'), 'utf8')) as {
  backup: { deviceSecret: string; platform: string; appId: string; master: string }[];
  licence: { master: string; tvId: string; tvIdHash: string }[];
};
const BACKUP = VECTORS.backup[0]!;
const LICENCE = VECTORS.licence.find((v) => v.master === BACKUP.master)!;

interface Post {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: string;
}

/** A `fetch` for the realm that records each post and answers a trial token for the TV it names. */
function devServer(posts: Post[], now: number) {
  return (url: string, init: { method?: string; headers?: Record<string, string>; body?: string; credentials?: string }): Promise<Response> => {
    expect(init.credentials).toBe('omit');
    posts.push({ url, method: init.method, headers: init.headers ?? {}, body: init.body ?? '' });
    const { tvId } = JSON.parse(init.body ?? '{}') as { tvId: string };
    const tvIdHash = toBase64Url(sha256(Uint8Array.from(Buffer.from(tvId, 'base64url'))));
    const doc = JSON.stringify({ v: 1, tvIdHash, state: 'trial', seats: 0, serverNow: now, expiresAt: now + 7 * DAY, trialEnds: now + 42 * DAY });
    return Promise.resolve(new Response(JSON.stringify(signLicenceToken(doc, DEV.secretKey)), { status: 200 }));
  };
}

/** Starts `code` in a fresh Chromium 68 stand-in realm. */
function startWorker(code: string, factory: IDBFactory, fetch: ReturnType<typeof devServer>, now: number): RpcPort {
  const [workerPort, uiPort] = pipe();
  const realm = vm.createContext(
    {
      fetch,
      TextEncoder,
      TextDecoder,
      postMessage: workerPort.postMessage,
      addEventListener: workerPort.addEventListener,
      removeEventListener: workerPort.removeEventListener,
      indexedDB: factory,
      IDBKeyRange,
      setTimeout,
      clearTimeout,
      // The TV's clock, as the worker reads it.
      Date: class extends Date {
        static override now(): number {
          return now;
        }
      },
      crypto: { getRandomValues: (array: Uint8Array): Uint8Array => array.fill(7) },
    },
    { codeGeneration: { strings: false, wasm: false } },
  );
  vm.runInContext('var self = this;', realm);
  vm.runInContext(CHROMIUM_68_MISSING, realm);
  expect(vm.runInContext('typeof globalThis + " " + typeof Object.fromEntries', realm)).toBe('undefined undefined');
  expect(() => vm.runInContext('new Function("return 1")', realm)).toThrow(/Code generation from strings disallowed/);
  vm.runInContext(code, realm);
  return uiPort;
}

const NOW = 1_800_000_000_000;
const REQUEST: LicenceRunRequest = {
  base: 'http://api.test:8091',
  platform: 'webos',
  appVersion: '1.1.0',
  appId: BACKUP.appId,
  secret: null,
  policy: { lockFrom: 0, trialDays: 42, graceDays: 7, tokenKeys: [toBase64Url(DEV.publicKey)], web: false },
  counted: 0,
};

/** The worker as the TV build bundles it (once for the file). */
let bundled: Promise<string> | null = null;
function workerCode(): Promise<string> {
  bundled ??= bundleIife({ input: join(import.meta.dirname, '..', 'packages', 'data', 'src', 'licence.worker.ts'), platform: 'webos', label: 'licence.worker.js' }).then((b) => b.code);
  return bundled;
}

/** One run in a fresh worker: the `cached` events and the answer. */
async function run(code: string, factory: IDBFactory, posts: Post[], request: LicenceRunRequest): Promise<{ cached: LicenceResult[]; result: LicenceResult }> {
  const client = createLicenceClient(startWorker(code, factory, devServer(posts, NOW), NOW));
  const cached: LicenceResult[] = [];
  client.on('cached', (r) => cached.push(r));
  const result = await client.call('run', request);
  client.close();
  return { cached, result };
}

describe('the bundled licence worker', () => {
  it('builds to gated Chromium 68 code within the worker budget, and after "Not now" checks with a seed of its own', async () => {
    const code = await workerCode();
    const budget = checkBudget('licence.worker.js', 'worker', code);
    console.log(formatBudget(budget));
    expect(budget.ok).toBe(true);
    // Only the licence's schemas: not the config's, the telemetry's or the backup's.
    // (It reads the kept config's blocklist and speed test file by hand, as the query worker does the first.)
    expect(code).not.toContain('testStream');
    expect(code).not.toContain('telemetry');

    const tv = freshFactory();
    const posts: Post[] = [];
    const first = await run(code, tv, posts, REQUEST);
    const trial = { state: 'trial', ends: NOW + 42 * DAY, reason: null, seats: 0, now: NOW, changesAt: NOW + 14 * DAY };
    // The seed is the realm's random bytes (all 7s here): kept, its TV ID named (step 94c4), and its tvId sent.
    const seedKeys = licenceKeys(new Uint8Array(32).fill(7));
    const tvId = tvIdLabel(seedKeys.tvIdHash)!;
    expect(first.cached).toEqual([{ status: { ...trial, changesAt: NOW + 42 * DAY }, token: 'none', failure: null, household: false, tvId }]);
    expect(first.result).toEqual({ status: trial, token: 'fresh', failure: null, household: false, tvId, reach: 'answered' });
    expect(posts).toHaveLength(1);
    expect([posts[0]!.url, posts[0]!.method, posts[0]!.headers]).toEqual(['http://api.test:8091/v1/licence/check', 'POST', { 'content-type': 'application/json' }]);
    expect(posts[0]!.body).toBe(`{"tvId":"${seedKeys.tvId}","secret":"${seedKeys.secret}","platform":"webos","appVersion":"1.1.0"}`);
    expect(licenceCheckRequestSchema.safeParse(JSON.parse(posts[0]!.body)).success).toBe(true);

    // A later worker reads the kept token first.
    const second = await run(code, tv, posts, REQUEST);
    expect(second.cached).toEqual([{ status: trial, token: 'cached', failure: null, household: false, tvId }]);
    expect(posts[1]!.body).toBe(posts[0]!.body);
  }, 120_000);

  it('after "Allow" derives the device ID’s master with scrypt: the tvId is the shared licence vector’s', async () => {
    const code = await workerCode();
    const tv = freshFactory();
    const posts: Post[] = [];
    const { result } = await run(code, tv, posts, { ...REQUEST, platform: BACKUP.platform as 'webos', secret: BACKUP.deviceSecret });
    expect(result.token).toBe('fresh');
    expect((JSON.parse(posts[0]!.body) as { tvId: string }).tvId).toBe(LICENCE.tvId);
    expect(posts[0]!.body).not.toContain(BACKUP.deviceSecret);
    const db = await openDatabase(tv);
    expect(await getValue(db, STORE.kv, LICENCE_MASTER_KEY)).toEqual({ source: 'device', master: toBase64Url(Uint8Array.from(Buffer.from(BACKUP.master, 'hex'))) });
    db.close();
  }, 120_000);

  it('makes the household in the bundle (step 73a): the real scrypt, the label sealed, the code kept and read back', async () => {
    const code = await workerCode();
    const tv = freshFactory();
    const posts: Post[] = [];
    const made = await run(code, tv, posts, { ...REQUEST, household: { label: 'LG OLED55A1PVA' } });
    expect([made.result.failure, made.result.household, made.result.token]).toEqual([null, true, 'fresh']);
    // The realm's random bytes (all 7s): the code is theirs, and its key the real scrypt's.
    const lablo = backupCodeText(new Uint8Array(16).fill(7));
    const key = await deriveHouseholdKey(lablo);
    const keys = householdKeys(key);
    expect(posts.map((p) => p.url)).toEqual(['http://api.test:8091/v1/licence/household']);
    const body = JSON.parse(posts[0]!.body) as Record<string, unknown>;
    expect(householdSeatRequestSchema.safeParse(body).success).toBe(true);
    expect([body.householdId, body.auth]).toEqual([keys.householdId, keys.auth]);
    expect(openSeatLabel(body.label as { nonce: string; ct: string }, keys.labelKey)).toBe('LG OLED55A1PVA');
    for (const secret of [lablo, toBase64Url(key), 'LG OLED55A1PVA']) expect(posts[0]!.body).not.toContain(secret);
    const db = await openDatabase(tv);
    expect(await getValue(db, STORE.kv, LICENCE_HOUSEHOLD_KEY)).toEqual({ code: lablo, key: toBase64Url(key) });
    db.close();
    // `code` in a later worker.
    const client = createLicenceClient(startWorker(code, tv, devServer(posts, NOW), NOW));
    expect(await client.call('code')).toBe(lablo);
    client.close();
  }, 120_000);

  it('sends the kept code to a new TV in the bundle (step 73b2b1): the box opens to the code with the new TV’s key', async () => {
    const code = await workerCode();
    const tv = freshFactory();
    const lablo = backupCodeText(new Uint8Array(16).fill(9));
    const db = await openDatabase(tv);
    await transact(db, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).put({ code: lablo }, LICENCE_HOUSEHOLD_KEY);
    });
    db.close();
    const newTv = newBoxKeyPair();
    const asked: Post[] = [];
    const server = (url: string, init: { method?: string; headers?: Record<string, string>; body?: string; credentials?: string }): Promise<Response> => {
      expect(init.credentials).toBe('omit');
      asked.push({ url, method: init.method, headers: init.headers ?? {}, body: init.body ?? '' });
      if (url.endsWith('/payload')) return Promise.resolve(new Response('{"state":"sent"}', { status: 200 }));
      if (url.endsWith('/status')) return Promise.resolve(new Response('{"state":"done","status":"joined"}', { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify({ tvPk: toBase64Url(newTv.publicKey), exp: NOW + 600_000, purpose: 'link' }), { status: 200 }));
    };
    const client = createLicenceClient(startWorker(code, tv, server, NOW));
    expect(await client.call('link', { base: 'http://api.test:8091', pairCode: 'ABCD2345' })).toEqual({ ok: true });
    expect(await client.call('linkProgress', { base: 'http://api.test:8091', pairCode: 'ABCD2345' })).toEqual({ state: 'done', status: 'joined' });
    client.close();
    expect(asked.map((a) => [a.url, a.method])).toEqual([
      ['http://api.test:8091/v1/link/ABCD2345', 'GET'],
      ['http://api.test:8091/v1/link/ABCD2345/payload', 'POST'],
      ['http://api.test:8091/v1/link/ABCD2345/status', 'GET'],
    ]);
    const sealed = JSON.parse(asked[1]!.body) as { phonePk: string; nonce: string; ct: string };
    expect(openHouseholdLink(sealed, newTv.secretKey)).toBe(lablo);
    expect(asked[1]!.body).not.toContain(lablo);
  }, 120_000);

  it('buys and redeems in the bundle (step 74a2): the household’s id for the store, the purchase for it, a voucher; each answer’s token taken', async () => {
    const code = await workerCode();
    const tv = freshFactory();
    // A restore's code: the real scrypt derives its key.
    const lablo = backupCodeText(new Uint8Array(16).fill(5));
    const db = await openDatabase(tv);
    await transact(db, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).put({ code: lablo }, LICENCE_HOUSEHOLD_KEY);
    });
    db.close();
    const keys = householdKeys(await deriveHouseholdKey(lablo));
    const posts: Post[] = [];
    const client = createLicenceClient(startWorker(code, tv, devServer(posts, NOW), NOW));
    expect(await client.call('householdId')).toBe(keys.householdId);
    client.close();
    const purchase = { country: 'SA', store: 'fake' as const, product: 'home' as const, receipt: 'fake-' + '0a'.repeat(16) };
    const bought = await run(code, tv, posts, { ...REQUEST, purchase });
    const redeemed = await run(code, tv, posts, { ...REQUEST, voucher: '0123456789AB' });
    for (const answered of [bought, redeemed]) expect([answered.result.failure, answered.result.token, answered.result.household]).toEqual([null, 'fresh', true]);
    expect(posts.map((p) => p.url)).toEqual(['http://api.test:8091/v1/licence/purchase', 'http://api.test:8091/v1/licence/redeem']);
    const body = JSON.parse(posts[0]!.body) as Record<string, unknown>;
    expect(purchaseRequestSchema.safeParse(body).success).toBe(true);
    expect([body.householdId, body.auth, body.country, body.store, body.product, body.receipt]).toEqual([keys.householdId, keys.auth, 'SA', 'fake', 'home', purchase.receipt]);
    expect(posts[0]!.body).not.toContain(lablo);
    expect(licenceRedeemRequestSchema.safeParse(JSON.parse(posts[1]!.body)).success).toBe(true);
    // A purchase that isn't one is refused in the bundle before anything is sent.
    const refused = createLicenceClient(startWorker(code, tv, devServer(posts, NOW), NOW));
    await expect(refused.call('run', { ...REQUEST, purchase: { ...purchase, receipt: 'a/b' } })).rejects.toThrow("A purchase is the store's country, store, product and receipt");
    // A product no store sells any more (decision 20: the pass is a voucher only, `lifetime` is Home's old name).
    for (const product of ['pass', 'lifetime']) await expect(refused.call('run', { ...REQUEST, purchase: { ...purchase, product: product as 'home' } }), product).rejects.toThrow("A purchase is the store's country, store, product and receipt");
    refused.close();
    expect(posts).toHaveLength(2);
  }, 120_000);
});
