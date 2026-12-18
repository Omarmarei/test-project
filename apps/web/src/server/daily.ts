/**
 * The daily job (decision 16, RELAY step 87c). Vercel's cron (`apps/web/vercel.json`: `DAILY_PATH`
 * at `DAILY_SCHEDULE`, in UTC) calls `GET /v1/cron/daily` once a day on every plan (on Hobby
 * somewhere within that hour), with `Authorization: Bearer <CRON_SECRET>`. It never retries a run
 * that failed and may call twice, so each part is safe to run again, and a missed day is caught up
 * by the next:
 *
 * 1. **The code mails still due** (`dueCodeMails`): each claimed and sent again by
 *    `deliverCodeMail`, at most `mails` a run and only while the run is within `budgetMs`. None is
 *    tried while the server has no mail setup (on Vercel until step 34): it would only count a try.
 *    Once the provider refuses a mail for its quota (`MAIL_QUOTA`, step 88a), the run starts no
 *    other. The counts say how many mails Resend counted today (step 88b, mail-meter.ts).
 * 2. **The codes never mailed** within 7 days of the payment are erased (`expireCodeMails`).
 * 3. **The sweeps**, each capped: the buyers' rows no longer needed (`sweepBuyerMails`), what the
 *    pass reminders left (`sweepReminderLeftovers`: step 87d's reminders and step 87f's household
 *    addresses went with decision 20's Q6, step 90b4), the unpaid orders and their rows
 *    (`sweepUnpaidOrders`), and the database-only sweeps the routes run as they go (unconfirmed
 *    subscribers, telemetry, diagnostics reports, remote codes, the TVs' countries since step
 *    94c6), so that a quiet site keeps no row past its time either. Since step 94f5 also the
 *    routes' sweeps with blobs (backups, idle households' sync slots and pairings, each row's blob
 *    first): at most `blobs` backups and households and `pairs` pairings a run, started only within
 *    `budgetMs`, and a failure ends only that sweep (`blobSweep`). Telemetry past what its table may
 *    hold goes before its 90 days (step 98d2, `trimTelemetry`). Each plain sweep runs alone: one
 *    that fails is null, and the next one still runs (legal task 12).
 * 3a. **The end sweeps** (legal task 12, record-ends.ts): every record that had no end date gets
 *    one. Those in `limits.counting` (all of them, until the owner's yes) only count what they would
 *    delete, into `would`.
 * 3b. **Samsung's cancellations** (step 94f6c, samsung-recheck.ts): the invoices of the Samsung
 *    licences bought in the last 120 days read again (at most `samsung` licences a run, lists read
 *    only within `budgetMs`), each cancelled one's licence ended (step 98c3), and one push when a run
 *    ends any. A failure ends only the re-read (`blobSweep`).
 * 4. **The daily totals** (step 94f2, `aggregateDays` in daily-stats.ts), after every deletion and
 *    within `statsMs`: the admin panel's counts per Cairo day.
 * 5. **The pushes to Omar's phone** (step 94f6b, daily-pushes.ts), after the totals they read and
 *    only within `statsMs`: what is stored, when it passes a share of its plan (step 98d2,
 *    stored.ts), the watch flags new since the last run, and the past week's digest once. A failure ends only them (logged); the next run tries what this one didn't push.
 *
 * Each run also notes what the admin panel can't see for itself (step 94f3, review line 9): the
 * blob store's and the limiter's status, the mails Resend counted today against its caps (a UTC
 * day: Resend's caps reset at 00:00 UTC), and the live config the site serves; and which of the
 * site's env names are set, never a value (step 94h5a, site-env.ts).
 *
 * Each run is recorded in `JobRun('daily')` (job-run.ts): started, then ended with its counts or its
 * error's kind (the error is then thrown as before). The route answers the counts; the log gets an
 * error's kind only.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client';
import type { CodeMailOutcome } from './buyer-mail';
import { deliverCodeMail, dueCodeMails, expireCodeMails, sweepBuyerMails, sweepReminderLeftovers } from './buyer-mail';
import type { StatsCounts } from './daily-stats';
import { aggregateDays } from './daily-stats';
import { dailyPushes, pushLine } from './daily-pushes';
import { db } from './db';
import { DAILY_JOB, jobEnded, jobStarted } from './job-run';
import { sweepDiag } from './diag';
import { sweepTvCountries } from './licence';
import type { ServicesStatus } from './health';
import { errorKind, servicesCheck } from './health';
import type { LiveConfig, LiveConfigSource } from './live-config';
import { liveConfig } from './live-config';
import { MAIL_DAY_CAP, MAIL_MONTH_CAP } from './mail-meter';
import { services } from './services';
import { apiError, json } from './http';
import type { Mail, MailSetup } from './mail';
import { mailOffered, mailSetup } from './mail';
import type { AlertPush } from './ntfy-alert';
import { alertFrom } from './ntfy-alert';
import type { EndCounts, SweepId } from './record-ends';
import { COUNTING_SWEEPS, endSweeps } from './record-ends';
import { sweepRemoteCodes } from './remote-code';
import type { SamsungRecheck } from './samsung-recheck';
import { cancelledText, recheckSamsung } from './samsung-recheck';
import { sweepUnpaidOrders } from './sale';
import type { SamsungCheckout } from './stores/samsung-dpi';
import { samsungCheckout } from './stores/samsung-dpi';
import { sweepSubscribers } from './subscribe';
import { sweepSync } from './sync';
import { sweepTelemetry, TELEMETRY_KEEP_BYTES, trimTelemetry } from './telemetry';
import { sweepBackups } from './backup';
import type { BlobStore } from './blob-store';
import { sweepPairs } from './pair';
import type { DailyEnv } from './site-env';
import { envPresent } from './site-env';
import type { Stored } from './stored';
import { readStored } from './stored';

/** The route Vercel's cron calls (`vercel.json`'s `path`). */
export const DAILY_PATH = '/v1/cron/daily';

