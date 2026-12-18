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
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_PURCHASE_PATH, lockingLicence, webEveryTv } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { misfits } from './text-fit';
import { agreeAndPay, answerShare } from './tv-answers';

/**
 * RELAY step 78w4b2b: "Buy on your phone" with the switch on, against the e2e config server. Its
 * config locks every TV and carries `licence.web` (`webEveryTv`): the dev rule lives in the tests'
 * own signed configs, never in the committed config/config.json (runbook config.md). The
 * stand-in's `licensed()` plays the website's payment (step 78w4a: the pingback licenses the
 * household); e2e/licence-phone-api.spec.ts opens the QR's link as a phone against the real API.
 *
 * - **The switch on** (en and ar): the Buy screen's buttons "Buy on your phone", "I have a
 *   voucher", Close; OK makes the household (one create), then the QR screen over Buy: the page
 *   `<API base>/buy?h=<household>&lang=<the TV's language>`, the address typed beside it, left to
 *   right, the waiting line, a check at once. Close goes back to "Buy on your phone" and the
 *   checks go on; OK again runs the create run again (the same household) and shows the same
 *   page. The licence paid on the
 *   phone (a Home): the QR screen goes by itself, the code the create made, then the page's
 *   licence with no end and thanks. Nothing posted to the purchase route.
 * - **The payment start refused** (en): a country where Lablo isn't offered, then a server that can't
 *   answer: no QR, the line says nothing was paid and why, no check follows; the server's yes
 *   shows the QR.
 * - **The switch off** (a rule that says off; no rule at all is licence-buy.spec.ts's config):
 *   today's Buy screen, "I have a voucher" and Close.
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
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  config.licence.next = null;
  config.licence.household = null;
  config.licence.payment = null;
  config.licence.households.clear();
  config.licence.tvLicences.clear();
  // (Tests in one worker share the stand-in: each reads its own requests.)
  config.licence.requests.length = 0;
});

/** The config every TV locks under, with the website's QR `on` or off for every TV. */
function serveWeb(on: boolean): void {
  config.serve(devSignedAnswer(doc({ licence: { ...lockingLicence(42, Date.now() - DAY), web: webEveryTv(on) } })));
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));
const checks = (): number => config.licence.requests.filter((r) => r.path === LICENCE_CHECK_PATH).length;
const creates = (): number[] => config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH).map((r) => r.status);

/** The app on the config server, on the live list, its trial known. */
async function onTrial(page: Page, remote: RemoteDriver, locale: string): Promise<void> {
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
}

