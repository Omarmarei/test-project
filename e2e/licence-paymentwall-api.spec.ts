import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, sha256, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { E2E_DATABASE, E2E_PAYMENTWALL_ENV, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { PAYMENTWALL_SDK_URL } from '../packages/platform-webos/src/paymentwall';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { PAYMENTWALL_ORIGIN, paymentwallRecord, servePaymentwall } from './fake-pwsmart';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { checkNow, makeCode, tvOn } from './two-tvs';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 75a2b: the LG's purchase against the real API (`next start` and `lablo_e2e`, through
 * the test front), in English and Arabic. The TV runs platform-webos's Paymentwall store
 * (`?store=paymentwall`, the dev key) against the fake SDK (e2e/fake-pwsmart.ts); the test plays
 * Paymentwall's server: its pingback, signed (version 3) with the e2e server's made-up secret,
 * names the household by the `userId` and product the TV gave the form.
 *
 * - **The real create, then Paymentwall's form:** the Buy screen's One (the first offer); the real
 *   household route makes the household (no code was kept), this TV is its payment start; the
 *   form gets `LABLO_ONE` and the household id's 32 bytes as 64 hex digits.
 * - **The wait, answered by the real server:** once paid, the TV's checks reach the real API (the
 *   page let them through), which answers `exempt` while the household has no licence (its bundled
 *   config has no locking rule). A pingback that paid less than a One's floor (US$3) is refused
 *   (400) and writes nothing: the TV still waits. The pingback that paid enough writes the
 *   household's One (no end, `store` paymentwall, the `ref`'s hash), covering the TV that started
 *   the payment, and the TV's next check ends the wait: the code the create made (it names the
 *   same household), then the page's licence with no end and thanks.
 * - **Nothing else:** no post to the purchase route (Paymentwall tells the server, not the TV);
 *   nothing fetched from Google; from Paymentwall only the SDK and its stylesheet; the code and the
 *   household key in no request the API received.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';
/** A code as the TV makes one: 26 Crockford characters. */
const CODE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
/** An address in Paymentwall's pingback range (the server checks it in production only). */
const PAYMENTWALL_ADDRESS = '216.127.71.12';

interface PgClient {
  connect(): Promise<void>;
  query<R>(text: string, values: unknown[]): Promise<{ rows: R[] }>;
  end(): Promise<void>;
}
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as { Client: new (config: { connectionString: string }) => PgClient };

interface LicenceRow {
  kind: string;
  until: Date | null;
  store: string;
  receiptHash: string;
  refundedAt: Date | null;
  coveredTvIdHash: string | null;
}

/** The licences of the household `householdId`, oldest first. */
async function licences(householdId: string): Promise<LicenceRow[]> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return (await client.query<LicenceRow>('SELECT "kind", "until", "store", "receiptHash", "refundedAt", "coveredTvIdHash" FROM "Licence" WHERE "householdId" = $1 ORDER BY "id"', [householdId])).rows;
  } finally {
    await client.end();
  }
}

/** The household's payment start (step 90b1): the TV that started it, or none. */
async function paymentStart(householdId: string): Promise<string | null> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return (await client.query<{ tvIdHash: string }>('SELECT "tvIdHash" FROM "PaymentStart" WHERE "householdId" = $1', [householdId])).rows[0]?.tvIdHash ?? null;
  } finally {
    await client.end();
  }
}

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
  const front = await startApiFront({ upstream: API, address: `10.247.${test.info().workerIndex % 250}.${fronts % 250}` });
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