/** When, in UTC: 06:00, the morning in the Gulf and the night in North America. */
export const DAILY_SCHEDULE = '0 6 * * *';

/** `CRON_SECRET`'s shortest length: Vercel's docs ask for a random string of at least 16 characters. */
export const CRON_SECRET_MIN = 16;

export interface DailyLimits {
  /** The code mails one run tries at most. */
  readonly mails: number;
  /** No mail is started after the run has taken this long (the route may run 60 s). */
  readonly budgetMs: number;
  /** The rows each sweep deletes at most. */
  readonly sweep: number;
  /** No day's totals are started after the run has taken this long (step 94f2, review line 7). */
  readonly statsMs: number;
  /** The backups, and the idle households' sync slots, each blob sweep deletes at most (step 94f5): each row's blob is a call to the store. */
  readonly blobs: number;
  /** The old pairings one run deletes at most, with their files (step 98d2). */
  readonly pairs: number;
  /** The bytes the telemetry table may hold after the run (step 98d2). */
  readonly telemetryBytes: number;
  /** The Samsung licences whose invoices one run reads again at most (step 94f6c). */
  readonly samsung: number;
  /** The end sweeps that only count what they would delete (legal task 12, `COUNTING_SWEEPS`). */
  readonly counting: ReadonlySet<SweepId>;
}

export const DAILY_LIMITS: DailyLimits = { mails: 200, budgetMs: 40_000, sweep: 1000, statsMs: 50_000, blobs: 50, pairs: 200, telemetryBytes: TELEMETRY_KEEP_BYTES, samsung: 200, counting: COUNTING_SWEEPS };

export { COUNTING_SWEEPS };
export type { SweepId };

/** The daily job's name in `JobRun` (job-run.ts). */
export { DAILY_JOB };

/** What the job needs: the database, the mail setup (asked only when a mail is due), the clock, and what it notes for the panel (step 94f3). */
export interface DailyDeps {
  readonly db: () => PrismaClient;
  readonly mail: () => MailSetup;
  readonly now: () => number;
  /** The blob store's and the limiter's status (`servicesCheck`; it never rejects). */
  readonly services: () => Promise<ServicesStatus>;
  /** The config the site serves now (`liveConfig`; it never rejects). */
  readonly config: () => Promise<LiveConfig>;
  /** The blob store the backups, the sync slots and the phone's files are in (step 94f5). */
  readonly blobs: () => BlobStore;
  /** Samsung Checkout, asked only when a Samsung licence is to be read again (step 94f6c); it throws while Samsung's env is unset. */
  readonly samsung: () => SamsungCheckout;
  /** The push to Omar's phone, or why there is none (step 94f6b, `alertFrom`); unset, the run pushes nothing and keeps no state. */
  readonly alert?: () => AlertPush | string;
  /** The env whose names the run notes as set or not (step 94h5a); unset, the process's own. */
  readonly env?: Env;
}

// The three below are types, not interfaces: `JobRun.counts` takes them as JSON objects.

