import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, toBase64Url } from '@lablo/crypto';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_HOUSEHOLD_PATH, LICENCE_PURCHASE_PATH, LICENCE_SAMSUNG_PATH, STAND_IN_SAMSUNG, lockingLicence, samsungCheckValue } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { FAKE_SAMSUNG_ITEMS, FAKE_SAMSUNG_OTHER_ITEM, FAKE_SAMSUNG_PRICES, addInvoices, installSamsungBilling, samsungInvoices, samsungPriceText, samsungRecord, setSamsung } from './fake-samsung-billing';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { agreeAndPay, answerShare, storedAnswers, textsOnTv } from './tv-answers';

/**
 * RELAY step 76a3: Samsung's store on the desktop. `?store=samsung` makes licence.js take
 * platform-tizen's Samsung Checkout store over a fake `webapis` (e2e/fake-samsung-billing.ts),
 * whose lists' keys come from the e2e config server's stand-in (`POST /v1/licence/samsung`, its
 * own made-up key: each `CheckValue` recomputed here). The config's rule locks every TV and the
 * checks answer 503, so the TV counts its own trial and Settings › Licence has "Buy a licence".
 *
 * - **A Home bought** (en in the US, ar in Saudi Arabia, the TV giving its country in lower
 *   case): the offers (a One, then a Home) at Samsung's prices for the country, its product list
 *   read with the stand-in's key; a create, then `buyItem` with our item and the household's id; the invoice
 *   posted (`store` samsung, the shelf's country); the code it made; the thanks.
 * - **The store's answers** (en): the viewer cancelling (quietly back), Samsung failing (a line),
 *   then a `SUCCESS` without an invoice id (a One): the household's purchase list read, a key per
 *   page, and its new unapplied invoice posted.
 * - **The restore at opening** (en): a code kept and an unapplied invoice in its purchase list
 *   (beside an applied one, a cancelled one, an item not ours, and another household's): "Completing
 *   your purchase…" before the offers, then the thanks; nothing bought.
 * - **A One held** (en, step 90b3b): a code whose purchase list holds an applied One (Samsung sells a
 *   Non-consumable once per account): Home alone, a line saying so, the focus on Home. A cancelled
 *   One, or another household's applied One, leaves both offers.
 * - **No shelf** (en): a country that isn't two letters (no key asked), or no key from the server
 *   (503): no offers, the line, the focus on "I have a voucher"; the shelf once both are right.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** A code as the TV makes one: 26 Crockford characters. */
const CODE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const { key: KEY, appId: APP_ID, zone: ZONE } = STAND_IN_SAMSUNG;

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
  config.licence.samsung = null;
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
/** The stand-in's requests on `route`: each body. */
const bodies = (route: string): Record<string, unknown>[] => config.licence.requests.filter((r) => r.path === route).map((r) => r.body as Record<string, unknown>);
const statuses = (route: string): number[] => config.licence.requests.filter((r) => r.path === route).map((r) => r.status);
/** The household the stand-in keeps (its only one). */
function household(): string {
  const ids = [...config.licence.households.keys()];
  expect(ids).toHaveLength(1);
  return ids[0]!;
}
/** The product list's key as the stand-in makes it for `country`; the purchase list's for a page of `customId`'s. */
const productsKey = (country: string): string => samsungCheckValue(KEY, [APP_ID, country]);
const purchasesKey = (customId: string, country: string, page: number): string => samsungCheckValue(KEY, [APP_ID, customId, country, '2', page]);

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

