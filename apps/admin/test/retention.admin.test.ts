import type { MainDb, RetentionId } from '@lablo/web/admin';
import { createMainDb, RETENTION_IDS, RETENTION_RULES, RETENTION_SLACK_MS, retentionFacts, retentionLine, wentOf } from '@lablo/web/admin';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MAIN_ROLE } from './admin-db';

/**
 * The retention proof (RELAY step 94f5), against the main test database, read as `lablo_admin` in a
 * session that refuses any write. The files run one after another (vitest.admin.config.ts), so each
 * test empties the tables the rules read, and every count is exact.
 */

const mainUrl = inject('mainDatabaseUrl');

function readOnlyAs(url: string, role: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role} -c default_transaction_read_only=on`);
  return parsed.toString();
}

let owner: MainDb;
let reader: MainDb;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2033, 5, 1, 10, 0);
const key = (tag: string, fill: string) => `${tag}${fill.repeat(43 - tag.length)}`;
const TV = key('rt', 'T');
const HOMES = [key('rtH', '1'), key('rtH', '2')];
const VOUCHER = key('rtV', 'c');

const limitOf = (id: RetentionId): number => RETENTION_RULES.find((rule) => rule.id === id)!.limitMs;
/** The last instant a row of `id` may hold: older by a millisecond more is past (`<=`). */
const edge = (id: RetentionId): number => NOW - limitOf(id) - RETENTION_SLACK_MS;

async function clear(): Promise<void> {
  // Every table a rule measures (legal task 12's too), children first: other files' rows would age past the limits at `NOW`.
  for (const table of ['TelemetryEvent', 'DiagReport', 'Backup', 'SyncSlot', 'TvCountry', 'BuyerMail', 'Seat', 'Licence', 'WebOrder', 'Voucher', 'Household', 'Trial', 'Subscriber', 'ConsentProof', 'PairSession', 'RemoteCode', 'PaymentStart', 'PaymentIssue', 'BuyerReminder', 'JobRun']) {
    await owner.$executeRawUnsafe(`DELETE FROM "${table}"`);
  }
  await owner.licence.deleteMany({ where: { voucherHash: VOUCHER } });
  await owner.voucher.deleteMany({ where: { codeHash: VOUCHER } });
  await owner.household.deleteMany({ where: { id: { in: HOMES } } });
  await owner.trial.deleteMany({ where: { tvIdHash: TV } });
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

beforeEach(clear);

/** Two rows a rule: one at its edge (past) and one a millisecond younger, plus rows each filter leaves out, older than both. */
async function seed(): Promise<void> {
  const at = (ms: number) => new Date(ms);
  const event = (receivedAt: number) => ({ installId: 'i', kind: 'app_start', platform: 'webos', appVersion: '1.1.0', data: {}, at: at(receivedAt), receivedAt: at(receivedAt) });
  await owner.telemetryEvent.createMany({ data: [event(edge('telemetry')), event(edge('telemetry') + 1)] });
  const report = (code: string, createdAt: number) => ({ code, platform: 'tizen', appVersion: '1.1.0', report: {}, createdAt: at(createdAt) });
  await owner.diagReport.createMany({ data: [report('RT-OLD', edge('reports')), report('RT-NEW', edge('reports') + 1)] });
  // `updatedAt` is Prisma's own on a create: written by SQL.
  for (const [id, updated] of [['rt-b1', edge('backups')], ['rt-b2', edge('backups') + 1]] as const) {
    await owner.$executeRaw`INSERT INTO "Backup" ("lookupId", "writeTokenHash", "size", "createdAt", "updatedAt") VALUES (${id}, 'w', 4, ${at(updated)}::timestamp(3), ${at(updated)}::timestamp(3))`;
  }
  // A household's slots are aged by its latest push: the first's latest is the edge, the second's a millisecond younger.
  await owner.household.createMany({ data: HOMES.map((id) => ({ id, authHash: 'auth' })) });
  const slot = (householdId: string, name: string, updatedAt: number) => ({ householdId, slot: name, rev: 1, blob: `blob-${name}`, size: 4, updatedAt: at(updatedAt) });
  await owner.syncSlot.createMany({
    data: [slot(HOMES[0]!, 's1', edge('sync') - 5 * DAY), slot(HOMES[0]!, 's2', edge('sync')), slot(HOMES[1]!, 's3', edge('sync') - 10 * DAY), slot(HOMES[1]!, 's4', edge('sync') + 1)],
  });
  await owner.trial.create({ data: { tvIdHash: TV, secretHash: 'secret', platform: 'tizen' } });
  const seen = (country: string, lastSeen: number) => ({ tvIdHash: TV, country, firstSeen: at(lastSeen), lastSeen: at(lastSeen) });
  await owner.tvCountry.createMany({ data: [seen('EG', edge('tv-countries')), seen('SA', edge('tv-countries') + 1)] });
  await seedOrders();
  const subscriber = (id: string, createdAt: number, confirmedAt?: number) => ({ id, email: `${id}@example.com`, lang: 'en', confirmTokenHash: `hash-${id}`, createdAt: at(createdAt), confirmedAt: confirmedAt === undefined ? null : at(confirmedAt) });
  await owner.subscriber.createMany({
    data: [subscriber('rt-s1', edge('subscribers')), subscriber('rt-s2', edge('subscribers') + 1), subscriber('rt-s3', edge('subscribers') - 10 * DAY, edge('subscribers') - 9 * DAY)],
  });
  const pair = (id: string, createdAt: number) => ({ id, codeHash: `code-${id}`, tvPk: 'pk', pollTokenHash: 'poll', createdAt: at(createdAt), expiresAt: at(createdAt + 10 * MINUTE) });
  await owner.pairSession.createMany({ data: [pair('rt-p1', edge('pairs')), pair('rt-p2', edge('pairs') + 1)] });
  const remote = (codeHash: string, createdAt: number) => ({ codeHash, room: 'room', tvPk: 'pk', createdAt: at(createdAt), expiresAt: at(createdAt + 10 * MINUTE) });
  await owner.remoteCode.createMany({ data: [remote('rt-r1', edge('remote-codes')), remote('rt-r2', edge('remote-codes') + 1)] });
  await owner.paymentStart.createMany({ data: [{ householdId: 'rt-ps1', tvIdHash: TV, createdAt: at(NOW - 3 * DAY) }, { householdId: 'rt-ps2', tvIdHash: TV, createdAt: at(NOW - DAY) }] });
}

/**
 * The orders: A and B paid at the code mail's edge with their codes still sealed; C used long ago (a
 * licence holds its code) with its code mailed; D and E unused, paid at the year's edge; F unpaid
 * with a sealed code; G and H unpaid at the 30 days' edge; R refunded before any payment, long ago.
 */
async function seedOrders(): Promise<void> {
  const cm = edge('code-mails');
  const uo = edge('unused-orders');
  const up = edge('unpaid-orders');
  const orders: { id: string; createdAt: number; paidAt?: number; refundedAt?: number; sealed?: boolean }[] = [
    { id: 'A', createdAt: cm - MINUTE, paidAt: cm, sealed: true },
    { id: 'B', createdAt: cm, paidAt: cm + 1, sealed: true },
    { id: 'C', createdAt: uo - 10 * DAY, paidAt: uo - 10 * DAY },
    { id: 'D', createdAt: uo - MINUTE, paidAt: uo },
    { id: 'E', createdAt: uo, paidAt: uo + 1 },
    { id: 'F', createdAt: up + 2, sealed: true },
    { id: 'G', createdAt: up },
    { id: 'H', createdAt: up + 1 },
    { id: 'R', createdAt: up - 10 * DAY, refundedAt: up - 9 * DAY },
  ];
  for (const order of orders) {
    const settled = order.paidAt !== undefined || order.refundedAt !== undefined;
    await owner.webOrder.create({
      data: {
        id: `rt-${order.id}`,
        kind: 'one',
        codeHash: order.id === 'C' ? VOUCHER : key(`rtO${order.id}`, 'c'),
        refHash: settled ? key(`rtO${order.id}`, 'r') : null,
        createdAt: new Date(order.createdAt),
        paidAt: order.paidAt === undefined ? null : new Date(order.paidAt),
        refundedAt: order.refundedAt === undefined ? null : new Date(order.refundedAt),
      },
    });
    await owner.buyerMail.create({ data: { id: `rt-m${order.id}`, email: 'buyer@example.com', lang: 'en', orderId: `rt-${order.id}`, sealedCode: order.sealed === true ? 'sealed' : null } });
  }
  await owner.voucher.create({ data: { codeHash: VOUCHER, kind: 'one', maxUses: 1, uses: 1 } });
  await owner.licence.create({ data: { kind: 'one', store: 'voucher', tvIdHash: TV, voucherHash: VOUCHER, receiptHash: key('rtL', 'x'), createdAt: new Date(uo - 9 * DAY) } });
  // "Lost your code?": A's link works a millisecond more, B's has just stopped working.
  await owner.buyerMail.update({ where: { id: 'rt-mA' }, data: { lostTokenHash: 'lost-a', lostLinkAt: new Date(NOW - DAY + 1) } });
  await owner.buyerMail.update({ where: { id: 'rt-mB' }, data: { lostTokenHash: 'lost-b', lostLinkAt: new Date(NOW - DAY) } });
}

describe('the retention proof (RELAY step 94f5)', () => {
  it('holds the privacy text’s limits, in the step’s order, and a slack of one daily run', () => {
    expect(RETENTION_RULES.map((rule) => [rule.id, rule.limitMs / HOUR])).toStrictEqual([
      ['telemetry', 90 * 24],
      ['reports', 30 * 24],
      ['backups', 180 * 24],
      ['sync', 180 * 24],
      ['tv-countries', 365 * 24],
      ['code-mails', 7 * 24],
      ['unused-orders', 365 * 24],
      ['unpaid-orders', 30 * 24],
      ['subscribers', 48],
      ['pairs', 1],
      ['remote-codes', 10 / 60],
      // Legal task 12's end dates (record-ends.ts), in days.
      ['trials', 730 * 24],
      ['vpn-seen', 90 * 24],
      ['countries-next', 90 * 24],
      ['households', 730 * 24],
      ['payment-starts', 30 * 24],
      ['payment-issues', 365 * 24],
      ['order-emails', 7 * 24],
      ['voucher-seals', 90 * 24],
      ['subscribers-confirmed', 730 * 24],
      ['consent-proofs', 1095 * 24],
    ]);
    expect(RETENTION_RULES.map((rule) => rule.id)).toStrictEqual([...RETENTION_IDS]);
    expect(RETENTION_SLACK_MS).toBe(26 * HOUR);
    // Only the buyers' rows are swept by the daily job alone, beside legal task 12's end sweeps (the daily job's only).
    expect(RETENTION_RULES.filter((rule) => !rule.route && rule.sweep === undefined).map((rule) => rule.id)).toStrictEqual(['code-mails', 'unused-orders']);
    expect(RETENTION_RULES.filter((rule) => rule.sweep !== undefined).every((rule) => !rule.route && rule.sweep === rule.id)).toBe(true);
  });

  it('counts each rule’s rows, ages the oldest, and counts as past only rows older than the limit and the slack; each filter keeps its rows', async () => {
    await seed();
    await owner.jobRun.create({ data: { name: 'daily', startedAt: new Date(NOW - 4 * HOUR), finishedAt: new Date(NOW - 4 * HOUR + MINUTE), ok: true, counts: { telemetry: 3, diag: 0, backups: null, syncSlots: 2, codesExpired: 1 } } });
    const facts = await retentionFacts(reader, NOW);
    const age = (id: RetentionId) => limitOf(id) + RETENTION_SLACK_MS;
    expect(facts.lines.map((line) => [line.id, line.rows, line.oldestMs, line.past, line.went])).toStrictEqual([
      ['telemetry', 2, age('telemetry'), 1, 3],
      ['reports', 2, age('reports'), 1, 0],
      ['backups', 2, age('backups'), 1, null],
      // Slots: the first household's two are past (its latest is the edge), the second's two not, however old s3 is.
      ['sync', 4, age('sync'), 2, 2],
      ['tv-countries', 2, age('tv-countries'), 1, null],
      // A and B; C's code was mailed, F was never paid.
      ['code-mails', 2, age('code-mails'), 1, 1],
      // A, B, D and E; C's code is in use.
      ['unused-orders', 4, age('unused-orders'), 1, null],
      // F, G and H; paid orders and the refunded R are not unpaid orders.
      ['unpaid-orders', 3, age('unpaid-orders'), 1, null],
      // The confirmed subscriber is kept.
      ['subscribers', 2, age('subscribers'), 1, null],
      ['pairs', 2, age('pairs'), 1, null],
      ['remote-codes', 2, age('remote-codes'), 1, null],
      // Legal task 12's end dates, all counted only: their past rows are no fault (never red), and they delete nothing.
      // The TV, the households and the voucher are a licence's: not theirs to end.
      ['trials', 0, null, 0, null],
      ['vpn-seen', 0, null, 0, null],
      // Both countries are older than the next text's 90 days.
      ['countries-next', 2, age('tv-countries'), 2, null],
      ['households', 0, null, 0, null],
      ['payment-starts', 2, 3 * DAY, 0, null],
      ['payment-issues', 0, null, 0, null],
      // F, G and H's addresses: their orders were never paid, and are more than 7 days old.
      ['order-emails', 3, age('unpaid-orders'), 3, null],
      ['voucher-seals', 0, null, 0, null],
      // rt-s3, confirmed 9 days before the 48 hours' edge: far from its 730 days.
      ['subscribers-confirmed', 1, age('subscribers') + 9 * DAY, 0, null],
      ['consent-proofs', 0, null, 0, null],
    ]);
    expect(facts.lines.filter((line) => line.counting).map((line) => line.id)).toStrictEqual(RETENTION_RULES.filter((rule) => rule.sweep !== undefined).map((rule) => rule.id));
    expect(facts.lines.filter((line) => line.counting).every((line) => line.went === null && line.would === null)).toBe(true);
    expect(facts.lines.find((line) => line.id === 'sync')!.where).toBe('SyncSlot.updatedAt (the household’s latest)');
    expect(facts.run).toStrictEqual({ startedAt: NOW - 4 * HOUR, finishedAt: NOW - 4 * HOUR + MINUTE, ok: true });
    expect([facts.at, facts.slackMs]).toStrictEqual([NOW, RETENTION_SLACK_MS]);
    expect(facts.lostLinks).toStrictEqual({ limitMs: DAY, live: 1, dead: 1 });
    expect(facts.paymentStarts).toStrictEqual({ rows: 2, oldestMs: 3 * DAY });
  });

  it('reads an empty database and a job that never ran', async () => {
    const facts = await retentionFacts(reader, NOW);
    expect(facts.lines.map((line) => [line.id, line.rows, line.oldestMs, line.past, line.went])).toStrictEqual(RETENTION_IDS.map((id) => [id, 0, null, 0, null]));
    expect([facts.run, facts.lostLinks, facts.paymentStarts]).toStrictEqual([null, { limitMs: DAY, live: 0, dead: 0 }, { rows: 0, oldestMs: null }]);
  });

  it('takes only a number from the run’s counts', () => {
    expect([wentOf(null, 'telemetry'), wentOf({ telemetry: '3' }, 'telemetry'), wentOf({ telemetry: 0 }, 'telemetry'), wentOf({ diag: 4 }, 'telemetry')]).toStrictEqual([null, null, 0, null]);
  });

  it('reads an end sweep’s count under `would` while it only counts, and under `ended` once it deletes (legal task 12)', () => {
    const rule = RETENTION_RULES.find((one) => one.id === 'trials')!;
    const measured = { rows: 3, oldest: new Date(NOW - 800 * DAY), past: 2 };
    const counts = { trials: 9, ended: { trials: 1 }, would: { trials: 2 } };
    const pick = (line: ReturnType<typeof retentionLine>) => [line.counting, line.past, line.went, line.would];
    expect(pick(retentionLine(rule, measured, counts, NOW))).toStrictEqual([true, 2, null, 2]);
    expect(pick(retentionLine(rule, measured, counts, NOW, new Set()))).toStrictEqual([false, 2, 1, null]);
    expect(pick(retentionLine(rule, measured, { would: { trials: 'x' } }, NOW))).toStrictEqual([true, 2, null, null]);
    // A rule of its own keeps reading the top level.
    const telemetry = RETENTION_RULES.find((one) => one.id === 'telemetry')!;
    expect(pick(retentionLine(telemetry, measured, { telemetry: 5, would: { telemetry: 6 } }, NOW))).toStrictEqual([false, 2, 5, null]);
  });
});
