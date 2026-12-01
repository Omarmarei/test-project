import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_REDEEM_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * RELAY step 74b: a store reviewer's two vouchers (docs/runbooks/licence.md, "Store reviewers": a
 * `lock` code that shows the locked state, redeemed first, then a `lifetime` code that unlocks the
 * full app), in English and Arabic, against the e2e config server (a config whose rule locks every
 * TV; the checks answer 503 until a test says, so the TV counts its own trial) and its licence
 * stand-in.
 *
 * - **The `lock` code** on a TV in its trial, from Settings › Licence › "Buy a licence" › "I have a
 *   voucher": the server takes it and ends the trial (no licence). The voucher and Buy screens
 *   close; the page says Lablo is locked, with no thanks; Settings stays open (decision 1).
 * - **Back out of Settings** meets the lock card.
 * - **The `lifetime` code** from the card's Buy › "I have a voucher": the card goes, the live list
 *   is back, licensed for life; the next check says so too.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** The reviewer's two codes. */
const LOCK = 'M3RB7KXH2QDA';
const FULL = 'K7Q2M9XW4HTB';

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

/** From the Buy screen's first offer to "I have a voucher", then its field. */
async function toVoucher(remote: RemoteDriver): Promise<void> {
  await remote.go('DOWN', 'licence-buy/offers/1');
  await remote.go('DOWN', 'licence-buy/actions/0');
  await remote.go('OK', 'licence-voucher/field/0');
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`a store reviewer's two codes: the lock code locks the TV with no thanks, then the lifetime code lifts the lock (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    const screen = page.getByTestId('licence-voucher-screen');
    const redeems = (): Array<[unknown, number]> => config.licence.requests.filter((r) => r.path === LICENCE_REDEEM_PATH).map((r) => [(r.body as Record<string, unknown>).code, r.status]);

    await test.step('the lock code from Settings › Licence › "Buy a licence" › "I have a voucher": the screens close, the page says locked, no thanks', async () => {
      config.licence.voucher(LOCK, 'lock');
      // The server ends the trial: a TV with no licence is locked.
      config.licence.redeem = { state: 'locked' };
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      for (let i = 1; i <= 3; i++) await remote.go(next, `licence/actions/${i}`);
      expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
      await remote.go('OK', 'licence-buy/offers/0');
      await toVoucher(remote);
      await typeVoucher(remote, screen, LOCK.replace(/(.{4})(?=.)/g, '$1 '));
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'locked');
      expect(await text(page, 'licence-heading')).toBe(words['licence.locked']);
      await expect(page.getByTestId('licence-bought-line')).toHaveCount(0);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-check', 'licence-make', 'licence-join', 'licence-buy', 'licence-close']);
      expect(await licence(page)).toMatchObject({ state: 'locked', reason: 'over' });
      expect(redeems()).toEqual([[LOCK, 200]]);
      // Used up, and no licence kept for the TV.
      expect([config.licence.vouchers.get(LOCK), config.licence.tvLicences.size]).toEqual([null, 0]);
      // Settings stays open under the lock (decision 1).
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-reviewer-${tag}-lock-code.png`) });
    });

    await test.step('Back out of Settings: the lock card', async () => {
      // The server's later checks: the trial is over.
      config.licence.next = { state: 'locked' };
      await remote.go('BACK', settingsRow('licence'));
      await remote.press('BACK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
      expect(await text(page, 'licence-lock-title')).toBe(words['licence.locked']);
    });

    await test.step('the lifetime code from the card\'s Buy › "I have a voucher": the card goes, the live list is back, licensed for life', async () => {
      config.licence.voucher(FULL, { kind: 'lifetime' });
      await remote.go('OK', 'licence-buy/offers/0');
      await toVoucher(remote);
      await typeVoucher(remote, screen, FULL.toLowerCase());
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^live\//);
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, reason: null });
      expect(redeems()).toEqual([
        [LOCK, 200],
        [FULL, 200],
      ]);
      // The next check: still lifetime (the TV's own licence).
      expect(await checkNow(page)).toMatchObject({ state: 'licensed', ends: null });
      await expect(page.getByTestId('licence-lock-screen')).toHaveCount(0);
    });

    expect(errors).toEqual([]);
  });
}
