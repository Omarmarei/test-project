import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, sealSeatLabel, sha256, toBase64Url, utf8 } from '@lablo/crypto';
import type { LicenceKeys } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled } from './onboard';
import { openSettings, toSettingsRow } from './settings-rows';
import type { Tv } from './two-tvs';
import { checkNow, focus, licence, makeCode, openTvs, removeRow, secondContext, sendTo, shownLinkCode, text, tvOn, tvRows } from './two-tvs';

/**
 * RELAY step 73c: two TVs against the real API (`next start` and `lablo_e2e`, through the test
 * front), each in a browser context of its own with a `?device=` id of its own: TV A in Arabic,
 * TV B in English. The front serves both a config whose rule locks every TV, and their checks
 * can't reach the server at first (each page aborts them): each counts its own trial, so Settings
 * shows "Licence". The household's, the pairing's and the link's routes are the real ones.
 *
 * - **A** makes a Lablo code (73a); support's lifetime voucher (`pnpm licence voucher`), redeemed
 *   with A's own id, gives its household the licence; four more TVs, played by the test, join
 *   through the real `POST /v1/licence/seat` (their labels sealed): five seats, A licensed.
 * - **B:** Settings › Licence › "I have a Lablo code": the link screen's code (a real link
 *   session). A sends the code (the real `/v1/link/…`): B's join is a sixth seat, which the real
 *   `/seat` refuses (409); both TVs say so.
 * - A removes one of the others; B shows a new code; A sends again: B joins (licensed by the
 *   household); A lists five TVs.
 * - A removes B on the real `seat/remove`. B's next check answers its own state: not licensed, no
 *   seat. (This server's bundled config has no locking rule, so its own state is `exempt`; under a
 *   rule whose trial is over it is `locked`: the stand-in spec, and the server's own test.)
 * - **No plaintext:** the code, its key and its label key in no row and no request the API
 *   received; no label in the household's rows or the licence requests; each link session keeps
 *   its status and no payload after the read.
 */

const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
/** The dev app's version (`__APP_VERSION__`: apps/tv/package.json's). */
const APP_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string }).version;
const DAY = 86_400_000;
const CHECK = '**/v1/licence/check';
/** The household's four other TVs (played by the test); the first is removed to make room. */
const OTHERS = ['Living room TV', 'غرفة النوم', 'Kitchen TV', 'Office TV'];
/** Both TVs' label (the desktop's model). */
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
    const tables = await client.query<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1", []);
    const lines: string[] = [];
    for (const { name } of tables.rows) {
      if (only !== undefined && only.indexOf(name) === -1) continue;
      const found = await client.query<{ row: string }>(`SELECT row_to_json(t)::text AS "row" FROM "${name}" t`, []);
      for (const { row } of found.rows) lines.push(`${name} ${row}`);
    }
    return lines.join('\n');
  });
}

