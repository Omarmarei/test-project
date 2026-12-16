import { beforeAll, describe, expect, it } from 'vitest';
import { R2BlobStore } from '../src/server/r2-blob-store';
import { ServiceError } from '../src/server/service-request';
import { UpstashRateLimiter } from '../src/server/upstash-rate-limiter';
import { blobStoreContract, type BlobSubject } from './contract/blob-store-contract';
import { rateLimiterContract, type LimiterSubject } from './contract/rate-limiter-contract';
import { layeredLimiterSubject, readyStandIns, s3BlobSubject, STAND_IN_REDIS_REST, STAND_IN_S3, upstashLimiterSubject } from './contract/subjects';

/**
 * The R2 store and the Upstash limiter against their stand-ins (RELAY step 65a): an S3 server
 * that checks SigV4 signatures as R2 does (versitygw), and Redis behind an Upstash-style REST API
 * (serverless-redis-http), from `pnpm web:stand-ins`. CI's web job starts them and sets
 * `LABLO_STAND_INS=1`; without it the suites are skipped, and their names say why.
 */
const on = process.env.LABLO_STAND_INS === '1';
const skipped = on ? '' : ' (skipped: LABLO_STAND_INS is not 1; start them with `pnpm web:stand-ins`)';

describe.skipIf(!on)(`the stand-ins${skipped}`, () => {
  beforeAll(async () => {
    await readyStandIns();
  }, 90_000);

  describe('the R2 store against an S3 server keeps the contract', () => {
    let subject: BlobSubject;
    beforeAll(() => {
      subject = s3BlobSubject(STAND_IN_S3);
    });
    blobStoreContract(() => subject);
  });

  describe('the Upstash limiter against Redis keeps the contract', () => {
    let subject: LimiterSubject;
    beforeAll(() => {
      subject = upstashLimiterSubject(STAND_IN_REDIS_REST);
    });
    rateLimiterContract(() => subject);
  });

  describe("an instance's own counts in front of it keep the contract (step 98d1)", () => {
    let subject: LimiterSubject;
    beforeAll(() => {
      subject = layeredLimiterSubject(STAND_IN_REDIS_REST);
    });
    rateLimiterContract(() => subject);

    it('gives two instances one count between them', async () => {
      const [one, two] = [layeredLimiterSubject(STAND_IN_REDIS_REST).limiter, layeredLimiterSubject(STAND_IN_REDIS_REST).limiter];
      const rule = { limit: 3, windowMs: 60_000 };
      const key = `contract:${Date.now()}:two-instances`;
      const decisions = [];
      for (const limiter of [one, two, one, two, one]) decisions.push((await limiter.limit(key, rule)).ok);
      expect(decisions).toStrictEqual([true, true, true, false, false]);
    });
  });

  // What GET /v1/health tells apart (step 65b): a bucket that isn't there, a refused key or token.
  describe('the adapters fail as health and the routes expect', () => {
    const codeOf = (work: Promise<unknown>): Promise<unknown> =>
      work.then(
        () => 'resolved',
        (error: unknown) => (error instanceof ServiceError ? error.code : error),
      );

    it('the R2 store says R2_NO_BUCKET for a bucket that is not there, for a ping, a get and a delete', async () => {
      const store = new R2BlobStore({ ...STAND_IN_S3, bucket: 'lablo-no-such-bucket' });
      expect(await codeOf(store.ping())).toBe('R2_NO_BUCKET');
      expect(await codeOf(store.get('contract/x'))).toBe('R2_NO_BUCKET');
      expect(await codeOf(store.delete('contract/x'))).toBe('R2_NO_BUCKET');
    });

    it('the R2 store says R2_HTTP_403 for a wrong secret', async () => {
      const store = new R2BlobStore({ ...STAND_IN_S3, secretAccessKey: 'lablo-stand-in-wrong-secret' });
      expect(await codeOf(store.ping())).toBe('R2_HTTP_403');
    });

    it('the Upstash limiter says UPSTASH_HTTP_401 for a wrong token', async () => {
      const limiter = new UpstashRateLimiter({ ...STAND_IN_REDIS_REST, token: 'lablo-stand-in-wrong-token' });
      expect(await codeOf(limiter.ping())).toBe('UPSTASH_HTTP_401');
    });
  });
});
