import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, toBase64Url, tokenHash } from '@lablo/crypto';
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
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * RELAY step 74a3: the Buy screen against the real API (`next start` and `lablo_e2e`, through the
 * test front), in English and Arabic, with the browser's fake store (which the server takes
 * outside production only).
 *
 * The real server's bundled config has no locking rule, so the TV's own does: the front serves a
 * config whose rule locks every TV, and the check can't reach the server (the page aborts it), so
 * the TV counts its own trial and Settings shows "Licence" with "Buy a licence".
 *
 * - **A voucher** (a 1-year pass, made as support makes one: `pnpm licence voucher --kind pass`):
 *   Buy › "I have a voucher", typed with dashes; the real redeem route answers the pass, and the
 *   page says so and thanks. The server keeps it as the TV's own licence (`store` voucher).
 * - **A Home, bought on top:** a pass can still become a One or a Home, so "Buy a licence" stays.
 *   The real household route makes the household (no code was kept), the fake store gives a
 *   receipt for its id, and the real purchase route takes it: a `home` Licence row on the
 *   household with no end, `store` fake, the receipt's hash. The code the purchase made shows;
 *   "Done": licensed with no end, thanks.
 * - **No plaintext:** the code and the household key are in no request the API received.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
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
  householdId: string | null;
  tvIdHash: string | null;
  kind: string;
  until: Date | null;
  store: string;
  receiptHash: string;
}

/** The licences of the household `householdId` or the TV `tvIdHash`, oldest first. */
function licences(householdId: string | null, tvIdHash: string): Promise<LicenceRow[]> {
  return withClient(async (client) => (await client.query<LicenceRow>('SELECT "householdId", "tvIdHash", "kind", "until", "store", "receiptHash" FROM "Licence" WHERE "householdId" = $1 OR "tvIdHash" = $2 ORDER BY "id"', [householdId, tvIdHash])).rows);
}

/** One voucher of `kind`, made as support makes one: `pnpm licence voucher --kind <kind> --yes` on `lablo_e2e`. */
function makeVoucher(kind: 'one' | 'home' | 'pass'): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const result = spawnSync(process.execPath, [tsx, 'apps/web/admin/licence.ts', 'voucher', '--kind', kind, '--yes'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE) },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const output = `${result.stdout}${result.stderr}`;
  expect(result.status, output).toBe(0);
  const code = /^\s+([0-9A-HJKMNP-TV-Z]{12})\s*$/m.exec(result.stdout)?.[1];
  expect(code, output).toBeDefined();
  return code!;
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
  const front = await startApiFront({ upstream: API, address: `10.249.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));

/** Types `typed` in the voucher's field, as a remote's keyboard would; the focus ends on "Redeem". */
async function typeVoucher(remote: RemoteDriver, screen: Locator, typed: string): Promise<void> {
  await remote.go('UP', 'licence-voucher/field/0');
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', 'licence-voucher-code');
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(typed);
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', '');
  await remote.expectFocus('licence-voucher/actions/0');
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`a pass by voucher, then a Home bought with the fake store, on the real API (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-74a3-${tag}-${Date.now()}`;
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
      const tv = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));

      /** Settings › Licence › "Buy a licence" (the fourth button: no seat yet), on the Buy screen's first offer. */
      const openBuy = async (): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
        for (let i = 1; i <= 3; i++) await remote.go(next, `licence/actions/${i}`);
        expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
        await remote.go('OK', 'licence-buy/offers/0');
      };

      await test.step('a pass voucher through Buy › "I have a voucher": the real redeem route; the page says the pass and thanks', async () => {
        const code = makeVoucher('pass');
        await openBuy();
        await remote.go('DOWN', 'licence-buy/offers/1');
        await remote.go('DOWN', 'licence-buy/actions/0');
        await remote.go('OK', 'licence-voucher/field/0');
        await typeVoucher(remote, page.getByTestId('licence-voucher-screen'), code.replace(/(.{4})(?=.)/g, '$1-'));
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/redeem' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
        expect(await text(page, 'licence-heading')).toBe(words['licence.pass']);
        expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
        const view = await licence(page);
        expect(view).toMatchObject({ state: 'licensed', seats: 0, household: false });
        expect(view!.ends! - Date.now()).toBeGreaterThan(360 * DAY);
        expect((await licences(null, tokenHash(tv.tvId)!)).map((l) => [l.kind, l.store])).toEqual([['pass', 'voucher']]);
        await remote.go('BACK', settingsRow('licence'));
        await remote.press('BACK');
        await expect.poll(() => focus(page)).toMatch(/^live\//);
      });

      let code = '';
      await test.step('a Home on top: the real household and purchase routes with the fake store\'s receipt; the code it made', async () => {
        await openBuy();
        await remote.go('DOWN', 'licence-buy/offers/1');
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 60_000 }).toBe('licence-code/actions/0');
        code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
        const key = await deriveHouseholdKey(code);
        const keys = householdKeys(key);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/household' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/purchase' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        const purchase = JSON.parse(front.received.find((r) => r.path === '/v1/licence/purchase' && r.method === 'POST')!.body.toString('utf8')) as Record<string, unknown>;
        expect([purchase.householdId, purchase.store, purchase.product, purchase.country]).toEqual([keys.householdId, 'fake', 'home', 'US']);
        expect(String(purchase.receipt)).toMatch(/^fake-[0-9a-f]{32}$/);
        // The household's Home, from the fake store, with no end; the voucher's pass moved to the household with the seat.
        const kept = await licences(keys.householdId, tokenHash(tv.tvId)!);
        expect(kept.filter((l) => l.store === 'fake').map((l) => [l.householdId, l.kind, l.until])).toEqual([[keys.householdId, 'home', null]]);
        for (const received of front.received) expect(leaks(received.body.toString('utf8'), [code, toBase64Url(key), toBase64Url(keys.labelKey)]), received.path).toEqual([]);
      });

      await test.step('"Done": licensed with no end, thanks, and no "Buy a licence"', async () => {
        await remote.press('OK');
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await text(page, 'licence-heading')).toBe(words['licence.lifetime']);
        expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
        expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-check', 'licence-show', 'licence-tvs', 'licence-close']);
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true });
        await remote.go('OK', settingsRow('licence'));
      });
    });
    expect(errors).toEqual([]);
  });
}
