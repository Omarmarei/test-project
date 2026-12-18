import { randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys, sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy, LicenceTokenDoc } from '@lablo/protocol';
import { LICENCE_DEV_SEED_LABEL, LICENCE_TOKEN_MAX_DAYS, licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import * as checkRouteModule from '../src/app/v1/licence/check/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { recordAgreements } from '../src/server/agreements';
import type { LicenceDeps } from '../src/server/licence';
import {
  checkLicence,
  countingLicence,
  LICENCE_BODY_MAX_BYTES,
  LICENCE_LIMITS,
  LICENCE_TOKEN_LIFE_MS,
  licenceAt,
  licenceRoute,
  LOCK_VOUCHER_BACK_MS,
  ownerLicence,
  PRODUCTION_PLATFORMS,
  redeemLicence,
  stackedLicence,
  TV_COUNTRY_KEEP_MS,
  voucherHash,
} from '../src/server/licence';
import { LicenceSetupError, resetLicenceSetup } from '../src/server/licence-setup';
import { resetLiveConfig } from '../src/server/live-config';
import { createDb } from '../src/server/db';
import { ipv4Number, isListedAddress, listedTables } from '../src/server/ranges';
import { MemoryRateLimiter, rateKey } from '../src/server/rate-limit';
import { resetServices, services } from '../src/server/services';

/**
 * `POST /v1/licence/check` against a real Postgres (RELAY step 71b1, ADR-016 §A, §D and §F): the
 * TV's row and who may claim it, the state the server works out from the policy and its rows, the
 * signed token, the rate limits, and "the server keeps only hashes". The test plays the TV with
 * `@lablo/crypto`, as the licence worker will (step 72a).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
/** A TV row's step 94c1 columns before anything writes them (94c2's check writes the next five: `recorded`). */
const NO_TV_RECORD = { blockedAt: null, blockedWhy: null, warnWhy: null, warnUntil: null, lastCheckAt: null, lastAppVersion: null, country: null, storeCountry: null, vpnSeenAt: null, failedCodes: 0, failedTryAt: null };
const DAY = 86_400_000;
const YEAR = 365 * DAY;
const WEEK = 7 * DAY;
let clock: number;
let limiter: MemoryRateLimiter;

/** The test server's signing key (not the dev key: a token must verify under this one only). */
const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const DEV_PUBLIC_KEY = toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey);

/** These routes never reach Samsung (the purchase is licence-purchase.web.test.ts's). */
const noSamsung = (): never => {
  throw new Error('no Samsung here');
};

const noPaymentwall = (): never => {
  throw new Error('no Paymentwall pingback here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: noPaymentwall, ...changes };
}

type Rule = LicencePolicy['rules'][number];

function policy(rules: Rule[], trialDays = 42): LicencePolicy {
  return { rules, trialDays, graceDays: 14, tokenKeys: [SIGNER.publicKey] };
}

/** The lock on for every TV since `from`. */
const lockAll = (from: number): Rule => ({ id: 'all', match: {}, lock: true, from });

const locked = (from: number = T0 - DAY, trialDays = 42): LicenceDeps => deps({ policy: policy([lockAll(from)], trialDays) });

/** A TV's licence values, from a master key as its backup worker would keep. */
function newTv(): LicenceKeys {
  return licenceKeys(new Uint8Array(randomBytes(32)));
}

interface Options {
  readonly platform?: string;
  readonly appVersion?: string;
  readonly ip?: string;
  readonly country?: string;
  /** Sent instead of the TV's own secret. */
  readonly secret?: string;
  /** Sent as the whole body. */
  readonly body?: unknown;
  /** The body's `trial` (step 78x1a); left out when undefined. */
  readonly trial?: boolean;
  /** The body's `storeCountry` (step 94c2); left out when undefined. */
  readonly storeCountry?: string;
  /** What the TV agreed to and the server doesn't have yet; left out when undefined. */
  readonly agreed?: unknown;
  readonly abroad?: unknown;
}

function request(tv: LicenceKeys, options: Options = {}, method = 'POST'): Request {
  const headers: Record<string, string> = { 'x-forwarded-for': options.ip ?? '203.0.113.1', 'content-type': 'application/json' };
  if (options.country !== undefined) headers['x-vercel-ip-country'] = options.country;
  const fields = {
    tvId: tv.tvId,
    secret: options.secret ?? tv.secret,
    platform: options.platform ?? 'webos',
    appVersion: options.appVersion ?? '1.1.0',
    ...(options.storeCountry === undefined ? {} : { storeCountry: options.storeCountry }),
    ...(options.agreed === undefined ? {} : { agreed: options.agreed }),
    ...(options.abroad === undefined ? {} : { abroad: options.abroad }),
  };
  const body = options.body ?? (options.trial === undefined ? fields : { ...fields, trial: options.trial });
  return new Request('http://localhost:3100/v1/licence/check', { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly cors: string | null;
  readonly cache: string | null;
  readonly type: string | null;
  readonly retryAfter: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return {
    status: r.status,
    body: await r.json(),
    cors: r.headers.get('access-control-allow-origin'),
    cache: r.headers.get('cache-control'),
    type: r.headers.get('content-type'),
    retryAfter: r.headers.get('retry-after'),
  };
}

const check = (tv: LicenceKeys, options: Options = {}, d: LicenceDeps = deps()): Promise<Answer> => answer(checkLicence(d, request(tv, options)));

/** A 200's token: its signature holds under `key` alone, and its text is a doc the protocol takes. */
function tokenDoc(got: Answer, key: string = SIGNER.publicKey): LicenceTokenDoc {
  expect(got).toMatchObject({ status: 200, ...TV_ANSWER, type: 'application/json', retryAfter: null });
  const token = licenceTokenResponseSchema.parse(got.body);
  expect(Object.keys(got.body as object).sort()).toStrictEqual(['doc', 'sig']);
  expect(verifyLicenceToken(token, [key])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

/** A check that answers a token: its doc. */
const state = async (tv: LicenceKeys, options: Options = {}, d: LicenceDeps = deps()): Promise<LicenceTokenDoc> => tokenDoc(await check(tv, options, d));

/** The TV's row as Prisma reads it (node-postgres would read its timestamps as local time). */
async function trial(tv: LicenceKeys): Promise<Record<string, unknown> | undefined> {
  return (await client.trial.findUnique({ where: { tvIdHash: tv.tvIdHash } })) ?? undefined;
}

let receipts = 0;

/**
 * A licence row, owned by a TV or a household: a One or a Home as a store's purchase writes it
 * (store `fake`), or a pass as a pass voucher gives it, with its voucher (no store sells a pass,
 * decision 20).
 */
async function licence(owner: { tv: LicenceKeys } | { householdId: string }, kind: 'pass' | 'one' | 'home', until: number | null = null, refundedAt: number | null = null): Promise<void> {
  receipts += 1;
  const voucher = kind === 'pass' ? `pass-voucher-${receipts}` : null;
  if (voucher !== null) await client.voucher.create({ data: { codeHash: voucher, kind: 'pass', maxUses: 1, uses: 1, createdAt: new Date(clock) } });
  await client.licence.create({
    data: {
      ...('tv' in owner ? { tvIdHash: owner.tv.tvIdHash } : { householdId: owner.householdId }),
      kind,
      until: until === null ? null : new Date(until),
      store: voucher === null ? 'fake' : 'voucher',
      receiptHash: `receipt-${receipts}`,
      voucherHash: voucher,
      refundedAt: refundedAt === null ? null : new Date(refundedAt),
      createdAt: new Date(clock),
    },
  });
}

let households = 0;

async function household(): Promise<string> {
  households += 1;
  const id = `household-${households}`;
  await client.household.create({ data: { id, authHash: 'a'.repeat(43) } });
  return id;
}

/** Seats a TV that has checked (its row exists), as step 71b2's routes will. */
async function seat(tv: LicenceKeys, householdId: string, at: number = T0): Promise<void> {
  await client.seat.create({ data: { id: toBase64Url(new Uint8Array(randomBytes(16))), householdId, tvIdHash: tv.tvIdHash, labelNonce: 'n'.repeat(32), labelCt: 'c'.repeat(40), addedAt: new Date(at), seenAt: new Date(at) } });
}

const TV_ANSWER = { cors: '*', cache: 'no-store' };

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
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
  clock = T0;
  limiter = new MemoryRateLimiter({ now: () => clock });
});

afterEach(() => vi.restoreAllMocks());

describe('what a TV agreed to', () => {
  const agreements = (tv: LicenceKeys) => client.termsAgreement.findMany({ where: { tvIdHash: tv.tvIdHash }, orderBy: [{ kind: 'asc' }, { version: 'asc' }] });
  const AGREED = { version: '2026-12-16', lang: 'ar', at: T0 - 60_000 };

  it('is kept from the first check on, with the TV’s time, ours and both countries', async () => {
    const tv = newTv();
    await state(tv, { country: 'SA', storeCountry: 'EG', agreed: AGREED, abroad: { ...AGREED, lang: 'en', at: T0 - 5000 } });
    const both = { tvIdHash: tv.tvIdHash, version: '2026-12-16', receivedAt: new Date(T0), country: 'SA', storeCountry: 'EG' };
    expect(await agreements(tv)).toStrictEqual([
      { ...both, kind: 'abroad', lang: 'en', agreedAt: new Date(T0 - 5000) },
      { ...both, kind: 'terms', lang: 'ar', agreedAt: new Date(T0 - 60_000) },
    ]);
  });

  it('is never changed by the same version sent again; a later version is a row of its own', async () => {
    const tv = newTv();
    await state(tv, { country: 'SA', agreed: AGREED });
    clock = T0 + DAY;
    await state(tv, { country: 'AE', storeCountry: 'AE', agreed: { version: '2026-12-16', lang: 'en', at: T0 + 5 } });
    const first = { tvIdHash: tv.tvIdHash, kind: 'terms', version: '2026-12-16', lang: 'ar', agreedAt: new Date(T0 - 60_000), receivedAt: new Date(T0), country: 'SA', storeCountry: null };
    expect(await agreements(tv)).toStrictEqual([first]);
    const later = { terms: ['2026-12-16', '2027-06-01'], abroad: ['2026-12-16'] };
    await recordAgreements(client, tv.tvIdHash, { agreed: { version: '2027-06-01', lang: 'en', at: clock } }, null, clock, later);
    expect(await agreements(tv)).toStrictEqual([first, { ...first, version: '2027-06-01', lang: 'en', agreedAt: new Date(clock), receivedAt: new Date(clock), country: null }]);
  });

  it('is kept only for a version that was published: a made-up day is left out, and the check still answers', async () => {
    const tv = newTv();
    for (const version of ['2026-12-15', '2027-06-01', '9999-99-99']) {
      expect((await state(tv, { country: 'SA', agreed: { ...AGREED, version }, abroad: { ...AGREED, version } })).state, version).toBe('exempt');
    }
    expect(await agreements(tv)).toStrictEqual([]);
    // One made up beside one that is real: the real one is kept.
    await state(tv, { country: 'SA', agreed: AGREED, abroad: { ...AGREED, version: '2027-06-01' } });
    expect((await agreements(tv)).map(({ kind, version }) => `${kind} ${version}`)).toStrictEqual(['terms 2026-12-16']);
  });

  it('is nothing for a check without it, for a TV the server refuses, and for one whose proof is wrong', async () => {
    const tv = newTv();
    await state(tv, { country: 'SA' });
    expect(await agreements(tv)).toStrictEqual([]);
    expect(await check(tv, { secret: newTv().secret, agreed: AGREED })).toMatchObject({ status: 401 });
    expect(await agreements(tv)).toStrictEqual([]);
    const closed = newTv();
    expect(await check(closed, { storeCountry: 'DE', agreed: AGREED }, deps({ offer: { countries: ['SA'] } }))).toMatchObject({ status: 403 });
    expect(await client.termsAgreement.count()).toBe(0);
  });

  it('keeps a clock far in the future as a date the database holds, and refuses a broken one with nothing kept', async () => {
    const tv = newTv();
    await state(tv, { agreed: { ...AGREED, at: Number.MAX_SAFE_INTEGER } });
    expect((await agreements(tv))[0]!.agreedAt.getUTCFullYear()).toBe(2999);
    const other = newTv();
    for (const agreed of [{ ...AGREED, lang: 'de' }, { ...AGREED, version: '2026' }, 'yes']) expect(await check(other, { agreed }), JSON.stringify(agreed)).toMatchObject({ status: 400 });
    expect(await trial(other)).toBeUndefined();
  });
});

describe('a TV’s first check', () => {
  it('registers it and answers a signed token: exempt while the config has no licence policy', async () => {
    const tv = newTv();
    expect(LICENCE_TOKEN_LIFE_MS).toBe(WEEK);
    expect(LICENCE_TOKEN_LIFE_MS).toBeLessThanOrEqual(LICENCE_TOKEN_MAX_DAYS * DAY);
    const got = await check(tv, { platform: 'tizen' });
    expect(tokenDoc(got)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 0, serverNow: T0, expiresAt: T0 + WEEK });
    // Another key doesn't verify it.
    expect(verifyLicenceToken(licenceTokenResponseSchema.parse(got.body), [DEV_PUBLIC_KEY])).toBe(false);
    expect(await trial(tv)).toStrictEqual({ tvIdHash: tokenHash(tv.tvId), secretHash: tokenHash(tv.secret), platform: 'tizen', firstSeen: new Date(T0), lockFrom: null, lockCountry: null, noTrial: false, ...NO_TV_RECORD, lastCheckAt: new Date(T0), lastAppVersion: '1.1.0' });
    expect(tv.tvIdHash).toBe(tokenHash(tv.tvId));
  });

  it('keeps the row as it was at later checks: first seen and the first platform; only the last check moves (step 94c2)', async () => {
    const tv = newTv();
    await check(tv, { platform: 'webos' });
    const first = await trial(tv);
    clock = T0 + 12 * 3_600_000;
    expect(await state(tv, { platform: 'tizen' })).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 0, serverNow: clock, expiresAt: clock + WEEK });
    expect(await trial(tv)).toStrictEqual({ ...first, lastCheckAt: new Date(clock) });
    expect(first).toMatchObject({ platform: 'webos', firstSeen: new Date(T0) });
    expect(await client.trial.count()).toBe(1);
  });

  it('gives each TV its own row', async () => {
    const one = newTv();
    const two = newTv();
    await check(one);
    clock = T0 + 1000;
    await check(two);
    expect(await client.trial.count()).toBe(2);
    expect(await trial(two)).toMatchObject({ tvIdHash: two.tvIdHash, firstSeen: new Date(clock) });
  });
});

