import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, toBase64Url } from '@lablo/crypto';
import { LEGAL_CONTACT } from '@lablo/protocol/legal-common';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { FAKE_STORE_PRICES } from '../packages/platform-browser/src/fake-store';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_HOUSEHOLD_PATH, LICENCE_PURCHASE_PATH, LICENCE_REDEEM_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 74a3: the Buy screen and "I have a voucher", in English and Arabic, against the e2e
 * config server (a config whose rule locks every TV; the checks answer 503 until a test says, so
 * the TV counts its own trial), the stand-in's household, purchase and voucher routes, and the
 * browser's fake store (`?store=`, platform-browser's fake-store.ts).
 *
 * - **A purchase from Settings › Licence:** "Buy a licence" before "Close"; the Buy screen: what a
 *   licence is for, the refund, the two offers (a One, then a Home) at the store's price text. A
 *   Home: a create, the fake store's receipt, then the purchase, which the server can't answer at
 *   first: "not confirmed", "Try again" posts the same receipt, then the code the purchase made
 *   shows; "Done": the page says licensed with no end, and thanks. The purchase's exact fields, the
 *   household the code names, and nothing of the code in the clear.
 * - **A voucher on the lock card:** Buy, "I have a voucher": a voucher too short, one no one has,
 *   one used, then a good one (a Home) typed in lower case with dashes: a Lablo code is made for
 *   it and shown, then the card is gone, the live list is back, the TV licensed with no end.
 * - **The store's answers** (English): the viewer cancelling (quietly back on the offer), the
 *   store failing (a line), and a store that can't sell here (no offers, the voucher first).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** A code as the TV makes one: 26 Crockford characters. */
