import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, signKeyPairFromSeed, toBase64Url, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy, LicenceTokenDoc } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, joinHousehold, LICENCE_PASS_MS, redeemLicence, removeSeat, voucherHash } from '../src/server/licence';
import { MemoryRateLimiter } from '../src/server/rate-limit';

/**
 * Which TVs a Lablo code's licences cover (decision 20, RELAY step 90b1, Omar's Q1), against a real
 * Postgres: every code keeps its five seats; a Home or a pass covers every TV on it, a One the TV
 * that paid for it or typed its code (the earliest-added uncovered TV once that one leaves), an
 * upgrade only beside a One. Each test reads every TV's token: its state, its licence's kind and
 * what the code holds (`codeLicence`).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const DAY = 86_400_000;
const MINUTE = 60_000;
let clock: number;
let limiter: MemoryRateLimiter;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const never = (): never => {
  throw new Error('no store here');
};
type Rule = LicencePolicy['rules'][number];
/** Every TV locks after a 42-day trial that began yesterday. */
const deps = (): LicenceDeps => ({
  db: () => client,
  limiter,
  rateSecret: 'r'.repeat(32),
  now: () => clock,
  signer: SIGNER,
  policy: { rules: [{ id: 'all', match: {}, lock: true, from: T0 - DAY } satisfies Rule], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] },
  production: false,
  samsung: never,
  paymentwall: never,
});

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));
const APP = { platform: 'webos', appVersion: '1.1.0' };