/** Settings › Licence › "Buy a licence" (the page opens on it: step 96k2), the focus on One (Home first, no code: step 90b3). */
async function openBuy(remote: RemoteDriver, next: 'LEFT' | 'RIGHT'): Promise<void> {
  await openSettings(remote, next);
  await toSettingsRow(remote, 'licence');
  await remote.go('OK', 'licence/actions/0');
  await remote.go('OK', 'licence-buy/offers/1');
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

  test(`"Buy on your phone": the QR of the household's page; Close keeps the checks going; the licence paid on the phone ends the wait: the code it made, the thanks (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    serveWeb(true);
    await onTrial(page, remote, locale);
    const phone = page.getByTestId('licence-phone');
    const buttons = '.licence__buttons [data-testid]';

    await test.step('Settings › Licence › "Buy a licence": "Buy on your phone" first, before "I have a voucher"', async () => {
      await openBuy(remote, next);
      expect(await testIds(page, buttons)).toEqual(['licence-buy-phone', 'licence-buy-voucher', 'licence-buy-close']);
      expect(await text(page, 'licence-buy-phone')).toBe(words['licence.phone']);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `licence-phone-${tag}-buy.png`) });
    });

    let id = '';
    let link = '';
    await test.step("OK: one create, then the QR screen: the household's page in the TV's language, the address typed beside it, a check at once", async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      const before = checks();
      await remote.go('DOWN', 'licence-buy/actions/0');
      await remote.press('OK');
      // Its box first (legal Task 10): "Buy on your phone" as the choice, "I agree and pay on my phone"; nothing sent before it.
      await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-phase', 'agree');
      expect(await text(page, 'licence-buy-choice')).toBe(words['licence.phone']);
      expect(creates()).toEqual([]);
      await agreeAndPay(remote, words['licence.agreePhone']);
      await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-phone/actions/0');
      id = household();
      link = `${config.origin}/buy?h=${id}&lang=${tag}`;
      await expect(phone).toHaveAttribute('data-link', link);
      await expect(phone).toHaveAttribute('data-phase', 'waiting');
      expect(await text(page, 'licence-phone-title')).toBe(words['licence.phone']);
      expect(await text(page, 'licence-phone-body')).toBe(words['licence.phoneBody']);
      expect(await text(page, 'licence-phone-address')).toBe(`${config.origin.replace(/^http:\/\//, '')}/buy`);
      await expect(page.getByTestId('licence-phone-address')).toHaveAttribute('dir', 'ltr');
      expect(await text(page, 'licence-phone-state')).toBe(words['licence.phoneWaiting']);
      expect(await testIds(page, '.pair__actions [data-testid]')).toEqual(['licence-phone-close']);
      await expect(page.getByTestId('pair-qr')).toBeVisible();
      expect(creates()).toEqual([200]);
      await expect.poll(checks, { timeout: 15_000 }).toBeGreaterThan(before);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `licence-phone-${tag}-qr.png`) });
    });

    await test.step('Close: back on "Buy on your phone", and the checks go on (one every 10 s)', async () => {
      await remote.go('OK', 'licence-buy/actions/0');
      await expect(phone).toHaveCount(0);
      expect(await testIds(page, buttons)).toEqual(['licence-buy-phone', 'licence-buy-voucher', 'licence-buy-close']);
      const before = checks();
      await expect.poll(checks, { timeout: 25_000 }).toBeGreaterThan(before);
      await expect(phone).toHaveCount(0);
    });

    await test.step('OK again: the create run again, for the same household, and the same page; the licence paid on the phone: the QR screen goes by itself, the code the create made', async () => {
      await remote.press('OK');
      await agreeAndPay(remote, words['licence.agreePhone']);
      await remote.expectFocus('licence-phone/actions/0', 30_000);
      await expect(phone).toHaveAttribute('data-link', link);
      expect(creates()).toEqual([200, 200]);
      expect(config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH).map((r) => (r.body as Record<string, unknown>).householdId)).toEqual([id, id]);
      expect(household()).toBe(id);
      config.licence.licensed(id, { kind: 'home' });
      await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-code/actions/0');
      await expect(phone).toHaveCount(0);
      const code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(CODE);
      expect(householdKeys(await deriveHouseholdKey(code)).householdId).toBe(id);
    });

    await test.step('"Done": the page says licensed with no end, and thanks', async () => {
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await text(page, 'licence-heading')).toBe(words['licence.home']);
      expect(await text(page, 'licence-bought-line')).toBe(words['licence.thanks']);
      expect(await licence(page)).toMatchObject({ state: 'licensed', ends: null, seats: 1, household: true });
      await page.screenshot({ path: path.join(SHOTS, `licence-phone-${tag}-thanks.png`) });
      await goSettingsRow(remote, 'BACK', 'licence');
    });

    // The website told the server; the TV posted no purchase.
    expect(config.licence.requests.filter((r) => r.path === LICENCE_PURCHASE_PATH)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('the payment start refused: no QR, nothing paid, and why; the server\'s yes shows it (en-US)', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  serveWeb(true);
  await onTrial(page, remote, 'en-US');
  await openBuy(remote, 'RIGHT');
  await remote.go('DOWN', 'licence-buy/actions/0');
  config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  const buy = page.getByTestId('licence-buy');
  for (const [answer, notice, line] of [
    [{ status: 403, error: 'not_offered' }, 'not-offered', ENGLISH['licence.buyNotOffered']],
    [{ status: 503, error: 'down' }, 'no-answer', ENGLISH['licence.buyNoAnswer']],
  ] as const) {
    await test.step(`${answer.status}: ${notice}`, async () => {
      config.licence.payment = answer;
      await remote.press('OK');
      await agreeAndPay(remote, ENGLISH['licence.agreePhone']);
      await expect(buy).toHaveAttribute('data-notice', notice, { timeout: 30_000 });
      await expect(buy).toHaveAttribute('data-phase', 'ready');
      expect(await text(page, 'licence-buy-notice')).toBe(line);
      await remote.expectFocus('licence-buy/actions/0');
      await expect(page.getByTestId('licence-phone')).toHaveCount(0);
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `licence-phone-en-${notice}.png`) });
    });
  }
  config.licence.payment = null;
  await remote.press('OK');
  await agreeAndPay(remote);
  await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-phone/actions/0');
  await expect(page.getByTestId('pair-qr')).toBeVisible();
  // (The two refusals, as the browser logs them.)
  expect(errors.filter((e) => !/status of (403|503)/.test(e))).toEqual([]);
});

test('the switch off: a rule that says off leaves today\'s Buy screen, "I have a voucher" and Close (en-US)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  serveWeb(false);
  await onTrial(page, remote, 'en-US');
  await openBuy(remote, 'RIGHT');
  await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-count', '2');
  expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy-voucher', 'licence-buy-close']);
  await remote.go('DOWN', 'licence-buy/actions/0');
  expect(await text(page, 'licence-buy-voucher')).toBe(ENGLISH['licence.voucher']);
  expect(creates()).toEqual([]);
  expect(errors).toEqual([]);
});
