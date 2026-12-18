import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, openSeatLabel, sealSeatLabel, signKeyPairFromSeed, toBase64Url, tokenHash } from '@lablo/crypto';
import type { LicencePolicy, TvDataResponse, TvHeld } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema, seatListResponseSchema, TV_DATA_PAGE_MS, tvEraseResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { setHouseholdFrozenIn, setTvBlockedIn } from '../admin/blocking';
import * as telemetryEraseRouteModule from '../src/app/v1/telemetry/erase/route';
import * as tvDataRouteModule from '../src/app/v1/tv/data/route';
import * as tvEraseRouteModule from '../src/app/v1/tv/erase/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { dataSections } from '../src/data/view';
import { receiptDate } from '../src/receipt/view';
import { MemoryBlobStore } from '../src/server/blob-store';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, joinHousehold, listSeats, SEAT_REMOVALS } from '../src/server/licence';
import { receiptToken } from '../src/server/receipts';
import { syncBlobKey } from '../src/server/sync';
import type { TelemetryDeps } from '../src/server/telemetry';
import { eraseTelemetry, TELEMETRY_LIMIT } from '../src/server/telemetry';
import type { TvDataDeps } from '../src/server/tv-data';
import { ERASED_LABEL, eraseTv, heldOf, TV_DATA_LIMIT, tvData, tvDataPageOf, tvDataPageToken } from '../src/server/tv-data';
import { MemoryRateLimiter } from '../src/server/rate-limit';

/**
 * "Your data" against a real Postgres (legal run, Task 11): what the server keeps about a TV, the
 * page's signed address, the TV's erase and its limits, and the usage reports' own erase. The TVs
 * are played with `@lablo/crypto`, as the licence worker plays them.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 20, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let limiter: MemoryRateLimiter;
let blobs: MemoryBlobStore;
const SECRET = 'a-test-mail-secret-of-forty-characters-x';

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
type Rule = LicencePolicy['rules'][number];
const POLICY: LicencePolicy = { rules: [{ id: 'all', match: {}, lock: true, from: T0 - 10 * DAY } satisfies Rule], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] };

const noStore = (): never => {
  throw new Error('no store here');
};

function licenceDeps(): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: POLICY, production: false, samsung: noStore, paymentwall: noStore };
}

function deps(changes: Partial<TvDataDeps> = {}): TvDataDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, blobs: () => blobs, secret: () => SECRET, ...changes };
}

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));
const hashOf = (tv: LicenceKeys): string => tokenHash(tv.tvId)!;

let addresses = 0;
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  return new Request(`http://localhost:3100/v1/${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

async function answer(response: Promise<Response>): Promise<Answer> {
  const r = await response;
  const text = await r.text();
  return { status: r.status, body: text === '' ? null : JSON.parse(text) };
}

const APP = { platform: 'webos', appVersion: '1.1.0' };
const tvBody = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });

const check = (tv: LicenceKeys) => answer(checkLicence(licenceDeps(), request('licence/check', { ...tvBody(tv), ...APP })));
const create = (tv: LicenceKeys, home: HouseholdKeys) => answer(createHousehold(licenceDeps(), request('licence/household', { ...tvBody(tv), ...APP, ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) })));
const join = (tv: LicenceKeys, home: HouseholdKeys) => answer(joinHousehold(licenceDeps(), request('licence/seat', { ...tvBody(tv), ...APP, ...homeBody(home), label: sealSeatLabel('Bedroom', home.labelKey) })));
const data = (body: object, d: TvDataDeps = deps(), ip?: string) => answer(tvData(d, request('tv/data', body, ip)));
const erase = (body: object, d: TvDataDeps = deps(), ip?: string) => answer(eraseTv(d, request('tv/erase', body, ip)));

/** A TV that checked once (its trial began) from `country`, with its countries' row. */
async function checked(tv: LicenceKeys, country = 'EG'): Promise<void> {
  expect((await check(tv)).status).toBe(200);
  await client.trial.update({ where: { tvIdHash: hashOf(tv) }, data: { lockCountry: country, country, storeCountry: country, vpnSeenAt: new Date(clock), failedCodes: 2, failedTryAt: new Date(clock) } });
  await client.tvCountry.create({ data: { tvIdHash: hashOf(tv), country, firstSeen: new Date(clock), lastSeen: new Date(clock), checks: 3 } });
}

