import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { backupCodeText, deriveHouseholdKey, householdKeys, openSeatLabel, sealSeatLabel, toBase64Url } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_SEAT_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import { phoneLinks } from '../tools/engines/src/pair-phone';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73b2a: "Add this TV to your Lablo code", in English and Arabic, against the e2e config
 * server (a config whose rule locks every TV), its licence stand-in (which keeps households as the
 * server does) and its pairing stand-in, with a scripted phone that sends the Lablo code sealed to
 * the TV's pairing key (`phoneLinks`: as the phone page sends it).
 *
 * - **From the lock card** ("I already have a licence"): the link screen, a link's code (the
 *   session's purpose `link`) and its QR code. A phone sends a code no TVs use: the TV says so
 *   and sends `unknown_code`. "Show a new code"; the phone sends the household's code: the TV
 *   joins (`joined`), the screen and the card close, the TV is licensed on the code, which it
 *   keeps. Nothing of the code, its key or a label crossed in the clear: the pairing payloads are
 *   sealed, the join sent only the household's id, `auth` and the sealed label.
 * - **From the Licence page** (English): "I have a Lablo code" opens it; a full code's "See the
 *   TVs" lists that code's five; one removed, "Show a new code" and the phone again: joined, back
 *   on the page, which says so.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** The household's code (as a TV makes one), and one no TVs use. */
const KNOWN = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 37 + 11) & 255));
const STRANGER = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 19 + 7) & 255));
const ROOMS = ['Living room TV', 'غرفة النوم'];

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
  config.licence.join = null;
  config.licence.households.clear();
});

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}

const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The household's keys from the code, and its other TVs added to the stand-in. */
async function household(code: string, labels: readonly string[]): Promise<ReturnType<typeof householdKeys> & { key: Uint8Array }> {
  const key = await deriveHouseholdKey(code);
  const keys = householdKeys(key);
  labels.forEach((label, i) => config.licence.seat(keys.householdId, keys.auth, sealSeatLabel(label, keys.labelKey), Date.now() - (labels.length - i) * DAY));
  return { ...keys, key };
}

/** The link screen's code once it shows, and the pairing session's purpose at the stand-in. */
async function linkCode(page: Page): Promise<string> {
  const screen = page.getByTestId('licence-link');
  await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
  const code = (await screen.getAttribute('data-code')) ?? '';
  expect(code).toMatch(/^[0-9A-Z]{8}$/);
  expect(await text(page, 'licence-link-code')).toBe(`${code.slice(0, 4)} ${code.slice(4)}`);
  expect(config.pair.sessions.find((s) => s.code === code)?.purpose).toBe('link');
  return code;
}

/** The status the TV sent for `code`'s session. */
const statusOf = (code: string) => config.pair.sessions.find((s) => s.code === code)?.status ?? null;