describe('who may check as a TV', () => {
  it('refuses another secret for a claimed tvId (401), leaving the row', async () => {
    const tv = newTv();
    await check(tv);
    const before = await trial(tv);
    // The other's secret is a stored one, for its own row.
    const other = newTv();
    await check(other);
    clock = T0 + 60_000;
    for (const secret of [other.secret, tv.tvId]) {
      expect(await check(tv, { secret })).toStrictEqual({ status: 401, body: { error: 'unauthorized' }, ...TV_ANSWER, type: 'application/json', retryAfter: null });
    }
    expect(await trial(tv)).toStrictEqual(before);
    // The TV itself still checks.
    expect((await check(tv)).status).toBe(200);
  });

  it('lets one of two first checks at the same moment claim the tvId: the other is refused, and neither fails', async () => {
    const tv = newTv();
    const thief = newTv();
    const both = await Promise.all([check(tv), check(tv, { secret: thief.secret }, deps())]);
    expect(both.map((got) => got.status).sort()).toStrictEqual([200, 401]);
    const winner = both[0]!.status === 200 ? tv.secret : thief.secret;
    expect(await trial(tv)).toMatchObject({ secretHash: tokenHash(winner) });
    expect(await client.trial.count()).toBe(1);
    // The same TV twice at once: both answered.
    const twin = newTv();
    expect((await Promise.all([check(twin), check(twin)])).map((got) => got.status)).toStrictEqual([200, 200]);
  });

  it('refuses a body the protocol refuses (400) and one too large (413), writing nothing', async () => {
    const tv = newTv();
    const good = { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' };
    const bad: unknown[] = [
      '',
      'not json',
      '[]',
      { ...good, tvId: undefined },
      { ...good, secret: undefined },
      { ...good, tvId: tv.tvId.slice(1) },
      { ...good, secret: `${tv.secret}A` },
      { ...good, platform: 'zetaos' },
      { ...good, platform: 'http://panel.example:8080' },
      { ...good, appVersion: '1.1' },
      { ...good, appVersion: 'marker@example.com' },
    ];
    let n = 0;
    for (const body of bad) {
      n += 1;
      expect(await check(tv, { body, ip: `192.0.2.${n}` }), JSON.stringify(body)).toStrictEqual({ status: 400, body: { error: 'bad_request' }, ...TV_ANSWER, type: 'application/json', retryAfter: null });
    }
    expect(LICENCE_BODY_MAX_BYTES).toBe(2048);
    const padded = (size: number): string => {
      const text = JSON.stringify({ ...good, pad: '' });
      return JSON.stringify({ ...good, pad: 'x'.repeat(size - text.length) });
    };
    expect(padded(2048).length).toBe(2048);
    expect((await check(tv, { body: padded(2049), ip: '192.0.2.100' })).status).toBe(413);
    expect(await client.trial.count()).toBe(0);
    // Exactly at the cap it is read (and the extra field dropped).
    expect((await check(tv, { body: padded(2048), ip: '192.0.2.101' })).status).toBe(200);
  });
});

describe('what a check records (step 94c2)', () => {
  /** The TV row's fields a check writes. */
  async function recorded(tv: LicenceKeys): Promise<Record<string, unknown>> {
    const row = await client.trial.findUniqueOrThrow({ where: { tvIdHash: tv.tvIdHash }, select: { lastCheckAt: true, lastAppVersion: true, country: true, storeCountry: true, vpnSeenAt: true } });
    return { ...row };
  }

  /** The TV's countries, as the admin panel will list them. */
  const countries = (tv: LicenceKeys) =>
    client.tvCountry.findMany({ where: { tvIdHash: tv.tvIdHash }, orderBy: { country: 'asc' }, select: { country: true, firstSeen: true, lastSeen: true, checks: true } });

  const at = (ms: number): Date => new Date(ms);
  const seen = (country: string, first: number, last: number, checks: number) => ({ country, firstSeen: at(first), lastSeen: at(last), checks });
  const HOUR = 3_600_000;

  /** An address inside one of the committed list's ranges, built from its numbers (a dotted one outside TEST-NET can't be committed). */
  function listedV4(): string {
    const { v4 } = listedTables();
    const n = v4.starts[Math.floor(v4.starts.length / 2)]!;
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  }

  function listedV6(): string {
    const { v6 } = listedTables();
    const prefix = v6.starts[Math.floor(v6.starts.length / 2)]!;
    const groups = [48n, 32n, 16n, 0n].map((shift) => ((prefix >> shift) & 0xffffn).toString(16));
    return `${groups.join(':')}::7`;
  }

  it('writes the check, its app version and the geo header’s country, and counts the country', async () => {
    const tv = newTv();
    await check(tv, { country: 'AE' });
    expect(await recorded(tv)).toStrictEqual({ lastCheckAt: at(T0), lastAppVersion: '1.1.0', country: 'AE', storeCountry: null, vpnSeenAt: null });
    expect(await countries(tv)).toStrictEqual([seen('AE', T0, T0, 1)]);
    clock = T0 + 12 * HOUR;
    await check(tv, { country: 'AE', appVersion: '1.2.0' });
    expect(await recorded(tv)).toStrictEqual({ lastCheckAt: at(clock), lastAppVersion: '1.2.0', country: 'AE', storeCountry: null, vpnSeenAt: null });
    expect(await countries(tv)).toStrictEqual([seen('AE', T0, T0 + 12 * HOUR, 2)]);
  });

  it('refuses a new TV whose store says a country where Lablo isn’t offered (403), making no row; one known before goes on', async () => {
    const only = deps({ offer: { countries: ['US', 'EG'] } });
    const stranger = newTv();
    // (The store's country decides, not the request's.)
    const refused = await answer(checkLicence(only, request(stranger, { storeCountry: 'SA', country: 'US' })));
    expect([refused.status, refused.body, refused.cors]).toStrictEqual([403, { error: 'not_offered' }, '*']);
    expect(await client.trial.count({ where: { tvIdHash: stranger.tvIdHash } })).toBe(0);
    // A listed store country, or a TV whose store doesn't say, is taken wherever it asks from.
    for (const storeCountry of ['EG', undefined]) expect((await answer(checkLicence(only, request(newTv(), { country: 'SA', ...(storeCountry === undefined ? {} : { storeCountry }) })))).status, String(storeCountry)).toBe(200);
    // Known before the list: its checks go on.
    const known = newTv();
    expect((await answer(checkLicence(deps(), request(known, { storeCountry: 'SA' })))).status).toBe(200);
    expect((await answer(checkLicence(only, request(known, { storeCountry: 'SA' })))).status).toBe(200);
  });

  it('adds a row for another country and keeps the first; the TV’s country is the latest', async () => {
    const tv = newTv();
    const other = newTv();
    await check(tv, { country: 'AE' });
    await check(other, { country: 'EG' });
    clock = T0 + HOUR;
    await check(tv, { country: 'SA' });
    expect((await recorded(tv)).country).toBe('SA');
    clock = T0 + 2 * HOUR;
    await check(tv, { country: 'AE' });
    expect((await recorded(tv)).country).toBe('AE');
    expect(await countries(tv)).toStrictEqual([seen('AE', T0, T0 + 2 * HOUR, 2), seen('SA', T0 + HOUR, T0 + HOUR, 1)]);
    // Each TV counts its own.
    expect(await countries(other)).toStrictEqual([seen('EG', T0, T0, 1)]);
  });

  it('never guesses a country: without the geo header it writes the check, but no country', async () => {
    const without = newTv();
    const withHeader = newTv();
    await check(without);
    await check(withHeader, { country: 'AE' });
    // The same check, with and without the header.
    expect(await recorded(without)).toStrictEqual({ lastCheckAt: at(T0), lastAppVersion: '1.1.0', country: null, storeCountry: null, vpnSeenAt: null });
    expect(await countries(without)).toStrictEqual([]);
    expect(await recorded(withHeader)).toStrictEqual({ lastCheckAt: at(T0), lastAppVersion: '1.1.0', country: 'AE', storeCountry: null, vpnSeenAt: null });
    // A later check without it moves the check and keeps the country as it was.
    clock = T0 + HOUR;
    await check(withHeader, { appVersion: '1.2.0' });
    expect(await recorded(withHeader)).toStrictEqual({ lastCheckAt: at(clock), lastAppVersion: '1.2.0', country: 'AE', storeCountry: null, vpnSeenAt: null });
    expect(await countries(withHeader)).toStrictEqual([seen('AE', T0, T0, 1)]);
    // A header that isn't two capital letters is no country either.
    await check(without, { country: 'ae' });
    expect([(await recorded(without)).country, await countries(without)]).toStrictEqual([null, []]);
  });

  it('keeps the store country the request names, and keeps it when a later check names none', async () => {
    const tv = newTv();
    await check(tv, { country: 'AE', storeCountry: 'SA' });
    expect(await recorded(tv)).toMatchObject({ country: 'AE', storeCountry: 'SA' });
    clock = T0 + HOUR;
    await check(tv, { country: 'AE' });
    expect((await recorded(tv)).storeCountry).toBe('SA');
    clock = T0 + 2 * HOUR;
    await check(tv, { storeCountry: 'EG' });
    expect(await recorded(tv)).toMatchObject({ country: 'AE', storeCountry: 'EG', lastCheckAt: at(clock) });
    // The store's country is no geo country: it adds none to the list.
    expect(await countries(tv)).toStrictEqual([seen('AE', T0, T0 + HOUR, 2)]);
    // Not two capital letters: refused before anything is written.
    clock = T0 + 3 * HOUR;
    expect((await check(tv, { storeCountry: 'sa' })).status).toBe(400);
    expect(await recorded(tv)).toMatchObject({ storeCountry: 'EG', lastCheckAt: at(T0 + 2 * HOUR) });
  });

  it('dates a check from an address in the VPN and data-centre list, by IPv4, IPv6 and mapped IPv4', async () => {
    const tv = newTv();
    const v4 = listedV4();
    const v6 = listedV6();
    expect([isListedAddress(v4), isListedAddress(v6), isListedAddress('203.0.113.1'), isListedAddress('2001:db8::7')]).toStrictEqual([true, true, false, false]);
    await check(tv, { country: 'AE' });
    expect((await recorded(tv)).vpnSeenAt).toBeNull();
    clock = T0 + HOUR;
    await check(tv, { country: 'AE', ip: v4 });
    expect((await recorded(tv)).vpnSeenAt).toStrictEqual(at(T0 + HOUR));
    // A later check from another network keeps the date.
    clock = T0 + 2 * HOUR;
    await check(tv, { country: 'AE', ip: '2001:db8::7' });
    expect(await recorded(tv)).toMatchObject({ vpnSeenAt: at(T0 + HOUR), lastCheckAt: at(T0 + 2 * HOUR) });
    clock = T0 + 3 * HOUR;
    await check(tv, { country: 'AE', ip: v6 });
    expect((await recorded(tv)).vpnSeenAt).toStrictEqual(at(T0 + 3 * HOUR));
    clock = T0 + 4 * HOUR;
    await check(tv, { country: 'AE', ip: `::ffff:${v4}` });
    expect((await recorded(tv)).vpnSeenAt).toStrictEqual(at(T0 + 4 * HOUR));
    // Only the date: no column of the TV's rows holds the address.
    const rows = JSON.stringify([await trial(tv), await countries(tv)]);
    for (const address of [v4, v6, String(ipv4Number(v4))]) expect(rows).not.toContain(address);
  });

  it('deletes the TV’s countries not seen for a year at its next check, but not the one it counts, nor another TV’s', async () => {
    const tv = newTv();
    const other = newTv();
    expect(TV_COUNTRY_KEEP_MS).toBe(365 * DAY);
    await check(tv, { country: 'AE' });
    await check(other, { country: 'AE' });
    clock = T0 + HOUR;
    await check(tv, { country: 'SA' });
    clock = T0 + 2 * HOUR;
    await check(tv, { country: 'EG' });
    // A year after SA's check: AE is older, SA exactly a year old.
    clock = T0 + HOUR + TV_COUNTRY_KEEP_MS;
    await check(tv, { country: 'EG' });
    expect(await countries(tv)).toStrictEqual([seen('EG', T0 + 2 * HOUR, clock, 2), seen('SA', T0 + HOUR, T0 + HOUR, 1)]);
    expect(await countries(other)).toStrictEqual([seen('AE', T0, T0, 1)]);
    // Older than a year, but where the TV checks from now: counted, not deleted.
    clock += 1;
    await check(tv, { country: 'SA' });
    expect(await countries(tv)).toStrictEqual([seen('EG', T0 + 2 * HOUR, clock - 1, 2), seen('SA', T0 + HOUR, clock, 2)]);
    // A check without the header deletes them too.
    const sa = clock;
    clock = T0 + HOUR + 2 * TV_COUNTRY_KEEP_MS + 1;
    await check(tv);
    expect(await countries(tv)).toStrictEqual([seen('SA', T0 + HOUR, sa, 2)]);
  });

  it('records nothing for a check it refuses', async () => {
    const tv = newTv();
    await check(tv, { country: 'AE' });
    const before = [await trial(tv), await countries(tv)];
    clock = T0 + HOUR;
    expect((await check(tv, { country: 'SA', secret: newTv().secret })).status).toBe(401);
    expect((await check(tv, { country: 'SA', platform: 'browser' }, deps({ production: true }))).status).toBe(400);
    expect((await check(tv, { country: 'SA', appVersion: 'x' })).status).toBe(400);
    expect([await trial(tv), await countries(tv)]).toStrictEqual(before);
  });

  // Step 100a: Android's app sells from step 104c. Until then a production server refuses it, as it
  // refuses the desktop dev app's `browser`; a development server takes it.
  it("refuses android in production until its app sells, recording nothing, and takes it elsewhere", async () => {
    const tv = newTv();
    expect(PRODUCTION_PLATFORMS).toStrictEqual(['tizen', 'webos']);
    expect((await check(tv, { country: 'AE', platform: 'android' }, deps({ production: true }))).status).toBe(400);
    expect(await trial(tv)).toBeUndefined();
    expect((await check(tv, { country: 'AE', platform: 'tizen' }, deps({ production: true }))).status).toBe(200);
    const other = newTv();
    expect((await check(other, { country: 'AE', platform: 'android' })).status).toBe(200);
    expect(await trial(other)).toMatchObject({ platform: 'android' });
  });
});

describe('the trial', () => {
  it('counts from the first check when the lock was already on, and ends trialDays later, to the millisecond', async () => {
    const tv = newTv();
    const d = locked(T0 - 30 * DAY);
    const ends = T0 + 42 * DAY;
    expect(await state(tv, {}, d)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'trial', seats: 0, serverNow: T0, expiresAt: T0 + WEEK, trialEnds: ends });
    expect(await trial(tv)).toMatchObject({ firstSeen: new Date(T0), lockFrom: new Date(T0) });
    clock = ends - 1;
    expect(await state(tv, {}, d)).toMatchObject({ state: 'trial', trialEnds: ends, serverNow: ends - 1 });
    clock = ends;
    expect(await state(tv, {}, d)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'locked', seats: 0, serverNow: ends, expiresAt: ends + WEEK });
    clock = ends + 400 * DAY;
    expect(await state(tv, {}, d)).toMatchObject({ state: 'locked' });
    expect(await trial(tv)).toMatchObject({ firstSeen: new Date(T0), lockFrom: new Date(T0) });
  });

  it('counts from the day the lock came on for a TV seen before it (the late switch-on)', async () => {
    const tv = newTv();
    await check(tv);
    const from = T0 + 10 * DAY;
    clock = T0 + 20 * DAY;
    expect(await state(tv, {}, locked(from))).toMatchObject({ state: 'trial', trialEnds: from + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ firstSeen: new Date(T0), lockFrom: new Date(from) });
  });

  it('uses the config’s trialDays as they are today', async () => {
    const tv = newTv();
    expect(await state(tv, {}, locked(T0 - DAY, 7))).toMatchObject({ state: 'trial', trialEnds: T0 + 7 * DAY });
    clock = T0 + 8 * DAY;
    expect(await state(tv, {}, locked(T0 - DAY, 7))).toMatchObject({ state: 'locked' });
    expect(await state(tv, {}, locked(T0 - DAY, 9))).toMatchObject({ state: 'trial', trialEnds: T0 + 9 * DAY });
  });

  it('writes the lock-on date once: a later rule, or another date, never moves a trial that began', async () => {
    const tv = newTv();
    await state(tv, {}, locked(T0 - DAY));
    clock = T0 + 5 * DAY;
    expect(await state(tv, {}, locked(T0 + 3 * DAY))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await state(tv, {}, locked(T0 + 300 * DAY))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0) });
  });

  it('writes only its own row’s lock-on date', async () => {
    const [early, mine, late] = [newTv(), newTv(), newTv()];
    await check(early);
    clock = T0 + DAY;
    await check(mine);
    clock = T0 + 2 * DAY;
    await check(late);
    expect(await state(mine, {}, locked())).toMatchObject({ state: 'trial', trialEnds: T0 + 43 * DAY });
    expect(await trial(mine)).toMatchObject({ lockFrom: new Date(T0 + DAY) });
    expect(await trial(early)).toMatchObject({ lockFrom: null });
    expect(await trial(late)).toMatchObject({ lockFrom: null });
  });

  it('answers the stored lock-on date when another check wrote it first', async () => {
    const tv = newTv();
    await check(tv);
    const other = T0 + 5 * DAY;
    // Between this check's read of the row and its write, another check writes the date.
    const racing = {
      trial: client.trial,
      seat: client.seat,
      licence: client.licence,
      // The check's record (step 94c2) runs before the race.
      $executeRaw: (...args: Parameters<PrismaClient['$executeRaw']>) => client.$executeRaw(...args),
      $queryRaw: async (...args: Parameters<PrismaClient['$queryRaw']>) => {
        await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { lockFrom: new Date(other) } });
        return client.$queryRaw(...args);
      },
    } as unknown as PrismaClient;
    clock = T0 + DAY;
    expect(await state(tv, {}, { ...locked(T0 + 2 * DAY), db: () => racing })).toMatchObject({ state: 'trial', trialEnds: other + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(other) });
  });
});