const CODE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
/** Vouchers the stand-in knows: a good one, one used already; and one it doesn't know. */
const VOUCHER = 'K7Q2M9XW4HTB';
const USED = 'M3RB7KXH2QDA';
const STRANGER = 'AAAABBBBCCCC';
/** One the panel closed (terms 9.3): `stopped`, not `used`. */
const STOPPED = 'Q4WT8NMB3KZR';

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
function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));
/** "Buy a licence"'s fill and border, and the theme's focus fill and accent (step 96k2, T3). */
const buyLook = (page: Page): Promise<{ fill: string; border: string; focus: string; accent: string }> =>
  page.evaluate(() => {
    const probe = (name: string): string => {
      const div = document.createElement('div');
      div.style.background = `var(${name})`;
      document.body.appendChild(div);
      const colour = getComputedStyle(div).backgroundColor;
      div.remove();
      return colour;
    };
    const style = getComputedStyle(document.querySelector('[data-testid=licence-buy]')!);
    return { fill: style.backgroundColor, border: style.borderTopColor, focus: probe('--color-focus'), accent: probe('--color-accent') };
  });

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
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`buys a Home from Settings › Licence: not confirmed, then "Try again"; the code it made; the page thanks (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);

    await test.step('Settings › Licence: it opens on "Buy a licence", first and primary (step 96k2, T3); the Buy screen and its two offers at the store\'s price text', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-make', 'licence-join', 'licence-check', 'licence-close']);
      expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
      // The page's one primary button, focused: the teal focus fill; idle, its accent border.
      await expect(page.getByTestId('licence-buy')).toHaveClass(/z-button--primary/);
      await expect(page.locator('.licence__buttons .z-button--primary')).toHaveCount(1);
      const focused = await buyLook(page);
      expect(focused.fill).toBe(focused.focus);
      await remote.go(next, 'licence/actions/1');
      // (Polled: the focus look fades out.)
      await expect.poll(async () => {
        const idle = await buyLook(page);
        return [idle.border === idle.accent, idle.fill === idle.focus];
      }).toEqual([true, false]);
      await remote.go(next === 'RIGHT' ? 'LEFT' : 'RIGHT', 'licence/actions/0');
      // Home first, the focus on One: no code yet (RELAY step 90b3, Q4).
      await remote.go('OK', 'licence-buy/offers/1');
      await expect(page.getByTestId('licence-buy-screen')).toHaveAttribute('data-language', tag);
      expect(await text(page, 'licence-buy-title')).toBe(words['licence.buyTitle']);
      expect(await text(page, 'licence-buy-promise')).toBe(words['licence.buyPromise']);
      await expect(page.getByTestId('licence-buy-elsewhere')).toHaveCount(0);
      expect(await offers(page)).toEqual([
        [words['licence.home'], FAKE_STORE_PRICES.home],
        [words['licence.one'], FAKE_STORE_PRICES.one],
      ]);
      // How to pay, under the offers (step 96k1, T9).
      expect(await text(page, 'licence-buy-how')).toBe(words['licence.buyHow']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-voucher', 'licence-buy-close']);
      expect(await text(page, 'licence-buy-voucher')).toBe(words['licence.voucher']);
      await page.screenshot({ path: path.join(SHOTS, `licence-buy-${tag}-offers.png`) });
    });

    let receipt = '';
    await test.step('a Home: a create, the store\'s receipt, then a purchase the server can\'t answer: not confirmed, "Try again"', async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.purchase = { status: 503 };
      await remote.go('UP', 'licence-buy/offers/0');
      await remote.press('OK');
      await agreeAndPay(remote, words['licence.agreePay'].replace('{price}', FAKE_STORE_PRICES.home));
      await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'unconfirmed', { timeout: 60_000 });
      expect(await text(page, 'licence-buy-line')).toBe(words['licence.buyUnconfirmed']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-retry', 'licence-buy-close']);
      await remote.expectFocus('licence-buy/actions/0');
      const posts = config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH);
      expect(posts.map((r) => r.status)).toEqual([503]);
      receipt = String((posts[0]!.body as Record<string, unknown>).receipt);
      expect(receipt).toMatch(/^fake-[0-9a-f]{32}$/);
      await page.screenshot({ path: path.join(SHOTS, `licence-buy-${tag}-unconfirmed.png`) });
    });

    let code = '';
    await test.step('"Try again" posts the same receipt: taken; the code the purchase made shows in the Buy screen\'s place', async () => {
      config.licence.purchase = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 60_000 }).toBe('licence-code/actions/0');
      code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(CODE);
      const keys = householdKeys(await deriveHouseholdKey(code));
      const posts = config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH);
      expect(posts.map((r) => r.status)).toEqual([503, 200]);
      for (const post of posts) {
        const body = post.body as Record<string, unknown>;
        expect(Object.keys(body).sort()).toEqual(['agreed', 'appVersion', 'auth', 'country', 'householdId', 'platform', 'product', 'receipt', 'secret', 'store', 'tvId']);
        expect([body.householdId, body.auth, body.country, body.store, body.product, body.receipt, body.platform]).toEqual([keys.householdId, keys.auth, 'US', 'fake', 'home', receipt, 'browser']);
        // The box's agreement (Task 10): the terms now published, in the language read.
        expect(body.agreed).toMatchObject({ version: TERMS_VERSION, lang: tag });
      }
      // One create, before the purchase; nothing of the code in the clear.
      expect(config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH).map((r) => r.status)).toEqual([200]);
      for (const request of config.licence.requests) expect(leaks(JSON.stringify(request.body), [code, toBase64Url(await deriveHouseholdKey(code))]), request.path).toEqual([]);
    });

    await test.step('"Done": the page says licensed with no end, thanks, and has no "Buy a licence"', async () => {
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
      expect(await text(page, 'licence-heading')).toBe(words['licence.home']);
      expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true });
      await page.screenshot({ path: path.join(SHOTS, `licence-buy-${tag}-thanks.png`) });
      // The focus where "Buy a licence" was: the first button, "Show the Lablo code" now; "Close" last.
      await remote.expectFocus('licence/actions/0');
      for (let i = 1; i <= 4; i++) await remote.go(next, `licence/actions/${i}`);
      await goSettingsRow(remote, 'OK', 'licence');
    });

    expect(errors).toEqual([]);
  });

  test(`a locked TV redeems a voucher from the lock card: too short, unknown, used, stopped, then good (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    const screen = page.getByTestId('licence-voucher-screen');
    const voucher = page.getByTestId('licence-voucher');

    await test.step('locked: the card; Buy opens the Buy screen; "I have a voucher" its field', async () => {
      config.licence.next = { state: 'locked' };
      await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await remote.go('OK', 'licence-buy/offers/1');
      await remote.go('DOWN', 'licence-buy/actions/0');
      await remote.go('OK', 'licence-voucher/field/0');
      expect(await text(page, 'licence-voucher-title')).toBe(words['licence.voucherTitle']);
      // (The length as the locale writes numbers.)
      expect(await text(page, 'licence-voucher-body')).toContain(words['licence.voucherBody'].split('{')[0]!.trim());
      await expect(page.locator('#licence-voucher-code')).toHaveAttribute('dir', 'ltr');
    });

    await test.step('"Redeem" then a plain "Close" (T11): Close goes back to the Buy screen, nothing sent', async () => {
      expect(await testIds(page, '[data-testid=licence-voucher] .licence__buttons [data-testid]')).toEqual(['licence-voucher-confirm', 'licence-voucher-close']);
      expect(await text(page, 'licence-voucher-close')).toBe(words['action.close']);
      await expect(page.getByTestId('licence-voucher-close')).not.toHaveClass(/z-button--primary/);
      const start = config.licence.requests.length;
      await remote.go('DOWN', 'licence-voucher/actions/0');
      await remote.go(next, 'licence-voucher/actions/1');
      await remote.go('OK', 'licence-buy/actions/0');
      expect(config.licence.requests.slice(start).filter((r) => r.path === LICENCE_REDEEM_PATH)).toEqual([]);
      await remote.go('OK', 'licence-voucher/field/0');
    });

    await test.step('too short: its problem, the focus back on the field, nothing sent', async () => {
      await typeVoucher(remote, screen, 'K7Q2');
      await remote.press('OK');
      await expect(voucher).toHaveAttribute('data-problem', 'length');
      await remote.expectFocus('licence-voucher/field/0');
      expect(config.licence.requests.filter((r) => r.path === LICENCE_REDEEM_PATH)).toEqual([]);
    });

    await test.step('one no one has, then one used, then one we stopped (terms 9.3): each its notice, the focus on the field', async () => {
      config.licence.redeem = { state: 'locked' };
      config.licence.voucher(VOUCHER, { kind: 'home' });
      config.licence.vouchers.set(USED, null);
      config.licence.vouchers.set(STOPPED, 'stopped');
      for (const [typed, notice, key] of [
        [STRANGER, 'unknown', 'licence.voucherUnknown'],
        [USED, 'used', 'licence.voucherUsed'],
        [STOPPED, 'stopped', 'licence.voucherStopped'],
      ] as const) {
        await typeVoucher(remote, screen, typed);
        await remote.press('OK');
        await expect(voucher).toHaveAttribute('data-notice', notice, { timeout: 30_000 });
        expect(await text(page, 'licence-voucher-notice')).toBe(words[key].replace('{email}', LEGAL_CONTACT));
        await remote.expectFocus('licence-voucher/field/0');
        if (notice === 'used') await page.screenshot({ path: path.join(SHOTS, `licence-voucher-${tag}-used.png`) });
      }
      await page.screenshot({ path: path.join(SHOTS, `licence-voucher-${tag}-stopped.png`) });
      expect(config.licence.requests.filter((r) => r.path === LICENCE_REDEEM_PATH).map((r) => r.status)).toEqual([404, 409, 409]);
    });

    await test.step('the good one (a Home), typed in lower case with dashes: a Lablo code made for it shows, then the live list is back, licensed with no end', async () => {
      config.licence.household = { state: 'locked' };
      await typeVoucher(remote, screen, VOUCHER.toLowerCase().replace(/(.{4})(?=.)/g, '$1-'));
      await expect(page.locator('#licence-voucher-code')).toHaveValue(VOUCHER.replace(/(.{4})(?=.)/g, '$1 '));
      await remote.press('OK');
      await remote.expectFocus('licence-code/actions/0', 60_000);
      const code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(CODE);
      const creates = config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH);
      expect(creates.map((r) => [(r.body as Record<string, unknown>).householdId, r.status])).toEqual([[householdKeys(await deriveHouseholdKey(code)).householdId, 200]]);
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^live\//);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, reason: null, seats: 1, household: true });
      const redeems = config.licence.requests.filter((r) => r.path === LICENCE_REDEEM_PATH);
      expect(redeems.map((r) => r.status)).toEqual([404, 409, 409, 200]);
      const body = redeems[3]!.body as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual(['appVersion', 'code', 'platform', 'secret', 'tvId']);
      expect(body.code).toBe(VOUCHER);
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
    });

    expect(errors).toEqual([]);
  });
}

