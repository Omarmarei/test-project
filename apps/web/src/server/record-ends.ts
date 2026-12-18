/**
 * Every record has an end date (legal task 12): the daily job's end sweeps, one for each record that
 * had none, or whose limit the next privacy text shortens (`RECORD_END_DAYS`, `RETENTION_NEXT`).
 *
 * A sweep in `COUNTING_SWEEPS` deletes nothing: it counts what it would delete into the run's
 * `would` (`JobRun('daily').counts.would[<id>]`). Every sweep starts there, and leaves it only with
 * the owner's yes, in a PR of its own. A sweep out of it deletes (or empties) at most `max` rows a
 * run, the oldest first, and counts them into `ended`. Each one's failure ends only that sweep
 * (null, its error's kind logged).
 *
 * Each sweep is the rows of `from` that pass `filter`, aged by `at` (null: never due), past its
 * days. The admin panel's retention page measures the same three (`admin/retention.ts`).
 */
import { RECORD_END_DAYS, RETENTION_NEXT } from '@lablo/protocol/legal-common';
import type { PrismaClient } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { errorKind } from './health';
import { keyedHash } from './mail-token';

const DAY_MS = 86_400_000;

export const END_SWEEP_IDS = ['trials', 'vpn-seen', 'countries-next', 'households', 'payment-starts', 'payment-issues', 'order-emails', 'voucher-seals', 'subscribers-confirmed', 'consent-proofs'] as const;
export type SweepId = (typeof END_SWEEP_IDS)[number];

/** The sweeps that only count (`would`), until the owner's yes: all of them. */
export const COUNTING_SWEEPS: ReadonlySet<SweepId> = new Set<SweepId>(END_SWEEP_IDS);

/** The label of a consent proof's keyed hash of the address (`ConsentProof.emailHash`). */
export const CONSENT_PROOF_LABEL = 'consent-proof';

/** What a sweep needs to act: the database, and the mail secret (asked only by the subscribers' sweep, which keeps a proof). */
export interface EndDeps {
  readonly db: () => PrismaClient;
  readonly secret: () => string;
}

/** One end date. */
export interface EndSweep {
  readonly id: SweepId;
  readonly days: number;
  /** The table and the column that ages a row, for the panel. */
  readonly where: string;
  readonly from: Prisma.Sql;
  /** The row's key, as a select list (the order's tie-break too). */
  readonly key: Prisma.Sql;
  readonly at: Prisma.Sql;
  readonly filter: Prisma.Sql;
  /** Deletes (or empties) the rows `keys` (a subquery of `key`) names; how many. */
  readonly act: (deps: EndDeps, keys: Prisma.Sql, now: number) => Promise<number>;
}

const sql = Prisma.sql;

/** The keys of the due rows as text, oldest first, at most `max`: read before acting where the act's own deletes would change the set. */
async function keysOf(client: PrismaClient, keys: Prisma.Sql): Promise<string[]> {
  const rows = await client.$queryRaw<Record<string, unknown>[]>`SELECT * FROM (${keys}) AS c`;
  return rows.map((row) => String(Object.values(row)[0]));
}