/** The household's seats: each TV's hash, in the order they came. */
function seatHashes(householdId: string): Promise<string[]> {
  return withClient(async (client) => (await client.query<{ tvIdHash: string }>('SELECT "tvIdHash" FROM "Seat" WHERE "householdId" = $1 ORDER BY "addedAt", "id" COLLATE "C"', [householdId])).rows.map((r) => r.tvIdHash));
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

/** One voucher of `kind`, made as support makes one: `pnpm licence voucher --kind <kind> --yes` on `lablo_e2e`. */
function makeVoucher(kind: 'lifetime'): string {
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

/** A POST to the API through the front, as a TV sends it; its status and parsed answer. */
async function post(front: ApiFront, route: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const answer = await fetch(`${front.origin}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: answer.status, body: await answer.json() };
}

/** The token doc of a licence answer. */
const tokenDoc = (answer: { body: unknown }): Record<string, unknown> => JSON.parse((answer.body as { doc: string }).doc) as Record<string, unknown>;

/** A TV's own check, sent by the test with that TV's id and secret: its token's doc. */
async function checkAs(front: ApiFront, tv: LicenceKeys): Promise<Record<string, unknown>> {
  const answer = await post(front, '/v1/licence/check', { tvId: tv.tvId, secret: tv.secret, platform: BUILD.platform, appVersion: APP_VERSION });
  expect(answer.status).toBe(200);
  return tokenDoc(answer);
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
  // Its own address block (10.251 to 10.254 are other specs'): the rate limits count per address.
  const front = await startApiFront({ upstream: API, address: `10.250.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

/** Onboarding on the front with `device`, its checks held back: the TV counts its own trial. */
async function start(tv: Tv, front: ApiFront, device: string): Promise<void> {
  await tv.page.route(CHECK, (route) => route.abort());
  const live = await addXtreamAndWatch(tv.remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${tv.locale}`);
  await settled(live);
  await expect.poll(() => licence(tv.page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
}

test('two TVs on the real API: a sixth refused, then linked; removed, its next check is its own (A ar-SA, B en-US)', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const a = tvOn('A', page, 'ar-SA');
  const context = await secondContext(browser);
  try {
    const b = tvOn('B', await context.newPage(), 'en-US');
    const stamp = Date.now();
    const devices = { a: `e2e-api-73c-a-${stamp}`, b: `e2e-api-73c-b-${stamp}` };
    const ids = {
      a: licenceKeys(await deriveBackupMaster(devices.a, BUILD.platform, BUILD.appId)),
      b: licenceKeys(await deriveBackupMaster(devices.b, BUILD.platform, BUILD.appId)),
    };
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      let code = '';
      let key: Uint8Array = new Uint8Array();
      let keys = householdKeys(new Uint8Array(32));
      let first = '';
      let second = '';
      const others: LicenceKeys[] = [];

      await test.step('A makes a Lablo code; a lifetime voucher redeemed with its id licenses the household; four more TVs join: five seats', async () => {
        await start(a, front, devices.a);
        code = await makeCode(a);
        key = await deriveHouseholdKey(code);
        keys = householdKeys(key);
        await a.page.unroute(CHECK);
        const redeemed = await post(front, '/v1/licence/redeem', { tvId: ids.a.tvId, secret: ids.a.secret, platform: BUILD.platform, appVersion: APP_VERSION, code: makeVoucher('lifetime') });
        expect([redeemed.status, tokenDoc(redeemed)]).toMatchObject([200, { state: 'licensed', licence: { kind: 'lifetime' }, seats: 1 }]);
        for (const label of OTHERS) {
          const tv = licenceKeys(new Uint8Array(randomBytes(32)));
          others.push(tv);
          const joined = await post(front, '/v1/licence/seat', { tvId: tv.tvId, secret: tv.secret, platform: BUILD.platform, appVersion: APP_VERSION, householdId: keys.householdId, auth: keys.auth, label: sealSeatLabel(label, keys.labelKey) });
          expect([joined.status, tokenDoc(joined).state]).toEqual([200, 'licensed']);
        }
        expect(await checkNow(a.page)).toMatchObject({ state: 'licensed', seats: 5, household: true });
        await expect.poll(() => text(a.page, 'licence-heading')).toBe(a.words['licence.lifetime']);
      });

      await test.step('B: Settings › Licence › "I have a Lablo code": a real link session’s code', async () => {
        await start(b, front, devices.b);
        await openSettings(b.remote, b.next);
        await toSettingsRow(b.remote, 'licence');
        await b.remote.go('OK', 'licence/actions/0');
        await b.remote.go(b.next, 'licence/actions/1');
        await b.remote.go(b.next, 'licence/actions/2');
        expect(await text(b.page, 'licence-join')).toBe(b.words['licence.have']);
        await b.remote.go('OK', 'licence-link/actions/0');
        first = await shownLinkCode(b);
        expect(await pairRow(first)).toMatchObject({ purpose: 'link', status: null, delivered: false });
      });

      await test.step('A sends the code to B: the real `/seat` refuses a sixth TV (409); both TVs say so', async () => {
        await openTvs(a, 5);
        expect(await tvRows(a.page)).toEqual([[LABEL, true], ...OTHERS.map((label): [string, boolean] => [label, false])]);
        await sendTo(a, first);
        await expect(b.page.getByTestId('licence-link')).toHaveAttribute('data-notice', 'full', { timeout: 60_000 });
        expect(await text(b.page, 'licence-link-notice')).toBe(b.words['licence.joinFull']);
        await expect(a.page.getByTestId('licence-add-tv')).toHaveAttribute('data-notice', 'full', { timeout: 30_000 });
        expect(await text(a.page, 'licence-add-tv-notice')).toBe(a.words['licence.addTvFull']);
        expect(front.forwarded.filter((f) => f.method === 'POST' && f.path === '/v1/licence/seat').map((f) => f.status)).toEqual([200, 200, 200, 200, 409]);
        expect(await seatHashes(keys.householdId)).toHaveLength(5);
        await expect.poll(() => pairRow(first), { timeout: 15_000 }).toMatchObject({ purpose: 'link', status: 'full', payload: null, delivered: true });
      });

      await test.step('A frees a seat; B shows a new code; A sends again: B joins, licensed by the household; A lists five TVs', async () => {
        await a.remote.press('BACK');
        await expect.poll(() => focus(a.page)).toMatch(/^licence-tvs\//);
        await removeRow(a, 1, 4);
        await b.remote.expectFocus('licence-link/actions/0');
        await b.remote.go(b.next, 'licence-link/actions/1');
        await b.remote.press('OK');
        second = await shownLinkCode(b);
        expect(second).not.toBe(first);
        await sendTo(a, second);
        // B: joined; back on the Licence page, which says so.
        await expect.poll(() => focus(b.page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
        expect(await text(b.page, 'licence-household-line')).toBe(b.words['licence.joined']);
        expect(await licence(b.page)).toMatchObject({ state: 'licensed', seats: 5, household: true });
        await expect(a.page.getByTestId('licence-add-tv')).toHaveAttribute('data-phase', 'added', { timeout: 30_000 });
        await a.remote.press('OK');
        await expect(a.page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '5', { timeout: 15_000 });
        expect(await tvRows(a.page)).toEqual([[LABEL, true], ...OTHERS.slice(1).map((label): [string, boolean] => [label, false]), [LABEL, false]]);
        expect(await seatHashes(keys.householdId)).toEqual([ids.a.tvIdHash, ...others.slice(1).map((tv) => tv.tvIdHash), ids.b.tvIdHash]);
        await expect.poll(() => pairRow(second), { timeout: 15_000 }).toMatchObject({ purpose: 'link', status: 'joined', payload: null, delivered: true });
      });

      await test.step('A removes B on the real route: B’s next check is its own (no seat, not licensed); A stays licensed', async () => {
        await removeRow(a, 4, 4);
        expect(await seatHashes(keys.householdId)).not.toContain(ids.b.tvIdHash);
        await expect.poll(() => licence(a.page).then((v) => (v === null ? null : [v.state, v.seats])), { timeout: 15_000 }).toEqual(['licensed', 4]);
        // B's token holds until its next check, which reaches the server from here.
        expect(await licence(b.page)).toMatchObject({ state: 'licensed' });
        await b.page.unroute(CHECK);
        const own = await checkNow(b.page);
        expect(own).toMatchObject({ seats: 0 });
        expect(own?.state).not.toBe('licensed');
        // The real server's answers: B's own state (this server's config has no locking rule: exempt); A's household's licence.
        expect(await checkAs(front, ids.b)).toMatchObject({ state: 'exempt', seats: 0 });
        expect(await checkAs(front, ids.a)).toMatchObject({ state: 'licensed', licence: { kind: 'lifetime' }, seats: 4 });
      });

      await test.step('no plaintext: the code, its key and its label key in no row and no request; no label in the household’s rows or the licence requests', async () => {
        const groups = code.replace(/(.{4})(?=.)/g, '$1 ');
        const secrets = [code, code.toLowerCase(), groups, toBase64Url(key), toBase64Url(keys.labelKey)];
        expect(leaks(await rows(), secrets), 'the rows').toEqual([]);
        expect(leaks(await rows(['Household', 'Seat']), [LABEL, ...OTHERS]), 'the household’s rows').toEqual([]);
        const paths = new Set(front.received.map((r) => `${r.method} ${r.path.replace(/\/v1\/(link|pair)\/[^/]+/, '/v1/$1/:code')}`));
        for (const expected of ['POST /v1/licence/household', 'POST /v1/licence/seat', 'POST /v1/licence/seats', 'POST /v1/licence/seat/remove', 'POST /v1/pair', 'GET /v1/link/:code', 'POST /v1/link/:code/payload', 'GET /v1/link/:code/status']) expect(paths, expected).toContain(expected);
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, secrets), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, secrets), `${request.method} ${request.path}: its body`).toEqual([]);
          if (request.path.startsWith('/v1/licence/')) expect(leaks(request.body, [LABEL, ...OTHERS]), `${request.path}: a label`).toEqual([]);
        }
      });
    });
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
  } finally {
    await context.close();
  }
});
