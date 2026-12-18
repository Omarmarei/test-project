import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, sealSeatLabel, toBase64Url } from '@lablo/crypto';
import { SEAT_REMOVALS_DAYS } from '@lablo/protocol/licence';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_REFUND_PATH, LICENCE_SEAT_PATH, LICENCE_SEAT_REMOVE_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled } from './onboard';
import { goSettingsRow, openSettings, toSettingsRow } from './settings-rows';
import { agreeAndPay, answerShare } from './tv-answers';
import type { Tv } from './two-tvs';
import { checkNow, focus, licence, makeCode, openTvs, text, toButton, tvOn, typeIn } from './two-tvs';

/**
 * Settings › Licence after a payment, against the e2e config server's stand-in:
 *
 * - **"Ask for your money back"** (English and Arabic): a One bought on the TV whose token says the
 *   days still run. It asks first, with the last day; "Keep my licence" sends nothing; the server
 *   out of reach says so and can be tried again; asked, the page says what happens and the button
 *   is gone, also after a restart. Asked a day too late: nothing was asked for, and no button.
 * - **"Make a new code"** (both languages): it asks first; the TV leaves the old code and shows the
 *   new one, then asks what to share. The licence stays with the old code until support moves it;
 *   once moved, the next check says licensed. Past the five removals it says from when, and the old
 *   code stays.
 * - **A replaced code** says so and is forgotten: typed on another TV, and kept on a TV that was on
 *   it when its licence moved.
 *
 * A licence counted as used needs a stream that plays: `player-media.spec.ts`.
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
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  const { licence: standIn } = config;
  standIn.next = null;
  standIn.household = null;
  standIn.join = null;
  standIn.purchase = null;
  standIn.refund = null;
  standIn.households.clear();
  standIn.receipts.clear();
  // (Tests in one worker share the stand-in: each reads its own requests.)
  standIn.requests.length = 0;
});

const buttons = (page: Page): Promise<string[]> => page.locator('.licence__buttons [data-testid]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));
const posts = (to: string) => config.licence.requests.filter((r) => r.path === to);
const idOf = async (code: string): Promise<string> => householdKeys(await deriveHouseholdKey(code)).householdId;
/** A day as the TV writes it in full, in `tv`'s language (Latin digits in Arabic too). */
const fullDate = (tv: Tv, at: number): string => new Intl.DateTimeFormat(`${tv.locale}-u-nu-latn`, { dateStyle: 'full' }).format(new Date(at));
/** The line `id` is a warning, in the warning's colour. */
const warns = async (page: Page, id: string): Promise<void> => {
  await expect(page.getByTestId(id)).toHaveAttribute('data-tone', 'warn');
  const [drawn, warning] = await page.getByTestId(id).evaluate((node) => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--color-warn)';
    document.body.appendChild(probe);
    const found = [getComputedStyle(node).color, getComputedStyle(probe).color];
    probe.remove();
    return found;
  });
  expect(drawn).toBe(warning);
};

