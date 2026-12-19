import { defineConfig, devices } from '@playwright/test';
import { NO_PRODUCTION_FLAGS } from './tv-defines.config';

/**
 * Desktop end-to-end tests (e2e/). The TV canvas is 1920x1080.
 * - hello.spec.ts drives the Vite dev app (platform-browser) with the keyboard as remote.
 * - tv-bundle.spec.ts loads the built TV bundles (dist/tv, from pnpm build:tv) in desktop
 *   Chromium. The old engine (Chromium 68) is covered by the step-2b harness instead.
 */
const PORT = Number(process.env.LABLO_E2E_PORT ?? 5391);
/** S6 at scale (RELAY step 15b) only on request: `pnpm lab:scale`, or `LABLO_LAB_SCALE=1`. */
const LAB_SCALE = process.env.npm_lifecycle_event === 'lab:scale' || process.env.LABLO_LAB_SCALE === '1';
/** S5 on the generated media (RELAY step 15c) only on request: `pnpm lab:media` (in `pnpm verify:media`), or `LABLO_LAB_MEDIA=1`. */
const LAB_MEDIA = process.env.npm_lifecycle_event === 'lab:media' || process.env.LABLO_LAB_MEDIA === '1';
/** Playback on the generated media (RELAY step 18) only on request: `pnpm e2e:media` (in `pnpm verify:media`), or `LABLO_E2E_MEDIA=1`. */
const E2E_MEDIA = process.env.npm_lifecycle_event === 'e2e:media' || process.env.LABLO_E2E_MEDIA === '1';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  // CI retries a failed test once (RELAY step 95b, Omar's decision 3); a pass on the retry is listed
  // in the job's summary (e2e/retry-summary-reporter.ts). Local runs never retry.
  retries: process.env.CI !== undefined ? 1 : 0,
  reporter:
    process.env.CI !== undefined ? [['list'], ['html', { open: 'never', outputFolder: 'artifacts/playwright-report' }], ['./e2e/retry-summary-reporter.ts']] : 'list',
  outputDir: 'artifacts/playwright-results',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1920, height: 1080 },
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // No test reaches production (RELAY step 95h): a spec that sets launch options keeps these flags.
    launchOptions: { args: [...NO_PRODUCTION_FLAGS] },
  },
  projects: [
    // pairing-api.spec.ts, no-plaintext.spec.ts, backup-api.spec.ts, backup-logins.spec.ts and licence-voucher-api.spec.ts need `next start` and its database: `pnpm e2e:web` runs them (RELAY steps 31c3, 31e, 32d1, 32d4b, 72d), and remote-page-api.spec.ts, phone-remote-api.spec.ts and relay-no-plaintext.spec.ts its relay (steps 77d2, 78a1 and 78i).
    { name: 'chromium', testIgnore: /(throttled|lab-scale|lab-media|playback-media|player-media|prayer-media|pairing-api|no-plaintext|backup-api|backup-logins|licence-voucher-api|licence-household-api|licence-seats-api|licence-link-api|licence-add-tv-api|licence-two-tvs-api|licence-buy-api|licence-reinstall-api|licence-paymentwall-api|licence-samsung-api|licence-phone-api|licence-website-api|licence-no-trial-api|remote-page-api|phone-remote-api|relay-no-plaintext|sync-api|sync-tvs-api)\.spec\.ts$/ },
    // The CPU-throttled timings (RELAY steps 14b and 23d) run after every other test, one test
    // at a time (one worker: the live list's file and the grid's never overlap), so no other
    // browser competes for the CPU while they measure. Their trace keeps the actions, the console
    // and the network, without the DOM snapshot taken around every evaluate (on the throttled main
    // thread, between a timed key and the frame its press waits for) or the screencast (frames
    // encoded beside the timed page): on the 2-vCPU runners of a private repo both ran inside the
    // timings (RELAY step 57).
    {
      name: 'throttled',
      testMatch: /throttled\.spec\.ts$/,
      dependencies: ['chromium'],
      fullyParallel: false,
      workers: 1,
      use: { trace: { mode: 'retain-on-failure', snapshots: false, screenshots: false } },
    },
    // The touch kit and, from step 103, the touch screens (RELAY step 102e1): the dev app's
    // `?ui=touch` with touch events, a phone's size by default; each spec also runs its checks
    // at the other sizes (360, 412, 800 and 1280 wide). Their files end in `.touch.ts`, which
    // the chromium project's default `*.spec.ts` never matches.
    { name: 'touch', testMatch: /\.touch\.ts$/, use: { hasTouch: true, viewport: { width: 412, height: 915 } } },
    // S6 on the scale fixtures (needs `pnpm fixtures`; minutes, so never part of `pnpm e2e`).
    ...(LAB_SCALE ? [{ name: 'lab-scale', testMatch: /lab-scale\.spec\.ts$/, fullyParallel: false }] : []),
    // S5 on the generated media (needs `pnpm mock:media`, which pnpm test:media runs first; about 2 min).
    ...(LAB_MEDIA ? [{ name: 'lab-media', testMatch: /lab-media\.spec\.ts$/, fullyParallel: false }] : []),
    // Live, VOD and catch-up through Html5Engine and the PlayerController, the player in the app
    // (RELAY step 20a), and a prayer alert's pause and mute (step 69e2b) (needs `pnpm mock:media`).
    ...(E2E_MEDIA ? [{ name: 'playback-media', testMatch: /(playback|player|prayer)-media\.spec\.ts$/, fullyParallel: false }] : []),
  ],
  webServer: {
    command: `pnpm --filter @lablo/app-tv exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Never attach to a server another session left running on the same port.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
