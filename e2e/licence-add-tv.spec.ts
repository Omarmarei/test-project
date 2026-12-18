import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { backupCodeText, deriveHouseholdKey, householdKeys, newBoxKeyPair, openHouseholdLink, sealSeatLabel, toBase64Url } from '@lablo/crypto';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { newTv, newTvReads, newTvSays } from './new-tv';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * RELAY step 73b2b2: Your TVs › "Add a TV", in English and Arabic, against the e2e config server
 * (a config whose rule locks every TV), its licence stand-in (households as the server keeps them)
 * and its pairing stand-in. The test plays the new TV: it opens a link's session itself
 * (`POST /v1/pair` with `purpose: 'link'` and a box key pair of its own), reads what comes and
 * sends the new TV's status over the TV's own routes.
 *
 * - The TV under test joins a household of one other TV by typing its code (73b1): two TVs, the
 *   code kept. Your TVs offers "Add a TV" before "Close" (no PIN set: the screen opens at once).
 * - A code no TV shows: it says so, the focus back on the field.
 * - The session's code, typed in lower case with a dash: "Waiting for the new TV…". What the
 *   session got opens with the test's secret key to the household's code, and to nothing else.
 *   While the app is hidden the TV reads no progress; shown, it reads at once.
 * - The new TV reads it ("The new TV has it"), joins (the test seats it) and says `joined`: "TV
 *   added"; "Done": the list has three TVs, and the licence ran (the page's count).
 * - The same code again: used ("Show a new code"). A new session whose TV says `full`: the words.
 * - **No plaintext:** the code, its key and its label key are in no payload posted and no licence
 *   request.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
/** The household's code (as a TV makes one). */
const KNOWN = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * 41 + 13) & 255));
const ROOMS = ['Living room TV', 'غرفة النوم'];
const NEW_TV = 'Kitchen TV';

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

