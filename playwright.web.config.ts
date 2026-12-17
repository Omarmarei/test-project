import { defineConfig, devices } from '@playwright/test';
import { E2E_BOOK_DATABASE, E2E_BOOK_PORT, E2E_CLOSED_ENV, E2E_CLOSED_PORT, E2E_CRON_ENV, E2E_DATABASE, E2E_MAIL_ENV, E2E_OPEN_ENV, E2E_PAYMENTWALL_ENV, E2E_SALE_ENV, E2E_SAMSUNG_ENV, E2E_SAMSUNG_PORT, E2E_STORE_ENV, serverUrl, withDatabase } from './apps/web/test/web-db';
import { REMOTE_RELAY_COMMAND, REMOTE_RELAY_LOG, REMOTE_RELAY_ORIGIN } from './e2e/remote-relay';
import { NO_PRODUCTION_FLAGS } from './tv-defines.config';

/**
 * `pnpm e2e:web` (docs/runbooks/web.md), against `next start` (needs `pnpm build:web`) and a fresh
 * `lablo_e2e` database (apps/web/e2e/global-setup.ts drops, creates and migrates it, and the price
 * book's server's `lablo_e2e_book`, step 94e1). Kept out of
 * `pnpm e2e`, which needs no database; CI's `web` job runs it. Two projects:
 * - `phone` (RELAY step 31b, docs/runbooks/web.md "The phone page"): the phone page in a
 *   phone-sized Chromium; the specs (apps/web/e2e) play the TV themselves, over the API;
 * - `tv` (step 31c3): the TV's pairing screen in its dev app (the second web server) against the
 *   real API, through a test front (e2e/api-front.ts), with the mock provider and a scripted phone
 *   (e2e/pairing-api.spec.ts); the backup's wipe and restore (e2e/backup-api.spec.ts, step 32d1);
 * - `remote` (step 77d2): the remote page `/r` in a phone-sized Chromium against the relay under
 *   `wrangler dev` (the fourth web server, e2e/remote-relay.ts), the TV played from Node by data's
 *   `RelayService` (e2e/remote-page-api.spec.ts). The page is on a loopback origin, so Chromium's
 *   Local Network Access lets its socket reach 127.0.0.1.
 */
