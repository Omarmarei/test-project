/**
 * The admin panel's home (RELAY step 94f3; docs/design/admin-panel.md "### 1. Home and alerts"):
 * what the main database says, read as `lablo_admin` (SELECT only):
 *
 * - **The daily job's last run** (`JobRun('daily')`, red when it didn't end well or started over
 *   `JOB_STALE_HOURS` ago), with what it noted for the panel (review line 9): the blob store's and
 *   the limiter's status, the mails Resend counted on its UTC day against the caps, and the live
 *   config the site served (the countdown, red under `CONFIG_RED_DAYS` days left).
 * - **Today and yesterday**, Cairo days, read live: TVs first seen (trials), sales, refunds and
 *   crashes, counted as the daily totals count them (daily-stats.ts).
 * - **The red list**, newest first, at most `RED_READ` of each kind: code mails that keep failing,
 *   second payments of a paid order, Samsung licences refunded on the desk (to cancel in Samsung's
 *   portal too; not those the daily job ended because Samsung cancelled the sale, step 98c3),
 *   paid upgrades with no One left (their price goes back too), payments the server couldn't apply
 *   (a blocked TV or a frozen household; under the product's floor; of a household, an order or a
 *   product it doesn't have), orders paid so late that the code may never have been seen, and the
 *   money a buyer asked back on a TV. An issue leaves the list by itself once its licence is
 *   refunded or Samsung took the payment back. The panel leaves out what it closed (its own
 *   database's `WatchClosed`, kinds `red-*`).
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import { addDays, CAIRO_ZONE, dayIn, dayStartIn } from '../src/server/cairo-day';
import type { DailyConfig, DailyMail } from '../src/server/daily';
import type { ServicesStatus } from '../src/server/health';
import { DAILY_JOB } from '../src/server/job-run';
import type { PaymentIssueKind } from '../src/server/licence';
import { SAMSUNG_CANCELLED } from '../src/server/samsung-recheck';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A run that started longer ago than this is red: the cron missed a day. */
export const JOB_STALE_HOURS = 26;
/** The countdown is red under this many days left (spec §9). */
export const CONFIG_RED_DAYS = 30;
/** The rows of each red kind read at most. */
export const RED_READ = 200;

/** The red list's kinds, as the panel's `WatchClosed` keeps them. */
export const RED_KINDS = ['red-refund-asked', 'red-code-mail', 'red-paid-twice', 'red-unknown-order', 'red-paid-late', 'red-samsung-refund', 'red-upgrade-alone', 'red-blocked', 'red-under-floor'] as const;
export type RedKind = (typeof RED_KINDS)[number];
/** A red item's subject: a code mail's id, an issue's or a licence's number. */
export const RED_SUBJECT = /^[A-Za-z0-9_-]{1,64}$/;

export interface HomeJob {
  readonly startedAt: number;
  readonly finishedAt: number | null;
  readonly ok: boolean | null;
  /** The error's kind when it failed. */
  readonly error: string | null;
  /** Started more than `JOB_STALE_HOURS` ago: the cron missed a day. */
  readonly stale: boolean;
  /** Not ended well, or stale. */
  readonly red: boolean;
  /** What the run noted (step 94f3); null for a run that noted none (before 94f3, or failed). */
  readonly services: ServicesStatus | null;
  readonly mail: DailyMail | null;
}

export interface HomeCountdown extends DailyConfig {
  /** Whole days left before `expiresAt` (negative once past it). */
  readonly daysLeft: number;
  readonly red: boolean;
}

export interface DayTotals {
  readonly trials: number;
  readonly sales: number;
  readonly refunds: number;
  readonly crashes: number;
}

export interface RedItem {
  readonly kind: RedKind;
  readonly subject: string;
  /** When it happened: the issue, the refund, the upgrade, the mail's order. */
  readonly at: number;
  /** The desk page to look at, if one is known. */
  readonly link: string | null;
  /** A short fact beside it: the tries, the store, the reference's hash, what was paid. */
  readonly note: string;
}

