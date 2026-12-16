/**
 * The daily job's pushes to Omar's phone (RELAY step 94f6b), through the same ntfy topic as the
 * sale pushes (`LABLO_ALERT_NTFY_URL`, ntfy-alert.ts). They run after the daily totals, and
 * remember what they pushed in `JobRun('daily').state`, so a second run on the same day pushes
 * nothing again:
 *
 * - **Abuse:** the watch flags (`watchFlags`, the panel's watch page) not seen in the last run, in
 *   one push that counts them by kind. The state keeps a hash of each flag's kind and subject, never
 *   the subject itself. A flag whose household is frozen or TV blocked already is remembered but
 *   not pushed: there is nothing left to do about it.
 * - **The week's digest:** the past Sunday-to-Saturday week (Cairo), pushed once by the first run
 *   of the week after it (Sunday's, or the next one when Sunday's run was missed): sales by
 *   channel, refunds and their rate, trials and how many of them bought, crashes, active TVs and
 *   the top version, the config's days left and the red-list items new that week.
 * - **What is stored** (step 98d2, stored.ts), first of the three: one push when the database or the
 *   blob store passes 50% or 80% of what its plan holds, and again only after it fell below. The
 *   state keeps the share each one was last seen at.
 *
 * The words name kinds and counts only: never a household, a TV, a code or an email. A push that
 * fails is logged by its error's kind and not retried; the state moves on either way.
 */
import { createHash } from 'node:crypto';
import { appHealthFacts } from '../../admin/app-health';
import { RED_KINDS, redItems } from '../../admin/home';
import type { SalesPeriod } from '../../admin/sales';
import { salesFacts } from '../../admin/sales';
import type { WatchKind } from '../../admin/watch';
import { WATCH_KINDS, watchFlags } from '../../admin/watch';
import type { PrismaClient } from '../generated/prisma/client';
import { addDays, cairoDay, cairoDayStart, weekOf } from './cairo-day';
import { errorKind } from './health';
import { DAILY_JOB } from './job-run';
import type { AlertPush } from './ntfy-alert';
import type { Stored } from './stored';
import { BLOBS_CAP, DATABASE_CAP, storedLevel } from './stored';

const DAY_MS = 86_400_000;

/** What the job remembers between runs (`JobRun.state`). */
export type PushState = {
  /** The hashes of the watch flags the last run saw (`flagHash`). */
  readonly watch: readonly string[];
  /** The Sunday of the last week whose digest was pushed, or null. */
  readonly digest: string | null;
  /** The share of its plan (`storedLevel`) the database and the blob store were last seen at. */
  readonly stored: StoredLevels;
};
type StoredLevels = { readonly database: number; readonly blobs: number };

const NOTHING_STORED: StoredLevels = { database: 0, blobs: 0 };
const NO_STATE: PushState = { watch: [], digest: null, stored: NOTHING_STORED };
const HASH_TEXT = /^[0-9a-f]{16}$/;
const DAY_TEXT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** A flag's kind and subject as 16 hex characters: the state never holds a subject. */
export function flagHash(kind: string, subject: string): string {
  return createHash('sha256').update(`${kind}|${subject}`, 'utf8').digest('hex').slice(0, 16);
}

/** The stored state, or an empty one when it is missing or not this shape. */
export function pushStateOf(value: unknown): PushState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return NO_STATE;
  const { watch, digest, stored } = value as Record<string, unknown>;
  const { database, blobs } = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>;
  return {
    watch: Array.isArray(watch) ? watch.filter((hash): hash is string => typeof hash === 'string' && HASH_TEXT.test(hash)) : [],
    digest: typeof digest === 'string' && DAY_TEXT.test(digest) ? digest : null,
    stored: { database: typeof database === 'number' ? database : 0, blobs: typeof blobs === 'number' ? blobs : 0 },
  };
}

const sizeText = (bytes: number): string => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

/** The storage push: a line for each that passed a share it wasn't at before; null with none. */
export function storedText(stored: Stored, before: StoredLevels): string | null {
  const line = (what: string, bytes: number, cap: number, level: number, was: number): string[] => (level <= was ? [] : [`${what}: ${sizeText(bytes)}, over ${level}% of the plan's ${sizeText(cap)}`]);
  const lines = [
    ...line(`the database (telemetry ${sizeText(stored.telemetry)})`, stored.database, DATABASE_CAP, storedLevel(stored.database, DATABASE_CAP), before.database),
    ...line('the backups and sync', stored.blobs, BLOBS_CAP, storedLevel(stored.blobs, BLOBS_CAP), before.blobs),
  ];
  return lines.length === 0 ? null : ['Lablo storage (runbook web.md, "Near a plan\'s limit"):', ...lines].join('\n');
}

/** The abuse push: the new flags counted by kind, in `WATCH_KINDS`' order. */
export function watchText(kinds: readonly WatchKind[]): string {
  const counts = WATCH_KINDS.flatMap((kind) => {
    const n = kinds.filter((each) => each === kind).length;
    return n === 0 ? [] : [`${kind} ${n}`];
  });
  return `Lablo watch: ${kinds.length} new ${kinds.length === 1 ? 'flag' : 'flags'} (${counts.join(', ')}). Look at the panel's watch page.`;
}

/** What the digest says (every count already read). */
export interface Digest {
  readonly week: SalesPeriod;
  readonly sales: number;
  readonly usd: string;
  readonly byChannel: readonly { readonly key: string; readonly sales: number }[];
  readonly refunds: number;
  readonly refundsUsd: string;
  /** Refunds over sales, 0 to 1; null with no sale. */
  readonly rate: number | null;
  readonly trials: number;
  readonly trialToPurchase: { readonly started: number; readonly paid: number };
  readonly crashes: number;
  readonly activeTvs: number;
  readonly topVersion: { readonly platform: string; readonly version: string; readonly share: number } | null;
  /** The live config's whole days left; null when the run has none. */
  readonly configDaysLeft: number | null;
  readonly newRed: number;
}