export const END_SWEEPS: readonly EndSweep[] = [
  {
    // A TV's record and its agreements (they go with it): not while a licence or a seat names it, nor while it is blocked (a block would lapse, and the TV would get a new trial).
    id: 'trials',
    days: RECORD_END_DAYS.trial,
    where: 'Trial.lastCheckAt (else firstSeen)',
    from: sql`"Trial" AS t`,
    key: sql`t."tvIdHash"`,
    at: sql`COALESCE(t."lastCheckAt", t."firstSeen")`,
    filter: sql`t."blockedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."tvIdHash" = t."tvIdHash" OR l."coveredTvIdHash" = t."tvIdHash")
      AND NOT EXISTS (SELECT 1 FROM "Seat" AS s WHERE s."tvIdHash" = t."tvIdHash")`,
    act: (deps, keys) => deps.db().$executeRaw`DELETE FROM "Trial" WHERE "tvIdHash" IN (${keys})`,
  },
  {
    // The day a TV's address was on the VPN list: the date is emptied, the row stays.
    id: 'vpn-seen',
    days: RECORD_END_DAYS.vpnSeen,
    where: 'Trial.vpnSeenAt',
    from: sql`"Trial" AS t`,
    key: sql`t."tvIdHash"`,
    at: sql`t."vpnSeenAt"`,
    filter: sql`TRUE`,
    act: (deps, keys) => deps.db().$executeRaw`UPDATE "Trial" SET "vpnSeenAt" = NULL WHERE "tvIdHash" IN (${keys})`,
  },
  {
    // The next text's 90 days for a TV's countries (365 today: `sweepTvCountries` and the check still delete at those).
    id: 'countries-next',
    days: RETENTION_NEXT.country,
    where: 'TvCountry.lastSeen',
    from: sql`"TvCountry" AS c`,
    key: sql`c."tvIdHash", c."country"`,
    at: sql`c."lastSeen"`,
    filter: sql`TRUE`,
    act: (deps, keys) => deps.db().$executeRaw`DELETE FROM "TvCountry" WHERE ("tvIdHash", "country") IN (${keys})`,
  },
  {
    // A Lablo Code with no licence row at all (a refunded one is a payment record), not frozen, not
    // where another one moved, and with no files left; children first, since the keys refuse otherwise.
    id: 'households',
    days: RECORD_END_DAYS.household,
    where: 'Seat.seenAt (the household’s latest, else Household.createdAt)',
    from: sql`"Household" AS h LEFT JOIN (SELECT "householdId", max("seenAt") AS "seen" FROM "Seat" GROUP BY 1) AS s ON s."householdId" = h."id"`,
    key: sql`h."id"`,
    at: sql`COALESCE(s."seen", h."createdAt")`,
    filter: sql`h."frozenAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."householdId" = h."id")
      AND NOT EXISTS (SELECT 1 FROM "Household" AS m WHERE m."movedTo" = h."id")
      AND NOT EXISTS (SELECT 1 FROM "SyncSlot" AS y WHERE y."householdId" = h."id")`,
    act: async (deps, keys) => {
      const client = deps.db();
      const ids = await keysOf(client, keys);
      if (ids.length === 0) return 0;
      const done = await client.$transaction([
        client.$executeRaw`DELETE FROM "BuyerMail" WHERE "householdId" = ANY(${ids}::text[])`,
        client.$executeRaw`DELETE FROM "PaymentStart" WHERE "householdId" = ANY(${ids}::text[])`,
        client.$executeRaw`DELETE FROM "BuyerReminder" WHERE "owner" = ANY(${ids}::text[])`,
        client.$executeRaw`DELETE FROM "Seat" WHERE "householdId" = ANY(${ids}::text[])`,
        client.$executeRaw`DELETE FROM "Household" WHERE "id" = ANY(${ids}::text[])`,
      ]);
      return done[4] ?? 0;
    },
  },
  {
    // A payment started and not finished (ignored after 7 days already).
    id: 'payment-starts',
    days: RECORD_END_DAYS.paymentStart,
    where: 'PaymentStart.createdAt',
    from: sql`"PaymentStart" AS p`,
    key: sql`p."householdId"`,
    at: sql`p."createdAt"`,
    filter: sql`TRUE`,
    act: (deps, keys) => deps.db().$executeRaw`DELETE FROM "PaymentStart" WHERE "householdId" IN (${keys})`,
  },
  {
    id: 'payment-issues',
    days: RECORD_END_DAYS.paymentIssue,
    where: 'PaymentIssue.at',
    from: sql`"PaymentIssue" AS i`,
    key: sql`i."id"`,
    at: sql`i."at"`,
    filter: sql`TRUE`,
    act: (deps, keys) => deps.db().$executeRaw`DELETE FROM "PaymentIssue" WHERE "id" IN (${keys})`,
  },
  {
    // The address of an order never paid (nor refunded): 7 days; the order itself goes at 30 (`sweepUnpaidOrders`).
    id: 'order-emails',
    days: RETENTION_NEXT.orderEmail,
    where: 'BuyerMail (by WebOrder.createdAt, never paid)',
    from: sql`"BuyerMail" AS b JOIN "WebOrder" AS o ON o."id" = b."orderId"`,
    key: sql`b."id"`,
    at: sql`o."createdAt"`,
    filter: sql`o."paidAt" IS NULL AND o."refundedAt" IS NULL`,
    act: (deps, keys) => deps.db().$executeRaw`DELETE FROM "BuyerMail" WHERE "id" IN (${keys})`,
  },
  {
    // The sealed copy of a code for one use, after that use: the voucher's and its order's (both
    // columns of each together). An unused code's copy stays. The row stays with its licence.
    id: 'voucher-seals',
    days: RECORD_END_DAYS.voucherSeal,
    where: 'Voucher.lastUsedAt (else its licence’s createdAt; one use, used)',
    from: sql`"Voucher" AS v`,
    key: sql`v."codeHash"`,
    at: sql`COALESCE(v."lastUsedAt", (SELECT max(l."createdAt") FROM "Licence" AS l WHERE l."voucherHash" = v."codeHash"))`,
    filter: sql`v."maxUses" = 1 AND v."uses" >= 1
      AND (v."sealedCode" IS NOT NULL OR EXISTS (SELECT 1 FROM "WebOrder" AS o WHERE o."codeHash" = v."codeHash" AND o."adminSealedCode" IS NOT NULL))`,
    act: async (deps, keys) => {
      const client = deps.db();
      const codes = await keysOf(client, keys);
      if (codes.length === 0) return 0;
      const [vouchers] = await client.$transaction([
        client.$executeRaw`UPDATE "Voucher" SET "sealedCode" = NULL, "sealKeyId" = NULL WHERE "codeHash" = ANY(${codes}::text[])`,
        client.$executeRaw`UPDATE "WebOrder" SET "adminSealedCode" = NULL, "adminSealKeyId" = NULL WHERE "codeHash" = ANY(${codes}::text[])`,
      ]);
      return vouchers;
    },
  },
  {
    // A confirmed address for email updates; its proof stays (`ConsentProof`, 3 years).
    id: 'subscribers-confirmed',
    days: RECORD_END_DAYS.subscriber,
    where: 'Subscriber.confirmedAt',
    from: sql`"Subscriber" AS s`,
    key: sql`s."id"`,
    at: sql`s."confirmedAt"`,
    filter: sql`TRUE`,
    act: async (deps, keys, now) => {
      const client = deps.db();
      const rows = await client.$queryRaw<{ id: string; email: string; lang: string; confirmedAt: Date }[]>`
        SELECT "id", "email", "lang", "confirmedAt" FROM "Subscriber" WHERE "id" IN (${keys}) AND "confirmedAt" IS NOT NULL`;
      if (rows.length === 0) return 0;
      const secret = deps.secret();
      const proofs = rows.map((row) => ({ emailHash: keyedHash(CONSENT_PROOF_LABEL, row.email, secret), lang: row.lang, confirmedAt: row.confirmedAt, stoppedAt: new Date(now) }));
      const [, gone] = await client.$transaction([client.consentProof.createMany({ data: proofs }), client.subscriber.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } })]);
      return gone.count;
    },
  },
  {
    id: 'consent-proofs',
    days: RECORD_END_DAYS.consentProof,
    where: 'ConsentProof.stoppedAt',
    from: sql`"ConsentProof" AS p`,
    key: sql`p."id"`,
    at: sql`p."stoppedAt"`,
    filter: sql`TRUE`,
    act: (deps, keys) => deps.db().$executeRaw`DELETE FROM "ConsentProof" WHERE "id" IN (${keys})`,
  },
];

