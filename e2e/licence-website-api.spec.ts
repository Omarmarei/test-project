import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, tokenHash } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { t as phoneSay } from '../apps/web/src/phone/catalog';
import { E2E_DATABASE, E2E_PAYMENTWALL_ENV, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { addXtreamAndWatch, settled } from './onboard';
import type { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';
import { toButton, tvOn } from './two-tvs';

/**
 * RELAY step 78w5: the website's code path whole, against the real API (`next start` and
 * `lablo_e2e`, through the test front). `apps/web/e2e/buy.spec.ts` checks the page and has a
 * scripted TV redeem the code over the API; `e2e/licence-buy-api.spec.ts` types a voucher support
 * made on a real TV. Here the code a phone bought on `/buy` is the one the TV's "I have a voucher"
 * takes, as the page shows it, and the order's refund takes the licence back.
 *
 * - **The phone** (a Pixel 7) opens `/buy` on the API's origin: an offer's order goes to
 *   Paymentwall's widget (stood in for: nothing reaches it) with the order id as `uid`.
 * - **The payment:** the test plays Paymentwall's pingback (type 0, signed version 3 with the e2e
 *   server's made-up secret) for the order; back from the widget, the page shows the code.
 * - **The TV** (locked by the config the front serves; the checks can't reach the server, so it
 *   counts its own trial): Settings › Licence › "Buy a licence" › "I have a voucher", the page's
 *   code typed as shown (groups of 4 with spaces); the real redeem route answers the order's
 *   product, a Lablo code is made for it and shown, and the page says licensed with no end and
 *   thanks. The server's licence is that code's (`store` voucher, no end), from the order's code,
 *   and names the TV that typed it as the one it covers.
 * - **The refund** (type 2 for the order): the order and the TV's licence refunded, the phone's
 *   page says the code no longer works, and the TV's next check against the real server is no
 *   longer licensed (`exempt`: the real server's bundled config locks no TV).
 *
 * In English a Home at the default prices; in Arabic a One from Saudi Arabia (SAR).
 *
 * Step 90e: a One bought from Egypt, whose entry locks its codes to Egypt (`E2E_SALE_ENV`). The
 * TV's requests reach the server from Saudi Arabia (the front's `setCountry`: the TV's licence
 * calls come from a worker, which the page's headers don't reach): the redeem answers 403
 * `other_country`, and the voucher screen says the code works only in the country it was bought
 * in, the focus on the field. From Egypt, the same code licenses the TV. Egypt's buyers have 14
 * days to ask for the money back: the real server's token says so, the Licence page's button asks,
 * and the server keeps the request for a person. Then "Make a new code" on the real routes.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';
/** The code as the page shows it: 12 Crockford characters in groups of 4. */
const SHOWN = /^[0-9A-HJKMNP-TV-Z]{4} [0-9A-HJKMNP-TV-Z]{4} [0-9A-HJKMNP-TV-Z]{4}$/;
/** Paymentwall's host, stood in for on the phone: nothing reaches it. */
const PAYMENTWALL = 'https://api.paymentwall.com';
/** An address in Paymentwall's pingback range (the server checks it in production only). */
const PAYMENTWALL_ADDRESS = '216.127.71.12';

/** Paymentwall's pingback as its server sends one: a GET to the real API, signed (version 3) with the e2e server's secret. */
async function pingback(values: Readonly<Record<string, string>>): Promise<{ status: number; body: string }> {
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const sig = createHash('sha256').update(base + E2E_PAYMENTWALL_ENV.PAYMENTWALL_SECRET_KEY, 'utf8').digest('hex');
  const answer = await fetch(`${API}/v1/licence/paymentwall?${new URLSearchParams({ ...values, sig }).toString()}`, { headers: { 'x-forwarded-for': PAYMENTWALL_ADDRESS } });
  return { status: answer.status, body: await answer.text() };
}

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

interface OrderRow {
  kind: string;
  codeHash: string;
  paidAt: Date | null;
  refundedAt: Date | null;
}

interface LicenceRow {
  householdId: string | null;
  kind: string;
  until: Date | null;
  store: string;
  voucherHash: string | null;
  refundedAt: Date | null;
  coveredTvIdHash: string | null;
}

function order(id: string): Promise<OrderRow | undefined> {
  return withClient(async (client) => (await client.query<OrderRow>('SELECT "kind", "codeHash", "paidAt", "refundedAt" FROM "WebOrder" WHERE "id" = $1', [id])).rows[0]);
}

/** What the TV `tvIdHash` asked for that a person settles. */
function asked(tvIdHash: string): Promise<Record<string, unknown>[]> {
  return withClient(async (client) => (await client.query<Record<string, unknown>>('SELECT "kind", "store", "tvIdHash" FROM "PaymentIssue" WHERE "tvIdHash" = $1 ORDER BY "id"', [tvIdHash])).rows);
}

/** The licences of `owner`, a household's id or a TV's hash, oldest first. */
function licences(owner: string): Promise<LicenceRow[]> {
  return withClient(async (client) => (await client.query<LicenceRow>('SELECT "householdId", "kind", "until", "store", "voucherHash", "refundedAt", "coveredTvIdHash" FROM "Licence" WHERE "tvIdHash" = $1 OR "householdId" = $1 ORDER BY "id"', [owner])).rows);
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
  const front = await startApiFront({ upstream: API, address: `10.242.${test.info().workerIndex % 250}.${fronts % 250}` });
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

for (const { locale, tag, product, goodsid, country, amount, currency, revenue } of [
  { locale: 'en-US', tag: 'en', product: 'home', goodsid: 'LABLO_HOME', country: 'US', amount: '24.99', currency: 'USD', revenue: '24.99' },
  // (Paymentwall's REVENUE_PAYMENT is in US dollars: SAR 49.00 is about US$13.07.)
  { locale: 'ar-SA', tag: 'ar', product: 'one', goodsid: 'LABLO_ONE', country: 'SA', amount: '49.00', currency: 'SAR', revenue: '13.07' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`a code bought on the website, typed on a TV as the page shows it, then refunded (${locale}, ${product})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const tv = tvOn('TV', page, locale);
    const { errors, remote } = tv;
    const device = `e2e-api-78w5-${tag}-${Date.now()}`;
    // (The phone's country, as the host's geo header gives it: the page's prices.)
    const phone = await browser.newContext({ ...devices['Pixel 7'], extraHTTPHeaders: { 'x-vercel-ip-country': country } });
    try {
      await withFront(async (front) => {
        // (The TV is where the code is bought: a website code works only there.)
        front.setCountry(country);
        // Every TV locked; the checks can't reach the server, so the TV counts its own trial.
        front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
        await page.route(CHECK, (route) => route.abort());
        const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`);
        await settled(live);
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
        const tvIdHash = tokenHash(licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId)).tvId)!;
        const posts = (to: string) => front.forwarded.filter((f) => f.path === to && f.method === 'POST');

        const tab = await phone.newPage();
        const widgets: URL[] = [];
        await tab.route(
          (url) => url.origin === PAYMENTWALL,
          async (route) => {
            widgets.push(new URL(route.request().url()));
            await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Paymentwall</title><p>Paymentwall stand-in</p>' });
          },
        );
        let id = '';
        let back = '';
        await test.step("the phone buys on /buy: the order's widget, the order id as its uid", async () => {
          await tab.goto(`${front.origin}/buy?lang=${tag}`);
          await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'offers');
          await expect(tab.getByTestId('buy-title')).toHaveText(phoneSay(tag, 'buy.title'));
          await tab.getByTestId(`buy-${product}`).click();
          await tab.waitForURL((url) => url.origin === PAYMENTWALL);
          expect(widgets).toHaveLength(1);
          const params = widgets[0]!.searchParams;
          id = params.get('uid') ?? '';
          expect(id).toMatch(/^o[0-9a-f]{32}$/);
          expect([params.get('ag_external_id'), params.get('amount'), params.get('currencyCode'), params.get('lang')]).toEqual([goodsid, amount, currency, tag]);
          const success = new URL(params.get('success_url')!);
          back = `${success.pathname}${success.search}`;
          expect(back).toBe(`/buy?order=${id}&lang=${tag}`);
          expect(await order(id)).toMatchObject({ kind: product, paidAt: null, refundedAt: null });
        });

        const ref = `w${tag}${String(Date.now()).slice(-9)}`;
        let shown = '';
        let householdId = '';
        await test.step("Paymentwall's pingback for the order; back from the widget, the page shows the code", async () => {
          expect(await pingback({ uid: id, goodsid, slength: '', speriod: '', type: '0', ref, sign_version: '3', REVENUE_PAYMENT: revenue })).toEqual({ status: 200, body: 'OK' });
          expect((await order(id))?.paidAt).not.toBeNull();
          await tab.goto(new URL(back, front.origin).toString());
          await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
          await expect(tab.getByTestId('buy-product')).toHaveText(phoneSay(tag, product === 'one' ? 'buy.one' : 'buy.home'));
          shown = (await tab.getByTestId('buy-code').textContent()) ?? '';
          expect(shown).toMatch(SHOWN);
        });

        await test.step('the TV: Buy › "I have a voucher", the code typed as the page shows it; the real redeem route gives the order\'s product', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'licence');
          // (The page opens on "Buy a licence": step 96k2.)
          await remote.go('OK', 'licence/actions/0');
          expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
          // (Home first, the focus on One: no code, step 90b3.)
          await remote.go('OK', 'licence-buy/offers/1');
          // (No website rule in this config: "Buy on your phone" isn't there.)
          expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-voucher', 'licence-buy-close']);
          await remote.go('DOWN', 'licence-buy/actions/0');
          await remote.go('OK', 'licence-voucher/field/0');
          await typeVoucher(remote, page.getByTestId('licence-voucher-screen'), shown);
          await remote.press('OK');
          // Paid for, on a TV with no Lablo code: one is made for it and shown, as after a store's purchase.
          await remote.expectFocus('licence-code/actions/0', 60_000);
          const code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
          householdId = householdKeys(await deriveHouseholdKey(code)).householdId;
          expect([posts('/v1/licence/redeem'), posts('/v1/licence/household')].map((all) => all.map((f) => f.status))).toEqual([[200], [200]]);
          await remote.press('OK');
          await answerShare(remote, false, next);
          await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
          await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
          // (A One and a Home have no end: each its own heading, step 90b3.)
          expect(await text(page, 'licence-heading')).toBe(words[product === 'one' ? 'licence.one' : 'licence.home']);
          expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
          expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true, kind: product });
          // The code's licence, from the order's code, with no end; the TV that typed the order's code is the one it covers.
          const kept = await licences(householdId);
          expect(kept.map((l) => [l.householdId, l.kind, l.until, l.store, l.voucherHash, l.refundedAt, l.coveredTvIdHash])).toEqual([[householdId, product, null, 'voucher', (await order(id))?.codeHash, null, tvIdHash]]);
        });

        await test.step('no button for the money back: neither country gives it for a change of mind today', async () => {
          await expect(page.getByTestId('licence-refund')).toHaveCount(0);
          expect((await licence(page))?.refund).toBeUndefined();
          await goSettingsRow(remote, 'BACK', 'licence');
          await remote.press('BACK');
          await expect.poll(() => focus(page)).toMatch(/^live\//);
        });

        await test.step("the order refunded: the TV's licence with it, the page says the code no longer works, and the TV's next check isn't licensed", async () => {
          expect(await pingback({ uid: id, goodsid, slength: '', speriod: '', type: '2', ref, sign_version: '3', reason: '1' })).toEqual({ status: 200, body: 'OK' });
          expect((await order(id))?.refundedAt).not.toBeNull();
          expect((await licences(householdId)).map((l) => l.refundedAt !== null)).toEqual([true]);
          await tab.reload();
          await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'refunded', { timeout: 10_000 });
          await expect(tab.getByTestId('buy-title')).toHaveText(phoneSay(tag, 'buy.refundedTitle'));
          await page.unroute(CHECK);
          expect(await checkNow(page)).toMatchObject({ state: 'exempt', seats: 1, household: true });
          expect(posts('/v1/licence/check').map((f) => f.status)).toEqual([200]);
        });

        // The website's payment told the server, not the TV.
        expect(posts('/v1/licence/purchase')).toEqual([]);
      });
    } finally {
      await phone.close();
    }
    expect(errors).toEqual([]);
  });
}

