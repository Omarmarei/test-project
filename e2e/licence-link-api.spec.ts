import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, openSeatLabel, sha256, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { phoneLinks } from '../tools/engines/src/pair-phone';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73b2a: the link by pairing (`link`) against the real API (`next start` and
 * `lablo_e2e`, through the test front), in English and Arabic, with the scripted phone over the
 * real phone routes (the payload sealed as the phone page seals it).
 *
 * - "Make a Lablo code" (73a), then this TV removed in Your TVs (the real `seat/remove`): no seat,
 *   the code kept. "I have a Lablo code": the link screen; the real `POST /v1/pair` keeps the
 *   purpose `link` and the typed code's key answer gives it.
 * - The phone sends the Lablo code sealed to the TV's key: the TV joins on the real `seat` route,
 *   reports `joined`, the screen closes and the page says so.
 * - **No plaintext:** the code, its key and its label key in no row and no request the API
 *   received (the phone's payload included); the pairing row keeps the purpose and the status,
 *   and no payload after the TV's read.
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

/** Every row of every table as JSON text, one per line, prefixed with its table. */
function rows(): Promise<string> {
  return withClient(async (client) => {
    // Not Prisma's `_prisma_migrations`: migration names are code, not data, and
    // `20261211130000_lablo_admin_role` holds the mock's user name, `lablo` (step 95c).
    const tables = await client.query<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY 1", []);
    const lines: string[] = [];
    for (const { name } of tables.rows) {
      const found = await client.query<{ row: string }>(`SELECT row_to_json(t)::text AS "row" FROM "${name}" t`, []);
      for (const { row } of found.rows) lines.push(`${name} ${row}`);
    }
    return lines.join('\n');
  });
}

interface PairRow {
  purpose: string | null;
  status: string | null;
  payload: unknown;
  delivered: boolean;
}

/** The pairing row of the code the TV shows (the server keeps the code's SHA-256, apps/web's `codeHash`). */
function pairRow(code: string): Promise<PairRow | null> {
  return withClient(async (client) => {
    const found = await client.query<PairRow>('SELECT "purpose", "status", "payload", "deliveredAt" IS NOT NULL AS "delivered" FROM "PairSession" WHERE "codeHash" = $1', [toBase64Url(sha256(utf8(code)))]);
    return found.rows[0] ?? null;
  });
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
  // Its own address block (73a's spec uses 10.253.x.y, 73b1's 10.252.x.y): the rate limits count per address.
  const front = await startApiFront({ upstream: API, address: `10.251.${test.info().workerIndex % 250}.${fronts % 250}` });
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

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`links the TV by a phone on the real API, nothing in the clear (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-73b2a-${tag}-${Date.now()}`;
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
      await test.step('"Make a Lablo code", then this TV removed in Your TVs: no seat, the code kept', async () => {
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
        await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '1', { timeout: 60_000 });
        // The check may reach the server from here: its answer gives the TV's seats (none after the removal).
        await page.unroute(CHECK);
        await remote.go('OK', 'licence-remove/buttons/0');
        await remote.go(next, 'licence-remove/buttons/1');
        await remote.press('OK');
        await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '0', { timeout: 30_000 });
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.seats, v.household])), { timeout: 30_000 }).toEqual([0, true]);
        await remote.press('BACK');
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      });

      let short = '';
      await test.step('"I have a Lablo code": the link screen; the real API keeps the purpose and gives it for the typed code', async () => {
        // Where "Your TVs" was: "I have a Lablo code" now, after "Add this TV" (exempt: no Buy; step 96k2).
        await remote.expectFocus('licence/actions/1');
        expect(await text(page, 'licence-join')).toBe(words['lock.have']);
        await remote.go('OK', 'licence-link/actions/0');
        const screen = page.getByTestId('licence-link');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 30_000 });
        short = (await screen.getAttribute('data-code')) ?? '';
        await expect(page.getByTestId('licence-link-address')).toHaveText(`${front.origin.replace(/^http:\/\//, '')}/p`);
        expect(await pairRow(short)).toMatchObject({ purpose: 'link', status: null, payload: null, delivered: false });
        const asked = await fetch(`${front.origin}/v1/pair/${short}`);
        expect(((await asked.json()) as { purpose: string }).purpose).toBe('link');
      });

      await test.step('the phone sends the Lablo code sealed: the TV joins on the real `seat` route and reports `joined`', async () => {
        await phoneLinks(front.origin, short, code);
        await answerShare(remote, false, next);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await text(page, 'licence-household-line')).toBe(words['licence.joined']);
        await expect.poll(() => pairRow(short), { timeout: 15_000 }).toMatchObject({ purpose: 'link', status: 'joined', payload: null, delivered: true });
        const keys = householdKeys(key);
        const seats = await withClient((client) => client.query<{ tvIdHash: string; labelNonce: string; labelCt: string }>('SELECT "tvIdHash", "labelNonce", "labelCt" FROM "Seat" WHERE "householdId" = $1', [keys.householdId]));
        expect(seats.rows.map((s) => s.tvIdHash)).toEqual([tokenHash(tv.tvId)]);
        expect(openSeatLabel({ nonce: seats.rows[0]!.labelNonce, ct: seats.rows[0]!.labelCt }, keys.labelKey)).toBe(LABEL);
        expect(front.forwarded.filter((f) => f.path === `/v1/pair/${short}/payload` && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        expect(await licence(page)).toMatchObject({ seats: 1, household: true });
      });

      await test.step('no plaintext: the code, its key and its label key in no row and no request, the phone’s payload included', async () => {
        const keys = householdKeys(key);
        const groups = code.replace(/(.{4})(?=.)/g, '$1 ');
        const secrets = [code, code.toLowerCase(), groups, toBase64Url(key), toBase64Url(keys.labelKey)];
        expect(leaks(await rows(), secrets), 'the rows').toEqual([]);
        const paths = new Set(front.received.map((r) => r.path));
        expect(paths.has(`/v1/pair/${short}/payload`)).toBe(true);
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, secrets), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, secrets), `${request.method} ${request.path}: its body`).toEqual([]);
        }
      });
    });
    expect(errors).toEqual([]);
  });
}
