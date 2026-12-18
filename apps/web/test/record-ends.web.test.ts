import { RECORD_END_DAYS, RETENTION_NEXT } from '@lablo/protocol/legal-common';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import { keyedHash } from '../src/server/mail-token';
import type { EndDeps, SweepId } from '../src/server/record-ends';
import { CONSENT_PROOF_LABEL, COUNTING_SWEEPS, END_SWEEP_IDS, END_SWEEPS, endSweeps } from '../src/server/record-ends';
import { DAILY_LIMITS, COUNTING_SWEEPS as DAILY_COUNTING } from '../src/server/daily';

/**
 * Every record has an end date (legal task 12), against a real Postgres: for each, a row one day
 * before its end stays, one a day past it goes, and the exceptions its rule names stay. While the
 * sweep is in `COUNTING_SWEEPS` (all of them, until the owner's yes) nothing goes, and `would` says
 * how many would have.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const DAY = 86_400_000;
const NOW = Date.UTC(2029, 6, 1, 6, 0, 0);
const SECRET = 'mail-secret-s15-made-up-for-the-tests';
const ago = (days: number): Date => new Date(NOW - days * DAY);

const TABLES = ['BuyerMail', 'BuyerReminder', 'PaymentStart', 'PaymentIssue', 'WebOrder', 'Licence', 'Seat', 'SyncSlot', 'Household', 'Voucher', 'TvCountry', 'TermsAgreement', 'Trial', 'Subscriber', 'ConsentProof'];
async function wipe(): Promise<void> {
  for (const table of TABLES) await raw.query(`DELETE FROM "${table}"`);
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

let logged: string[];
beforeEach(async () => {
  await wipe();
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args.map(String).join(' '));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const deps = (secret: () => string = () => SECRET): EndDeps => ({ db: () => client, secret });
const only = (id: SweepId): ReadonlySet<SweepId> => new Set(END_SWEEP_IDS.filter((other) => other !== id));
const days = (id: SweepId): number => END_SWEEPS.find((sweep) => sweep.id === id)?.days ?? Number.NaN;

const keys = async (sql: string): Promise<string[]> => (await raw.query<{ k: string }>(sql)).rows.map((row) => String(row.k)).sort();

const trial = (tvIdHash: string, data: { lastCheckAt?: Date | null; firstSeen?: Date; blockedAt?: Date; vpnSeenAt?: Date } = {}) =>
  client.trial.create({ data: { tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen: data.firstSeen ?? ago(10), lastCheckAt: data.lastCheckAt === undefined ? ago(1) : data.lastCheckAt, ...(data.blockedAt === undefined ? {} : { blockedAt: data.blockedAt }), ...(data.vpnSeenAt === undefined ? {} : { vpnSeenAt: data.vpnSeenAt }) } });
const household = (id: string, data: { createdAt?: Date; frozenAt?: Date; movedTo?: string } = {}) => client.household.create({ data: { id, authHash: 'auth', createdAt: data.createdAt ?? ago(2000), ...data } });
const seat = async (householdId: string, tvIdHash: string, seenAt: Date) => {
  await trial(tvIdHash, { lastCheckAt: seenAt });
  await client.seat.create({ data: { id: `seat-${tvIdHash}`, householdId, tvIdHash, labelNonce: 'n', labelCt: 'c', seenAt } });
};
let receipt = 0;
const licence = (owner: { householdId: string } | { tvIdHash: string }, data: { coveredTvIdHash?: string; refundedAt?: Date } = {}) => {
  receipt += 1;
  return client.licence.create({ data: { kind: 'one', store: 'fake', receiptHash: `r${receipt}`, ...owner, ...data } });
};
const order = (id: string, createdAt: Date, data: { paid?: boolean; codeHash?: string; sealed?: boolean } = {}) =>
  client.webOrder.create({
    data: {
      id,
      kind: 'one',
      codeHash: data.codeHash ?? `code-${id}`,
      createdAt,
      ...(data.paid === true ? { paidAt: createdAt, refHash: `ref-${id}` } : {}),
      ...(data.sealed === true ? { adminSealedCode: 'sealed', adminSealKeyId: 'key' } : {}),
    },
  });

interface Case {
  readonly id: SweepId;
  readonly seed: () => Promise<void>;
  /** The rows the case looks at, as keys. */
  readonly state: () => Promise<string[]>;
  /** What stays once the sweep acts. */
  readonly after: readonly string[];
  /** How many it acts on. */
  readonly due: number;
}

