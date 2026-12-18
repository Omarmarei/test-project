import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, sealSeatLabel, sha256, signKeyPairFromSeed, signLicenceToken, toBase64Url, utf8 } from '@lablo/crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { LICENCE_DEV_SEED_LABEL } from '@lablo/protocol';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { FAKE_STORE_PRICES } from '../packages/platform-browser/src/fake-store';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled } from './onboard';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import type { Tv } from './two-tvs';
import { checkNow, coveredRows, focus, licence, makeCode, openTvs, removeRow, secondContext, sendTo, shownLinkCode, text, tvOn, tvRows } from './two-tvs';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 73c: two TVs against the real API (`next start` and `lablo_e2e`, through the test
 * front), each in a browser context of its own with a `?device=` id of its own: TV A in Arabic,
 * TV B in English. The front serves both a config whose rule locks every TV, and their checks
 * can't reach the server at first (each page aborts them): each counts its own trial, so Settings
 * shows "Licence". The household's, the pairing's and the link's routes are the real ones.
 *
 * - **A** makes a Lablo code (73a); support's Home voucher (`pnpm licence voucher --kind home`),
 *   redeemed with A's own id, gives its household the Home; four more TVs, played by the test, join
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
function makeVoucher(kind: 'home' | 'one'): string {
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
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));

/** A TV's own check, sent by the test with that TV's id and secret: its token's doc. */
async function checkAs(front: ApiFront, tv: LicenceKeys): Promise<Record<string, unknown>> {
  const answer = await post(front, '/v1/licence/check', { tvId: tv.tvId, secret: tv.secret, platform: BUILD.platform, appVersion: APP_VERSION });
  expect(answer.status).toBe(200);
  return tokenDoc(answer);
}

/** The dev licence key, which signs the real server's tokens here (no `LABLO_LICENCE_KEY`) and which the front's config trusts. */
const DEV_KEYS = signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL)));

/**
 * `page`'s checks from here go through to the real server, and each answer comes back re-signed with
 * the dev key as a trial ending at `ends` (past: a trial over), its seats and the code's holding
 * (`codeLicence`) as the server sent them. The real server's own states go into `states`.
 */