describe('a TV with no trial (it said "Not now" to its ID: `trial: false`, step 78x1a)', () => {
  it('makes its row with its trial over: locked from its first check wherever a rule locks, whatever trialDays', async () => {
    const tv = newTv();
    expect(await state(tv, { trial: false }, locked(T0 - 30 * DAY))).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'locked', seats: 0, serverNow: T0, expiresAt: T0 + WEEK });
    expect(await trial(tv)).toMatchObject({ firstSeen: new Date(T0), lockFrom: new Date(T0), noTrial: true });
    clock = T0 + 400 * DAY;
    expect(await state(tv, { trial: false }, locked(T0 - 30 * DAY, 365))).toMatchObject({ state: 'locked' });
  });

  it('is exempt where no rule locks; a rule switched on later locks it from its `from`, free until then (no trial after it)', async () => {
    const tv = newTv();
    expect(await state(tv, { trial: false })).toMatchObject({ state: 'exempt' });
    expect(await state(tv, { trial: false }, deps({ policy: policy([{ id: 'off', match: {}, lock: false }]) }))).toMatchObject({ state: 'exempt' });
    expect(await trial(tv)).toMatchObject({ lockFrom: null, noTrial: true });
    // A lock that comes on in 10 days: as for any TV, free until then; then locked at once.
    const from = T0 + 10 * DAY;
    clock = T0 + 5 * DAY;
    expect(await state(tv, {}, locked(from))).toMatchObject({ state: 'trial', trialEnds: from });
    clock = from - 1;
    expect(await state(tv, {}, locked(from))).toMatchObject({ state: 'trial', trialEnds: from });
    clock = from;
    expect(await state(tv, {}, locked(from))).toMatchObject({ state: 'locked' });
    expect(await trial(tv)).toMatchObject({ firstSeen: new Date(T0), lockFrom: new Date(from), noTrial: true });
  });

  it('is licensed by a licence, as any TV', async () => {
    const tv = newTv();
    expect(await state(tv, { trial: false }, locked())).toMatchObject({ state: 'locked' });
    await licence({ tv }, 'home');
    expect(await state(tv, { trial: false }, locked())).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });

  it('counts only when the row is made: a TV seen before keeps its trial, whatever it sends later', async () => {
    const tv = newTv();
    expect(await state(tv, {}, locked())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    clock = T0 + DAY;
    expect(await state(tv, { trial: false }, locked())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), noTrial: false });
    // And the other way: a no-trial row stays so when the flag is left out.
    const none = newTv();
    await check(none, { trial: false });
    expect(await state(none, {}, locked())).toMatchObject({ state: 'locked' });
    expect(await state(none, { trial: true }, locked())).toMatchObject({ state: 'locked' });
  });

  it('gets a trial, as before, with `trial: true` or none', async () => {
    const [yes, unsaid] = [newTv(), newTv()];
    expect(await state(yes, { trial: true }, locked())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await state(unsaid, {}, locked())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(yes)).toMatchObject({ lockFrom: new Date(T0), noTrial: false });
    expect(await trial(unsaid)).toMatchObject({ noTrial: false });
  });

  it('is free before a lock’s `from`, licensed by a pass while it holds, and locked after it', async () => {
    const tv = newTv();
    clock = T0 + 5 * DAY;
    expect(await state(tv, { trial: false }, locked(T0 + 10 * DAY))).toMatchObject({ state: 'trial', trialEnds: T0 + 10 * DAY });
    await licence({ tv }, 'pass', T0 + 30 * DAY);
    expect(await state(tv, {}, locked(T0 + 10 * DAY))).toMatchObject({ state: 'licensed' });
    clock = T0 + 31 * DAY;
    expect(await state(tv, {}, locked(T0 + 10 * DAY))).toMatchObject({ state: 'locked' });
  });

  it('is made the same way by any first request that makes a row: a redeem, even of a voucher nobody has', async () => {
    const tv = newTv();
    const body = { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', trial: false, code: '7K3M9QZT2W4X' };
    const sent = new Request('http://localhost:3100/v1/licence/redeem', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect((await redeemLicence(locked(), sent)).status).toBe(404);
    expect(await trial(tv)).toMatchObject({ firstSeen: new Date(T0), lockFrom: null, noTrial: true });
    expect(await state(tv, {}, locked())).toMatchObject({ state: 'locked' });
  });

  it('refuses a `trial` that isn’t true or false (400), writing nothing', async () => {
    const tv = newTv();
    const got = await check(tv, { body: { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', trial: 'no' } }, locked());
    expect(got.status).toBe(400);
    expect(await trial(tv)).toBeUndefined();
  });
});

describe('the rule for a check', () => {
  const from = T0 - DAY;
  const rules: Rule[] = [
    { id: 'tizen-ae', match: { platform: 'tizen', countries: ['AE', 'SA'] }, lock: true, from },
    { id: 'new-webos', match: { platform: 'webos', versions: { min: '1.2.0' } }, lock: true, from },
    { id: 'us-off', match: { countries: ['US'] }, lock: false },
    { id: 'us-never', match: { countries: ['US'] }, lock: true, from },
  ];
  const d = (): LicenceDeps => deps({ policy: policy(rules) });

  it('is matched on the request’s platform and version and the geo header’s country', async () => {
    const cases: [Options, string][] = [
      [{ platform: 'tizen', country: 'AE' }, 'trial'],
      [{ platform: 'tizen', country: 'SA' }, 'trial'],
      [{ platform: 'tizen', country: 'QA' }, 'exempt'],
      [{ platform: 'tizen' }, 'exempt'],
      [{ platform: 'tizen', country: 'ae' }, 'exempt'],
      [{ platform: 'webos', country: 'AE' }, 'exempt'],
      [{ platform: 'webos', appVersion: '1.2.0' }, 'trial'],
      [{ platform: 'webos', appVersion: '1.10.0', country: 'AE' }, 'trial'],
      [{ platform: 'webos', appVersion: '1.1.9' }, 'exempt'],
    ];
    for (const [options, expected] of cases) {
      expect((await state(newTv(), options, d())).state, JSON.stringify(options)).toBe(expected);
    }
  });

  it('is the first that matches: a rule that switches the lock off sits above one that would lock', async () => {
    const tv = newTv();
    expect(await state(tv, { platform: 'tizen', country: 'US' }, d())).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 0, serverNow: T0, expiresAt: T0 + WEEK });
    expect(await trial(tv)).toMatchObject({ lockFrom: null });
  });

  it('is matched with the trial’s own country once its trial began (step 78x3): a check from a country with the lock off stays in the trial, then locks', async () => {
    const tv = newTv();
    expect(await state(tv, { platform: 'tizen', country: 'AE' }, d())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: 'AE' });
    clock = T0 + 10 * DAY;
    // QA matches no rule, US's rule keeps the lock off, and a request with no country matches neither.
    for (const options of [{ country: 'QA' }, { country: 'US' }, {}]) {
      const got = await state(tv, { platform: 'tizen', ...options }, d());
      expect(got, JSON.stringify(options)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'trial', seats: 0, serverNow: clock, expiresAt: clock + WEEK, trialEnds: T0 + 42 * DAY });
    }
    clock = T0 + 42 * DAY;
    for (const country of ['QA', 'US', 'SA', 'AE']) {
      expect(await state(tv, { platform: 'tizen', country }, d()), country).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'locked', seats: 0, serverNow: clock, expiresAt: clock + WEEK });
    }
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: 'AE' });
  });

  it('still follows Omar’s switch-off (decision 3): its platform, its version, the trial’s own country, or no policy gives exempt, and the same trial counts on when a lock is back', async () => {
    const tv = newTv();
    await state(tv, { platform: 'tizen', country: 'AE' }, d());
    clock = T0 + 10 * DAY;
    const above = (rule: Rule): LicenceDeps => deps({ policy: policy([rule, ...rules]) });
    const cases: [string, LicenceDeps, Options][] = [
      ['its platform', above({ id: 'tizen-off', match: { platform: 'tizen' }, lock: false }), { platform: 'tizen', country: 'QA' }],
      ['its version', above({ id: 'old-off', match: { versions: { max: '1.1.0' } }, lock: false }), { platform: 'tizen', country: 'QA' }],
      ['the trial’s country', above({ id: 'ae-off', match: { countries: ['AE'] }, lock: false }), { platform: 'tizen', country: 'QA' }],
      // SA still locks, but this trial began in AE, which no rule locks now.
      ['the trial’s country, dropped from its rule', deps({ policy: policy([{ ...rules[0]!, match: { platform: 'tizen', countries: ['SA'] } }, ...rules.slice(1)]) }), { platform: 'tizen', country: 'SA' }],
      ['no rule', deps({ policy: policy([]) }), { platform: 'tizen', country: 'AE' }],
      ['no policy', deps(), { platform: 'tizen', country: 'AE' }],
    ];
    for (const [why, switched, options] of cases) {
      expect(await state(tv, options, switched), why).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 0, serverNow: clock, expiresAt: clock + WEEK });
    }
    // Another country's switch-off isn't this trial's, nor is another version's.
    expect(await state(tv, { platform: 'tizen', country: 'QA' }, above({ id: 'qa-off', match: { countries: ['QA'] }, lock: false }))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await state(tv, { platform: 'tizen', country: 'QA' }, above({ id: 'old-off', match: { versions: { max: '1.0.9' } }, lock: false }))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await state(tv, { platform: 'tizen', country: 'QA' }, d())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: 'AE' });
  });

  it('leaves a licence alone: licensed from any country; after a pass ends, the trial’s country decides', async () => {
    const tv = newTv();
    await state(tv, { platform: 'tizen', country: 'AE' }, d());
    const until = T0 + 100 * DAY;
    await licence({ tv }, 'pass', until);
    clock = T0 + 50 * DAY;
    for (const country of ['AE', 'QA', 'US']) {
      expect(await state(tv, { platform: 'tizen', country }, d()), country).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until } });
    }
    clock = until;
    expect(await state(tv, { platform: 'tizen', country: 'US' }, d())).toMatchObject({ state: 'locked' });
    // A TV whose trial never began (US keeps the lock off) is exempt there, as before.
    expect(await state(newTv(), { platform: 'tizen', country: 'US' }, d())).toMatchObject({ state: 'exempt' });
  });

  it('writes the trial’s country once, with the lock-on date, at the first check under a rule that locks: the other way too, a TV first seen where the lock is off', async () => {
    const tv = newTv();
    expect((await state(tv, { platform: 'tizen', country: 'QA' }, d())).state).toBe('exempt');
    expect(await trial(tv)).toMatchObject({ lockFrom: null, lockCountry: null });
    clock = T0 + DAY;
    // The date counts from its first check (the lock was on by then); the country is this check's.
    expect(await state(tv, { platform: 'tizen', country: 'SA' }, d())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: 'SA' });
    clock = T0 + 2 * DAY;
    expect(await state(tv, { platform: 'tizen', country: 'AE' }, d())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await state(tv, { platform: 'tizen', country: 'QA' }, d())).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: 'SA' });
  });

  it('matches a trial that began with no known country with none, as at its start: only rules naming no country reach it', async () => {
    const usOff: Rule[] = [{ id: 'us-off', match: { countries: ['US'] }, lock: false }, lockAll(from)];
    const tv = newTv();
    expect(await state(tv, {}, deps({ policy: policy(usOff) }))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: null });
    clock = T0 + DAY;
    expect(await state(tv, { country: 'US' }, deps({ policy: policy(usOff) }))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    expect(await state(tv, { country: 'US' }, deps({ policy: policy([{ id: 'webos-off', match: { platform: 'webos' }, lock: false }, ...usOff]) }))).toMatchObject({ state: 'exempt' });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(T0), lockCountry: null });
  });

  it('keeps the country another check wrote with the date first, even none', async () => {
    const tv = newTv();
    await check(tv, { platform: 'tizen', country: 'QA' }, d());
    const other = T0 + 5 * DAY;
    // Between this check's read of the row and its write, a check with no country writes the date.
    const racing = {
      trial: client.trial,
      seat: client.seat,
      licence: client.licence,
      // The check's record (step 94c2) runs before the race.
      $executeRaw: (...args: Parameters<PrismaClient['$executeRaw']>) => client.$executeRaw(...args),
      $queryRaw: async (...args: Parameters<PrismaClient['$queryRaw']>) => {
        await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { lockFrom: new Date(other) } });
        return client.$queryRaw(...args);
      },
    } as unknown as PrismaClient;
    clock = T0 + DAY;
    expect(await state(tv, { platform: 'tizen', country: 'AE' }, { ...d(), db: () => racing })).toMatchObject({ state: 'trial', trialEnds: other + 42 * DAY });
    expect(await trial(tv)).toMatchObject({ lockFrom: new Date(other), lockCountry: null });
  });

  it('is written by a lock voucher’s redeem with the first date, and never moved by one', async () => {
    const code = '7K3M9QZT2W4X';
    await client.voucher.create({ data: { codeHash: voucherHash(code), kind: 'lock', maxUses: 2 } });
    const redeem = async (tv: LicenceKeys, country: string): Promise<LicenceTokenDoc> => {
      const body = { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', code };
      const headers = { 'x-forwarded-for': '203.0.113.1', 'content-type': 'application/json', 'x-vercel-ip-country': country };
      return tokenDoc(await answer(redeemLicence(d(), new Request('http://localhost:3100/v1/licence/redeem', { method: 'POST', headers, body: JSON.stringify(body) }))));
    };
    const ended = new Date(T0 - LOCK_VOUCHER_BACK_MS);
    const fresh = newTv();
    expect(await redeem(fresh, 'SA')).toMatchObject({ state: 'locked' });
    expect(await trial(fresh)).toMatchObject({ lockFrom: ended, lockCountry: 'SA' });
    expect(await state(fresh, { platform: 'tizen', country: 'QA' }, d())).toMatchObject({ state: 'locked' });
    const began = newTv();
    await state(began, { platform: 'tizen', country: 'AE' }, d());
    expect(await redeem(began, 'QA')).toMatchObject({ state: 'locked' });
    expect(await trial(began)).toMatchObject({ lockFrom: ended, lockCountry: 'AE' });
  });

  it('uses the request’s platform, not the row’s: a TV first seen as webos is matched as what it says now', async () => {
    const tv = newTv();
    expect((await state(tv, { platform: 'webos', country: 'AE' }, d())).state).toBe('exempt');
    expect((await state(tv, { platform: 'tizen', country: 'AE' }, d())).state).toBe('trial');
    expect(await trial(tv)).toMatchObject({ platform: 'webos' });
  });
});