/** The day before which a sweep's rows are due at `now`. */
export function endCutoff(sweep: EndSweep, now: number): Date {
  return new Date(now - sweep.days * DAY_MS);
}

/** The due rows' keys, oldest first, at most `max`. */
function dueKeys(sweep: EndSweep, now: number, max: number): Prisma.Sql {
  return sql`SELECT ${sweep.key} FROM ${sweep.from} WHERE (${sweep.filter}) AND ${sweep.at} < ${endCutoff(sweep, now)}::timestamp(3) ORDER BY ${sweep.at}, ${sweep.key} LIMIT ${max}`;
}

/** How many rows of `sweep` are due at `now`, all of them. */
export async function dueCount(client: PrismaClient, sweep: EndSweep, now: number): Promise<number> {
  const [row] = await client.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS "n" FROM ${sweep.from} WHERE (${sweep.filter}) AND ${sweep.at} < ${endCutoff(sweep, now)}::timestamp(3)`;
  return row?.n ?? 0;
}

/** One count for each sweep; null when it failed. */
export type EndCounts = { readonly [K in SweepId]?: number | null };

/** What the end sweeps did: the rows each deleted (`ended`) and, for those that only count, the rows each would have (`would`). */
export type EndResult = { readonly ended: EndCounts; readonly would: EndCounts };

/** Runs every end sweep at `now`, each alone: one that throws is null, and the next one runs. */
export async function endSweeps(deps: EndDeps, now: number, max: number, counting: ReadonlySet<SweepId> = COUNTING_SWEEPS): Promise<EndResult> {
  const ended: Record<string, number | null> = {};
  const would: Record<string, number | null> = {};
  for (const sweep of END_SWEEPS) {
    const into = counting.has(sweep.id) ? would : ended;
    try {
      into[sweep.id] = counting.has(sweep.id) ? await dueCount(deps.db(), sweep, now) : await sweep.act(deps, dueKeys(sweep, now, max), now);
    } catch (error) {
      console.error(`daily: the ${sweep.id} sweep failed (${errorKind(error)})`);
      into[sweep.id] = null;
    }
  }
  return { ended, would };
}
