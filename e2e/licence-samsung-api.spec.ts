import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, toBase64Url } from '@lablo/crypto';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, E2E_SAMSUNG_ENV, E2E_SAMSUNG_PORT, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { FAKE_SAMSUNG_ITEMS, addInvoices, installSamsungBilling, samsungRecord } from './fake-samsung-billing';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 76a3: Samsung's store against the real `POST /v1/licence/samsung` (`next start` with
 * Samsung's made-up env, `E2E_SAMSUNG_ENV`: the e2e run's second server, playwright.web.config.ts),
 * through the test front, in English and Arabic. The TV reads Samsung's lists from a fake
 * `webapis` (e2e/fake-samsung-billing.ts), which records the CheckValue each call carried; this
 * spec recomputes each with the env's key by Samsung's formula (Base64 of HMAC-SHA256 over the
 * fields joined), so a field the server or the TV gets wrong fails here.
 *
 * As in licence-buy-api.spec.ts, the front serves a config whose rule locks every TV and the page
 * aborts the TV's checks, so the TV counts its own trial and has "Buy a licence". With no check,
 * the server doesn't know the TV until it redeems a voucher. (The real server has no locking rule,
 * so a TV it answers with no licence is `exempt`, with no "Buy a licence": a pass by voucher keeps
 * it, as a pass can become a One or a Home.)
 *
 * - **A TV the server doesn't know:** the product list's key is refused (401): no shelf, no list
 *   read, no purchase list asked. "I have a voucher" redeems a pass (made as support makes one).
 * - **Known, with no household:** the product list read with the real route's key for the TV's
 *   country, the env's app id and zone `DEV`; no purchase list asked.
 * - **After "Make a Lablo code"** (the real household route): the household's purchase list read
 *   page by page, each with its own key. Its invoices are an applied One and a cancelled one, so
 *   nothing is posted: **a Samsung purchase on this server would call Samsung's real staging
 *   host**, and the page aborts and counts any (none). The applied One leaves Home alone on the
 *   shelf, with the line that says so (step 90b3b).
 * - **No plaintext:** the code and the household key are in no request the API received.
 */

/** The second server, with Samsung's env. */
const API = `http://127.0.0.1:${E2E_SAMSUNG_PORT}`;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';
const PURCHASE = '**/v1/licence/purchase';
const SAMSUNG_PATH = '/v1/licence/samsung';
const { SAMSUNG_DPI_KEY: KEY, SAMSUNG_APP_ID: APP_ID, SAMSUNG_DPI_ZONE: ZONE } = E2E_SAMSUNG_ENV;

const ROOT = path.resolve(import.meta.dirname, '..');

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

