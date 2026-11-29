import { beforeAll, describe } from 'vitest';
import { blobStoreContract, type BlobSubject } from './contract/blob-store-contract';
import { rateLimiterContract, type LimiterSubject } from './contract/rate-limiter-contract';
import { readyStandIns, s3BlobSubject, STAND_IN_REDIS_REST, STAND_IN_S3, upstashLimiterSubject } from './contract/subjects';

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
});
