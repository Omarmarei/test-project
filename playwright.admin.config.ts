import { defineConfig, devices } from '@playwright/test';
import { ISSUER_ORIGIN, ISSUER_PORT, PANEL_ORIGIN, PANEL_PORT, panelEnv } from './apps/admin/e2e/admin-e2e';
import { NO_PRODUCTION_FLAGS } from './tv-defines.config';

/**
 * `pnpm e2e:admin` (RELAY step 94a5; docs/runbooks/admin.md): the admin panel's walk in a browser,
 * against `next start` (needs `pnpm build:admin`) and a fresh `lablo_admin_e2e` database on the
 * ADMIN_MIGRATE_URL server (apps/admin/e2e/global-setup.ts drops, creates and migrates it). Kept
 * out of `pnpm e2e` and `pnpm e2e:web`; CI's `admin` job runs it after `pnpm test:admin`.
 *
 * Two servers: the panel, and a stand-in Cloudflare Access team (apps/admin/e2e/access-stand-in.ts)
 * whose keys the panel fetches and whose tokens the specs send in `Cf-Access-Jwt-Assertion`.
 */
export default defineConfig({
  testDir: 'apps/admin/e2e',
  // One walk through one database, in order.
  fullyParallel: false,
  workers: 1,
  forbidOnly: process.env.CI !== undefined,
  // CI retries a failed test once, as in playwright.config.ts (RELAY step 95b).
  retries: process.env.CI !== undefined ? 1 : 0,
  reporter: process.env.CI !== undefined ? [['list'], ['./e2e/retry-summary-reporter.ts']] : 'list',
  outputDir: 'artifacts/playwright-admin-results',
  globalSetup: './apps/admin/e2e/global-setup.ts',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: PANEL_ORIGIN,
    trace: 'retain-on-failure',
    // No test reaches production (RELAY step 95h, tv-defines.config.ts).
    launchOptions: { args: [...NO_PRODUCTION_FLAGS] },
  },
  webServer: [
    {
      command: `pnpm --filter @lablo/admin exec next start --port ${PANEL_PORT} --hostname 127.0.0.1`,
      // Without an Access token every path answers 403, which counts as up.
      url: `http://127.0.0.1:${PANEL_PORT}/login`,
      // Never attach to a server another session left running on the same port.
      reuseExistingServer: false,
      timeout: 60_000,
      env: panelEnv(),
    },
    {
      command: 'pnpm exec tsx apps/admin/e2e/access-stand-in.ts',
      url: `${ISSUER_ORIGIN}/cdn-cgi/access/certs`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { LABLO_ADMIN_E2E_ISSUER_PORT: String(ISSUER_PORT) },
    },
  ],
});