/** The mails Resend counted on a UTC day, against its caps (step 94f3). */
export type DailyMail = {
  /** The UTC day the count is for. */
  readonly day: string;
  /** As this process last saw it (step 88b); null when it sent none today, or without Resend. */
  readonly today: number | null;
  readonly dayCap: number;
  readonly monthCap: number;
};

/** The live config the site served at the run (step 94f3): the panel's countdown. */
export type DailyConfig = {
  readonly source: LiveConfigSource;
  /** The release's id; null for the bundled file. */
  readonly releaseId: string | null;
  readonly issuedAt: number;
  readonly expiresAt: number;
  /** The licence token keys the doc lists; null when it has no licence block. */
  readonly tokenKeys: number | null;
};

/** The blob store's and the limiter's status (`ServicesStatus`). */
export type DailyServices = { readonly [K in keyof ServicesStatus]: ServicesStatus[K] };

/** What a run did. */
export interface DailyCounts {
  /** The code mails: sent, failed (tried again tomorrow), none (taken by another delivery), left (due, not tried: the budget ran out); null with no mail setup. */
  readonly codeMails: { readonly sent: number; readonly failed: number; readonly none: number; readonly left: number } | null;
  /** The mails Resend counted today (UTC) as this process last saw them (step 88b), with the caps. */
  readonly mail: DailyMail;
  /** The plain sweeps below: each null when it failed (its error's kind is logged), and the next one still runs (legal task 12). */
  readonly codesExpired: number | null;
  readonly buyerRows: number | null;
  /** What the pass reminders left (step 90b4): households' addresses and reminders' claims deleted. */
  readonly reminderRows: number | null;
  readonly unpaidOrders: number | null;
  readonly subscribers: number | null;
  readonly telemetry: number | null;
  /** The events deleted before their 90 days, as the table held too much (step 98d2, `trimTelemetry`). */
  readonly telemetryTrimmed: number | null;
  readonly diag: number | null;
  readonly remoteCodes: number | null;
  /** The TVs' countries not seen for the privacy text's days (step 94c6, `sweepTvCountries`). */
  readonly tvCountries: number | null;
  /** The end sweeps (legal task 12, record-ends.ts): what those out of `counting` deleted, and what those in it would have. */
  readonly ended: EndCounts;
  readonly would: EndCounts;
  /**
   * The sweeps with blobs (step 94f5): backups, sync slots and pairings deleted with their blobs;
   * null when the sweep failed (its error's kind is logged) or the run was past `budgetMs`.
   */
  readonly backups: number | null;
  readonly syncSlots: number | null;
  readonly pairs: number | null;
  /** Samsung's cancellations read again (step 94f6c); null when the re-read failed or the run was past `budgetMs`. */
  readonly samsung: SamsungRecheck | null;
  /** The daily totals (step 94f2, `aggregateDays`): the days written and left, and the snapshots. */
  readonly stats: StatsCounts;
  /** The bytes stored after the run's deletions (step 98d2); null when they couldn't be read. */
  readonly stored: Stored | null;
  /** The blob store's and the limiter's status at the run's start (step 94f3). */
  readonly services: DailyServices;
  readonly config: DailyConfig;
  /** Which of the site's env names were set at the run (step 94h5a): the panel can't read them. */
  readonly env: DailyEnv;
}

/** What the panel's countdown needs from `config` (step 94f3). */
export function dailyConfig(config: LiveConfig): DailyConfig {
  const { doc } = config;
  return { source: config.source, releaseId: config.releaseId, issuedAt: doc.issuedAt, expiresAt: doc.expiresAt, tokenKeys: doc.licence === undefined ? null : doc.licence.tokenKeys.length };
}

/** One run's mailing: its dependencies with the watched mail setup (`watchQuota`), and when it starts no other mail. */
interface Mailing {
  readonly deps: DailyDeps;
  /** True once the run is past its budget, or the provider refused one of its mails for its quota. */
  readonly stop: () => boolean;
}

/**
 * The run's mailing (step 88a): its sender is watched, and once the provider refuses a mail with
 * `MAIL_QUOTA` (the day's or the month's cap) the run starts no other mail: it would only be
 * refused too. That one counts as failed, the rest as left, and the next run
 * tries them again.
 */
function watchQuota(deps: DailyDeps, start: number, limits: DailyLimits): Mailing {
  let capped = false;
  const mail = (): MailSetup => {
    const setup = deps.mail();
    const send = (got: Mail): Promise<void> =>
      setup.sender.send(got).catch((error: unknown) => {
        if (errorKind(error) === 'MAIL_QUOTA') capped = true;
        throw error;
      });
    return { ...setup, sender: { send } };
  };
  return { deps: { ...deps, mail }, stop: () => capped || deps.now() - start >= limits.budgetMs };
}

