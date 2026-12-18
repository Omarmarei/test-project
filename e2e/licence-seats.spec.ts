import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { backupCodeText, deriveHouseholdKey, householdKeys, openSeatLabel, sealSeatLabel, toBase64Url } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_SEATS_PATH, LICENCE_SEAT_PATH, LICENCE_SEAT_REMOVE_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73b1: "Type a Lablo code" and Your TVs, in English and Arabic, against the e2e config
 * server (a config whose rule locks every TV) and the stand-in's household routes
 * (`tools/engines/src/licence-stand-in.ts`), which keep the households as the server does.
 *
 * - A household of two other TVs, made by the test from a known code (their labels sealed under
 *   the code's label key).
 * - Settings › Licence with no seat: "Make a Lablo code" and "Type a Lablo code". A code no TVs
 *   use says so (the focus back on the field); the household's code, typed in lower case with
 *   spaces, joins: back to the page, which says so, with three TVs, "Show the Lablo code" and
 *   "Your TVs". The join sent exactly the seven fields, the label sealed; nothing in the clear.
 * - Your TVs: the three, this one marked, the labels opened; another TV removed (the list and the
 *   page's count follow); past the household's cap of removals (step 78x4), one more is refused
 *   with the day it's allowed again and "Close" alone; this TV removed: the page offers "Add this
 *   TV" (the code is kept), which joins again and shows the code (no PIN set here).
 * - A full code (English): "See the TVs" lists the typed code's five, at once with a parental PIN
 *   set (step 78y1: only the kept code's list asks it), one is removed, and the TV joins.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** The household's code (as a TV makes one), and one no TVs use. */
const KNOWN = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 53 + 17) & 255));
const STRANGER = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 29 + 3) & 255));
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

const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));

/** The household's keys from the code, and its other TVs added to the stand-in. */
async function household(code: string, labels: readonly string[]): Promise<ReturnType<typeof householdKeys> & { key: Uint8Array }> {
  const key = await deriveHouseholdKey(code);
  const keys = householdKeys(key);
  labels.forEach((label, i) => config.licence.seat(keys.householdId, keys.auth, sealSeatLabel(label, keys.labelKey), Date.now() - (labels.length - i) * DAY));
  return { ...keys, key };
}

/** Types `typed` in the join's field, as a remote's keyboard would; the focus ends on "Add this TV". */
async function typeCode(remote: RemoteDriver, screen: Locator, typed: string): Promise<void> {
  await remote.go('UP', 'licence-join/field/0');
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', 'licence-join-code');
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(typed);
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', '');
  await remote.expectFocus('licence-join/actions/0');
}

