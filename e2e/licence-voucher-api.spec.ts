import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { fromBase64Url, licenceKeys } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_ROWS, openSettings, toSettingsRow, goSettingsRow } from './settings-rows';

/**
 * RELAY step 72d: a beta tester's voucher unlocks a locked TV, against the real API (`next start`
 * and `lablo_e2e`, through the test front), in English and Arabic.
 *
 * The real server's bundled config has no locking rule, so the lock here is the TV's own: the
 * front serves the TV a config whose rule locks every TV since 60 days ago (the trial 42 days, the dev licence key,
 * which the dev server signs with), the check route can't be reached (the page aborts it), and the
 * TV's kept clock (`licence.clock`) says the app ran 43 days: the card says Lablo couldn't check.
 * Then, as support does (docs/runbooks/licence.md): `pnpm licence voucher --kind home --yes`
 * (a beta tester's is a Home) on `lablo_e2e` makes a code, redeemed through
 * `POST /v1/licence/redeem` with the TV's own `tvId` and secret (from its kept `licence.master`:
 * "Not now", so a seed of its own). The server reachable again, "Check now" on the card gets the
 * real server's Home token: the card goes, and Settings › Licence has the heading of a licence
 * with no end.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const ROOT = path.resolve(import.meta.dirname, '..');
const DAY = 86_400_000;
/** The dev app's version (`__APP_VERSION__`: apps/tv/package.json's). */
const APP_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string }).version;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';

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
  const front = await startApiFront({ upstream: API, address: `10.252.${test.info().workerIndex % 250}.${fronts % 250}` });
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

/** Puts `value` under `key` in the TV's `kv` store. */
function putKv(page: Page, key: string, value: unknown): Promise<void> {
  return page.evaluate(
    ([key, value]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, key);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [key, value] as const,
  );
}

/** One Home voucher, made as support makes one: `pnpm licence voucher --kind home --yes` on `lablo_e2e`. */
function makeVoucher(): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const result = spawnSync(process.execPath, [tsx, 'apps/web/admin/licence.ts', 'voucher', '--kind', 'home', '--yes'], {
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

function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`a Home voucher unlocks a locked TV through the real API (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await withFront(async (front) => {
      // The lock on for every TV for 60 days (a later lock-on day would start the trial then), the dev licence key in its
      // tokenKeys; and no check reaching the server.
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - 60 * DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`);
      await settled(live);

      await test.step('the TV counts its own trial; 43 days of running time later, the card says it couldn\'t check', async () => {
        await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
        // (After a whole run: its first start and its clock are kept by then.)
        expect((await checkNow(page))?.state).toBe('trial');
        expect(typeof (await kvValue(page, 'licence.first'))).toBe('number');
        await putKv(page, 'licence.clock', { floor: 43 * DAY, counted: 0 });
        expect(await checkNow(page)).toMatchObject({ state: 'locked', reason: 'unchecked' });
        // On "Check now", the offline card's first button (step 96k3).
        await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
        // None of its checks reached the server.
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/check' && f.method === 'POST')).toEqual([]);
      });

      await test.step('support makes a Home voucher; it is redeemed with the TV\'s own id and secret', async () => {
        const code = makeVoucher();
        const record = (await kvValue(page, 'licence.master')) as { source: string; master: string };
        expect(record.source).toBe('seed');
        const keys = licenceKeys(fromBase64Url(record.master)!);
        const answer = await fetch(`${front.origin}/v1/licence/redeem`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ tvId: keys.tvId, secret: keys.secret, platform: 'browser', appVersion: APP_VERSION, code }),
        });
        expect(answer.status).toBe(200);
        const token = (await answer.json()) as { doc: string };
        expect(JSON.parse(token.doc)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
      });

      await test.step('the server reachable again, "Check now" on the card: the real server\'s Home token lifts the lock', async () => {
        await page.unroute(CHECK);
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, reason: null });
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/check' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        await expect(page.getByTestId('live-licence')).toHaveCount(0);
      });

      await test.step('Settings › Licence: the heading of a licence with no end', async () => {
        await openSettings(remote, next);
        await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_ROWS.length));
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
        expect(await text(page, 'licence-heading')).toBe(words['licence.home']);
        expect(await text(page, 'licence-line')).toBe(words['licence.homeLine']);
        // ("Make a Lablo code", "Type a Lablo code", then "Check now" before "Close": no seat yet, nothing to buy; steps 73a, 73b1 and 96k2.)
        await remote.go(next, 'licence/actions/1');
        await remote.go(next, 'licence/actions/2');
        await remote.go(next, 'licence/actions/3');
        await goSettingsRow(remote, 'OK', 'licence');
      });
    });
    expect(errors).toEqual([]);
  });
}
