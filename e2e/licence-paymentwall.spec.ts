import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { PAYMENTWALL_SDK_URL } from '../packages/platform-webos/src/paymentwall';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_PAYMENT_PATH, LICENCE_PURCHASE_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import { DEV_PAYMENTWALL_KEY } from '../tv-defines.config';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { PAYMENTWALL_ORIGIN, paymentwallRecord, paymentwallStyles, servePaymentwall } from './fake-pwsmart';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { misfits, misfitsSaying } from './text-fit';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 75a2: LG's store, Paymentwall's own TV screens, on the desktop: `?store=paymentwall`
 * wires platform-webos's Paymentwall store (the dev key) in place of the fake store, against a
 * fake SDK served for Paymentwall's address (e2e/fake-pwsmart.ts) and the e2e config server's
 * stand-in, whose `licensed()` plays Paymentwall's pingback (the server's licence for the
 * household).
 *
 * - **A Home bought on Paymentwall's screens** (en and ar): the Buy screen with Paymentwall's
 *   prices, a One then a Home (in Arabic, the line that its screens are in English); a create,
 *   then its form, opened with the household id's 64 hex digits; while it is open the app's
 *   navigator takes no key;
 *   paid and closed: "Confirming your payment…" and plain checks until the pingback's licence
 *   shows: the code it made, the thanks. Nothing posted to the purchase route; Google Analytics
 *   off (nothing fetched from it); Paymentwall's stylesheet off once its form is closed.
 * - **The viewer leaving, then a One whose licence comes late** (en): Back in its form, quietly
 *   back on the offer; a One paid for, 12 checks with no licence, "Check again" after the
 *   pingback: the thanks.
 * - **The payment start refused** (en and ar): a country where Lablo isn't offered, then a server
 *   that can't answer: its form never opens, the line says nothing was paid and why; the server's
 *   yes opens it.
 * - **The lines fit** at both text sizes (`misfits`), in en and ar.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** A code as the TV makes one: 26 Crockford characters. */
const CODE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

let app: MockServer;
let host: string;
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  config.licence.next = null;
  config.licence.household = null;
  config.licence.purchase = null;
  config.licence.redeem = null;
  config.licence.payment = null;
  config.licence.households.clear();
  config.licence.vouchers.clear();
  config.licence.tvLicences.clear();
  config.licence.receipts.clear();
  // (Tests in one worker share the stand-in: each reads its own requests.)
  config.licence.requests.length = 0;
});

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));
const checks = (): number => config.licence.requests.filter((r) => r.path === LICENCE_CHECK_PATH).length;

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

