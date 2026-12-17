import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { backupKeys, deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, openBackup, openSeatLabel, toBase64Url, tokenHash } from '@lablo/crypto';
import { readBackupPlain, readEnvelope } from '@lablo/data';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { SYNC_START_MS } from '../apps/tv/src/sync/sync-schedule';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, lookForBackup, settled, trackErrors, welcomeBack } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { answerOnTv, answerShare } from './tv-answers';

/**
 * RELAY step 73a: the Lablo code against the real API (`next start` and `lablo_e2e`, through the
 * test front), in English and Arabic: the household made from Settings › Licence, what the server
 * keeps, the code sealed in the backup, and a wipe's restore bringing it back.
 *
 * The real server's bundled config has no locking rule, so the TV's own does: the front serves a
 * config whose rule locks every TV, and the check can't reach the server (the page aborts it), so
 * the TV counts its own trial and Settings shows "Licence". The create goes to the real route.
 *
 * - **The server keeps** a Household row (the code's `householdId`, `auth`'s hash) and the TV's
 *   Seat (its `tvIdHash`, the label sealed: it opens to "Desktop browser" with the key from the code
 *   on screen).
 * - **The backup** (the device ID's, "Allow"): the envelope opened carries the code as `household`;
 *   the stored profile doesn't.
 * - **No plaintext:** the code (and its groups), the household key and its label key are in no row,
 *   no request the API received and not the backup's blob; the label's text in neither the
 *   household's rows nor its requests (telemetry names the model by design).
 * - **A wipe:** the start restores the backup by itself, and the code with it (`kv`
 *   `licence.household`, with no key). "Add this TV" (step 73b1) then seats the TV with that same code:
 *   the code screen shows it, and the server still has one household and one seat.
 * - **The order** (step 80g): the restore reads the backup first; the restored TV, with the code and no
 *   key, sends no sync; "Add this TV" then pulls at once, after the seat, each sync request taken.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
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
    const names = tables.rows.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['Household', 'Seat']));
    const lines: string[] = [];
    for (const name of names) {
      if (only !== undefined && only.indexOf(name) === -1) continue;
      const found = await client.query<{ row: string }>(`SELECT row_to_json(t)::text AS "row" FROM "${name}" t`, []);
      for (const { row } of found.rows) lines.push(`${name} ${row}`);
    }
    return lines.join('\n');
  });
}

interface HouseholdRow {
  id: string;
  authHash: string;
}
interface SeatRow {
  id: string;
  householdId: string;
  tvIdHash: string;
  labelNonce: string;
  labelCt: string;
}

function household(id: string): Promise<{ household: HouseholdRow[]; seats: SeatRow[] }> {
  return withClient(async (client) => ({
    household: (await client.query<HouseholdRow>('SELECT "id", "authHash" FROM "Household" WHERE "id" = $1', [id])).rows,
    seats: (await client.query<SeatRow>('SELECT "id", "householdId", "tvIdHash", "labelNonce", "labelCt" FROM "Seat" WHERE "householdId" = $1', [id])).rows,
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
  const front = await startApiFront({ upstream: API, address: `10.253.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

/** A value of the TV's `kv` store (`undefined`: none). */
function kvValue(page: Page, key: string): Promise<unknown> {
  return page.evaluate(
    (key) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('kv').objectStore('kv').get(key);
          req.onsuccess = () => {
            db.close();
            resolve(req.result);
          };
          req.onerror = () => reject(req.error);
        };
      }),
    key,
  );
}

function storedDoc(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const record = req.result as { doc: Record<string, unknown> } | undefined;
            resolve(record === undefined ? null : record.doc);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

async function appIdle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false))).toBe(true);
}

