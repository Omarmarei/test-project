import { createRequire } from 'node:module';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, openSeatLabel, toBase64Url, tokenHash } from '@lablo/crypto';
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
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare, answersOnTv } from './tv-answers';

/**
 * RELAY step 73b1: Your TVs and "Type a Lablo code" against the real API (`next start` and
 * `lablo_e2e`, through the test front), in English and Arabic.
 *
 * The real server's bundled config has no locking rule, so the front serves one that locks every
 * TV, and the check can't reach the server at first (the page aborts it): the TV counts its own
 * trial and Settings shows "Licence". The household's routes are the real ones.
 *
 * - "Make a Lablo code" (73a), then Your TVs: one TV, this one, its label opened on the TV from
 *   the real `seats` route.
 * - "Keep this TV in sync" (step 80f3): turned off, the TV sends nothing; on again, it syncs with
 *   the real `sync/pull` and `sync/push` at once, and the row says "Synced just now".
 * - This TV removed (the real `seat/remove`): the list is empty, the server keeps the household and
 *   no seat; the check (let through from here) answers no seat, and the page offers "Type a Lablo
 *   code".
 * - The code typed: the real `seat` route seats the TV again, its label sealed.
 * - **No plaintext:** the code, its key and the label key in no row and no request the API
 *   received; the label's text in none of the household's rows or requests.
 */

const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
const DAY = 86_400_000;
const CHECK = '**/v1/licence/check';
const LABEL = 'Desktop browser';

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

/** Every row of every table as JSON text, one per line, prefixed with its table; `only`: those tables alone. */
function rows(only?: readonly string[]): Promise<string> {
  return withClient(async (client) => {
    // Not Prisma's `_prisma_migrations`: migration names are code, not data, and
    // `20261211130000_lablo_admin_role` holds the mock's user name, `lablo` (step 95c).
    const tables = await client.query<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY 1", []);
    const lines: string[] = [];
    for (const { name } of tables.rows) {
      if (only !== undefined && only.indexOf(name) === -1) continue;
      const found = await client.query<{ row: string }>(`SELECT row_to_json(t)::text AS "row" FROM "${name}" t`, []);
      for (const { row } of found.rows) lines.push(`${name} ${row}`);
    }
    return lines.join('\n');
  });
}

interface SeatRow {
  tvIdHash: string;
  labelNonce: string;
  labelCt: string;
}

