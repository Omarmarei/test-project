/**
 * The abuse watch (RELAY step 94c5; docs/design/admin-panel.md "### 3. TVs, countries, blocking and
 * abuse", "Abuse watch"). The honest app can't go over a licence (a One covers 1 TV, Home 5 seats,
 * 5 removals per 30 days), so the panel looks for sharing and leaks in what the licence routes
 * record: removals and seat changes, joins refused by a full household, tries of a used-up code,
 * a household's TVs in several countries or behind a VPN, one TV in many countries, one TV trying
 * many codes, a voucher batch redeemed unusually fast (step 94d3: a leaked batch). Each flag
 * carries its evidence (the number its threshold is on), and the panel's `WatchClosed` keeps a
 * closed flag off the page until that number grows.
 *
 * **A household's or a TV's flag is about a licence** (step 98c1): only a household that holds one
 * that counts now (not refunded, not ended) is listed, and only a TV that holds one itself or sits
 * in such a household. With no licence there is nothing to share, and no block or freeze to decide.
 *
 * Read-only, as `lablo_admin` (SELECT on every main table). The thresholds are `WATCH_THRESHOLDS`,
 * shown on the page.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { SEAT_REMOVALS } from '../src/server/licence';

/** The window the windowed flags count in (removals, seat changes, countries, VPN). */
export const WATCH_DAYS = 30;
const WATCH_WINDOW_MS = WATCH_DAYS * 86_400_000;

/** The most flags of one kind the page lists (the largest evidence first). */
export const WATCH_ROWS = 100;

/** Each flag's threshold: the page lists a subject whose evidence is at least this. */
export const WATCH_THRESHOLDS = {
  /** Removals in the window: the cap itself (`SEAT_REMOVALS`), so a household that used them all. */
  removals: SEAT_REMOVALS.limit,
  /** Seats changed in the window: its seats added then (still seated) plus its removals. */
  'seat-changes': 8,
  /** Joins refused because the household was full, ever. */
  'refused-joins': 3,
  /** Refused redeems of a code that exists (used up, or locked to another country), ever. */
  'used-code': 3,
  /** Countries its seated TVs' checks came from in the window. */
  'household-countries': 3,
  /** Its seated TVs whose checks came from a VPN or data-centre address in the window. */
  'household-vpn': 1,
  /** Countries one TV's checks came from in the window. */
  'tv-countries': 3,
  /** Codes one TV tried that redeemed nothing, ever. */
  'failed-codes': 5,
  /**
   * A batch's codes last redeemed within `BATCH_BURST_HOURS` of its latest redeem, when they are
   * also over half of its codes (a batch handed out slowly, or a small one, isn't flagged).
   */
  'batch-burst': 10,
} as const;

/** The span a batch's redeems are counted in for `batch-burst`, back from its latest redeem. */
export const BATCH_BURST_HOURS = 24;

/** The flags, in the page's order. */
export const WATCH_KINDS = ['removals', 'seat-changes', 'refused-joins', 'used-code', 'household-countries', 'household-vpn', 'tv-countries', 'failed-codes', 'batch-burst'] as const;
export type WatchKind = (typeof WATCH_KINDS)[number];

/** What each kind is about: a household (Freeze), a TV (Block), a code (its holders' pages) or a batch (Close the batch). */
export const WATCH_SUBJECTS: Readonly<Record<WatchKind, 'household' | 'tv' | 'code' | 'batch'>> = {
  removals: 'household',
  'seat-changes': 'household',
  'refused-joins': 'household',
  'used-code': 'code',
  'household-countries': 'household',
  'household-vpn': 'household',
  'tv-countries': 'tv',
  'failed-codes': 'tv',
  'batch-burst': 'batch',
};

/** Who holds a flagged code's licences: a household, or a TV with none. */
export interface WatchHolder {
  readonly kind: 'household' | 'tv';
  readonly id: string;
}

export interface WatchFlag {
  readonly kind: WatchKind;
  /** A household's id, a TV's `tvIdHash` or a code's hash. */
  readonly subject: string;
  /** The number the threshold is on. */
  readonly evidence: number;
  /** The latest event behind it, where the tables keep one. */
  readonly latestAt: Date | null;
  /** The household is frozen or the TV blocked already; null for a code. */
  readonly stopped: boolean | null;
  /** A code's holders (empty for the other kinds). */
  readonly holders: readonly WatchHolder[];
}

interface Row {
  readonly subject: string;
  readonly evidence: number;
  readonly latestAt: Date | null;
  readonly stopped: boolean;
}

/** SQL: the household `id` holds a licence that counts at `at`. */
const householdHolds = (id: Prisma.Sql, at: Date): Prisma.Sql => Prisma.sql`EXISTS (
  SELECT 1 FROM "Licence" AS p WHERE p."householdId" = ${id} AND p."refundedAt" IS NULL AND (p."until" IS NULL OR p."until" > ${at}::timestamp(3)))`;