/** The code mails due now, tried in turn until the run stops mailing. */
async function retryCodeMails(mailing: Mailing, client: PrismaClient, start: number, origin: string, limits: DailyLimits): Promise<DailyCounts['codeMails']> {
  const { deps } = mailing;
  if (!mailOffered(deps.mail)) return null;
  const due = await dueCodeMails(client, start, limits.mails);
  const counts: Record<CodeMailOutcome, number> = { sent: 0, failed: 0, none: 0 };
  let tried = 0;
  for (const orderId of due) {
    if (mailing.stop()) break;
    counts[await deliverCodeMail(deps, orderId, origin)] += 1;
    tried += 1;
  }
  return { ...counts, left: due.length - tried };
}

/**
 * Runs the day's work at `deps.now()`; the mails' links are on the mail setup's origin, else
 * `origin` (the request's own, in development). A database error ends the run: what was done stays
 * done, and the next run does the rest.
 */
export async function dailyJob(deps: DailyDeps, origin: string, limits: DailyLimits = DAILY_LIMITS): Promise<DailyCounts> {
  const client = deps.db();
  const start = deps.now();
  await jobStarted(client, DAILY_JOB, start);
  try {
    const counts = await dailyTasks(deps, client, start, origin, limits);
    await jobEnded(client, DAILY_JOB, deps.now(), { counts: { ...counts } });
    return counts;
  } catch (error) {
    // Recorded, then thrown as before: a failure to record it leaves the run started (red as well).
    await jobEnded(client, DAILY_JOB, deps.now(), { error: errorKind(error) }).catch(() => undefined);
    throw error;
  }
}

/** The run's tasks in order: the mails, the deletions, then the daily totals (review line 7). */
async function dailyTasks(deps: DailyDeps, client: PrismaClient, start: number, origin: string, limits: DailyLimits): Promise<DailyCounts> {
  // Both never reject, and are asked first: a run cut off at its time limit still says them.
  const [servicesStatus, config] = await Promise.all([deps.services(), deps.config()]);
  const mailing = watchQuota(deps, start, limits);
  const codeMails = await retryCodeMails(mailing, client, start, origin, limits);
  const mail: DailyMail = {
    day: new Date(deps.now()).toISOString().slice(0, 10),
    today: mailOffered(deps.mail) ? (deps.mail().meter?.today() ?? null) : null,
    dayCap: MAIL_DAY_CAP,
    monthCap: MAIL_MONTH_CAP,
  };
  const codesExpired = await alone('code mails', () => expireCodeMails(client, start));
  const buyerRows = await alone('buyer rows', () => sweepBuyerMails(client, start, limits.sweep));
  const reminderRows = await alone('reminder', () => sweepReminderLeftovers(client, limits.sweep));
  const unpaidOrders = await alone('unpaid orders', () => sweepUnpaidOrders(client, start, limits.sweep));
  const subscribers = await alone('subscribers', () => sweepSubscribers(deps, start, limits.sweep));
  const telemetry = await alone('telemetry', () => sweepTelemetry(deps, start, limits.sweep));
  const telemetryTrimmed = await alone('telemetry trim', () => trimTelemetry(deps, limits.telemetryBytes));
  const diag = await alone('reports', () => sweepDiag(deps, start, limits.sweep));
  const remoteCodes = await alone('remote codes', () => sweepRemoteCodes({ db: client }, start));
  const tvCountries = await alone('TV countries', () => sweepTvCountries(client, start, limits.sweep));
  const ends = await endSweeps({ db: () => client, secret: () => deps.mail().secret }, start, limits.sweep, limits.counting);
  const blobs = { db: () => client, blobs: deps.blobs() };
  const backups = await blobSweep(deps, start, limits, 'backups', () => sweepBackups(blobs, start, limits.blobs));
  const syncSlots = await blobSweep(deps, start, limits, 'sync', () => sweepSync(blobs, start, limits.blobs));
  const pairs = await blobSweep(deps, start, limits, 'pairs', () => sweepPairs({ db: client, blobs: blobs.blobs }, start, limits.pairs));
  const stop = (): boolean => deps.now() - start >= limits.budgetMs;
  const ended = async (count: number): Promise<void> => {
    if (deps.alert !== undefined) await pushLine(deps.alert(), 'Samsung cancellations', cancelledText(count));
  };
  const samsung = await blobSweep(deps, start, limits, 'Samsung', () => recheckSamsung({ db: client, samsung: deps.samsung, now: start, max: limits.samsung, stop, ended }));
  // After every deletion (the privacy text promises them), with a deadline of its own.
  const stats = await aggregateDays(client, start, () => deps.now() - start >= limits.statsMs);
  const stored = await storedNow(client);
  if (deps.alert !== undefined && deps.now() - start < limits.statsMs) await pushes(deps.alert, client, start, config, stored);
  return {
    codeMails,
    mail,
    codesExpired,
    buyerRows,
    reminderRows,
    unpaidOrders,
    subscribers,
    telemetry,
    telemetryTrimmed,
    diag,
    remoteCodes,
    tvCountries,
    ended: ends.ended,
    would: ends.would,
    backups,
    syncSlots,
    pairs,
    samsung,
    stats,
    stored,
    services: servicesStatus,
    config: dailyConfig(config),
    env: envPresent(deps.env ?? process.env),
  };
}