/** The rows' labels on Your TVs, and which is this TV. */
async function rows(page: Page): Promise<[string, boolean][]> {
  const shown = page.locator('[data-testid^="licence-tv-"]:not([data-testid="licence-tv-self"]):not([data-testid="licence-tv-covered"])');
  const count = await shown.count();
  const out: [string, boolean][] = [];
  for (let i = 0; i < count; i++) {
    const row = page.getByTestId('licence-tv-' + i);
    out.push([stripIsolates((await row.locator('.z-row__name').textContent()) ?? ''), (await row.getByTestId('licence-tv-self').count()) === 1]);
  }
  return out;
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`types the Lablo code, lists the TVs and removes them (${locale})`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const keys = await household(KNOWN, ROOMS);
    // The config server is the worker's: this test's requests from here on.
    const from = config.licence.requests.length;
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
    const join = page.getByTestId('licence-join-screen');

    await test.step('Settings › Licence with no seat: "Make a Lablo code", then "Type a Lablo code"', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-make', 'licence-join', 'licence-check', 'licence-close']);
      expect(await text(page, 'licence-join')).toBe(words['lock.have']);
      await remote.go(next, 'licence/actions/1');
      await remote.go(next, 'licence/actions/2');
      // Step 73b2a: the link screen first; "Type the Lablo code instead" closes it for the typed code's.
      await remote.go('OK', 'licence-link/actions/0');
      await remote.go('OK', 'licence-join/field/0');
      expect(await text(page, 'licence-join-title')).toBe(words['licence.join']);
      await expect(page.locator('#licence-join-code')).toHaveAttribute('dir', 'ltr');
    });

    await test.step('"Add this TV" then a plain "Close" (T11): Close goes back to the page, nothing sent', async () => {
      expect(await testIds(page, '[data-testid=licence-join] .licence__buttons [data-testid]')).toEqual(['licence-join-confirm', 'licence-join-close']);
      expect(await text(page, 'licence-join-close')).toBe(words['action.close']);
      await expect(page.getByTestId('licence-join-close')).not.toHaveClass(/z-button--primary/);
      const start = config.licence.requests.length;
      await remote.go('DOWN', 'licence-join/actions/0');
      await remote.go(next, 'licence-join/actions/1');
      await remote.go('OK', 'licence/actions/2');
      expect(config.licence.requests.slice(start).filter((r) => r.path === LICENCE_SEAT_PATH)).toEqual([]);
      await remote.go('OK', 'licence-link/actions/0');
      await remote.go('OK', 'licence-join/field/0');
    });

    await test.step('a code no TVs use: it says so, the focus back on the field', async () => {
      config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      await typeCode(remote, join, STRANGER);
      await remote.press('OK');
      await expect(page.getByTestId('licence-join')).toHaveAttribute('data-notice', 'unknown', { timeout: 60_000 });
      expect(await text(page, 'licence-join-notice')).toBe(words['licence.joinUnknown']);
      await remote.expectFocus('licence-join/field/0');
      expect(await licence(page)).toMatchObject({ seats: 0, household: false });
      await page.screenshot({ path: path.join(SHOTS, `licence-seats-${tag}-join.png`) });
    });

    await test.step('the household’s code, typed in lower case with spaces: joined, back to the page with three TVs', async () => {
      await typeCode(remote, join, KNOWN.toLowerCase().replace(/(.{4})(?=.)/g, '$1 '));
      await expect(page.locator('#licence-join-code')).toHaveValue(KNOWN.replace(/(.{4})(?=.)/g, '$1 '));
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await text(page, 'licence-household-line')).toBe(words['licence.joined']);
      expect(await licence(page)).toMatchObject({ seats: 3, household: true });
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-show', 'licence-tvs', 'licence-renew', 'licence-check', 'licence-close']);
      expect(await text(page, 'licence-tvs')).toBe(words['licence.tvs']);
    });

    await test.step('the joins sent exactly the seven fields to `/seat`, the label sealed; nothing in the clear', async () => {
      const joins = config.licence.requests.slice(from).filter((r) => r.path === LICENCE_SEAT_PATH);
      expect(joins.map((r) => r.status)).toEqual([404, 200]);
      const body = joins[1]!.body as Record<string, unknown>;
      expect(Object.keys(body)).toEqual(['tvId', 'secret', 'platform', 'appVersion', 'householdId', 'auth', 'label']);
      expect([body.householdId, body.auth]).toEqual([keys.householdId, keys.auth]);
      expect(openSeatLabel(body.label as { nonce: string; ct: string }, keys.labelKey)).toBe('Desktop browser');
    });

    await test.step('Your TVs: the three, this one marked, the labels opened on the TV', async () => {
      // Back on the page where "Type a Lablo code" was: "Your TVs" now (no PIN set: the list at once).
      await remote.expectFocus('licence/actions/2');
      await remote.go('OK', 'licence-tvs/rows/0');
      await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-state', 'ready');
      expect(await text(page, 'licence-tvs-title')).toBe(words['licence.tvs']);
      expect(await text(page, 'licence-tvs-line')).toBe(tag === 'ar' ? 'أجهزة التلفاز على رمز لابلو: 3 من 5' : 'TVs on your Lablo code: 3 of 5');
      expect(await rows(page)).toEqual([
        [ROOMS[0], false],
        [ROOMS[1], false],
        ['Desktop browser', true],
      ]);
      // Step 96m2 (T8): no licence on the code, no TV "Covered"; how to remove one under the list.
      await expect(page.getByTestId('licence-tv-covered')).toHaveCount(0);
      expect(await text(page, 'licence-tvs-hint')).toBe(words['licence.tvsHint']);
      await page.screenshot({ path: path.join(SHOTS, `licence-seats-${tag}-tvs.png`) });
    });

    await test.step('another TV removed: Cancel first, then Remove; the list and the page’s count follow', async () => {
      await remote.go('OK', 'licence-remove/buttons/0');
      expect(stripIsolates((await page.getByTestId('licence-remove').getAttribute('aria-label')) ?? '')).toBe(words['licence.removeTitle'].replace('{name}', ROOMS[0]!));
      await page.screenshot({ path: path.join(SHOTS, `licence-seats-${tag}-remove.png`) });
      await remote.go('OK', 'licence-tvs/rows/0');
      await remote.go('OK', 'licence-remove/buttons/0');
      await remote.go(next, 'licence-remove/buttons/1');
      await remote.press('OK');
      await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '2', { timeout: 30_000 });
      expect(await rows(page)).toEqual([
        [ROOMS[1], false],
        ['Desktop browser', true],
      ]);
      await expect.poll(() => licence(page).then((v) => v?.seats), { timeout: 30_000 }).toBe(2);
    });

    await test.step('past the household’s cap (step 78x4): a sixth removal in 30 days says when one is allowed again, "Close" alone; nothing removed', async () => {
      // The stand-in keeps this test's removal; four older ones before it make five, the oldest 20 days ago.
      const removals = config.licence.households.get(keys.householdId)!.removals;
      expect(removals).toHaveLength(1);
      removals.unshift(...[20, 15, 10, 5].map((days) => Date.now() - days * DAY));
      const until = removals[0]! + 30 * DAY;
      await remote.expectFocus('licence-tvs/rows/0');
      await remote.go('OK', 'licence-remove/buttons/0');
      await remote.go(next, 'licence-remove/buttons/1');
      await remote.press('OK');
      const close = page.getByTestId('licence-remove-close');
      await expect(close).toBeVisible({ timeout: 30_000 });
      await remote.expectFocus('licence-remove/buttons/0');
      expect(await testIds(page, '[data-testid="licence-remove"] [data-testid]')).toEqual(['licence-remove-close']);
      expect(await close.textContent()).toBe(words['action.close']);
      const [before, after] = words['licence.removeCapped'].split('{date}') as [string, string];
      const message = stripIsolates((await page.locator('[data-testid="licence-remove"] .z-dialog__message').textContent()) ?? '');
      expect(message.startsWith(before) && message.endsWith(after), message).toBe(true);
      expect(message.slice(before.length, message.length - after.length)).toContain(String(new Date(until).getFullYear()));
      // Step 96l3 (T12): the title says when one more removal is allowed, not "Remove …?".
      const [titleBefore] = words['licence.removeCappedTitle'].split('{date}') as [string, string];
      const title = stripIsolates((await page.getByTestId('licence-remove').getAttribute('aria-label')) ?? '');
      expect([title.startsWith(titleBefore), title.slice(titleBefore.length)], title).toEqual([true, expect.stringContaining(String(new Date(until).getFullYear()))]);
      const removes = config.licence.requests.slice(from).filter((r) => r.path === LICENCE_SEAT_REMOVE_PATH);
      expect(removes.map((r) => r.status)).toEqual([200, 409]);
      await page.screenshot({ path: path.join(SHOTS, `licence-seats-${tag}-capped.png`) });
      // "Close": back to the list, both TVs still there.
      await remote.go('OK', 'licence-tvs/rows/0');
      await expect(page.getByTestId('licence-remove')).toHaveCount(0);
      expect(await rows(page)).toEqual([
        [ROOMS[1], false],
        ['Desktop browser', true],
      ]);
      // Room again for the next step, as support's `removals-reset` makes it.
      removals.splice(0);
    });

    await test.step('this TV removed: "Remove this TV?"; the page offers "Add this TV", which joins again and shows the code (no PIN set)', async () => {
      await remote.go('DOWN', 'licence-tvs/rows/1');
      await remote.go('OK', 'licence-remove/buttons/0');
      expect(await page.getByTestId('licence-remove').getAttribute('aria-label')).toBe(words['licence.removeSelf']);
      await remote.go(next, 'licence-remove/buttons/1');
      await remote.press('OK');
      await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '1', { timeout: 30_000 });
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.seats, v.household])), { timeout: 30_000 }).toEqual([0, true]);
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-buy', 'licence-add', 'licence-join', 'licence-check', 'licence-close']);
      expect(await text(page, 'licence-household-line')).toBe(words['licence.codeKept']);
      // Back where "Your TVs" was (the third button, now "Type a Lablo code"), then "Add this TV" before it.
      await remote.expectFocus('licence/actions/2');
      await remote.go(tag === 'ar' ? 'RIGHT' : 'LEFT', 'licence/actions/1');
      expect(await text(page, 'licence-add')).toBe(words['licence.add']);
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 60_000 });
      expect(await page.getByTestId('licence-code-value').getAttribute('data-code')).toBe(KNOWN);
      await remote.go('OK', 'licence/actions/1');
      expect(await licence(page)).toMatchObject({ seats: 2, household: true });
    });

    await test.step('nothing of the code, its key, the label key or a label crossed in the clear', async () => {
      const needles = [KNOWN, KNOWN.toLowerCase(), toBase64Url(keys.key), toBase64Url(keys.labelKey), 'Desktop browser', ...ROOMS];
      const mine = config.licence.requests.slice(from);
      const paths = new Set(mine.map((r) => r.path));
      expect([LICENCE_SEATS_PATH, LICENCE_SEAT_REMOVE_PATH].every((p) => paths.has(p))).toBe(true);
      for (const request of mine) expect(leaks(JSON.stringify(request.body), needles), request.path).toEqual([]);
    });
    expect(errors).toEqual([]);
  });
}