/** The TV set up from the mock, its trial counted by itself. */
async function start(tv: Tv): Promise<string> {
  const query = `locale=${tv.locale}&api=${encodeURIComponent(config.origin)}`;
  const live = await addXtreamAndWatch(tv.remote, { host, username: U, password: P }, query);
  await settled(live);
  await expect.poll(() => licence(tv.page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
  return `/?${query}`;
}

/** Settings › Licence, on its first button. */
async function openPage(tv: Tv): Promise<void> {
  await openSettings(tv.remote, tv.next);
  await toSettingsRow(tv.remote, 'licence');
  await tv.remote.go('OK', 'licence/actions/0');
}

for (const locale of ['en-US', 'ar-SA'] as const) {
  test(`the money asked back on the Licence page: the question, its last day, no answer, then asked; a day too late (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const tv = tvOn('TV', page, locale);
    const { remote, next, words, tag } = tv;
    const url = await start(tv);
    const sure = page.getByTestId('licence-sure');
    const until = Date.now() + 10 * DAY;
    const bought = { state: 'licensed', licence: { kind: 'one' } } as const;

    await test.step('a One bought on this TV: while its days run the page has "Ask for your money back"', async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.purchase = { ...bought, refund: { state: 'open', until } };
      await openPage(tv);
      await remote.go('OK', 'licence-buy/offers/1');
      await remote.press('OK');
      // The box beside the pay button (legal Task 10).
      await agreeAndPay(remote);
      await remote.expectFocus('licence-code/actions/0', 60_000);
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await buttons(page)).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-refund', 'licence-check', 'licence-close']);
      expect(await text(page, 'licence-refund')).toBe(words['licence.refund']);
      await page.screenshot({ path: path.join(SHOTS, `licence-refund-${tag}-page.png`) });
    });

    await test.step('it asks first, with the last whole day; "Keep my licence" goes back, and nothing was sent', async () => {
      await toButton(tv, 'licence-refund');
      await remote.go('OK', 'licence-sure/actions/0');
      expect(await text(page, 'licence-sure-title')).toBe(words['licence.refundTitle']);
      expect(await text(page, 'licence-sure-body')).toBe(words['licence.refundBody']);
      expect(await text(page, 'licence-sure-note')).toBe(words['licence.refundUntil']!.replace('{date}', fullDate(tv, until - DAY)));
      expect([await text(page, 'licence-sure-yes'), await text(page, 'licence-sure-no')]).toEqual([words['licence.refundYes'], words['licence.refundNo']]);
      await page.screenshot({ path: path.join(SHOTS, `licence-refund-${tag}-sure.png`) });
      await remote.go(next, 'licence-sure/actions/1');
      await remote.go('OK', 'licence/actions/3');
      expect(posts(LICENCE_REFUND_PATH)).toEqual([]);
    });

    await test.step('asked with the server out of reach: it says so and stays, then the same button asks again', async () => {
      await remote.go('OK', 'licence-sure/actions/0');
      await remote.press('OK');
      await expect(sure).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
      expect(await text(page, 'licence-sure-line')).toBe(words['licence.refundFailed']);
      await warns(page, 'licence-sure-line');
      await remote.expectFocus('licence-sure/actions/0');
      config.licence.refund = { ...bought, refund: { state: 'asked' } };
      config.licence.next = { ...bought, refund: { state: 'asked' } };
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 30_000 }).toMatch(/^licence\/actions\//);
      expect(posts(LICENCE_REFUND_PATH).map((r) => r.status)).toEqual([503, 200]);
      // The TV's own four fields and nothing more: the server knows what this TV bought.
      expect(Object.keys(posts(LICENCE_REFUND_PATH)[1]!.body as object).sort()).toEqual(['appVersion', 'platform', 'secret', 'tvId']);
    });

    await test.step('the page says it was asked for and what comes next; no button, still licensed; the same after a restart', async () => {
      for (const restarted of [false, true]) {
        if (restarted) {
          await page.goto(url);
          await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
          await expect.poll(() => licence(page).then((v) => v?.refund ?? null), { timeout: 20_000 }).toEqual({ state: 'asked' });
          await openPage(tv);
        }
        expect(await text(page, 'licence-refund-line')).toBe(words['licence.refundAsked']);
        expect(await text(page, 'licence-heading')).toBe(words['licence.one']);
        expect(await buttons(page)).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
      }
      await page.screenshot({ path: path.join(SHOTS, `licence-refund-${tag}-asked.png`) });
    });

    await test.step('asked when the days ended meanwhile: nothing was asked for, one button, and the page offers it no more', async () => {
      config.licence.next = { ...bought, refund: { state: 'open', until } };
      expect((await checkNow(page))?.refund).toEqual({ state: 'open', until });
      await toButton(tv, 'licence-refund');
      await remote.go('OK', 'licence-sure/actions/0');
      config.licence.refund = { status: 409 };
      config.licence.next = bought;
      await remote.press('OK');
      await expect(sure).toHaveAttribute('data-state', 'late', { timeout: 30_000 });
      expect(await text(page, 'licence-sure-line')).toBe(words['licence.refundLate']);
      await warns(page, 'licence-sure-line');
      await expect(page.getByTestId('licence-sure-yes')).toHaveCount(0);
      // (The check after it says no days run: no last day stands under the question.)
      await expect(page.getByTestId('licence-sure-note')).toHaveCount(0);
      expect(await text(page, 'licence-sure-no')).toBe(words['action.close']);
      await remote.press('OK');
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await buttons(page)).toEqual(['licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
      await expect(page.getByTestId('licence-refund-line')).toHaveCount(0);
    });
    expect(tv.errors).toEqual([]);
  });

  test(`a new Lablo code for one that others know: asked first, the old seat freed, the new code shown; licensed once support moved it (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const tv = tvOn('TV', page, locale);
    const { remote, next, words, tag } = tv;
    await start(tv);
    const sure = page.getByTestId('licence-sure');
    const trial = { state: 'trial', trialEnds: Date.now() + 40 * DAY } as const;
    config.licence.household = trial;
    config.licence.next = trial;
    const old = await makeCode(tv);
    const oldId = await idOf(old);
    config.licence.licensed(oldId, { kind: 'home' });
    expect(await checkNow(page)).toMatchObject({ state: 'licensed', seats: 1, household: true });

    await test.step('it asks first; Back leaves everything as it was', async () => {
      await toButton(tv, 'licence-renew');
      expect(await text(page, 'licence-renew')).toBe(words['licence.renew']);
      await remote.go('OK', 'licence-sure/actions/0');
      expect(await text(page, 'licence-sure-title')).toBe(words['licence.renewTitle']);
      expect(await text(page, 'licence-sure-body')).toBe(words['licence.renewBody']);
      expect(await text(page, 'licence-sure-note')).toBe(words['licence.renewNext']);
      expect([await text(page, 'licence-sure-yes'), await text(page, 'licence-sure-no')]).toEqual([words['licence.renew'], words['action.cancel']]);
      await page.screenshot({ path: path.join(SHOTS, `licence-renew-${tag}-sure.png`) });
      await remote.go('BACK', 'licence/actions/2');
      expect([posts(LICENCE_SEAT_REMOVE_PATH), posts(LICENCE_HOUSEHOLD_PATH).length]).toEqual([[], 1]);
    });

    await test.step('five TVs left the old code in 30 days: it says from when one more may, and the old code stays', async () => {
      const removals = config.licence.households.get(oldId)!.removals;
      const first = Date.now() - 20 * DAY;
      removals.push(first, ...[15, 10, 5, 1].map((days) => Date.now() - days * DAY));
      await remote.go('OK', 'licence-sure/actions/0');
      await remote.press('OK');
      await expect(sure).toHaveAttribute('data-state', 'capped', { timeout: 60_000 });
      expect(await text(page, 'licence-sure-line')).toBe(words['licence.removeCapped']!.replace('{date}', fullDate(tv, first + SEAT_REMOVALS_DAYS * DAY)));
      await warns(page, 'licence-sure-line');
      await expect(page.getByTestId('licence-sure-yes')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-renew-${tag}-capped.png`) });
      await remote.press('OK');
      await remote.expectFocus('licence/actions/2');
      expect(posts(LICENCE_HOUSEHOLD_PATH)).toHaveLength(1);
      expect(await licence(page)).toMatchObject({ state: 'licensed', seats: 1, household: true });
      await toButton(tv, 'licence-show');
      await remote.go('OK', 'licence-code/actions/0');
      await expect(page.getByTestId('licence-code-value')).toHaveAttribute('data-code', old);
      await remote.go('OK', 'licence/actions/0');
      removals.splice(0);
    });

    let code = '';
    await test.step('made: the old seat is freed first, then the new code is made and shown, then what it shares is asked', async () => {
      await toButton(tv, 'licence-renew');
      await remote.go('OK', 'licence-sure/actions/0');
      const before = config.licence.requests.length;
      await remote.press('OK');
      await remote.expectFocus('licence-code/actions/0', 60_000);
      code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(/^[0-9A-Z]{26}$/);
      expect(code).not.toBe(old);
      const newId = await idOf(code);
      const run = config.licence.requests.slice(before).filter((r) => r.path === LICENCE_SEAT_REMOVE_PATH || r.path === LICENCE_HOUSEHOLD_PATH);
      expect(run.map((r) => [r.path, (r.body as { householdId: string }).householdId, r.status])).toEqual([
        [LICENCE_SEAT_REMOVE_PATH, oldId, 200],
        [LICENCE_HOUSEHOLD_PATH, newId, 200],
      ]);
      expect([config.licence.households.get(oldId)!.seats.length, config.licence.households.get(newId)!.seats.length]).toEqual([0, 1]);
      for (const request of config.licence.requests.slice(before)) expect(leaks(JSON.stringify(request.body), [old, code, toBase64Url(await deriveHouseholdKey(code))]), request.path).toEqual([]);
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
    });

    await test.step('the page says what to do with it; the licence stays with the old code until support moves it, then the next check brings it', async () => {
      expect(await text(page, 'licence-household-line')).toBe(words['licence.renewed']);
      expect(await text(page, 'licence-heading')).toBe(words['licence.trial']);
      await page.screenshot({ path: path.join(SHOTS, `licence-renew-${tag}-done.png`) });
      config.licence.replaced(oldId, await idOf(code));
      expect(await checkNow(page)).toMatchObject({ state: 'licensed', seats: 1, household: true });
      await expect.poll(() => text(page, 'licence-heading')).toBe(words['licence.home']);
      await openTvs(tv, 1);
      await remote.press('BACK');
    });
    expect(tv.errors).toEqual([]);
  });
}

test('a replaced Lablo code says so and is forgotten: kept on a TV that was on it, then typed (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const tv = tvOn('TV', page, 'en-US');
  const { remote, words } = tv;
  await start(tv);
  const trial = { state: 'trial', trialEnds: Date.now() + 40 * DAY } as const;
  config.licence.household = trial;
  config.licence.next = trial;
  const old = await makeCode(tv);
  const oldId = await idOf(old);
  // Another TV of the household made the new code, and support moved the licence to it.
  const other = householdKeys(await deriveHouseholdKey('7ABCDEFGHJKMNPQRSTVWXYZ012'));
  config.licence.seat(other.householdId, other.auth, sealSeatLabel('Kitchen TV', other.labelKey));
  config.licence.replaced(oldId, other.householdId);

  await test.step('"Add this TV" with the kept code: it was replaced, and the TV may make or type another', async () => {
    expect(await checkNow(page)).toMatchObject({ state: 'trial', seats: 0, household: true });
    await expect.poll(() => buttons(page)).toEqual(['licence-buy', 'licence-add', 'licence-join', 'licence-check', 'licence-close']);
    await toButton(tv, 'licence-add');
    const before = posts(LICENCE_HOUSEHOLD_PATH).length;
    await remote.press('OK');
    await expect(page.getByTestId('licence-household-line')).toHaveText(words['licence.replaced']!, { timeout: 60_000 });
    await warns(page, 'licence-household-line');
    expect(posts(LICENCE_HOUSEHOLD_PATH).slice(before).map((r) => r.status)).toEqual([410]);
    expect(await licence(page)).toMatchObject({ seats: 0, household: false });
    expect(await buttons(page)).toEqual(['licence-buy', 'licence-make', 'licence-join', 'licence-check', 'licence-close']);
    await page.screenshot({ path: path.join(SHOTS, 'licence-replaced-en-page.png') });
  });

  await test.step('typed: the same words under the field, the focus back on it, no code kept', async () => {
    await toButton(tv, 'licence-join');
    await remote.go('OK', 'licence-link/actions/0');
    await remote.go('OK', 'licence-join/field/0');
    await typeIn(remote, page.getByTestId('licence-join-screen'), 'licence-join', 'licence-join-code', old);
    await remote.press('OK');
    await expect(page.getByTestId('licence-join')).toHaveAttribute('data-notice', 'replaced', { timeout: 60_000 });
    expect(stripIsolates((await page.getByTestId('licence-join-notice').textContent()) ?? '')).toBe(words['licence.replaced']);
    await remote.expectFocus('licence-join/field/0');
    expect(posts(LICENCE_SEAT_PATH).map((r) => r.status)).toEqual([410]);
    expect(await licence(page)).toMatchObject({ seats: 0, household: false });
    await page.screenshot({ path: path.join(SHOTS, 'licence-replaced-en-typed.png') });
  });

  await test.step('a code made afresh then works, and it is another one', async () => {
    await remote.press('BACK');
    await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
    await toButton(tv, 'licence-make');
    await remote.press('OK');
    await remote.expectFocus('licence-code/actions/0', 60_000);
    expect(await page.getByTestId('licence-code-value').getAttribute('data-code')).not.toBe(old);
    await remote.press('OK');
    await answerShare(remote, false);
    await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
    expect(await licence(page)).toMatchObject({ seats: 1, household: true });
    await goSettingsRow(remote, 'BACK', 'licence');
  });
  expect(posts(LICENCE_CHECK_PATH).length).toBeGreaterThan(0);
  expect(tv.errors).toEqual([]);
});