/** The page hidden or shown, as a TV hides the app (the browser platform reads `document.hidden`). */
function setHidden(page: Page, hidden: boolean): Promise<void> {
  return page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

/** Types `typed` in the field `field` (a screen's own keyboard field), as a remote's keyboard would; the focus ends on the button. */
async function typeIn(remote: RemoteDriver, screen: Locator, prefix: string, field: string, typed: string): Promise<void> {
  await remote.go('UP', `${prefix}/field/0`);
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', field);
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(typed);
  await remote.press('OK');
  await expect(screen).toHaveAttribute('data-editing', '');
  await remote.expectFocus(`${prefix}/actions/0`);
}

const sessionOf = (code: string) => config.pair.sessions.find((s) => s.code === code)!;

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`sends the Lablo code to a new TV from Your TVs (${locale})`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const key = await deriveHouseholdKey(KNOWN);
    const keys = householdKeys(key);
    config.licence.seat(keys.householdId, keys.auth, sealSeatLabel(ROOMS[0]!, keys.labelKey), Date.now() - 2 * DAY);
    const from = config.licence.requests.length;
    const sessions = config.pair.sessions.length;
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
    // The code holds a One that covers none of its TVs here (step 96m3, T7): "TV added" says to upgrade. Every
    // answer names it, so the check that runs beside the list's reload keeps it in the view.
    const one = { kind: 'one', ones: 1 } as const;
    config.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY, codeLicence: one };
    config.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY, codeLicence: one };
    const add = page.getByTestId('licence-add-tv');
    const addScreen = page.getByTestId('licence-add-tv-screen');

    await test.step('this TV joins the household by its code: two TVs, the code kept', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      await remote.go(next, 'licence/actions/1');
      await remote.go(next, 'licence/actions/2');
      await remote.go('OK', 'licence-link/actions/0');
      await remote.go('OK', 'licence-join/field/0');
      await typeIn(remote, page.getByTestId('licence-join-screen'), 'licence-join', 'licence-join-code', KNOWN);
      await remote.press('OK');
      await answerShare(remote, false, next);
      await expect.poll(() => focus(page)).toMatch(/^licence\/actions\//);
      expect(await licence(page)).toMatchObject({ seats: 2, household: true });
    });

    await test.step('Your TVs: "Add a TV" before "Close"; it opens at once (no PIN set)', async () => {
      await remote.expectFocus('licence/actions/2');
      await remote.go('OK', 'licence-tvs/rows/0');
      await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '2', { timeout: 30_000 });
      expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-tvs-add', 'licence-tvs-close']);
      expect(await text(page, 'licence-tvs-add')).toBe(words['licence.addTv']);
      await remote.go('DOWN', 'licence-tvs/rows/1');
      // Past "Keep this TV in sync" (step 80f3).
      await remote.go('DOWN', 'licence-tvs/sync/0');
      await remote.go('DOWN', 'licence-tvs/actions/0');
      await remote.go('OK', 'licence-add-tv/field/0');
      await expect(addScreen).toHaveAttribute('data-language', tag);
      expect(await text(page, 'licence-add-tv-title')).toBe(words['licence.addTv']);
      expect(await text(page, 'licence-add-tv-body')).toBe(words['licence.addTvBody']);
      expect(await text(page, 'licence-add-tv-send')).toBe(words['licence.send']);
      await expect(page.locator('#licence-add-tv-code')).toHaveAttribute('dir', 'ltr');
      await page.screenshot({ path: path.join(SHOTS, `licence-add-tv-${tag}-typing.png`) });
    });

    await test.step('"Send" then a plain "Close" (T11): Close goes back to Your TVs', async () => {
      expect(await testIds(page, '[data-testid=licence-add-tv] .licence__buttons [data-testid]')).toEqual(['licence-add-tv-send', 'licence-add-tv-close']);
      expect(await text(page, 'licence-add-tv-close')).toBe(words['action.close']);
      await expect(page.getByTestId('licence-add-tv-close')).not.toHaveClass(/z-button--primary/);
      await remote.go('DOWN', 'licence-add-tv/actions/0');
      await remote.go(next, 'licence-add-tv/actions/1');
      await remote.go('OK', 'licence-tvs/actions/0');
      await remote.go('OK', 'licence-add-tv/field/0');
    });

    await test.step('a code no TV shows: it says so, the focus back on the field', async () => {
      await typeIn(remote, addScreen, 'licence-add-tv', 'licence-add-tv-code', 'zzzz zzzz');
      await expect(page.locator('#licence-add-tv-code')).toHaveValue('ZZZZ ZZZZ');
      await remote.press('OK');
      await expect(add).toHaveAttribute('data-notice', 'unknown', { timeout: 30_000 });
      expect(await text(page, 'licence-add-tv-notice')).toBe(words['licence.addTvUnknown']);
      await remote.expectFocus('licence-add-tv/field/0');
    });

    const first = await newTv(config.origin);
    await test.step('the new TV’s code, in lower case with a dash: sent, sealed to the new TV’s key; "Waiting for the new TV…"', async () => {
      const typed = `${first.code.slice(0, 4).toLowerCase()}-${first.code.slice(4).toLowerCase()}`;
      await typeIn(remote, addScreen, 'licence-add-tv', 'licence-add-tv-code', typed);
      await remote.press('OK');
      await expect(add).toHaveAttribute('data-phase', 'waiting', { timeout: 30_000 });
      await expect(add).toHaveAttribute('data-progress', 'waiting');
      expect(await text(page, 'licence-add-tv-state')).toBe(words['licence.addTvWaiting']);
      await remote.expectFocus('licence-add-tv/actions/0');
      expect(await text(page, 'licence-add-tv-close')).toBe(words['action.close']);
      const session = sessionOf(first.code);
      expect(session.posted).toHaveLength(1);
      expect(openHouseholdLink(session.posted[0]!, first.secretKey)).toBe(KNOWN);
      expect(openHouseholdLink(session.posted[0]!, newBoxKeyPair().secretKey)).toBeNull();
      await page.screenshot({ path: path.join(SHOTS, `licence-add-tv-${tag}-waiting.png`) });
    });

    await test.step('hidden, the TV reads no progress; shown, it reads at once', async () => {
      const session = sessionOf(first.code);
      await expect.poll(() => session.linkReads, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
      await setHidden(page, true);
      // A read already on its way may still land.
      await page.waitForTimeout(800);
      const hidden = session.linkReads;
      await page.waitForTimeout(5_000);
      expect(session.linkReads).toBe(hidden);
      await setHidden(page, false);
      // (Hidden cleared the poll's timer: without the wake on shown, no read would come at all.)
      await expect.poll(() => session.linkReads, { timeout: 5_000, intervals: [100] }).toBeGreaterThan(hidden);
    });

    await test.step('the new TV reads it, joins and says `joined`: "TV added", and that the code’s One leaves it out (step 96m3, T7); "Done": three TVs, and the licence ran', async () => {
      await newTvReads(first);
      await expect(add).toHaveAttribute('data-progress', 'received', { timeout: 15_000 });
      expect(await text(page, 'licence-add-tv-state')).toBe(words['licence.addTvReceived']);
      config.licence.seat(keys.householdId, keys.auth, sealSeatLabel(NEW_TV, keys.labelKey));
      const checks = config.licence.requests.filter((r) => r.path === LICENCE_CHECK_PATH).length;
      await newTvSays(first, 'joined');
      await expect(add).toHaveAttribute('data-phase', 'added', { timeout: 15_000 });
      expect(await text(page, 'licence-add-tv-title')).toBe(words['licence.addTvAdded']);
      // Once Your TVs' reload answers: the new seat isn't covered, and the code holds a One.
      await expect.poll(() => text(page, 'licence-add-tv-state'), { timeout: 15_000 }).toBe(words['licence.addTvUpgrade']);
      expect(await text(page, 'licence-add-tv-done')).toBe(words['licence.codeDone']);
      await remote.expectFocus('licence-add-tv/actions/0');
      await page.screenshot({ path: path.join(SHOTS, `licence-add-tv-${tag}-added.png`) });
      await expect.poll(() => config.licence.requests.filter((r) => r.path === LICENCE_CHECK_PATH).length, { timeout: 15_000 }).toBeGreaterThan(checks);
      await expect.poll(() => licence(page).then((v) => v?.seats), { timeout: 15_000 }).toBe(3);
      await remote.press('OK');
      await expect.poll(() => focus(page)).toMatch(/^licence-tvs\//);
      await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', '3', { timeout: 15_000 });
    });

    await test.step('the same code again: used, "Show a new code" on the new TV; the focus on the field', async () => {
      await remote.go('DOWN', 'licence-tvs/actions/0');
      await remote.go('OK', 'licence-add-tv/field/0');
      expect(await page.locator('#licence-add-tv-code').inputValue()).toBe('');
      await typeIn(remote, addScreen, 'licence-add-tv', 'licence-add-tv-code', first.code);
      await remote.press('OK');
      await expect(add).toHaveAttribute('data-notice', 'new-code', { timeout: 30_000 });
      expect(await text(page, 'licence-add-tv-notice')).toBe(words['licence.addTvNewCode']);
      await remote.expectFocus('licence-add-tv/field/0');
    });

    await test.step('a new TV whose code has 5 TVs: it says `full`, and the TV words it', async () => {
      const second = await newTv(config.origin);
      await typeIn(remote, addScreen, 'licence-add-tv', 'licence-add-tv-code', second.code);
      await remote.press('OK');
      await expect(add).toHaveAttribute('data-phase', 'waiting', { timeout: 30_000 });
      await newTvReads(second);
      await newTvSays(second, 'full');
      await expect(add).toHaveAttribute('data-notice', 'full', { timeout: 15_000 });
      expect(await text(page, 'licence-add-tv-notice')).toBe(words['licence.addTvFull']);
      await remote.expectFocus('licence-add-tv/field/0');
      await page.screenshot({ path: path.join(SHOTS, `licence-add-tv-${tag}-full.png`) });
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^licence-tvs\//);
    });

    await test.step('no plaintext: the code, its key and its label key in no payload and no licence request', async () => {
      const groups = KNOWN.replace(/(.{4})(?=.)/g, '$1 ');
      const needles = [KNOWN, KNOWN.toLowerCase(), groups, toBase64Url(key), toBase64Url(keys.labelKey), NEW_TV];
      const mine = config.pair.sessions.slice(sessions);
      expect(mine.map((s) => [s.purpose, s.posted.length])).toEqual([
        ['link', 1],
        ['link', 1],
      ]);
      for (const session of mine) expect(leaks(JSON.stringify(session.posted), needles)).toEqual([]);
      for (const request of config.licence.requests.slice(from)) expect(leaks(JSON.stringify(request.body), needles), request.path).toEqual([]);
    });
    expect(errors).toEqual([]);
  });
}