describe('a licence', () => {
  it('counts when it is a Home or a One (an upgrade beside a One is a Home), or a pass whose end is after now', () => {
    const now = T0;
    const pass = (from: number, until: number) => ({ kind: 'pass', createdAt: new Date(from), until: new Date(until) });
    const forGood = (kind: string) => ({ kind, createdAt: new Date(now - DAY), until: null });
    const [home, one, upgrade] = [forGood('home'), forGood('one'), forGood('upgrade')];
    expect(countingLicence([], now)).toBeNull();
    expect(countingLicence([home], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([one], now)).toStrictEqual({ kind: 'one' });
    // An upgrade counts only beside a One.
    expect(countingLicence([upgrade], now)).toBeNull();
    expect(countingLicence([upgrade, one], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([pass(now - DAY, now + 1)], now)).toStrictEqual({ kind: 'pass', until: now + 1 });
    expect(countingLicence([pass(now - YEAR, now)], now)).toBeNull();
    expect(countingLicence([pass(now - YEAR - DAY, now - DAY)], now)).toBeNull();
    // A Home beats a One and any pass, and a One any pass, wherever they are in the rows.
    expect(countingLicence([pass(now - DAY, now + DAY), home], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([home, pass(now - DAY, now + DAY)], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([pass(now - 2 * YEAR, now - DAY), home, pass(now - 2 * YEAR, now - 2 * DAY)], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([one, home], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([home, one], now)).toStrictEqual({ kind: 'home' });
    expect(countingLicence([pass(now - DAY, now + DAY), one], now)).toStrictEqual({ kind: 'one' });
    expect(countingLicence([one, pass(now - DAY, now + DAY)], now)).toStrictEqual({ kind: 'one' });
    // A kind this server doesn't know counts by its dates, or not at all without an end: `lifetime`
    // too, Home's old name (migration 20261210120000 renamed its rows).
    expect(countingLicence([{ kind: 'reviewer', createdAt: new Date(now - DAY), until: new Date(now + DAY) }], now)).toStrictEqual({ kind: 'pass', until: now + DAY });
    expect(countingLicence([{ kind: 'reviewer', createdAt: new Date(now - DAY), until: null }], now)).toBeNull();
    expect(countingLicence([forGood('lifetime')], now)).toBeNull();
  });

  it('of several passes stacks them in the order they were given: each starts at the later of its own start and the last end (step 71c1)', () => {
    const now = T0;
    const pass = (from: number, until: number) => ({ kind: 'pass', createdAt: new Date(from), until: new Date(until) });
    // Bought 10 and 5 days ago: the second year starts where the first ends, in either row order.
    const first = pass(now - 10 * DAY, now - 10 * DAY + YEAR);
    const second = pass(now - 5 * DAY, now - 5 * DAY + YEAR);
    expect(countingLicence([first, second], now)).toStrictEqual({ kind: 'pass', until: now - 10 * DAY + 2 * YEAR });
    expect(countingLicence([second, first], now)).toStrictEqual({ kind: 'pass', until: now - 10 * DAY + 2 * YEAR });
    // Three, the middle one given while the first still ran.
    const third = pass(now - 3 * DAY, now - 3 * DAY + YEAR);
    expect(countingLicence([third, first, second], now)).toStrictEqual({ kind: 'pass', until: now - 10 * DAY + 3 * YEAR });
    // A pass given after the last one ended starts on its own day.
    const lapsed = pass(now - 400 * DAY, now - 400 * DAY + YEAR);
    const fresh = pass(now - 10 * DAY, now - 10 * DAY + YEAR);
    expect(countingLicence([fresh, lapsed], now)).toStrictEqual({ kind: 'pass', until: now - 10 * DAY + YEAR });
    // Two that both ended stay ended, even stacked.
    expect(countingLicence([pass(now - 3 * YEAR, now - 2 * YEAR), pass(now - 3 * YEAR, now - 2 * YEAR)], now)).toBeNull();
    // Given at the same moment: two years from it.
    expect(countingLicence([pass(now - DAY, now - DAY + YEAR), pass(now - DAY, now - DAY + YEAR)], now)).toStrictEqual({ kind: 'pass', until: now - DAY + 2 * YEAR });
    // A row whose end comes before its start adds nothing, wherever it sorts.
    expect(countingLicence([pass(now, now - DAY)], now)).toBeNull();
    expect(countingLicence([pass(now - DAY, now + DAY), pass(now, now - DAY)], now)).toStrictEqual({ kind: 'pass', until: now + DAY });
    expect(countingLicence([pass(now - 2 * DAY, now - 3 * DAY), pass(now - DAY, now + DAY)], now)).toStrictEqual({ kind: 'pass', until: now + DAY });
    // Rows of the same start add their lengths, in either order.
    expect(countingLicence([pass(now - DAY, now + 9 * DAY), pass(now - DAY, now + DAY)], now)).toStrictEqual({ kind: 'pass', until: now + 11 * DAY });
    expect(countingLicence([pass(now - DAY, now + DAY), pass(now - DAY, now + 9 * DAY)], now)).toStrictEqual({ kind: 'pass', until: now + 11 * DAY });
  });

  it('of the TV’s own makes it licensed, past the trial’s end and where the lock is off', async () => {
    const tv = newTv();
    const d = locked();
    await check(tv, {}, d);
    await licence({ tv }, 'home');
    clock = T0 + 100 * DAY;
    // A store's licence carries its copy of the contract (`receipt`, legal run Task 10 step 3).
    expect(await state(tv, {}, d)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'licensed', seats: 0, serverNow: clock, expiresAt: clock + WEEK, licence: { kind: 'home' }, receipt: expect.stringMatching(/^[1-9][0-9]*\.[A-Za-z0-9_-]{43}$/) });
    // No policy at all: still licensed, so a voucher's answer shows it worked.
    expect(await state(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    // A One of its own too, years later.
    const other = newTv();
    await check(other, {}, d);
    await licence({ tv: other }, 'one');
    clock += 3 * YEAR;
    expect(await state(other, {}, d)).toStrictEqual({ v: 1, tvIdHash: other.tvIdHash, state: 'licensed', seats: 0, serverNow: clock, expiresAt: clock + WEEK, licence: { kind: 'one' }, receipt: expect.stringMatching(/^[1-9][0-9]*\.[A-Za-z0-9_-]{43}$/) });
  });

  it('that is a pass holds until its end, then the TV is back to its trial or locked', async () => {
    const tv = newTv();
    const d = locked();
    await check(tv, {}, d);
    const until = T0 + 365 * DAY;
    await licence({ tv }, 'pass', until);
    clock = T0 + 50 * DAY;
    expect(await state(tv, {}, d)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'licensed', seats: 0, serverNow: clock, expiresAt: clock + WEEK, licence: { kind: 'pass', until } });
    clock = until;
    expect(await state(tv, {}, d)).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'locked', seats: 0, serverNow: until, expiresAt: until + WEEK });
    // A pass that ended inside the trial leaves the trial.
    const young = newTv();
    await check(young, {}, d);
    await licence({ tv: young }, 'pass', clock - DAY);
    expect(await state(young, {}, d)).toMatchObject({ state: 'trial', trialEnds: clock + 42 * DAY });
  });

  it('that was refunded no longer counts', async () => {
    const tv = newTv();
    const d = locked();
    await check(tv, {}, d);
    await licence({ tv }, 'home', null, T0 + DAY);
    await licence({ tv }, 'one', null, T0 + DAY);
    await licence({ tv }, 'pass', T0 + 365 * DAY, T0 + DAY);
    clock = T0 + 2 * DAY;
    expect(await state(tv, {}, d)).toMatchObject({ state: 'trial' });
    clock = T0 + 50 * DAY;
    expect(await state(tv, {}, d)).toMatchObject({ state: 'locked' });
    // One that wasn't refunded, beside them.
    await licence({ tv }, 'pass', T0 + 60 * DAY);
    expect(await state(tv, {}, d)).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + 60 * DAY } });
  });

  it('of an owner adds up whatever the date, so a reminder sees a stack past its end, while the token counts it as none (step 87a1)', async () => {
    const pass = (from: number, until: number) => ({ kind: 'pass', createdAt: new Date(from), until: new Date(until) });
    expect(stackedLicence([])).toBeNull();
    expect(stackedLicence([pass(T0 - 3 * YEAR, T0 - 2 * YEAR)])).toStrictEqual({ kind: 'pass', until: T0 - 2 * YEAR });
    expect(stackedLicence([{ kind: 'reviewer', createdAt: new Date(T0), until: null }])).toBeNull();
    expect(licenceAt({ kind: 'pass', until: T0 }, T0)).toBeNull();
    expect(licenceAt({ kind: 'pass', until: T0 + 1 }, T0)).toStrictEqual({ kind: 'pass', until: T0 + 1 });
    expect(licenceAt({ kind: 'home' }, T0 + 100 * YEAR)).toStrictEqual({ kind: 'home' });
    expect(licenceAt({ kind: 'one' }, T0 + 100 * YEAR)).toStrictEqual({ kind: 'one' });
    expect(licenceAt(null, T0)).toBeNull();

    const tv = newTv();
    const d = locked();
    await check(tv, {}, d);
    const home = await household();
    await seat(tv, home);
    // Two passes a day apart, and a third refunded: two years from the first.
    await licence({ householdId: home }, 'pass', T0 + YEAR);
    clock = T0 + DAY;
    await licence({ householdId: home }, 'pass', T0 + DAY + YEAR);
    await licence({ householdId: home }, 'pass', T0 + DAY + YEAR, T0 + 2 * DAY);
    const end = T0 + 2 * YEAR;
    expect(await ownerLicence(client, [{ householdId: home }])).toStrictEqual({ kind: 'pass', until: end });
    expect(await state(tv, {}, d)).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: end } });
    // Past the end: the owner's stack still says when it ended; the TV's token says none.
    clock = end + 40 * DAY;
    expect(await ownerLicence(client, [{ householdId: home }])).toStrictEqual({ kind: 'pass', until: end });
    expect(await state(tv, {}, d)).toMatchObject({ state: 'locked' });
    // The TV's own rows are another owner's: it has none. Nor has an owner whose only pass was refunded.
    expect(await ownerLicence(client, [{ tvIdHash: tv.tvIdHash }])).toBeNull();
    const refunded = await household();
    await licence({ householdId: refunded }, 'pass', clock + YEAR, clock);
    expect(await ownerLicence(client, [{ householdId: refunded }])).toBeNull();
    // A stack that ended before today's real date too: still its end.
    const lapsed = await household();
    clock = T0 - 2 * YEAR;
    await licence({ householdId: lapsed }, 'pass', T0 - YEAR);
    expect(await ownerLicence(client, [{ householdId: lapsed }])).toStrictEqual({ kind: 'pass', until: T0 - YEAR });
    // A One, and a Home, hold at any date: a One beats the passes, a Home beats both.
    await licence({ tv }, 'one');
    expect(await ownerLicence(client, [{ tvIdHash: tv.tvIdHash }])).toStrictEqual({ kind: 'one' });
    expect(await ownerLicence(client, [{ tvIdHash: tv.tvIdHash }, { householdId: home }])).toStrictEqual({ kind: 'one' });
    await licence({ householdId: home }, 'home');
    expect(await ownerLicence(client, [{ householdId: home }])).toStrictEqual({ kind: 'home' });
    expect(await ownerLicence(client, [{ tvIdHash: tv.tvIdHash }, { householdId: home }])).toStrictEqual({ kind: 'home' });
  });

  it('of another TV, or of a household the TV has no seat in, changes nothing', async () => {
    const tv = newTv();
    const other = newTv();
    const d = locked();
    await check(tv, {}, d);
    await check(other, {}, d);
    await licence({ tv: other }, 'home');
    await licence({ householdId: await household() }, 'home');
    expect(await state(tv, {}, d)).toMatchObject({ state: 'trial', seats: 0 });
    expect(await state(other, {}, d)).toMatchObject({ state: 'licensed' });
  });
});