/** The app on Paymentwall's store, on the live list, its trial known; `more` ends the address. */
async function onPaymentwall(page: Page, remote: RemoteDriver, locale: string, more = ''): Promise<void> {
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}&store=paymentwall${more}`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
}

/** Settings › Licence › "Buy a licence" (the page opens on it: step 96k2), the focus on One (Home first, no code: step 90b3). */
async function openBuy(page: Page, remote: RemoteDriver, next: 'LEFT' | 'RIGHT'): Promise<void> {
  await openSettings(remote, next);
  await toSettingsRow(remote, 'licence');
  await remote.go('OK', 'licence/actions/0');
  await remote.go('OK', 'licence-buy/offers/1');
}

/** OK on the focused offer, then on its box's "I agree and pay" (legal Task 10): the create, then Paymentwall's form open. */
async function toForm(page: Page, remote: RemoteDriver): Promise<void> {
  await remote.press('OK');
  await agreeAndPay(remote);
  await expect(page.locator('#pw_smart_wrapper')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'paying');
}

/** The household the create made (the stand-in's only one). */
function household(): string {
  const ids = [...config.licence.households.keys()];
  expect(ids).toHaveLength(1);
  return ids[0]!;
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`buys a Home on Paymentwall's screens; the pingback's licence ends the wait: the code it made, the thanks (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const traffic = await servePaymentwall(page);
    const remote = new RemoteDriver(page);
    await onPaymentwall(page, remote, locale);
    const buy = page.getByTestId('licence-buy');

    await test.step("the Buy screen: Paymentwall's prices; in Arabic, that its screens are in English", async () => {
      await openBuy(page, remote, next);
      expect(await offers(page)).toEqual([
        [words['licence.home'], '$24.99'],
        [words['licence.one'], '$12.99'],
      ]);
      if (tag === 'ar') expect(await text(page, 'licence-buy-english')).toBe(AR['licence.paymentEnglish']);
      else await expect(page.getByTestId('licence-buy-english')).toHaveCount(0);
      // (No store country known here.)
      expect(await text(page, 'licence-buy-refund')).toBe(words['licence.refundUnknown']);
      expect(await paymentwallRecord(page)).toMatchObject({ inits: [{ key: DEV_PAYMENTWALL_KEY, brand: 'lgtv', lang: 'en', containerId: 'lablo-paymentwall', ga: false }] });
      // Its stylesheet came with it: off until its form opens.
      expect(await paymentwallStyles(page)).toEqual({ disabled: [true], shown: false });
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `licence-paymentwall-${tag}-offers.png`) });
    });

    await test.step('a Home: a create, then its form with the household id in hex; every key is the form\'s', async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      await remote.go('UP', 'licence-buy/offers/0');
      await toForm(page, remote);
      const id = household();
      expect((await paymentwallRecord(page))?.forms).toEqual([{ productId: 'LABLO_HOME', userId: Buffer.from(id, 'base64url').toString('hex') }]);
      expect(await text(page, 'licence-buy-line')).toBe(words['licence.paying']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual([]);
      expect(await paymentwallStyles(page)).toEqual({ disabled: [false], shown: true });
      const held = await focus(page);
      for (const key of ['DOWN', 'UP', next] as const) await remote.press(key);
      expect(await focus(page)).toBe(held);
      await page.screenshot({ path: path.join(SHOTS, `licence-paymentwall-${tag}-paying.png`) });
    });

    await test.step('paid and closed: "Confirming your payment…", plain checks; the pingback\'s licence: the code it made', async () => {
      const before = checks();
      await remote.press('OK');
      await expect(page.locator('#pw_smart_wrapper')).toHaveAttribute('data-state', 'paid');
      await remote.press('OK');
      await expect(page.locator('#pw_smart_wrapper')).toHaveCount(0);
      await expect(buy).toHaveAttribute('data-phase', 'confirming');
      expect(await text(page, 'licence-buy-line')).toBe(words['licence.confirming']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-close']);
      expect(await paymentwallStyles(page)).toEqual({ disabled: [true], shown: false });
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `licence-paymentwall-${tag}-confirming.png`) });
      // Two checks with no licence (5 s apart), then Paymentwall's pingback.
      await expect.poll(checks, { timeout: 30_000 }).toBeGreaterThanOrEqual(before + 2);
      await expect(buy).toHaveAttribute('data-phase', 'confirming');
      config.licence.licensed(household(), { kind: 'home' });
      await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
      expect((await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '').toMatch(CODE);
    });

    await test.step('"Done": the page says licensed with no end, and thanks', async () => {
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await text(page, 'licence-heading')).toBe(words['licence.home']);
      expect(await text(page, 'licence-line')).toBe(words['licence.homeLine']);
      expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true });
      await goSettingsRow(remote, 'BACK', 'licence');
    });

    // Paymentwall's pingback, not the TV, tells the server; nothing reached Google; only the SDK and its stylesheet were asked for.
    expect(config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
    expect(config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH).map((r) => r.status)).toEqual([200]);
    expect(traffic.google).toEqual([]);
    // (Chromium fetches a stylesheet again when it is turned back on.)
    expect([...new Set(traffic.paymentwall)]).toEqual([PAYMENTWALL_SDK_URL, `${PAYMENTWALL_ORIGIN}/js/pwsmart/ver/1.4/pwsmart.css`]);
    expect(errors).toEqual([]);
  });

  test(`the payment start refused: no form, nothing paid, and why; the server's yes opens the form (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await servePaymentwall(page);
    const remote = new RemoteDriver(page);
    await onPaymentwall(page, remote, locale, '&store-country=EG');
    await openBuy(page, remote, next);
    // (Paymentwall's shelf names no country: the refund is the one of the TV's own store.)
    expect(await text(page, 'licence-buy-refund')).toBe(words['licence.refundEgypt']);
    const buy = page.getByTestId('licence-buy');
    const starts = (): number[] => config.licence.requests.filter((r) => r.path === LICENCE_PAYMENT_PATH).map((r) => r.status);
    config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };

    for (const [answer, notice, line] of [
      [{ status: 403, error: 'not_offered' }, 'not-offered', words['licence.buyNotOffered']],
      [{ status: 503, error: 'down' }, 'no-answer', words['licence.buyNoAnswer']],
    ] as const) {
      await test.step(`${answer.status}: ${notice}`, async () => {
        config.licence.payment = answer;
        const before = starts().length;
        await remote.press('OK');
        await agreeAndPay(remote, words['licence.agreePay'].replace('{price}', '$12.99'));
        await expect(buy).toHaveAttribute('data-notice', notice, { timeout: 30_000 });
        await expect(buy).toHaveAttribute('data-phase', 'ready');
        expect(starts().slice(before)).toEqual([answer.status]);
        expect(await text(page, 'licence-buy-notice')).toBe(line);
        await remote.expectFocus('licence-buy/offers/1');
        await expect(page.locator('#pw_smart_wrapper')).toHaveCount(0);
        expect((await paymentwallRecord(page))?.forms).toEqual([]);
        // The line in each language of this direction, then every country's refund under it.
        const catalogs: readonly Readonly<Record<string, string>>[] = tag === 'ar' ? [AR] : [ENGLISH, FR, ES];
        const refunds = ['Egypt', 'Qatar', 'SaudiArabia', 'None', 'Unknown'].map((name) => `licence.refund${name}`);
        // (The setting's own attribute: these screens' lines are sized by it alone.)
        for (const large of [false, true]) {
          await page.evaluate((on) => document.documentElement.setAttribute('data-large-text', on ? 'on' : 'off'), large);
          expect(await misfitsSaying(page, 'licence-buy-notice', catalogs.map((c) => c[notice === 'not-offered' ? 'licence.buyNotOffered' : 'licence.buyNoAnswer']!))).toEqual([]);
          expect(await misfitsSaying(page, 'licence-buy-refund', catalogs.flatMap((c) => refunds.map((key) => c[key]!)))).toEqual([]);
        }
        await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
        await page.screenshot({ path: path.join(SHOTS, `licence-paymentwall-${tag}-${notice}.png`) });
      });
    }

    await test.step('the next start gets its yes: the form opens, the line gone', async () => {
      config.licence.payment = null;
      await toForm(page, remote);
      await expect(buy).toHaveAttribute('data-notice', '');
      expect((await paymentwallRecord(page))?.forms.map((f) => f.productId)).toEqual(['LABLO_ONE']);
    });
    expect(config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
    // (The two refusals, as the browser logs them.)
    expect(errors.filter((e) => !/status of (403|503)/.test(e))).toEqual([]);
  });

  test(`the wait's lines fit with Larger text (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await servePaymentwall(page);
    const remote = new RemoteDriver(page);
    await onPaymentwall(page, remote, locale);
    // (The setting's own attribute: these screens' lines are sized by it alone.)
    await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));
    await openBuy(page, remote, next);
    expect(await misfits(page)).toEqual([]);
    config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    await toForm(page, remote);
    // (Its form drawn aside, the line under it.)
    expect(await misfits(page)).toEqual([]);
    await remote.press('OK');
    await remote.press('OK');
    await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'confirming');
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `licence-paymentwall-${tag}-large-confirming.png`) });
    // The late line and its buttons ("Check again", Close) in the confirming screen's place: the longest line.
    await page.evaluate(
      ([line, again]) => {
        document.querySelector('[data-testid=licence-buy-line]')!.textContent = line!;
        document.querySelector('[data-testid=licence-buy-close]')!.insertAdjacentHTML('beforebegin', document.querySelector('[data-testid=licence-buy-close]')!.outerHTML.replace('licence-buy-close', 'licence-buy-again'));
        document.querySelector('[data-testid=licence-buy-again] .z-button__label')!.textContent = again!;
      },
      [words['licence.late'], words['licence.checkAgain']],
    );
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `licence-paymentwall-${tag}-large-late.png`) });
    expect(errors).toEqual([]);
  });
}

