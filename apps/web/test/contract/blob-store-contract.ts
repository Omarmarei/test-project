import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import type { BlobStore } from '../../src/server/blob-store';

/**
 * The blob store's contract (RELAY step 65a): one suite that the memory fake, an S3 server
 * standing in for R2 and R2 itself must all pass. Each subject brings its store, a way to make the
 * requests a phone or a TV would make to a presigned URL, and a way to let time pass.
 */
export interface BlobSubject {
  readonly store: BlobStore;
  /** A phone's or a TV's request to a presigned URL: the status, and the body of a 200 GET. */
  redeem(method: 'GET' | 'PUT', url: string, body?: Uint8Array): Promise<{ status: number; body?: Uint8Array }>;
  /** Lets `ms` pass for the store's clock (a fake clock moves; a real service waits). */
  elapse(ms: number): Promise<void>;
}

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);

/** A changed last character: the signature's, in both the fake's URLs and S3's. */
const flipLast = (url: string): string => `${url.slice(0, -1)}${url.endsWith('a') ? 'b' : 'a'}`;

/** Defines the contract's cases; call it inside a `describe`, with the subject made in its `beforeAll`. */
export function blobStoreContract(subject: () => BlobSubject): void {
  // Each run's own keys: the real services keep what an earlier run left behind.
  const run = randomBytes(12).toString('base64url');
  const key = (name: string): string => `contract/${run}/${name}`;

  it('answers a ping (step 65b: GET /v1/health)', async () => {
    const { store } = subject();
    await expect(store.ping()).resolves.toBeUndefined();
  });

  it('puts, gets and deletes bytes, all 256 values intact, and an empty object', async () => {
    const { store } = subject();
    const all = Uint8Array.from({ length: 256 }, (_v, i) => i);
    await store.put(key('a'), all);
    expect(await store.get(key('a'))).toStrictEqual(all);
    await store.put(key('a'), bytes(7));
    expect(await store.get(key('a'))).toStrictEqual(bytes(7));
    await store.put(key('empty'), new Uint8Array(0));
    expect(await store.get(key('empty'))).toStrictEqual(new Uint8Array(0));
    await store.delete(key('a'));
    await store.delete(key('empty'));
    expect(await store.get(key('a'))).toBeNull();
    expect(await store.get(key('empty'))).toBeNull();
  });

  it('finds nothing where nothing was put, and deletes nothing without an error', async () => {
    const { store } = subject();
    expect(await store.get(key('never'))).toBeNull();
    await expect(store.delete(key('never'))).resolves.toBeUndefined();
  });

  it('takes exactly the presigned size at a presigned PUT, and nothing else', async () => {
    const { store, redeem } = subject();
    const put = await store.presignPut(key('put'), 3, 60_000);
    expect(put.method).toBe('PUT');
    for (const wrong of [bytes(1, 2), bytes(1, 2, 3, 4)]) {
      const { status } = await redeem('PUT', put.url, wrong);
      expect([400, 403]).toContain(status);
    }
    expect(await store.get(key('put'))).toBeNull();
    expect((await redeem('PUT', put.url, bytes(7, 8, 9))).status).toBe(200);
    expect(await store.get(key('put'))).toStrictEqual(bytes(7, 8, 9));
    await store.delete(key('put'));
  });

  it('gives the object at a presigned GET, and 404 once it is gone', async () => {
    const { store, redeem } = subject();
    await store.put(key('get'), bytes(4, 5));
    const get = await store.presignGet(key('get'), 60_000);
    expect(get.method).toBe('GET');
    expect(await redeem('GET', get.url)).toStrictEqual({ status: 200, body: bytes(4, 5) });
    await store.delete(key('get'));
    expect((await redeem('GET', get.url)).status).toBe(404);
  });

  it('refuses a URL used for the other method, changed, or for another key', async () => {
    const { store, redeem } = subject();
    await store.put(key('mine'), bytes(1));
    await store.put(key('other'), bytes(2));
    const put = await store.presignPut(key('mine'), 3, 60_000);
    const get = await store.presignGet(key('mine'), 60_000);
    expect((await redeem('PUT', get.url, bytes(1, 2, 3))).status).toBe(403);
    expect((await redeem('GET', put.url)).status).toBe(403);
    expect((await redeem('PUT', flipLast(put.url), bytes(1, 2, 3))).status).toBe(403);
    expect((await redeem('GET', flipLast(get.url))).status).toBe(403);
    expect((await redeem('PUT', put.url.replace(key('mine'), key('other')), bytes(1, 2, 3))).status).toBe(403);
    expect((await redeem('GET', get.url.replace(key('mine'), key('other')))).status).toBe(403);
    expect(await store.get(key('mine'))).toStrictEqual(bytes(1));
    expect(await store.get(key('other'))).toStrictEqual(bytes(2));
    await store.delete(key('mine'));
    await store.delete(key('other'));
  });

  it('refuses a presigned URL once it has expired, and says when that is', async () => {
    const { store, redeem, elapse } = subject();
    await store.put(key('late'), bytes(1));
    const before = Date.now();
    const put = await store.presignPut(key('late'), 1, 1_000);
    const get = await store.presignGet(key('late'), 1_000);
    for (const signed of [put, get]) {
      // At most the ttl from now, and no earlier than the second it was signed in, plus the ttl.
      expect(signed.expiresAt - before).toBeLessThanOrEqual(1_000 + (Date.now() - before));
      expect(signed.expiresAt).toBeGreaterThanOrEqual(Math.floor(before / 1000) * 1000);
    }
    await elapse(2_500);
    expect((await redeem('PUT', put.url, bytes(9))).status).toBe(403);
    expect((await redeem('GET', get.url)).status).toBe(403);
    expect(await store.get(key('late'))).toStrictEqual(bytes(1));
    await store.delete(key('late'));
  });

  it("refuses keys that aren't blob keys, presigns for 1 s to 24 h, and whole sizes only", async () => {
    const { store } = subject();
    const refused = async (work: () => Promise<unknown>): Promise<void> => {
      await expect(Promise.resolve().then(work)).rejects.toThrow(RangeError);
    };
    for (const bad of ['contract/../x', 'contract', 'Contract/a', 'contract/a b', 'contract/a.b']) {
      await refused(() => store.put(bad, bytes(1)));
      await refused(() => store.get(bad));
      await refused(() => store.delete(bad));
      await refused(() => store.presignPut(bad, 1, 60_000));
      await refused(() => store.presignGet(bad, 60_000));
    }
    for (const ttl of [999, 86_400_001, 1.5]) await refused(() => store.presignGet(key('x'), ttl));
    for (const size of [-1, 1.5]) await refused(() => store.presignPut(key('x'), size, 60_000));
    await expect(store.presignGet(key('x'), 86_400_000)).resolves.toMatchObject({ method: 'GET' });
  });
}