/** The Buy screen's offers as shown: each product's name and price. */
async function offers(page: Page): Promise<[string, string][]> {
  const rows = page.locator('[data-testid^="licence-buy-offer-"]');
  const out: [string, string][] = [];
  for (let i = 0; i < (await rows.count()); i++) {
    const row = rows.nth(i);
    out.push([stripIsolates((await row.locator('.z-row__name').textContent()) ?? ''), stripIsolates((await row.getByTestId('licence-buy-price').textContent()) ?? '')]);
  }
  return out;
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`a One bought on Paymentwall's screens; its pingback to the real API ends the wait (${locale})`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const traffic = await servePaymentwall(page);
    const remote = new RemoteDriver(page);
    const buy = page.getByTestId('licence-buy');
    await withFront(async (front) => {
      // The TV's own rule locks every TV, and its checks can't reach the server yet: it counts its own trial.
      front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
      await page.route(CHECK, (route) => route.abort());
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=e2e-api-75a2b-${tag}-${Date.now()}&api=${encodeURIComponent(front.origin)}&locale=${locale}&store=paymentwall`);
      await settled(live);
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
      const posts = (to: string) => front.forwarded.filter((f) => f.path === to && f.method === 'POST');

      await test.step("Settings › Licence › \"Buy a licence\": Paymentwall's prices", async () => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        // (The page opens on "Buy a licence": step 96k2.)
        await remote.go('OK', 'licence/actions/0');
        expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
        // Home first, the focus on One: no code yet (RELAY step 90b3).
        await remote.go('OK', 'licence-buy/offers/1');
        expect(await offers(page)).toEqual([
          [words['licence.home'], '$24.99'],
          [words['licence.one'], '$12.99'],
        ]);
      });

      let householdId = '';
      let tvIdHash = '';
      /** This TV's own check fields, as its create sent them. */
      let tvCheck: Record<string, unknown> = {};
      let form = { productId: '', userId: '' };
      await test.step('a One: the real household route, this TV as the payment start, then the form with the household id in hex', async () => {
        await remote.expectFocus('licence-buy/offers/1');
        await remote.press('OK');
        // The box beside the pay button (legal Task 10): the real start refuses a start without its agreement.
        await agreeAndPay(remote, words['licence.agreePay'].replace('{price}', '$12.99'));
        await expect(page.locator('#pw_smart_wrapper')).toBeVisible({ timeout: 60_000 });
        await expect(buy).toHaveAttribute('data-phase', 'paying');
        expect(posts('/v1/licence/household').map((f) => f.status)).toEqual([200]);
        const made = JSON.parse(front.received.find((r) => r.path === '/v1/licence/household' && r.method === 'POST')!.body.toString('utf8')) as Record<string, unknown>;
        householdId = String(made.householdId);
        tvIdHash = tokenHash(String(made.tvId))!;
        tvCheck = { tvId: made.tvId, secret: made.secret, platform: made.platform, appVersion: made.appVersion };
        expect(householdId).toMatch(/^[A-Za-z0-9_-]{43}$/);
        // Step 90b1: the start, after the create and before the form, kept by the real server.
        expect(front.forwarded.filter((f) => f.method === 'POST').map((f) => [f.path, f.status]).filter(([to]) => to !== '/v1/licence/check')).toEqual([
          ['/v1/licence/household', 200],
          ['/v1/licence/payment', 204],
        ]);
        expect(await paymentStart(householdId)).toBe(tvIdHash);
        const forms = (await paymentwallRecord(page))?.forms ?? [];
        expect(forms).toEqual([{ productId: 'LABLO_ONE', userId: Buffer.from(householdId, 'base64url').toString('hex') }]);
        form = forms[0]!;
        expect(await licences(householdId)).toEqual([]);
      });

      // Paymentwall's server sends back the form's user id and product, and the purchase's reference.
      const paid = (revenue: string): Record<string, string> => ({
        uid: form.userId,
        goodsid: form.productId,
        slength: '',
        speriod: '',
        type: '0',
        ref: `b${tag}${String(Date.now()).slice(-9)}`,
        sign_version: '3',
        REVENUE_PAYMENT: revenue,
      });
      let checked = 0;
      await test.step('paid and closed: the checks reach the real server, which knows no licence yet', async () => {
        await remote.press('OK');
        await expect(page.locator('#pw_smart_wrapper')).toHaveAttribute('data-state', 'paid');
        await remote.press('OK');
        await expect(page.locator('#pw_smart_wrapper')).toHaveCount(0);
        await expect(buy).toHaveAttribute('data-phase', 'confirming');
        expect(await text(page, 'licence-buy-line')).toBe(words['licence.confirming']);
        await page.unroute(CHECK);
        checked = posts('/v1/licence/check').length;
        await expect.poll(() => posts('/v1/licence/check').length, { timeout: 30_000 }).toBeGreaterThan(checked);
        await expect.poll(() => licence(page).then((v) => v?.state), { timeout: 10_000 }).toBe('exempt');
        await expect(buy).toHaveAttribute('data-phase', 'confirming');
      });

      await test.step("a pingback under a One's floor (US$3): refused, nothing written; the TV still waits", async () => {
        expect(await pingback(paid('2.99'))).toEqual({ status: 400, body: JSON.stringify({ error: 'bad_request' }) });
        expect(await licences(householdId)).toEqual([]);
        const before = posts('/v1/licence/check').length;
        await expect.poll(() => posts('/v1/licence/check').length, { timeout: 30_000 }).toBeGreaterThan(before);
        expect(await licence(page)).toMatchObject({ state: 'exempt', household: true });
        await expect(buy).toHaveAttribute('data-phase', 'confirming');
      });

      let code = '';
      await test.step("the pingback that paid enough: the household's One; the TV's next check ends the wait with the code it made", async () => {
        const values = paid('12.99');
        expect(await pingback(values)).toEqual({ status: 200, body: 'OK' });
        // The TV that started the payment is the one the One covers (step 90b1).
        expect((await licences(householdId)).map((l) => [l.kind, l.until, l.store, l.receiptHash, l.refundedAt, l.coveredTvIdHash])).toEqual([['one', null, 'paymentwall', toBase64Url(sha256(utf8(values.ref!))), null, tvIdHash]]);
        await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
        code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
        expect(code).toMatch(CODE);
        expect(householdKeys(await deriveHouseholdKey(code)).householdId).toBe(householdId);
        const answered = posts('/v1/licence/check').slice(checked);
        expect(answered.map((f) => f.status)).toEqual(answered.map(() => 200));
      });

      await test.step('"Done": the page says licensed with no end, and thanks; its Buy button offers the upgrade (step 90c2)', async () => {
        await remote.press('OK');
        await answerShare(remote, false, next);
        await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
        expect(await text(page, 'licence-heading')).toBe(words['licence.one']);
        expect(await text(page, 'licence-line')).toBe(words['licence.oneLine']);
        expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
        expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-copy', 'licence-check', 'licence-close']);
        expect(await text(page, 'licence-buy')).toBe(words['licence.upgrade']);
        expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true });
        // Step 96k2: the focus follows its button. "Buy a licence" went while the wait's checks said exempt, so the
        // focus took "Show the Lablo code" at the first place and moved with it when "Upgrade to Home" came first; "Close" is last.
        await remote.expectFocus('licence/actions/1');
        expect(await text(page, 'licence-show')).toBe(words['licence.show']);
        for (let i = 2; i <= 6; i++) await remote.go(next, `licence/actions/${i}`);
        await goSettingsRow(remote, 'OK', 'licence');
      });

      await test.step("the real server's token for this TV: the One covers it, and the code holds one One", async () => {
        const answer = await fetch(`${front.origin}/v1/licence/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tvCheck) });
        expect(answer.status).toBe(200);
        const token = JSON.parse(((await answer.json()) as { doc: string }).doc) as Record<string, unknown>;
        expect(token).toMatchObject({ tvIdHash, state: 'licensed', licence: { kind: 'one' }, seats: 1, codeLicence: { kind: 'one', ones: 1 } });
      });

      // Paymentwall's pingback, not the TV, told the server; the code and the household key reached no request.
      expect(posts('/v1/licence/purchase')).toEqual([]);
      const key = await deriveHouseholdKey(code);
      for (const received of front.received) expect(leaks(received.body.toString('utf8'), [code, toBase64Url(key), toBase64Url(householdKeys(key).labelKey)]), received.path).toEqual([]);
    });
    expect(traffic.google).toEqual([]);
    expect([...new Set(traffic.paymentwall)]).toEqual([PAYMENTWALL_SDK_URL, `${PAYMENTWALL_ORIGIN}/js/pwsmart/ver/1.4/pwsmart.css`]);
    expect(errors).toEqual([]);
  });
}