test('the viewer leaves Paymentwall\'s form; a One whose licence comes late: "Check again" (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const traffic = await servePaymentwall(page);
  const remote = new RemoteDriver(page);
  await onPaymentwall(page, remote, 'en-US');
  const buy = page.getByTestId('licence-buy');
  await openBuy(page, remote, 'RIGHT');
  config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };

  await test.step('Back in its form: quietly back on the offer, no check', async () => {
    const before = checks();
    await toForm(page, remote);
    await remote.press('BACK');
    await expect(buy).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
    await expect(buy).toHaveAttribute('data-notice', '');
    await remote.expectFocus('licence-buy/offers/1');
    expect(await paymentwallStyles(page)).toEqual({ disabled: [true], shown: false });
    expect(checks()).toBe(before);
  });

  await test.step('a One paid for: 12 checks with no licence, then "Check again"', async () => {
    const before = checks();
    await toForm(page, remote);
    expect((await paymentwallRecord(page))?.forms.map((f) => f.productId)).toEqual(['LABLO_ONE', 'LABLO_ONE']);
    await remote.press('OK');
    await remote.press('OK');
    await expect(buy).toHaveAttribute('data-phase', 'confirming');
    await expect(buy).toHaveAttribute('data-phase', 'late', { timeout: 120_000 });
    // (12 of the Buy screen's; the licence worker's own may come between.)
    expect(checks() - before).toBeGreaterThanOrEqual(12);
    expect(await text(page, 'licence-buy-line')).toBe(ENGLISH['licence.late']);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-again', 'licence-buy-close']);
    await remote.expectFocus('licence-buy/actions/0');
    expect(await misfits(page)).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, 'licence-paymentwall-en-late.png') });
  });

  await test.step('the pingback\'s One, then "Check again": the Buy screen closes (the first try made the code), the thanks', async () => {
    config.licence.licensed(household(), { kind: 'one' });
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
    expect(await text(page, 'licence-bought-line')).toBe(ENGLISH['licence.thanks']);
    // A One has no end: its own heading (step 90b3).
    expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true, kind: 'one' });
    expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.one']);
  });

  expect(config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
  expect(traffic.google).toEqual([]);
  expect(errors).toEqual([]);
});
