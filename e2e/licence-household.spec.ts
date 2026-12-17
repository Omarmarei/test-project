import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, householdKeys, openSeatLabel, toBase64Url } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_HOUSEHOLD_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { pad, typePin } from './parental-steps';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73a: the Lablo code, in English and Arabic, against the e2e config server (a config
 * whose rule locks every TV; the licence's checks answer 503, so the TV counts its own trial) and
 * the stand-in's household route (`tools/engines/src/licence-stand-in.ts`).
 *
 * - Settings › Licence: "Make a Lablo code" between "Check now" and "Close", with a line on what
 *   the code is for. A create the server can't answer (503) says so and shows no code.
 * - Again with the server answering: the code screen opens at once (no PIN asked), the code in
 *   groups of four; both creates named the same household (the code was kept before the first
 *   was sent), with exactly the route's seven fields, the label sealed: it opens with the key from
 *   the code on screen, and nothing of the code, the key or the label is in the clear.
 * - "Done": the page has "Show the Lablo code", and one TV on the licence. With no PIN, it shows
 *   at once; with a parental PIN set, after the PIN (a wrong one shows nothing).
 * - Step 78y1, with the PIN set: "Your TVs" asks it too. Back on the pad opens nothing (the focus
 *   back on "Your TVs"), a wrong PIN shows nothing, the right one the list; its "Add a TV" opens
 *   with no second PIN.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const PIN = '4826';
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
});

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The code's groups of four, as the screen shows them. */
const groups = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1 ');

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`makes the Lablo code from Settings › Licence, shows it once, then after the PIN (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const url = `/?locale=${locale}&api=${encodeURIComponent(config.origin)}`;
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
    const shown = page.getByTestId('licence');

    await test.step('Settings › Licence: "Make a Lablo code" between "Check now" and "Close", and what the code is for', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      await expect(page.getByTestId('licence-make')).toBeVisible();
      expect(await text(page, 'licence-make')).toBe(words['licence.make']);
      await expect(page.getByTestId('licence-show')).toHaveCount(0);
      expect(await text(page, 'licence-household-line')).toBe(words['licence.about']);
      await page.screenshot({ path: path.join(SHOTS, `licence-household-${tag}-page.png`) });
    });

    await test.step('a create the server can\'t answer: it says so, and shows no code', async () => {
      await remote.go(next, 'licence/actions/1');
      await remote.press('OK');
      await expect(page.getByTestId('licence-household-line')).toHaveAttribute('data-tone', 'warn', { timeout: 30_000 });
      expect(await text(page, 'licence-household-line')).toBe(words['licence.makeFailed']);
      await expect(page.getByTestId('licence-code-screen')).toHaveCount(0);
      await remote.expectFocus('licence/actions/1');
    });

    let code = '';
    await test.step('again with the server answering: whether to share first (the failed create kept its code), then the code screen at once, no PIN asked', async () => {
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      await remote.press('OK');
      await remote.expectFocus('licence-share/actions/0', 30_000);
      expect(await text(page, 'licence-share-title')).toBe(words['licence.shareTitle']);
      expect(await text(page, 'licence-share-body')).toBe(words['licence.shareBody']);
      expect(await text(page, 'licence-share-later')).toBe(words['licence.shareLater']);
      expect([await text(page, 'licence-share-yes'), await text(page, 'licence-share-no')]).toEqual([words['licence.shareYes'], words['licence.shareNo']]);
      await page.screenshot({ path: path.join(SHOTS, `licence-household-${tag}-share.png`) });
      await answerShare(remote, false, next);
      await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 30_000 });
      await remote.expectFocus('licence-code/actions/0');
      code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
      expect(code).toMatch(CODE);
      expect(await text(page, 'licence-code-value')).toBe(groups(code));
      expect(await page.getByTestId('licence-code-value').getAttribute('dir')).toBe('ltr');
      expect(await text(page, 'licence-code-title')).toBe(words['licence.codeTitle']);
      expect(await text(page, 'licence-code-body')).toBe(words['licence.codeBody']);
      expect(await text(page, 'licence-code-later')).toBe(words['licence.codeLater']);
      expect(await text(page, 'licence-code-done')).toBe(words['licence.codeDone']);
      await page.screenshot({ path: path.join(SHOTS, `licence-household-${tag}-code.png`) });
    });

    await test.step('both creates named the code’s household, with exactly the seven fields; the label sealed, nothing in the clear', async () => {
      const creates = config.licence.requests.filter((r) => r.path === LICENCE_HOUSEHOLD_PATH);
      expect(creates.map((r) => r.status)).toEqual([503, 200]);
      const key = await deriveHouseholdKey(code);
      const keys = householdKeys(key);
      for (const create of creates) {
        const body = create.body as Record<string, unknown>;
        expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'label']);
        expect([body.householdId, body.auth, body.platform]).toEqual([keys.householdId, keys.auth, 'browser']);
        expect(openSeatLabel(body.label as { nonce: string; ct: string }, keys.labelKey)).toBe('Desktop browser');
      }
      const needles = [code, groups(code), toBase64Url(key), toBase64Url(keys.labelKey), 'Desktop browser'];
      for (const request of config.licence.requests) expect(leaks(JSON.stringify(request.body), needles), request.path).toEqual([]);
    });

    await test.step('"Done": the page shows the code’s button and one TV; with no PIN it shows at once', async () => {
      await remote.go('OK', 'licence/actions/1');
      await expect(page.getByTestId('licence-show')).toBeVisible();
      expect(await text(page, 'licence-show')).toBe(words['licence.show']);
      await expect(page.getByTestId('licence-make')).toHaveCount(0);
      await expect(page.getByTestId('licence-household-line')).toHaveCount(0);
      expect(await text(page, 'licence-seats')).toBe(tag === 'ar' ? 'أجهزة التلفاز على رمز لابلو: 1 من 5' : 'TVs on your Lablo code: 1 of 5');
      expect(await licence(page)).toMatchObject({ seats: 1, household: true });
      await page.screenshot({ path: path.join(SHOTS, `licence-household-${tag}-show.png`) });
      await remote.press('OK');
      await expect(page.getByTestId('licence-code-value')).toHaveAttribute('data-code', code);
      await remote.press('BACK');
      await remote.expectFocus('licence/actions/1');
      await expect(shown).toBeVisible();
    });

    await test.step('with a parental PIN: the PIN first; a wrong one shows nothing, the right one the code', async () => {
      await restartWith(page, { parental: pinFields(PIN) }, url);
      await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.seats, v.household])), { timeout: 20_000 }).toEqual([1, true]);
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      await remote.go(next, 'licence/actions/1');
      await remote.press('OK');
      await expect.poll(() => pad(page).then((p) => p.purpose)).toBe('check');
      await typePin(remote, '0000');
      await expect.poll(() => pad(page).then((p) => p.problem)).toBe('wrong');
      await expect(page.getByTestId('licence-code-screen')).toHaveCount(0);
      await typePin(remote, PIN);
      await expect(page.getByTestId('licence-code-value')).toHaveAttribute('data-code', code, { timeout: 15_000 });
      await page.screenshot({ path: path.join(SHOTS, `licence-household-${tag}-pin.png`) });
      await remote.go('OK', 'licence/actions/1');
      await goSettingsRow(remote, 'BACK', 'licence');
    });

    await test.step('Your TVs with the PIN set (step 78y1): Back on the pad opens nothing; a wrong PIN shows nothing; the right one the list, whose "Add a TV" asks no more', async () => {
      // The list's root (the page's "Your TVs" button shares its test id, and a button has `data-state`).
      const list = page.locator('[data-testid="licence-tvs"][data-count]');
      await remote.go('OK', 'licence/actions/0');
      await remote.go(next, 'licence/actions/1');
      await remote.go(next, 'licence/actions/2');
      expect(await text(page, 'licence-tvs')).toBe(words['licence.tvs']);
      await remote.press('OK');
      await expect.poll(() => pad(page).then((p) => p.purpose)).toBe('check');
      // Back: the pad closes and nothing opens, the focus back on "Your TVs".
      await remote.go('BACK', 'licence/actions/2');
      await expect(page.getByTestId('pin')).toHaveCount(0);
      await expect(list).toHaveCount(0);
      await remote.press('OK');
      await expect.poll(() => pad(page).then((p) => p.purpose)).toBe('check');
      await typePin(remote, '0000');
      await expect.poll(() => pad(page).then((p) => p.problem)).toBe('wrong');
      await expect(list).toHaveCount(0);
      await typePin(remote, PIN);
      await remote.expectFocus('licence-tvs/rows/0', 15_000);
      await expect(list).toHaveAttribute('data-count', '1', { timeout: 30_000 });
      await expect(page.getByTestId('pin')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-household-${tag}-tvs-pin.png`) });
      // "Add a TV" opens at once: the list came after the PIN. (Past "Keep this TV in sync", step 80f3.)
      await remote.go('DOWN', 'licence-tvs/sync/0');
      await remote.go('DOWN', 'licence-tvs/actions/0');
      expect(await text(page, 'licence-tvs-add')).toBe(words['licence.addTv']);
      await remote.go('OK', 'licence-add-tv/field/0');
      await expect(page.getByTestId('pin')).toHaveCount(0);
      await remote.go('BACK', 'licence-tvs/actions/0');
      await remote.go('BACK', 'licence/actions/2');
      await goSettingsRow(remote, 'BACK', 'licence');
    });

    expect(errors).toEqual([]);
  });
}