const CASES: readonly Case[] = [
  {
    id: 'trials',
    seed: async () => {
      await trial('young', { lastCheckAt: ago(RECORD_END_DAYS.trial - 1), firstSeen: ago(3000) });
      await trial('old', { lastCheckAt: ago(RECORD_END_DAYS.trial + 1) });
      await trial('never-checked', { lastCheckAt: null, firstSeen: ago(RECORD_END_DAYS.trial + 1) });
      await client.termsAgreement.create({ data: { tvIdHash: 'old', kind: 'terms', version: '2026-12-16', lang: 'en', agreedAt: ago(3000) } });
      await client.tvCountry.create({ data: { tvIdHash: 'old', country: 'EG', firstSeen: ago(3000), lastSeen: ago(1) } });
      // The exceptions, as old: blocked, a licence's owner, a licence's covered TV, a seated TV.
      await trial('blocked', { lastCheckAt: ago(RECORD_END_DAYS.trial + 1), blockedAt: ago(3000) });
      await trial('licensed', { lastCheckAt: ago(RECORD_END_DAYS.trial + 1) });
      await licence({ tvIdHash: 'licensed' }, { refundedAt: ago(3000) });
      await household('h', { createdAt: ago(1) });
      await trial('covered', { lastCheckAt: ago(RECORD_END_DAYS.trial + 1) });
      await licence({ householdId: 'h' }, { coveredTvIdHash: 'covered' });
      await seat('h', 'seated', ago(RECORD_END_DAYS.trial + 1));
    },
    state: async () => [
      ...(await keys('SELECT "tvIdHash" AS k FROM "Trial"')),
      ...(await keys(`SELECT 'agreement ' || "tvIdHash" AS k FROM "TermsAgreement"`)),
      ...(await keys(`SELECT 'country ' || "tvIdHash" AS k FROM "TvCountry"`)),
    ],
    after: ['blocked', 'covered', 'licensed', 'seated', 'young'],
    due: 2,
  },
  {
    id: 'vpn-seen',
    seed: async () => {
      await trial('young', { vpnSeenAt: ago(RECORD_END_DAYS.vpnSeen - 1) });
      await trial('old', { vpnSeenAt: ago(RECORD_END_DAYS.vpnSeen + 1) });
      await trial('never', {});
    },
    // The row stays; only its date goes.
    state: async () => [...(await keys('SELECT "tvIdHash" AS k FROM "Trial"')), ...(await keys(`SELECT 'vpn ' || "tvIdHash" AS k FROM "Trial" WHERE "vpnSeenAt" IS NOT NULL`))],
    after: ['never', 'old', 'young', 'vpn young'],
    due: 1,
  },
  {
    id: 'countries-next',
    seed: async () => {
      await trial('tv');
      await client.tvCountry.create({ data: { tvIdHash: 'tv', country: 'EG', firstSeen: ago(400), lastSeen: ago(RETENTION_NEXT.country - 1) } });
      await client.tvCountry.create({ data: { tvIdHash: 'tv', country: 'SA', firstSeen: ago(400), lastSeen: ago(RETENTION_NEXT.country + 1) } });
    },
    state: async () => [...(await keys('SELECT "tvIdHash" AS k FROM "Trial"')), ...(await keys(`SELECT "country" AS k FROM "TvCountry"`))],
    after: ['EG', 'tv'],
    due: 1,
  },
  {
    id: 'households',
    seed: async () => {
      const end = RECORD_END_DAYS.household;
      await household('h-young');
      await seat('h-young', 'tv-young', ago(end - 1));
      // An old one with every child: its address, payment start, reminder claim and seats go with it; its TVs' records stay (their own sweep).
      await household('h-old');
      await seat('h-old', 'tv-old-1', ago(end + 1));
      await seat('h-old', 'tv-old-2', ago(end + 5));
      await client.buyerMail.create({ data: { id: 'mail-h-old', email: 'buyer@example.com', lang: 'en', householdId: 'h-old' } });
      await client.paymentStart.create({ data: { householdId: 'h-old', tvIdHash: 'tv-old-1', createdAt: ago(end + 1) } });
      await client.buyerReminder.create({ data: { owner: 'h-old', recipientHash: 'x', endsAt: ago(end + 30), stage: 7 } });
      await household('h-empty', { createdAt: ago(end + 1) });
      // The exceptions, as old: a refunded licence (a payment record), frozen, where another moved, with files.
      await household('h-refunded', { createdAt: ago(end + 1) });
      await licence({ householdId: 'h-refunded' }, { refundedAt: ago(end + 1) });
      await household('h-frozen', { createdAt: ago(end + 1), frozenAt: ago(end + 1) });
      await household('h-target', { createdAt: ago(end + 1) });
      await household('h-moved', { createdAt: ago(1), movedTo: 'h-target' });
      await household('h-files', { createdAt: ago(end + 1) });
      await client.syncSlot.create({ data: { householdId: 'h-files', slot: 's', rev: 1, blob: 'b', size: 1, updatedAt: ago(1) } });
    },
    state: async () => [
      ...(await keys('SELECT "id" AS k FROM "Household"')),
      ...(await keys(`SELECT 'seat ' || "tvIdHash" AS k FROM "Seat"`)),
      ...(await keys(`SELECT 'tv ' || "tvIdHash" AS k FROM "Trial"`)),
      ...(await keys(`SELECT 'mail ' || "id" AS k FROM "BuyerMail"`)),
      ...(await keys(`SELECT 'start ' || "householdId" AS k FROM "PaymentStart"`)),
      ...(await keys(`SELECT 'reminder ' || "owner" AS k FROM "BuyerReminder"`)),
    ],
    after: ['h-files', 'h-frozen', 'h-moved', 'h-refunded', 'h-target', 'h-young', 'seat tv-young', 'tv tv-old-1', 'tv tv-old-2', 'tv tv-young'],
    due: 2,
  },
  {
    id: 'payment-starts',
    seed: async () => {
      await client.paymentStart.create({ data: { householdId: 'young', tvIdHash: 'tv', createdAt: ago(RECORD_END_DAYS.paymentStart - 1) } });
      await client.paymentStart.create({ data: { householdId: 'old', tvIdHash: 'tv', createdAt: ago(RECORD_END_DAYS.paymentStart + 1) } });
    },
    state: () => keys('SELECT "householdId" AS k FROM "PaymentStart"'),
    after: ['young'],
    due: 1,
  },
  {
    id: 'payment-issues',
    seed: async () => {
      await client.paymentIssue.create({ data: { kind: 'paid_twice', store: 'fake', refHash: 'young', at: ago(RECORD_END_DAYS.paymentIssue - 1) } });
      await client.paymentIssue.create({ data: { kind: 'refund_asked', store: 'fake', refHash: 'old', at: ago(RECORD_END_DAYS.paymentIssue + 1) } });
    },
    state: () => keys('SELECT "refHash" AS k FROM "PaymentIssue"'),
    after: ['young'],
    due: 1,
  },
  {
    id: 'order-emails',
    seed: async () => {
      const end = RETENTION_NEXT.orderEmail;
      await order('o-young', ago(end - 1));
      await order('o-old', ago(end + 1));
      await order('o-paid', ago(end + 1), { paid: true });
      for (const id of ['o-young', 'o-old', 'o-paid']) await client.buyerMail.create({ data: { id: `mail-${id}`, email: 'buyer@example.com', lang: 'en', orderId: id } });
    },
    // The order itself stays (its own 30 days).
    state: async () => [...(await keys('SELECT "id" AS k FROM "WebOrder"')), ...(await keys('SELECT "id" AS k FROM "BuyerMail"'))],
    after: ['mail-o-paid', 'mail-o-young', 'o-old', 'o-paid', 'o-young'],
    due: 1,
  },
  {
    id: 'voucher-seals',
    seed: async () => {
      const end = RECORD_END_DAYS.voucherSeal;
      const voucher = (codeHash: string, data: { maxUses?: number; uses: number; lastUsedAt?: Date; createdAt?: Date }) =>
        client.voucher.create({ data: { codeHash, kind: 'one', maxUses: data.maxUses ?? 1, uses: data.uses, lastUsedAt: data.lastUsedAt ?? null, createdAt: data.createdAt ?? ago(3000), sealedCode: 'sealed', sealKeyId: 'key' } });
      await voucher('young', { uses: 1, lastUsedAt: ago(end - 1) });
      await voucher('old', { uses: 1, lastUsedAt: ago(end + 1) });
      await order('o-old', ago(3000), { paid: true, codeHash: 'old', sealed: true });
      // Used before `lastUsedAt` was kept: its licence dates the use.
      await voucher('old-unstamped', { uses: 1 });
      await client.licence.create({ data: { kind: 'one', store: 'voucher', receiptHash: 'unstamped', voucherHash: 'old-unstamped', tvIdHash: (await trial('tv')).tvIdHash, createdAt: ago(end + 1) } });
      // The exceptions: an unused code, and a code for more than one use.
      await voucher('unused', { uses: 0 });
      await voucher('shared', { maxUses: 5, uses: 1, lastUsedAt: ago(end + 1) });
    },
    // Every row stays; only the sealed copies go.
    state: async () => [
      ...(await keys('SELECT "codeHash" AS k FROM "Voucher"')),
      ...(await keys(`SELECT 'sealed ' || "codeHash" AS k FROM "Voucher" WHERE "sealedCode" IS NOT NULL AND "sealKeyId" IS NOT NULL`)),
      ...(await keys(`SELECT 'order ' || "id" AS k FROM "WebOrder"`)),
      ...(await keys(`SELECT 'order sealed ' || "id" AS k FROM "WebOrder" WHERE "adminSealedCode" IS NOT NULL AND "adminSealKeyId" IS NOT NULL`)),
    ],
    after: ['old', 'old-unstamped', 'shared', 'unused', 'young', 'sealed shared', 'sealed unused', 'sealed young', 'order o-old'],
    due: 2,
  },
  {
    id: 'subscribers-confirmed',
    seed: async () => {
      const subscriber = (id: string, confirmedAt: Date | null) => client.subscriber.create({ data: { id, email: `${id}@example.com`, lang: 'ar', confirmTokenHash: `t-${id}`, createdAt: ago(3000), confirmedAt } });
      await subscriber('young', ago(RECORD_END_DAYS.subscriber - 1));
      await subscriber('old', ago(RECORD_END_DAYS.subscriber + 1));
      // Not this sweep's: an unconfirmed address goes after 48 hours (`sweepSubscribers`).
      await subscriber('unconfirmed', null);
    },
    state: async () => [
      ...(await keys('SELECT "id" AS k FROM "Subscriber"')),
      ...(await keys(`SELECT 'proof ' || "emailHash" || ' ' || "lang" || ' ' || to_char("confirmedAt", 'YYYY-MM-DD') || ' ' || to_char("stoppedAt", 'YYYY-MM-DD') AS k FROM "ConsentProof"`)),
    ],
    after: ['unconfirmed', 'young', `proof ${keyedHash(CONSENT_PROOF_LABEL, 'old@example.com', SECRET)} ar ${ago(RECORD_END_DAYS.subscriber + 1).toISOString().slice(0, 10)} 2029-07-01`],
    due: 1,
  },
  {
    id: 'consent-proofs',
    seed: async () => {
      const proof = (emailHash: string, stoppedAt: Date) => client.consentProof.create({ data: { emailHash, lang: 'en', confirmedAt: ago(4000), stoppedAt } });
      await proof('young', ago(RECORD_END_DAYS.consentProof - 1));
      await proof('old', ago(RECORD_END_DAYS.consentProof + 1));
    },
    state: () => keys('SELECT "emailHash" AS k FROM "ConsentProof"'),
    after: ['young'],
    due: 1,
  },
];