test('a full code: "See the TVs" lists the typed code’s five, at once with a parental PIN set; one removed, this TV joins (en-US)', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const keys = await household(KNOWN, ['TV 1', 'TV 2', 'TV 3', 'TV 4', 'TV 5']);
  const query = `locale=en-US&api=${encodeURIComponent(config.origin)}`;
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
  await settled(live);
  // A parental PIN (step 78y1): the typed code's list doesn't ask it, the code bringing its own right.
  await restartWith(page, { parental: pinFields('4826') }, `/?${query}`);
  await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats])), { timeout: 20_000 }).toEqual(['trial', 0]);
  config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  const join = page.getByTestId('licence-join-screen');
  await openSettings(remote, 'RIGHT');
  await toSettingsRow(remote, 'licence');
  await remote.go('OK', 'licence/actions/0');
  await remote.go('RIGHT', 'licence/actions/1');
  await remote.go('RIGHT', 'licence/actions/2');
  await remote.go('OK', 'licence-link/actions/0');
  await remote.go('OK', 'licence-join/field/0');
  await typeCode(remote, join, KNOWN);
  await remote.press('OK');
  await expect(page.getByTestId('licence-join')).toHaveAttribute('data-notice', 'full', { timeout: 60_000 });
  expect(await text(page, 'licence-join-notice')).toBe(ENGLISH['licence.joinFull']);
  await remote.expectFocus('licence-join/actions/1');
  expect(await text(page, 'licence-join-see')).toBe(ENGLISH['licence.seeTvs']);
  await page.screenshot({ path: path.join(SHOTS, 'licence-seats-en-full.png') });
  // The code holds a Home (step 96m2, T8): its five TVs "Covered". Taken away once listed, so the join below stays a trial's.
  config.licence.licensed(keys.householdId, { kind: 'home' });
  await remote.go('OK', 'licence-tvs/rows/0');
  await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '5', { timeout: 60_000 });
  await expect(page.getByTestId('pin')).toHaveCount(0);
  expect(await rows(page)).toEqual(['TV 1', 'TV 2', 'TV 3', 'TV 4', 'TV 5'].map((label) => [label, false]));
  await expect(page.getByTestId('licence-tv-covered')).toHaveCount(5);
  for (let i = 0; i < 5; i++) await expect(page.getByTestId('licence-tv-' + i).getByTestId('licence-tv-covered')).toHaveText(ENGLISH['licence.tvCovered']);
  await page.screenshot({ path: path.join(SHOTS, 'licence-seats-en-covered.png') });
  config.licence.licensed(keys.householdId, null);
  await remote.go('OK', 'licence-remove/buttons/0');
  await remote.go('RIGHT', 'licence-remove/buttons/1');
  await remote.press('OK');
  await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '4', { timeout: 30_000 });
  // Nothing kept from the typed code: the list named it, the TV still has none.
  expect(await licence(page)).toMatchObject({ seats: 0, household: false });
  await remote.press('BACK');
  await remote.expectFocus('licence-join/actions/1');
  await remote.go('LEFT', 'licence-join/actions/0');
  await remote.press('OK');
  await answerShare(remote, false);
  await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
  expect(await licence(page)).toMatchObject({ seats: 5, household: true });
  expect(errors).toEqual([]);
});
