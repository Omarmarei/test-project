import { describe, expect, it } from 'vitest';
import { R2_TIMEOUT_MS, R2BlobStore, type S3Endpoint } from '../src/server/r2-blob-store';
import { ServiceError } from '../src/server/service-request';
import { errorKind } from '../src/server/health';
import { signHeaders } from '../src/server/sigv4';

/**
 * The R2 blob store's requests (RELAY step 65a), against a fake `fetch`: what it sends, and what
 * it makes of each answer. The signatures are the ones botocore made (sigv4.test.ts); the
 * contract suite (contract.test.ts) runs it against a real S3 server.
 */
const ENDPOINT: S3Endpoint = {
  origin: 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com',
  bucket: 'lablo-test',
  accessKeyId: 'lablo-test-access',
  secretAccessKey: 'lablo-test-secret-not-a-real-one',
};
const AT = 1_795_955_696_000; // 2026-11-29T12:34:56Z
const PAIR = 'pair/kkkkkkkkkkkkkkkkkkkkkg/Ab-_Ab-_Ab-_Ab-_Ab-_AA';
const BODY = Uint8Array.from([0, 1, 2, 250, 255, 108, 97, 98, 108, 111]);

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fetch that records each call and answers from `answer`; it honours the signal as fetch does. */
function fakeFetch(answer: (call: Call) => Response | Promise<Response> | 'hang' | 'fail'): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fake = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const call = { url: String(input), init };
    calls.push(call);
    const result = answer(call);
    if (result === 'fail') return Promise.reject(new TypeError('fetch failed'));
    if (result !== 'hang') return Promise.resolve(result);
    return new Promise<Response>((_resolve, reject) => {
      const signal = init.signal;
      signal?.addEventListener('abort', () => reject(signal.reason as Error));
    });
  };
  return { fetch: fake as typeof fetch, calls };
}

function r2(answer: Parameters<typeof fakeFetch>[0], options: { timeoutMs?: number; now?: number } = {}) {
  const fake = fakeFetch(answer);
  const store = new R2BlobStore(ENDPOINT, { fetch: fake.fetch, now: () => options.now ?? AT, timeoutMs: options.timeoutMs });
  return { store, calls: fake.calls };
}

const auth = (signature: string): string =>
  `AWS4-HMAC-SHA256 Credential=lablo-test-access/20261129/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`;

async function serviceError(work: Promise<unknown>): Promise<string> {
  const error: unknown = await work.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ServiceError);
  return (error as ServiceError).code;
}

