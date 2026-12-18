import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, tokenHash } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { addXtreamAndWatch, lookForBackup, settled, trackErrors, welcomeBack } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 74b: after a purchase, a reinstall, then a refund, against the real API (`next start`
 * and `lablo_e2e`, through the test front), in English and Arabic, with the browser's fake store.
 * The TV has a device ID and its backup is on, as a real TV's: its licence key is the device ID's.
 *
 * The real server's bundled config has no locking rule, so the TV's own does at first: the front
 * serves a config whose rule locks every TV, and the check can't reach the server (the page aborts
 * it), so the TV counts its own trial and Settings shows "Licence" with "Buy a licence".
 *
 * - **Bought:** a One through the real household and purchase routes (the fake store's receipt):
 *   a Licence row on the household with no end, covering the TV that bought it. The backup
 *   uploaded.
 * - **Reinstalled:** the app's data wiped, the check let through, the app started again: the
 *   backup comes back with no key pressed, the code with it, and the real server's first check
 *   says licensed with no end: it found the same TV (its key from the device ID) on its seat, the
 *   one the One covers (its token says so). Settings › Licence: licensed with no end, "Show the
 *   Lablo code" shows the same code; still one household, one seat.
 * - **Refunded as support does** (`pnpm licence refund --store fake --ref <receipt> --yes` on
 *   `lablo_e2e`): the row refunded; the TV's next check is no longer licensed. With no locking
 *   rule the real server answers `exempt` (with one it answers `locked`: the server's own tests;
 *   the lock itself is `licence-reinstall.spec.ts`'s, with the stand-in).
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
/** The dev app's version (`__APP_VERSION__`: apps/tv/package.json's). */
const APP_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string }).version;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';

interface PgClient {
  connect(): Promise<void>;
  query<R>(text: string, values: unknown[]): Promise<{ rows: R[] }>;
  end(): Promise<void>;
}
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as { Client: new (config: { connectionString: string }) => PgClient };

