import { createHash, randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, signKeyPairFromSeed, toBase64Url, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as paymentRouteModule from '../src/app/v1/licence/payment/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, joinHousehold, LICENCE_LIMITS, licenceRoute, PAYMENT_START_MS, paymentwallPingback, startPayment } from '../src/server/licence';
import { resetLicenceSetup } from '../src/server/licence-setup';
import { resetLiveConfig } from '../src/server/live-config';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
import { AGREED_NOW } from './web-db';

/**
 * The payment start (decision 20, RELAY step 90b1, Omar's Q1), against a real Postgres: a TV seated
 * in its household says it is about to pay at Paymentwall (LG's form, or "Buy on your phone"'s QR),
 * whose pingback names only the household; the licence that pingback writes covers that TV
 * (`coveredTvIdHash`) while the start is under `PAYMENT_START_MS` old. The pingbacks here sell a
 * One, so each test also reads every TV's token: the TV a One covers is licensed, the others keep
 * their trial. The rest of what a One licenses is licence-cover.web.test.ts's.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const DAY = 86_400_000;
const MINUTE = 60_000;
let clock: number;
let limiter: MemoryRateLimiter;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(5));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-90b1';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-90b1', secretKey: SECRET };

const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: () => SETUP, ...changes };
}

type Rule = LicencePolicy['rules'][number];
/** Every TV locks after a 42-day trial that began the day before T0: a TV no licence covers is in its trial. */
const locking = (): LicenceDeps => deps({ policy: { rules: [{ id: 'all', match: {}, lock: true, from: T0 - DAY } satisfies Rule], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] } });

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));
const APP = { platform: 'webos', appVersion: '1.1.0' };

let addresses = 0;
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `203.0.113.${addresses % 250}`, 'content-type': 'application/json' };
  return new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