let addresses = 0;
type Handler = (deps: LicenceDeps, request: Request) => Promise<Response>;
async function call(handler: Handler, path: string, body: object): Promise<{ status: number; body: unknown }> {
  addresses += 1;
  const headers = { 'x-forwarded-for': `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  const response = await handler(deps(), new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers, body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}

const tvBody = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret, ...APP });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth, label: sealSeatLabel('TV', home.labelKey) });

/** A 200's token, signed by the test's key, as the protocol reads it. */
function tokenOf(got: { status: number; body: unknown }): LicenceTokenDoc {
  expect(got.status).toBe(200);
  const token = licenceTokenResponseSchema.parse(got.body);
  expect(verifyLicenceToken(token, [SIGNER.publicKey])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

/** A code made by `tvs[0]`, the others joining one minute apart (so their order is the seats'). */
async function code(tvs: readonly LicenceKeys[]): Promise<HouseholdKeys> {
  const home = newHome();
  for (const [i, tv] of tvs.entries()) {
    clock += MINUTE;
    expect(tokenOf(await call(i === 0 ? createHousehold : joinHousehold, i === 0 ? 'household' : 'seat', { ...tvBody(tv), ...homeBody(home) })).seats).toBe(i + 1);
  }
  return home;
}

let receipts = 0;
/** A licence row of the code's, as a store's would be: `covered` is the TV that paid for it. */
async function bought(home: HouseholdKeys, kind: string, covered: LicenceKeys | null, refunded = false): Promise<bigint> {
  receipts += 1;
  clock += MINUTE;
  const row = await client.licence.create({
    data: { householdId: home.householdId, kind, until: null, store: 'fake', receiptHash: `receipt-${receipts}`, coveredTvIdHash: covered?.tvIdHash ?? null, refundedAt: refunded ? new Date(clock) : null, createdAt: new Date(clock) },
    select: { id: true },
  });
  return row.id;
}

/** What each TV's check answers: its state, its licence's kind (or none) and what its code holds. */
async function states(tvs: readonly LicenceKeys[]): Promise<{ state: string; kind: string | null; code: unknown }[]> {
  const out = [];
  for (const tv of tvs) {
    const token = tokenOf(await call(checkLicence, 'check', tvBody(tv)));
    out.push({ state: token.state, kind: token.state === 'licensed' ? token.licence.kind : null, code: token.codeLicence ?? null });
  }
  return out;
}

const trial = (code: unknown = null) => ({ state: 'trial', kind: null, code });
const locked = (code: unknown = null) => ({ state: 'locked', kind: null, code });
const licensed = (kind: string, code: unknown) => ({ state: 'licensed', kind, code });
const ONE = { kind: 'one', ones: 1 };
const TWO = { kind: 'one', ones: 2 };
const HOME = { kind: 'home' };

async function removeTv(by: LicenceKeys, home: HouseholdKeys, gone: LicenceKeys): Promise<void> {
  const seat = await client.seat.findUniqueOrThrow({ where: { tvIdHash: gone.tvIdHash }, select: { id: true } });
  expect((await call(removeSeat, 'seat/remove', { tvId: by.tvId, secret: by.secret, householdId: home.householdId, auth: home.auth, seat: seat.id })).status).toBe(200);
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
}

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

describe('a One', () => {
  it('on a code of three TVs covers the TV that paid for it, not the earliest; the other two keep their trial, then lock', async () => {
    const tvs = [newTv(), newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', tvs[1]!);
    expect(await states(tvs)).toStrictEqual([trial(ONE), licensed('one', ONE), trial(ONE)]);
    clock = T0 + 45 * DAY;
    expect(await states(tvs)).toStrictEqual([locked(ONE), licensed('one', ONE), locked(ONE)]);
  });

  it('moves, when its TV leaves the code, to the earliest-added TV no licence covers', async () => {
    const tvs = [newTv(), newTv(), newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', tvs[0]!);
    await bought(home, 'one', tvs[2]!);
    expect(await states(tvs)).toStrictEqual([licensed('one', TWO), trial(TWO), licensed('one', TWO), trial(TWO)]);
    await removeTv(tvs[0]!, home, tvs[2]!);
    // tvs[0] holds the first One: the second goes to tvs[1], the earliest-added uncovered TV.
    expect(await states([tvs[0]!, tvs[1]!, tvs[3]!])).toStrictEqual([licensed('one', TWO), licensed('one', TWO), trial(TWO)]);
    // The removed TV has no code now, and nothing of its own.
    expect(await states([tvs[2]!])).toStrictEqual([trial()]);
  });

  it('covers its TV again when it comes back: the One it paid for names it', async () => {
    const tvs = [newTv(), newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', tvs[2]!);
    await removeTv(tvs[0]!, home, tvs[2]!);
    expect(await states([tvs[0]!, tvs[1]!])).toStrictEqual([licensed('one', ONE), trial(ONE)]);
    clock += MINUTE;
    expect(tokenOf(await call(joinHousehold, 'seat', { ...tvBody(tvs[2]!), ...homeBody(home) })).seats).toBe(3);
    expect(await states(tvs)).toStrictEqual([trial(ONE), trial(ONE), licensed('one', ONE)]);
  });

  it('two, both paid for on one TV, cover that TV and the earliest other', async () => {
    const tvs = [newTv(), newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', tvs[2]!);
    await bought(home, 'one', tvs[2]!);
    expect(await states(tvs)).toStrictEqual([licensed('one', TWO), trial(TWO), licensed('one', TWO)]);
  });

  it('with no TV named (an older row) covers the earliest-added TV', async () => {
    const tvs = [newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', null);
    expect(await states(tvs)).toStrictEqual([licensed('one', ONE), trial(ONE)]);
  });

  it('a TV holds before it has a code covers it when it joins a code with a One, and both stay covered', async () => {
    const tvs = [newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', tvs[0]!);
    const joiner = newTv();
    const typed = 'NE0000000001';
    await client.voucher.create({ data: { codeHash: voucherHash(typed), kind: 'one', maxUses: 1, createdAt: new Date(T0 - DAY) } });
    expect(tokenOf(await call(redeemLicence, 'redeem', { ...tvBody(joiner), code: typed }))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, seats: 0 });
    expect(await client.licence.findFirst({ where: { voucherHash: voucherHash(typed) }, select: { tvIdHash: true, householdId: true, coveredTvIdHash: true } })).toStrictEqual({
      tvIdHash: joiner.tvIdHash,
      householdId: null,
      coveredTvIdHash: joiner.tvIdHash,
    });
    clock += MINUTE;
    expect(tokenOf(await call(joinHousehold, 'seat', { ...tvBody(joiner), ...homeBody(home) })).seats).toBe(3);
    expect(await states([...tvs, joiner])).toStrictEqual([licensed('one', TWO), trial(TWO), licensed('one', TWO)]);
  });

  it('of the code’s goes past a TV its own licence covers', async () => {
    const tvs = [newTv(), newTv(), newTv()];
    const home = await code(tvs);
    await client.licence.create({ data: { tvIdHash: tvs[0]!.tvIdHash, kind: 'home', store: 'fake', receiptHash: 'own-home', createdAt: new Date(clock) } });
    await bought(home, 'one', null);
    expect(await states(tvs)).toStrictEqual([licensed('home', ONE), licensed('one', ONE), trial(ONE)]);
  });

  it('typed on a TV of a code covers that TV, not the earliest', async () => {
    const tvs = [newTv(), newTv()];
    await code(tvs);
    const typed = 'NE0000000002';
    await client.voucher.create({ data: { codeHash: voucherHash(typed), kind: 'one', maxUses: 1, createdAt: new Date(T0 - DAY) } });
    expect(tokenOf(await call(redeemLicence, 'redeem', { ...tvBody(tvs[1]!), code: typed }))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: ONE });
    expect(await states(tvs)).toStrictEqual([trial(ONE), licensed('one', ONE)]);
  });
});

describe('a Home', () => {
  it('beside a One covers all five TVs, as a Home', async () => {
    const tvs = [newTv(), newTv(), newTv(), newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'one', tvs[3]!);
    await bought(home, 'home', tvs[0]!);
    expect(await states(tvs)).toStrictEqual(Array.from({ length: 5 }, () => licensed('home', HOME)));
  });
});

describe('an upgrade', () => {
  it('beside a One covers every TV as a Home, and a refunded One takes it back, its own TV included', async () => {
    const tvs = [newTv(), newTv(), newTv()];
    const home = await code(tvs);
    const one = await bought(home, 'one', tvs[1]!);
    await bought(home, 'upgrade', tvs[1]!);
    expect(await states(tvs)).toStrictEqual([licensed('home', HOME), licensed('home', HOME), licensed('home', HOME)]);
    await client.licence.update({ where: { id: one }, data: { refundedAt: new Date(clock) } });
    expect(await states(tvs)).toStrictEqual([trial(), trial(), trial()]);
  });

  it('with no One counts for nothing', async () => {
    const tvs = [newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'upgrade', tvs[0]!);
    await bought(home, 'one', tvs[1]!, true);
    expect(await states(tvs)).toStrictEqual([trial(), trial()]);
  });

  it('counts beside the code’s One only, not beside a TV’s own', async () => {
    const tvs = [newTv(), newTv()];
    const home = await code(tvs);
    await bought(home, 'upgrade', tvs[0]!);
    await client.licence.create({ data: { tvIdHash: tvs[1]!.tvIdHash, kind: 'one', store: 'fake', receiptHash: 'own-one', coveredTvIdHash: tvs[1]!.tvIdHash, createdAt: new Date(clock) } });
    expect(await states(tvs)).toStrictEqual([trial(), licensed('one', null)]);
  });
});

describe('a pass voucher (a guard: passes stacked before decision 20)', () => {
  it('covers every TV on the code, and a second adds a year', async () => {
    const tvs = [newTv(), newTv()];
    await code(tvs);
    const at = clock;
    for (const [i, typed] of ['PASS00000001', 'PASS00000002'].entries()) {
      await client.voucher.create({ data: { codeHash: voucherHash(typed), kind: 'pass', maxUses: 1, createdAt: new Date(T0 - DAY) } });
      expect((await call(redeemLicence, 'redeem', { ...tvBody(tvs[i]!), code: typed })).status).toBe(200);
    }
    const pass = { kind: 'pass', until: at + 2 * LICENCE_PASS_MS };
    const tokens = [];
    for (const tv of tvs) tokens.push(tokenOf(await call(checkLicence, 'check', tvBody(tv))));
    expect(tokens.map((token) => (token.state === 'licensed' ? [token.licence, token.codeLicence] : token.state))).toStrictEqual([
      [pass, pass],
      [pass, pass],
    ]);
  });
});