test('the store\'s answers: the viewer cancels, the store fails, the store can\'t sell here (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = `locale=en-US&api=${encodeURIComponent(config.origin)}`;
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
  config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  const buy = page.getByTestId('licence-buy');

  /** The app again with the fake store's `mode`, then Settings › Licence › "Buy a licence" (its place: no seat, or one with a code). */
  const openBuy = async (mode: string, at: string): Promise<void> => {
    await page.goto(`/?${query}&store=${mode}`);
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'licence');
    // (The page opens on "Buy a licence": step 96k2.)
    await remote.go('OK', 'licence/actions/0');
    expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.buy']);
    await remote.go('OK', at);
  };

  await test.step('the viewer cancels in the store: quietly back on the offer, nothing posted', async () => {
    await openBuy('cancel', 'licence-buy/offers/1');
    await remote.press('OK');
    await agreeAndPay(remote, ENGLISH['licence.agreePay'].replace('{price}', FAKE_STORE_PRICES.one));
    await expect.poll(() => config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH).length, { timeout: 30_000 }).toBe(1);
    await expect(buy).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
    await expect(buy).toHaveAttribute('data-notice', '');
    await remote.expectFocus('licence-buy/offers/1');
    expect(config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
  });

  await test.step('the store fails: its line, the focus on the offer', async () => {
    // (The code the cancelled purchase made has 1 TV: the focus still on One.)
    await openBuy('fail', 'licence-buy/offers/1');
    await remote.go('UP', 'licence-buy/offers/0');
    await remote.press('OK');
    await agreeAndPay(remote);
    await expect(buy).toHaveAttribute('data-notice', 'failed', { timeout: 30_000 });
    expect(await text(page, 'licence-buy-notice')).toBe(ENGLISH['licence.buyFailed']);
    await remote.expectFocus('licence-buy/offers/0');
    expect(config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
  });

  await test.step('a store that can\'t sell here: no offers, its line, the focus on "I have a voucher"', async () => {
    await openBuy('none', 'licence-buy/actions/0');
    await expect(buy).toHaveAttribute('data-count', '0');
    expect(await text(page, 'licence-buy-line')).toBe(ENGLISH['licence.buyNone']);
    // No offers: no line on how to pay (step 96k1, T9).
    await expect(page.getByTestId('licence-buy-how')).toHaveCount(0);
    expect(await text(page, 'licence-buy-voucher')).toBe(ENGLISH['licence.voucher']);
  });

  expect(errors).toEqual([]);
});