describe('R2BlobStore', () => {
  it('puts with a header-signed PUT of the bytes, to its bucket on its own origin', async () => {
    const { store, calls } = r2(() => new Response(null, { status: 200 }));
    await store.put('backup/Ab-_09', BODY);
    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls as [Call];
    expect(url).toBe(`${ENDPOINT.origin}/lablo-test/backup/Ab-_09`);
    expect(init.method).toBe('PUT');
    expect(init.headers).toStrictEqual({
      'x-amz-date': '20261129T123456Z',
      'x-amz-content-sha256': '6aaf0353095f9f569e2e82ce5c529ca8f61a2ee5cc8c29f55a80d5ece2de0b78',
      authorization: auth('f5d55c0e3e0cb68ec47048e11579b7c5ea96eae24daca8ad49edf3ce805a9c4b'),
    });
    expect(init.body).toStrictEqual(BODY);
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('gets the bytes with a header-signed GET, and null for a 404', async () => {
    const { store, calls } = r2((call) => (call.url.endsWith('/backup/Ab-_09') ? new Response(BODY, { status: 200 }) : new Response('<Error/>', { status: 404 })));
    expect(await store.get('backup/Ab-_09')).toStrictEqual(BODY);
    expect(calls[0]!.init.method).toBe('GET');
    expect(calls[0]!.init.headers).toMatchObject({ authorization: auth('273c0f9c35143cc45b49069ed57e7384bdae5ef4f6fb372e3be95a36e3d0ee5e') });
    expect(calls[0]!.init.body).toBeUndefined();
    expect(await store.get('backup/gone')).toBeNull();
    expect(await store.get('backup/Ab-_09')).toBeInstanceOf(Uint8Array);
  });

  it('deletes with a header-signed DELETE; deleting nothing is fine', async () => {
    const statuses = [204, 200, 404];
    const { store, calls } = r2(() => new Response(null, { status: statuses.shift() }));
    await store.delete(PAIR);
    expect(calls[0]!.url).toBe(`${ENDPOINT.origin}/lablo-test/${PAIR}`);
    expect(calls[0]!.init.method).toBe('DELETE');
    expect(calls[0]!.init.headers).toMatchObject({ authorization: auth('3e311c750ed9034e81928f62a8f39233328493f94f0604b6142b1fc1f1ed6ff6') });
    await store.delete(PAIR);
    await store.delete(PAIR);
    expect(calls).toHaveLength(3);
  });

  it('throws a ServiceError whose code is all a log may show, for any other answer', async () => {
    const { store } = r2((call) => new Response('<Error><Message>no</Message></Error>', { status: call.init.method === 'PUT' ? 403 : 503 }));
    expect(await serviceError(store.put('backup/x', BODY))).toBe('R2_HTTP_403');
    expect(await serviceError(store.get('backup/x'))).toBe('R2_HTTP_503');
    expect(await serviceError(store.delete('backup/x'))).toBe('R2_HTTP_503');
    const error = (await store.get('backup/x').catch((reason: unknown) => reason)) as Error;
    expect(errorKind(error)).toBe('R2_HTTP_503');
    expect(error.message).toBe('R2_HTTP_503');
    expect(JSON.stringify(error)).not.toContain('r2.cloudflarestorage.com');
    expect((error as Error & { cause?: unknown }).cause).toBeUndefined();
  });

  it("answers as the status says when the answer's body fails to arrive", async () => {
    const broken = (status: number) =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error('cut off'));
          },
        }),
        { status },
      );
    expect(await r2(() => broken(404)).store.get('backup/x')).toBeNull();
    await expect(r2(() => broken(200)).store.put('backup/x', BODY)).resolves.toBeUndefined();
    await expect(r2(() => broken(200)).store.delete('backup/x')).resolves.toBeUndefined();
    expect(await serviceError(r2(() => broken(500)).store.delete('backup/x'))).toBe('R2_HTTP_500');
  });

  it('turns a 2xx GET it did not expect into an error too (only 200 holds the object)', async () => {
    const { store } = r2(() => new Response(null, { status: 206 }));
    expect(await serviceError(store.get('backup/x'))).toBe('R2_HTTP_206');
  });

  it('says R2_NETWORK when fetch fails and R2_TIMEOUT after its time, never the URL', async () => {
    expect(await serviceError(r2(() => 'fail').store.get('backup/x'))).toBe('R2_NETWORK');
    const started = Date.now();
    expect(await serviceError(r2(() => 'hang', { timeoutMs: 50 }).store.put('backup/x', BODY))).toBe('R2_TIMEOUT');
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(R2_TIMEOUT_MS).toBe(10_000);
  });

  it('presigns a PUT of exactly its size, signed for whole seconds, matching botocore', async () => {
    const { store, calls } = r2(() => new Response(null));
    const put = await store.presignPut(PAIR, 1234, 600_000);
    expect(put).toStrictEqual({
      method: 'PUT',
      url: `${ENDPOINT.origin}/lablo-test/${PAIR}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=lablo-test-access%2F20261129%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261129T123456Z&X-Amz-Expires=600&X-Amz-SignedHeaders=content-length%3Bhost&X-Amz-Signature=2f6503f046ba6b7edcd39c289912555aa58ff616b1de9a286313031dfebfd740`,
      expiresAt: AT + 600_000,
    });
    expect(calls).toHaveLength(0);
  });

  it('presigns a GET, matching botocore, and counts the expiry from the signed second', async () => {
    const get = await r2(() => new Response(null)).store.presignGet('backup/x', 86_400_000);
    expect(get.url).toBe(
      `${ENDPOINT.origin}/lablo-test/backup/x?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=lablo-test-access%2F20261129%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261129T123456Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=a01ac2c6aec74b0d62d89f51a76541e66c873916358b318c9810ae8060485c07`,
    );
    expect(get).toMatchObject({ method: 'GET', expiresAt: AT + 86_400_000 });
    // 999 ms into the second, a ttl of 600.5 s: signed at the second's start, for 600 s.
    const late = await r2(() => new Response(null), { now: AT + 999 }).store.presignGet(PAIR, 600_500);
    expect(late.url).toContain('X-Amz-Date=20261129T123456Z&X-Amz-Expires=600&');
    expect(late.expiresAt).toBe(AT + 600_000);
  });

  it('refuses what the memory store refuses, before any request', async () => {
    const { store, calls } = r2(() => new Response(null));
    for (const key of ['pair/../x', 'x', 'Pair/a', 'pair/a b']) {
      expect(() => store.put(key, BODY)).toThrow(RangeError);
      expect(() => store.get(key)).toThrow(RangeError);
      expect(() => store.delete(key)).toThrow(RangeError);
      expect(() => store.presignGet(key, 60_000)).toThrow(RangeError);
    }
    for (const ttl of [999, 86_400_001, 1.5, Number.NaN]) {
      expect(() => store.presignPut(PAIR, 1, ttl)).toThrow(RangeError);
      expect(() => store.presignGet(PAIR, ttl)).toThrow(RangeError);
    }
    for (const size of [-1, 1.5, Number.NaN]) expect(() => store.presignPut(PAIR, size, 60_000)).toThrow(RangeError);
    await expect(store.presignPut(PAIR, 0, 1000)).resolves.toMatchObject({ method: 'PUT' });
    expect(calls).toHaveLength(0);
  });

  it('takes an origin and a bucket name, nothing more', () => {
    const make = (endpoint: Partial<S3Endpoint>) => () => new R2BlobStore({ ...ENDPOINT, ...endpoint });
    for (const origin of [`${ENDPOINT.origin}/`, `${ENDPOINT.origin}/x`, `${ENDPOINT.origin}?a=1`, 'ftp://example.com', 'https://user@example.com', 'not a url']) {
      expect(make({ origin })).toThrow(RangeError);
    }
    for (const bucket of ['', 'ab', 'Lablo', 'a_b', '-ab', 'ab-', 'a'.repeat(64), 'a/b']) expect(make({ bucket })).toThrow(RangeError);
    expect(make({ accessKeyId: '' })).toThrow(RangeError);
    expect(make({ secretAccessKey: '' })).toThrow(RangeError);
    expect(make({ origin: 'http://127.0.0.1:54330', bucket: 'abc' })).not.toThrow();
  });
});

