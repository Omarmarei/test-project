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
import { addXtreamAndWatch, fillXtream, settled, toStartButton, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import type { TvClock } from './tv-clock';
import { installTvClock } from './tv-clock';

/**
 * RELAY step 78x2 (decision 11, ADR-016 §A and §E): a TV that has never had a verified config
 * counts 42 days from its own first start, then shows the lock (`unchecked`). The desktop takes
 * the store build's switch as `?never-online=1`; the TV's clock is moved (e2e/tv-clock.ts).
 *
 * The page aborts the config's fetch and the licence's check, so the TV never reaches a server.
 *
 * - **en and ar:** 42 days on the chip, day 42 a trial, day 43 the card (`unchecked`, on "Check
 *   now", what stays open), and after a restart the card at once. Then the server is reached with
 *   a config whose rule keeps the lock off: the card goes, and stays gone after a restart whose
 *   fetch fails again (the verified copy is kept). That lasts the trial's 42 days from the last
 *   contact (step 98b2), then the card comes again; the same config fetched again lifts it, though
 *   the licence's check still fails, and the next start knows of it.
 * - **"Not now"** (English): the same 42 days, not the "no trial" lock: no rule reached the TV.
 * - **The first start and the clock** (step 98b1, English): first started with its clock 5 days
 *   ahead, then set right, the TV counts its 42 days from the right day, after a restart too; its
 *   clock held still while the app runs 43 days, the card comes by the running time.
 * - **Without the switch** (dev and test runs, English): never a config is `exempt`, as before.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const HOUR = 3_600_000;
const TRIAL_DAYS = 42;
const CONFIG = '**/v1/config';
const CHECK = '**/v1/licence/check';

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
const checkNow = (page: Page): Promise<LabloLicenceView | null> => page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
const configStatus = (page: Page): Promise<string | null> => page.evaluate(() => window.__LABLO_TEST__?.config()?.status ?? null);
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The chip's days, or null with no chip. */
async function chipDays(page: Page): Promise<number | null> {
  const chip = page.getByTestId('live-licence');
  if ((await chip.count()) === 0) return null;
  return Number(await chip.getAttribute('data-days'));
}

/** The page reaches no server: the config's fetch and the licence's check fail. */
async function offline(page: Page): Promise<void> {
  await page.route(CONFIG, (route) => route.abort());
  await page.route(CHECK, (route) => route.abort());
}

/** The TV's trial began at `t0` (from its `ends`) and is now on `day` of it, an hour in. */
const onDay = (tv: TvClock, t0: number, day: number): Promise<void> => tv.set(t0 + (day - 1) * DAY + HOUR);

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;

  test(`never online: 42 days from the first start, then the card (unchecked); a config that keeps the lock off lifts it for 42 days from each contact (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    await offline(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}&never-online=1`);
    await settled(live);

    // Day 1 begins at the licence worker's first run, once this start's fetch has failed.
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    expect(await configStatus(page)).toBe('none');
    const ends = (await licence(page))!.ends!;
    const t0 = ends - TRIAL_DAYS * DAY;
    await expect.poll(() => chipDays(page)).toBe(42);

    await test.step('day 42: still the trial, 1 day left', async () => {
      await onDay(tv, t0, 42);
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(1);
    });

    await test.step('day 43: the card says Lablo needs the internet, on "Check now", and what stays open', async () => {
      await onDay(tv, t0, 43);
      expect(await checkNow(page)).toMatchObject({ state: 'locked', reason: 'unchecked' });
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
      // Step 96k3 (T4): "Check now" first, "Check the connection" next, Buy last.
      expect(await text(page, 'licence-lock-title')).toBe(words['lock.offlineTitle']);
      expect(await page.locator('.licence__buttons [data-testid]').evaluateAll((all) => all.map((one) => one.getAttribute('data-testid')))).toEqual(['lock-check', 'lock-connection', 'lock-have', 'lock-settings', 'lock-buy']);
      expect(await text(page, 'licence-lock-line')).toBe(words['licence.unchecked']);
      expect(await text(page, 'licence-lock-open')).toBe(words['lock.open']);
      await page.screenshot({ path: path.join(SHOTS, `licence-never-online-${tag}-day43.png`) });
    });

    await test.step('after a restart, still never online: the card at once; "Check the connection" loads Settings\' check over it, Back returns', async () => {
      await page.reload();
      await expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.reason])), { timeout: 20_000 }).toEqual(['locked', 'unchecked']);
      // settings.js isn't loaded yet after the restart: its loading screen, then the check.
      await remote.go(tag === 'ar' ? 'LEFT' : 'RIGHT', 'licence-lock/actions/1');
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('connection-check/actions/0');
      await expect(page.getByTestId('connection-internet')).toBeVisible();
      await remote.go('BACK', 'licence-lock/actions/1');
      expect(await text(page, 'licence-lock-title')).toBe(words['lock.offlineTitle']);
    });

    await test.step('the server reached, its config keeps the lock off: the card goes', async () => {
      const block = lockingLicence(TRIAL_DAYS, t0 - DAY);
      config.serve(devSignedAnswer(doc({ expiresAt: t0 + 180 * DAY, licence: { ...block, rules: [{ id: 'e2e-off', match: {}, lock: false, from: t0 - DAY }] } })));
      await page.unroute(CONFIG);
      await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.refreshConfig().then((v) => v?.status ?? null) ?? null), { timeout: 15_000 }).toBe('fresh');
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
      expect(await chipDays(page)).toBeNull();
    });

    await test.step('a restart whose fetch fails again: the kept config holds, exempt', async () => {
      await page.route(CONFIG, (route) => route.abort());
      await page.reload();
      await settled(page.getByTestId('live'));
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
      expect(await configStatus(page)).toBe('cached');
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
    });

    await test.step("no contact since day 43: free on day 84, the card after the trial's 42 days (step 98b2)", async () => {
      await onDay(tv, t0, 84);
      expect((await checkNow(page))?.state).toBe('exempt');
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
      await onDay(tv, t0, 86);
      expect(await checkNow(page)).toMatchObject({ state: 'locked', reason: 'unchecked' });
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      expect(await text(page, 'licence-lock-title')).toBe(words['lock.offlineTitle']);
    });

    await test.step('the same config fetched again, the check still failing: the card goes; the next start, with no fetch, stays free', async () => {
      await page.unroute(CONFIG);
      await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.refreshConfig().then((v) => v?.status ?? null) ?? null), { timeout: 15_000 }).toBe('fresh');
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
      await page.route(CONFIG, (route) => route.abort());
      await page.reload();
      await settled(page.getByTestId('live'));
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
      expect(await configStatus(page)).toBe('cached');
    });

    expect(errors).toEqual([]);
  });
}