/** The box's lines, top to bottom (legal Task 10). */
const BOX_LINES = ['licence-buy-box', 'licence-buy-choice', 'licence-buy-licence', 'licence-buy-promise', 'licence-buy-tax', 'licence-buy-refund', 'licence-buy-terms'];

/** Settings › Licence › "Buy a licence", the focus on One (no code yet), then OK on it: the box. */
async function openBox(page: Page, remote: RemoteDriver, next: 'LEFT' | 'RIGHT'): Promise<void> {
  await openSettings(remote, next);
  await toSettingsRow(remote, 'licence');
  await remote.go('OK', 'licence/actions/0');
  await remote.go('OK', 'licence-buy/offers/1');
  await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-count', '2');
  await remote.go('OK', 'licence-buy/actions/0');
  await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'agree');
}

test('the box beside the pay button: its lines, "I agree and pay" focused, Back and Cancel to the same offer, nothing sent (Task 10, en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const buy = page.getByTestId('licence-buy');
  const shots = path.resolve(import.meta.dirname, '../artifacts/leg32');
  mkdirSync(shots, { recursive: true });

  await test.step('English: OK on One opens the box, its lines in order, "I agree and pay US$12.99" primary and focused; nothing sent', async () => {
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    const before = config.licence.requests.length;
    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'licence');
    await remote.go('OK', 'licence/actions/0');
    await remote.go('OK', 'licence-buy/offers/1');
    await expect(buy).toHaveAttribute('data-count', '2');
    const refund = await text(page, 'licence-buy-refund');
    await remote.go('OK', 'licence-buy/actions/0');
    await expect(buy).toHaveAttribute('data-phase', 'agree');
    // The offers are gone; the box's lines, in this order.
    await expect(buy).toHaveAttribute('data-count', '0');
    await expect(page.locator('[data-testid^="licence-buy-offer-"]')).toHaveCount(0);
    expect(await testIds(page, '.licence__body [data-testid]')).toEqual(BOX_LINES);
    expect(await text(page, 'licence-buy-box')).toBe(ENGLISH['licence.boxTitle']);
    expect(await text(page, 'licence-buy-choice')).toBe(`${ENGLISH['licence.one']}, ${FAKE_STORE_PRICES.one}`);
    expect(await text(page, 'licence-buy-licence')).toBe(ENGLISH['licence.boxLicence']);
    expect(await text(page, 'licence-buy-promise')).toBe(ENGLISH['licence.buyPromise']);
    expect(await text(page, 'licence-buy-tax')).toBe(ENGLISH['licence.boxTax']);
    expect(await text(page, 'licence-buy-refund')).toBe(refund);
    expect(await text(page, 'licence-buy-terms')).toBe(ENGLISH['licence.boxTerms']);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-pay', 'licence-buy-back']);
    expect(await text(page, 'licence-buy-pay')).toBe(ENGLISH['licence.agreePay'].replace('{price}', FAKE_STORE_PRICES.one));
    expect(await text(page, 'licence-buy-back')).toBe(ENGLISH['action.cancel']);
    await expect(page.getByTestId('licence-buy-pay')).toHaveClass(/z-button--primary/);
    await expect(page.locator('.licence__buttons .z-button--primary')).toHaveCount(1);
    await page.screenshot({ path: path.join(shots, 'licence-buy-box-en.png') });
    // Opening the box sends nothing: no create, no purchase.
    expect(config.licence.requests.slice(before).filter((r) => r.path === LICENCE_HOUSEHOLD_PATH || r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
  });

  await test.step('Back returns to One with the offers; Cancel too, from Home\'s box', async () => {
    await remote.go('BACK', 'licence-buy/offers/1');
    await expect(buy).toHaveAttribute('data-phase', 'ready');
    await expect(buy).toHaveAttribute('data-count', '2');
    await expect(page.getByTestId('licence-buy-box')).toHaveCount(0);
    await remote.go('UP', 'licence-buy/offers/0');
    await remote.go('OK', 'licence-buy/actions/0');
    expect(await text(page, 'licence-buy-choice')).toBe(`${ENGLISH['licence.home']}, ${FAKE_STORE_PRICES.home}`);
    expect(await text(page, 'licence-buy-pay')).toBe(ENGLISH['licence.agreePay'].replace('{price}', FAKE_STORE_PRICES.home));
    await remote.go('RIGHT', 'licence-buy/actions/1');
    await remote.go('OK', 'licence-buy/offers/0');
    await expect(buy).toHaveAttribute('data-phase', 'ready');
    await expect(buy).toHaveAttribute('data-count', '2');
    expect(config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH || r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
  });

  expect(errors).toEqual([]);
});

test('the box beside the pay button in Arabic with Larger text: its last line and both buttons whole on the screen, nothing cut (Task 10)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const shots = path.resolve(import.meta.dirname, '../artifacts/leg32');
  mkdirSync(shots, { recursive: true });
  const query = `locale=ar-SA&api=${encodeURIComponent(config.origin)}`;

  await test.step('set up in Arabic, then Larger text on; Buy, OK on One: the box; a screenshot; every line and button inside the screen and the body', async () => {
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
    await settled(live);
    await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?${query}`);
    await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on', { timeout: 20_000 });
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
    // (Settings lists "Licence" once the licence is known.)
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    await openBox(page, remote, 'LEFT');
    await expect(page.getByTestId('licence-buy-screen')).toHaveAttribute('data-language', 'ar');
    expect(await text(page, 'licence-buy-box')).toBe(AR['licence.boxTitle']);
    expect(await text(page, 'licence-buy-pay')).toBe(AR['licence.agreePay'].replace('{price}', FAKE_STORE_PRICES.one));
    // (Past the focus ring's transition.)
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 'licence-buy-box-ar-large.png'), animations: 'disabled' });
    const fit = await page.evaluate((ids) => {
      const rect = (el: Element): { l: number; t: number; r: number; b: number } => {
        const r = el.getBoundingClientRect();
        return { l: r.left, t: r.top, r: r.right, b: r.bottom };
      };
      const body = document.querySelector('[data-testid=licence-buy] .licence__body')!;
      return {
        view: { w: window.innerWidth, h: window.innerHeight },
        overflow: getComputedStyle(body).overflowY,
        body: rect(body),
        scroll: { height: body.scrollHeight, client: body.clientHeight },
        boxes: Object.fromEntries(ids.map((id) => [id, rect(document.querySelector(`[data-testid=${id}]`)!)])),
      };
    }, [...BOX_LINES, 'licence-buy-pay', 'licence-buy-back']);
    const report = JSON.stringify(fit);
    expect(fit.overflow, report).toBe('hidden');
    // The body holds all its lines: nothing below its bottom edge.
    expect(fit.scroll.height, report).toBeLessThanOrEqual(fit.scroll.client + 1);
    for (const [id, box] of Object.entries(fit.boxes)) {
      expect(box.l, `${id} ${report}`).toBeGreaterThanOrEqual(0);
      expect(box.t, `${id} ${report}`).toBeGreaterThanOrEqual(0);
      expect(box.r, `${id} ${report}`).toBeLessThanOrEqual(fit.view.w);
      expect(box.b, `${id} ${report}`).toBeLessThanOrEqual(fit.view.h);
      if (BOX_LINES.indexOf(id) >= 0) {
        expect(box.t, `${id} ${report}`).toBeGreaterThanOrEqual(fit.body.t - 1);
        expect(box.b, `${id} ${report}`).toBeLessThanOrEqual(fit.body.b + 1);
      }
    }
    expect(await misfits(page)).toEqual([]);
    await remote.go('BACK', 'licence-buy/offers/1');
  });

  expect(errors).toEqual([]);
});
