/**
 * Which of the site's env names are set (RELAY step 94h5a). The admin panel is another Vercel
 * project and can't read the site's env, so the daily job notes it in its run's counts
 * (`JobRun('daily').counts.env`) for the panel's settings page: a name and whether it holds a
 * value, never the value, its length or any part of it.
 *
 * The names are those of docs/runbooks/web.md's "Vercel's environment" table, in its order; a test
 * holds the two lists together, and checks that each `*_ENV` list the site's modules export is here.
 */

/** The site's env names. */
export const SITE_ENV = [
  'DATABASE_URL',
  'R2_ACCOUNT_ID',
  'R2_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'LABLO_RATE_SECRET',
  'LABLO_LICENCE_KEY',
  'SAMSUNG_DPI_KEY',
  'SAMSUNG_APP_ID',
  'SAMSUNG_DPI_ZONE',
  'LABLO_RELAY_ORIGIN',
  'PAYMENTWALL_PROJECT_KEY',
  'PAYMENTWALL_SECRET_KEY',
  'PAYMENTWALL_TEST_UNTIL',
  'LABLO_WEB_PRICES',
  'LABLO_STORE_TIZEN',
  'LABLO_STORE_WEBOS',
  'LABLO_STORE_ANDROID',
  'LABLO_MAIL_SECRET',
  'LABLO_SITE_ORIGIN',
  'RESEND_API_KEY',
  'LABLO_MAIL_FROM',
  'LABLO_MAIL_REPLY_TO',
  'LABLO_ALERT_NTFY_URL',
  'LABLO_MAIL_WARN_AT',
  'CRON_SECRET',
] as const;

export type SiteEnvName = (typeof SITE_ENV)[number];

/** Each site name, and whether it is set; a type, not an interface, so `JobRun.counts` takes it as JSON. */
export type DailyEnv = { readonly [K in SiteEnvName]: boolean };

/** Whether each of the site's names holds a value in `env` (an empty value counts as unset, as every reader of them does). */
export function envPresent(env: Readonly<Record<string, string | undefined>>): DailyEnv {
  const present = {} as Record<SiteEnvName, boolean>;
  for (const name of SITE_ENV) {
    const value = env[name];
    present[name] = value !== undefined && value !== '';
  }
  return present;
}
