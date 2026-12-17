import type { LicencePolicy } from '@lablo/protocol';
import type { MainDb, StateInputs } from '@lablo/web/admin';
import { CRASHES_SHOWN, LICENCE_PAGE, appHealthFacts, createMainDb, licenceFiltersOf, licenceList, licenceTotals, panelPolicy, releaseFacts, salesFacts, salesPeriodOf, stateInputs, tvStatesOf } from '@lablo/web/admin';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MAIN_ROLE } from './admin-db';

/**
 * Sales and trials, and the licences page (RELAY step 94f4), against the main test database: read as
 * `lablo_admin` in sessions that refuse any write (so a page that wrote would fail here: review line
 * 4). The seeds sit in March 2033 (Cairo is UTC+2 then), far from the other files' clocks, at both
 * sides of Cairo's midnight; the licences carry country AQ, which no other file uses.
 */

const mainUrl = inject('mainDatabaseUrl');

function readOnlyAs(url: string, role: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role} -c default_transaction_read_only=on`);
  return parsed.toString();
}

let owner: MainDb;
let reader: MainDb;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 12:00 in Cairo on Wednesday 9 March 2033; its week began on Sunday the 6th. */
const NOW = Date.UTC(2033, 2, 9, 10, 0);
const utc = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2033, 2, day, hour, minute));

const key = (tag: string, fill: string) => `${tag}${fill.repeat(43 - tag.length)}`;
const TV = {
  paid: key('rp', 'P'), // first seen 23:59 Cairo on the 8th; buys at Samsung
  coded: key('rc', 'C'), // first seen 00:01 Cairo on the 9th; on a code with a paid website order's licence
  batch: key('rb', 'B'), // first seen on the 9th; redeemed a batch code: no paid licence
  second: key('rs', 'S'), // the paid code's second TV, seen long ago
};
const H = { paid: key('rH', 'P'), home: key('rH', 'H'), one: key('rH', 'O'), frozen: key('rH', 'F') };
const ORDER = 'rep-order';
const BATCH = key('rv', 'b');
const MAIL = 'rep-mail';
/** The licences page's TVs, each in one state under `POLICY` (the lock on for country AQ). */
const S = {
  exempt: key('sx', 'X'),
  trial: key('st', 'T'),
  locked: key('sl', 'L'),
  noTrial: key('sn', 'N'),
  movedAway: key('sm', 'M'),
  blocked: key('sb', 'B'),
  frozen: key('sf', 'F'),
  own: key('so', 'O'),
  home1: key('sh', '1'),
  home2: key('sh', '2'),
  oneFirst: key('s1', 'A'),
  oneSecond: key('s1', 'B'),
  refunded: key('sr', 'R'),
};
const TVS = [...Object.values(TV), ...Object.values(S)];
const HOUSEHOLDS = Object.values(H);
const POLICY: LicencePolicy = { rules: [{ id: 'aq', match: { countries: ['AQ'] }, lock: true, from: NOW - 365 * DAY }], trialDays: 42, graceDays: 7, tokenKeys: [key('k', 'k')] };

async function clear(): Promise<void> {
  await owner.dailyStat.deleteMany({ where: { day: { gte: new Date('2033-01-01T00:00:00Z'), lt: new Date('2034-01-01T00:00:00Z') } } });
  await owner.licence.deleteMany({ where: { OR: [{ tvIdHash: { in: TVS } }, { householdId: { in: HOUSEHOLDS } }, { country: 'AQ' }] } });
  await owner.buyerMail.deleteMany({ where: { id: MAIL } });
  await owner.webOrder.deleteMany({ where: { id: ORDER } });
  await owner.voucher.deleteMany({ where: { codeHash: { in: [BATCH, key(ORDER, 'c')] } } });
  await owner.seat.deleteMany({ where: { tvIdHash: { in: TVS } } });
  await owner.household.deleteMany({ where: { id: { in: HOUSEHOLDS } } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
}

let receipt = 0;
const licence = (data: {
  readonly kind: string;
  readonly store: string;
  readonly createdAt: Date;
  readonly tvIdHash?: string;
  readonly householdId?: string;
  readonly refundedAt?: Date;
  readonly voucherHash?: string;
  readonly until?: Date;
  readonly coveredTvIdHash?: string;
  readonly country?: string;
  readonly channel?: string;
  readonly amount?: string;
  readonly currency?: string;
  readonly usd?: string;
}) => owner.licence.create({ data: { ...data, receiptHash: key(`rl${(receipt += 1)}`, 'x') } });
const trial = (tvIdHash: string, firstSeen: Date, extra: object = {}) => ({ tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen, ...extra });
/** A code's TV, seen yesterday (the list counts its household's TVs seen in 35 days). */
const seat = (householdId: string, tvIdHash: string, addedAt: Date) => ({ id: `seat-${tvIdHash.slice(0, 8)}`, householdId, tvIdHash, labelNonce: 'n', labelCt: 'c', addedAt, seenAt: new Date(NOW - DAY) });

/** The sales seeds: two days of totals as the job wrote them, a stale row it would replace, and the live rows of the 8th and the 9th. */
async function seedSales(): Promise<void> {
  const stat = (day: string, metric: string, key_: string, count: number, sum: string | null = null) => ({ day: new Date(`${day}T00:00:00Z`), metric, key: key_, count, sum });
  await owner.dailyStat.createMany({
    data: [
      stat('2033-03-06', 'sales', 'lg|one|SA|SAR', 2, '99.98'),
      stat('2033-03-06', 'sales.usd', 'lg|one|SA', 2, '26.66'),
      stat('2033-03-06', 'refunds', 'lg|one|SA|SAR', 1, '49.99'),
      stat('2033-03-06', 'refunds.usd', 'lg|one|SA', 1, '13.33'),
      stat('2033-03-06', 'trials', 'webos|SA', 3),
      stat('2033-03-06', 'crash', '1.1.0|main|abc', 9),
      stat('2033-03-06', 'day.done', '', 6),
      stat('2033-03-07', 'sales', 'web|home|AE|AED', 1, '91.99'),
      stat('2033-03-07', 'sales.usd', 'web|home|AE', 1, '25.04'),
      stat('2033-03-07', 'orders', 'self', 1),
      stat('2033-03-07', 'day.done', '', 3),
      // The 8th has no marker: the job hasn't written it, so this row is stale and the day is read live.
      stat('2033-03-08', 'sales', 'lg|one|SA|SAR', 50, '2499.50'),
    ],
  });
  await owner.trial.createMany({ data: [trial(TV.paid, utc(8, 21, 59)), trial(TV.coded, utc(8, 22, 1)), trial(TV.batch, utc(9, 8)), trial(TV.second, utc(1, 8))] });
  await owner.household.create({ data: { id: H.paid, authHash: 'auth' } });
  await owner.seat.createMany({ data: [seat(H.paid, TV.coded, utc(9, 8)), seat(H.paid, TV.second, utc(9, 9))] });
  await owner.voucher.createMany({ data: [{ codeHash: BATCH, kind: 'one', maxUses: 1, uses: 1 }, { codeHash: key(ORDER, 'c'), kind: 'home', maxUses: 1, uses: 1 }] });
  // Live: a Samsung sale at 23:59 Cairo on the 8th; a gift order paid at 00:01 on the 9th, its code's licence on the paid code; an LG sale of the 6th refunded today.
  await licence({ kind: 'one', store: 'samsung', createdAt: utc(8, 21, 59), tvIdHash: TV.paid, country: 'US', amount: '12.99', currency: 'USD', usd: '12.99' });
  await owner.webOrder.create({ data: { id: ORDER, kind: 'home', codeHash: key(ORDER, 'c'), refHash: key(ORDER, 'r'), createdAt: utc(8, 21), paidAt: utc(8, 22, 1), amount: '24.99', currency: 'USD', usd: '24.99', country: 'US' } });
  await owner.buyerMail.create({ data: { id: MAIL, email: 'buyer@example.com', lang: 'en', orderId: ORDER, gift: true } });
  await licence({ kind: 'home', store: 'voucher', createdAt: utc(9, 8), householdId: H.paid, voucherHash: key(ORDER, 'c') });
  await licence({ kind: 'one', store: 'voucher', createdAt: utc(9, 8), tvIdHash: TV.batch, voucherHash: BATCH });
  await licence({ kind: 'one', store: 'paymentwall', channel: 'lg', createdAt: utc(6, 10), tvIdHash: TV.second, refundedAt: utc(9, 8), country: 'SA', amount: '49.99', currency: 'SAR', usd: '13.33' });
}

beforeAll(() => {
  owner = createMainDb(mainUrl);
  reader = createMainDb(readOnlyAs(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  await clear();
  await owner.$disconnect();
  await reader.$disconnect();
});

beforeEach(async () => {
  await clear();
});

describe('the sales period', () => {
  it('is this Sunday week by default, and a day, a week, a month or a from-to range of Cairo days on request', () => {
    expect(salesPeriodOf({}, NOW)).toStrictEqual({ kind: 'week', from: '2033-03-06', to: '2033-03-12' });
    // 23:30 UTC on Saturday the 12th is already Sunday the 13th in Cairo: the next week.
    expect(salesPeriodOf({}, Date.UTC(2033, 2, 12, 22, 30))).toStrictEqual({ kind: 'week', from: '2033-03-13', to: '2033-03-19' });
    expect(salesPeriodOf({ period: 'day', day: '2033-03-01' }, NOW)).toStrictEqual({ kind: 'day', from: '2033-03-01', to: '2033-03-01' });
    expect(salesPeriodOf({ period: 'day' }, NOW)).toStrictEqual({ kind: 'day', from: '2033-03-09', to: '2033-03-09' });
    expect(salesPeriodOf({ period: 'week', day: '2033-03-01' }, NOW)).toStrictEqual({ kind: 'week', from: '2033-02-27', to: '2033-03-05' });
    expect(salesPeriodOf({ period: 'month', day: '2033-02-14' }, NOW)).toStrictEqual({ kind: 'month', from: '2033-02-01', to: '2033-02-28' });
    expect(salesPeriodOf({ period: 'month', day: '2032-02-14' }, NOW)).toStrictEqual({ kind: 'month', from: '2032-02-01', to: '2032-02-29' });
    expect(salesPeriodOf({ period: 'month', day: '2032-12-31' }, NOW)).toStrictEqual({ kind: 'month', from: '2032-12-01', to: '2032-12-31' });
    expect(salesPeriodOf({ period: 'range', from: '2032-03-10', to: '2033-03-09' }, NOW)).toStrictEqual({ kind: 'range', from: '2032-03-10', to: '2033-03-09' });
  });

  it('falls back to this week for a wrong day, a reversed range or one over 366 days', () => {
    const week = { kind: 'week', from: '2033-03-06', to: '2033-03-12' };
    expect(salesPeriodOf({ period: 'day', day: '2033-02-30' }, NOW)).toStrictEqual({ kind: 'day', from: '2033-03-09', to: '2033-03-09' });
    expect(salesPeriodOf({ period: 'range', from: '2033-03-09', to: '2033-03-08' }, NOW)).toStrictEqual(week);
    // 2032 has a 29 February: the 8th of March 2032 to the 9th of March 2033 is 367 days.
    expect(salesPeriodOf({ period: 'range', from: '2032-03-08', to: '2033-03-09' }, NOW)).toStrictEqual(week);
    expect(salesPeriodOf({ period: 'range', from: 'x', to: '2033-03-09' }, NOW)).toStrictEqual(week);
    expect(salesPeriodOf({ period: 'year' }, NOW)).toStrictEqual(week);
  });
});

describe('sales and trials (RELAY step 94f4)', () => {
  it('adds the stored days to the days read live (today, and a recent day the job hasn’t written), by channel, product, country and currency', async () => {
    await seedSales();
    const facts = await salesFacts(reader, salesPeriodOf({}, NOW), NOW);
    expect(facts.days).toStrictEqual({ stored: 2, live: ['2033-03-08', '2033-03-09'], missing: [] });
    // 2 LG (the 6th) + 1 website (the 7th) + Samsung (the 8th, live) + the gift order (the 9th, live); the stale row of the 8th is not read.
    expect(facts.total).toStrictEqual({ key: '', sales: 5, refunds: 2, usd: '89.68', refundsUsd: '26.66', rate: 0.4, red: true });
    expect(facts.byChannel).toStrictEqual([
      { key: 'lg', sales: 2, refunds: 2, usd: '26.66', refundsUsd: '26.66' },
      { key: 'web', sales: 2, refunds: 0, usd: '50.03', refundsUsd: '0.00' },
      { key: 'samsung', sales: 1, refunds: 0, usd: '12.99', refundsUsd: '0.00' },
    ]);
    expect(facts.byProduct).toStrictEqual([
      { key: 'home', sales: 2, refunds: 0, usd: '50.03', refundsUsd: '0.00' },
      { key: 'one', sales: 3, refunds: 2, usd: '39.65', refundsUsd: '26.66' },
    ].sort((a, b) => b.sales - a.sales));
    expect(facts.byCountry).toStrictEqual([
      { key: 'SA', sales: 2, refunds: 2, usd: '26.66', refundsUsd: '26.66' },
      { key: 'US', sales: 2, refunds: 0, usd: '37.98', refundsUsd: '0.00' },
      { key: 'AE', sales: 1, refunds: 0, usd: '25.04', refundsUsd: '0.00' },
    ]);
    expect(facts.currencies).toStrictEqual([
      { currency: 'AED', sales: 1, amount: '91.99', refunds: 0, refunded: '0.00' },
      { currency: 'SAR', sales: 2, amount: '99.98', refunds: 2, refunded: '99.98' },
      { currency: 'USD', sales: 2, amount: '37.98', refunds: 0, refunded: '0.00' },
    ]);
    // Trials: 3 stored on the 6th, TV.paid on the 8th and TV.coded and TV.batch on the 9th, read live.
    expect(facts.trials).toBe(6);
    expect(facts.orders).toStrictEqual({ orders: 2, gifts: 1 });
  });

  it('says the refund rate is red only above 6%, and none with no sales', async () => {
    const stat = (day: string, metric: string, count: number) => ({ day: new Date(`${day}T00:00:00Z`), metric, key: 'lg|one|SA', count, sum: '1.00' });
    await owner.dailyStat.createMany({ data: [stat('2033-02-01', 'sales.usd', 50), stat('2033-02-01', 'refunds.usd', 3), stat('2033-02-01', 'day.done', 2), stat('2033-02-02', 'day.done', 0)] });
    const day = async (date: string) => (await salesFacts(reader, salesPeriodOf({ period: 'day', day: date }, NOW), NOW)).total;
    expect(await day('2033-02-01')).toMatchObject({ sales: 50, refunds: 3, rate: 0.06, red: false });
    await owner.dailyStat.update({ where: { day_metric_key: { day: new Date('2033-02-01T00:00:00Z'), metric: 'refunds.usd', key: 'lg|one|SA' } }, data: { count: 4 } });
    expect(await day('2033-02-01')).toMatchObject({ refunds: 4, rate: 0.08, red: true });
    expect(await day('2033-02-02')).toMatchObject({ sales: 0, rate: null, red: false });
  });

  it('keeps the thousandths of a currency with three decimals, and prints them (step 94f6)', async () => {
    const day = new Date('2033-02-03T00:00:00Z');
    await owner.dailyStat.createMany({
      data: [
        { day, metric: 'day.done', key: '', count: 2 },
        { day, metric: 'sales', key: 'web|home|KW|KWD', count: 2, sum: '15.755' },
        { day, metric: 'refunds', key: 'web|home|KW|KWD', count: 1, sum: '7.875' },
        { day, metric: 'sales', key: 'web|one|US|USD', count: 1, sum: '12.99' },
      ],
    });
    const facts = await salesFacts(reader, salesPeriodOf({ period: 'day', day: '2033-02-03' }, NOW), NOW);
    expect(facts.currencies).toStrictEqual([
      { currency: 'KWD', sales: 2, amount: '15.755', refunds: 1, refunded: '7.875' },
      { currency: 'USD', sales: 1, amount: '12.99', refunds: 0, refunded: '0.00' },
    ]);
  });

  it('counts an old day with no totals as missing, and never reads a future day', async () => {
    const stat = (day: string) => ({ day: new Date(`${day}T00:00:00Z`), metric: 'day.done', key: '', count: 0 });
    await owner.dailyStat.createMany({ data: [stat('2033-02-10'), stat('2033-02-11')] });
    const february = await salesFacts(reader, salesPeriodOf({ period: 'month', day: '2033-02-01' }, NOW), NOW);
    expect(february.days.stored).toBe(2);
    expect(february.days.live).toStrictEqual([]);
    expect(february.days.missing).toHaveLength(26);
    expect(february.days.missing[0]).toBe('2033-02-01');
    // This month: from the 2nd (seven days back) the days without totals are read live; the 1st is missing; the 10th on aren't come.
    const march = await salesFacts(reader, salesPeriodOf({ period: 'month' }, NOW), NOW);
    expect(march.days).toStrictEqual({ stored: 0, live: ['2033-03-02', '2033-03-03', '2033-03-04', '2033-03-05', '2033-03-06', '2033-03-07', '2033-03-08', '2033-03-09'], missing: ['2033-03-01'] });
  });

  it('counts trial to purchase (TVs first seen in the period holding a paid licence now) and TVs per paid code', async () => {
    await seedSales();
    const week = salesPeriodOf({}, NOW);
    const facts = await salesFacts(reader, week, NOW);
    // TV.paid (Samsung) and TV.coded (its code holds the paid order's Home) did; TV.batch's batch code is no purchase.
    expect(facts.trialToPurchase).toStrictEqual({ started: 3, paid: 2 });
    const twos = (list: readonly { tvs: number; codes: number }[]) => list.find((row) => row.tvs === 2)?.codes ?? 0;
    // The paid code has two TVs; refund its licence and it no longer counts.
    await owner.licence.updateMany({ where: { householdId: H.paid }, data: { refundedAt: utc(9, 9) } });
    const after = await salesFacts(reader, week, NOW);
    expect(twos(facts.tvsPerCode) - twos(after.tvsPerCode)).toBe(1);
    expect(after.trialToPurchase).toStrictEqual({ started: 3, paid: 1 });
  });
});

/** The licences page's seeds: a TV in each state, and licences of country AQ for the list. */
async function seedLicences(): Promise<void> {
  const recent = new Date(NOW - 10 * DAY);
  const old = new Date(NOW - 100 * DAY);
  const aq = { country: 'AQ', lastAppVersion: '1.1.0' };
  await owner.trial.createMany({
    data: [
      trial(S.exempt, old, { country: 'US' }),
      trial(S.trial, recent, aq),
      trial(S.locked, old, aq),
      trial(S.noTrial, recent, { ...aq, noTrial: true }),
      // It began its trial in AQ ten days ago and checks from the US now: still the trial's country.
      trial(S.movedAway, old, { country: 'US', lockFrom: recent, lockCountry: 'AQ' }),
      trial(S.blocked, recent, { ...aq, blockedAt: recent }),
      trial(S.frozen, recent, aq),
      trial(S.own, old, aq),
      trial(S.home1, old, aq),
      trial(S.home2, old, aq),
      trial(S.oneFirst, old, aq),
      trial(S.oneSecond, recent, aq),
      trial(S.refunded, recent, aq),
    ],
  });
  await owner.household.createMany({ data: [{ id: H.home, authHash: 'a' }, { id: H.one, authHash: 'a' }, { id: H.frozen, authHash: 'a', frozenAt: recent }] });
  await owner.seat.createMany({
    data: [seat(H.home, S.home1, old), seat(H.home, S.home2, recent), seat(H.one, S.oneFirst, old), seat(H.one, S.oneSecond, recent), { ...seat(H.frozen, S.frozen, recent), seenAt: new Date(NOW - 40 * DAY) }],
  });
  await licence({ kind: 'one', store: 'fake', createdAt: old, tvIdHash: S.blocked, country: 'AQ' });
  await licence({ kind: 'one', store: 'samsung', createdAt: old, tvIdHash: S.own, country: 'AQ' });
  await licence({ kind: 'home', store: 'paymentwall', createdAt: old, householdId: H.home, country: 'AQ' });
  await licence({ kind: 'one', store: 'paymentwall', createdAt: old, householdId: H.one, coveredTvIdHash: S.oneFirst, country: 'AQ' });
  await licence({ kind: 'one', store: 'paymentwall', createdAt: old, tvIdHash: S.refunded, refundedAt: recent, country: 'AQ' });
  await licence({ kind: 'pass', store: 'fake', createdAt: old, tvIdHash: S.exempt, until: recent, country: 'AQ' });
  await licence({ kind: 'one', store: 'fake', createdAt: old, householdId: H.frozen, country: 'AQ' });
}

describe('the licences page (RELAY step 94f4)', () => {
  it('gives each TV the licence check’s state, from its last check, writing nothing', async () => {
    await seedLicences();
    const inputs = await stateInputs(reader);
    const states = tvStatesOf(inputs, POLICY, NOW);
    expect(Object.fromEntries(Object.entries(S).map(([name, tv]) => [name, states.get(tv)]))).toStrictEqual({
      exempt: 'exempt',
      trial: 'trial',
      locked: 'locked',
      noTrial: 'locked',
      movedAway: 'trial',
      blocked: 'blocked',
      frozen: 'blocked',
      own: 'licensed',
      home1: 'licensed',
      home2: 'licensed',
      oneFirst: 'licensed',
      oneSecond: 'trial',
      refunded: 'trial',
    });
    // With no policy (production's today), no TV is in a trial or locked.
    const off = tvStatesOf(inputs, null, NOW);
    expect([S.trial, S.locked, S.noTrial, S.movedAway, S.oneSecond].map((tv) => off.get(tv))).toStrictEqual(['exempt', 'exempt', 'exempt', 'exempt', 'exempt']);
    expect([S.blocked, S.own].map((tv) => off.get(tv))).toStrictEqual(['blocked', 'licensed']);
  });

  it('counts the totals from those states, the active licences and the frozen households', async () => {
    await seedLicences();
    const inputs: StateInputs = await stateInputs(reader);
    const totals = await licenceTotals(reader, POLICY, NOW);
    const counted = { licensed: 0, trial: 0, locked: 0, blocked: 0, exempt: 0 };
    for (const state of tvStatesOf(inputs, POLICY, NOW).values()) counted[state] += 1;
    expect(totals.tvs).toStrictEqual(counted);
    expect(totals.frozenHouseholds).toBe(inputs.frozen.size);
    expect(totals.lockOn).toBe(true);
    expect((await licenceTotals(reader, null, NOW)).lockOn).toBe(false);
    // A policy whose only rule leaves the lock off locks no TV either.
    expect((await licenceTotals(reader, { ...POLICY, rules: [{ id: 'off', match: {}, lock: false }] }, NOW)).lockOn).toBe(false);
    // Removing the seeds takes away 5 active licences (the refunded one and the ended pass aren't), 4 licensed TVs and the frozen household.
    await clear();
    const less = await licenceTotals(reader, POLICY, NOW);
    expect(totals.activeLicences - less.activeLicences).toBe(5);
    expect(totals.tvs.licensed - less.tvs.licensed).toBe(4);
    expect(totals.frozenHouseholds - less.frozenHouseholds).toBe(1);
  });

  it('lists licences newest first with their household’s TVs seen in 35 days, filtered by store, kind, platform, country and state', async () => {
    await seedLicences();
    // A licence sold elsewhere: the country filter, given in lower case, leaves it out.
    await licence({ kind: 'one', store: 'fake', createdAt: new Date(NOW - DAY), tvIdHash: S.locked, country: 'SA' });
    const list = (params: Record<string, string>) => licenceList(reader, licenceFiltersOf({ country: 'aq', ...params }), NOW);
    const all = await list({});
    expect(all.total).toBe(7);
    expect((await licenceList(reader, licenceFiltersOf({ country: 'sa' }), NOW)).rows.map((row) => row.tvIdHash)).toStrictEqual([S.locked]);
    expect(all.rows.map((row) => row.kind)).toStrictEqual(['one', 'pass', 'one', 'one', 'home', 'one', 'one']);
    const home = all.rows.find((row) => row.householdId === H.home);
    expect(home).toMatchObject({ kind: 'home', store: 'paymentwall', tvIdHash: null, platform: null, state: 'active', activeTvs: 2 });
    // A One that names its TV: the platform is the covered TV's.
    expect(all.rows.find((row) => row.householdId === H.one)).toMatchObject({ coveredTvIdHash: S.oneFirst, platform: 'tizen', activeTvs: 2 });
    expect(all.rows.find((row) => row.householdId === H.frozen)).toMatchObject({ activeTvs: 0, platform: null });
    expect(all.rows.find((row) => row.tvIdHash === S.own)).toMatchObject({ activeTvs: null });
    expect((await list({ store: 'fake' })).total).toBe(3);
    expect((await list({ kind: 'home' })).total).toBe(1);
    expect((await list({ state: 'refunded' })).rows.map((row) => row.tvIdHash)).toStrictEqual([S.refunded]);
    expect((await list({ state: 'ended' })).rows.map((row) => row.kind)).toStrictEqual(['pass']);
    expect((await list({ state: 'active' })).total).toBe(5);
    expect((await list({ platform: 'tizen' })).total).toBe(5);
    expect((await list({ platform: 'webos' })).total).toBe(0);
    // An unknown filter value is no filter.
    expect((await list({ store: 'shop', state: 'gone' })).total).toBe(7);
  });

  it('ends a pass at the very instant its end comes: ended, no longer active, in the list and its filters alike', async () => {
    await owner.trial.create({ data: trial(S.own, new Date(NOW - DAY)) });
    await licence({ kind: 'pass', store: 'fake', createdAt: new Date(NOW - DAY), tvIdHash: S.own, until: new Date(NOW), country: 'AQ' });
    const list = (params: Record<string, string>, at: number) => licenceList(reader, licenceFiltersOf({ country: 'AQ', ...params }), at);
    expect((await list({}, NOW)).rows.map((row) => row.state)).toStrictEqual(['ended']);
    expect((await list({ state: 'ended' }, NOW)).total).toBe(1);
    expect((await list({ state: 'active' }, NOW)).total).toBe(0);
    // A millisecond before, it was active.
    expect((await list({ state: 'active' }, NOW - 1)).rows.map((row) => row.state)).toStrictEqual(['active']);
    expect((await list({ state: 'ended' }, NOW - 1)).total).toBe(0);
  });

  it('pages by 100, the last page at most', async () => {
    await owner.trial.create({ data: trial(S.own, new Date(NOW - DAY)) });
    await owner.licence.createMany({ data: Array.from({ length: LICENCE_PAGE + 1 }, (_, i) => ({ kind: 'one', store: 'fake', tvIdHash: S.own, receiptHash: key(`rpg${i}`, 'p'), country: 'AQ' })) });
    const page = (n: string) => licenceList(reader, licenceFiltersOf({ country: 'AQ', page: n }), NOW);
    const first = await page('1');
    expect(first).toMatchObject({ total: LICENCE_PAGE + 1, page: 1, pages: 2 });
    expect(first.rows).toHaveLength(LICENCE_PAGE);
    const second = await page('2');
    expect(second.rows).toHaveLength(1);
    expect(BigInt(second.rows[0]!.id) < BigInt(first.rows.at(-1)!.id)).toBe(true);
    expect((await page('9')).page).toBe(2);
    expect((await page('0')).page).toBe(1);
  });

  it('takes the policy from the live config, with the panel’s own read', async () => {
    // No release in this database: the bundled file's policy, whose rules lock no TV.
    expect((await panelPolicy(reader, true))?.rules.some((rule) => rule.lock) ?? false).toBe(false);
  });
});

describe('the release tracker’s crash rates (RELAY step 94h2)', () => {
  it('sum the 7 days before today that have totals, per version across platforms', async () => {
    await seedHealth();
    const stat = (day: string, metric: string, key_: string, count: number) => ({ day: new Date(`${day}T00:00:00Z`), metric, key: key_, count });
    await owner.dailyStat.createMany({
      data: [
        // The window's first day counts; the day before it and today don't.
        stat('2033-03-02', 'day.done', '', 1),
        stat('2033-03-02', 'telemetry.tvs', 'webos|1.2.0', 4),
        stat('2033-03-01', 'day.done', '', 1),
        stat('2033-03-01', 'crash', '1.1.0|player|abc123abc123', 100),
        stat('2033-03-09', 'day.done', '', 1),
        stat('2033-03-09', 'crash', '1.1.0|player|abc123abc123', 100),
      ],
    });
    const facts = await releaseFacts(reader, NOW);
    expect(facts.today).toBe('2033-03-09');
    expect(facts.window).toStrictEqual({ from: '2033-03-02', to: '2033-03-08', stored: 3 });
    // 1.1.0: 2 + 3 crashes over 5 + 7 Samsung and 2 LG TV-days; the 8th's unmarked rows aren't read.
    expect(facts.crashes).toStrictEqual([
      { version: '1.2.0', crashes: 0, tvDays: 4, perHundred: 0 },
      { version: '1.1.0', crashes: 5, tvDays: 14, perHundred: 500 / 14 },
      { version: '1.0.0', crashes: 1, tvDays: 3, perHundred: 100 / 3 },
    ]);
  });

  it('have none in a week without totals', async () => {
    const facts = await releaseFacts(reader, NOW);
    expect(facts.window.stored).toBe(0);
    expect(facts.crashes).toStrictEqual([]);
  });
});

/** The reports' totals as the daily job writes them: the 6th and the 7th marked done, a stale unmarked row on the 8th. */
async function seedHealth(): Promise<void> {
  const stat = (day: string, metric: string, key_: string, count: number) => ({ day: new Date(`${day}T00:00:00Z`), metric, key: key_, count });
  await owner.dailyStat.createMany({
    data: [
      stat('2033-03-06', 'day.done', '', 9),
      stat('2033-03-06', 'telemetry.tvs', 'tizen|1.1.0', 5),
      stat('2033-03-06', 'funnel', 'install', 3),
      stat('2033-03-06', 'play', 'live|avplay|ok', 10),
      stat('2033-03-06', 'stall', 'recovered', 3),
      stat('2033-03-06', 'crash', '1.1.0|player|abc123abc123', 2),
      stat('2033-03-06', 'epg', '75-100', 3),
      stat('2033-03-07', 'day.done', '', 12),
      stat('2033-03-07', 'telemetry.tvs', 'tizen|1.1.0', 7),
      stat('2033-03-07', 'telemetry.tvs', 'tizen|1.0.0', 3),
      stat('2033-03-07', 'telemetry.tvs', 'webos|1.1.0', 2),
      stat('2033-03-07', 'capability', 'hevc=yes', 4),
      stat('2033-03-07', 'capability', 'chromium=68', 2),
      stat('2033-03-07', 'funnel', 'install', 2),
      stat('2033-03-07', 'funnel', 'first_play', 1),
      stat('2033-03-07', 'play', 'live|avplay|network', 2),
      stat('2033-03-07', 'play', 'vod|html5|ok', 5),
      stat('2033-03-07', 'stall', 'recovered', 1),
      stat('2033-03-07', 'stall', 'lost', 1),
      stat('2033-03-07', 'crash', '1.1.0|player|abc123abc123', 3),
      stat('2033-03-07', 'crash', '1.0.0|boot|def456def456', 1),
      stat('2033-03-08', 'telemetry.tvs', 'tizen|9.9.9', 50),
      stat('2033-03-08', 'crash', '9.9.9|boot|ffffffffffff', 40),
    ],
  });
}

describe('app health (RELAY step 94f5)', () => {
  it('sums the reports’ events over the period’s days with totals, and counts TVs on its last one', async () => {
    await seedHealth();
    const facts = await appHealthFacts(reader, salesPeriodOf({}, NOW), NOW);
    // This week before today: the 6th and 7th have totals, the 8th has none (its stale rows aren't read).
    expect(facts.days).toStrictEqual({ stored: 2, missing: ['2033-03-08'] });
    expect(facts.lastDay).toBe('2033-03-07');
    expect(facts.reporting).toStrictEqual({
      total: 12,
      versions: [
        { platform: 'tizen', version: '1.1.0', tvs: 7, share: 0.7 },
        { platform: 'tizen', version: '1.0.0', tvs: 3, share: 0.3 },
        { platform: 'webos', version: '1.1.0', tvs: 2, share: 1 },
      ],
    });
    expect(facts.funnel).toStrictEqual([
      { step: 'install', count: 5 },
      { step: 'first_source', count: 0 },
      { step: 'first_play', count: 1 },
      { step: 'return_d7', count: 0 },
      { step: 'trial_start', count: 0 },
      { step: 'locked', count: 0 },
    ]);
    expect(facts.plays).toStrictEqual([
      { mode: 'live', engine: 'avplay', plays: 12, failed: 2 },
      { mode: 'vod', engine: 'html5', plays: 5, failed: 0 },
    ]);
    expect(facts.playErrors).toStrictEqual([{ kind: 'network', count: 2 }]);
    expect(facts.stalls).toStrictEqual({ recovered: 4, lost: 1 });
    expect(facts.crashes).toStrictEqual({
      total: 6,
      top: [
        { version: '1.1.0', where: 'player', signature: 'abc123abc123', count: 5 },
        { version: '1.0.0', where: 'boot', signature: 'def456def456', count: 1 },
      ],
    });
    expect(facts.capabilities).toStrictEqual([
      { probe: 'chromium', value: '68', tvs: 2 },
      { probe: 'hevc', value: 'yes', tvs: 4 },
    ]);
    expect(facts.guide).toStrictEqual([{ bucket: '75-100', count: 3 }]);
  });

  it('reads no report of today, and a period with no totals says so', async () => {
    await seedHealth();
    const stat = { day: new Date('2033-03-09T00:00:00Z'), metric: 'day.done', key: '', count: 1 };
    await owner.dailyStat.createMany({ data: [stat, { ...stat, metric: 'telemetry.tvs', key: 'tizen|1.2.0', count: 9 }] });
    const today = await appHealthFacts(reader, salesPeriodOf({ period: 'day', day: '2033-03-09' }, NOW), NOW);
    expect(today.days).toStrictEqual({ stored: 0, missing: [] });
    expect(today.lastDay).toBeNull();
    expect(today.reporting).toStrictEqual({ total: 0, versions: [] });
    expect(today.crashes).toStrictEqual({ total: 0, top: [] });
    expect(today.funnel.every((line) => line.count === 0)).toBe(true);
    // The 6th alone: its own last day.
    const sixth = await appHealthFacts(reader, salesPeriodOf({ period: 'day', day: '2033-03-06' }, NOW), NOW);
    expect(sixth.lastDay).toBe('2033-03-06');
    expect(sixth.reporting.total).toBe(5);
  });

  it('lists at most 20 crash signatures, the most frequent first', async () => {
    const stat = (signature: string, count: number) => ({ day: new Date('2033-03-07T00:00:00Z'), metric: 'crash', key: `1.1.0|player|${signature}`, count });
    await owner.dailyStat.createMany({
      data: [{ day: new Date('2033-03-07T00:00:00Z'), metric: 'day.done', key: '', count: 22 }, ...Array.from({ length: CRASHES_SHOWN + 1 }, (_, i) => stat(`sig${String(i).padStart(9, '0')}`, i + 1))],
    });
    const facts = await appHealthFacts(reader, salesPeriodOf({}, NOW), NOW);
    expect(facts.crashes.total).toBe(((CRASHES_SHOWN + 1) * (CRASHES_SHOWN + 2)) / 2);
    expect(facts.crashes.top).toHaveLength(CRASHES_SHOWN);
    expect(facts.crashes.top[0]).toMatchObject({ signature: 'sig000000020', count: CRASHES_SHOWN + 1 });
    expect(facts.crashes.top.at(-1)).toMatchObject({ count: 2 });
  });

  it('counts the active TVs now (a check within 35 days) by platform and version, every TV, with the job’s own SQL', async () => {
    const before = await appHealthFacts(reader, salesPeriodOf({}, NOW), NOW);
    const check = (days: number) => new Date(NOW - days * DAY);
    await owner.trial.createMany({
      data: [
        trial(S.own, check(100), { lastCheckAt: check(1), lastAppVersion: '7.7.1' }),
        trial(S.trial, check(100), { lastCheckAt: check(34), lastAppVersion: '7.7.1' }),
        trial(S.locked, check(100), { lastCheckAt: check(36), lastAppVersion: '7.7.1' }),
        trial(S.exempt, check(100), { platform: 'webos', lastCheckAt: check(1), lastAppVersion: '7.7.2' }),
        trial(S.noTrial, check(100), { lastCheckAt: check(1) }),
      ],
    });
    const after = await appHealthFacts(reader, salesPeriodOf({}, NOW), NOW);
    expect(after.active.total - before.active.total).toBe(4);
    const tvsOf = (facts: typeof after, platform: string, version: string) => facts.active.versions.find((line) => line.platform === platform && line.version === version)?.tvs ?? 0;
    expect(tvsOf(after, 'tizen', '7.7.1')).toBe(2);
    expect(tvsOf(after, 'webos', '7.7.2')).toBe(1);
    // A TV that never told its version is counted under "-".
    expect(tvsOf(after, 'tizen', '-') - tvsOf(before, 'tizen', '-')).toBe(1);
  });
});