/** What is stored (step 98d2), or null with the error's kind logged: a size never ends the run. */
async function storedNow(client: PrismaClient): Promise<Stored | null> {
  try {
    return await readStored(client);
  } catch (error) {
    console.error(`daily: the stored sizes were not read (${errorKind(error)})`);
    return null;
  }
}

/** The run's pushes (step 94f6b): a failure (the database's, or the push setup's) ends only them. */
async function pushes(alert: () => AlertPush | string, client: PrismaClient, start: number, config: LiveConfig, stored: Stored | null): Promise<void> {
  try {
    await dailyPushes({ db: client, alert: alert(), now: start, configExpiresAt: config.doc.expiresAt, stored });
  } catch (error) {
    console.error(`daily: the pushes failed (${errorKind(error)})`);
  }
}

/** A plain sweep (legal task 12): its failure ends only it (null, the error's kind logged), and the next one runs. */
async function alone(name: string, sweep: () => Promise<number>): Promise<number | null> {
  try {
    return await sweep();
  } catch (error) {
    console.error(`daily: the ${name} sweep failed (${errorKind(error)})`);
    return null;
  }
}

/**
 * A sweep with blobs (step 94f5), or Samsung's re-read (step 94f6c): started only within
 * `budgetMs`, and a failure (the blob store's or Samsung's, most likely) ends only this sweep, so
 * that the daily totals still run. Null when not done.
 */
async function blobSweep<T>(deps: DailyDeps, start: number, limits: DailyLimits, name: string, sweep: () => Promise<T>): Promise<T | null> {
  if (deps.now() - start >= limits.budgetMs) return null;
  try {
    return await sweep();
  } catch (error) {
    console.error(`daily: the ${name} sweep failed (${errorKind(error)})`);
    return null;
  }
}

type Env = Readonly<Record<string, string | undefined>>;

const digest = (text: string): Buffer => createHash('sha256').update(text, 'utf8').digest();

/**
 * Whether `request` carries the cron's secret: null to go ahead, else the answer. 503 while
 * `CRON_SECRET` is unset or too short (logged, never its value); 401 for any other header. The
 * comparison takes the same time whatever was sent.
 */
export function cronRefusal(request: Request, env: Env = process.env): Response | null {
  const secret = env.CRON_SECRET ?? '';
  if (secret.length < CRON_SECRET_MIN) {
    console.error(`daily: CRON_SECRET is ${secret === '' ? 'not set' : `shorter than ${CRON_SECRET_MIN} characters`}`);
    return apiError(503, 'unavailable');
  }
  return timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`)) ? null : apiError(401, 'unauthorized');
}

/** The process's dependencies: the database and the mail setup when asked, the clock, the services' check (never reused: once a day) and the live config. */
export function dailyDeps(): DailyDeps {
  return { db, mail: () => mailSetup(), now: Date.now, services: servicesCheck(() => services(), { reuseMs: 0 }), config: () => liveConfig(), blobs: () => services().blobs, samsung: () => samsungCheckout(), alert: () => alertFrom(process.env) };
}

/** `GET /v1/cron/daily`: the counts; 401 without the cron's secret; 503 without one set, or when the job fails. */
export async function dailyRoute(request: Request, env: Env = process.env, deps: () => DailyDeps = dailyDeps): Promise<Response> {
  const refused = cronRefusal(request, env);
  if (refused !== null) return refused;
  try {
    return json(await dailyJob(deps(), new URL(request.url).origin), 200);
  } catch (error) {
    console.error(`daily: the job failed (${errorKind(error)})`);
    return apiError(503, 'unavailable');
  }
}