const PORT = Number(process.env.LABLO_WEB_E2E_PORT ?? 3101);
/** The TV's dev app; `pnpm e2e` uses 5391. */
const TV_PORT = Number(process.env.LABLO_WEB_E2E_TV_PORT ?? 5393);
/** The `tv` projects' specs' folder and browser: the TV canvas is 1920x1080, as in `pnpm e2e`. */
const TV = { testDir: 'e2e', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 }, baseURL: `http://localhost:${TV_PORT}` } };
/** The helper tests (RELAY step 79), by their titles: the `tv-helpers` project's, left out of `tv`'s. */
const HELPER_TESTS = /\(step 79/;

export default defineConfig({
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  // CI retries a failed test once, as in playwright.config.ts (RELAY step 95b).
  retries: process.env.CI !== undefined ? 1 : 0,
  reporter:
    process.env.CI !== undefined ? [['list'], ['html', { open: 'never', outputFolder: 'artifacts/playwright-web-report' }], ['./e2e/retry-summary-reporter.ts']] : 'list',
  outputDir: 'artifacts/playwright-web-results',
  globalSetup: './apps/web/e2e/global-setup.ts',
  use: {
    trace: 'retain-on-failure',
    // No test reaches production (RELAY step 95h, tv-defines.config.ts).
    launchOptions: { args: [...NO_PRODUCTION_FLAGS] },
  },
  projects: [
    // The helper tests (step 79: e2e/phone-remote-api.spec.ts's titles with "(step 79", and the helper's "no plaintext" run,
    // e2e/helper-no-plaintext.spec.ts, step 79e2), one at a time in each file, and first, so they run beside the licence
    // specs, which join no relay. Their TVs, phone pages and doors join from 127.0.0.1: the two locales side by side took a
    // minute to 62 (leg 312), back to back to 57 (leg 314). The relay here allows 240 joins a minute (step 79e1);
    // production's 60 is one household's.
    { ...TV, name: 'tv-helpers', testMatch: /(phone-remote-api|helper-no-plaintext)\.spec\.ts$/, grep: HELPER_TESTS, fullyParallel: false },
    // (Its visitor is in the US unless a spec says otherwise: the website sells by country, with no default price.)
    { name: 'phone', testDir: 'apps/web/e2e', use: { ...devices['Pixel 7'], baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { 'x-vercel-ip-country': 'US' } } },
    {
      ...TV,
      grepInvert: HELPER_TESTS,
      name: 'tv',
      // The TV's pairing against the real API (step 31c3), the "no plaintext" run with the real phone page (step 31e),
      // step 32's wipe restored from the real backup routes (step 32d1), a backup without logins (step 32d4b), and a voucher
      // unlocking a locked TV (step 72d); the licence specs after it (steps 73a-75a2b: the LG's Paymentwall purchase last), and
      // Samsung's lists' keys from the second server (step 76a3), and the TV's phone remote with the real relay and phone page (step 78a1), and its "no plaintext" run (step 78i),
      // and "Buy on your phone" with the QR's link opened on a phone (step 78w4b2b), and a code bought on the website typed on a TV (step 78w5),
      // and "Not now"'s row with no trial (step 78x1b), and sync's two routes with sealed sections (step 80b2, no TV page),
      // and sync across real TVs (step 80h).
      testMatch: /(pairing-api|no-plaintext|backup-api|backup-logins|licence-voucher-api|licence-household-api|licence-seats-api|licence-link-api|licence-add-tv-api|licence-two-tvs-api|licence-buy-api|licence-reinstall-api|licence-paymentwall-api|licence-samsung-api|licence-phone-api|licence-website-api|licence-no-trial-api|phone-remote-api|relay-no-plaintext|sync-api|sync-tvs-api)\.spec\.ts$/,
    },
    { name: 'remote', testDir: 'e2e', testMatch: /remote-page-api\.spec\.ts$/, use: { ...devices['Pixel 7'], baseURL: `http://127.0.0.1:${PORT}` } },
  ],
  webServer: [
    {
      // The server starts before the global setup makes the database: `/p` answers without one.
      command: `pnpm --filter @lablo/web exec next start --port ${PORT} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${PORT}/p`,
      // Never attach to a server another session left running on the same port.
      reuseExistingServer: false,
      timeout: 60_000,
      // Paymentwall's made-up keys (step 71c2): the e2e signs a pingback with them. Samsung's stay unset (its purchase answers 503).
      // The website sale's made-up prices (step 78w2) switch its order route on. One store's made-up page (step 83a).
      // A made-up mail secret (step 87a2): the e2e signs a buyer's stop link with it.
      env: { DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE), NEXT_TELEMETRY_DISABLED: '1', ...E2E_OPEN_ENV, ...E2E_PAYMENTWALL_ENV, ...E2E_SALE_ENV, ...E2E_STORE_ENV, ...E2E_MAIL_ENV, ...E2E_CRON_ENV },
    },
    {
      // The same build with Samsung Checkout's made-up env (step 76a3), for e2e/licence-samsung-api.spec.ts only: the real
      // route's CheckValues. A Samsung purchase here would call Samsung's real staging host, so no spec posts one.
      command: `pnpm --filter @lablo/web exec next start --port ${E2E_SAMSUNG_PORT} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${E2E_SAMSUNG_PORT}/p`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE), NEXT_TELEMETRY_DISABLED: '1', ...E2E_OPEN_ENV, ...E2E_SAMSUNG_ENV },
    },
    {
      // The price book's server (step 94e1), for apps/web/e2e/price-book.spec.ts only: its own database, so the book's rows
      // never reach the first two servers, and the first server's made-up prices, which the book's rows must override.
      // Also the website notice's (step 94h3, apps/web/e2e/site-notice.spec.ts): its notice shows on no other spec's pages.
      command: `pnpm --filter @lablo/web exec next start --port ${E2E_BOOK_PORT} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${E2E_BOOK_PORT}/p`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { DATABASE_URL: withDatabase(serverUrl(), E2E_BOOK_DATABASE), NEXT_TELEMETRY_DISABLED: '1', ...E2E_OPEN_ENV, ...E2E_PAYMENTWALL_ENV, ...E2E_SALE_ENV },
    },
    {
      // The public site as lablo.net shows it until it is published (site-gate.ts), for apps/web/e2e/site-closed.spec.ts only:
      // no `LABLO_SITE_OPEN`, and the hash of a made-up preview key.
      command: `pnpm --filter @lablo/web exec next start --port ${E2E_CLOSED_PORT} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${E2E_CLOSED_PORT}/`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE), NEXT_TELEMETRY_DISABLED: '1', LABLO_SITE_OPEN: '', ...E2E_CLOSED_ENV, ...E2E_MAIL_ENV },
    },
    {
      command: `pnpm --filter @lablo/app-tv exec vite --port ${TV_PORT} --strictPort`,
      url: `http://localhost:${TV_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // The relay for the remote page (step 77d2): the build's default origin, never one left running (a `pnpm
      // relay:dev` on the port stops the run), rooms of 30 s, and a local address key (step 78y3: without one the
      // relay opens no room; not a secret). Its config is the relay's with 240 joins a minute (step 79e1,
      // apps/relay/wrangler.e2e.json): every browser of the run joins from 127.0.0.1.
      command: REMOTE_RELAY_COMMAND,
      url: `${REMOTE_RELAY_ORIGIN}/v1/health`,
      reuseExistingServer: false,
      timeout: 90_000,
      // Its log to a file of the run's (step 78i: e2e/relay-no-plaintext.spec.ts searches it).
      env: { WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1', WRANGLER_LOG_PATH: REMOTE_RELAY_LOG },
    },
  ],
});
