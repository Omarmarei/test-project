import { randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { fromBase64Url, licenceKeys, sha256, signKeyPairFromSeed, toBase64Url, utf8, verifyLicenceToken, verifySignature } from '@lablo/crypto';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { LicenceTokenDoc } from '@lablo/protocol';
import { configResponseSchema, LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as configRouteModule from '../src/app/v1/config/route';
import * as checkRouteModule from '../src/app/v1/licence/check/route';
import * as orderRouteModule from '../src/app/v1/licence/order/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import { resetLicenceSetup } from '../src/server/licence-setup';
import { LIVE_CONFIG_TTL_MS, resetLiveConfig } from '../src/server/live-config';
import { liveOffer, resetSalePrices } from '../src/server/sale';
import { resetServices } from '../src/server/services';
import { resetPaymentwallSetup } from '../src/server/stores/paymentwall';
import type { ReleaseRow } from './config-release';
import { committedConfig, CONFIG_DEV_PUBLIC_KEY, releaseRow } from './config-release';

/**
 * The live config through the real routes and the real `licenceDeps()` against Postgres (RELAY
 * step 94f1, spec "Verification": "a release that turns the lock on changes what the licence check
 * answers"). The routes read `ConfigRelease` through the process's database, as on Vercel.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;
const saved = process.env.DATABASE_URL;
const DAY = 86_400_000;
const DEV_LICENCE_KEY = toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey);

function newTv(): LicenceKeys {
  return licenceKeys(new Uint8Array(randomBytes(32)));
}

function checkRequest(tv: LicenceKeys, country = 'SA', storeCountry?: string): Request {
  return new Request('http://localhost:3100/v1/licence/check', {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json', 'x-vercel-ip-country': country },
    body: JSON.stringify({ tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', ...(storeCountry === undefined ? {} : { storeCountry }) }),
  });
}

/** The check's token doc; the dev server signs with the dev licence key. */
async function check(tv: LicenceKeys): Promise<LicenceTokenDoc> {
  const response = await checkRouteModule.POST(checkRequest(tv));
  expect(response.status).toBe(200);
  const token = licenceTokenResponseSchema.parse(await response.json());
  expect(verifyLicenceToken(token, [DEV_LICENCE_KEY])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

async function served(): Promise<{ doc: string; sig: string }> {
  const body = configResponseSchema.parse(await (await configRouteModule.GET(new Request('http://localhost:3100/v1/config'))).json());
  return { doc: body.doc, sig: body.sig };
}

async function upload(row: ReleaseRow): Promise<void> {
  await client.configRelease.create({ data: row });
}

/** Moves the process's `Date.now` (only Date is faked: the database's timers stay real). */
function advance(ms: number): void {
  vi.setSystemTime(new Date(Date.now() + ms));
}

async function wipe(): Promise<void> {
  for (const table of ['ConfigRelease', 'TvCountry', 'Seat', 'Licence', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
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
  process.env.DATABASE_URL = url;
  vi.useFakeTimers({ toFake: ['Date'] });
  resetServices();
  resetLicenceSetup();
  resetLiveConfig();
});

afterEach(() => {
  vi.useRealTimers();
  if (saved === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = saved;
  resetServices();
  resetLicenceSetup();
  resetLiveConfig();
});

describe('a config release', () => {
  it('that turns the lock on changes what the licence check answers once the kept read is older than its time (exempt → trial)', async () => {
    const before = newTv();
    expect((await check(before)).state).toBe('exempt');
    expect(await served()).toStrictEqual({ doc: committedConfig.doc, sig: committedConfig.sig });

    const row = releaseRow({ licence: { rules: [{ id: 'sa', match: { countries: ['SA'] }, lock: true, from: Date.now() - DAY }] } });
    await upload(row);
    advance(LIVE_CONFIG_TTL_MS - 1_000);
    expect((await check(newTv())).state).toBe('exempt');
    expect(await served()).toStrictEqual({ doc: committedConfig.doc, sig: committedConfig.sig });

    advance(1_000);
    const tv = newTv();
    const doc = await check(tv);
    expect(doc).toMatchObject({ state: 'trial' });
    // First seen after the rule's `from`: its own 42 days (the release's `trialDays`).
    expect(doc.state === 'trial' && doc.trialEnds).toBe(Date.now() + 42 * DAY);
    const answer = await served();
    expect(answer).toStrictEqual({ doc: row.doc, sig: row.sig });
    expect(verifySignature(utf8(answer.doc), fromBase64Url(answer.sig)!, [fromBase64Url(CONFIG_DEV_PUBLIC_KEY)!])).toBe(true);
  });

  it('that lists the countries decides where the website sells and whether a new TV is taken, through the routes’ own dependencies', async () => {
    vi.stubEnv('LABLO_WEB_PRICES', JSON.stringify({ SA: { currency: 'SAR', one: '49.00' }, AE: { currency: 'AED', one: '45.00' } }));
    vi.stubEnv('PAYMENTWALL_PROJECT_KEY', 'test-project-key-offer');
    vi.stubEnv('PAYMENTWALL_SECRET_KEY', 'test-secret-offer');
    resetSalePrices();
    const order = async (country: string): Promise<[number, unknown]> => {
      const response = await orderRouteModule.POST(new Request('http://localhost:3100/v1/licence/order', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json', 'x-vercel-ip-country': country }, body: JSON.stringify({ product: 'one', lang: 'en', terms: TERMS_VERSION }) }) as never);
      const body = (await response.json()) as { error?: string };
      return [response.status, body.error ?? null];
    };
    try {
      // The committed config has no list: everywhere.
      expect(await liveOffer()).toBeUndefined();
      expect(await order('SA')).toStrictEqual([201, null]);
      await upload(releaseRow({ doc: { offer: { countries: ['AE'] } } }));
      advance(LIVE_CONFIG_TTL_MS);
      expect(await liveOffer()).toStrictEqual({ countries: ['AE'] });
      expect(await order('SA')).toStrictEqual([403, 'not_offered']);
      expect(await order('AE')).toStrictEqual([201, null]);
      const refused = await checkRouteModule.POST(checkRequest(newTv(), 'AE', 'SA'));
      expect([refused.status, await refused.json()]).toStrictEqual([403, { error: 'not_offered' }]);
      expect(await client.trial.count()).toBe(0);
      expect((await checkRouteModule.POST(checkRequest(newTv(), 'SA', 'AE'))).status).toBe(200);
    } finally {
      await raw.query('DELETE FROM "WebOrder"');
      vi.unstubAllEnvs();
      resetSalePrices();
      resetPaymentwallSetup();
    }
  });

  it('that fails a check is skipped by both routes: the bundled file still decides', async () => {
    const lock = { rules: [{ id: 'all', match: {}, lock: true, from: Date.now() - DAY }] };
    await upload(releaseRow({ laterDays: 2, licence: lock, key: 'stranger' }));
    await upload(releaseRow({ laterDays: 1, licence: { ...lock, trialDays: 30 } }));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await check(newTv())).state).toBe('exempt');
    expect(await served()).toStrictEqual({ doc: committedConfig.doc, sig: committedConfig.sig });
    expect(errors.mock.calls.map((call) => String(call[0])).filter((line) => line.startsWith('live config:'))).toStrictEqual([
      expect.stringMatching(/skipped \(signature\)$/),
      expect.stringMatching(/skipped \(trial-days\)$/),
    ]);
    errors.mockRestore();
  });
});
