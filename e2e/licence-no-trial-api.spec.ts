import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { tokenHash } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import type { Consent } from './onboard';
import { fillXtream, settled, toStartButton, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * RELAY step 78x1b (decision 11, ADR-016 §A): "Not now" to the TV's ID against the real API
 * (`next start` and `lablo_e2e`, through the test front), in English.
 *
 * The front serves a config whose rule locks every TV. The real server's bundled config has no
 * locking rule, so it answers `exempt` to every TV: what it keeps is the point here, and its
 * `locked` for a TV with no trial is the Postgres tests' (`licence.web.test.ts`, step 78x1a).
 *
 * - **"Not now":** the check can't reach the server at first (the page aborts it), so the TV's
 *   own count locks it from its first start (`no-trial`). Let through, its first check makes the
 *   TV's `Trial` row with `noTrial` (and no `lockFrom`: no rule locked it there); the server's
 *   `exempt` lifts the card.
 * - **"Allow"** (a device ID): its row has a trial (`noTrial` false), its own count a trial.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';

interface PgClient {
  connect(): Promise<void>;
  query<R>(text: string, values: unknown[]): Promise<{ rows: R[] }>;
  end(): Promise<void>;
}
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as { Client: new (config: { connectionString: string }) => PgClient };

interface TrialRow {
  noTrial: boolean;
  lockFrom: Date | null;
}

/** The TV's `Trial` row, by the hash of the `tvId` its checks sent (`null`: none). */
async function trialRow(tvId: string): Promise<TrialRow | null> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    const rows = (await client.query<TrialRow>('SELECT "noTrial", "lockFrom" FROM "Trial" WHERE "tvIdHash" = $1', [tokenHash(tvId)])).rows;
    return rows[0] ?? null;
  } finally {
    await client.end();
  }
}

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

let fronts = 0;

async function withFront(run: (front: ApiFront) => Promise<void>): Promise<void> {
  fronts += 1;
  const front = await startApiFront({ upstream: API, address: `10.241.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const licence = (page: Page): Promise<LabloLicenceView | null> => page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The checks the real API got: each one's body. */
function checkBodies(front: ApiFront): Record<string, unknown>[] {
  return front.received.filter((r) => r.path === '/v1/licence/check' && r.method === 'POST').map((r) => JSON.parse(r.body.toString('utf8')) as Record<string, unknown>);
}

/** Onboarding with `consent`, then "Start watching" (the live list or the lock card after it). */
async function onboard(remote: RemoteDriver, front: ApiFront, consent: Consent, device: string): Promise<void> {
  const onboarding = await fillXtream(remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=en-US`, consent);
  await remote.press('OK');
  await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
  await toStartButton(remote, onboarding);
  await remote.press('OK');
}

test('"Not now": locked from the first start by its own count; its first check makes a row with no trial (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await withFront(async (front) => {
    front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
    await page.route(CHECK, (route) => route.abort());

    await test.step('the check blocked: the lock card from the first start, no free trial', async () => {
      await onboard(remote, front, 'not-now', `e2e-api-78x1b-no-${Date.now()}`);
      await expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      expect(await licence(page)).toMatchObject({ state: 'locked', reason: 'no-trial' });
      expect(await text(page, 'licence-lock-line')).toBe(ENGLISH['lock.noTrial']);
      expect(checkBodies(front)).toEqual([]);
    });

    await test.step('let through, "Check now": the real server makes its row with no trial and answers exempt; the card goes', async () => {
      await page.unroute(CHECK);
      // Buy, "Allow this TV's ID" (step 96y), "I already have a licence", "Check now".
      for (let i = 1; i <= 3; i += 1) await remote.go('RIGHT', `licence-lock/actions/${i}`);
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^live\//);
      await settled(page.getByTestId('live'));
      expect(await licence(page)).toMatchObject({ state: 'exempt', reason: null });
      const bodies = checkBodies(front);
      expect(bodies.length).toBeGreaterThan(0);
      for (const body of bodies) expect(body['trial']).toBe(false);
      const tvId = String(bodies[0]!['tvId']);
      expect(new Set(bodies.map((b) => b['tvId']))).toEqual(new Set([tvId]));
      expect(await trialRow(tvId)).toEqual({ noTrial: true, lockFrom: null });
    });
  });
  expect(errors).toEqual([]);
});

test('"Allow": its row and its own count have a trial (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await withFront(async (front) => {
    front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
    await page.route(CHECK, (route) => route.abort());
    await onboard(remote, front, 'allow', `e2e-api-78x1b-allow-${Date.now()}`);
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready');
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '42');
    await page.unroute(CHECK);
    await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.checkLicence().then((v) => v?.state ?? null) ?? null), { timeout: 30_000 }).toBe('exempt');
    const bodies = checkBodies(front);
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body).not.toHaveProperty('trial');
    expect(await trialRow(String(bodies[0]!['tvId']))).toEqual({ noTrial: false, lockFrom: null });
  });
  expect(errors).toEqual([]);
});
