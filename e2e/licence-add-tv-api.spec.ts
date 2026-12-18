import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, openHouseholdLink, sha256, toBase64Url, utf8 } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { newTv, newTvReads, newTvSays } from './new-tv';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73b2b2: Your TVs › "Add a TV" against the real API (`next start` and `lablo_e2e`,
 * through the test front), in English and Arabic. The test plays the new TV over the real pairing
 * routes: a link's session of its own (`POST /v1/pair`, `purpose: 'link'`), its poll and its status.
 *
 * - "Make a Lablo code" (73a): this TV on a code of its own. Your TVs › "Add a TV".
 * - The new TV's code typed: the TV, on its own origin, asks the new TV's key from
 *   `GET /v1/link/:code` and posts the sealed code to `POST /v1/link/:code/payload` (a preflight
 *   first), then reads `GET /v1/link/:code/status`: the browser reads every answer only because
 *   the routes answer the TV's CORS. The new TV's poll opens the payload to the TV's code; its
 *   `joined`: "TV added".
 * - **No plaintext:** the code, its key and its label key in no row and no request the API
 *   received; the pairing row keeps the purpose and the status, and no payload after the read.
 */

const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const DAY = 86_400_000;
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

/** The pairing row of a code (the server keeps the code's SHA-256, apps/web's `codeHash`). */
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
  // Its own address block (10.251 to 10.253 are other specs'): the rate limits count per address.
  const front = await startApiFront({ upstream: API, address: `10.254.${test.info().workerIndex % 250}.${fronts % 250}` });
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

  test(`sends the Lablo code to a new TV on the real API, nothing in the clear (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-73b2b2-${tag}-${Date.now()}`;
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const query = `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`;
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
      const addScreen = page.getByTestId('licence-add-tv-screen');
      const add = page.getByTestId('licence-add-tv');

      let code = '';
      let key: Uint8Array = new Uint8Array();
      await test.step('"Make a Lablo code", then Your TVs › "Add a TV"', async () => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
        await remote.go(next, 'licence/actions/1');
        await remote.press('OK');
        await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 60_000 });
        code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        key = await deriveHouseholdKey(code);
        await page.unroute(CHECK);
        // Back where "Make a Lablo code" was: "Your TVs" now ("Show the Lablo code" first, "Check now" after them: step 96k2).
        await remote.press('OK');
        await answerShare(remote, false, next);
        await remote.expectFocus('licence/actions/1');
        expect(await page.locator('.licence__buttons [data-testid]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')))).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
        await remote.go('OK', 'licence-tvs/rows/0');
        await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '1', { timeout: 60_000 });
        // Past "Keep this TV in sync" (step 80f3).
        await remote.go('DOWN', 'licence-tvs/sync/0');
        await remote.go('DOWN', 'licence-tvs/actions/0');
        expect(await text(page, 'licence-tvs-add')).toBe(words['licence.addTv']);
        await remote.go('OK', 'licence-add-tv/field/0');
      });

      // The new TV: a link's session of its own on the real API.
      const session = await newTv(front.origin);

      await test.step('the new TV’s code typed: sent from the TV’s origin over the link routes, which answer its CORS', async () => {
        await remote.press('OK');
        await expect(addScreen).toHaveAttribute('data-editing', 'licence-add-tv-code');
        await page.keyboard.type(session.code.toLowerCase());
        await remote.press('OK');
        await expect(addScreen).toHaveAttribute('data-editing', '');
        await remote.go('DOWN', 'licence-add-tv/actions/0');
        await remote.press('OK');
        await expect(add).toHaveAttribute('data-phase', 'waiting', { timeout: 30_000 });
        expect(await text(page, 'licence-add-tv-state')).toBe(words['licence.addTvWaiting']);
        await expect.poll(() => front.forwarded.filter((f) => f.path === `/v1/link/${session.code}/status` && f.method === 'GET').length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
        const link = (method: string, suffix: string) => front.forwarded.filter((f) => f.method === method && f.path === `/v1/link/${session.code}${suffix}`).map((f) => f.status);
        expect([link('GET', ''), link('OPTIONS', '/payload'), link('POST', '/payload')]).toEqual([[200], [204], [200]]);
        expect(link('GET', '/status').every((status) => status === 200)).toBe(true);
        // The TV's requests came from its own origin, not the API's.
        const posted = front.received.find((r) => r.method === 'POST' && r.path === `/v1/link/${session.code}/payload`)!;
        expect(typeof posted.headers.origin).toBe('string');
        expect(posted.headers.origin).not.toBe(front.origin);
        const answer = await fetch(`${front.origin}/v1/link/${session.code}/status`, { headers: { origin: String(posted.headers.origin) } });
        expect([answer.status, answer.headers.get('access-control-allow-origin')]).toEqual([200, '*']);
        expect(await pairRow(session.code)).toMatchObject({ purpose: 'link', status: null, delivered: false });
      });

      await test.step('the new TV’s poll opens the payload to the TV’s code; its `joined`: "TV added"', async () => {
        expect(openHouseholdLink(await newTvReads(session), session.secretKey)).toBe(code);
        await expect(add).toHaveAttribute('data-progress', 'received', { timeout: 15_000 });
        await newTvSays(session, 'joined');
        await expect(add).toHaveAttribute('data-phase', 'added', { timeout: 15_000 });
        expect(await text(page, 'licence-add-tv-title')).toBe(words['licence.addTvAdded']);
        await expect.poll(() => pairRow(session.code), { timeout: 15_000 }).toMatchObject({ purpose: 'link', status: 'joined', payload: null, delivered: true });
        await remote.press('OK');
        await expect.poll(() => focus(page)).toMatch(/^licence-tvs\//);
        expect(await licence(page)).toMatchObject({ seats: 1, household: true });
      });

      await test.step('no plaintext: the code, its key and its label key in no row and no request', async () => {
        const keys = householdKeys(key);
        const groups = code.replace(/(.{4})(?=.)/g, '$1 ');
        const secrets = [code, code.toLowerCase(), groups, toBase64Url(key), toBase64Url(keys.labelKey)];
        expect(leaks(await rows(), secrets), 'the rows').toEqual([]);
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, secrets), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, secrets), `${request.method} ${request.path}: its body`).toEqual([]);
        }
      });
    });
    expect(errors).toEqual([]);
  });
}
