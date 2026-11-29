import { beforeAll, describe } from 'vitest';
import { r2ConfigFrom, upstashConfigFrom } from '../src/server/services';
import { blobStoreContract, type BlobSubject } from './contract/blob-store-contract';
import { rateLimiterContract, type LimiterSubject } from './contract/rate-limiter-contract';
import { memoryBlobSubject, memoryLimiterSubject, s3BlobSubject, upstashLimiterSubject } from './contract/subjects';

/**
 * The blob store's and the rate limiter's contracts (RELAY step 65a) against the memory fakes, and
 * against the real R2 and Upstash when the production env names are set in the shell (each run's
 * keys under `contract/<run>/`, deleted as it goes). CI sets none of them, so there the real
 * services' suites are skipped, and their names say why. The stand-ins run in contract.web.test.ts.
 */
describe('the memory blob store keeps the contract', () => {
  let subject: BlobSubject;
  beforeAll(() => {
    subject = memoryBlobSubject();
  });
  blobStoreContract(() => subject);
});

describe('the memory rate limiter keeps the contract', () => {
  let subject: LimiterSubject;
  beforeAll(() => {
    subject = memoryLimiterSubject();
  });
  rateLimiterContract(() => subject);
});

const r2 = r2ConfigFrom(process.env);
describe.skipIf(r2 === null)(`R2 keeps the contract${r2 === null ? ' (skipped: R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are not set)' : ''}`, () => {
  let subject: BlobSubject;
  beforeAll(() => {
    subject = s3BlobSubject(r2!);
  });
  blobStoreContract(() => subject);
}, 60_000);

const upstash = upstashConfigFrom(process.env);
describe.skipIf(upstash === null)(`Upstash keeps the contract${upstash === null ? ' (skipped: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not set)' : ''}`, () => {
  let subject: LimiterSubject;
  beforeAll(() => {
    subject = upstashLimiterSubject(upstash!);
  });
  rateLimiterContract(() => subject);
}, 60_000);