export interface HomeFacts {
  /** Null when the job never ran. */
  readonly job: HomeJob | null;
  /** From the last run that noted the config; null when none did. */
  readonly countdown: HomeCountdown | null;
  /** The Cairo days. */
  readonly today: string;
  readonly yesterday: string;
  readonly totals: { readonly today: DayTotals; readonly yesterday: DayTotals };
  readonly red: Readonly<Record<RedKind, readonly RedItem[]>>;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isStatus = (value: unknown): value is 'up' | 'down' => value === 'up' || value === 'down';
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

/** The services' line of a run's counts, or null when it has none. */
function servicesOf(counts: Record<string, unknown>): ServicesStatus | null {
  const got = counts.services;
  return isObject(got) && isStatus(got.blobs) && isStatus(got.limiter) ? { blobs: got.blobs, limiter: got.limiter } : null;
}

function mailOf(counts: Record<string, unknown>): DailyMail | null {
  const got = counts.mail;
  if (!isObject(got) || typeof got.day !== 'string' || !isCount(got.dayCap) || !isCount(got.monthCap)) return null;
  const today = got.today === null || isCount(got.today) ? got.today : null;
  return { day: got.day, today, dayCap: got.dayCap, monthCap: got.monthCap };
}

function configOf(counts: Record<string, unknown>): DailyConfig | null {
  const got = counts.config;
  if (!isObject(got) || (got.source !== 'release' && got.source !== 'bundled') || !isCount(got.issuedAt) || !isCount(got.expiresAt)) return null;
  const releaseId = typeof got.releaseId === 'string' ? got.releaseId : null;
  const tokenKeys = isCount(got.tokenKeys) ? got.tokenKeys : null;
  return { source: got.source, releaseId, issuedAt: got.issuedAt, expiresAt: got.expiresAt, tokenKeys };
}

/** The daily job's last run, and the countdown from what it noted. */
async function jobFacts(client: PrismaClient, now: number): Promise<{ readonly job: HomeJob | null; readonly countdown: HomeCountdown | null }> {
  const row = await client.jobRun.findUnique({ where: { name: DAILY_JOB }, select: { startedAt: true, finishedAt: true, ok: true, counts: true, error: true } });
  if (row === null) return { job: null, countdown: null };
  const startedAt = row.startedAt.getTime();
  const counts = isObject(row.counts) ? row.counts : {};
  const stale = now - startedAt > JOB_STALE_HOURS * HOUR_MS;
  const job: HomeJob = {
    startedAt,
    finishedAt: row.finishedAt?.getTime() ?? null,
    ok: row.ok,
    error: row.error,
    stale,
    red: row.ok !== true || stale,
    services: servicesOf(counts),
    mail: mailOf(counts),
  };
  const config = configOf(counts);
  if (config === null) return { job, countdown: null };
  const daysLeft = Math.floor((config.expiresAt - now) / DAY_MS);
  return { job, countdown: { ...config, daysLeft, red: daysLeft < CONFIG_RED_DAYS } };
}

/** One day's totals in `zone`, read live, with the daily totals' rules (one count per sale, review line 5). */
async function dayTotals(client: PrismaClient, day: string, zone: string): Promise<DayTotals> {
  const from = new Date(dayStartIn(day, zone));
  const to = new Date(dayStartIn(addDays(day, 1), zone));
  const [row] = await client.$queryRaw<{ trials: number; sales: number; refunds: number; crashes: number }[]>`
    SELECT
      (SELECT count(*) FROM "Trial" WHERE "firstSeen" >= ${from}::timestamp(3) AND "firstSeen" < ${to}::timestamp(3))::int AS trials,
      ((SELECT count(*) FROM "Licence" WHERE "store" IN ('samsung', 'paymentwall') AND "createdAt" >= ${from}::timestamp(3) AND "createdAt" < ${to}::timestamp(3))
        + (SELECT count(*) FROM "WebOrder" WHERE "paidAt" >= ${from}::timestamp(3) AND "paidAt" < ${to}::timestamp(3)))::int AS sales,
      ((SELECT count(*) FROM "Licence" WHERE "store" IN ('samsung', 'paymentwall') AND "refundedAt" >= ${from}::timestamp(3) AND "refundedAt" < ${to}::timestamp(3))
        + (SELECT count(*) FROM "WebOrder" AS o WHERE o."paidAt" IS NOT NULL
            AND coalesce(o."refundedAt", (SELECT min(l."refundedAt") FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash")) >= ${from}::timestamp(3)
            AND coalesce(o."refundedAt", (SELECT min(l."refundedAt") FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash")) < ${to}::timestamp(3)))::int AS refunds,
      (SELECT count(*) FROM "TelemetryEvent" WHERE "kind" = 'crash' AND "receivedAt" >= ${from}::timestamp(3) AND "receivedAt" < ${to}::timestamp(3))::int AS crashes`;
  return { trials: row?.trials ?? 0, sales: row?.sales ?? 0, refunds: row?.refunds ?? 0, crashes: row?.crashes ?? 0 };
}

/** A desk page for a household or a TV's own licence or issue. */
const ownerLink = (householdId: string | null, tvIdHash: string | null): string | null => (householdId !== null ? `/household/${householdId}` : tvIdHash !== null ? `/tv/${tvIdHash}` : null);

/** What was paid, after a note's other words; nothing when the store didn't say. */
const paidNote = (amount: string | null, currency: string | null): string => (amount === null || currency === null ? '' : `, ${amount} ${currency}`);

const ISSUE_KINDS: Readonly<Partial<Record<PaymentIssueKind, RedKind>>> = {
  refund_asked: 'red-refund-asked',
  paid_twice: 'red-paid-twice',
  unknown_order: 'red-unknown-order',
  paid_late: 'red-paid-late',
  blocked: 'red-blocked',
  under_floor: 'red-under-floor',
};

/**
 * Every red item, newest first, at most `RED_READ` of each kind, as the main database holds it (the
 * panel leaves out what it closed). The daily job's digest counts the week's new ones (step 94f6b).
 */
export async function redItems(client: PrismaClient): Promise<Record<RedKind, RedItem[]>> {
  const red: Record<RedKind, RedItem[]> = Object.fromEntries(RED_KINDS.map((kind) => [kind, []])) as unknown as Record<RedKind, RedItem[]>;
  // Code mails that failed and are still unsent, sealed or not: the 7-day expiry clears the code only (review line 12).
  const mails = await client.buyerMail.findMany({
    where: { mailedAt: null, mailTries: { gt: 0 } },
    orderBy: { createdAt: 'desc' },
    take: RED_READ,
    select: { id: true, orderId: true, mailTries: true, createdAt: true, sealedCode: true },
  });
  red['red-code-mail'] = mails.map((row) => ({
    kind: 'red-code-mail',
    subject: row.id,
    at: row.createdAt.getTime(),
    link: row.orderId === null ? null : `/order/${row.orderId}`,
    note: `${row.mailTries} ${row.mailTries === 1 ? 'try' : 'tries'}${row.sealedCode === null ? ', code expired' : ''}`,
  }));
  for (const [issueKind, kind] of Object.entries(ISSUE_KINDS)) {
    // A website order's payment links to the order, where its code and its refund are.
    const issues = await client.$queryRaw<{ id: bigint; store: string; refHash: string; householdId: string | null; tvIdHash: string | null; at: Date; amount: string | null; currency: string | null; orderId: string | null }[]>`
      SELECT i."id", i."store", i."refHash", i."householdId", i."tvIdHash", i."at", i."amount", i."currency", o."id" AS "orderId"
      FROM "PaymentIssue" AS i LEFT JOIN "WebOrder" AS o ON i."store" = 'paymentwall' AND o."refHash" = i."refHash"
      WHERE i."kind" = ${issueKind} AND o."refundedAt" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."refundedAt" IS NOT NULL AND ((l."store" = i."store" AND l."receiptHash" = i."refHash") OR l."voucherHash" = o."codeHash"))
        AND NOT EXISTS (SELECT 1 FROM "PaymentIssue" AS c WHERE c."kind" = ${SAMSUNG_CANCELLED} AND c."store" = i."store" AND c."refHash" = i."refHash")
      ORDER BY i."id" DESC LIMIT ${RED_READ}`;
    red[kind] = issues.map((row) => ({
      kind,
      subject: row.id.toString(),
      at: row.at.getTime(),
      link: row.orderId === null ? ownerLink(row.householdId, row.tvIdHash) : `/order/${row.orderId}`,
      note: `${row.store} ${row.refHash.slice(0, 8)}${paidNote(row.amount, row.currency)}`,
    }));
  }
  // Samsung licences refunded here: Samsung refunds only from its own portal (the interpretation, RELAY 94f "Assumptions").
  // Not those the daily job ended because Samsung cancelled the sale (step 98c3): nothing is left to do there.
  const samsung = await client.$queryRaw<{ id: bigint; kind: string; householdId: string | null; tvIdHash: string | null; refundedAt: Date }[]>`
    SELECT l."id", l."kind", l."householdId", l."tvIdHash", l."refundedAt" FROM "Licence" AS l
    WHERE l."store" = 'samsung' AND l."refundedAt" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "PaymentIssue" AS i WHERE i."kind" = ${SAMSUNG_CANCELLED} AND i."store" = 'samsung' AND i."refHash" = l."receiptHash")
    ORDER BY l."refundedAt" DESC LIMIT ${RED_READ}`;
  red['red-samsung-refund'] = samsung.map((row) => ({ kind: 'red-samsung-refund', subject: row.id.toString(), at: row.refundedAt.getTime(), link: ownerLink(row.householdId, row.tvIdHash), note: row.kind }));
  // `upgradesAlone`'s rule for every licence (licence-admin.ts): an upgrade counts only beside a One of its owner.
  const alone = await client.$queryRaw<{ id: bigint; householdId: string | null; tvIdHash: string | null; createdAt: Date; amount: string | null; currency: string | null }[]>`
    SELECT u."id", u."householdId", u."tvIdHash", u."createdAt", u."amount", u."currency" FROM "Licence" AS u
    WHERE u."kind" = 'upgrade' AND u."refundedAt" IS NULL AND NOT EXISTS (
      SELECT 1 FROM "Licence" AS o WHERE o."kind" = 'one' AND o."refundedAt" IS NULL
        AND ((u."householdId" IS NOT NULL AND o."householdId" = u."householdId") OR (u."householdId" IS NULL AND o."householdId" IS NULL AND o."tvIdHash" = u."tvIdHash")))
    ORDER BY u."id" DESC LIMIT ${RED_READ}`;
  red['red-upgrade-alone'] = alone.map((row) => ({ kind: 'red-upgrade-alone', subject: row.id.toString(), at: row.createdAt.getTime(), link: ownerLink(row.householdId, row.tvIdHash), note: `upgrade${paidNote(row.amount, row.currency)}` }));
  return red;
}

/**
 * The home's facts at `now`, read from the main database. Today and yesterday are days of `zone`
 * (the panel's settings, step 94h5b; Cairo by default): read live, so any zone works.
 */
export async function homeFacts(client: PrismaClient, now: number, zone: string = CAIRO_ZONE): Promise<HomeFacts> {
  const today = dayIn(now, zone);
  const yesterday = addDays(today, -1);
  const { job, countdown } = await jobFacts(client, now);
  const totals = { today: await dayTotals(client, today, zone), yesterday: await dayTotals(client, yesterday, zone) };
  return { job, countdown, today, yesterday, totals, red: await redItems(client) };
}