/** The app on Samsung's store (the fake installed first), on the live list, its trial known. */
async function onSamsung(page: Page, remote: RemoteDriver, locale: string, country: string): Promise<void> {
  await installSamsungBilling(page, { country });
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}&store=samsung`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.household])), { timeout: 20_000 }).toEqual(['trial', false]);
}

/** Settings › Licence, the focus on its first button. */
async function openLicence(remote: RemoteDriver, next: 'LEFT' | 'RIGHT'): Promise<void> {
  await openSettings(remote, next);
  await toSettingsRow(remote, 'licence');
  await remote.go('OK', 'licence/actions/0');
}

/** On the Licence page's first button, "Buy a licence" (step 96k2, with or without a code), OK: the focus at `at`. */
async function toBuy(page: Page, remote: RemoteDriver, at: string, words: { readonly 'licence.buy': string } = ENGLISH): Promise<void> {
  await remote.expectFocus('licence/actions/0');
  expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
  await remote.go('OK', at);
}

for (const { locale, tag, given, country } of [
  { locale: 'en-US', tag: 'en', given: 'US', country: 'US' },
  { locale: 'ar-SA', tag: 'ar', given: 'sa', country: 'SA' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const price = FAKE_SAMSUNG_PRICES[country]!;

  test(`buys a Home in Samsung's store: its prices, our server's key, the household's id; the invoice posted; the code; the thanks (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await onSamsung(page, remote, locale, given);
    const buy = page.getByTestId('licence-buy');

    await test.step("the Buy screen: Samsung's prices for the TV's country, read with the stand-in's key; no purchase list without a code", async () => {
      await openLicence(remote, next);
      // Home first, the focus on One: no code yet (step 90b3).
      await toBuy(page, remote, 'licence-buy/offers/1', words);
      expect(await offers(page)).toEqual([
        [words['licence.home'], await samsungPriceText(page, price.home, price.currency)],
        [words['licence.one'], await samsungPriceText(page, price.one, price.currency)],
      ]);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-voucher', 'licence-buy-close']);
      const record = await samsungRecord(page);
      expect(record.products).toEqual([{ appId: APP_ID, country, pageSize: 100, page: 1, checkValue: productsKey(country), zone: ZONE }]);
      expect([record.purchases, record.buys]).toEqual([[], []]);
      // The product list carries the terms agreed to at setup (legal Task 10): Samsung's checkout follows it.
      expect(bodies(LICENCE_SAMSUNG_PATH).map((b) => [b.list, b.country, (b.agreed as Record<string, unknown> | undefined)?.version])).toEqual([['products', country, TERMS_VERSION]]);
      expect(statuses(LICENCE_SAMSUNG_PATH)).toEqual([200]);
      await page.screenshot({ path: path.join(SHOTS, `licence-samsung-${tag}-offers.png`) });
    });

    let code = '';
    await test.step('a Home: a create, `buyItem` with our item and the household\'s id, its invoice posted; the code it made', async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.purchase = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      await remote.go('UP', 'licence-buy/offers/0');
      await remote.press('OK');
      // The box beside the pay button (legal Task 10).
      await agreeAndPay(remote, words['licence.agreePay'].replace('{price}', await samsungPriceText(page, price.home, price.currency)));
      await expect.poll(() => focus(page), { timeout: 60_000 }).toBe('licence-code/actions/0');
      code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(CODE);
      const key = await deriveHouseholdKey(code);
      const keys = householdKeys(key);
      expect(household()).toBe(keys.householdId);
      const record = await samsungRecord(page);
      expect(record.buys).toEqual([
        {
          appId: APP_ID,
          zone: ZONE,
          details: { OrderItemID: FAKE_SAMSUNG_ITEMS.home.id, OrderTitle: FAKE_SAMSUNG_ITEMS.home.title, OrderTotal: String(price.home), OrderCurrencyID: price.currency, OrderCustomID: keys.householdId },
        },
      ]);
      // The invoice Samsung gave, as the receipt; the create before it.
      const invoices = await samsungInvoices(page);
      expect(invoices.map((i) => [i.customId, i.ItemID, i.AppliedStatus])).toEqual([[keys.householdId, FAKE_SAMSUNG_ITEMS.home.id, false]]);
      expect(statuses(LICENCE_HOUSEHOLD_PATH)).toEqual([200]);
      expect(statuses(LICENCE_PURCHASE_PATH)).toEqual([200]);
      const purchase = bodies(LICENCE_PURCHASE_PATH)[0]!;
      expect([purchase.householdId, purchase.auth, purchase.store, purchase.product, purchase.country, purchase.receipt, purchase.platform]).toEqual([keys.householdId, keys.auth, 'samsung', 'home', country, invoices[0]!.InvoiceID, 'browser']);
      expect(purchase.agreed).toMatchObject({ version: TERMS_VERSION, lang: tag });
      // Nothing of the code in the clear, in any request.
      for (const request of config.licence.requests) expect(leaks(JSON.stringify(request.body), [code, toBase64Url(key)]), request.path).toEqual([]);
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
      await expect(buy).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-samsung-${tag}-thanks.png`) });
      // The focus where "Buy a licence" was, the first button; "Close" last (step 96k2).
      await remote.expectFocus('licence/actions/0');
      for (let i = 1; i <= 4; i++) await remote.go(next, `licence/actions/${i}`);
      await goSettingsRow(remote, 'OK', 'licence');
    });

    expect(errors).toEqual([]);
  });
}

test("Samsung's answers: the viewer cancels, the purchase fails, then a SUCCESS without an invoice id: the purchase list's invoice posted (en-US)", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await onSamsung(page, remote, 'en-US', 'US');
  config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  const buy = page.getByTestId('licence-buy');
  await openLicence(remote, 'RIGHT');
  await toBuy(page, remote, 'licence-buy/offers/1');

  await test.step('the viewer cancels in Samsung\'s screens: quietly back on the offer, nothing posted', async () => {
    await setSamsung(page, { buy: 'cancel' });
    await remote.press('OK');
    await agreeAndPay(remote);
    await expect.poll(async () => (await samsungRecord(page)).buys.length, { timeout: 30_000 }).toBe(1);
    await expect(buy).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
    await expect(buy).toHaveAttribute('data-notice', '');
    await remote.expectFocus('licence-buy/offers/1');
    expect(statuses(LICENCE_HOUSEHOLD_PATH)).toEqual([200]);
    expect(bodies(LICENCE_PURCHASE_PATH)).toEqual([]);
    expect(await samsungInvoices(page)).toEqual([]);
  });

  await test.step('the purchase fails: its line, the focus on the offer, nothing posted', async () => {
    await setSamsung(page, { buy: 'fail' });
    await remote.go('UP', 'licence-buy/offers/0');
    await remote.press('OK');
    await agreeAndPay(remote);
    await expect(buy).toHaveAttribute('data-notice', 'failed', { timeout: 30_000 });
    expect(await text(page, 'licence-buy-notice')).toBe(ENGLISH['licence.buyFailed']);
    await remote.expectFocus('licence-buy/offers/0');
    expect((await samsungRecord(page)).buys.map((b) => b.details.OrderItemID)).toEqual([FAKE_SAMSUNG_ITEMS.one.id, FAKE_SAMSUNG_ITEMS.home.id]);
    expect(bodies(LICENCE_PURCHASE_PATH)).toEqual([]);
  });

  await test.step('a One paid with no invoice id: the household\'s purchase list, a key per page; its unapplied invoice posted; the thanks', async () => {
    const home = household();
    // An old, applied invoice on page 1; the new one goes to page 2.
    await setSamsung(page, { buy: 'no-invoice', pageSize: 1 });
    await addInvoices(page, [{ customId: home, InvoiceID: 'DPIAPPLIED01', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: true, CancelStatus: false }]);
    config.licence.purchase = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    await remote.go('DOWN', 'licence-buy/offers/1');
    await remote.press('OK');
    await agreeAndPay(remote);
    await expect.poll(() => focus(page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
    // A One has no end: its own heading (step 90b3).
    expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.one']);
    expect(await text(page, 'licence-bought-line')).toBe(ENGLISH['licence.thanks']);
    const record = await samsungRecord(page);
    expect(record.purchases).toEqual([1, 2].map((n) => ({ appId: APP_ID, customId: home, country: 'US', page: n, checkValue: purchasesKey(home, 'US', n), zone: ZONE })));
    expect(bodies(LICENCE_SAMSUNG_PATH).map((b) => [b.list, b.page])).toEqual([
      ['products', undefined],
      ['purchases', 1],
      ['purchases', 2],
    ]);
    const paid = (await samsungInvoices(page)).filter((i) => i.InvoiceID !== 'DPIAPPLIED01');
    expect(paid.map((i) => [i.customId, i.ItemID])).toEqual([[home, FAKE_SAMSUNG_ITEMS.one.id]]);
    expect(statuses(LICENCE_PURCHASE_PATH)).toEqual([200]);
    expect(bodies(LICENCE_PURCHASE_PATH).map((b) => [b.store, b.product, b.country, b.receipt])).toEqual([['samsung', 'one', 'US', paid[0]!.InvoiceID]]);
    expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, household: true });
  });

  expect(errors).toEqual([]);
});

test('the restore at opening: a code kept, an unapplied invoice in its purchase list: "Completing your purchase…", then the thanks; nothing bought (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await onSamsung(page, remote, 'en-US', 'US');
  const buy = page.getByTestId('licence-buy');

  await test.step('"Make a Lablo code": the household on the stand-in; nothing asked of Samsung', async () => {
    config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    await openLicence(remote, 'RIGHT');
    await remote.go('RIGHT', 'licence/actions/1');
    expect(await text(page, 'licence-make')).toBe(ENGLISH['licence.make']);
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
    await remote.press('OK');
    await answerShare(remote, false);
    await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
    expect(await licence(page)).toMatchObject({ state: 'trial', household: true });
    expect(await samsungRecord(page)).toEqual({ countries: 0, products: [], purchases: [], buys: [] });
  });

  await test.step('its purchase list over two pages: one unapplied invoice of ours among an applied one, a cancelled one, an item not ours, another household\'s', async () => {
    const home = household();
    const other = toBase64Url(new Uint8Array(32).fill(9));
    await setSamsung(page, { pageSize: 2 });
    await addInvoices(page, [
      { customId: home, InvoiceID: 'DPIAPPLIED01', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: true, CancelStatus: false },
      { customId: other, InvoiceID: 'DPIOTHERS001', ItemID: FAKE_SAMSUNG_ITEMS.home.id, AppliedStatus: false, CancelStatus: false },
      { customId: home, InvoiceID: 'DPICANCEL001', ItemID: FAKE_SAMSUNG_ITEMS.home.id, AppliedStatus: 'false', CancelStatus: 'true' },
      { customId: home, InvoiceID: 'DPICOINS0001', ItemID: FAKE_SAMSUNG_OTHER_ITEM, AppliedStatus: false, CancelStatus: false },
      { customId: home, InvoiceID: 'DPIHELD00001', ItemID: FAKE_SAMSUNG_ITEMS.home.id, AppliedStatus: 'false', CancelStatus: 'false' },
    ]);
  });

  await test.step('Buy: "Completing your purchase…" while the invoice is posted, then the thanks; no offer pressed, nothing bought', async () => {
    config.licence.purchase = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    // The post held until the screen's line is read.
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/v1/licence/purchase', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    // ("Buy a licence" is first: step 96k2.)
    await remote.go('LEFT', 'licence/actions/0');
    expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.buy']);
    await remote.press('OK');
    await expect(buy).toHaveAttribute('data-phase', 'buying', { timeout: 30_000 });
    expect(await text(page, 'licence-buy-line')).toBe(ENGLISH['licence.buying']);
    await expect(buy).toHaveAttribute('data-count', '0');
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-close']);
    await page.screenshot({ path: path.join(SHOTS, 'licence-samsung-en-restoring.png') });
    release();
    await expect.poll(() => focus(page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
    await page.unroute('**/v1/licence/purchase');
    expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.home']);
    expect(await text(page, 'licence-bought-line')).toBe(ENGLISH['licence.thanks']);
    expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, household: true });

    const home = household();
    const record = await samsungRecord(page);
    expect(record.buys).toEqual([]);
    expect(record.products).toEqual([{ appId: APP_ID, country: 'US', pageSize: 100, page: 1, checkValue: productsKey('US'), zone: ZONE }]);
    expect(record.purchases).toEqual([1, 2].map((n) => ({ appId: APP_ID, customId: home, country: 'US', page: n, checkValue: purchasesKey(home, 'US', n), zone: ZONE })));
    expect(statuses(LICENCE_PURCHASE_PATH)).toEqual([200]);
    expect(bodies(LICENCE_PURCHASE_PATH).map((b) => [b.householdId, b.store, b.product, b.country, b.receipt])).toEqual([[home, 'samsung', 'home', 'US', 'DPIHELD00001']]);
  });

  expect(errors).toEqual([]);
});

test('a code whose purchase list holds an applied One (Samsung sells it once per account): Home alone, the line, the focus on Home (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await onSamsung(page, remote, 'en-US', 'US');
  const buy = page.getByTestId('licence-buy');
  const price = FAKE_SAMSUNG_PRICES.US!;

  await test.step('"Make a Lablo code": the household on the stand-in', async () => {
    config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
    await openLicence(remote, 'RIGHT');
    await remote.go('RIGHT', 'licence/actions/1');
    expect(await text(page, 'licence-make')).toBe(ENGLISH['licence.make']);
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
    await remote.press('OK');
    await answerShare(remote, false);
    await expect.poll(() => focus(page)).toBe('licence/actions/1');
    expect(await licence(page)).toMatchObject({ state: 'trial', household: true, seats: 1 });
  });

  await test.step("a One of its own cancelled, another household's applied One: both offers, no line, the focus on One", async () => {
    const other = toBase64Url(new Uint8Array(32).fill(9));
    await addInvoices(page, [
      { customId: household(), InvoiceID: 'DPICANCEL001', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: 'true', CancelStatus: 'true' },
      { customId: other, InvoiceID: 'DPIOTHERS001', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: true, CancelStatus: false },
    ]);
    // ("Buy a licence" is first: step 96k2.)
    await remote.go('LEFT', 'licence/actions/0');
    expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.buy']);
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-buy/offers/1');
    await expect(buy).toHaveAttribute('data-count', '2');
    await expect(page.getByTestId('licence-buy-owned')).toHaveCount(0);
    expect((await samsungRecord(page)).purchases).toHaveLength(1);
    await remote.go('BACK', 'licence/actions/0');
  });

  await test.step('its own applied One: Home alone, "This Samsung account has bought a One licence (1 TV) already." above the promise, the focus on Home; nothing bought', async () => {
    const home = household();
    await addInvoices(page, [{ customId: home, InvoiceID: 'DPIAPPLIED01', ItemID: FAKE_SAMSUNG_ITEMS.one.id, AppliedStatus: true, CancelStatus: false }]);
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-buy/offers/0');
    await expect(buy).toHaveAttribute('data-count', '1');
    expect(await offers(page)).toEqual([[ENGLISH['licence.home'], await samsungPriceText(page, price.home, price.currency)]]);
    await expect(page.getByTestId('licence-buy-owned')).toBeVisible();
    expect(await text(page, 'licence-buy-owned')).toBe(ENGLISH['licence.oneOwned']);
    // (How to pay under the one offer: step 96k1, T9.)
    expect(await testIds(page, '[data-testid=licence-buy] .licence__body > p[data-testid]')).toEqual(['licence-buy-owned', 'licence-buy-promise', 'licence-buy-refund', 'licence-buy-how']);
    // (The refund of the Samsung store's country.)
    expect(await text(page, 'licence-buy-refund')).toBe(ENGLISH['licence.refundNone']);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-voucher', 'licence-buy-close']);
    await page.screenshot({ path: path.join(SHOTS, 'licence-samsung-en-one-owned.png') });
    const record = await samsungRecord(page);
    expect(record.buys).toEqual([]);
    expect(record.purchases).toEqual([1, 1].map((n) => ({ appId: APP_ID, customId: home, country: 'US', page: n, checkValue: purchasesKey(home, 'US', n), zone: ZONE })));
    expect(statuses(LICENCE_PURCHASE_PATH)).toEqual([]);
    await remote.go('BACK', 'licence/actions/0');
  });

  expect(errors).toEqual([]);
});

test("a One code on Samsung (step 90c2): an uncovered TV sees the upgrade in Home's place and One; covered, the upgrade alone; it buys the upgrade: `buyItem` with our upgrade item, its invoice posted as `upgrade`; then Home (en-US)", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await onSamsung(page, remote, 'en-US', 'US');
  const buy = page.getByTestId('licence-buy');
  const price = FAKE_SAMSUNG_PRICES.US!;
  const one = { kind: 'one', ones: 1 } as const;
  const upgradeText = await samsungPriceText(page, price.upgrade, price.currency);

  await test.step('"Make a Lablo code" on a code holding a One, two TVs on it, this one uncovered', async () => {
    config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY, seats: 2, codeLicence: one };
    await openLicence(remote, 'RIGHT');
    await remote.go('RIGHT', 'licence/actions/1');
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
    await remote.press('OK');
    await answerShare(remote, false);
    await expect.poll(() => focus(page)).toBe('licence/actions/1');
    expect(await licence(page)).toMatchObject({ state: 'trial', household: true, seats: 2, code: one });
  });

  await test.step('uncovered: "Upgrade to Home" (step 96m3, T7), then the upgrade at its price and One; the focus on the upgrade (two TVs)', async () => {
    // (The Buy button is first: step 96k2.)
    await remote.go('LEFT', 'licence/actions/0');
    expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.upgrade']);
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-buy/offers/0');
    await expect(buy).toHaveAttribute('data-count', '2');
    expect(await offers(page)).toEqual([
      [ENGLISH['licence.upgrade'], upgradeText],
      [ENGLISH['licence.one'], await samsungPriceText(page, price.one, price.currency)],
    ]);
    expect(await text(page, 'licence-buy-offer-0')).toContain(ENGLISH['licence.buyUpgradeLine']);
    await page.screenshot({ path: path.join(SHOTS, 'licence-samsung-en-upgrade-offers.png') });
    expect((await samsungRecord(page)).buys).toEqual([]);
    await remote.go('BACK', 'licence/actions/0');
  });

  await test.step('covered by the One (a check says so): "Upgrade to Home", then the upgrade alone', async () => {
    config.licence.next = { state: 'licensed', licence: one, seats: 2, codeLicence: one };
    for (let i = 1; i <= 4; i++) await remote.go('RIGHT', `licence/actions/${i}`);
    expect(await text(page, 'licence-check')).toBe(ENGLISH['licence.check']);
    await remote.press('OK');
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.ends])), { timeout: 30_000 }).toEqual(['licensed', null]);
    await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
    expect(await text(page, 'licence-buy')).toBe(ENGLISH['licence.upgrade']);
    // The focus stays on "Check now" (step 96k2); "Upgrade to Home" first.
    await remote.expectFocus('licence/actions/4');
    for (let i = 3; i >= 0; i--) await remote.go('LEFT', `licence/actions/${i}`);
    await remote.press('OK');
    await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-buy/offers/0');
    await expect(buy).toHaveAttribute('data-count', '1');
    expect(await offers(page)).toEqual([[ENGLISH['licence.upgrade'], upgradeText]]);
    await page.screenshot({ path: path.join(SHOTS, 'licence-samsung-en-upgrade-covered.png') });
  });

  await test.step("the upgrade bought: `buyItem` with our upgrade item and the household's id, its invoice posted as `upgrade`; Home, no \"Buy a licence\"", async () => {
    const home = household();
    config.licence.purchase = { state: 'licensed', licence: { kind: 'home' }, seats: 2, codeLicence: { kind: 'home' } };
    config.licence.next = { state: 'licensed', licence: { kind: 'home' }, seats: 2, codeLicence: { kind: 'home' } };
    await remote.press('OK');
    await agreeAndPay(remote, ENGLISH['licence.agreePay'].replace('{price}', upgradeText));
    await expect.poll(() => focus(page), { timeout: 60_000 }).toMatch(/^licence\/actions\//);
    expect((await samsungRecord(page)).buys).toEqual([
      {
        appId: APP_ID,
        zone: ZONE,
        details: { OrderItemID: FAKE_SAMSUNG_ITEMS.upgrade.id, OrderTitle: FAKE_SAMSUNG_ITEMS.upgrade.title, OrderTotal: String(price.upgrade), OrderCurrencyID: price.currency, OrderCustomID: home },
      },
    ]);
    const invoices = await samsungInvoices(page);
    expect(invoices.map((i) => [i.customId, i.ItemID])).toEqual([[home, FAKE_SAMSUNG_ITEMS.upgrade.id]]);
    // "Make a Lablo code"'s create, then the offer's (harmless with a code: buy.ts).
    expect(statuses(LICENCE_HOUSEHOLD_PATH)).toEqual([200, 200]);
    expect(statuses(LICENCE_PURCHASE_PATH)).toEqual([200]);
    expect(bodies(LICENCE_PURCHASE_PATH).map((b) => [b.householdId, b.store, b.product, b.country, b.receipt])).toEqual([[home, 'samsung', 'upgrade', 'US', invoices[0]!.InvoiceID]]);
    expect(config.licence.households.get(home)?.licence).toEqual({ kind: 'home' });
    expect(await text(page, 'licence-heading')).toBe(ENGLISH['licence.home']);
    expect(await text(page, 'licence-bought-line')).toBe(ENGLISH['licence.thanks']);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
    expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, household: true, code: { kind: 'home' } });
  });

  expect(errors).toEqual([]);
});

test("no shelf: a TV country that isn't two letters, then no key from the server; the shelf once both are right (en-US)", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await onSamsung(page, remote, 'en-US', 'USA');
  const buy = page.getByTestId('licence-buy');
  await openLicence(remote, 'RIGHT');

  /** The Buy screen with no offers: its line, the focus on "I have a voucher". */
  const none = async (): Promise<void> => {
    await expect(buy).toHaveAttribute('data-phase', 'ready');
    await expect(buy).toHaveAttribute('data-count', '0');
    expect(await text(page, 'licence-buy-line')).toBe(ENGLISH['licence.buyNone']);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-voucher', 'licence-buy-close']);
  };

  await test.step('"USA": no key asked, no list read', async () => {
    await toBuy(page, remote, 'licence-buy/actions/0');
    await none();
    const record = await samsungRecord(page);
    expect([record.countries > 0, record.products, record.purchases]).toEqual([true, [], []]);
    expect(bodies(LICENCE_SAMSUNG_PATH)).toEqual([]);
  });

  await test.step('"US" with the server giving no key (503): no list read', async () => {
    await setSamsung(page, { country: 'US' });
    config.licence.samsung = { status: 503 };
    await remote.go('BACK', 'licence/actions/0');
    await remote.go('OK', 'licence-buy/actions/0');
    await none();
    expect(statuses(LICENCE_SAMSUNG_PATH)).toEqual([503]);
    expect((await samsungRecord(page)).products).toEqual([]);
  });

  await test.step('the server answering: the offers', async () => {
    config.licence.samsung = null;
    await remote.go('BACK', 'licence/actions/0');
    await remote.go('OK', 'licence-buy/offers/1');
    await expect(buy).toHaveAttribute('data-count', '2');
    expect(statuses(LICENCE_SAMSUNG_PATH)).toEqual([503, 200]);
    expect((await samsungRecord(page)).products.map((p) => [p.country, p.checkValue])).toEqual([['US', productsKey('US')]]);
  });

  expect(errors).toEqual([]);
});

test('a TV whose kept terms are older (setup\'s "later"): no prices but the box first; Cancel says why; "I agree and see the prices" keeps the terms, then Samsung\'s prices and the box beside the pay button (en-US)', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await onSamsung(page, remote, 'en-US', 'US');
  const buy = page.getByTestId('licence-buy');
  /** Terms older than the app's (legal Task 10): what a TV keeps after setup's "later" to new ones. */
  const OLDER = '2026-01-01';
  await textsOnTv(page, { agreed: { version: OLDER } });
  await openLicence(remote, 'RIGHT');
  const agreedSent = (): unknown[] => bodies(LICENCE_SAMSUNG_PATH).map((b) => (b.agreed as Record<string, unknown> | undefined)?.version);

  /** The box before Samsung's prices: no product or price, its own words, its button focused; no list read. */
  const box = async (): Promise<void> => {
    await expect(buy).toHaveAttribute('data-phase', 'agree');
    await remote.expectFocus('licence-buy/actions/0');
    await expect(page.getByTestId('licence-buy-box')).toBeVisible();
    await expect(page.getByTestId('licence-buy-choice')).toHaveCount(0);
    await expect(page.getByTestId('licence-buy-line')).toHaveCount(0);
    expect(await text(page, 'licence-buy-terms')).toBe(ENGLISH['licence.boxTermsSee']);
    expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-pay', 'licence-buy-back']);
    expect(await text(page, 'licence-buy-pay')).toBe(ENGLISH['licence.agreeSee']);
    expect((await samsungRecord(page)).products).toEqual([]);
  };

  await test.step('Buy: the product list refused for the older terms (403), then the box', async () => {
    await toBuy(page, remote, 'licence-buy/actions/0');
    await box();
    expect(statuses(LICENCE_SAMSUNG_PATH)).toEqual([403]);
    expect(agreedSent()).toEqual([OLDER]);
    await page.screenshot({ path: path.join(SHOTS, 'licence-samsung-terms-box.png') });
  });

  await test.step('Back: no prices, the line saying why, nothing kept; Buy again: the box again', async () => {
    await remote.go('BACK', 'licence-buy/actions/0');
    await expect(buy).toHaveAttribute('data-phase', 'ready');
    await expect(buy).toHaveAttribute('data-count', '0');
    await expect(page.getByTestId('licence-buy-line')).toHaveCount(0);
    expect(await text(page, 'licence-buy-notice')).toBe(ENGLISH['licence.buyTerms']);
    expect((await storedAnswers(page)).agreed?.version).toBe(OLDER);
    await remote.go('BACK', 'licence/actions/0');
    await remote.go('OK', 'licence-buy/actions/0');
    await box();
    expect(statuses(LICENCE_SAMSUNG_PATH)).toEqual([403, 403]);
  });

  await test.step('"I agree and see the prices": the terms kept as this TV\'s, the list read again with them, the prices; an offer opens the box beside the pay button', async () => {
    await remote.press('OK');
    await expect(buy).toHaveAttribute('data-count', '2', { timeout: 30_000 });
    await remote.expectFocus('licence-buy/offers/1');
    expect((await storedAnswers(page)).agreed).toMatchObject({ version: TERMS_VERSION, lang: 'en' });
    expect(statuses(LICENCE_SAMSUNG_PATH)).toEqual([403, 403, 200]);
    expect(agreedSent()).toEqual([OLDER, OLDER, TERMS_VERSION]);
    expect((await samsungRecord(page)).products.map((p) => [p.country, p.checkValue])).toEqual([['US', productsKey('US')]]);
    await expect(page.getByTestId('licence-buy-notice')).toHaveCount(0);
    await remote.press('OK');
    await expect(buy).toHaveAttribute('data-phase', 'agree');
    const us = FAKE_SAMSUNG_PRICES.US!;
    expect(await text(page, 'licence-buy-pay')).toBe(ENGLISH['licence.agreePay'].replace('{price}', await samsungPriceText(page, us.one, us.currency)));
    await page.screenshot({ path: path.join(SHOTS, 'licence-samsung-terms-first.png') });
  });

  expect(errors).toEqual([]);
});
