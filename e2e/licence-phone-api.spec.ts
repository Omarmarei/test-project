import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, toBase64Url, tokenHash } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { t as phoneSay } from '../apps/web/src/phone/catalog';
import { E2E_DATABASE, E2E_PAYMENTWALL_ENV, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence, webEveryTv } from '../tools/engines/src/licence-stand-in';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { checkNow, makeCode, tvOn } from './two-tvs';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 78w4b2b: "Buy on your phone" against the real API (`next start` and `lablo_e2e`,
 * through the test front), the QR's link opened on a phone. The front serves the TV a config that
 * locks every TV and turns the website's QR on (`webEveryTv`: the dev rule lives in the tests'
 * own signed configs); the real server's bundled config has neither. The test plays Paymentwall:
 * its widget is stood in for on the phone, and its pingback (type 0, signed version 3 with the
 * e2e server's made-up secret) names the household by the widget's `uid`.
 *
 * - **The TV:** Settings › Licence › "Buy a licence" › "Buy on your phone": the real household
 *   route makes the household, then the QR screen shows the website's page for it on the API's
 *   origin (`/buy?h=<household>&lang=<the TV's language>`; no `&m=` since Q6, step 90b4b).
 * - **The phone** (a Pixel 7) opens that link: the household's offers in the TV's language, and no
 *   reminders box; an offer's order goes to Paymentwall's widget with the household id's 64 hex
 *   digits as `uid`.
 * - **The payment:** the pingback for the household, its licence covering the TV that showed the
 *   QR; the TV's next check (one every 10 s) is licensed: the QR screen goes by itself, the code
 *   the create made, the page's licence with no end and thanks; the real server's token for the TV
 *   says the product covers it. Back from the widget, the phone's page thanks too.
 * - **Nothing else:** no post to the purchase route; the code and the household key in no request
 *   the API received.
 *
 * In English a Home, in Arabic a One.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';
/** A code as the TV makes one: 26 Crockford characters. */
const CODE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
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

/** One query on `lablo_e2e`, the database the real API runs on. */
async function rows<R>(text: string, values: unknown[]): Promise<R[]> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return (await client.query<R>(text, values)).rows;
  } finally {
    await client.end();
  }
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
  const front = await startApiFront({ upstream: API, address: `10.243.${test.info().workerIndex % 250}.${fronts % 250}` });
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