const ROOT = path.resolve(import.meta.dirname, '..');

/** One voucher of `kind`, made as support makes one: `pnpm licence voucher --kind <kind> --yes` on `lablo_e2e`. */
function makeVoucher(kind: 'one' | 'home'): string {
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
 * RELAY step 90c2, the upgrade on the LG: the TV (en-US, `?store=paymentwall`) makes a Lablo code
 * on the real routes, and a One voucher typed on it (posted by the test with the TV's own keys, as
 * its create sent them) goes to the code and covers it. Its checks then reach the real server.
 */
async function coveredByOne(page: Page, front: ApiFront, tag: string): Promise<{ tv: ReturnType<typeof tvOn>; householdId: string; tvIdHash: string; redeem: (kind: 'one' | 'home') => Promise<void> }> {
  const tv = tvOn('B', page, 'en-US');
  front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
  await page.route(CHECK, (route) => route.abort());
  const live = await addXtreamAndWatch(tv.remote, { host, username: U, password: P }, `device=e2e-api-90c2-${tag}-${Date.now()}&api=${encodeURIComponent(front.origin)}&locale=en-US&store=paymentwall`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
  const householdId = householdKeys(await deriveHouseholdKey(await makeCode(tv))).householdId;
  const made = JSON.parse(front.received.find((r) => r.path === '/v1/licence/household' && r.method === 'POST')!.body.toString('utf8')) as Record<string, unknown>;
  const redeem = async (kind: 'one' | 'home'): Promise<void> => {
    const body = { tvId: made.tvId, secret: made.secret, platform: made.platform, appVersion: made.appVersion, code: makeVoucher(kind) };
    const answer = await fetch(`${front.origin}/v1/licence/redeem`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect(answer.status, kind).toBe(200);
  };
  await redeem('one');
  await page.unroute(CHECK);
  expect(await checkNow(page)).toMatchObject({ state: 'licensed', ends: null, kind: 'one', household: true, code: { kind: 'one', ones: 1 } });
  return { tv, householdId, tvIdHash: tokenHash(String(made.tvId))!, redeem };
}

/**
 * From "Your TVs" (where "Make a Lablo code" leaves the focus; the third button once the One's check
 * puts "Upgrade to Home" first, step 96k2) back to the first: "Upgrade to Home".
 */
async function toUpgrade(tv: ReturnType<typeof tvOn>): Promise<void> {
  await tv.remote.expectFocus('licence/actions/2');
  expect(await text(tv.page, 'licence-tvs')).toBe(ENGLISH['licence.tvs']);
  await tv.remote.go('LEFT', 'licence/actions/1');
  await tv.remote.go('LEFT', 'licence/actions/0');
  expect(await text(tv.page, 'licence-buy')).toBe(ENGLISH['licence.upgrade']);
  await tv.remote.go('OK', 'licence-buy/offers/0');
  expect(await offers(tv.page)).toEqual([[ENGLISH['licence.upgrade'], '$12.00']]);
}

test("the upgrade on Paymentwall (step 90c2): a TV its One covers buys it; the start names it; it waits past its own One until the pingback makes the code's Home (en-US)", async ({ page }) => {
  test.setTimeout(300_000);
  const traffic = await servePaymentwall(page);
  const buy = page.getByTestId('licence-buy');
  await withFront(async (front) => {
    const { tv, householdId, tvIdHash } = await coveredByOne(page, front, 'pw');
    const posts = (to: string) => front.forwarded.filter((f) => f.path === to && f.method === 'POST');
    let form = { productId: '', userId: '' };

    await test.step('"Upgrade to Home": the upgrade alone; the start names it (204); the form sells it', async () => {
      await toUpgrade(tv);
      await page.screenshot({ path: path.join(ROOT, 'artifacts/screenshots/licence-upgrade-en-paymentwall.png') });
      await tv.remote.press('OK');
      await agreeAndPay(tv.remote, ENGLISH['licence.agreePay'].replace('{price}', '$12.00'));
      await expect(page.locator('#pw_smart_wrapper')).toBeVisible({ timeout: 60_000 });
      const starts = front.received.filter((r) => r.path === '/v1/licence/payment' && r.method === 'POST').map((r) => JSON.parse(r.body.toString('utf8')) as Record<string, unknown>);
      expect(starts.map((s) => [s.householdId, s.product])).toEqual([[householdId, 'upgrade']]);
      // The box's agreement goes with the start (Task 10).
      expect(starts.map((s) => (s.agreed as Record<string, unknown> | undefined)?.version)).toEqual([TERMS_VERSION]);
      expect(posts('/v1/licence/payment').map((f) => f.status)).toEqual([204]);
      expect(await paymentStart(householdId)).toBe(tvIdHash);
      const forms = (await paymentwallRecord(page))?.forms ?? [];
      expect(forms).toEqual([{ productId: 'LABLO_HOME_UPGRADE', userId: Buffer.from(householdId, 'base64url').toString('hex') }]);
      form = forms[0]!;
    });

    await test.step('paid and closed: its checks still say its own One, so it waits', async () => {
      await tv.remote.press('OK');
      await expect(page.locator('#pw_smart_wrapper')).toHaveAttribute('data-state', 'paid');
      await tv.remote.press('OK');
      await expect(page.locator('#pw_smart_wrapper')).toHaveCount(0);
      await expect(buy).toHaveAttribute('data-phase', 'confirming');
      const before = posts('/v1/licence/check').length;
      await expect.poll(() => posts('/v1/licence/check').length, { timeout: 30_000 }).toBeGreaterThan(before);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, kind: 'one', code: { kind: 'one', ones: 1 } });
      await expect(buy).toHaveAttribute('data-phase', 'confirming');
    });

    await test.step("the upgrade's pingback: the code holds a Home; the next check ends the wait, with the thanks", async () => {
      const ref = `u${String(Date.now()).slice(-9)}`;
      expect(await pingback({ uid: form.userId, goodsid: form.productId, slength: '', speriod: '', type: '0', ref, sign_version: '3', REVENUE_PAYMENT: '12.00' })).toEqual({ status: 200, body: 'OK' });
      expect((await licences(householdId)).map((l) => l.kind)).toEqual(['one', 'upgrade']);
      await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
      expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.home']);
      expect(await text(page, 'licence-bought-line')).toBe(ENGLISH['licence.thanks']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-copy', 'licence-check', 'licence-close']);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, kind: 'home', code: { kind: 'home' } });
    });
    expect(posts('/v1/licence/purchase')).toEqual([]);
    expect(tv.errors).toEqual([]);
  });
  expect(traffic.google).toEqual([]);
});

test('the upgrade refused at its start (step 90c2): the code holds a Home by then; the real start answers 409, no form opens, the Licence page says Home (en-US)', async ({ page }) => {
  test.setTimeout(300_000);
  await servePaymentwall(page);
  await withFront(async (front) => {
    const { tv, householdId, redeem } = await coveredByOne(page, front, 'pw409');
    // The TV hears nothing more until it buys: a Home voucher (another TV's, as far as it knows) makes the code's Home.
    await page.route(CHECK, (route) => route.abort());
    await redeem('home');
    expect((await licences(householdId)).map((l) => l.kind)).toEqual(['one', 'home']);
    await toUpgrade(tv);
    await tv.remote.press('OK');
    await agreeAndPay(tv.remote);
    await expect.poll(() => front.forwarded.filter((f) => f.path === '/v1/licence/payment' && f.method === 'POST').map((f) => f.status), { timeout: 60_000 }).toEqual([409]);
    const starts = front.received.filter((r) => r.path === '/v1/licence/payment' && r.method === 'POST').map((r) => (JSON.parse(r.body.toString('utf8')) as Record<string, unknown>).product);
    expect(starts).toEqual(['upgrade']);
    await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
    expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.home']);
    await expect(page.getByTestId('licence-bought-line')).toHaveCount(0);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
    expect((await paymentwallRecord(page))?.forms ?? []).toEqual([]);
    expect(await licence(page)).toMatchObject({ state: 'licensed', kind: 'home', code: { kind: 'home' } });
    expect(tv.errors).toEqual([]);
  });
});