test('never online after "Not now": the same 42 days, not the no-trial lock (en-US)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await offline(page);
  const onboarding = await fillXtream(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(config.origin)}&never-online=1`, 'not-now');
  await remote.press('OK');
  await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
  await toStartButton(remote, onboarding);
  await remote.press('OK');
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
  await settled(page.getByTestId('live'));
  await expect.poll(() => chipDays(page)).toBe(42);
  await expect(page.getByTestId('licence-lock')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the first start and the clock: 42 days from the day the clock is set right; the running time counts while the clock stands still (en-US)', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const tv = await installTvClock(page);
  await offline(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(config.origin)}&never-online=1`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
  const ahead = (await licence(page))!.ends! - TRIAL_DAYS * DAY;

  // Today is the clock ahead: the right day is 5 days before it.
  const right = ahead - 5 * DAY;
  await test.step('the clock set right: the 42 days start there, and stay there as it goes on', async () => {
    await tv.set(right + HOUR);
    const view = await checkNow(page);
    expect(view?.state).toBe('trial');
    // (Read by the licence worker's clock, at most a moment after the one set.)
    expect(view!.ends! - (right + HOUR + TRIAL_DAYS * DAY)).toBeGreaterThanOrEqual(0);
    expect(view!.ends! - (right + HOUR + TRIAL_DAYS * DAY)).toBeLessThan(60_000);
    await expect.poll(() => chipDays(page)).toBe(42);

    await tv.set(right + 10 * DAY);
    expect((await checkNow(page))?.ends).toBe(view!.ends);
    await expect.poll(() => chipDays(page)).toBe(33);
    await page.reload();
    await expect.poll(() => licence(page).then((v) => v?.ends ?? null), { timeout: 20_000 }).toBe(view!.ends);
  });

  await test.step('the app runs 43 days while the clock stands still: the card', async () => {
    // (Twice: one jump takes at most 24 days, 32 bits of milliseconds.)
    await page.clock.fastForward(22 * DAY);
    await page.clock.fastForward(21 * DAY);
    await tv.set(right + 10 * DAY);
    expect(await checkNow(page)).toMatchObject({ state: 'locked', reason: 'unchecked' });
    await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
  });
  expect(errors).toEqual([]);
});

test('without the switch (dev and test runs): never a config is exempt, as before (en-US)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await offline(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(config.origin)}`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
  expect(await configStatus(page)).toBe('none');
  expect(await chipDays(page)).toBeNull();
  expect(errors).toEqual([]);
});
