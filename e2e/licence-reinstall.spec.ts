import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { FAKE_STORE_PRICES } from '../packages/platform-browser/src/fake-store';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, LICENCE_PURCHASE_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, lookForBackup, settled, trackErrors, welcomeBack } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 74b: after a purchase, a reinstall, then a refund, in English and Arabic, against the
 * e2e config server (a config whose rule locks every TV; the checks answer 503 until a test says),
 * its licence stand-in (households as the server keeps them, a household's licence answered to its
 * seated TVs), its backup stand-in, and the browser's fake store. The TV has a device ID
 * (`?device=`) and its backup is on ("Allow"), as a real TV's: its licence key is the device ID's,
 * so a reinstall is the same TV to the server.
 *
 * - **Bought:** Settings › Licence › "Buy a licence" › a One (the TV that buys it is the one it
 *   covers: `licence-reinstall-api.spec.ts` proves that on the real server): the code it made;
 *   licensed with no end.
 * - **Reinstalled:** the backup uploaded, the app's data wiped, the app started again: the backup
 *   comes back with no key pressed, and the code with it; the first check (the checks now say a
 *   TV's own trial is over) comes from the same TV, seated in its household: licensed with no end,
 *   no card. Settings › Licence: licensed with no end, "Show the Lablo code" shows the same code.
 * - **Refunded:** the household's licence taken back, as the server's refund. The TV's token holds
 *   (still licensed, no card) until its next check, which says the trial is over: the card over
 *   the live list, its Buy offering the store's two products again.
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
  config.licence.households.clear();
  config.licence.vouchers.clear();
  config.licence.tvLicences.clear();
  config.licence.receipts.clear();
  // (Tests in one worker share the stand-ins: each reads its own requests.)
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

/** No config run and no backup worker in the database. */
async function appIdle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false))).toBe(true);
}

/** The TV's app data wiped (an uninstall): the database deleted from the gallery page, which opens none. */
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

  test(`bought, then reinstalled: the backup brings the code back and the first check says licensed; refunded: the next check locks (${locale})`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const query = `device=e2e-74b-${tag}-${Date.now()}&locale=${locale}&api=${encodeURIComponent(config.origin)}`;
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);

    /** Settings › Licence, on its first button. */
    const openPage = async (): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
    };
    /** From the page's button `at` to "Close" (the fifth), then out of Settings to the live list. */
    const leave = async (at: number): Promise<void> => {
      for (let i = at + 1; i <= 4; i++) await remote.go(next, `licence/actions/${i}`);
      expect(await text(page, 'licence-close')).toBe(words['action.close']);
      await goSettingsRow(remote, 'OK', 'licence');
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
    };

    let code = '';
    let tvId = '';
    await test.step('Settings › Licence › "Buy a licence" › a One: the code it made; "Done": licensed with no end', async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.purchase = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      // (The page opens on "Buy a licence": step 96k2.)
      await openPage();
      expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
      // Home first, the focus on One: no code yet (step 90b3).
      await remote.go('OK', 'licence-buy/offers/1');
      await remote.press('OK');
      // The box beside the pay button (legal Task 10).
      await agreeAndPay(remote, words['licence.agreePay'].replace('{price}', FAKE_STORE_PRICES.one));
      await expect.poll(() => focus(page), { timeout: 60_000 }).toBe('licence-code/actions/0');
      code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(CODE);
      const posts = config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH);
      expect(posts.map((r) => r.status)).toEqual([200]);
      const body = posts[0]!.body as Record<string, unknown>;
      expect([body.householdId, body.product, body.store]).toEqual([householdKeys(await deriveHouseholdKey(code)).householdId, 'one', 'fake']);
      tvId = String(body.tvId);
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await text(page, 'licence-heading')).toBe(words['licence.one']);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true, kind: 'one' });
      // The focus where "Buy a licence" was: the first button, "Show the Lablo code" now.
      await remote.expectFocus('licence/actions/0');
      await leave(0);
    });

    await test.step('reinstalled: the backup uploaded, the data wiped; "I used Lablo on this TV before" brings it back, the code with it; the first check says licensed, no card', async () => {
      expect(['sent', 'same']).toContain(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup()));
      // From here a check says a TV's own trial is over: a TV the server didn't know would lock.
      config.licence.next = { state: 'locked' };
      const before = config.licence.requests.length;
      await wipe(page);
      await lookForBackup(remote, query);
      // The trial's question comes before the licence chooses this TV's number (and says nothing of starting a trial: it may have had one).
      await welcomeBack(remote, tag === 'ar', 'allow', async (screen) => {
        if (screen === 'trial') await expect(page.getByTestId('onboarding-title')).toHaveText(words['trial.beforeTitle']);
        await page.screenshot({ path: path.join(SHOTS, `licence-reinstall-${tag}-${screen}.png`) });
        // No check goes out before the answers.
        expect(config.licence.requests).toHaveLength(before);
      });
      await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
      await settled(page.getByTestId('live'));
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.ends, v.seats, v.household])), { timeout: 30_000 }).toEqual(['licensed', null, 1, true]);
      // The same TV to the server: its key from the device ID, not a new one.
      const checks = config.licence.requests.slice(before).filter((r) => r.path === LICENCE_CHECK_PATH);
      expect(checks.length).toBeGreaterThan(0);
      expect(checks.map((r) => [(r.body as Record<string, unknown>).tvId, r.status])).toEqual(checks.map(() => [tvId, 200]));
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
      await expect.poll(() => focus(page)).toMatch(/^live\//);
    });

    await test.step('Settings › Licence: licensed with no end; "Show the Lablo code" shows the same code', async () => {
      await openPage();
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
      expect(await text(page, 'licence-heading')).toBe(words['licence.one']);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
      // On "Show the Lablo code", the first button (step 96k2).
      await remote.expectFocus('licence/actions/0');
      await remote.press('OK');
      await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 30_000 });
      expect(await page.getByTestId('licence-code-value').getAttribute('data-code')).toBe(code);
      await page.screenshot({ path: path.join(SHOTS, `licence-reinstall-${tag}-code.png`) });
      await remote.go('OK', 'licence/actions/0');
      await leave(0);
    });

    await test.step('refunded: the token holds until the next check, which says the trial is over: the card, its Buy offering the store again', async () => {
      config.licence.licensed(householdKeys(await deriveHouseholdKey(code)).householdId, null);
      // Until the next check, the token holds: still licensed with no end, no card.
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null });
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
      expect(await checkNow(page)).toMatchObject({ state: 'locked', seats: 1, household: true });
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
      expect(await text(page, 'licence-lock-title')).toBe(words['licence.locked']);
      await page.screenshot({ path: path.join(SHOTS, `licence-reinstall-${tag}-refunded.png`) });
      // (1 TV on the code: the focus on One.)
      await remote.go('OK', 'licence-buy/offers/1');
      expect(await offers(page)).toEqual([
        [words['licence.home'], FAKE_STORE_PRICES.home],
        [words['licence.one'], FAKE_STORE_PRICES.one],
      ]);
      await remote.press('BACK');
      await remote.expectFocus('licence-lock/actions/0');
    });

    expect(errors).toEqual([]);
  });
}