describe('a TV with a seat', () => {
  it('is licensed by its household’s licence, and its token counts the household’s seats', async () => {
    const d = locked();
    const [one, two, three] = [newTv(), newTv(), newTv()];
    for (const tv of [one, two, three]) await check(tv, {}, d);
    const home = await household();
    const elsewhere = await household();
    await seat(one, home);
    await seat(two, home);
    await seat(three, elsewhere);
    clock = T0 + 50 * DAY;
    expect(await state(one, {}, d)).toStrictEqual({ v: 1, tvIdHash: one.tvIdHash, state: 'locked', seats: 2, serverNow: clock, expiresAt: clock + WEEK });
    await licence({ householdId: home }, 'pass', T0 + 365 * DAY);
    expect(await state(one, {}, d)).toStrictEqual({
      v: 1,
      tvIdHash: one.tvIdHash,
      state: 'licensed',
      seats: 2,
      serverNow: clock,
      expiresAt: clock + WEEK,
      licence: { kind: 'pass', until: T0 + 365 * DAY },
      codeLicence: { kind: 'pass', until: T0 + 365 * DAY },
    });
    expect(await state(two, {}, d)).toMatchObject({ state: 'licensed', seats: 2 });
    expect(await state(three, {}, d)).toStrictEqual({ v: 1, tvIdHash: three.tvIdHash, state: 'locked', seats: 1, serverNow: clock, expiresAt: clock + WEEK });
  });

  it('counts its own licence beside the household’s: their passes stack (step 71c1), a Home beats them', async () => {
    const d = locked();
    const tv = newTv();
    await check(tv, {}, d);
    const home = await household();
    await seat(tv, home);
    await licence({ householdId: home }, 'pass', T0 + 30 * DAY);
    await licence({ tv }, 'pass', T0 + 90 * DAY);
    expect(await state(tv, {}, d)).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + 120 * DAY }, seats: 1 });
    await licence({ householdId: home }, 'home');
    expect(await state(tv, {}, d)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
  });

  it('moves its seat’s last-seen time at each check, and no other seat’s', async () => {
    const [one, two] = [newTv(), newTv()];
    await check(one);
    await check(two);
    const home = await household();
    await seat(one, home);
    await seat(two, home);
    clock = T0 + 3 * DAY;
    await check(one);
    const seats = await client.seat.findMany({ orderBy: { seenAt: 'asc' } });
    expect(seats.map((row) => [row.tvIdHash, row.addedAt, row.seenAt])).toStrictEqual([
      [two.tvIdHash, new Date(T0), new Date(T0)],
      [one.tvIdHash, new Date(T0), new Date(clock)],
    ]);
  });

  it('never gets a token with more seats than the protocol takes, even if the table held more', async () => {
    const home = await household();
    const tvs = Array.from({ length: 6 }, () => newTv());
    for (const tv of tvs) {
      await check(tv);
      await seat(tv, home);
    }
    expect(await client.seat.count()).toBe(6);
    expect(await state(tvs[0]!)).toMatchObject({ state: 'exempt', seats: 5 });
  });
});