/** Samsung's CheckValue, computed here: Base64 of HMAC-SHA256 under the key's text over the fields joined with nothing between. */
function checkValue(fields: readonly (string | number)[]): string {
  return createHmac('sha256', Buffer.from(KEY, 'utf8')).update(fields.join(''), 'utf8').digest('base64');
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
  const front = await startApiFront({ upstream: API, address: `10.246.${test.info().workerIndex % 250}.${fronts % 250}` });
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

for (const { locale, tag, given, country } of [
  { locale: 'en-US', tag: 'en', given: 'US', country: 'US' },
  { locale: 'ar-SA', tag: 'ar', given: 'sa', country: 'SA' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`Samsung's lists read with the real route's CheckValues: the product list, then the household's purchase list page by page (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const device = `e2e-api-76a3-${tag}-${Date.now()}`;
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      let posted = 0;
      await page.route(PURCHASE, (route) => {
        if (route.request().method() === 'POST') posted += 1;
        return route.abort();
      });
      await installSamsungBilling(page, { country: given, pageSize: 1 });
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}&store=samsung`);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.household])), { timeout: 20_000 }).toEqual(['trial', false]);
      const buy = page.getByTestId('licence-buy');
      /** The bodies the real route received, in order. */
      const asks = (): Record<string, unknown>[] => front.received.filter((r) => r.path === SAMSUNG_PATH && r.method === 'POST').map((r) => JSON.parse(r.body.toString('utf8')) as Record<string, unknown>);
      const answered = (): number[] => front.forwarded.filter((f) => f.path === SAMSUNG_PATH && f.method === 'POST').map((f) => f.status);

      /**
       * Settings › Licence › "Buy a licence" (the first button, the page opens on it: step 96k2; step 87g2's "Get
       * reminders by email" went with the pass reminders, Q6), the focus at `at`.
       */
      const openBuy = async (at: string): Promise<void> => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.go('OK', 'licence/actions/0');
        expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
        await remote.go('OK', at);
        await expect(buy).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
      };
      /** From Settings › Licence back to the live list. */
      const toLive = async (): Promise<void> => {
        await goSettingsRow(remote, 'BACK', 'licence');
        await remote.press('BACK');
        await expect.poll(() => focus(page)).toMatch(/^live\//);
      };

      await test.step('a TV the server doesn\'t know (401): no shelf, no list read; "I have a voucher" redeems a pass', async () => {
        const voucher = makeVoucher('pass');
        await openBuy('licence-buy/actions/0');
        await expect(buy).toHaveAttribute('data-count', '0');
        expect(await text(page, 'licence-buy-line')).toBe(words['licence.buyNone']);
        expect(answered()).toEqual([401]);
        expect(asks().map((a) => [a.list, a.country])).toEqual([['products', country]]);
        expect((await samsungRecord(page)).products).toEqual([]);
        await remote.go('OK', 'licence-voucher/field/0');
        await typeVoucher(remote, page.getByTestId('licence-voucher-screen'), voucher);
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/redeem' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        expect(await licence(page)).toMatchObject({ state: 'licensed', household: false });
        await toLive();
      });

      await test.step("known, with no household: the product list with the real route's key, the env's app id and zone; no purchase list", async () => {
        // Home first, the focus on One: no code yet (step 90b3).
        await openBuy('licence-buy/offers/1');
        await expect(buy).toHaveAttribute('data-count', '2');
        const record = await samsungRecord(page);
        expect(record.products).toEqual([{ appId: APP_ID, country, pageSize: 100, page: 1, checkValue: checkValue([APP_ID, country]), zone: ZONE }]);
        expect([record.purchases, record.buys]).toEqual([[], []]);
        expect(answered()).toEqual([401, 200]);
        await remote.go('BACK', 'licence/actions/0');
      });

      let code = '';
      await test.step('"Make a Lablo code": the real household route; nothing asked of Samsung', async () => {
        // From "Buy a licence", the first, to the next one (step 96k2).
        await remote.go(next, 'licence/actions/1');
        expect(await text(page, 'licence-make')).toBe(words['licence.make']);
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 60_000 }).toBe('licence-code/actions/0');
        code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/household' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        await remote.press('OK');
        await answerShare(remote, false, next);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await licence(page)).toMatchObject({ state: 'licensed', household: true });
        expect(answered()).toEqual([401, 200]);
        await toLive();
      });

      await test.step("Buy again: the product list, then the household's purchase list, a key per page; nothing posted", async () => {
        const home = householdKeys(await deriveHouseholdKey(code)).householdId;
        // An applied One on page 1, a cancelled one on page 2: nothing to post. The account holds a One for the
        // household (step 90b3b: Samsung sells it once per account), so Home alone, the line, the focus on Home.
        await addInvoices(page, [
          { customId: home, InvoiceID: 'DPIAPPLIED76', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: true, CancelStatus: false },
          { customId: home, InvoiceID: 'DPICANCEL076', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: false, CancelStatus: true },
        ]);
        await openBuy('licence-buy/offers/0');
        await expect(buy).toHaveAttribute('data-count', '1');
        await expect(page.getByTestId('licence-buy-owned')).toBeVisible();
        expect(await text(page, 'licence-buy-owned')).toBe(words['licence.oneOwned']);
        expect(await text(page, 'licence-buy-offer-0')).toContain(words['licence.home']);
        const record = await samsungRecord(page);
        expect(record.products.map((p) => p.checkValue)).toEqual([checkValue([APP_ID, country]), checkValue([APP_ID, country])]);
        expect(record.purchases).toEqual([1, 2].map((n) => ({ appId: APP_ID, customId: home, country, page: n, checkValue: checkValue([APP_ID, home, country, '2', n]), zone: ZONE })));
        expect(record.buys).toEqual([]);
        expect(answered()).toEqual([401, 200, 200, 200, 200]);
        expect(asks().map((a) => [a.list, a.country, a.page ?? null, a.householdId ?? null])).toEqual([
          ['products', country, null, null],
          ['products', country, null, null],
          ['products', country, null, null],
          ['purchases', country, 1, home],
          ['purchases', country, 2, home],
        ]);
        // Each product list carries the terms agreed to at setup (legal Task 10): the real route refuses one without.
        expect(asks().filter((a) => a.list === 'products').map((a) => (a.agreed as Record<string, unknown> | undefined)?.version)).toEqual([TERMS_VERSION, TERMS_VERSION, TERMS_VERSION]);
        expect(posted).toBe(0);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/purchase')).toEqual([]);
        const key = await deriveHouseholdKey(code);
        for (const received of front.received) expect(leaks(received.body.toString('utf8'), [code, toBase64Url(key), toBase64Url(householdKeys(key).labelKey)]), received.path).toEqual([]);
      });
    });
    expect(errors).toEqual([]);
  });
}