async function withClient<T>(run: (client: PgClient) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

interface LicenceRow {
  kind: string;
  until: Date | null;
  store: string;
  refundedAt: Date | null;
  coveredTvIdHash: string | null;
}

/** The household's licences, oldest first. */
function licences(householdId: string): Promise<LicenceRow[]> {
  return withClient(async (client) => (await client.query<LicenceRow>('SELECT "kind", "until", "store", "refundedAt", "coveredTvIdHash" FROM "Licence" WHERE "householdId" = $1 ORDER BY "id"', [householdId])).rows);
}

/** The household's seats: each one's TV. */
function seats(householdId: string): Promise<string[]> {
  return withClient(async (client) => (await client.query<{ tvIdHash: string }>('SELECT "tvIdHash" FROM "Seat" WHERE "householdId" = $1 ORDER BY "id"', [householdId])).rows.map((r) => r.tvIdHash));
}

/** Refunds the fake store's receipt as support does: `pnpm licence refund --store fake --ref <receipt> --yes` on `lablo_e2e`. */
function refund(receipt: string): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const result = spawnSync(process.execPath, [tsx, 'apps/web/admin/licence.ts', 'refund', '--store', 'fake', '--ref', receipt, '--yes'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE) },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const output = `${result.stdout}${result.stderr}`;
  expect(result.status, output).toBe(0);
  return result.stdout;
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
  const front = await startApiFront({ upstream: API, address: `10.248.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}
function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));

async function appIdle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false))).toBe(true);
}

/** The TV's app data wiped (an uninstall): the database deleted from the gallery page, which opens none. */
async function wipe(page: Page): Promise<void> {
  await appIdle(page);
  await page.goto('/?screen=gallery');
  await expect(page.getByTestId('gallery')).toBeVisible();
  const result = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const request = indexedDB.deleteDatabase('lablo');
        request.onsuccess = () => resolve('ok');
        request.onerror = () => resolve('error');
        request.onblocked = () => resolve('blocked');
      }),
  );
  expect(result).toBe('ok');
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`bought with the fake store, reinstalled, refunded, on the real API (${locale})`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-74b-${tag}-${Date.now()}`;
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const query = `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`;
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
      const tv = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));
      const posts = (path: string) => front.forwarded.filter((f) => f.path === path && f.method === 'POST');

      /** Settings › Licence, on its first button. */
      const openPage = async (): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
      };
      /**
       * From the page's button `at` to "Close" (the sixth: the One covers this TV, so "Upgrade to
       * Home" is listed, step 90c2, first since step 96k2), then out of Settings to the live list.
       */
      const leave = async (at: number): Promise<void> => {
        // To "Close", the last button (six or seven of them: "Your copy" after a purchase).
        const last = (await testIds(page, '.licence__buttons [data-testid]')).length - 1;
        for (let i = at + 1; i <= last; i++) await remote.go(next, `licence/actions/${i}`);
        await goSettingsRow(remote, 'OK', 'licence');
        await remote.press('BACK');
        await expect.poll(() => focus(page)).toMatch(/^live\//);
      };

      let code = '';
      let householdId = '';
      let receipt = '';
      await test.step('a One through the real household and purchase routes with the fake store, covering this TV; the backup uploaded', async () => {
        // (The page opens on "Buy a licence": step 96k2.)
        await openPage();
        expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
        // Home first, the focus on One: no code yet (step 90b3).
        await remote.go('OK', 'licence-buy/offers/1');
        await remote.press('OK');
        // The box beside the pay button (legal Task 10).
        await agreeAndPay(remote);
        await expect.poll(() => focus(page), { timeout: 60_000 }).toBe('licence-code/actions/0');
        code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
        householdId = householdKeys(await deriveHouseholdKey(code)).householdId;
        expect(posts('/v1/licence/purchase').map((f) => f.status)).toEqual([200]);
        receipt = String((JSON.parse(front.received.find((r) => r.path === '/v1/licence/purchase' && r.method === 'POST')!.body.toString('utf8')) as Record<string, unknown>).receipt);
        expect(receipt).toMatch(/^fake-[0-9a-f]{32}$/);
        // The TV that bought it is the one the One covers.
        expect((await licences(householdId)).map((l) => [l.kind, l.until, l.store, l.refundedAt, l.coveredTvIdHash])).toEqual([['one', null, 'fake', null, tokenHash(tv.tvId)]]);
        await remote.press('OK');
        await answerShare(remote, false, next);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true });
        // Step 96k2: the focus follows its button. "Buy a licence" went while the TV was exempt (made, not paid yet), so
        // the focus took "Show the Lablo code" at the first place and moved with it when "Upgrade to Home" came first.
        expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-copy', 'licence-check', 'licence-close']);
        await remote.expectFocus('licence/actions/1');
        await leave(1);
        expect(['sent', 'same']).toContain(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup()));
      });

      await test.step('reinstalled, the check let through: the backup and the code come back; the real server\'s first check says licensed (the same TV on its seat, the One\'s)', async () => {
        await wipe(page);
        await page.unroute(CHECK);
        const before = posts('/v1/licence/check').length;
        await lookForBackup(remote, query);
        await welcomeBack(remote, next === 'LEFT');
        await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
        await settled(page.getByTestId('live'));
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.ends, v.seats, v.household])), { timeout: 30_000 }).toEqual(['licensed', null, 1, true]);
        const checks = posts('/v1/licence/check').slice(before);
        expect(checks.length).toBeGreaterThan(0);
        expect(checks.map((f) => f.status)).toEqual(checks.map(() => 200));
        // Still one seat, this TV's.
        expect(await seats(householdId)).toEqual([tokenHash(tv.tvId)]);
        await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
        // The real server's token for the TV's own id: the One covers it; the code holds one One.
        const answer = await fetch(`${front.origin}/v1/licence/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tvId: tv.tvId, secret: tv.secret, platform: BUILD.platform, appVersion: APP_VERSION }) });
        expect(answer.status).toBe(200);
        const token = JSON.parse(((await answer.json()) as { doc: string }).doc) as Record<string, unknown>;
        expect(token).toMatchObject({ tvIdHash: tokenHash(tv.tvId), state: 'licensed', licence: { kind: 'one' }, seats: 1, codeLicence: { kind: 'one', ones: 1 } });
      });

      await test.step('Settings › Licence: licensed with no end; "Show the Lablo code" shows the same code', async () => {
        await openPage();
        expect(await text(page, 'licence-heading')).toBe(words['licence.one']);
        expect(await text(page, 'licence-line')).toBe(words['licence.oneLine']);
        expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-copy', 'licence-check', 'licence-close']);
        expect(await text(page, 'licence-buy')).toBe(words['licence.upgrade']);
        await remote.go(next, 'licence/actions/1');
        await remote.press('OK');
        await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 30_000 });
        expect(await page.getByTestId('licence-code-value').getAttribute('data-code')).toBe(code);
        await remote.go('OK', 'licence/actions/1');
        await leave(1);
      });

      await test.step('refunded as support does: the row refunded; the next check isn\'t licensed (exempt: the real server\'s config has no locking rule)', async () => {
        const said = refund(receipt);
        expect(said).toContain('Refunded 1 licence. The TVs lock at their next check.');
        const rows = await licences(householdId);
        expect(rows.map((l) => [l.kind, l.store])).toEqual([['one', 'fake']]);
        expect(rows[0]!.refundedAt).not.toBeNull();
        // The token holds until the next check.
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null });
        const checked = await checkNow(page);
        expect(checked).toMatchObject({ state: 'exempt', ends: null, household: true });
        expect(posts('/v1/licence/check').at(-1)!.status).toBe(200);
      });
    });
    expect(errors).toEqual([]);
  });
}