function household(id: string): Promise<{ households: number; seats: SeatRow[] }> {
  return withClient(async (client) => ({
    households: (await client.query<{ id: string }>('SELECT "id" FROM "Household" WHERE "id" = $1', [id])).rows.length,
    seats: (await client.query<SeatRow>('SELECT "tvIdHash", "labelNonce", "labelCt" FROM "Seat" WHERE "householdId" = $1', [id])).rows,
  }));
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
  // Its own address block (73a's spec uses 10.253.x.y): the rate limits count per address.
  const front = await startApiFront({ upstream: API, address: `10.252.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');

/** Types `typed` in the join's field; the focus ends on "Add this TV". */
async function typeCode(remote: RemoteDriver, screen: Locator, typed: string): Promise<void> {
  await remote.go('UP', 'licence-join/field/0');
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', 'licence-join-code');
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(typed);
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', '');
  await remote.expectFocus('licence-join/actions/0');
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`lists, removes and joins on the real API, nothing in the clear (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-73b1-${tag}-${Date.now()}`;
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const query = `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`;
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
      const tv = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));

      let code = '';
      let key: Uint8Array = new Uint8Array();
      await test.step('"Make a Lablo code", then Your TVs: this TV alone, its label opened from the real list', async () => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
        await remote.go(next, 'licence/actions/1');
        await remote.press('OK');
        await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 60_000 });
        code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        key = await deriveHouseholdKey(code);
        // Back where "Make a Lablo code" was: "Your TVs" now ("Show the Lablo code" first, "Check now" after them: step 96k2).
        await remote.press('OK');
        await answerShare(remote, false, next);
        await remote.expectFocus('licence/actions/1');
        expect(await text(page, 'licence-tvs')).toBe(words['licence.tvs']);
        await remote.go('OK', 'licence-tvs/rows/0');
        await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
        await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '1');
        expect(stripIsolates((await page.getByTestId('licence-tv-0').locator('.z-row__name').textContent()) ?? '')).toBe(LABEL);
        await expect(page.getByTestId('licence-tv-0').getByTestId('licence-tv-self')).toBeVisible();
        // Step 96m2 (T8): a trial's TV isn't "Covered" (the real list's `covered: false`); how to remove one under the list.
        await expect(page.getByTestId('licence-tv-covered')).toHaveCount(0);
        expect(await text(page, 'licence-tvs-hint')).toBe(words['licence.tvsHint']);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/seats' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
      });

      await test.step('"Keep this TV in sync" (step 80f3): off until this TV says yes, nothing sent; on, a sync with the real API at once; off and on again, "Synced just now"', async () => {
        const row = page.getByTestId('licence-sync');
        const synced = (): number[] => front.forwarded.filter((f) => f.path.startsWith('/v1/sync/') && f.method === 'POST').map((f) => f.status);
        const pulls = (): number[] => front.forwarded.filter((f) => f.path === '/v1/sync/pull' && f.method === 'POST').map((f) => f.status);
        /** Off (step 96m2, T8): what the TV keeps instead, and no status line. */
        const saysOff = async (): Promise<void> => {
          await expect(row).toHaveAttribute('aria-checked', 'false');
          expect([await text(page, 'licence-sync-value'), await text(page, 'licence-sync-what')]).toEqual([words['backup.off'], words['licence.syncOff']]);
          await expect(page.getByTestId('licence-sync-line')).toHaveCount(0);
        };
        // Making the code asked whether to share: "Not now" is this TV's no, and nothing was sent.
        await expect(row).toHaveAttribute('data-line', 'off', { timeout: 30_000 });
        await saysOff();
        expect(synced()).toEqual([]);
        expect((await answersOnTv(page)).sync).toBe(false);
        // On: the first sync at once.
        await remote.go('DOWN', 'licence-tvs/sync/0');
        await remote.press('OK');
        await expect(row).toHaveAttribute('data-line', 'synced', { timeout: 60_000 });
        expect([await row.getAttribute('aria-checked'), await text(page, 'licence-sync-value')]).toEqual(['true', words['backup.on']]);
        expect((await answersOnTv(page)).sync).toBe(true);
        expect(synced().length).toBeGreaterThanOrEqual(1);
        const before = pulls().length;
        await remote.press('OK');
        await saysOff();
        await expect.poll(async () => (await answersOnTv(page)).sync).toBe(false);
        expect(await focus(page)).toBe('licence-tvs/sync/0');
        await remote.press('OK');
        await expect(row).toHaveAttribute('data-line', 'synced', { timeout: 60_000 });
        expect([await row.getAttribute('aria-checked'), await text(page, 'licence-sync-value'), await text(page, 'licence-sync-what'), await text(page, 'licence-sync-line')]).toEqual([
          'true',
          words['backup.on'],
          words['licence.syncWhat'],
          tag === 'ar' ? 'تمت المزامنة للتو.' : 'Synced just now.',
        ]);
        // The `off` run sent nothing; the `on` run pulled (and pushed what the server lacked), each taken.
        expect(pulls().length).toBe(before + 1);
        expect(synced().filter((status) => status !== 200)).toEqual([]);
        expect(synced().length).toBeGreaterThanOrEqual(2);
        await remote.go('UP', 'licence-tvs/rows/0');
      });

      await test.step('this TV removed on the real route: no seat left, the household kept; the page offers "Type a Lablo code"', async () => {
        // The check may reach the server from here: its answer gives the TV's seats (none after the removal).
        await page.unroute(CHECK);
        await remote.go('OK', 'licence-remove/buttons/0');
        expect(await page.getByTestId('licence-remove').getAttribute('aria-label')).toBe(words['licence.removeSelf']);
        await remote.go(next, 'licence-remove/buttons/1');
        await remote.press('OK');
        await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '0', { timeout: 30_000 });
        await remote.expectFocus('licence-tvs/actions/0');
        const keys = householdKeys(key);
        expect(await household(keys.householdId)).toEqual({ households: 1, seats: [] });
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/seat/remove' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.seats, v.household])), { timeout: 30_000 }).toEqual([0, true]);
        await remote.press('BACK');
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        await expect(page.getByTestId('licence-join')).toBeVisible();
      });

      await test.step('the code typed: the real `seat` route seats the TV again, its label sealed', async () => {
        // Where "Your TVs" was: "I have a Lablo code" now, after "Add this TV" (exempt: no Buy; step 96k2).
        await remote.expectFocus('licence/actions/1');
        expect(await text(page, 'licence-join')).toBe(words['lock.have']);
        // Step 73b2a: the link screen first; "Type the Lablo code instead".
        await remote.go('OK', 'licence-link/actions/0');
        await remote.go('OK', 'licence-join/field/0');
        await typeCode(remote, page.getByTestId('licence-join-screen'), code.toLowerCase());
        await remote.press('OK');
        await answerShare(remote, true);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await text(page, 'licence-household-line')).toBe(words['licence.joined']);
        const keys = householdKeys(key);
        const kept = await household(keys.householdId);
        expect(kept.seats.map((s) => s.tvIdHash)).toEqual([tokenHash(tv.tvId)]);
        expect(openSeatLabel({ nonce: kept.seats[0]!.labelNonce, ct: kept.seats[0]!.labelCt }, keys.labelKey)).toBe(LABEL);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/seat' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        expect(await licence(page)).toMatchObject({ seats: 1, household: true });
      });

      await test.step('no plaintext: the code, its key and its label key nowhere on the server; the label in none of the household’s rows or requests', async () => {
        const keys = householdKeys(key);
        const groups = code.replace(/(.{4})(?=.)/g, '$1 ');
        const secrets = [code, code.toLowerCase(), groups, toBase64Url(key), toBase64Url(keys.labelKey)];
        expect(leaks(await rows(), secrets), 'the rows').toEqual([]);
        expect(leaks(await rows(['Household', 'Seat']), [LABEL]), 'the household’s rows').toEqual([]);
        const household = front.received.filter((r) => r.path.startsWith('/v1/licence/'));
        expect(new Set(household.map((r) => r.path))).toEqual(new Set(['/v1/licence/household', '/v1/licence/seats', '/v1/licence/seat/remove', '/v1/licence/check', '/v1/licence/seat']));
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, secrets), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, secrets), `${request.method} ${request.path}: its body`).toEqual([]);
          if (request.path.startsWith('/v1/licence/')) expect(leaks(request.body, [LABEL]), `${request.path}: the label`).toEqual([]);
        }
      });
    });
    expect(errors).toEqual([]);
  });
}