const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;
const configWords = (daysLeft: number | null): string => (daysLeft === null ? 'not known' : daysLeft < 0 ? `expired ${-daysLeft} days ago` : `${daysLeft} days left`);

/** The digest's push: one line per subject. */
export function digestText(digest: Digest): string {
  const channels = digest.byChannel.filter((line) => line.sales > 0).map((line) => `${line.key} ${line.sales}`);
  const top = digest.topVersion;
  return [
    `Lablo week ${digest.week.from} to ${digest.week.to}`,
    `Sales: ${digest.sales}${channels.length === 0 ? '' : ` (${channels.join(', ')})`}, US$${digest.usd}`,
    `Refunds: ${digest.refunds}${digest.rate === null ? '' : ` (${percent(digest.rate)} of sales)`}, US$${digest.refundsUsd}`,
    `Trials: ${digest.trials}; ${digest.trialToPurchase.paid} of the ${digest.trialToPurchase.started} TVs first seen that week have bought`,
    `Crashes: ${digest.crashes}`,
    `Active TVs: ${digest.activeTvs}${top === null ? '' : `; top version ${top.platform} ${top.version} (${percent(top.share)})`}`,
    `Config: ${configWords(digest.configDaysLeft)}`,
    `New red-list items: ${digest.newRed}`,
  ].join('\n');
}

/** The week before the one `now` is in (Cairo), Sunday to Saturday. */
export function lastWeek(now: number): SalesPeriod {
  const from = addDays(weekOf(cairoDay(now)), -7);
  return { kind: 'week', from, to: addDays(from, 6) };
}

/** Reads the digest of `week` at `now`; `expiresAt` is the live config's. */
export async function readDigest(client: PrismaClient, week: SalesPeriod, now: number, expiresAt: number | null): Promise<Digest> {
  const sales = await salesFacts(client, week, now);
  const health = await appHealthFacts(client, week, now);
  const from = cairoDayStart(week.from);
  const to = cairoDayStart(addDays(week.to, 1));
  const red = await redItems(client);
  const newRed = RED_KINDS.reduce((sum, kind) => sum + red[kind].filter((item) => item.at >= from && item.at < to).length, 0);
  const top = health.active.versions[0];
  return {
    week,
    sales: sales.total.sales,
    usd: sales.total.usd,
    byChannel: sales.byChannel,
    refunds: sales.total.refunds,
    refundsUsd: sales.total.refundsUsd,
    rate: sales.total.rate,
    trials: sales.trials,
    trialToPurchase: sales.trialToPurchase,
    crashes: health.crashes.total,
    activeTvs: health.active.total,
    topVersion: top === undefined ? null : { platform: top.platform, version: top.version, share: top.share },
    configDaysLeft: expiresAt === null ? null : Math.floor((expiresAt - now) / DAY_MS),
    newRed,
  };
}

export interface DailyPushDeps {
  readonly db: PrismaClient;
  /** The push, or why there is none (logged; the state moves on). */
  readonly alert: AlertPush | string;
  readonly now: number;
  /** The live config's expiry the run noted. */
  readonly configExpiresAt: number | null;
  /** What is stored now; null when it couldn't be read (the state then stays). */
  readonly stored: Stored | null;
}

/** What a run pushed: the new watch flags, and the week whose digest went (its Sunday) or null. */
export type DailyPushed = { readonly watchNew: number; readonly digest: string | null };

/** Pushes `text`, or logs why not (`what` names it); never rejects. The daily job's Samsung cancellations use it too (step 94f6c). */
export async function pushLine(alert: AlertPush | string, what: string, text: string): Promise<void> {
  if (typeof alert === 'string') {
    console.warn(`daily: the ${what} was not pushed (${alert})`);
    return;
  }
  try {
    await alert.push(text);
  } catch (error) {
    console.warn(`daily: the ${what} push failed (${errorKind(error)})`);
  }
}

/** The run's pushes (after the daily totals), then the state they leave. */
export async function dailyPushes(deps: DailyPushDeps): Promise<DailyPushed> {
  const { db: client, now } = deps;
  const row = await client.jobRun.findUnique({ where: { name: DAILY_JOB }, select: { state: true } });
  const state = pushStateOf(row?.state);
  const storage = deps.stored === null ? null : storedText(deps.stored, state.stored);
  if (storage !== null) await pushLine(deps.alert, 'storage', storage);
  const stored = deps.stored === null ? state.stored : { database: storedLevel(deps.stored.database, DATABASE_CAP), blobs: storedLevel(deps.stored.blobs, BLOBS_CAP) };
  const seen = new Set(state.watch);
  const flags = await watchFlags(client, now);
  const hashes = flags.map((flag) => flagHash(flag.kind, flag.subject));
  const fresh = flags.filter((flag, i) => !seen.has(hashes[i]!) && flag.stopped !== true).map((flag) => flag.kind);
  if (fresh.length > 0) await pushLine(deps.alert, 'watch', watchText(fresh));
  const week = lastWeek(now);
  let digest: string | null = null;
  if (state.digest !== week.from) {
    await pushLine(deps.alert, 'digest', digestText(await readDigest(client, week, now, deps.configExpiresAt)));
    digest = week.from;
  }
  const next: PushState = { watch: [...new Set(hashes)].sort(), digest: digest ?? state.digest, stored };
  await client.jobRun.update({ where: { name: DAILY_JOB }, data: { state: next } });
  return { watchNew: fresh.length, digest };
}
