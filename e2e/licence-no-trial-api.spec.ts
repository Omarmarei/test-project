import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, licenceKeys, tokenHash } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import type { Consent } from './onboard';
import { fillXtream, lookForBackup, settled, toStartButton, trackErrors, welcomeBack } from './onboard';
import { RemoteDriver } from './remote-driver';
import { answerOnTv, answersOnTv } from './tv-answers';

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
 * - **"Not now", then "Allow this TV's ID" on the lock card** (step 96y, S6): a try that can't
 *   reach the server changes nothing. Then one check as the device ID makes that ID's row with a
 *   trial, the card goes, the profile says "Allow" and the backup is taken. After a reinstall the
 *   same ID is the same row, its first check's time unchanged: no fresh trial. The terms agreed to at
 *   setup are a row of their own, the first one kept as it was.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const DAY = 86_400_000;
/** The app id in the dev app's device ID's keys. */
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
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
  const row = await fullRow(tvId);
  return row === null ? null : { noTrial: row.noTrial, lockFrom: row.lockFrom };
}

/** The same with its first check's time, which a fresh trial would start again. */
async function fullRow(tvId: string): Promise<(TrialRow & { firstSeen: Date }) | null> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    const rows = (await client.query<TrialRow & { firstSeen: Date }>('SELECT "noTrial", "lockFrom", "firstSeen" FROM "Trial" WHERE "tvIdHash" = $1', [tokenHash(tvId)])).rows;
    return rows[0] ?? null;
  } finally {
    await client.end();
  }
}

/** What the server keeps of the TV's "I agree", by the hash of the `tvId` its checks sent. */
async function agreementRows(tvId: string): Promise<{ kind: string; version: string; lang: string; agreedAt: Date; receivedAt: Date }[]> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return (await client.query<{ kind: string; version: string; lang: string; agreedAt: Date; receivedAt: Date }>('SELECT "kind", "version", "lang", "agreedAt", "receivedAt" FROM "TermsAgreement" WHERE "tvIdHash" = $1', [tokenHash(tvId)])).rows;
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

/** The TV's app data wiped (an uninstall): the database deleted from the gallery page, which opens none. */
async function wipe(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false))).toBe(true);
  await page.goto('/?screen=gallery');
  await expect(page.getByTestId('gallery')).toBeVisible();
  const result = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        localStorage.clear();
        const request = indexedDB.deleteDatabase('lablo');
        request.onsuccess = () => resolve('ok');
        request.onerror = () => resolve('error');
        request.onblocked = () => resolve('blocked');
      }),
  );
  expect(result).toBe('ok');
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

test('"Not now", then "Allow this TV\'s ID" on the lock card: the ID\'s own row with a trial, and the same row after a reinstall (en-US, step 96y)', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const device = `e2e-api-96y-${Date.now()}`;
  const tv = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));
  await withFront(async (front) => {
    front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
    await page.route(CHECK, (route) => route.abort());
    let first: Date | null = null;
    let agreed: Awaited<ReturnType<typeof agreementRows>>[number] | null = null;

    await test.step('locked with no trial; the button after Buy asks first', async () => {
      await onboard(remote, front, 'not-now', device);
      await expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      expect(await licence(page)).toMatchObject({ state: 'locked', reason: 'no-trial' });
      expect(await answersOnTv(page)).toEqual({ trialId: false, backup: false, reports: false });
      await remote.go('RIGHT', 'licence-lock/actions/1');
      await remote.go('OK', 'licence-allow/actions/0');
      expect(await text(page, 'licence-allow-title')).toBe(ENGLISH['licence.allowTitle']);
    });

    await test.step('"Allow" with the server out of reach: it says so, and nothing changed (the answer, the lock, no row)', async () => {
      await remote.press('OK');
      await expect(page.getByTestId('licence-allow')).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
      expect(await text(page, 'licence-allow-line')).toBe(ENGLISH['licence.allowFailed']);
      await remote.expectFocus('licence-allow/actions/0');
      expect(await answersOnTv(page)).toEqual({ trialId: false, backup: false, reports: false });
      expect(await licence(page)).toMatchObject({ state: 'locked', reason: 'no-trial' });
      expect(checkBodies(front)).toEqual([]);
      expect(await fullRow(tv.tvId)).toBeNull();
    });

    await test.step('"Allow" again, let through: one check as the device ID makes its row with a trial; the card goes, and the TV\'s answers say "Allow"', async () => {
      await page.unroute(CHECK);
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 60_000 }).toMatch(/^live\//);
      await settled(page.getByTestId('live'));
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
      expect(await licence(page)).toMatchObject({ state: 'exempt', reason: null });
      const bodies = checkBodies(front);
      expect(bodies.map((b) => b['tvId'])).toEqual([tv.tvId]);
      expect(bodies[0]).not.toHaveProperty('trial');
      const row = await fullRow(tv.tvId);
      expect(row).toMatchObject({ noTrial: false, lockFrom: null });
      first = row!.firstSeen;
      // The terms agreed to at setup came with the check, under this number.
      expect(bodies[0]).toMatchObject({ agreed: { version: TERMS_VERSION, lang: 'en' } });
      const said = await agreementRows(tv.tvId);
      expect(said.map(({ kind, version, lang }) => ({ kind, version, lang }))).toEqual([{ kind: 'terms', version: TERMS_VERSION, lang: 'en' }]);
      agreed = said[0]!;
      // The trial alone: the backup stays off until it is turned on itself, and then it is under the same ID.
      await expect.poll(() => answersOnTv(page)).toEqual({ trialId: true, backup: false, reports: false });
      expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('off');
      await answerOnTv(page, ['backup'], true);
      expect(['sent', 'same']).toContain(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup()));
    });

    await test.step('reinstalled: the backup comes back, the number allowed again, and the same ID is the same row, its trial not started again', async () => {
      await wipe(page);
      const before = checkBodies(front).length;
      await lookForBackup(remote, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=en-US`);
      await welcomeBack(remote, false);
      await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
      await expect.poll(() => checkBodies(front).length, { timeout: 30_000 }).toBeGreaterThan(before);
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 30_000 }).toBe('exempt');
      for (const body of checkBodies(front).slice(before)) {
        expect(body['tvId']).toBe(tv.tvId);
        expect(body).not.toHaveProperty('trial');
      }
      expect(await fullRow(tv.tvId)).toEqual({ noTrial: false, lockFrom: null, firstSeen: first });
      // It agreed again in its new setup: the server keeps the first time as it was.
      expect(checkBodies(front)[before]).toHaveProperty('agreed');
      expect(await agreementRows(tv.tvId)).toEqual([agreed]);
    });
  });
  expect(errors).toEqual([]);
});
