/**
 * The settings page's facts from the main database (RELAY step 94h5a; docs/design/admin-panel.md
 * §12 "Settings"): which of the site's env names the daily job last found set (site-env.ts: the
 * panel is another Vercel project and can't read the site's env), and whether the price book is in
 * charge of the website's prices (its first `web` row; until then the site reads `LABLO_WEB_PRICES`).
 *
 * The run's counts are cleared when a run starts and written when it ends well (job-run.ts), so the
 * names are those of the last good run, or none while a run goes, after a failed one, or before the
 * first run of a release that notes them.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import { DAILY_JOB } from '../src/server/job-run';
import type { SiteEnvName } from '../src/server/site-env';
import { SITE_ENV } from '../src/server/site-env';

export type { SiteEnvName } from '../src/server/site-env';
export { SITE_ENV } from '../src/server/site-env';
// The names the panel's own mail setup and blob store read (`createMailSetup`, `blobStoreFrom`).
export { MAIL_ENV } from '../src/server/mail';
export { R2_ENV } from '../src/server/services';
// The zone of every day, week and month the panel's totals use (cairo-day.ts).
export { CAIRO_ZONE } from '../src/server/cairo-day';

export interface SiteEnvLine {
  readonly name: SiteEnvName;
  /** Whether the run found it set; null when the run didn't note it (a release older than the name). */
  readonly set: boolean | null;
}

export interface SiteEnvRecord {
  /** When the run that noted them started. */
  readonly at: number;
  /** Every site name, in `SITE_ENV`'s order. */
  readonly names: readonly SiteEnvLine[];
}

export interface SettingsFacts {
  /** The site's names as the daily job's last good run noted them; null with no such note. */
  readonly siteEnv: SiteEnvRecord | null;
  /** Whether the price book has a website price, so the site reads its prices from it and ignores `LABLO_WEB_PRICES`. */
  readonly bookInCharge: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The names a run's counts noted, or null when they hold none. */
export function siteEnvOf(counts: unknown, at: number): SiteEnvRecord | null {
  const env = isObject(counts) ? counts.env : undefined;
  if (!isObject(env)) return null;
  return {
    at,
    names: SITE_ENV.map((name) => {
      const set = env[name];
      return { name, set: typeof set === 'boolean' ? set : null };
    }),
  };
}

/** The settings page's facts, read now. */
export async function settingsFacts(client: PrismaClient): Promise<SettingsFacts> {
  const [job, web] = await Promise.all([
    client.jobRun.findUnique({ where: { name: DAILY_JOB }, select: { startedAt: true, ok: true, counts: true } }),
    client.priceBook.findFirst({ where: { channel: 'web' }, select: { id: true } }),
  ]);
  const siteEnv = job === null || job.ok !== true ? null : siteEnvOf(job.counts, job.startedAt.getTime());
  return { siteEnv, bookInCharge: web !== null };
}
