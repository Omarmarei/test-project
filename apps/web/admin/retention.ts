/**
 * The admin panel's retention proof (RELAY step 94f5; docs/design/admin-panel.md "Retention"), read
 * as `lablo_admin`: for each time limit the privacy text promises, the table it holds in, how many
 * rows it applies to, the oldest one's age, and the rows past the limit by more than the daily job's
 * slack (`RETENTION_SLACK_MS`: a row may outlive its limit until the next run; 0 expected), with what
 * the last daily run deleted.
 *
 * Every rule is swept by the daily job (`dailyJob`; backups, sync and pairings since step 94f5), most
 * also by their routes as they go. Review line 13's other items are listed apart, as they hold no
 * deletion to prove: the phone's file (the blob store's own rule, which the panel can't read; its
 * pairing's row is the `pairs` rule), the lost-code link (checked when used: a dead link's hash stays
 * until the next link or a reissue, and never works), and `PaymentStart` (one a household, kept with
 * the licence record and erased with it).
 */
import { REMOTE_CODE_TTL_MS } from '@lablo/protocol/relay';
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { BACKUP_TTL_MS } from '../src/server/backup';
import { BUYER_UNUSED_KEPT_MS, CODE_MAIL_RETRY_MS } from '../src/server/buyer-mail';
import { DIAG_TTL_MS } from '../src/server/diag';
import { DAILY_JOB } from '../src/server/job-run';
import { TV_COUNTRY_KEEP_MS } from '../src/server/licence';
import { LOST_LINK_MS } from '../src/server/lost-code';
import { PAIR_ROW_TTL_MS } from '../src/server/pair';
import type { SweepId } from '../src/server/record-ends';
import { COUNTING_SWEEPS, END_SWEEP_IDS, END_SWEEPS } from '../src/server/record-ends';
import { ORDER_UNPAID_KEPT_MS } from '../src/server/sale';
import { SUBSCRIBE_CONFIRM_MS } from '../src/server/subscribe';
import { SYNC_TTL_MS } from '../src/server/sync';
import { TELEMETRY_TTL_MS } from '../src/server/telemetry';
import { JOB_STALE_HOURS } from './home';

/** How long past its limit a row may still be there: until the next daily run, which is red on the home after this long. */
export const RETENTION_SLACK_MS = JOB_STALE_HOURS * 3_600_000;

export const RETENTION_IDS = ['telemetry', 'reports', 'backups', 'sync', 'tv-countries', 'code-mails', 'unused-orders', 'unpaid-orders', 'subscribers', 'pairs', 'remote-codes', ...END_SWEEP_IDS] as const;
export type RetentionId = (typeof RETENTION_IDS)[number];

/** A time limit: where its rows are, which clock ages them, and the daily run's count of what it deleted (`DailyCounts`). */
export interface RetentionRule {
  readonly id: RetentionId;
  /** The table and the column that ages a row. */
  readonly where: string;
  readonly limitMs: number;
  /** The key in the daily run's `JobRun.counts`. */
  readonly count: string;
  /** Also swept by its route as the site runs. */
  readonly route: boolean;
  /** The rows the rule applies to (`from`, filtered by `filter`), aged by `at`. */
  readonly from: Prisma.Sql;
  readonly at: Prisma.Sql;
  readonly filter: Prisma.Sql;
  /** An end sweep's rule (legal task 12): its counts are under the run's `ended` and `would`, not `count`. */
  readonly sweep?: SweepId;
}

const ALL = Prisma.sql`TRUE`;
const ORDER_MAILS = Prisma.sql`"BuyerMail" AS b JOIN "WebOrder" AS o ON o."id" = b."orderId"`;