const stateOf = async (c: Case): Promise<string[]> => (await c.state()).sort();

describe('every record has an end date (legal task 12)', () => {
  it('has a case for every sweep, and every sweep counts only until the owner’s yes', () => {
    expect(CASES.map((c) => c.id)).toStrictEqual([...END_SWEEP_IDS]);
    expect(END_SWEEPS.map((sweep) => sweep.id)).toStrictEqual([...END_SWEEP_IDS]);
    expect([...COUNTING_SWEEPS].sort()).toStrictEqual([...END_SWEEP_IDS].sort());
    expect(DAILY_COUNTING).toBe(COUNTING_SWEEPS);
    expect(DAILY_LIMITS.counting).toBe(COUNTING_SWEEPS);
    expect(Object.fromEntries(END_SWEEPS.map((sweep) => [sweep.id, sweep.days]))).toStrictEqual({
      trials: 730,
      'vpn-seen': 90,
      'countries-next': 90,
      households: 730,
      'payment-starts': 30,
      'payment-issues': 365,
      'order-emails': 7,
      'voucher-seals': 90,
      'subscribers-confirmed': 730,
      'consent-proofs': 1095,
    });
  });

  it.each(CASES)('$id: counting deletes nothing and counts what is due; acting takes only that, and the exceptions stay', async (c) => {
    await c.seed();
    const before = await stateOf(c);
    const counted = await endSweeps(deps(), NOW, 1000);
    expect(counted.ended).toStrictEqual({});
    expect(counted.would[c.id]).toBe(c.due);
    expect(await stateOf(c)).toStrictEqual(before);

    const acted = await endSweeps(deps(), NOW, 1000, only(c.id));
    expect(acted.ended).toStrictEqual({ [c.id]: c.due });
    expect(acted.would[c.id]).toBeUndefined();
    expect(await stateOf(c)).toStrictEqual([...c.after].sort());
    // A second run finds nothing more.
    expect((await endSweeps(deps(), NOW, 1000, only(c.id))).ended).toStrictEqual({ [c.id]: 0 });
    expect(logged).toStrictEqual([]);
  });

  it.each(CASES)('$id: a day sooner, nothing of it is due', async (c) => {
    await c.seed();
    const before = await stateOf(c);
    const sooner = await endSweeps(deps(), NOW - 2 * DAY, 1000, only(c.id));
    // Each case's old rows are one day past their end (the households' payment start too): two days sooner, none is.
    expect(sooner.ended[c.id]).toBe(0);
    expect(await stateOf(c)).toStrictEqual(before);
    expect(days(c.id)).toBeGreaterThan(2);
  });

  it('takes at most `max` rows a run, the oldest first', async () => {
    for (const [refHash, age] of [['a', 400], ['b', 500], ['c', 450]] as const) await client.paymentIssue.create({ data: { kind: 'paid_twice', store: 'fake', refHash, at: ago(age) } });
    expect((await endSweeps(deps(), NOW, 2, only('payment-issues'))).ended).toStrictEqual({ 'payment-issues': 2 });
    expect(await keys('SELECT "refHash" AS k FROM "PaymentIssue"')).toStrictEqual(['a']);
  });

  it('a sweep that throws is null, logged by its kind, and the next one still runs', async () => {
    await client.subscriber.create({ data: { id: 'old', email: 'old@example.com', lang: 'en', confirmTokenHash: 't', confirmedAt: ago(RECORD_END_DAYS.subscriber + 1) } });
    await client.consentProof.create({ data: { emailHash: 'gone', lang: 'en', confirmedAt: ago(4000), stoppedAt: ago(RECORD_END_DAYS.consentProof + 1) } });
    const counting = new Set(END_SWEEP_IDS.filter((id) => id !== 'subscribers-confirmed' && id !== 'consent-proofs'));
    const result = await endSweeps(
      deps(() => {
        throw new Error('no mail secret here');
      }),
      NOW,
      1000,
      counting,
    );
    expect(result.ended).toStrictEqual({ 'subscribers-confirmed': null, 'consent-proofs': 1 });
    expect(logged).toStrictEqual(['daily: the subscribers-confirmed sweep failed (Error)']);
    // Nothing of the failed one went: the address stays, with no proof.
    expect(await keys('SELECT "id" AS k FROM "Subscriber"')).toStrictEqual(['old']);
    expect(await keys('SELECT "emailHash" AS k FROM "ConsentProof"')).toStrictEqual([]);
  });
});