async function asTrial(page: Page, ends: number, states: string[]): Promise<void> {
  await page.unroute(CHECK);
  await page.route(CHECK, async (route) => {
    const answer = await route.fetch();
    const sent = JSON.parse(((await answer.json()) as { doc: string }).doc) as Record<string, unknown>;
    states.push(String(sent.state));
    await route.fulfill({ response: answer, json: signLicenceToken(JSON.stringify({ ...sent, state: 'trial', trialEnds: ends }), DEV_KEYS.secretKey) });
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

      await test.step('A makes a Lablo code; a Home voucher redeemed with its id licenses the household; four more TVs join: five seats', async () => {
        await start(a, front, devices.a);
        code = await makeCode(a);
        key = await deriveHouseholdKey(code);
        keys = householdKeys(key);
        await a.page.unroute(CHECK);
        const redeemed = await post(front, '/v1/licence/redeem', { tvId: ids.a.tvId, secret: ids.a.secret, platform: BUILD.platform, appVersion: APP_VERSION, code: makeVoucher('home') });
        expect([redeemed.status, tokenDoc(redeemed)]).toMatchObject([200, { state: 'licensed', licence: { kind: 'home' }, seats: 1 }]);
        for (const label of OTHERS) {
          const tv = licenceKeys(new Uint8Array(randomBytes(32)));
          others.push(tv);
          const joined = await post(front, '/v1/licence/seat', { tvId: tv.tvId, secret: tv.secret, platform: BUILD.platform, appVersion: APP_VERSION, householdId: keys.householdId, auth: keys.auth, label: sealSeatLabel(label, keys.labelKey) });
          expect([joined.status, tokenDoc(joined).state]).toEqual([200, 'licensed']);
        }
        expect(await checkNow(a.page)).toMatchObject({ state: 'licensed', seats: 5, household: true });
        await expect.poll(() => text(a.page, 'licence-heading')).toBe(a.words['licence.home']);
      });

      await test.step('B: Settings › Licence › "I have a Lablo code": a real link session’s code', async () => {
        await start(b, front, devices.b);
        await openSettings(b.remote, b.next);
        await toSettingsRow(b.remote, 'licence');
        await b.remote.go('OK', 'licence/actions/0');
        await b.remote.go(b.next, 'licence/actions/1');
        await b.remote.go(b.next, 'licence/actions/2');
        expect(await text(b.page, 'licence-join')).toBe(b.words['lock.have']);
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
        // B: joined, and asked; back on the Licence page, which says so.
        await answerShare(b.remote, false, b.next);
        await expect.poll(() => focus(b.page)).toMatch(/^licence\/actions\//);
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
        expect(await checkAs(front, ids.a)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 4 });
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

/**
 * RELAY step 90b3: a TV on a Lablo code whose One covers another TV (decision 20, Q1: a One covers
 * the TV that paid for it or typed its code). TV B (en-US, the page) makes the code; TV A, played by
 * the test, joins it through the real `/seat` and redeems a One voucher there (a seated TV's voucher
 * goes to its household): A is licensed, B isn't. The real server answers B `exempt` (its bundled
 * config locks no TV) with the code's holding, one One; B's checks come back re-signed as the trial
 * the front's locking config would give (`asTrial`), seats and holding as the server sent them. B's
 * Licence page and its Buy screen (Home focused: two TVs on the code) say the One covers another
 * TV, and so does its lock card once that trial has ended.
 */
test('a TV on a code whose One covers another TV: the Licence page, the Buy screen and the lock card say so (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const b = tvOn('B', page, 'en-US');
  const device = `e2e-api-90b3-b-${Date.now()}`;
  const own = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));
  const a = licenceKeys(new Uint8Array(randomBytes(32)));
  const states: string[] = [];
  const shots = path.join(ROOT, 'artifacts/screenshots');
  await withFront(async (front) => {
    front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));

    await test.step('B makes a Lablo code; A joins it and redeems a One voucher: A licensed, B not (the real server)', async () => {
      await start(b, front, device);
      const keys = householdKeys(await deriveHouseholdKey(await makeCode(b)));
      const joined = await post(front, '/v1/licence/seat', { tvId: a.tvId, secret: a.secret, platform: BUILD.platform, appVersion: APP_VERSION, householdId: keys.householdId, auth: keys.auth, label: sealSeatLabel(OTHERS[0]!, keys.labelKey) });
      expect([joined.status, tokenDoc(joined)]).toMatchObject([200, { state: 'exempt', seats: 2 }]);
      const redeemed = await post(front, '/v1/licence/redeem', { tvId: a.tvId, secret: a.secret, platform: BUILD.platform, appVersion: APP_VERSION, code: makeVoucher('one') });
      expect([redeemed.status, tokenDoc(redeemed)]).toMatchObject([200, { state: 'licensed', licence: { kind: 'one' }, seats: 2, codeLicence: { kind: 'one', ones: 1 } }]);
      expect(await checkAs(front, own)).toMatchObject({ state: 'exempt', seats: 2, codeLicence: { kind: 'one', ones: 1 } });
    });

    await test.step('B’s check, as a trial: the Licence page says the code’s One covers another TV', async () => {
      await asTrial(b.page, Date.now() + 20 * DAY, states);
      expect(await checkNow(b.page)).toMatchObject({ state: 'trial', seats: 2, household: true, code: { kind: 'one', ones: 1 } });
      await expect.poll(() => text(b.page, 'licence-elsewhere')).toBe(b.words['licence.oneElsewhere']);
      // And how to watch here (step 96m3, T7).
      expect(await text(b.page, 'licence-upgrade-line')).toBe(b.words['licence.upgradeHere']);
      expect(await text(b.page, 'licence-heading')).toBe(b.words['licence.trial']);
      await b.page.screenshot({ path: path.join(shots, 'licence-elsewhere-en-page.png') });
    });

    await test.step('Your TVs (step 96m2, T8): the real list marks A "Covered" (its One), not B; how to remove one under it', async () => {
      await b.remote.expectFocus('licence/actions/2');
      await b.remote.go('OK', 'licence-tvs/rows/0');
      await expect(b.page.getByTestId('licence-tvs')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
      await expect(b.page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '2');
      expect(await tvRows(b.page)).toEqual([
        [LABEL, true],
        [OTHERS[0]!, false],
      ]);
      expect(await coveredRows(b.page)).toEqual([false, true]);
      expect(await text(b.page, 'licence-tv-covered')).toBe(b.words['licence.tvCovered']);
      expect(await text(b.page, 'licence-tvs-hint')).toBe(b.words['licence.tvsHint']);
      await b.page.screenshot({ path: path.join(shots, 'licence-covered-en-tvs.png') });
      await b.remote.press('BACK');
      await b.remote.expectFocus('licence/actions/2');
    });

    await test.step('the Buy screen: on Home (two TVs on the code), the same line above the promise', async () => {
      // The page's buttons: Buy a licence, Show the Lablo code, Your TVs, Check now, Close (step 96k2). The focus
      // on "Your TVs", where the make left it: it moved with its button when the trial's check put "Buy a licence" first.
      expect(await testIds(b.page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
      await b.remote.expectFocus('licence/actions/2');
      await b.remote.go('LEFT', 'licence/actions/1');
      await b.remote.go('LEFT', 'licence/actions/0');
      // Every TV on a code holding a One is offered the upgrade, covered or not: the button says so (step 96m3, T7).
      expect(await text(b.page, 'licence-buy')).toBe(b.words['licence.upgrade']);
      await b.remote.go('OK', 'licence-buy/offers/0');
      // The upgrade in Home's place (step 90c2): the code holds a One and no Home.
      expect(await text(b.page, 'licence-buy-offer-0')).toContain(b.words['licence.upgrade']);
      expect(await text(b.page, 'licence-buy-elsewhere')).toBe(b.words['licence.oneElsewhere']);
      const line = await b.page.getByTestId('licence-buy-elsewhere').boundingBox();
      const promise = await b.page.getByTestId('licence-buy-promise').boundingBox();
      expect(line!.y + line!.height).toBeLessThanOrEqual(promise!.y);
      await b.page.screenshot({ path: path.join(shots, 'licence-elsewhere-en-buy.png') });
      await b.remote.go('BACK', 'licence/actions/0');
    });

    await test.step('the trial ends: the lock card says why, and that the code’s One covers another TV', async () => {
      await asTrial(b.page, Date.now() - 60_000, states);
      expect(await checkNow(b.page)).toMatchObject({ state: 'locked', reason: 'over', seats: 2, code: { kind: 'one', ones: 1 } });
      // Settings stays open under a lock; Back out of it meets the card.
      await goSettingsRow(b.remote, 'BACK', 'licence');
      await b.remote.press('BACK');
      await expect.poll(() => focus(b.page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(b.page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
      // Its first start was minutes ago: the trial the server ended went before this install (terms 12.5).
      expect(await text(b.page, 'licence-lock-line')).toBe(b.words['lock.trialBefore']);
      expect(await text(b.page, 'licence-lock-elsewhere')).toBe(b.words['licence.oneElsewhere']);
      // How to watch here, and "Buy" says "Upgrade to Home" (step 96m3, T7).
      expect(await text(b.page, 'licence-lock-upgrade')).toBe(b.words['licence.upgradeHere']);
      expect(await text(b.page, 'lock-buy')).toBe(b.words['licence.upgrade']);
      await b.page.screenshot({ path: path.join(shots, 'licence-elsewhere-en-lock.png') });
    });

    // Every answer the page re-signed was the real server's `exempt` (its config locks no TV).
    expect(states.length).toBeGreaterThan(0);
    expect(new Set(states)).toEqual(new Set(['exempt']));
  });
  expect(b.errors).toEqual([]);
});

/**
 * RELAY step 90c2: the upgrade with the desktop's fake store, on the real routes. As above, B (the
 * page) makes the code and A (the test) joins it and redeems a One voucher. B, a trial (`asTrial`),
 * sees the upgrade in Home's place and One, the focus on the upgrade (two TVs); it buys a One, which
 * covers it; covered, its Licence page offers "Upgrade to Home" and its Buy screen the upgrade alone;
 * it buys the upgrade: the code holds a Home, both TVs are licensed by it, and B has nothing to buy.
 */
test('the upgrade with the fake store: a trial TV on a One code buys a One, then the upgrade; every TV on the code is Home (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const b = tvOn('B', page, 'en-US');
  const device = `e2e-api-90c2-b-${Date.now()}`;
  const own = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));
  const a = licenceKeys(new Uint8Array(randomBytes(32)));
  const states: string[] = [];
  const shots = path.join(ROOT, 'artifacts/screenshots');
  const buy = b.page.getByTestId('licence-buy');
  const products = (front: ApiFront): unknown[] => front.received.filter((r) => r.path === '/v1/licence/purchase' && r.method === 'POST').map((r) => (JSON.parse(r.body.toString('utf8')) as { product: unknown }).product);
  await withFront(async (front) => {
    front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));

    await test.step('B makes a Lablo code; A joins it and redeems a One voucher', async () => {
      await start(b, front, device);
      const keys = householdKeys(await deriveHouseholdKey(await makeCode(b)));
      const joined = await post(front, '/v1/licence/seat', { tvId: a.tvId, secret: a.secret, platform: BUILD.platform, appVersion: APP_VERSION, householdId: keys.householdId, auth: keys.auth, label: sealSeatLabel(OTHERS[0]!, keys.labelKey) });
      expect(joined.status).toBe(200);
      const redeemed = await post(front, '/v1/licence/redeem', { tvId: a.tvId, secret: a.secret, platform: BUILD.platform, appVersion: APP_VERSION, code: makeVoucher('one') });
      expect([redeemed.status, tokenDoc(redeemed)]).toMatchObject([200, { state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } }]);
    });

    await test.step('B, a trial: "Upgrade to Home" (step 96m3, T7), then the upgrade and One, the focus on the upgrade (two TVs on the code)', async () => {
      await asTrial(b.page, Date.now() + 20 * DAY, states);
      expect(await checkNow(b.page)).toMatchObject({ state: 'trial', seats: 2, household: true, code: { kind: 'one', ones: 1 } });
      // From "Your TVs", where the make left the focus (the third button once the trial's "Buy a licence" is first: step 96k2).
      await b.remote.expectFocus('licence/actions/2');
      await b.remote.go('LEFT', 'licence/actions/1');
      await b.remote.go('LEFT', 'licence/actions/0');
      expect(await text(b.page, 'licence-buy')).toBe(b.words['licence.upgrade']);
      await b.remote.go('OK', 'licence-buy/offers/0');
      await expect(buy).toHaveAttribute('data-count', '2');
      expect(await text(b.page, 'licence-buy-offer-0')).toContain(b.words['licence.upgrade']);
      expect(await text(b.page, 'licence-buy-offer-0')).toContain('$12.00');
      expect(await text(b.page, 'licence-buy-offer-1')).toContain(b.words['licence.one']);
    });

    await test.step('B buys a One (the real purchase route): B covered by it, the code holding two', async () => {
      // B's checks reach the real server as they are from here.
      await b.page.unroute(CHECK);
      await b.remote.go('DOWN', 'licence-buy/offers/1');
      await b.remote.press('OK');
      // The box beside the pay button (legal Task 10).
      await agreeAndPay(b.remote, b.words['licence.agreePay']!.replace('{price}', FAKE_STORE_PRICES.one));
      await expect.poll(() => focus(b.page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
      expect(await text(b.page, 'licence-heading')).toBe(b.words['licence.one']);
      expect(await licence(b.page)).toMatchObject({ state: 'licensed', ends: null, kind: 'one', code: { kind: 'one', ones: 2 } });
      expect(products(front)).toEqual(['one']);
    });

    await test.step('B covered: "Upgrade to Home" on the Licence page; the upgrade alone on the Buy screen', async () => {
      // The focus back on the button it bought from, the first (step 96k2).
      expect(await testIds(b.page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-copy', 'licence-check', 'licence-close']);
      await b.remote.expectFocus('licence/actions/0');
      expect(await text(b.page, 'licence-buy')).toBe(b.words['licence.upgrade']);
      await b.page.screenshot({ path: path.join(shots, 'licence-upgrade-en-page.png') });
      await b.remote.go('OK', 'licence-buy/offers/0');
      await expect(buy).toHaveAttribute('data-count', '1');
      expect(await text(b.page, 'licence-buy-offer-0')).toContain(b.words['licence.upgrade']);
      expect(await text(b.page, 'licence-buy-offer-0')).toContain(b.words['licence.buyUpgradeLine']);
      await b.page.screenshot({ path: path.join(shots, 'licence-upgrade-en-buy.png') });
    });

    await test.step('B buys the upgrade: the code holds a Home; B and A are licensed by it; B has nothing to buy', async () => {
      await b.remote.press('OK');
      await agreeAndPay(b.remote, b.words['licence.agreePay']!.replace('{price}', FAKE_STORE_PRICES.upgrade));
      await expect.poll(() => licence(b.page).then((v) => v?.code ?? null), { timeout: 60_000 }).toEqual({ kind: 'home' });
      await expect.poll(() => focus(b.page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
      expect(products(front)).toEqual(['one', 'upgrade']);
      // Each purchase carries the box's agreement (Task 10).
      expect(front.received.filter((r) => r.path === '/v1/licence/purchase' && r.method === 'POST').map((r) => (JSON.parse(r.body.toString('utf8')) as { agreed?: { version?: unknown } }).agreed?.version)).toEqual([TERMS_VERSION, TERMS_VERSION]);
      expect(await licence(b.page)).toMatchObject({ state: 'licensed', ends: null, kind: 'home', seats: 2 });
      expect(await text(b.page, 'licence-heading')).toBe(b.words['licence.home']);
      await expect(buy).toHaveCount(0);
      expect(await checkAs(front, a)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 2, codeLicence: { kind: 'home' } });
      expect(await checkAs(front, own)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 2, codeLicence: { kind: 'home' } });
    });

    expect(new Set(states)).toEqual(new Set(['exempt']));
  });
  expect(b.errors).toEqual([]);
});