interface Answer {
  readonly status: number;
  readonly body: string;
  readonly cors: string | null;
  readonly cache: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return { status: r.status, body: await r.text(), cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control') };
}

const STARTED: Answer = { status: 204, body: '', cors: '*', cache: 'no-store' };
const refused = (status: number, error: string): Answer => ({ status, body: JSON.stringify({ error }), cors: '*', cache: 'no-store' });

/** A code made by `tvs[0]`, the others joining one minute apart. */
async function code(tvs: readonly LicenceKeys[]): Promise<HouseholdKeys> {
  const home = newHome();
  for (const [i, tv] of tvs.entries()) {
    clock += MINUTE;
    const body = { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel(`TV ${i}`, home.labelKey) };
    expect((await (i === 0 ? createHousehold : joinHousehold)(deps(), request(i === 0 ? 'household' : 'seat', body))).status).toBe(200);
  }
  return home;
}

const startBody = (tv: LicenceKeys, home: HouseholdKeys) => ({ tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth, ...AGREED_NOW });
/** A start through `licenceRoute`, as the route file runs it (a throw answers 503). */
const start = (tv: LicenceKeys, home: HouseholdKeys, d: LicenceDeps = deps(), ip?: string): Promise<Answer> =>
  answer(licenceRoute('payment', (got) => startPayment(got, request('payment', startBody(tv, home), ip)), () => d));

const starts = () => client.paymentStart.findMany({ orderBy: { householdId: 'asc' }, select: { householdId: true, tvIdHash: true, createdAt: true } });

/** A signed type 0 pingback of a One for the household's 64 hex characters (the LG's and the QR's `uid`), paid at a real price. */
async function paid(home: HouseholdKeys, ref: string, goodsid = 'LABLO_ONE', revenue = '12.99'): Promise<void> {
  const values: Record<string, string> = { uid: Buffer.from(home.householdId, 'base64url').toString('hex'), goodsid, slength: '', speriod: '', type: '0', ref, sign_version: '3', REVENUE_PAYMENT: revenue };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const query = new URLSearchParams({ ...values, sig: createHash('sha256').update(base + SECRET, 'utf8').digest('hex') }).toString();
  const response = await paymentwallPingback(deps(), new Request(`http://localhost:3100/v1/licence/paymentwall?${query}`, { method: 'GET' }));
  expect([response.status, await response.text()]).toStrictEqual([200, 'OK']);
}

/** The TV each of the household's licences covers, by `ref` order. */
const covered = async (home: HouseholdKeys): Promise<(string | null)[]> =>
  (await client.licence.findMany({ where: { householdId: home.householdId }, orderBy: { id: 'asc' }, select: { coveredTvIdHash: true } })).map((row) => row.coveredTvIdHash);

/** What each TV's check answers under the trial's rule: its state, its licence's kind (or none) and what its code holds. */
async function states(tvs: readonly LicenceKeys[]): Promise<{ state: string; kind: string | null; code: unknown }[]> {
  const out = [];
  for (const tv of tvs) {
    const response = await checkLicence(locking(), request('check', { tvId: tv.tvId, secret: tv.secret, ...APP }));
    expect(response.status).toBe(200);
    const token = licenceTokenResponseSchema.parse(await response.json());
    expect(verifyLicenceToken(token, [SIGNER.publicKey])).toBe(true);
    const doc = licenceTokenDocSchema.parse(JSON.parse(token.doc));
    out.push({ state: doc.state, kind: doc.state === 'licensed' ? doc.licence.kind : null, code: doc.codeLicence ?? null });
  }
  return out;
}

const trial = (code: unknown = null) => ({ state: 'trial', kind: null, code });
const licensed = (kind: string, code: unknown) => ({ state: 'licensed', kind, code });
const ones = (n: number) => ({ kind: 'one', ones: n });

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'PaymentStart', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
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

describe('a start', () => {
  it('keeps the TV seated in the household as its payment start, at the server’s time, and answers 204 with no body', async () => {
    const [first, second] = [newTv(), newTv()];
    const home = await code([first, second]);
    clock += MINUTE;
    expect(await start(second, home)).toStrictEqual(STARTED);
    expect(await starts()).toStrictEqual([{ householdId: home.householdId, tvIdHash: second.tvIdHash, createdAt: new Date(clock) }]);
  });

  it('keeps one row a household: the latest start’s TV and time', async () => {
    const [first, second] = [newTv(), newTv()];
    const home = await code([first, second]);
    expect(await start(second, home)).toStrictEqual(STARTED);
    clock += DAY;
    expect(await start(first, home)).toStrictEqual(STARTED);
    expect(await starts()).toStrictEqual([{ householdId: home.householdId, tvIdHash: first.tvIdHash, createdAt: new Date(clock) }]);
  });

  it('keeps each household’s own', async () => {
    const [a, b] = [newTv(), newTv()];
    const [homeA, homeB] = [await code([a]), await code([b])];
    expect(await start(a, homeA)).toStrictEqual(STARTED);
    expect(await start(b, homeB)).toStrictEqual(STARTED);
    expect((await starts()).map((row) => [row.householdId, row.tvIdHash]).sort()).toStrictEqual(
      [
        [homeA.householdId, a.tvIdHash],
        [homeB.householdId, b.tvIdHash],
      ].sort(),
    );
  });

  it('refuses a TV not seated in that household (409): one with no seat, or seated in another; nothing written', async () => {
    const [seated, other, alone] = [newTv(), newTv(), newTv()];
    const home = await code([seated]);
    await code([other]);
    // A TV the server knows (its check), holding the code but with no seat.
    expect((await checkLicence(deps(), request('check', { tvId: alone.tvId, secret: alone.secret, ...APP }))).status).toBe(200);
    expect(await start(alone, home)).toStrictEqual(refused(409, 'conflict'));
    expect(await start(other, home)).toStrictEqual(refused(409, 'conflict'));
    expect(await starts()).toStrictEqual([]);
  });

  it('refuses an unknown TV, another secret or another auth (401), and an unknown household (404); nothing written', async () => {
    const tv = newTv();
    const home = await code([tv]);
    // The secret and the auth are stored ones, for their own TV and household.
    const other = newTv();
    const theirs = await code([other]);
    expect(await start(newTv(), home)).toStrictEqual(refused(401, 'unauthorized'));
    expect(await start({ ...tv, secret: other.secret }, home)).toStrictEqual(refused(401, 'unauthorized'));
    expect(await start(tv, { ...home, auth: theirs.auth })).toStrictEqual(refused(401, 'unauthorized'));
    expect(await start(tv, newHome())).toStrictEqual(refused(404, 'not_found'));
    expect(await starts()).toStrictEqual([]);
  });

  it('refuses a body the protocol refuses (400): no auth, a product no store sells; a store is dropped', async () => {
    const tv = newTv();
    const home = await code([tv]);
    expect(await answer(startPayment(deps(), request('payment', { tvId: tv.tvId, secret: tv.secret, householdId: home.householdId })))).toStrictEqual(refused(400, 'bad_request'));
    expect(await answer(startPayment(deps(), request('payment', '{"tvId":')))).toStrictEqual(refused(400, 'bad_request'));
    expect(await answer(startPayment(deps(), request('payment', { ...startBody(tv, home), product: 'pass' })))).toStrictEqual(refused(400, 'bad_request'));
    expect(await starts()).toStrictEqual([]);
    expect(await answer(startPayment(deps(), request('payment', { ...startBody(tv, home), store: 'paymentwall', product: 'one' })))).toStrictEqual(STARTED);
  });

  it('starts the upgrade only for a code holding a One and no Home (409 otherwise, nothing written); a One or Home starts whatever the code holds (step 90c1)', async () => {
    const [first, second] = [newTv(), newTv()];
    const home = await code([first, second]);
    const upgrade = (tv: LicenceKeys) => answer(startPayment(deps(), request('payment', { ...startBody(tv, home), product: 'upgrade' })));
    // Nothing held: no upgrade; a One and a Home start.
    expect(await upgrade(second)).toStrictEqual(refused(409, 'conflict'));
    expect(await starts()).toStrictEqual([]);
    for (const product of ['one', 'home']) expect(await answer(startPayment(deps(), request('payment', { ...startBody(second, home), product }))), product).toStrictEqual(STARTED);
    await client.paymentStart.deleteMany();
    // A TV's own One (not the code's) is not one to upgrade.
    await client.licence.create({ data: { tvIdHash: first.tvIdHash, kind: 'one', store: 'fake', receiptHash: 'own-one-90c1', createdAt: new Date(clock) } });
    expect(await upgrade(second)).toStrictEqual(refused(409, 'conflict'));
    // The code's One: the upgrade starts, from either TV.
    const one = await client.licence.create({ data: { householdId: home.householdId, kind: 'one', store: 'fake', receiptHash: 'code-one-90c1', coveredTvIdHash: first.tvIdHash, createdAt: new Date(clock) } });
    expect(await upgrade(second)).toStrictEqual(STARTED);
    expect(await upgrade(first)).toStrictEqual(STARTED);
    expect((await starts()).map((row) => row.tvIdHash)).toStrictEqual([first.tvIdHash]);
    await client.paymentStart.deleteMany();
    // The One refunded: none to upgrade.
    await client.licence.update({ where: { id: one.id }, data: { refundedAt: new Date(clock) } });
    expect(await upgrade(second)).toStrictEqual(refused(409, 'conflict'));
    // A One and a Home: Home already covers every TV.
    await client.licence.createMany({ data: [{ householdId: home.householdId, kind: 'one', store: 'fake', receiptHash: 'code-one-90c1-b', createdAt: new Date(clock) }, { householdId: home.householdId, kind: 'home', store: 'fake', receiptHash: 'code-home-90c1', createdAt: new Date(clock) }] });
    expect(await upgrade(second)).toStrictEqual(refused(409, 'conflict'));
    expect(await starts()).toStrictEqual([]);
  });

  it('refuses a start where Lablo isn’t offered (403), by the request’s country or the TV’s store’s; nothing written', async () => {
    const only = deps({ offer: { countries: ['US', 'EG'] } });
    const from = async (tv: LicenceKeys, home: HouseholdKeys, country: string | null): Promise<Answer> => {
      const asked = request('payment', startBody(tv, home));
      if (country !== null) asked.headers.set('x-vercel-ip-country', country);
      return answer(startPayment(only, asked));
    };
    const tv = newTv();
    const home = await code([tv]);
    expect(await from(tv, home, 'SA')).toStrictEqual(refused(403, 'not_offered'));
    expect(await starts()).toStrictEqual([]);
    expect(await from(tv, home, 'EG')).toStrictEqual(STARTED);
    // A country nobody knows is open (the order then finds no price).
    expect(await from(tv, home, null)).toStrictEqual(STARTED);
    const abroad = newTv();
    const other = await code([abroad]);
    expect((await checkLicence(deps(), request('check', { tvId: abroad.tvId, secret: abroad.secret, ...APP, storeCountry: 'SA' }))).status).toBe(200);
    expect(await from(abroad, other, 'US')).toStrictEqual(refused(403, 'not_offered'));
    expect((await starts()).map((start) => start.householdId)).toStrictEqual([home.householdId]);
  });

  it('shares the purchase rate limit: 20 in 10 minutes from one address, counted before the body is read', async () => {
    expect(LICENCE_LIMITS.purchase).toStrictEqual({ scope: 'licence-purchase', rule: { limit: 20, windowMs: 600_000 } });
    const tv = newTv();
    const home = await code([tv]);
    for (let i = 0; i < 20; i++) expect(await start(tv, home, deps(), '192.0.2.9'), `start ${i}`).toStrictEqual(STARTED);
    expect(await answer(startPayment(deps(), request('payment', '{"tvId":', '192.0.2.9')))).toStrictEqual(refused(429, 'rate_limited'));
    expect(await start(tv, home, deps(), '192.0.2.10')).toStrictEqual(STARTED);
  });
});

describe('the pingback', () => {
  it('writes the started TV as the One’s covered TV: a later TV of the code, licensed, while the first two keep their trial', async () => {
    const [first, second, third] = [newTv(), newTv(), newTv()];
    const home = await code([first, second, third]);
    expect(await states([first, second, third])).toStrictEqual([trial(), trial(), trial()]);
    expect(await start(third, home)).toStrictEqual(STARTED);
    clock += 10 * MINUTE;
    await paid(home, 'b-90b1-1');
    expect(await covered(home)).toStrictEqual([third.tvIdHash]);
    expect(await states([first, second, third])).toStrictEqual([trial(ones(1)), trial(ones(1)), licensed('one', ones(1))]);
  });

  it('takes a start just under PAYMENT_START_MS old; at that age or with none, names no TV', async () => {
    expect(PAYMENT_START_MS).toBe(7 * DAY);
    const [first, second] = [newTv(), newTv()];
    const home = await code([first, second]);
    await paid(home, 'b-none');
    // A One that names no TV covers the earliest-added one.
    expect(await states([first, second])).toStrictEqual([licensed('one', ones(1)), trial(ones(1))]);
    expect(await start(second, home)).toStrictEqual(STARTED);
    clock += PAYMENT_START_MS - 1;
    await paid(home, 'b-young');
    expect(await states([first, second])).toStrictEqual([licensed('one', ones(2)), licensed('one', ones(2))]);
    clock += 1;
    await paid(home, 'b-old');
    expect(await covered(home)).toStrictEqual([null, second.tvIdHash, null]);
    // Three Ones, two TVs: the third covers no one.
    expect(await states([first, second])).toStrictEqual([licensed('one', ones(3)), licensed('one', ones(3))]);
  });

  it('reads only its own household’s start', async () => {
    const [a, b] = [newTv(), newTv()];
    const [homeA, homeB] = [await code([a]), await code([b])];
    expect(await start(b, homeB)).toStrictEqual(STARTED);
    await paid(homeA, 'b-a');
    expect(await covered(homeA)).toStrictEqual([null]);
    // homeA's One covers its own TV; homeB, which started a payment, got nothing.
    expect(await states([a, b])).toStrictEqual([licensed('one', ones(1)), trial()]);
  });

  it('keeps a resent purchase’s TV when another TV started since', async () => {
    const [first, second] = [newTv(), newTv()];
    const home = await code([first, second]);
    expect(await start(second, home)).toStrictEqual(STARTED);
    await paid(home, 'b-resent');
    expect(await states([first, second])).toStrictEqual([trial(ones(1)), licensed('one', ones(1))]);
    clock += MINUTE;
    expect(await start(first, home)).toStrictEqual(STARTED);
    await paid(home, 'b-resent');
    expect(await covered(home)).toStrictEqual([second.tvIdHash]);
    expect(await states([first, second])).toStrictEqual([trial(ones(1)), licensed('one', ones(1))]);
  });

  it('an upgrade paid beside the code’s One covers every TV; one paid with no One is kept and counts for nothing (step 90c1)', async () => {
    const [first, second, third] = [newTv(), newTv(), newTv()];
    const home = await code([first, second, third]);
    // No One yet: the upgrade (paid anyway, at Paymentwall) is kept, and covers nobody.
    await paid(home, 'b-upgrade-alone', 'LABLO_HOME_UPGRADE', '9.99');
    expect(await client.licence.count({ where: { householdId: home.householdId, kind: 'upgrade' } })).toBe(1);
    expect(await states([first, second, third])).toStrictEqual([trial(), trial(), trial()]);
    // The code's One, started on the second TV: it covers that TV, and the upgrade kept turns it into Home.
    expect(await start(second, home)).toStrictEqual(STARTED);
    await paid(home, 'b-one-then');
    expect(await states([first, second, third])).toStrictEqual([licensed('home', { kind: 'home' }), licensed('home', { kind: 'home' }), licensed('home', { kind: 'home' })]);
  });

  it('the upgrade started, then paid: every TV of the code covered, the One’s TV included', async () => {
    const [first, second] = [newTv(), newTv()];
    const home = await code([first, second]);
    await paid(home, 'b-one-first');
    expect(await states([first, second])).toStrictEqual([licensed('one', ones(1)), trial(ones(1))]);
    expect(await answer(startPayment(deps(), request('payment', { ...startBody(second, home), product: 'upgrade' })))).toStrictEqual(STARTED);
    await paid(home, 'b-upgrade', 'LABLO_HOME_UPGRADE', '9.99');
    expect(await states([first, second])).toStrictEqual([licensed('home', { kind: 'home' }), licensed('home', { kind: 'home' })]);
    // Upgraded: a second upgrade doesn't start.
    expect(await answer(startPayment(deps(), request('payment', { ...startBody(first, home), product: 'upgrade' })))).toStrictEqual(refused(409, 'conflict'));
  });
});

describe('the route', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetLiveConfig();
    resetServices();
    resetLicenceSetup();
  });

  afterEach(() => {
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
    resetServices();
    resetLicenceSetup();
  });

  it('answers the preflight with POST and the content type’s header', () => {
    const response = paymentRouteModule.OPTIONS();
    expect([response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods'), response.headers.get('access-control-allow-headers')]).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
  });

  it('answers 503 with CORS when the database is missing, naming the route in the log', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    expect(await answer(paymentRouteModule.POST(request('payment', startBody(newTv(), newHome()))))).toStrictEqual(refused(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['live config: read failed (Error)'], ['licence: payment failed (Error)']]);
  });
});