/** The page hidden or shown, as a TV hides the app (the browser platform reads `document.hidden`). */
function setHidden(page: Page, hidden: boolean): Promise<void> {
  return page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`links the TV from the lock card with a phone (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const keys = await household(KNOWN, ROOMS);
    const from = config.licence.requests.length;
    const sessions = config.pair.sessions.length;
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    let first = '';

    await test.step('the trial ended: the card; "I already have a licence" opens the link screen, a link’s code and its QR code', async () => {
      config.licence.next = { state: 'locked' };
      await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await remote.go(next, 'licence-lock/actions/1');
      await remote.go('OK', 'licence-link/actions/0');
      first = await linkCode(page);
      await expect(page.getByTestId('licence-link-screen')).toHaveAttribute('data-language', tag);
      expect(await text(page, 'licence-link-title')).toBe(words['licence.linkTitle']);
      expect(await text(page, 'licence-link-type')).toBe(words['licence.linkType']);
      expect(await text(page, 'licence-link-close')).toBe(words['action.close']);
      // Step 96l2 (T6): the other TV's two numbered steps first, the phone's route under the code,
      // and "Type the Lablo code instead" no longer primary.
      expect(await text(page, 'licence-link-step1')).toBe(words['licence.linkStep1'].replace('{n, number}', '1'));
      expect(await text(page, 'licence-link-step2')).toBe(words['licence.linkStep2'].replace('{n, number}', '2'));
      expect(await text(page, 'licence-link-phone')).toBe(words['licence.linkPhoneRoute'].replace('{qr}', 'QR'));
      const top = async (id: string) => (await page.getByTestId(id).boundingBox())?.y ?? -1;
      expect((await top('licence-link-step2')) < (await top('licence-link-code')) && (await top('licence-link-code')) < (await top('licence-link-phone'))).toBe(true);
      await expect(page.getByTestId('licence-link-type')).not.toHaveClass(/z-button--primary/);
      await expect(page.getByTestId('pair-qr')).toBeVisible();
      await expect(page.getByTestId('licence-link-code')).toHaveAttribute('dir', 'ltr');
      expect(stripIsolates((await page.locator('.pair__private').textContent()) ?? '')).toBe(words['licence.linkPrivate']);
      await page.screenshot({ path: path.join(SHOTS, `licence-link-${tag}-code.png`) });
    });

    await test.step('a phone sends a code no TVs use: the TV says so and sends `unknown_code`', async () => {
      config.licence.join = { state: 'licensed', licence: { kind: 'home' }, seats: 3 };
      await phoneLinks(config.origin, first, STRANGER);
      await expect(page.getByTestId('licence-link')).toHaveAttribute('data-notice', 'unknown', { timeout: 60_000 });
      expect(await text(page, 'licence-link-notice')).toBe(words['licence.joinUnknown']);
      await expect.poll(() => statusOf(first), { timeout: 15_000 }).toBe('unknown_code');
      await expect(page.getByTestId('licence-link')).toHaveAttribute('data-sent', 'unknown_code');
      await remote.expectFocus('licence-link/actions/0');
      expect(await text(page, 'licence-link-new-code')).toBe(words['licence.newLinkCode']);
      await expect(page.getByTestId('licence-link-new-code')).toHaveClass(/z-button--primary/);
      await page.screenshot({ path: path.join(SHOTS, `licence-link-${tag}-unknown.png`) });
    });

    await test.step('"Show a new code"; the phone sends the household’s code: joined, the screen closes; whether to share, over the card, which then closes too; the TV licensed on the code', async () => {
      await remote.press('OK');
      const second = await linkCode(page);
      expect(second).not.toBe(first);
      config.licence.next = { state: 'licensed', licence: { kind: 'home' }, seats: 3 };
      await phoneLinks(config.origin, second, KNOWN);
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^live\//);
      await expect(page.getByTestId('channels')).toBeVisible();
      await expect.poll(() => statusOf(second), { timeout: 15_000 }).toBe('joined');
      expect(await licence(page)).toMatchObject({ state: 'licensed', seats: 3, household: true });
    });

    await test.step('the joins asked `/seat` with the household’s id, `auth` and the sealed label; nothing of the code in the clear', async () => {
      const joins = config.licence.requests.slice(from).filter((r) => r.path === LICENCE_SEAT_PATH);
      expect(joins.map((r) => r.status)).toEqual([404, 200]);
      const body = joins[1]!.body as Record<string, unknown>;
      expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'label']);
      expect([body.householdId, body.auth]).toEqual([keys.householdId, keys.auth]);
      expect(openSeatLabel(body.label as { nonce: string; ct: string }, keys.labelKey)).toBe('Desktop browser');
      const needles = [KNOWN, KNOWN.toLowerCase(), STRANGER, toBase64Url(keys.key), toBase64Url(keys.labelKey), 'Desktop browser'];
      for (const request of config.licence.requests.slice(from)) expect(leaks(JSON.stringify(request.body), needles), request.path).toEqual([]);
      const mine = config.pair.sessions.slice(sessions);
      expect(mine.map((s) => [s.purpose, s.posted.length])).toEqual([
        ['link', 1],
        ['link', 1],
      ]);
      for (const session of mine) expect(leaks(JSON.stringify(session.posted), needles)).toEqual([]);
    });
    expect(errors).toEqual([]);
  });
}

test('from the Licence page: a full code’s TVs, one removed, then joined (en-US)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await household(KNOWN, ['TV 1', 'TV 2', 'TV 3', 'TV 4', 'TV 5']);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(config.origin)}`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats])), { timeout: 20_000 }).toEqual(['trial', 0]);
  config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  config.licence.join = { state: 'trial', trialEnds: Date.now() + 40 * DAY };

  await test.step('"I have a Lablo code" opens the link screen; the phone sends a full code: "See the TVs" and "Show a new code"', async () => {
    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'licence');
    await remote.go('OK', 'licence/actions/0');
    expect(await text(page, 'licence-join')).toBe(ENGLISH['lock.have']);
    await remote.go('RIGHT', 'licence/actions/1');
    await remote.go('RIGHT', 'licence/actions/2');
    await remote.go('OK', 'licence-link/actions/0');
    const code = await linkCode(page);
    // Hidden, the poll stops (the platform's hidden and shown reach licence.js); shown, it asks at once.
    const session = config.pair.sessions.find((s) => s.code === code)!;
    await expect.poll(() => session.polls, { timeout: 15_000 }).toBeGreaterThan(0);
    await setHidden(page, true);
    // A poll already on its way may still land.
    await page.waitForTimeout(1_000);
    const before = session.polls;
    await page.waitForTimeout(5_000);
    expect(session.polls).toBe(before);
    await setHidden(page, false);
    await expect.poll(() => session.polls, { timeout: 1_500 }).toBe(before + 1);
    await phoneLinks(config.origin, code, KNOWN);
    await expect(page.getByTestId('licence-link')).toHaveAttribute('data-notice', 'full', { timeout: 60_000 });
    expect(await text(page, 'licence-link-notice')).toBe(ENGLISH['licence.joinFull']);
    await expect.poll(() => statusOf(code), { timeout: 15_000 }).toBe('full');
    await remote.expectFocus('licence-link/actions/0');
    expect([await text(page, 'licence-link-see'), await text(page, 'licence-link-new-code')]).toEqual([ENGLISH['licence.seeTvs'], ENGLISH['licence.newLinkCode']]);
    await page.screenshot({ path: path.join(SHOTS, 'licence-link-en-full.png') });
  });

  await test.step('"See the TVs" lists the code’s five; one removed; Back to the link screen', async () => {
    await remote.go('OK', 'licence-tvs/rows/0');
    await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '5', { timeout: 30_000 });
    await remote.go('OK', 'licence-remove/buttons/0');
    await remote.go('RIGHT', 'licence-remove/buttons/1');
    await remote.press('OK');
    await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '4', { timeout: 30_000 });
    await remote.press('BACK');
    await expect.poll(() => focus(page)).toMatch(/^licence-link\/actions\//);
    await expect(page.getByTestId('licence-link')).toHaveAttribute('data-notice', 'full');
  });

  await test.step('"Show a new code", the phone again: joined, back on the page, which says so', async () => {
    await remote.go('RIGHT', 'licence-link/actions/1');
    await remote.press('OK');
    const code = await linkCode(page);
    await phoneLinks(config.origin, code, KNOWN);
    await answerShare(remote, false);
    await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
    await expect.poll(() => statusOf(code), { timeout: 15_000 }).toBe('joined');
    expect(await text(page, 'licence-household-line')).toBe(ENGLISH['licence.joined']);
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.seats, v.household])), { timeout: 15_000 }).toEqual([5, true]);
    expect(await page.locator('.licence__buttons [data-testid]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')))).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
  });

  expect(errors).toEqual([]);
});