/** The privacy text's limits, in the step's order. */
export const RETENTION_RULES: readonly RetentionRule[] = [
  { id: 'telemetry', where: 'TelemetryEvent.receivedAt', limitMs: TELEMETRY_TTL_MS, count: 'telemetry', route: true, from: Prisma.sql`"TelemetryEvent"`, at: Prisma.sql`"receivedAt"`, filter: ALL },
  { id: 'reports', where: 'DiagReport.createdAt', limitMs: DIAG_TTL_MS, count: 'diag', route: true, from: Prisma.sql`"DiagReport"`, at: Prisma.sql`"createdAt"`, filter: ALL },
  { id: 'backups', where: 'Backup.updatedAt', limitMs: BACKUP_TTL_MS, count: 'backups', route: true, from: Prisma.sql`"Backup"`, at: Prisma.sql`"updatedAt"`, filter: ALL },
  {
    id: 'sync',
    where: 'SyncSlot.updatedAt (the household’s latest)',
    limitMs: SYNC_TTL_MS,
    count: 'syncSlots',
    route: true,
    // A household's slots go together, 180 days after its latest push.
    from: Prisma.sql`"SyncSlot" AS s JOIN (SELECT "householdId", max("updatedAt") AS "latest" FROM "SyncSlot" GROUP BY 1) AS h ON h."householdId" = s."householdId"`,
    at: Prisma.sql`h."latest"`,
    filter: ALL,
  },
  { id: 'tv-countries', where: 'TvCountry.lastSeen', limitMs: TV_COUNTRY_KEEP_MS, count: 'tvCountries', route: true, from: Prisma.sql`"TvCountry"`, at: Prisma.sql`"lastSeen"`, filter: ALL },
  {
    id: 'code-mails',
    where: 'BuyerMail.sealedCode (by WebOrder.paidAt)',
    limitMs: CODE_MAIL_RETRY_MS,
    count: 'codesExpired',
    route: false,
    from: ORDER_MAILS,
    at: Prisma.sql`o."paidAt"`,
    filter: Prisma.sql`b."sealedCode" IS NOT NULL AND o."paidAt" IS NOT NULL`,
  },
  {
    id: 'unused-orders',
    where: 'BuyerMail (by WebOrder.paidAt, code unused)',
    limitMs: BUYER_UNUSED_KEPT_MS,
    count: 'buyerRows',
    route: false,
    from: ORDER_MAILS,
    at: Prisma.sql`o."paidAt"`,
    filter: Prisma.sql`o."paidAt" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash")`,
  },
  {
    id: 'unpaid-orders',
    where: 'WebOrder.createdAt (never paid)',
    limitMs: ORDER_UNPAID_KEPT_MS,
    count: 'unpaidOrders',
    route: true,
    from: Prisma.sql`"WebOrder"`,
    at: Prisma.sql`"createdAt"`,
    filter: Prisma.sql`"paidAt" IS NULL AND "refundedAt" IS NULL`,
  },
  { id: 'subscribers', where: 'Subscriber.createdAt (unconfirmed)', limitMs: SUBSCRIBE_CONFIRM_MS, count: 'subscribers', route: true, from: Prisma.sql`"Subscriber"`, at: Prisma.sql`"createdAt"`, filter: Prisma.sql`"confirmedAt" IS NULL` },
  { id: 'pairs', where: 'PairSession.createdAt', limitMs: PAIR_ROW_TTL_MS, count: 'pairs', route: true, from: Prisma.sql`"PairSession"`, at: Prisma.sql`"createdAt"`, filter: ALL },
  { id: 'remote-codes', where: 'RemoteCode.createdAt', limitMs: REMOTE_CODE_TTL_MS, count: 'remoteCodes', route: true, from: Prisma.sql`"RemoteCode"`, at: Prisma.sql`"createdAt"`, filter: ALL },
  // Legal task 12's end dates, measured as the daily job sweeps them (record-ends.ts): a row with no date is never due.
  ...END_SWEEPS.map(
    (sweep): RetentionRule => ({
      id: sweep.id,
      where: sweep.where,
      limitMs: sweep.days * 86_400_000,
      count: sweep.id,
      route: false,
      from: sweep.from,
      at: sweep.at,
      filter: Prisma.sql`(${sweep.filter}) AND ${sweep.at} IS NOT NULL`,
      sweep: sweep.id,
    }),
  ),
];

export interface RetentionLine {
  readonly id: RetentionId;
  readonly where: string;
  readonly limitMs: number;
  readonly route: boolean;
  /** The rows the rule applies to now. */
  readonly rows: number;
  /** The oldest of them, its age; null when there is none. */
  readonly oldestMs: number | null;
  /** Rows older than the limit plus `RETENTION_SLACK_MS`: 0 expected, red otherwise. */
  readonly past: number;
  /** What the last daily run deleted; null when it noted no number (no run, a failed sweep, a run before step 94f5). */
  readonly went: number | null;
  /** The daily job only counts this rule (legal task 12, `COUNTING_SWEEPS`): its past rows are no fault. */
  readonly counting: boolean;
  /** What the last run counted it would have deleted; null for a rule that deletes, or no number noted. */
  readonly would: number | null;
}

