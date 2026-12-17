import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_ROWS, SETTINGS_TRIAL, goSettingsRow, openSettings, shownSettingsRows } from './settings-rows';

/**
 * RELAY step 72b: the licence's countdown and its Settings page, in English and Arabic, against
 * the e2e config server: a config whose rule locks every TV (12 days' trial), and a licence check
 * that answers 503 until the test gives a token (`tools/engines/src/licence-stand-in.ts`, signed
 * with the dev licence key the config lists).
 *
 * - With no token the TV counts its own trial from its first start (ADR-016 §E): "Free trial:
 *   12 days" in the live header's meta slot, from day 1 (step 96h1: a trial reads as one).
 * - Settings' last row "Licence" opens licence.js's page: "Free trial", its days and end, "Check
 *   now" (it fails: 503), "Close".
 * - A pass (a voucher's) with 3 days left and 2 TVs: the page says so, and the header's chip says
 *   "1-year pass: 3 days" (`data-kind` "pass", `data-urgent`: its last week). A Home (no end): no chip, the meta line back. The lock off for this TV
 *   (`exempt`): no chip, and no "Licence" row at the next opening.
 * - Each check carries exactly the four fields, and the terms agreed to until one is answered (ADR-016 §A: no plaintext).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;

let app: MockServer;
let host: string;
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
  // The lock on for every TV since yesterday: a TV first seen today gets the whole 12 days.
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});

function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

/** A licence check now, through the app's schedule (the stand-in answers what the test set). */
function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const says =
    tag === 'ar'
      ? { trial: 'تجربة مجانية: 12 يومًا', pass: 'ترخيص لمدة سنة: 3 أيام', left: 'تبقّى 12 يومًا، حتى ', passLeft: 'تبقّى 3 أيام، حتى ', seats: 'أجهزة التلفاز على رمز لابلو: 2 من 5' }
      : { trial: 'Free trial: 12 days', pass: '1-year pass: 3 days', left: '12 days left, until ', passLeft: '3 days left, until ', seats: 'TVs on your Lablo code: 2 of 5' };

  test(`the licence's countdown and its page: a trial from day 1, a pass's last days, a Home, the lock off (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    config.licence.next = null;
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);

    await test.step('no token (the check fails): the TV counts its own 12 days, shown in the header from day 1', async () => {
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
      const chip = page.getByTestId('live-licence');
      await expect(chip).toHaveAttribute('data-kind', 'trial');
      await expect(chip).toHaveAttribute('data-days', '12');
      expect(await text(page, 'live-licence')).toBe(says.trial);
      // The chip in the meta line's place.
      await expect(page.getByTestId('live-meta')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-${tag}-chip.png`) });
    });

    await test.step('Settings: "Licence" is the first row in the trial (step 96d, T3); OK opens licence.js\'s page on "Check now"', async () => {
      await openSettings(remote, next);
      await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_ROWS.length));
      expect(await shownSettingsRows(remote)).toEqual(SETTINGS_TRIAL);
      expect(SETTINGS_TRIAL[0]).toBe('licence');
      await expect(page.getByTestId('settings-licence')).toHaveAttribute('data-state', 'focused');
      expect(stripIsolates((await page.locator('[data-testid=settings-licence] .settings__name').textContent()) ?? '')).toBe(words['settings.licence']);
      expect(stripIsolates((await page.locator('[data-testid=settings-licence] .settings__hint').textContent()) ?? '')).toBe(words['settings.licenceHint']);
      await remote.go('OK', 'licence/actions/0');
      const shown = page.getByTestId('licence');
      await expect(shown).toHaveAttribute('data-state', 'trial');
      expect(await text(page, 'licence-title')).toBe(words['settings.licence']);
      expect(await text(page, 'licence-heading')).toBe(words['licence.trial']);
      expect(await text(page, 'licence-line')).toContain(says.left);
      await expect(page.getByTestId('licence-seats')).toHaveCount(0);
      await expect(page.getByTestId('licence-check-line')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-${tag}-page.png`) });
    });

    await test.step('"Check now": "Checking…", then that it couldn\'t (503)', async () => {
      const before = config.licence.requests.length;
      // The page opened on "Buy a licence" (step 96k2, T3); "Check now" is just before "Close".
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-make', 'licence-join', 'licence-check', 'licence-close']);
      for (let i = 1; i <= 3; i++) await remote.go(next, `licence/actions/${i}`);
      await remote.press('OK');
      await expect(page.getByTestId('licence')).toHaveAttribute('data-check', 'failed', { timeout: 15_000 });
      expect(await text(page, 'licence-check-line')).toBe(words['licence.checkFailed']);
      expect(config.licence.requests.length).toBeGreaterThan(before);
    });

    await test.step('a pass (a voucher\'s) with 3 days left on 2 TVs: the page, then the header\'s chip', async () => {
      // (Exactly 3 days from now: the page counts on the time it paints, so it reads 3, not 4.)
      config.licence.next = { state: 'licensed', licence: { kind: 'pass', until: Date.now() + 3 * DAY }, seats: 2 };
      await remote.press('OK');
      await expect(page.getByTestId('licence')).toHaveAttribute('data-check', 'checked', { timeout: 15_000 });
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
      expect(await text(page, 'licence-heading')).toBe(words['licence.pass']);
      expect(await text(page, 'licence-line')).toContain(says.passLeft);
      expect(await text(page, 'licence-seats')).toBe(says.seats);
      expect(await text(page, 'licence-check-line')).toBe(words['licence.checked']);
      await page.screenshot({ path: path.join(SHOTS, `licence-${tag}-pass.png`) });
      // "Buy a licence" first (step 74a3: a pass can still become a One or a Home), then "Type a Lablo code"
      // (step 73b1: two TVs, no code kept here); the focus stayed on "Check now" (step 96k2). "Close" back to
      // its row, then the live screen.
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-join', 'licence-check', 'licence-close']);
      expect(await text(page, 'licence-buy')).toBe(words['licence.buy']);
      await remote.expectFocus('licence/actions/2');
      await remote.go(next, 'licence/actions/3');
      await goSettingsRow(remote, 'OK', 'licence');
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-kind', 'pass');
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '3');
      expect(await text(page, 'live-licence')).toBe(says.pass);
      // A pass's last week is urgent too (step 96h1).
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-urgent', 'true');
    });

    await test.step('a Home: no chip, the meta line back', async () => {
      config.licence.next = { state: 'licensed', licence: { kind: 'home' }, seats: 1 };
      await expect.poll(() => checkNow(page).then((v) => (v === null ? null : [v.state, v.ends])), { timeout: 15_000 }).toEqual(['licensed', null]);
      await expect(page.getByTestId('live-licence')).toHaveCount(0);
      await expect(page.getByTestId('live-meta')).toBeVisible();
    });

    await test.step('the lock off for this TV (exempt): no chip, and no "Licence" row at the next opening', async () => {
      config.licence.next = { state: 'exempt' };
      await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('exempt');
      await expect(page.getByTestId('live-licence')).toHaveCount(0);
      await openSettings(remote, next);
      await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_ROWS.length - 1));
      await expect(page.getByTestId('settings-licence')).toHaveCount(0);
    });

    await test.step('each check carried exactly the TV\'s four fields, with what it agreed to until one was answered', async () => {
      expect(config.licence.requests.length).toBeGreaterThanOrEqual(4);
      for (const request of config.licence.requests) {
        const body = request.body as Record<string, unknown>;
        expect(Object.keys(body).filter((key) => key !== 'agreed').sort()).toEqual(['appVersion', 'platform', 'secret', 'tvId']);
        expect(body['platform']).toBe('browser');
      }
      // (agreement.spec.ts reads what it says.)
      expect(config.licence.requests.at(-1)!.body).not.toHaveProperty('agreed');
    });

    expect(errors).toEqual([]);
  });
}
