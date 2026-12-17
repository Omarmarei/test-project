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
import { LICENCE_CHECK_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, fillXtream, settled, toStartButton, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { goSettingsRow, toSettingsRow } from './settings-rows';

/**
 * RELAY step 78x1b (decision 11, ADR-016 §A): "Not now" to the TV's ID means no free trial, in
 * English and Arabic, against the e2e config server (a config whose rule locks every TV) and its
 * licence stand-in (503 until the test gives an answer).
 *
 * - **"Not now", then a locking rule:** the trial's question says what it costs (step 96y, S5: the trial's
 *   whole weeks, "Not now (no free trial)"); then the lock card from the first start (the check
 *   fails, the TV's own count has 0 days), its reason `no-trial` and its lines, on Buy, with "Allow
 *   this TV's ID" (step 96y, S6) next; every check says `"trial":false`. The server's `locked` keeps
 *   that line, and Settings › Licence says it too. A Home answer lifts the lock.
 * - **"Allow"** (English): the trial's 12 days, and its check says nothing of a trial.
 *
 * `licence-no-trial-api.spec.ts` sends the flag, and the ID allowed later, to the real API.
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
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  config.licence.next = null;
});

const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const licence = (page: Page): Promise<LabloLicenceView | null> => page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The bodies of the checks the stand-in got from request `from` on, and each one's status. */
function checks(from: number): { body: unknown; status: number }[] {
  return config.licence.requests.slice(from).filter((r) => r.path === LICENCE_CHECK_PATH);
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  // The key towards the reading end, and back.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';

  test(`"Not now", then a locking rule: the lock card from the first start, no free trial (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // The lock on for every TV since yesterday, a 12-day trial; the check fails at first.
    config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
    const from = config.licence.requests.length;

    await test.step('onboarding with "Not now"; "Start watching" meets the card, on Buy, never a trial', async () => {
      const asked: string[] = [];
      const onboarding = await fillXtream(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`, 'not-now', async (screen) => {
        asked.push(screen);
        if (screen !== 'trial') return;
        // 12 days are one whole week: the trial is never said longer than it is.
        await expect(page.getByTestId('onboarding-title')).toHaveText(tag === 'ar' ? 'هل تبدأ فترتك التجريبية المجانية لمدة أسبوع واحد؟' : 'Start your 1-week free trial?');
        await expect(page.getByTestId('trial-why')).toHaveText(words['trial.why']);
        await expect(page.getByTestId('action-0')).toHaveText(words['trial.yes']);
        await expect(page.getByTestId('action-1')).toHaveText(words['trial.no']);
        await page.screenshot({ path: path.join(SHOTS, `licence-no-trial-question-${tag}.png`) });
      });
      expect(asked).toEqual(['trial', 'choices']);
      await remote.press('OK');
      await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
      await toStartButton(remote, onboarding);
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      expect(await licence(page)).toMatchObject({ state: 'locked', reason: 'no-trial', ends: null });
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'no-trial');
      expect(await text(page, 'licence-lock-title')).toBe(words['licence.locked']);
      expect(await text(page, 'licence-lock-line')).toBe(words['lock.noTrial']);
      expect(await text(page, 'licence-lock-allow')).toBe(words['lock.noTrialChange']);
      await expect(page.locator('[data-testid=licence-lock] .licence__buttons .z-button')).toHaveText([words['lock.buy'], words['licence.allow'], words['lock.have'], words['licence.check'], words['settings.open']]);
      // No countdown was ever shown: the header's chip needs a trial.
      await expect(page.getByTestId('live-licence')).toHaveCount(0);
      // Its check went, and said it has no trial.
      await expect.poll(() => checks(from).length, { timeout: 15_000 }).toBeGreaterThan(0);
      for (const check of checks(from)) expect(check.body).toMatchObject({ trial: false });
      await page.screenshot({ path: path.join(SHOTS, `licence-no-trial-${tag}.png`) });
    });

    await test.step('the server says locked: the same line; Settings › Licence says it too', async () => {
      config.licence.next = { state: 'locked' };
      const before = checks(from).length;
      for (let i = 1; i <= 3; i += 1) await remote.go(next, `licence-lock/actions/${i}`);
      await remote.press('OK');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-check', 'checked', { timeout: 15_000 });
      const answered = checks(from).slice(before);
      expect(answered.map((c) => c.status)).toEqual([200]);
      expect(answered[0]!.body).toMatchObject({ trial: false });
      expect(await licence(page)).toMatchObject({ state: 'locked', reason: 'no-trial' });
      expect(await text(page, 'licence-lock-line')).toBe(words['lock.noTrial']);
      await remote.go(next, 'licence-lock/actions/4');
      await remote.go('OK', 'settings/items/0');
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      await expect(page.getByTestId('licence')).toHaveAttribute('data-reason', 'no-trial');
      expect(await text(page, 'licence-heading')).toBe(words['licence.locked']);
      expect(await text(page, 'licence-line')).toBe(words['licence.noTrial']);
      // "Allow this TV's ID" after Buy (step 96y), and no "Make a Lablo code" beside it.
      expect(await page.locator('.licence__buttons [data-testid]').evaluateAll((all) => all.slice(0, 2).map((one) => one.getAttribute('data-testid')))).toEqual(['licence-buy', 'licence-allow-open']);
      await expect(page.getByTestId('licence-make')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-no-trial-page-${tag}.png`) });
      await goSettingsRow(remote, 'BACK', 'licence');
      await remote.go('BACK', 'licence-lock/actions/4');
    });

    await test.step('a check that answers a Home: the card goes, the live list is back', async () => {
      config.licence.next = { state: 'licensed', licence: { kind: 'home' }, seats: 1 };
      await remote.go(back, 'licence-lock/actions/3');
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      expect((await licence(page))?.state).toBe('licensed');
    });

    expect(errors).toEqual([]);
  });
}

test('"Allow": the trial’s 12 days, and the check says nothing of a trial', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
  const from = config.licence.requests.length;
  // A device ID, as a real TV's after "Allow".
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=e2e-78x1b-allow-${Date.now()}&locale=en-US&api=${encodeURIComponent(config.origin)}`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
  await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '12');
  await expect(page.getByTestId('licence-lock')).toHaveCount(0);
  await expect.poll(() => checks(from).length, { timeout: 15_000 }).toBeGreaterThan(0);
  for (const check of checks(from)) expect(check.body).not.toHaveProperty('trial');
  expect(errors).toEqual([]);
});