/** The token's trial end, from a check. */
async function trialEnds(tv: LicenceKeys): Promise<number | undefined> {
  const got = await check(tv);
  const doc = licenceTokenDocSchema.parse(JSON.parse(licenceTokenResponseSchema.parse(got.body).doc));
  return doc.state === 'trial' ? doc.trialEnds : undefined;
}

async function sync(home: HouseholdKeys, slots: readonly string[]): Promise<void> {
  for (const slot of slots) {
    const blob = `b${slot}`.padEnd(22, 'x');
    await client.syncSlot.create({ data: { householdId: home.householdId, slot, rev: 1, blob, size: 1500, updatedAt: new Date(clock) } });
    await blobs.put(syncBlobKey(home.householdId, slot, blob), new Uint8Array([1, 2, 3]));
  }
}

async function wipe(): Promise<void> {
  for (const table of ['TermsAgreement', 'TvCountry', 'SyncSlot', 'BuyerMail', 'BuyerReminder', 'Licence', 'Seat', 'PaymentStart', 'PaymentIssue', 'Household', 'Trial', 'TelemetryEvent']) await raw.query(`DELETE FROM "${table}"`);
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
  blobs = new MemoryBlobStore();
  vi.restoreAllMocks();
});

describe('what the server keeps about a TV (POST /v1/tv/data)', () => {
  it('lists every column of the TV’s five tables but the hashes of a secret: a new column fails here until it is listed or left out', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'");
    const columns = (table: string): string[] => rows.filter((row) => row.table_name === table).map((row) => row.column_name).sort();
    // Listed: each column's field in `TvHeld` (a seat's two label columns are `labelSealed`, a licence's owners `of`).
    const LISTED: Readonly<Record<string, readonly string[]>> = {
      Trial: ['platform', 'firstSeen', 'lockFrom', 'lockCountry', 'noTrial', 'blockedAt', 'blockedWhy', 'warnWhy', 'warnUntil', 'lastCheckAt', 'lastAppVersion', 'country', 'storeCountry', 'vpnSeenAt', 'failedCodes', 'failedTryAt'],
      TvCountry: ['country', 'firstSeen', 'lastSeen', 'checks'],
      Seat: ['id', 'addedAt', 'seenAt', 'labelNonce', 'labelCt'],
      Licence: ['id', 'kind', 'store', 'until', 'createdAt', 'refundedAt', 'stoppedAt', 'stopEnds', 'amount', 'currency', 'usd', 'country', 'region', 'channel', 'termsVersion', 'agreedAt', 'householdId', 'tvIdHash'],
      TermsAgreement: ['kind', 'version', 'lang', 'agreedAt', 'receivedAt', 'country', 'storeCountry'],
    };
    // Left out: a hash of the TV's number or of a secret, the household's id, a store's reference, a code's hash.
    const LEFT_OUT: Readonly<Record<string, readonly string[]>> = {
      Trial: ['tvIdHash', 'secretHash'],
      TvCountry: ['tvIdHash'],
      Seat: ['householdId', 'tvIdHash'],
      Licence: ['receiptHash', 'voucherHash', 'coveredTvIdHash'],
      TermsAgreement: ['tvIdHash'],
    };
    for (const table of Object.keys(LISTED)) expect(columns(table), table).toStrictEqual([...LISTED[table]!, ...LEFT_OUT[table]!].sort());

    // A TV with something in every listed column: each comes back.
    const tv = newTv();
    const home = newHome();
    await checked(tv, 'SA');
    await client.trial.update({ where: { tvIdHash: hashOf(tv) }, data: { noTrial: false, blockedAt: null } });
    expect((await create(tv, home)).status).toBe(200);
    await client.licence.create({ data: { householdId: home.householdId, kind: 'pass', until: new Date(T0 + 30 * DAY), store: 'paymentwall', receiptHash: 'r1', amount: '9.99', currency: 'USD', usd: '9.99', country: 'US', region: 'CA', channel: 'web', termsVersion: '2026-12-16', agreedAt: new Date(T0), refundedAt: new Date(T0 + DAY), createdAt: new Date(T0) } });
    await client.termsAgreement.create({ data: { tvIdHash: hashOf(tv), kind: 'terms', version: '2026-12-16', lang: 'ar', agreedAt: new Date(T0), country: 'SA', storeCountry: 'SA' } });
    await sync(home, ['s1', 's2']);
    const got = await data({ ...tvBody(tv), ...homeBody(home) });
    expect(got.status).toBe(200);
    const { held, page } = got.body as TvDataResponse;
    expect(held.tv).toMatchObject({ platform: 'webos', lockCountry: 'SA', country: 'SA', storeCountry: 'SA', lastAppVersion: '1.1.0', failedCodes: 2, noTrial: false, blockedAt: null, blockedWhy: null, warnWhy: null, warnUntil: null });
    for (const key of ['firstSeen', 'lockFrom', 'lastCheckAt', 'vpnSeenAt', 'failedTryAt'] as const) expect(typeof held.tv?.[key], key).toBe('number');
    expect(held.countries).toStrictEqual([{ country: 'SA', firstSeen: T0, lastSeen: T0, checks: 3 }]);
    expect(held.seat).toMatchObject({ addedAt: T0, seenAt: T0, labelSealed: true });
    expect(held.licences).toStrictEqual([
      expect.objectContaining({ kind: 'pass', store: 'paymentwall', until: T0 + 30 * DAY, refundedAt: T0 + DAY, amount: '9.99', currency: 'USD', usd: '9.99', country: 'US', region: 'CA', channel: 'web', termsVersion: '2026-12-16', agreedAt: T0, of: 'household' }),
    ]);
    expect(held.agreements).toStrictEqual([{ kind: 'terms', version: '2026-12-16', lang: 'ar', agreedAt: T0, receivedAt: expect.any(Number) as number, country: 'SA', storeCountry: 'SA' }]);
    expect(held.household).toStrictEqual({ createdAt: T0, tvs: 1, syncCopies: 2, syncBytes: 3000, mails: 0, paymentStarted: null });
    // No hash of a secret, no household id, no store reference anywhere in what is kept (the page's token names the TV and the household, signed).
    const text = JSON.stringify(held);
    for (const secret of [hashOf(tv), tokenHash(tv.secret)!, home.householdId, tokenHash(home.auth)!, 'r1']) expect(text).not.toContain(secret);
    expect(page).toMatch(/^\/data\/d[0-9a-z]+~/);
  });

  it('gives a stopped code’s licence its stop and its end (terms 9.3, legal Task 13), and the page says both', async () => {
    const tv = newTv();
    await checked(tv, 'SA');
    await client.voucher.create({ data: { codeHash: 'c'.repeat(43), kind: 'home', maxUses: 1, uses: 1 } });
    await client.licence.create({ data: { tvIdHash: hashOf(tv), kind: 'home', store: 'voucher', receiptHash: 'r2', voucherHash: 'c'.repeat(43), createdAt: new Date(T0), stoppedAt: new Date(T0 + DAY), stopEnds: new Date(T0 + 31 * DAY) } });
    const got = await data(tvBody(tv));
    const { held } = got.body as TvDataResponse;
    expect(held.licences).toStrictEqual([expect.objectContaining({ store: 'voucher', stoppedAt: T0 + DAY, stopEnds: T0 + 31 * DAY, refundedAt: null, of: 'tv' })]);
    const rows = dataSections('en', held).flatMap((section) => section.rows);
    const id = held.licences[0]!.id;
    expect(rows.filter((row) => row.id === `stopped-${id}` || row.id === `stopEnds-${id}`).map((row) => row.label)).toStrictEqual(['Its code stopped (sold against our terms)', 'It ends']);
  });

  it('gives a block its reason and a warning its reason and date (terms 19.2 and 20.3, legal Task 13), and the page says them in each language', async () => {
    const tv = newTv();
    await checked(tv, 'SA');
    await client.trial.update({ where: { tvIdHash: hashOf(tv) }, data: { blockedAt: new Date(T0), blockedWhy: 'notice', warnWhy: 'misuse', warnUntil: new Date(T0 + 14 * DAY) } });
    const { held } = (await data(tvBody(tv))).body as TvDataResponse;
    expect(held.tv).toMatchObject({ blockedAt: T0, blockedWhy: 'notice', warnWhy: 'misuse', warnUntil: T0 + 14 * DAY });
    const shown = (lang: 'en' | 'ar' | 'fr' | 'es') => new Map(dataSections(lang, held).flatMap((section) => section.rows).map((row) => [row.id, `${row.label} ${row.value}`.replace(/[\u2066-\u2069]/g, '')]));
    const en = shown('en');
    expect(en.get('blocked')).toMatch(/^Blocked by us on .+: a notice, or facts we hold, about a source$/);
    expect(en.get('warned')).toMatch(/^Warned by us, until .+: misuse, as our terms describe it$/);
    expect(shown('ar').get('warned')).toContain('إساءة الاستخدام كما تصفها شروطنا');
    expect(shown('fr').get('blocked')).toContain('un avis, ou des faits que nous détenons');
    expect(shown('es').get('warned')).toContain('un uso indebido');
    // A block from before the reasons were kept shows its date only.
    await client.trial.update({ where: { tvIdHash: hashOf(tv) }, data: { blockedWhy: null } });
    const plain = ((await data(tvBody(tv))).body as TvDataResponse).held;
    expect(dataSections('en', plain).flatMap((section) => section.rows).find((row) => row.id === 'blocked')?.value).toBe(receiptDate('en', T0));
  });

  it('refuses another TV’s secret and another household’s auth (401); shows the household only to a TV that proved it', async () => {
    const tv = newTv();
    const home = newHome();
    await checked(tv);
    expect((await create(tv, home)).status).toBe(200);
    expect(await data({ tvId: tv.tvId, secret: newTv().secret })).toStrictEqual({ status: 401, body: { error: 'unauthorized' } });
    expect(await data({ ...tvBody(tv), householdId: home.householdId, auth: newHome().auth })).toStrictEqual({ status: 401, body: { error: 'unauthorized' } });
    expect((await data({ ...tvBody(tv), householdId: home.householdId })).status).toBe(400);
    const alone = (await data(tvBody(tv))).body as TvDataResponse;
    expect(alone.held.household).toBeNull();
    expect(alone.held.seat).not.toBeNull();
    // A TV that never checked: nothing kept, and no row made.
    const fresh = newTv();
    expect(((await data(tvBody(fresh))).body as TvDataResponse).held).toStrictEqual({ tv: null, countries: [], seat: null, licences: [], agreements: [], household: null } satisfies TvHeld);
    expect(await client.trial.count({ where: { tvIdHash: hashOf(fresh) } })).toBe(0);
  });

  it('signs a page address good for 10 minutes, for this TV and its household only', async () => {
    const tv = newTv();
    const home = newHome();
    await checked(tv);
    expect((await create(tv, home)).status).toBe(200);
    const { page } = (await data({ ...tvBody(tv), ...homeBody(home) })).body as TvDataResponse;
    const token = page!.slice('/data/'.length);
    expect(tvDataPageOf(token, SECRET, clock)).toStrictEqual({ tvIdHash: hashOf(tv), householdId: home.householdId, until: T0 + TV_DATA_PAGE_MS });
    expect(tvDataPageOf(token, SECRET, T0 + TV_DATA_PAGE_MS - 1)).not.toBe('expired');
    expect(tvDataPageOf(token, SECRET, T0 + TV_DATA_PAGE_MS)).toBe('expired');
    // Another key, a changed character, or a token for another purpose: not one.
    expect(tvDataPageOf(token, 'another-secret-of-forty-characters-xxxxx', clock)).toBeNull();
    const last = token.slice(-1) === 'A' ? 'B' : 'A';
    expect(tvDataPageOf(`${token.slice(0, -1)}${last}`, SECRET, clock)).toBeNull();
    expect(tvDataPageOf(receiptToken({ licence: 42n }, SECRET), SECRET, clock)).toBeNull();
    // The page reads what the token names: the same as the TV's answer.
    expect(await heldOf(client, hashOf(tv), home.householdId)).toStrictEqual(((await data({ ...tvBody(tv), ...homeBody(home) })).body as TvDataResponse).held);
    // Without a key to sign with: the answer, and no address.
    expect(((await data(tvBody(tv), deps({ secret: () => null }))).body as TvDataResponse).page).toBeNull();
    // A TV without a household: a token without one.
    const other = newTv();
    await checked(other);
    expect(tvDataPageToken({ tvIdHash: hashOf(other), householdId: null, until: T0 + 1 }, SECRET)).toMatch(/^d[0-9a-z]+~[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/);
  });

  it('counts both routes from one address, 20 in 10 minutes; each route answers the TV’s preflight', async () => {
    const tv = newTv();
    await checked(tv);
    expect(TV_DATA_LIMIT).toStrictEqual({ scope: 'tv-data', rule: { limit: 20, windowMs: 600_000 } });
    for (let i = 0; i < 10; i++) expect((await data(tvBody(tv), deps(), '203.0.113.7')).status, `data ${i}`).toBe(200);
    for (let i = 0; i < 10; i++) expect((await erase(tvBody(tv), deps(), '203.0.113.7')).status, `erase ${i}`).toBe(200);
    expect((await data(tvBody(tv), deps(), '203.0.113.7')).status).toBe(429);
    expect((await data(tvBody(tv), deps(), '203.0.113.8')).status).toBe(200);
    const preflight = tvDataRouteModule.OPTIONS();
    expect(preflight.headers.get('access-control-allow-methods')).toContain('POST');
    expect(tvEraseRouteModule.OPTIONS().headers.get('access-control-allow-methods')).toContain('POST');
  });
});