for (const { locale, tag, product, goodsid } of [
  { locale: 'en-US', tag: 'en', product: 'home', goodsid: 'LABLO_HOME' },
  { locale: 'ar-SA', tag: 'ar', product: 'one', goodsid: 'LABLO_ONE' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`the QR's link opened on a phone: the household's page, Paymentwall's pingback, and the TV unlocks by itself (${locale}, ${product})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    try {
      await withFront(async (front) => {
        // Every TV locked and the QR on; the checks can't reach the server yet, so the TV counts its own trial.
        front.serve(devSignedAnswer(doc({ licence: { ...lockingLicence(42, Date.now() - DAY), web: webEveryTv(true) } })));
        await page.route(CHECK, (route) => route.abort());
        const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=e2e-api-78w4b2b-${tag}-${Date.now()}&api=${encodeURIComponent(front.origin)}&locale=${locale}`);
        await settled(live);
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
        const posts = (to: string) => front.forwarded.filter((f) => f.path === to && f.method === 'POST');

        let householdId = '';
        let tvIdHash = '';
        /** This TV's own check fields, as its create sent them. */
        let tvCheck: Record<string, unknown> = {};
        let link = '';
        await test.step('"Buy on your phone": the real household route, this TV as the payment start, then the QR of the household\'s page on the API\'s origin', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'licence');
          // (The page opens on "Buy a licence": step 96k2.)
          await remote.go('OK', 'licence/actions/0');
          expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
          // Home first, the focus on One: no code yet (step 90b3).
          await remote.go('OK', 'licence-buy/offers/1');
          expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-phone', 'licence-buy-voucher', 'licence-buy-close']);
          await remote.go('DOWN', 'licence-buy/actions/0');
          await remote.press('OK');
          // The box beside the pay button (legal Task 10): the real start refuses a start without its agreement.
          await agreeAndPay(remote, words['licence.agreePhone']);
          await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-phone/actions/0');
          expect(posts('/v1/licence/household').map((f) => f.status)).toEqual([200]);
          const made = JSON.parse(front.received.find((r) => r.path === '/v1/licence/household' && r.method === 'POST')!.body.toString('utf8')) as Record<string, unknown>;
          householdId = String(made.householdId);
          tvIdHash = tokenHash(String(made.tvId))!;
          tvCheck = { tvId: made.tvId, secret: made.secret, platform: made.platform, appVersion: made.appVersion };
          expect(householdId).toMatch(/^[A-Za-z0-9_-]{43}$/);
          // Step 90b1: the payment start after the create and before the QR (the QR names no TV), kept by the real server.
          expect(front.forwarded.filter((f) => f.method === 'POST' && f.path !== '/v1/licence/check').map((f) => [f.path, f.status])).toEqual([
            ['/v1/licence/household', 200],
            ['/v1/licence/payment', 204],
          ]);
          expect(await rows<{ tvIdHash: string }>('SELECT "tvIdHash" FROM "PaymentStart" WHERE "householdId" = $1', [householdId])).toEqual([{ tvIdHash }]);
          // The QR: the household's page alone (no mail link since Q6, step 90b4b).
          link = (await page.getByTestId('licence-phone').getAttribute('data-link')) ?? '';
          expect(link).toBe(`${front.origin}/buy?h=${householdId}&lang=${tag}`);
          expect(await text(page, 'licence-phone-address')).toBe(`${front.origin.replace(/^http:\/\//, '')}/buy`);
          // The checks reach the real server from now on (it knows no licence for the household yet).
          await page.unroute(CHECK);
        });

        const tab = await phone.newPage();
        const widgets: URL[] = [];
        await tab.route(
          (url) => url.origin === PAYMENTWALL,
          async (route) => {
            widgets.push(new URL(route.request().url()));
            await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Paymentwall</title><p>Paymentwall stand-in</p>' });
          },
        );
        let back = '';
        let amount = '';
        await test.step("the phone opens the link: the household's offers in the TV's language; the offer's widget for the household", async () => {
          await tab.goto(link);
          const root = tab.getByTestId('buy');
          await expect(root).toHaveAttribute('data-view', 'offers');
          await expect(tab.getByTestId('buy-title')).toHaveText(phoneSay(tag, 'buy.tvTitle'));
          // No reminders box any more (Q6, step 90b4b).
          await expect(tab.getByTestId('buy-remind')).toHaveCount(0);
          await tab.getByTestId(`buy-${product}`).click();
          await tab.waitForURL((url) => url.origin === PAYMENTWALL);
          expect(widgets).toHaveLength(1);
          const params = widgets[0]!.searchParams;
          expect([params.get('uid'), params.get('ag_external_id'), params.get('lang')]).toEqual([Buffer.from(householdId, 'base64url').toString('hex'), goodsid, tag]);
          amount = params.get('amount') ?? '';
          expect(amount).toMatch(/^\d+\.\d\d$/);
          const success = new URL(params.get('success_url')!);
          back = `${success.pathname}${success.search}`;
          expect(back).toBe(`/buy?h=${householdId}&paid=1&lang=${tag}`);
        });

        let code = '';
        await test.step("Paymentwall's pingback for the household: the TV's next check is licensed; the QR screen goes by itself, the code its create made", async () => {
          const paid = await pingback({
            uid: widgets[0]!.searchParams.get('uid')!,
            goodsid,
            slength: '',
            speriod: '',
            type: '0',
            ref: `q${tag}${String(Date.now()).slice(-9)}`,
            sign_version: '3',
            REVENUE_PAYMENT: amount,
          });
          expect(paid).toEqual({ status: 200, body: 'OK' });
          // The TV that showed the QR is the one the licence names (step 90b1): a One covers it.
          expect(await rows<{ kind: string; coveredTvIdHash: string | null }>('SELECT "kind", "coveredTvIdHash" FROM "Licence" WHERE "householdId" = $1', [householdId])).toEqual([{ kind: product, coveredTvIdHash: tvIdHash }]);
          await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
          await expect(page.getByTestId('licence-phone')).toHaveCount(0);
          code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
          expect(code).toMatch(CODE);
          expect(householdKeys(await deriveHouseholdKey(code)).householdId).toBe(householdId);
        });

        await test.step('"Done": the page thanks; the TV licensed with no end, as the real server\'s token says', async () => {
          await remote.press('OK');
          await answerShare(remote, false, next);
          await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
          expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
          expect(await text(page, 'licence-heading')).toBe(words[product === 'one' ? 'licence.one' : 'licence.home']);
          expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true, kind: product });
          await goSettingsRow(remote, 'BACK', 'licence');
          // The real server's token for this TV: the product covers it, and the code holds it.
          const answer = await fetch(`${front.origin}/v1/licence/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tvCheck) });
          expect(answer.status).toBe(200);
          const token = JSON.parse(((await answer.json()) as { doc: string }).doc) as Record<string, unknown>;
          expect(token).toMatchObject({ tvIdHash, state: 'licensed', licence: { kind: product }, seats: 1, codeLicence: product === 'one' ? { kind: 'one', ones: 1 } : { kind: 'home' } });
        });

        await test.step("back from the widget: the phone's page thanks", async () => {
          await tab.goto(new URL(back, link).toString());
          await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'tvPaid');
          await expect(tab.getByTestId('buy-title')).toHaveText(phoneSay(tag, 'buy.tvPaidTitle'));
        });

        // The website's payment told the server, not the TV; the code and the household key reached no request.
        expect(posts('/v1/licence/purchase')).toEqual([]);
        const key = await deriveHouseholdKey(code);
        for (const received of front.received) expect(leaks(received.body.toString('utf8'), [code, toBase64Url(key), toBase64Url(householdKeys(key).labelKey)]), received.path).toEqual([]);
      });
    } finally {
      await phone.close();
    }
    expect(errors).toEqual([]);
  });
}

const ROOT = path.resolve(import.meta.dirname, '..');

/** One voucher of `kind`, made as support makes one: `pnpm licence voucher --kind <kind> --yes` on `lablo_e2e`. */
function makeVoucher(kind: 'one'): string {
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

/**
 * RELAY step 90c2: "Buy on your phone" from a TV a One covers. The TV makes a Lablo code on the real
 * routes and a One voucher typed on it (posted by the test with its own keys) covers it. Its QR's
 * page offers the upgrade in Home's place; while the code holds only that One, the TV's checks say
 * it is licensed already and the QR stays; the upgrade's pingback makes the code's Home, and the
 * TV's next check ends the wait with the thanks.
 */
test('the QR from a TV its One covers: the phone buys the upgrade; the TV waits past its own One until the code holds a Home (en-US)', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const tv = tvOn('B', page, 'en-US');
  const phone = await browser.newContext({ ...devices['Pixel 7'] });
  try {
    await withFront(async (front) => {
      front.serve(devSignedAnswer(doc({ licence: { ...lockingLicence(42, Date.now() - DAY), web: webEveryTv(true) } })));
      await page.route(CHECK, (route) => route.abort());
      const live = await addXtreamAndWatch(tv.remote, { host, username: U, password: P }, `device=e2e-api-90c2-qr-${Date.now()}&api=${encodeURIComponent(front.origin)}&locale=en-US`);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
      const householdId = householdKeys(await deriveHouseholdKey(await makeCode(tv))).householdId;
      const made = JSON.parse(front.received.find((r) => r.path === '/v1/licence/household' && r.method === 'POST')!.body.toString('utf8')) as Record<string, unknown>;
      const posts = (to: string) => front.forwarded.filter((f) => f.path === to && f.method === 'POST');

      await test.step('a One voucher typed on this TV covers it; "Upgrade to Home", then "Buy on your phone": the QR', async () => {
        const body = { tvId: made.tvId, secret: made.secret, platform: made.platform, appVersion: made.appVersion, code: makeVoucher('one') };
        const redeemed = await fetch(`${front.origin}/v1/licence/redeem`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        expect(redeemed.status).toBe(200);
        await page.unroute(CHECK);
        expect(await checkNow(page)).toMatchObject({ state: 'licensed', ends: null, kind: 'one', code: { kind: 'one', ones: 1 } });
        // The focus on "Your TVs", where the make left it, the third button now that "Upgrade to Home" is first (step 96k2).
        await tv.remote.expectFocus('licence/actions/2');
        await tv.remote.go('LEFT', 'licence/actions/1');
        await tv.remote.go('LEFT', 'licence/actions/0');
        expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.upgrade']);
        await tv.remote.go('OK', 'licence-buy/offers/0');
        expect(await text(page, 'licence-buy-offer-0')).toContain(ENGLISH['licence.upgrade']);
        await tv.remote.go('DOWN', 'licence-buy/actions/0');
        await tv.remote.press('OK');
        await agreeAndPay(tv.remote, ENGLISH['licence.agreePhone']);
        await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-phone/actions/0');
        // The QR's start names no product: the phone picks (step 90c2).
        const starts = front.received.filter((r) => r.path === '/v1/licence/payment' && r.method === 'POST').map((r) => JSON.parse(r.body.toString('utf8')) as Record<string, unknown>);
        expect(starts.map((s) => [s.householdId, s.product])).toEqual([[householdId, undefined]]);
      });

      const link = (await page.getByTestId('licence-phone').getAttribute('data-link')) ?? '';
      expect(link).toBe(`${front.origin}/buy?h=${householdId}&lang=en`);
      const tab = await phone.newPage();
      const widgets: URL[] = [];
      await tab.route(
        (url) => url.origin === PAYMENTWALL,
        async (route) => {
          widgets.push(new URL(route.request().url()));
          await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Paymentwall</title><p>Paymentwall stand-in</p>' });
        },
      );
      await test.step("the phone: the upgrade in Home's place, then One; the upgrade's widget for the household", async () => {
        await tab.goto(link);
        await expect(tab.getByTestId('buy')).toHaveAttribute('data-view', 'offers');
        await expect(tab.getByTestId('buy-offer-upgrade')).toContainText(phoneSay('en', 'buy.upgrade'));
        await expect(tab.getByTestId('buy-home')).toHaveCount(0);
        await tab.getByTestId('buy-upgrade').click();
        await tab.waitForURL((url) => url.origin === PAYMENTWALL);
        expect([widgets[0]!.searchParams.get('uid'), widgets[0]!.searchParams.get('ag_external_id')]).toEqual([Buffer.from(householdId, 'base64url').toString('hex'), 'LABLO_HOME_UPGRADE']);
      });

      await test.step('before the pingback: its checks say its own One, and the QR stays', async () => {
        const before = posts('/v1/licence/check').length;
        await expect.poll(() => posts('/v1/licence/check').length, { timeout: 30_000 }).toBeGreaterThan(before);
        expect(await licence(page)).toMatchObject({ state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } });
        expect(await focus(page)).toBe('licence-phone/actions/0');
      });

      await test.step("the upgrade's pingback: the code holds a Home; the QR goes by itself, the page thanks", async () => {
        const params = widgets[0]!.searchParams;
        const paid = await pingback({ uid: params.get('uid')!, goodsid: 'LABLO_HOME_UPGRADE', slength: '', speriod: '', type: '0', ref: `qu${String(Date.now()).slice(-9)}`, sign_version: '3', REVENUE_PAYMENT: params.get('amount') ?? '' });
        expect(paid).toEqual({ status: 200, body: 'OK' });
        expect((await rows<{ kind: string }>('SELECT "kind" FROM "Licence" WHERE "householdId" = $1 ORDER BY "id"', [householdId])).map((r) => r.kind)).toEqual(['one', 'upgrade']);
        await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
        await expect(page.getByTestId('licence-phone')).toHaveCount(0);
        expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.home']);
        expect(await text(page, 'licence-bought-line')).toBe(ENGLISH['licence.thanks']);
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, kind: 'home', code: { kind: 'home' } });
        expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-copy', 'licence-check', 'licence-close']);
      });
      expect(posts('/v1/licence/purchase')).toEqual([]);
    });
  } finally {
    await phone.close();
  }
  expect(tv.errors).toEqual([]);
});