describe('the rate limits', () => {
  const refused = { status: 429, body: { error: 'rate_limited' }, ...TV_ANSWER, type: 'application/json' };

  it('refuse the 121st check from one address in 10 minutes, with Retry-After', async () => {
    expect(LICENCE_LIMITS).toStrictEqual({
      check: { scope: 'licence-check', rule: { limit: 120, windowMs: 600_000 } },
      register: { scope: 'licence-register', rule: { limit: 100, windowMs: 86_400_000 } },
      // Step 71b2's routes (licence-household.web.test.ts).
      redeem: { scope: 'licence-redeem', rule: { limit: 10, windowMs: 3_600_000 } },
      household: { scope: 'licence-household', rule: { limit: 30, windowMs: 600_000 } },
      code: { scope: 'licence-code-new', rule: { limit: 30, windowMs: 86_400_000 } },
      seats: { scope: 'licence-seats', rule: { limit: 60, windowMs: 600_000 } },
      // Step 71c1's purchase (licence-purchase.web.test.ts).
      purchase: { scope: 'licence-purchase', rule: { limit: 20, windowMs: 600_000 } },
      // Step 76a1's Samsung CheckValues (licence-samsung.web.test.ts).
      store: { scope: 'licence-store', rule: { limit: 60, windowMs: 600_000 } },
      // Asking for the money back (after-payment.web.test.ts).
      refund: { scope: 'licence-refund', rule: { limit: 10, windowMs: 3_600_000 } },
    });
    const tv = newTv();
    for (let i = 0; i < 119; i++) expect((await check(tv)).status, `check ${i}`).toBe(200);
    clock = T0 + 60_000;
    expect((await check(tv)).status).toBe(200);
    expect(await check(tv)).toStrictEqual({ ...refused, retryAfter: '540' });
    // Another address has its own count; the window passes.
    expect((await check(tv, { ip: '203.0.113.2' })).status).toBe(200);
    clock = T0 + 600_001;
    expect((await check(tv)).status).toBe(200);
  });

  it('count a refused request before anything else is looked at', async () => {
    const tv = newTv();
    for (let i = 0; i < 120; i++) await check(tv, { body: 'x' });
    expect((await check(tv)).status).toBe(429);
    expect(await client.trial.count()).toBe(0);
  });

  it('refuse the 101st new TV from one address in a day, while the TVs it knows go on checking', async () => {
    const known = newTv();
    await check(known);
    for (let i = 0; i < 99; i++) {
      // Spread over the day, so the checks' own limit is never met.
      clock = T0 + i * 600_000;
      expect((await check(newTv())).status, `new TV ${i}`).toBe(200);
    }
    clock = T0 + 100 * 600_000;
    const late = newTv();
    expect(await check(late)).toStrictEqual({ ...refused, retryAfter: String(86_400 - 100 * 600) });
    expect(await trial(late)).toBeUndefined();
    expect(await client.trial.count()).toBe(100);
    // A refused new TV counted as a check, not as a new TV; a known TV, and a TV at another address, go on.
    expect((await check(known)).status).toBe(200);
    expect((await check(late, { ip: '203.0.113.2' })).status).toBe(200);
    // A day after the first, one more may register here.
    clock = T0 + DAY + 1;
    expect((await check(newTv())).status).toBe(200);
  });

  it('key on an HMAC of the address, never the address: a new TV counts twice, a known one once', async () => {
    const keys: string[] = [];
    const spy: LicenceDeps['limiter'] = { limit: (key, rule) => (keys.push(key), limiter.limit(key, rule)), ping: () => Promise.resolve() };
    const tv = newTv();
    await check(tv, { ip: '203.0.113.77' }, deps({ limiter: spy }));
    await check(tv, { ip: '203.0.113.77' }, deps({ limiter: spy }));
    // Another secret for a known tvId never reaches the new TVs' limit.
    await check(tv, { ip: '203.0.113.77', secret: newTv().secret }, deps({ limiter: spy }));
    const secret = 'r'.repeat(32);
    const checked = rateKey('licence-check', '203.0.113.77', secret);
    expect(keys).toStrictEqual([checked, rateKey('licence-register', '203.0.113.77', secret), checked, checked]);
    expect(keys.join()).not.toContain('203.0.113');
  });
});