describe('the TV’s erase (POST /v1/tv/erase)', () => {
  it('clears the TV’s records and keeps what stops a new trial: a check afterwards starts none', async () => {
    const tv = newTv();
    await checked(tv);
    clock += 3 * DAY;
    const before = await trialEnds(tv);
    expect(before).toBe(T0 + 42 * DAY);
    const row = await client.trial.findUniqueOrThrow({ where: { tvIdHash: hashOf(tv) } });
    await client.termsAgreement.create({ data: { tvIdHash: hashOf(tv), kind: 'terms', version: '2026-12-16', lang: 'en', agreedAt: new Date(T0) } });
    const got = await erase(tvBody(tv));
    expect(got).toStrictEqual({ status: 200, body: { kept: ['trial-used', 'agreement'] } });
    expect(tvEraseResponseSchema.parse(got.body).kept).toStrictEqual(['trial-used', 'agreement']);
    const after = await client.trial.findUniqueOrThrow({ where: { tvIdHash: hashOf(tv) } });
    expect(after).toStrictEqual({ ...row, country: null, storeCountry: null, lastAppVersion: null, lastCheckAt: null, vpnSeenAt: null, failedCodes: 0, failedTryAt: null });
    expect(await client.tvCountry.count({ where: { tvIdHash: hashOf(tv) } })).toBe(0);
    expect(await client.termsAgreement.count({ where: { tvIdHash: hashOf(tv) } })).toBe(1);
    // A check after the erase: the same trial, the same end.
    clock += DAY;
    expect(await trialEnds(tv)).toBe(before);
  });

  it('refuses another TV’s secret (401) and changes nothing; a TV that never checked keeps nothing', async () => {
    const tv = newTv();
    await checked(tv);
    const row = await client.trial.findUniqueOrThrow({ where: { tvIdHash: hashOf(tv) } });
    expect(await erase({ tvId: tv.tvId, secret: newTv().secret })).toStrictEqual({ status: 401, body: { error: 'unauthorized' } });
    expect(await client.trial.findUniqueOrThrow({ where: { tvIdHash: hashOf(tv) } })).toStrictEqual(row);
    expect(await client.tvCountry.count()).toBe(1);
    expect(await erase(tvBody(newTv()))).toStrictEqual({ status: 200, body: { kept: [] } });
    expect(await client.trial.count()).toBe(1);
  });

  it('on one of two TVs: frees its seat and leaves the other’s seat, the household’s sync and its licence', async () => {
    const [a, b] = [newTv(), newTv()];
    const home = newHome();
    for (const tv of [a, b]) await checked(tv);
    expect((await create(a, home)).status).toBe(200);
    expect((await join(b, home)).status).toBe(200);
    await client.licence.create({ data: { householdId: home.householdId, kind: 'home', store: 'paymentwall', receiptHash: 'r2', createdAt: new Date(T0) } });
    await client.paymentIssue.create({ data: { kind: 'blocked', store: 'samsung', refHash: 'pi-a', tvIdHash: hashOf(a), at: new Date(T0) } });
    await sync(home, ['s1']);
    expect(await erase({ ...tvBody(a), ...homeBody(home) })).toStrictEqual({ status: 200, body: { kept: ['trial-used', 'licence'] } });
    expect(await client.seat.findMany({ select: { tvIdHash: true } })).toStrictEqual([{ tvIdHash: hashOf(b) }]);
    expect(await client.syncSlot.count({ where: { householdId: home.householdId } })).toBe(1);
    expect(blobs.size).toBe(1);
    expect(await client.licence.count({ where: { householdId: home.householdId } })).toBe(1);
    expect(await client.paymentIssue.findMany({ select: { refHash: true, tvIdHash: true } })).toStrictEqual([{ refHash: 'pi-a', tvIdHash: null }]);
    // The other TV's records stay whole; the removal counts as one.
    expect(await client.tvCountry.count({ where: { tvIdHash: hashOf(b) } })).toBe(1);
    expect((await client.household.findUniqueOrThrow({ where: { id: home.householdId } })).seatRemovals).toStrictEqual([new Date(clock)]);
  });

  it('on the last TV: the household’s synced copies (files first), mails and payment start go; its licence and its row stay', async () => {
    const tv = newTv();
    const home = newHome();
    await checked(tv);
    expect((await create(tv, home)).status).toBe(200);
    await client.licence.create({ data: { householdId: home.householdId, kind: 'one', store: 'paymentwall', receiptHash: 'r3', createdAt: new Date(T0) } });
    await client.paymentStart.create({ data: { householdId: home.householdId, tvIdHash: hashOf(tv), createdAt: new Date(T0) } });
    await client.buyerMail.create({ data: { id: `b${'d4'.repeat(16)}`, email: 'buyer@example.com', lang: 'en', householdId: home.householdId, createdAt: new Date(T0) } });
    await client.buyerReminder.create({ data: { owner: home.householdId, recipientHash: 'h', endsAt: new Date(T0 + DAY), stage: 7, sentAt: new Date(T0) } });
    await sync(home, ['s1', 's2']);
    expect(await erase(tvBody(tv))).toStrictEqual({ status: 200, body: { kept: ['trial-used', 'licence'] } });
    expect([await client.seat.count(), await client.syncSlot.count(), blobs.size, await client.buyerMail.count(), await client.buyerReminder.count(), await client.paymentStart.count()]).toStrictEqual([0, 0, 0, 0, 0, 0]);
    expect(await client.licence.count({ where: { householdId: home.householdId, refundedAt: null } })).toBe(1);
    expect(await client.household.count({ where: { id: home.householdId } })).toBe(1);
  });

  it('a stored file that can’t go: 503, every row stays, and pressing again finishes', async () => {
    const tv = newTv();
    const home = newHome();
    await checked(tv);
    expect((await create(tv, home)).status).toBe(200);
    await sync(home, ['s1', 's2']);
    const real = blobs.delete.bind(blobs);
    vi.spyOn(blobs, 'delete').mockImplementationOnce(real).mockRejectedValueOnce(new Error('R2 is down'));
    expect(await erase(tvBody(tv))).toStrictEqual({ status: 503, body: { error: 'unavailable' } });
    expect(blobs.size).toBe(1);
    expect([await client.seat.count(), await client.syncSlot.count(), await client.tvCountry.count()]).toStrictEqual([1, 2, 1]);
    expect((await client.household.findUniqueOrThrow({ where: { id: home.householdId } })).seatRemovals).toStrictEqual([]);
    expect(await erase(tvBody(tv))).toStrictEqual({ status: 200, body: { kept: ['trial-used'] } });
    expect([blobs.size, await client.seat.count(), await client.syncSlot.count(), await client.tvCountry.count()]).toStrictEqual([0, 0, 0, 0]);
  });

  it('a household that removed 5 TVs in 30 days: the seat stays, its name erased, and the answer says so', async () => {
    const [a, b] = [newTv(), newTv()];
    const home = newHome();
    for (const tv of [a, b]) await checked(tv);
    expect((await create(a, home)).status).toBe(200);
    expect((await join(b, home)).status).toBe(200);
    const removals = Array.from({ length: SEAT_REMOVALS.limit }, (_, i) => new Date(clock - (i + 1) * DAY));
    await client.household.update({ where: { id: home.householdId }, data: { seatRemovals: removals } });
    expect(await erase(tvBody(a))).toStrictEqual({ status: 200, body: { kept: ['trial-used', 'seat'] } });
    expect(await client.seat.findUniqueOrThrow({ where: { tvIdHash: hashOf(a) }, select: { labelNonce: true, labelCt: true } })).toStrictEqual(ERASED_LABEL);
    expect((await client.household.findUniqueOrThrow({ where: { id: home.householdId } })).seatRemovals).toHaveLength(SEAT_REMOVALS.limit);
    // Its records went all the same; the household's other TV reads the seat with no name.
    expect(await client.tvCountry.count({ where: { tvIdHash: hashOf(a) } })).toBe(0);
    const list = await answer(listSeats(licenceDeps(), request('licence/seats', { ...tvBody(b), ...homeBody(home) })));
    const seats = seatListResponseSchema.parse(list.body).seats;
    expect(seats.map((seat) => [seat.self, openSeatLabel(seat.label, home.labelKey)]).sort()).toStrictEqual([[false, null], [true, 'Bedroom']]);
    // Once the oldest removal is 30 days old, pressing again removes it.
    clock = removals[SEAT_REMOVALS.limit - 1]!.getTime() + SEAT_REMOVALS.windowMs;
    expect(await erase(tvBody(a))).toStrictEqual({ status: 200, body: { kept: ['trial-used'] } });
    expect(await client.seat.count({ where: { tvIdHash: hashOf(a) } })).toBe(0);
    expect(await client.syncSlot.count()).toBe(0);
  });

  it('a TV blocked by us, or seated in a frozen household, or naming one: 403 blocked, nothing erased', async () => {
    const [a, b, c] = [newTv(), newTv(), newTv()];
    const home = newHome();
    for (const tv of [a, b, c]) await checked(tv);
    expect((await create(b, home)).status).toBe(200);
    await client.$transaction((tx) => setTvBlockedIn(tx, hashOf(a), true, clock, null));
    expect(await erase(tvBody(a))).toStrictEqual({ status: 403, body: { error: 'blocked' } });
    await client.$transaction((tx) => setHouseholdFrozenIn(tx, home.householdId, true, clock, null));
    expect(await erase(tvBody(b))).toStrictEqual({ status: 403, body: { error: 'blocked' } });
    expect(await erase({ ...tvBody(c), ...homeBody(home) })).toStrictEqual({ status: 403, body: { error: 'blocked' } });
    expect([await client.tvCountry.count(), await client.seat.count()]).toStrictEqual([3, 1]);
    expect(await client.trial.count({ where: { country: { not: null } } })).toBe(3);
    // What is kept can still be read.
    expect((await data(tvBody(a))).status).toBe(200);
  });
});

