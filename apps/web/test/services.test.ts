import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryBlobStore } from '../src/server/blob-store';
import { R2BlobStore } from '../src/server/r2-blob-store';
import { METER_STEP } from '../src/server/call-meter';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { createServices, r2ConfigFrom, resetServices, upstashConfigFrom } from '../src/server/services';
import { r2Origin } from '../src/server/r2-origin';
import { LayeredRateLimiter } from '../src/server/layered-rate-limiter';
import { UpstashRateLimiter } from '../src/server/upstash-rate-limiter';

/**
 * Which blob store and rate limiter a process gets (RELAY step 65a): R2 and Upstash when their
 * env names are set, the memory fakes otherwise, and on Vercel nothing short of all of them.
 * Every value here is made up; an error names the variables, never what they hold.
 */
const ACCOUNT = '0123456789abcdef0123456789abcdef';
const R2 = {
  R2_ACCOUNT_ID: ACCOUNT,
  R2_BUCKET: 'lablo-files',
  R2_ACCESS_KEY_ID: 'made-up-access-key-id',
  R2_SECRET_ACCESS_KEY: 'made-up-secret-access-key',
};
const UPSTASH = { UPSTASH_REDIS_REST_URL: 'https://eu1-made-up-db.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'made-up-rest-token' };
const SECRET = { LABLO_RATE_SECRET: 'r'.repeat(40) };
const VALUES = [...Object.values(R2), ...Object.values(UPSTASH)];

/** The error `work` throws, checked to hold no value from the env. */
function thrown(work: () => unknown): string {
  try {
    work();
  } catch (error) {
    const message = (error as Error).message;
    for (const value of [...VALUES, 'not-hex-account', 'Bad_Bucket', 'http://eu1-made-up-db.upstash.io', 'evil.example']) expect(message).not.toContain(value);
    return message;
  }
  throw new Error('it did not throw');
}

describe('r2ConfigFrom', () => {
  it("is null when none of R2's names is set (an empty one counts as unset)", () => {
    expect(r2ConfigFrom({})).toBeNull();
    expect(r2ConfigFrom({ R2_ACCOUNT_ID: '', R2_BUCKET: '' })).toBeNull();
  });

  it("is the account's S3 origin, the bucket and the key pair", () => {
    expect(r2ConfigFrom(R2)).toStrictEqual({
      origin: `https://${ACCOUNT}.r2.cloudflarestorage.com`,
      bucket: 'lablo-files',
      accessKeyId: 'made-up-access-key-id',
      secretAccessKey: 'made-up-secret-access-key',
    });
  });

  it('names the variables missing from a partial set', () => {
    expect(thrown(() => r2ConfigFrom({ R2_ACCOUNT_ID: ACCOUNT, R2_ACCESS_KEY_ID: 'made-up-access-key-id' }))).toBe('R2 needs R2_BUCKET and R2_SECRET_ACCESS_KEY too');
    expect(thrown(() => r2ConfigFrom({ ...R2, R2_SECRET_ACCESS_KEY: '' }))).toBe('R2 needs R2_SECRET_ACCESS_KEY too');
  });

  it("refuses an account ID that isn't 32 hex characters, a bucket R2 can't have, and keys with spaces", () => {
    for (const id of ['not-hex-account', ACCOUNT.toUpperCase(), `${ACCOUNT}0`, ACCOUNT.slice(1), `${ACCOUNT.slice(1)}.`]) {
      expect(thrown(() => r2ConfigFrom({ ...R2, R2_ACCOUNT_ID: id }))).toBe('R2_ACCOUNT_ID is not a Cloudflare account ID (32 hex characters)');
    }
    for (const bucket of ['Bad_Bucket', 'ab', 'a'.repeat(64), '-lablo', 'lablo-', 'la.blo']) {
      expect(thrown(() => r2ConfigFrom({ ...R2, R2_BUCKET: bucket }))).toBe('R2_BUCKET is not a bucket name (3 to 63 lower-case letters, digits and hyphens)');
    }
    expect(thrown(() => r2ConfigFrom({ ...R2, R2_ACCESS_KEY_ID: 'made up' }))).toBe('R2_ACCESS_KEY_ID holds a space or is too long');
    expect(thrown(() => r2ConfigFrom({ ...R2, R2_SECRET_ACCESS_KEY: `x${'y'.repeat(256)}` }))).toBe('R2_SECRET_ACCESS_KEY holds a space or is too long');
  });
});

describe('upstashConfigFrom', () => {
  it("is null when none of Upstash's names is set", () => {
    expect(upstashConfigFrom({})).toBeNull();
    expect(upstashConfigFrom({ UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' })).toBeNull();
  });

  it("is the database's REST origin and its token", () => {
    expect(upstashConfigFrom(UPSTASH)).toStrictEqual({ url: 'https://eu1-made-up-db.upstash.io', token: 'made-up-rest-token' });
    expect(upstashConfigFrom({ ...UPSTASH, UPSTASH_REDIS_REST_URL: 'https://eu1-made-up-db.upstash.io/' })).toStrictEqual({
      url: 'https://eu1-made-up-db.upstash.io',
      token: 'made-up-rest-token',
    });
  });

  it('names the variable missing from a partial set', () => {
    expect(thrown(() => upstashConfigFrom({ UPSTASH_REDIS_REST_URL: UPSTASH.UPSTASH_REDIS_REST_URL }))).toBe('Upstash needs UPSTASH_REDIS_REST_TOKEN too');
    expect(thrown(() => upstashConfigFrom({ UPSTASH_REDIS_REST_TOKEN: 'made-up-rest-token' }))).toBe('Upstash needs UPSTASH_REDIS_REST_URL too');
  });

  it('takes only an https origin on upstash.io, and a token without spaces', () => {
    for (const url of [
      'http://eu1-made-up-db.upstash.io',
      'https://evil.example',
      'https://upstash.io',
      'https://eu1-made-up-db.upstash.io.evil.example',
      'https://evilupstash.io',
      'https://eu1-made-up-db.upstash.io/v2',
      'https://eu1-made-up-db.upstash.io?x=1',
      'https://eu1-made-up-db.upstash.io:8443',
      'https://user@eu1-made-up-db.upstash.io',
      'eu1-made-up-db.upstash.io',
    ]) {
      expect(thrown(() => upstashConfigFrom({ ...UPSTASH, UPSTASH_REDIS_REST_URL: url }))).toBe('UPSTASH_REDIS_REST_URL is not an https origin on upstash.io');
    }
    expect(thrown(() => upstashConfigFrom({ ...UPSTASH, UPSTASH_REDIS_REST_TOKEN: 'made up' }))).toBe('UPSTASH_REDIS_REST_TOKEN holds a space or is too long');
  });
});

describe('createServices', () => {
  afterEach(() => resetServices());

  it('gives the memory fakes when nothing is set', () => {
    const made = createServices({});
    expect(made.blobs).toBeInstanceOf(MemoryBlobStore);
    expect(made.limiter).toBeInstanceOf(MemoryRateLimiter);
  });

  it('gives R2 and Upstash each when its names are set, off Vercel too', () => {
    const r2Only = createServices(R2);
    expect(r2Only.blobs).toBeInstanceOf(R2BlobStore);
    expect(r2Only.limiter).toBeInstanceOf(MemoryRateLimiter);
    const upstashOnly = createServices(UPSTASH);
    expect(upstashOnly.blobs).toBeInstanceOf(MemoryBlobStore);
    expect(upstashOnly.limiter).toBeInstanceOf(LayeredRateLimiter);
    expect((upstashOnly.limiter as LayeredRateLimiter).shared).toBeInstanceOf(UpstashRateLimiter);
  });

  it('counts the calls at Upstash, and pushes the warning to the topic the env names (step 98d2)', async () => {
    const sent: { readonly to: string; readonly body: string }[] = [];
    vi.stubGlobal('fetch', (to: string | URL | Request, init?: RequestInit) => {
      sent.push({ to: to instanceof Request ? to.url : String(to), body: typeof init?.body === 'string' ? init.body : '' });
      // Upstash: let in, as the last one the count takes.
      return Promise.resolve(Response.json({ result: [1, 0] }));
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { limiter } = createServices({ ...UPSTASH, LABLO_ALERT_NTFY_URL: 'https://ntfy.sh/made-up-topic-0123456789abcdef' });
      for (let i = 1; i < METER_STEP; i++) await limiter.limit('pair-tv:x', { limit: 1000, windowMs: 60_000, counted: 'here' });
      expect(sent).toStrictEqual([]);
      await limiter.limit('pair-tv:x', { limit: 1000, windowMs: 60_000, counted: 'here' });
      expect(sent.map(({ to }) => to)).toStrictEqual([`${UPSTASH.UPSTASH_REDIS_REST_URL}/`, `${UPSTASH.UPSTASH_REDIS_REST_URL}/`, 'https://ntfy.sh/made-up-topic-0123456789abcdef']);
      expect(sent[0]!.body).toMatch(/calls:\d{4}-\d{2}-\d{2}/);
      expect(sent[1]!.body).toContain('calls-warned:day-200000:');
      expect(sent[2]!.body).toContain('Lablo site: 200,000 calls today');
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it('gives R2 and Upstash on Vercel when every name is set', async () => {
    const made = createServices({ VERCEL: '1', ...R2, ...UPSTASH, ...SECRET });
    expect(made.blobs).toBeInstanceOf(R2BlobStore);
    expect(made.limiter).toBeInstanceOf(LayeredRateLimiter);
    expect((made.limiter as LayeredRateLimiter).shared).toBeInstanceOf(UpstashRateLimiter);
    expect(made.rateSecret).toBe(SECRET.LABLO_RATE_SECRET);
    // R2's own https URLs, which the phone page and the TV fetch.
    expect((await made.blobs.presignGet('pair/a/b', 60_000)).url.startsWith(`https://${ACCOUNT}.r2.cloudflarestorage.com/lablo-files/pair/a/b?X-Amz-`)).toBe(true);
  });

  it('refuses on Vercel without all of them, naming what is missing: the fakes never run there', () => {
    expect(thrown(() => createServices({ VERCEL: '1' }))).toBe(
      'on Vercel the services need R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN and LABLO_RATE_SECRET (RELAY step 34)',
    );
    expect(thrown(() => createServices({ VERCEL: '1', ...R2, ...SECRET }))).toBe(
      'on Vercel the services need UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (RELAY step 34)',
    );
    expect(thrown(() => createServices({ VERCEL: '1', ...UPSTASH, ...SECRET }))).toBe(
      'on Vercel the services need R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY (RELAY step 34)',
    );
    // A random secret per instance would give each instance its own keys in the shared limiter.
    expect(thrown(() => createServices({ VERCEL: '1', ...R2, ...UPSTASH }))).toBe('on Vercel the services need LABLO_RATE_SECRET (RELAY step 34)');
    // A partial set says so before anything else.
    expect(thrown(() => createServices({ VERCEL: '1', ...UPSTASH, ...SECRET, R2_BUCKET: 'lablo-files' }))).toBe(
      'R2 needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY too',
    );
  });
});

describe('r2Origin (shared with next.config.ts, step 65b)', () => {
  it('builds R2’s S3 origin from an account ID, and refuses anything else', () => {
    expect(r2Origin(ACCOUNT)).toBe(`https://${ACCOUNT}.r2.cloudflarestorage.com`);
    for (const id of ['', ACCOUNT.toUpperCase(), `${ACCOUNT}0`, 'evil.example/', `${ACCOUNT}.evil.example`]) {
      expect(() => r2Origin(id)).toThrow(new Error('R2_ACCOUNT_ID is not a Cloudflare account ID (32 hex characters)'));
    }
  });
});