describe('the route', () => {
  const saved = process.env.DATABASE_URL;

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetLiveConfig();
    resetServices();
    resetLicenceSetup();
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    resetServices();
    resetLicenceSetup();
  });

  it('answers the preflight with POST and the content type’s header', () => {
    const response = checkRouteModule.OPTIONS();
    expect([
      response.status,
      response.headers.get('access-control-allow-origin'),
      response.headers.get('access-control-allow-methods'),
      response.headers.get('access-control-allow-headers'),
    ]).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
  });

  /**
   * "The server keeps only hashes" (ADR-016 §A): a check through the route. Every row of every
   * table and every log line is then searched for the TV's id and secret, as text, as hex and
   * inside any base64 run (`leaks`).
   */
  it('checks through the process’s services, its clock and the dev key, keeping only hashes', async () => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const tv = newTv();
    const hex = (value: string): string => Buffer.from(value, 'base64url').toString('hex');
    const needles = [tv.tvId, tv.secret, hex(tv.tvId), hex(tv.secret), hex(tv.tvId).toUpperCase(), hex(tv.secret).toUpperCase()];

    async function held(): Promise<string> {
      const parts: string[] = [...logged];
      const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
      expect(tables.rows.map((row) => row.tablename)).toEqual(expect.arrayContaining(['Trial', 'Household', 'Seat', 'Licence', 'Voucher']));
      for (const { tablename } of tables.rows) {
        const rows = await raw.query<{ j: unknown }>(`SELECT row_to_json(t) AS j FROM "${tablename}" t`);
        parts.push(JSON.stringify(rows.rows));
      }
      return parts.join('\n');
    }

    const limits = vi.spyOn(services().limiter, 'limit');
    const started = Date.now();
    const doc = tokenDoc(await answer(checkRouteModule.POST(request(tv, { platform: 'tizen', country: 'AE' }))), DEV_PUBLIC_KEY);
    const ended = Date.now();
    // Today's bundled config has no licence policy (step 72 adds it).
    expect(doc).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 0, serverNow: doc.serverNow, expiresAt: doc.serverNow + WEEK });
    expect([doc.serverNow >= started, doc.serverNow <= ended]).toStrictEqual([true, true]);
    expect(((await trial(tv))!.firstSeen as Date).getTime()).toBe(doc.serverNow);
    const secret = services().rateSecret;
    expect(limits.mock.calls.map((c) => c[0])).toStrictEqual([rateKey('licence-check', '203.0.113.1', secret), rateKey('licence-register', '203.0.113.1', secret)]);

    // A seat and a licence beside the row, so the search reads those tables' rows too.
    const home = await household();
    await seat(tv, home, started);
    await licence({ householdId: home }, 'home');
    expect(tokenDoc(await answer(checkRouteModule.POST(request(tv))), DEV_PUBLIC_KEY)).toMatchObject({ state: 'licensed', seats: 1, licence: { kind: 'home' } });
    expect((await answer(checkRouteModule.POST(request(tv, { secret: newTv().secret })))).status).toBe(401);

    const after = await held();
    // The search sees the rows: it finds what they do hold, and would find the id or the secret.
    expect(after).toContain(tv.tvIdHash);
    expect(after).toContain(tokenHash(tv.secret)!);
    expect(after).toContain(home);
    expect(leaks(`${after}\n${hex(tv.secret)}`, needles)).toStrictEqual([hex(tv.secret)]);
    expect(leaks(`${after}\n${Buffer.from(tv.tvId).toString('base64')}`, needles)).toStrictEqual([tv.tvId]);
    expect(leaks(after, needles)).toStrictEqual([]);
    expect(logged).toStrictEqual([]);
  });

  it('answers 503 with CORS when the database is missing, logging only the error’s kind', async () => {
    const tv = newTv();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    expect(await answer(checkRouteModule.POST(request(tv)))).toStrictEqual({ status: 503, body: { error: 'unavailable' }, ...TV_ANSWER, type: 'application/json', retryAfter: null });
    expect(errors.mock.calls).toStrictEqual([['live config: read failed (Error)'], ['licence: check failed (Error)']]);
  });

  it('answers 503 for a failing service too, naming the call; a refused setup’s reason is logged, since it names no value', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = (): LicenceDeps => {
      throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:6379'), { code: 'ECONNREFUSED' });
    };
    expect(await answer(licenceRoute('redeem', () => Promise.resolve(new Response('{}')), failing))).toMatchObject({ status: 503, body: { error: 'unavailable' }, ...TV_ANSWER });
    const refusing = (): LicenceDeps => {
      throw new LicenceSetupError('on Vercel the licence needs LABLO_LICENCE_KEY (RELAY step 34)');
    };
    expect(await answer(licenceRoute('check', () => Promise.resolve(new Response('{}')), refusing))).toMatchObject({ status: 503, body: { error: 'unavailable' }, ...TV_ANSWER });
    // A failure inside the operation, after the deps were made.
    const broken = (): Promise<Response> => Promise.reject(new TypeError('boom at 10.0.0.5'));
    expect(await answer(licenceRoute('check', broken, () => deps()))).toMatchObject({ status: 503 });
    expect(errors.mock.calls).toStrictEqual([
      ['licence: redeem failed (ECONNREFUSED)'],
      ['licence: check failed (LicenceSetupError: on Vercel the licence needs LABLO_LICENCE_KEY (RELAY step 34))'],
      ['licence: check failed (TypeError)'],
    ]);
    // An operation that answers is passed through as it is.
    const fine = await licenceRoute('check', () => Promise.resolve(new Response('ok', { status: 201 })), () => deps());
    expect([fine.status, await fine.text()]).toStrictEqual([201, 'ok']);
  });

  it('refuses to sign on Vercel without the key: 503, and the log says why', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const vercel = process.env.VERCEL;
    // The services are made first (their memory fakes), then Vercel is "on" for the licence's own setup.
    services();
    process.env.VERCEL = '1';
    try {
      expect((await answer(checkRouteModule.POST(request(newTv())))).status).toBe(503);
    } finally {
      if (vercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = vercel;
    }
    expect(errors.mock.calls).toStrictEqual([['licence: check failed (LicenceSetupError: on Vercel the licence needs LABLO_LICENCE_KEY (RELAY step 34))']]);
    expect(await client.trial.count()).toBe(0);
  });
});