describe('the usage reports’ erase (POST /v1/telemetry/erase)', () => {
  const INSTALL = toBase64Url(new Uint8Array(16).fill(1));
  const OTHER = toBase64Url(new Uint8Array(16).fill(2));
  const telemetryDeps = (): TelemetryDeps => ({ db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, room: { wait: () => Promise.resolve(null), add: () => undefined } as unknown as TelemetryDeps['room'] });
  const eraseReports = (body: unknown) => answer(eraseTelemetry(telemetryDeps(), request('telemetry/erase', body)));

  it('deletes every report of the install and nothing of another; the same answer when none were kept', async () => {
    const row = (installId: string) => ({ installId, kind: 'start', platform: 'webos', appVersion: '1.1.0', data: {}, at: new Date(T0) });
    await client.telemetryEvent.createMany({ data: [row(INSTALL), row(INSTALL), row(OTHER)] });
    expect(await eraseReports({ installId: INSTALL })).toStrictEqual({ status: 204, body: null });
    expect(await client.telemetryEvent.findMany({ select: { installId: true } })).toStrictEqual([{ installId: OTHER }]);
    expect(await eraseReports({ installId: INSTALL })).toStrictEqual({ status: 204, body: null });
    // Never with the TV's number: a body that carries more than the install number is refused.
    expect((await eraseReports({ installId: INSTALL, tvId: newTv().tvId })).status).toBe(400);
    expect((await eraseReports({ installId: 'short' })).status).toBe(400);
    expect(TELEMETRY_LIMIT.scope).toBe('telemetry');
    expect(telemetryEraseRouteModule.OPTIONS().headers.get('access-control-allow-methods')).toContain('POST');
  });
});