/** SQL: the TV `id` holds a licence that counts at `at`, its own or its household's. */
const tvHolds = (id: Prisma.Sql, at: Date): Prisma.Sql => Prisma.sql`EXISTS (
  SELECT 1 FROM "Licence" AS p
  WHERE (p."tvIdHash" = ${id} OR p."householdId" = (SELECT q."householdId" FROM "Seat" AS q WHERE q."tvIdHash" = ${id}))
    AND p."refundedAt" IS NULL AND (p."until" IS NULL OR p."until" > ${at}::timestamp(3)))`;

const flagsOf = (kind: WatchKind, rows: readonly Row[]): WatchFlag[] => rows.map((row) => ({ kind, subject: row.subject, evidence: row.evidence, latestAt: row.latestAt, stopped: row.stopped, holders: [] }));

/**
 * Every flag at `now`, kind by kind in `WATCH_KINDS`' order, the largest evidence first. Closed
 * flags are the panel's to leave out (its own database).
 */
export async function watchFlags(client: PrismaClient, now: number): Promise<WatchFlag[]> {
  const since = new Date(now - WATCH_WINDOW_MS);
  const at = new Date(now);
  const holds = { some: { refundedAt: null, OR: [{ until: null }, { until: { gt: at } }] } };
  const t = WATCH_THRESHOLDS;
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  const removals = await client.$queryRaw<Row[]>`
    SELECT x."id" AS "subject", x."n" AS "evidence", x."latest" AS "latestAt", x."frozen" AS "stopped"
    FROM (
      SELECT h."id" AS "id",
        (SELECT count(*)::int FROM unnest(h."seatRemovals") AS r("at") WHERE r."at" > ${since}::timestamp(3)) AS "n",
        (SELECT max(r."at") FROM unnest(h."seatRemovals") AS r("at")) AS "latest",
        h."frozenAt" IS NOT NULL AS "frozen"
      FROM "Household" AS h
      WHERE cardinality(h."seatRemovals") > 0
    ) AS x
    WHERE x."n" >= ${t.removals}::int AND ${householdHolds(Prisma.sql`x."id"`, at)}
    ORDER BY x."n" DESC, x."id" LIMIT ${WATCH_ROWS}::int`;
  const changes = await client.$queryRaw<Row[]>`
    SELECT x."id" AS "subject", x."n" AS "evidence", x."latest" AS "latestAt", x."frozen" AS "stopped"
    FROM (
      SELECT h."id" AS "id",
        (SELECT count(*)::int FROM unnest(h."seatRemovals") AS r("at") WHERE r."at" > ${since}::timestamp(3))
          + (SELECT count(*)::int FROM "Seat" AS s WHERE s."householdId" = h."id" AND s."addedAt" > ${since}::timestamp(3)) AS "n",
        GREATEST((SELECT max(r."at") FROM unnest(h."seatRemovals") AS r("at")), (SELECT max(s."addedAt") FROM "Seat" AS s WHERE s."householdId" = h."id")) AS "latest",
        h."frozenAt" IS NOT NULL AS "frozen"
      FROM "Household" AS h
    ) AS x
    WHERE x."n" >= ${t['seat-changes']}::int AND ${householdHolds(Prisma.sql`x."id"`, at)}
    ORDER BY x."n" DESC, x."id" LIMIT ${WATCH_ROWS}::int`;
  const refused = await client.household.findMany({
    where: { refusedJoins: { gte: t['refused-joins'] }, licences: holds },
    orderBy: [{ refusedJoins: 'desc' }, { id: 'asc' }],
    take: WATCH_ROWS,
    select: { id: true, refusedJoins: true, lastRefusedJoinAt: true, frozenAt: true },
  });
  const codes = await client.voucher.findMany({
    where: { failedTries: { gte: t['used-code'] } },
    orderBy: [{ failedTries: 'desc' }, { codeHash: 'asc' }],
    take: WATCH_ROWS,
    select: { codeHash: true, failedTries: true, licences: { orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true } } },
  });
  const countries = await client.$queryRaw<Row[]>`
    SELECT s."householdId" AS "subject", count(DISTINCT c."country")::int AS "evidence", max(c."lastSeen") AS "latestAt", bool_or(h."frozenAt" IS NOT NULL) AS "stopped"
    FROM "Seat" AS s
    JOIN "TvCountry" AS c ON c."tvIdHash" = s."tvIdHash"
    JOIN "Household" AS h ON h."id" = s."householdId"
    WHERE c."lastSeen" > ${since}::timestamp(3) AND ${householdHolds(Prisma.sql`s."householdId"`, at)}
    GROUP BY s."householdId"
    HAVING count(DISTINCT c."country") >= ${t['household-countries']}::int
    ORDER BY count(DISTINCT c."country") DESC, s."householdId" LIMIT ${WATCH_ROWS}::int`;
  const vpn = await client.$queryRaw<Row[]>`
    SELECT s."householdId" AS "subject", count(*)::int AS "evidence", max(t."vpnSeenAt") AS "latestAt", bool_or(h."frozenAt" IS NOT NULL) AS "stopped"
    FROM "Seat" AS s
    JOIN "Trial" AS t ON t."tvIdHash" = s."tvIdHash"
    JOIN "Household" AS h ON h."id" = s."householdId"
    WHERE t."vpnSeenAt" > ${since}::timestamp(3) AND ${householdHolds(Prisma.sql`s."householdId"`, at)}
    GROUP BY s."householdId"
    HAVING count(*) >= ${t['household-vpn']}::int
    ORDER BY count(*) DESC, s."householdId" LIMIT ${WATCH_ROWS}::int`;
  const hopping = await client.$queryRaw<Row[]>`
    SELECT c."tvIdHash" AS "subject", count(*)::int AS "evidence", max(c."lastSeen") AS "latestAt", bool_or(t."blockedAt" IS NOT NULL) AS "stopped"
    FROM "TvCountry" AS c
    JOIN "Trial" AS t ON t."tvIdHash" = c."tvIdHash"
    WHERE c."lastSeen" > ${since}::timestamp(3) AND ${tvHolds(Prisma.sql`c."tvIdHash"`, at)}
    GROUP BY c."tvIdHash"
    HAVING count(*) >= ${t['tv-countries']}::int
    ORDER BY count(*) DESC, c."tvIdHash" LIMIT ${WATCH_ROWS}::int`;
  const failed = await client.trial.findMany({
    where: { failedCodes: { gte: t['failed-codes'] }, OR: [{ licences: holds }, { seat: { household: { licences: holds } } }] },
    orderBy: [{ failedCodes: 'desc' }, { tvIdHash: 'asc' }],
    take: WATCH_ROWS,
    select: { tvIdHash: true, failedCodes: true, failedTryAt: true, blockedAt: true },
  });
  // A code's `lastUsedAt` is its latest redeem (a close doesn't move it); a closed batch is stopped.
  const bursts = await client.$queryRaw<Row[]>`
    WITH "latest" AS (
      SELECT v."batchId" AS "id", max(v."lastUsedAt") AS "at" FROM "Voucher" AS v
      WHERE v."batchId" IS NOT NULL AND v."lastUsedAt" IS NOT NULL GROUP BY v."batchId"
    )
    SELECT b."id" AS "subject", count(*)::int AS "evidence", l."at" AS "latestAt", b."closedAt" IS NOT NULL AS "stopped"
    FROM "VoucherBatch" AS b
    JOIN "latest" AS l ON l."id" = b."id"
    JOIN "Voucher" AS v ON v."batchId" = b."id" AND v."lastUsedAt" > l."at" - make_interval(hours => ${BATCH_BURST_HOURS}::int)
    GROUP BY b."id", b."count", b."closedAt", l."at"
    HAVING count(*) >= ${t['batch-burst']}::int AND count(*) * 2 > b."count"
    ORDER BY count(*) DESC, b."id" LIMIT ${WATCH_ROWS}::int`;
  return [
    ...flagsOf('removals', removals),
    ...flagsOf('seat-changes', changes),
    ...refused.map((row): WatchFlag => ({ kind: 'refused-joins', subject: row.id, evidence: row.refusedJoins, latestAt: row.lastRefusedJoinAt, stopped: row.frozenAt !== null, holders: [] })),
    ...codes.map((row): WatchFlag => {
      const holders: WatchHolder[] = [];
      for (const licence of row.licences) {
        const holder: WatchHolder | null = licence.householdId !== null ? { kind: 'household', id: licence.householdId } : licence.tvIdHash !== null ? { kind: 'tv', id: licence.tvIdHash } : null;
        if (holder !== null && !holders.some((one) => one.kind === holder.kind && one.id === holder.id)) holders.push(holder);
      }
      return { kind: 'used-code', subject: row.codeHash, evidence: row.failedTries, latestAt: null, stopped: null, holders };
    }),
    ...flagsOf('household-countries', countries),
    ...flagsOf('household-vpn', vpn),
    ...flagsOf('tv-countries', hopping),
    ...failed.map((row): WatchFlag => ({ kind: 'failed-codes', subject: row.tvIdHash, evidence: row.failedCodes, latestAt: row.failedTryAt, stopped: row.blockedAt !== null, holders: [] })),
    ...flagsOf('batch-burst', bursts),
  ];
}
