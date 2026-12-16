import { MemoryBlobStore } from '../../src/server/blob-store';
import { R2BlobStore, type S3Endpoint } from '../../src/server/r2-blob-store';
import { LayeredRateLimiter } from '../../src/server/layered-rate-limiter';
import { MemoryRateLimiter } from '../../src/server/rate-limit';
import { signHeaders } from '../../src/server/sigv4';
import { UpstashRateLimiter, type UpstashEndpoint } from '../../src/server/upstash-rate-limiter';
import type { BlobSubject } from './blob-store-contract';
import type { LimiterSubject } from './rate-limiter-contract';

/**
 * What the contract suites run against (RELAY step 65a): the memory fakes, the stand-ins
 * (`pnpm web:stand-ins`: an S3 server and Redis behind an Upstash-style REST API, in
 * apps/web/docker-compose.yml) and the real R2 and Upstash.
 */

/** The stand-ins' addresses and made-up keys, as apps/web/docker-compose.yml sets them. */
export const STAND_IN_S3: S3Endpoint = {
  origin: 'http://127.0.0.1:54330',
  bucket: 'lablo-stand-in',
  accessKeyId: 'lablo-stand-in',
  secretAccessKey: 'lablo-stand-in-not-a-secret',
};
export const STAND_IN_REDIS_REST: UpstashEndpoint = { url: 'http://127.0.0.1:54331', token: 'lablo-stand-in-not-a-secret' };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The memory store, its clock real time plus whatever `elapse` added. */
export function memoryBlobSubject(): BlobSubject {
  let offset = 0;
  const store = new MemoryBlobStore({ now: () => Date.now() + offset });
  return {
    store,
    redeem: (method, url, body) => store.redeem(method, url, body),
    elapse: (ms) => {
      offset += ms;
      return Promise.resolve();
    },
  };
}

/** An S3 store (R2, or the stand-in) on real time: its URLs are fetched, and time is waited for. */
export function s3BlobSubject(endpoint: S3Endpoint): BlobSubject {
  return {
    store: new R2BlobStore(endpoint),
    redeem: async (method, url, body) => {
      const response = await fetch(url, { method, body: body as Uint8Array<ArrayBuffer> | undefined, redirect: 'error', cache: 'no-store' });
      const bytes = new Uint8Array(await response.arrayBuffer());
      return method === 'GET' && response.status === 200 ? { status: 200, body: bytes } : { status: response.status };
    },
    elapse: sleep,
  };
}

/** A limiter on a clock that only `elapse` moves, starting now. */
function clocked(make: (now: () => number) => LimiterSubject['limiter']): LimiterSubject {
  let now = Date.now();
  return {
    limiter: make(() => now),
    elapse: (ms) => {
      now += ms;
    },
  };
}

export const memoryLimiterSubject = (): LimiterSubject => clocked((now) => new MemoryRateLimiter({ now }));

export const upstashLimiterSubject = (endpoint: UpstashEndpoint): LimiterSubject => clocked((now) => new UpstashRateLimiter(endpoint, { now }));

/** What production asks: an instance's own counts in front of the shared ones (step 98d1). */
export const layeredLimiterSubject = (endpoint: UpstashEndpoint): LimiterSubject => clocked((now) => new LayeredRateLimiter(new UpstashRateLimiter(endpoint, { now }), { now }));

/**
 * Waits until the stand-ins answer (they start in a few seconds), then makes the S3 stand-in's
 * bucket (a signed `PUT /<bucket>`; it answers 409 when the bucket is there already).
 */
export async function readyStandIns(timeoutMs = 60_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  const answers = async (attempt: () => Promise<Response>): Promise<Response> => {
    for (;;) {
      try {
        return await attempt();
      } catch (error) {
        if (Date.now() > until) throw new Error(`the stand-ins don't answer: start them with \`pnpm web:stand-ins\` (${String(error)})`);
        await sleep(500);
      }
    }
  };
  const { origin, bucket, accessKeyId, secretAccessKey } = STAND_IN_S3;
  // A region other than us-east-1 names itself in the body.
  const body = new TextEncoder().encode('<CreateBucketConfiguration><LocationConstraint>auto</LocationConstraint></CreateBucketConfiguration>');
  const made = await answers(() =>
    fetch(`${origin}/${bucket}`, {
      method: 'PUT',
      body,
      headers: signHeaders({ method: 'PUT', origin, path: `/${bucket}` }, body, Date.now(), { accessKeyId, secretAccessKey, region: 'auto', service: 's3' }),
    }),
  );
  if (made.status !== 200 && made.status !== 409) throw new Error(`the S3 stand-in refused its bucket: ${made.status} ${await made.text()}`);
  const ping = await answers(() =>
    fetch(STAND_IN_REDIS_REST.url, { method: 'POST', headers: { authorization: `Bearer ${STAND_IN_REDIS_REST.token}`, 'content-type': 'application/json' }, body: '["PING"]' }),
  );
  if (ping.status !== 200) throw new Error(`the Redis stand-in answered ${ping.status}`);
}