/** The TV's app data wiped: the database deleted from the gallery page, which opens none. */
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

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The code's groups of four, as the screen shows them. */
const groups = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1 ');

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`makes the household on the real API, seals its code in the backup, and a wipe's restore brings it back (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-73a-${tag}-${Date.now()}`;
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const query = `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`;
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
      const master = await deriveBackupMaster(device, BUILD.platform, BUILD.appId);
      const tv = licenceKeys(master);

      /** Settings › Licence › "Make a Lablo code" (or, with a code kept and no seat, "Add this TV": step 73b1): the code screen's code. */
      const make = async (add = false): Promise<string> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
        expect(await text(page, add ? 'licence-add' : 'licence-make')).toBe(words[add ? 'licence.add' : 'licence.make']);
        await remote.go(next, 'licence/actions/1');
        await remote.press('OK');
        // A kept code's question comes first, a new code's after it was seen: "Share" either way.
        if (add) await answerShare(remote, true);
        await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 60_000 });
        const code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        expect(await text(page, 'licence-code-value')).toBe(groups(code));
        // Back on "Your TVs", where the make was; "Make a new code", "Check now" and "Close" after it (steps 73a, 73b1 and 96k2).
        await remote.press('OK');
        if (!add) await answerShare(remote, true);
        await remote.expectFocus('licence/actions/1');
        await remote.go(next, 'licence/actions/2');
        await remote.go(next, 'licence/actions/3');
        await remote.go(next, 'licence/actions/4');
        await goSettingsRow(remote, 'OK', 'licence');
        await remote.press('BACK');
        await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '')).toMatch(/^live\//);
        return code;
      };

      let code = '';
      let key: Uint8Array = new Uint8Array();
      let seatId = '';
      await test.step('Settings › Licence › "Make a Lablo code": the real route makes the household and seats the TV', async () => {
        code = await make();
        expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
        key = await deriveHouseholdKey(code);
        const keys = householdKeys(key);
        const kept = await household(keys.householdId);
        expect(kept.household).toEqual([{ id: keys.householdId, authHash: tokenHash(keys.auth) }]);
        expect(kept.seats).toHaveLength(1);
        const seat = kept.seats[0]!;
        seatId = seat.id;
        expect(seat.tvIdHash).toBe(tokenHash(tv.tvId));
        expect(openSeatLabel({ nonce: seat.labelNonce, ct: seat.labelCt }, keys.labelKey)).toBe(LABEL);
        const creates = front.forwarded.filter((f) => f.path === '/v1/licence/household' && f.method === 'POST');
        expect(creates.map((f) => f.status)).toEqual([200]);
        // The worker kept the code and its key; the view knows a code is kept (the real server's token: the lock off there).
        expect(await kvValue(page, 'licence.household')).toEqual({ code, key: toBase64Url(key) });
        expect(await licence(page)).toMatchObject({ seats: 1, household: true });
      });

      await test.step('the backup seals the code with the profile; the stored profile has none', async () => {
        const state = await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup());
        expect(['sent', 'same']).toContain(state);
        const backup = backupKeys(master);
        const puts = front.received.filter((r) => r.method === 'PUT' && r.path === `/v1/backup/${backup.lookupId}`);
        expect(puts.length).toBeGreaterThan(0);
        const envelope = readEnvelope(puts[puts.length - 1]!.body.toString('utf8'));
        const opened = readBackupPlain(openBackup(envelope!, backup.encKey)!) as Record<string, unknown> | null;
        expect(opened!['household']).toEqual({ code });
        expect(Object.keys(opened!).pop()).toBe('household');
        const stored = await storedDoc(page);
        expect(stored).not.toBeNull();
        expect('household' in stored!).toBe(false);
      });

      await test.step('no plaintext: the code, its key and its label key nowhere on the server; the label in none of the household’s rows or requests', async () => {
        const keys = householdKeys(key);
        const secrets = [code, groups(code), toBase64Url(key), toBase64Url(keys.labelKey)];
        expect(leaks(await rows(), secrets), 'the rows').toEqual([]);
        expect(leaks(await rows(['Household', 'Seat']), [LABEL]), 'the household’s rows').toEqual([]);
        for (const request of front.received) {
          expect(leaks(`${request.method} ${request.path}\n${JSON.stringify(request.headers)}`, secrets), `${request.method} ${request.path}`).toEqual([]);
          expect(leaks(request.body, secrets), `${request.method} ${request.path}: its body`).toEqual([]);
          if (request.path.startsWith('/v1/licence/')) expect(leaks(request.body, [LABEL]), `${request.path}: the label`).toEqual([]);
        }
        const backup = backupKeys(master);
        const blob = await fetch(`${API}/v1/backup/${backup.lookupId}`, { headers: { 'x-forwarded-for': `10.254.${test.info().workerIndex % 250}.${fronts % 250}` } });
        expect(blob.status).toBe(200);
        expect(leaks(Buffer.from(await blob.arrayBuffer()), [...secrets, LABEL]), 'the blob').toEqual([]);
      });

      /** Where the wiped TV's start begins in `front.forwarded` (step 80g's order). */
      let mark = 0;
      const since = (): readonly { method: string; path: string; status: number }[] => front.forwarded.slice(mark);
      await test.step('a wipe: the start restores the backup, and the code with it (no key yet): no sync goes out', async () => {
        await wipe(page);
        mark = front.forwarded.length;
        await lookForBackup(remote, query);
        await expect(page.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome', { timeout: 30_000 });
        // (And to the sync, so that the silence below is the missing key's.)
        await answerOnTv(page, ['sync'], true);
        await welcomeBack(remote, /locale=ar/.test(query));
        await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
        // The sync schedule starts with the live list: its first run is `SYNC_START_MS` on.
        const liveAt = await page.evaluate(() => performance.now());
        await settled(page.getByTestId('live'));
        expect(await kvValue(page, 'licence.household')).toEqual({ code });
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.seats, v.household])), { timeout: 20_000 }).toEqual([0, true]);
        expect('household' in (await storedDoc(page))!).toBe(false);
        // Step 80g: the restore read the backup; the first run, past now, had the code without its key: it sent nothing.
        await expect.poll(() => page.evaluate(() => performance.now()), { timeout: 30_000 }).toBeGreaterThan(liveAt + SYNC_START_MS + 3_000);
        const restore = since().findIndex((f) => f.method === 'GET' && f.path === `/v1/backup/${backupKeys(master).lookupId}`);
        expect(restore).toBeGreaterThanOrEqual(0);
        expect(since()[restore]!.status).toBe(200);
        expect(since().filter((f) => f.path.startsWith('/v1/sync/'))).toEqual([]);
      });

      await test.step('"Add this TV" seats the TV with the restored code: the same code, one household, one seat; then it pulls at once', async () => {
        expect(await make(true)).toBe(code);
        const keys = householdKeys(key);
        const kept = await household(keys.householdId);
        expect(kept.household).toHaveLength(1);
        expect(kept.seats.map((s) => [s.id, s.tvIdHash])).toEqual([[seatId, tokenHash(tv.tvId)]]);
        expect(await kvValue(page, 'licence.household')).toEqual({ code, key: toBase64Url(key) });
        // The pull of "Share" at once (the next scheduled one is 30 minutes on), after the restore and
        // the seat: a first sync with the real API, each request taken.
        const syncs = () => since().filter((f) => f.path.startsWith('/v1/sync/'));
        await expect.poll(() => syncs().filter((f) => f.path === '/v1/sync/pull').length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
        const first = since().findIndex((f) => f.path.startsWith('/v1/sync/'));
        expect(since()[first]!.path).toBe('/v1/sync/pull');
        // (A kept code's "Add this TV" goes to the create route again, with that code.)
        const seat = since().findIndex((f) => f.method === 'POST' && f.path === '/v1/licence/household');
        expect(seat).toBeGreaterThan(since().findIndex((f) => f.method === 'GET' && f.path.startsWith('/v1/backup/')));
        expect(first).toBeGreaterThan(seat);
        expect(syncs().map((f) => [f.method, f.status]).filter(([method, status]) => method !== 'POST' || status !== 200)).toEqual([]);
      });
    });
    expect(errors).toEqual([]);
  });
}