test('a code bought on the website from Egypt, locked to Egypt: a TV in Saudi Arabia is refused it under the field, the same TV from Egypt is licensed (step 90e)', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const tv = tvOn('TV', page, 'en-US');
  const { errors, remote } = tv;
  const device = `e2e-api-90e-${Date.now()}`;
  const phone = await browser.newContext({ ...devices['Pixel 7'], extraHTTPHeaders: { 'x-vercel-ip-country': 'EG' } });
  try {
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=en-US`);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : v.state)), { timeout: 20_000 }).toBe('trial');
      const tvIdHash = tokenHash(licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId)).tvId)!;
      const redeems = () => front.forwarded.filter((f) => f.path === '/v1/licence/redeem' && f.method === 'POST').map((f) => f.status);

      const tab = await phone.newPage();
      await tab.route(
        (url) => url.origin === PAYMENTWALL,
        (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Paymentwall</title><p>Paymentwall stand-in</p>' }),
      );
      let shown = '';
      await test.step("the phone in Egypt: /buy says its codes work only on TVs in Egypt; a One bought at Egypt's price, paid, its code shown", async () => {
        await tab.goto(`${front.origin}/buy?lang=en`);
        await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'offers');
        await expect(tab.getByTestId('buy-locked')).toHaveText(phoneSay('en', 'buy.locked', { country: 'Egypt' }));
        await tab.getByTestId('buy-one').click();
        await tab.waitForURL((url) => url.origin === PAYMENTWALL);
        const params = new URL(tab.url()).searchParams;
        expect([params.get('ag_external_id'), params.get('amount'), params.get('currencyCode')]).toEqual(['LABLO_ONE', '299.00', 'EGP']);
        const id = params.get('uid') ?? '';
        expect(await order(id)).toMatchObject({ kind: 'one', paidAt: null });
        // (Paymentwall's REVENUE_PAYMENT is in US dollars: EGP 299.00 is about US$6.)
        expect(await pingback({ uid: id, goodsid: 'LABLO_ONE', slength: '', speriod: '', type: '0', ref: `e${String(Date.now()).slice(-9)}`, sign_version: '3', REVENUE_PAYMENT: '6.05' })).toEqual({ status: 200, body: 'OK' });
        const success = new URL(params.get('success_url')!);
        await tab.goto(new URL(`${success.pathname}${success.search}`, front.origin).toString());
        await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
        shown = (await tab.getByTestId('buy-code').textContent()) ?? '';
        expect(shown).toMatch(SHOWN);
      });

      const screen = page.getByTestId('licence-voucher-screen');
      const voucher = page.getByTestId('licence-voucher');
      await test.step('the TV in Saudi Arabia types it: 403 other_country, the notice under the field, the focus on the field, no licence', async () => {
        front.setCountry('SA');
        await openSettings(remote, 'RIGHT');
        await toSettingsRow(remote, 'licence');
        // (The page opens on "Buy a licence": step 96k2.)
        await remote.go('OK', 'licence/actions/0');
        expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.buy']);
        await remote.go('OK', 'licence-buy/offers/1');
        await remote.go('DOWN', 'licence-buy/actions/0');
        await remote.go('OK', 'licence-voucher/field/0');
        await typeVoucher(remote, screen, shown);
        await remote.press('OK');
        await expect(voucher).toHaveAttribute('data-notice', 'country', { timeout: 30_000 });
        expect(await text(page, 'licence-voucher-notice')).toBe(ENGLISH['licence.voucherCountry']);
        await remote.expectFocus('licence-voucher/field/0');
        expect(redeems()).toEqual([403]);
        expect(await licences(tvIdHash)).toEqual([]);
        await page.screenshot({ path: path.resolve(import.meta.dirname, '../artifacts/screenshots/licence-voucher-en-country.png') });
      });

      await test.step('the same TV from Egypt, Redeem again: licensed, a One covering it', async () => {
        front.setCountry('EG');
        await typeVoucher(remote, screen, shown);
        await remote.press('OK');
        await remote.expectFocus('licence-code/actions/0', 60_000);
        const householdId = householdKeys(await deriveHouseholdKey((await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '')).householdId;
        expect(redeems()).toEqual([403, 200]);
        await remote.press('OK');
        await answerShare(remote, false);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, kind: 'one' });
        expect((await licences(householdId)).map((l) => [l.kind, l.store, l.refundedAt, l.coveredTvIdHash])).toEqual([['one', 'voucher', null, tvIdHash]]);
      });

      await test.step('"Ask for your money back" within the 14 days: asked once, the button gone, the request kept for a person', async () => {
        const refund = (await licence(page))?.refund;
        expect(refund).toMatchObject({ state: 'open' });
        // (14 whole days after the day of the purchase; used or not, so no `usedFrom`.)
        expect(Object.keys(refund!).sort()).toEqual(['state', 'until']);
        const days = ((refund as { until: number }).until - Date.now()) / DAY;
        expect([days > 14.9, days <= 15]).toEqual([true, true]);
        await toButton(tv, 'licence-refund');
        await remote.go('OK', 'licence-sure/actions/0');
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
        expect(front.forwarded.filter((f) => f.path === '/v1/licence/refund-request' && f.method === 'POST').map((f) => f.status)).toEqual([200]);
        expect(await text(page, 'licence-refund-line')).toBe(ENGLISH['licence.refundAsked']);
        await expect(page.getByTestId('licence-refund')).toHaveCount(0);
        expect(await licence(page)).toMatchObject({ state: 'licensed', refund: { state: 'asked' } });
        expect(await asked(tvIdHash)).toEqual([{ kind: 'refund_asked', store: 'paymentwall', tvIdHash }]);
      });

      await test.step('"Make a new code" on the real routes: the TV leaves its code, whose licence stays, and is the one TV on the new code', async () => {
        const seats = () => withClient(async (client) => (await client.query<{ householdId: string }>('SELECT "householdId" FROM "Seat" WHERE "tvIdHash" = $1', [tvIdHash])).rows.map((row) => row.householdId));
        const [old] = await seats();
        await toButton(tv, 'licence-renew');
        await remote.go('OK', 'licence-sure/actions/0');
        await remote.press('OK');
        await remote.expectFocus('licence-code/actions/0', 60_000);
        const fresh = householdKeys(await deriveHouseholdKey((await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '')).householdId;
        expect(fresh).not.toBe(old);
        expect(await seats()).toEqual([fresh]);
        expect((await licences(old!)).map((l) => [l.householdId, l.kind])).toEqual([[old, 'one']]);
        expect(await licences(fresh)).toEqual([]);
        await remote.press('OK');
        await answerShare(remote, false);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await text(page, 'licence-household-line')).toBe(ENGLISH['licence.renewed']);
        expect(await licence(page)).toMatchObject({ seats: 1, household: true });
        expect((await licence(page))?.state).not.toBe('licensed');
      });
    });
  } finally {
    await phone.close();
  }
  expect(errors).toEqual([]);
});
