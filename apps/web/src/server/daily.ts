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
 * 2. **The reminders** (step 87d, `reminders.ts`): 30 and 7 days before a pass bought for oneself
 *    ends, each claimed first, so it goes once. At most `reminders` a run, within the same budget
 *    (the code mails go first); none without a mail setup. Once the provider refuses a mail for its
 *    quota (`MAIL_QUOTA`, step 88a), the run starts no other mail of either kind. The counts say
 *    how many mails Resend counted today (step 88b, mail-meter.ts).
 * 3. **The codes never mailed** within 7 days of the payment are erased (`expireCodeMails`).
 * 4. **The sweeps**, each capped: the buyers' rows no longer needed (`sweepBuyerMails`, and step
 *    87d's `sweepEndedRows` 30 days after a pass's end), the reminders' claims past their end, the
 *    households' addresses never confirmed within 48 hours (step 87f1), the unpaid orders and their rows (`sweepUnpaidOrders`), and the database-only sweeps the routes
 *    run as they go (unconfirmed subscribers, telemetry, diagnostics reports, remote codes), so
 *    that a quiet site keeps no row past its time either.
 *
 * The route answers the counts; the log gets an error's kind only.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Licence } from '@lablo/protocol';
import type { PrismaClient } from '../generated/prisma/client';
import type { CodeMailOutcome } from './buyer-mail';
import { deliverCodeMail, dueCodeMails, expireCodeMails, sweepBuyerMails } from './buyer-mail';
import { db } from './db';
import { sweepDiag } from './diag';
import { errorKind } from './health';
import { sweepUnconfirmedMails } from './household-mail';
import { apiError, json } from './http';
import type { Mail, MailSetup } from './mail';
import { mailOffered, mailSetup } from './mail';
import type { OwnedRow, ReminderOutcome } from './reminders';
import { dueReminders, ownedRows, ownerEnds, sendReminder, sweepEndedRows, sweepReminderClaims } from './reminders';
import { sweepRemoteCodes } from './remote-code';
import { sweepUnpaidOrders } from './sale';
import { sweepSubscribers } from './subscribe';
import { sweepTelemetry } from './telemetry';

/** The route Vercel's cron calls (`vercel.json`'s `path`). */
export const DAILY_PATH = '/v1/cron/daily';

/** When, in UTC: 06:00, the morning in the Gulf and the night in North America. */
export const DAILY_SCHEDULE = '0 6 * * *';

/** `CRON_SECRET`'s shortest length: Vercel's docs ask for a random string of at least 16 characters. */
export const CRON_SECRET_MIN = 16;

export interface DailyLimits {
  /** The code mails one run tries at most. */
  readonly mails: number;
  /** The reminders one run tries at most. */
  readonly reminders: number;
  /** No mail is started after the run has taken this long (the route may run 60 s): code mails and reminders together. */
  readonly budgetMs: number;
  /** The rows each sweep deletes at most. */
  readonly sweep: number;
}

export const DAILY_LIMITS: DailyLimits = { mails: 200, reminders: 200, budgetMs: 40_000, sweep: 1000 };

/** What the job needs: the database, the mail setup (asked only when a mail is due) and the clock. */
export interface DailyDeps {
  readonly db: () => PrismaClient;
  readonly mail: () => MailSetup;
  readonly now: () => number;
}

/** What a run did. */
export interface DailyCounts {
  /** The code mails: sent, failed (tried again tomorrow), none (taken by another delivery), left (due, not tried: the budget ran out); null with no mail setup. */
  readonly codeMails: { readonly sent: number; readonly failed: number; readonly none: number; readonly left: number } | null;
  /** The reminders: sent, failed (tried again tomorrow), none (claimed first by another run), left (due, not tried: the cap or the budget); null with no mail setup. */
  readonly reminders: { readonly sent: number; readonly failed: number; readonly none: number; readonly left: number } | null;
  /** The mails Resend counted today (UTC) as this process last saw them (step 88b); null when it sent none today, or without Resend. */
  readonly mailsToday: number | null;
  readonly codesExpired: number;
  readonly buyerRows: number;
  /** Rows about a pass deleted 30 days after its end, or with a licence that never ends or none (step 87d). */
  readonly endedRows: number;
  /** Reminders' claims deleted once their end passed. */
  readonly reminderClaims: number;
  /** Households' addresses never confirmed, deleted 48 hours after their latest confirmation mail (step 87f1). */
  readonly unconfirmedRows: number;
  readonly unpaidOrders: number;
  readonly subscribers: number;
  readonly telemetry: number;
  readonly diag: number;
  readonly remoteCodes: number;
}

/** One run's mailing: its dependencies with the watched mail setup (`watchQuota`), and when it starts no other mail. */
interface Mailing {
  readonly deps: DailyDeps;
  /** True once the run is past its budget, or the provider refused one of its mails for its quota. */
  readonly stop: () => boolean;
}

/**
 * The run's mailing (step 88a): its sender is watched, and once the provider refuses a mail with
 * `MAIL_QUOTA` (the day's or the month's cap) the run starts no other mail, code mail or reminder:
 * it would only be refused too. That one counts as failed, the rest as left, and the next run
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

/** The reminders due now (`rows` and their owners' `ends`), sent in turn within the run's cap, until it stops mailing. */
async function sendReminders(mailing: Mailing, client: PrismaClient, rows: readonly OwnedRow[], ends: ReadonlyMap<string, Licence | null>, start: number, origin: string, limits: DailyLimits): Promise<DailyCounts['reminders']> {
  const { deps } = mailing;
  if (!mailOffered(deps.mail)) return null;
  const setup = deps.mail();
  const due = await dueReminders(client, rows, ends, start, setup.secret);
  const counts: Record<ReminderOutcome, number> = { sent: 0, failed: 0, none: 0 };
  let tried = 0;
  for (const reminder of due.slice(0, limits.reminders)) {
    if (mailing.stop()) break;
    counts[await sendReminder(deps, setup, reminder, origin)] += 1;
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
  const mailing = watchQuota(deps, start, limits);
  const codeMails = await retryCodeMails(mailing, client, start, origin, limits);
  const rows = await ownedRows(client, start);
  const ends = await ownerEnds(client, rows);
  const reminders = await sendReminders(mailing, client, rows, ends, start, origin, limits);
  const mailsToday = mailOffered(deps.mail) ? (deps.mail().meter?.today() ?? null) : null;
  const codesExpired = await expireCodeMails(client, start);
  const buyerRows = await sweepBuyerMails(client, start, limits.sweep);
  const endedRows = await sweepEndedRows(client, rows, ends, start, limits.sweep);
  const reminderClaims = await sweepReminderClaims(client, start, limits.sweep);
  const unconfirmedRows = await sweepUnconfirmedMails(client, start, limits.sweep);
  const unpaidOrders = await sweepUnpaidOrders(client, start, limits.sweep);
  const subscribers = await sweepSubscribers(deps, start, limits.sweep);
  const telemetry = await sweepTelemetry(deps, start, limits.sweep);
  const diag = await sweepDiag(deps, start, limits.sweep);
  const remoteCodes = await sweepRemoteCodes({ db: client }, start);
  return { codeMails, reminders, mailsToday, codesExpired, buyerRows, endedRows, reminderClaims, unconfirmedRows, unpaidOrders, subscribers, telemetry, diag, remoteCodes };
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

/** The process's dependencies: the database and the mail setup when asked, and the clock. */
export function dailyDeps(): DailyDeps {
  return { db, mail: () => mailSetup(), now: Date.now };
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