export interface RetentionRun {
  readonly startedAt: number;
  readonly finishedAt: number | null;
  readonly ok: boolean | null;
}

export interface RetentionFacts {
  readonly at: number;
  readonly slackMs: number;
  /** The daily job's last run, or null when it never ran. */
  readonly run: RetentionRun | null;
  readonly lines: readonly RetentionLine[];
  /** "Lost your code?" links: working ones, and dead ones whose hash is still kept (they never work). */
  readonly lostLinks: { readonly limitMs: number; readonly live: number; readonly dead: number };
  /** `PaymentStart`: one a household, kept with the licence record. */
  readonly paymentStarts: { readonly rows: number; readonly oldestMs: number | null };
}

interface Measured {
  readonly rows: number;
  readonly oldest: Date | null;
  readonly past: number;
}

/** The number the daily run noted under `key`, or null. */
export function wentOf(counts: unknown, key: string): number | null {
  if (typeof counts !== 'object' || counts === null) return null;
  const value = (counts as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : null;
}

/** The part of the run's counts under `key` (an end sweep's `ended` or `would`), or null. */
function partOf(counts: unknown, key: 'ended' | 'would'): unknown {
  return typeof counts === 'object' && counts !== null ? ((counts as Record<string, unknown>)[key] ?? null) : null;
}

/** A rule's line from its measure at `now` and the last run's counts (pure). */
export function retentionLine(rule: RetentionRule, measured: Measured, counts: unknown, now: number, counting: ReadonlySet<SweepId> = COUNTING_SWEEPS): RetentionLine {
  const counted = rule.sweep !== undefined && counting.has(rule.sweep);
  return {
    id: rule.id,
    where: rule.where,
    limitMs: rule.limitMs,
    route: rule.route,
    rows: measured.rows,
    oldestMs: measured.oldest === null ? null : now - measured.oldest.getTime(),
    past: measured.past,
    went: counted ? null : wentOf(rule.sweep === undefined ? counts : partOf(counts, 'ended'), rule.count),
    counting: counted,
    would: counted ? wentOf(partOf(counts, 'would'), rule.count) : null,
  };
}

async function measure(client: PrismaClient, rule: RetentionRule, now: number): Promise<Measured> {
  const cutoff = new Date(now - rule.limitMs - RETENTION_SLACK_MS);
  const [row] = await client.$queryRaw<Measured[]>`
    SELECT count(*)::int AS "rows", min(${rule.at}) AS "oldest", (count(*) FILTER (WHERE ${rule.at} <= ${cutoff}::timestamp(3)))::int AS "past"
    FROM ${rule.from} WHERE ${rule.filter}`;
  return row ?? { rows: 0, oldest: null, past: 0 };
}

/** The retention proof at `now`. */
export async function retentionFacts(client: PrismaClient, now: number): Promise<RetentionFacts> {
  const job = await client.jobRun.findUnique({ where: { name: DAILY_JOB } });
  const lines: RetentionLine[] = [];
  for (const rule of RETENTION_RULES) lines.push(retentionLine(rule, await measure(client, rule, now), job?.counts ?? null, now));
  const since = new Date(now - LOST_LINK_MS);
  const [links] = await client.$queryRaw<{ live: number; dead: number }[]>`
    SELECT (count(*) FILTER (WHERE "lostLinkAt" > ${since}::timestamp(3)))::int AS live, (count(*) FILTER (WHERE "lostLinkAt" <= ${since}::timestamp(3)))::int AS dead
    FROM "BuyerMail" WHERE "lostTokenHash" IS NOT NULL`;
  const starts = await client.paymentStart.aggregate({ _count: { _all: true }, _min: { createdAt: true } });
  const oldestStart = starts._min.createdAt;
  return {
    at: now,
    slackMs: RETENTION_SLACK_MS,
    run: job === null ? null : { startedAt: job.startedAt.getTime(), finishedAt: job.finishedAt?.getTime() ?? null, ok: job.ok },
    lines,
    lostLinks: { limitMs: LOST_LINK_MS, live: links?.live ?? 0, dead: links?.dead ?? 0 },
    paymentStarts: { rows: starts._count._all, oldestMs: oldestStart === null ? null : now - oldestStart.getTime() },
  };
}