describe('R2BlobStore: the ping and a missing bucket (step 65b)', () => {
  /** S3's error bodies, as R2 sends them (Cloudflare's error codes: NoSuchKey and NoSuchBucket, both 404). */
  const NO_KEY = '<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>';
  const NO_BUCKET = '<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchBucket</Code><Message>The specified bucket does not exist.</Message></Error>';

  it('pings with one header-signed GET of a key it never writes, on its own origin', async () => {
    const { store, calls } = r2(() => new Response(NO_KEY, { status: 404 }));
    await expect(store.ping()).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls as [Call];
    expect(url).toBe(`${ENDPOINT.origin}/lablo-test/health/ping`);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    // Signed as any GET (sigv4.test.ts holds botocore's vectors for the signer).
    expect(init.headers).toStrictEqual(
      signHeaders({ method: 'GET', origin: ENDPOINT.origin, path: '/lablo-test/health/ping' }, new Uint8Array(0), AT, {
        accessKeyId: ENDPOINT.accessKeyId,
        secretAccessKey: ENDPOINT.secretAccessKey,
        region: 'auto',
        service: 's3',
      }),
    );
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('is up on a 200 or any 404 but a missing bucket, and reads the answer to its end', async () => {
    const answers = [new Response(BODY, { status: 200 }), new Response(NO_KEY, { status: 404 }), new Response('<Error/>', { status: 404 }), new Response(null, { status: 404 })];
    const sent = [...answers];
    const { store } = r2(() => sent.shift()!);
    for (let i = 0; i < answers.length; i++) await expect(store.ping()).resolves.toBeUndefined();
    expect(answers.map((answer) => answer.bodyUsed)).toStrictEqual([true, true, true, false]);
  });

  it('says R2_NO_BUCKET for a missing bucket, and R2_HTTP_<status> for a refused key or a failing service', async () => {
    const statuses: [number, string][] = [
      [404, NO_BUCKET],
      [403, '<Error><Code>InvalidAccessKeyId</Code></Error>'],
      [401, ''],
      [500, ''],
      [503, ''],
    ];
    const answers = statuses.map(([status, body]) => new Response(body, { status }));
    const sent = [...answers];
    const { store } = r2(() => sent.shift()!);
    const codes = [];
    for (let i = 0; i < statuses.length; i++) codes.push(await serviceError(store.ping()));
    expect(codes).toStrictEqual(['R2_NO_BUCKET', 'R2_HTTP_403', 'R2_HTTP_401', 'R2_HTTP_500', 'R2_HTTP_503']);
    expect(answers.every((answer) => answer.bodyUsed)).toBe(true);
  });

  it('says R2_NETWORK and R2_TIMEOUT for a ping as for any request', async () => {
    expect(await serviceError(r2(() => 'fail').store.ping())).toBe('R2_NETWORK');
    expect(await serviceError(r2(() => 'hang', { timeoutMs: 20 }).store.ping())).toBe('R2_TIMEOUT');
  });

  it('gets and deletes as before on NoSuchKey, and fails on a missing bucket rather than finding nothing', async () => {
    const { store } = r2((call) => new Response(call.url.includes('/gone') ? NO_KEY : NO_BUCKET, { status: 404 }));
    expect(await store.get('backup/gone')).toBeNull();
    await expect(store.delete('backup/gone')).resolves.toBeUndefined();
    expect(await serviceError(store.get('backup/x'))).toBe('R2_NO_BUCKET');
    expect(await serviceError(store.delete('backup/x'))).toBe('R2_NO_BUCKET');
  });

  it('finds the bucket missing only from the error code, not from the words around it', async () => {
    const { store } = r2(() => new Response('<Error><Code>NoSuchKey</Code><Message>NoSuchBucket</Message></Error>', { status: 404 }));
    expect(await store.get('backup/x')).toBeNull();
    await expect(store.ping()).resolves.toBeUndefined();
  });
});
