import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { answerShare } from './tv-answers';

/**
 * Two TVs in one test (RELAY step 73c): the spec's own page is TV A, `secondTv` opens TV B in a
 * browser context of its own (its own IndexedDB, so its own TV key), and these steps drive each by
 * its remote: A makes the Lablo code and sends it from Your TVs › "Add a TV"; B shows a link code
 * from its lock card. Used by `licence-two-tvs.spec.ts` (the stand-in) and its `e2e:web` twin.
 */

export type Locale = 'en-US' | 'ar-SA';

/** One TV: its page, its remote, its language's words and its "next" key in a row. */
export interface Tv {
  readonly name: string;
  readonly page: Page;
  readonly remote: RemoteDriver;
  readonly locale: Locale;
  readonly tag: 'en' | 'ar';
  readonly words: Readonly<Record<string, string>>;
  readonly next: 'LEFT' | 'RIGHT';
  readonly errors: string[];
}

export function tvOn(name: string, page: Page, locale: Locale): Tv {
  const tag = locale === 'ar-SA' ? 'ar' : 'en';
  return { name, page, remote: new RemoteDriver(page), locale, tag, words: tag === 'ar' ? AR : ENGLISH, next: tag === 'ar' ? 'LEFT' : 'RIGHT', errors: trackErrors(page) };
}

/** TV B's own browser context: the TV canvas and the dev app's origin, as the project's `use` gives TV A. */
export function secondContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({ ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 }, baseURL: test.info().project.use.baseURL });
}

export function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

/** A licence run now (the schedule's next check, brought forward). */
export function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}

export const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
export const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** Settings › Licence › "Make a Lablo code" (no seat, no code, no PIN): the code as the code screen shows it; "Done", the question answered (`share`), back on the page. */
export async function makeCode(tv: Tv, share = false): Promise<string> {
  const { page, remote, next } = tv;
  await openSettings(remote, next);
  await toSettingsRow(remote, 'licence');
  await remote.go('OK', 'licence/actions/0');
  await remote.go(next, 'licence/actions/1');
  expect(await text(page, 'licence-make')).toBe(tv.words['licence.make']);
  await remote.press('OK');
  await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 60_000 });
  const code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
  expect(code).toMatch(/^[0-9A-Z]{26}$/);
  await remote.press('OK');
  await answerShare(remote, share, next);
  await remote.expectFocus('licence/actions/1');
  return code;
}

/**
 * From a button of the Licence page along the row to the button `id`. (Step 96k2: "Buy a licence"
 * is first when listed, "Check now" after the household's buttons, and a check or a make moves the
 * focus with its button.)
 */
export async function toButton(tv: Tv, id: string): Promise<void> {
  const { page, remote, next } = tv;
  await expect.poll(() => remote.focusPath()).toMatch(/^licence\/actions\/\d+$/);
  const ids = await page.locator('.licence__buttons [data-testid]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));
  const target = ids.indexOf(id);
  expect(target, `${id} isn't on the Licence page (${ids.join(', ')})`).toBeGreaterThanOrEqual(0);
  let at = Number(/^licence\/actions\/(\d+)$/.exec((await remote.focusPath()) ?? '')?.[1]);
  expect(Number.isNaN(at), `${tv.name}'s focus left the Licence page's buttons`).toBe(false);
  const back = next === 'RIGHT' ? 'LEFT' : 'RIGHT';
  while (at !== target) {
    const key = at < target ? next : back;
    at += at < target ? 1 : -1;
    await remote.go(key, `licence/actions/${at}`);
  }
}

/** From a button of the Licence page: "Your TVs", its list of `count` TVs. */
export async function openTvs(tv: Tv, count: number): Promise<void> {
  await toButton(tv, 'licence-tvs');
  await tv.remote.go('OK', 'licence-tvs/rows/0');
  await expect(tv.page.getByTestId('licence-tvs')).toHaveAttribute('data-count', String(count), { timeout: 30_000 });
}

/** Up or down Your TVs to `target` (`licence-tvs/rows/N`, `licence-tvs/sync/0` (step 80f3) or `licence-tvs/actions/0`). */
export async function moveTo(remote: RemoteDriver, target: string): Promise<void> {
  const order = (path: string): number => {
    const row = /^licence-tvs\/rows\/(\d+)$/.exec(path);
    if (row !== null) return Number(row[1]);
    return path === 'licence-tvs/sync/0' ? 99 : path.startsWith('licence-tvs/actions/') ? 100 : Number.NaN;
  };
  const goal = order(target);
  for (let i = 0; i < 12; i += 1) {
    const at = await remote.focusPath();
    if (at === target) return;
    const now = order(at ?? '');
    expect(Number.isNaN(now), `the focus ${at} isn't on Your TVs`).toBe(false);
    await remote.press(now < goal ? 'DOWN' : 'UP');
    await expect.poll(() => remote.focusPath()).not.toBe(at);
  }
  await remote.expectFocus(target);
}

/** Types `typed` in a screen's own-keyboard field, as a remote's keyboard would; the focus ends on the screen's first button. */
export async function typeIn(remote: RemoteDriver, screen: Locator, prefix: string, field: string, typed: string): Promise<void> {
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

/** On Your TVs: "Add a TV", the new TV's code typed, "Send": the screen waits for the new TV. */
export async function sendTo(tv: Tv, linkCode: string): Promise<void> {
  const { page, remote } = tv;
  await moveTo(remote, 'licence-tvs/actions/0');
  expect(await text(page, 'licence-tvs-add')).toBe(tv.words['licence.addTv']);
  await remote.go('OK', 'licence-add-tv/field/0');
  await typeIn(remote, page.getByTestId('licence-add-tv-screen'), 'licence-add-tv', 'licence-add-tv-code', linkCode);
  await remote.press('OK');
  await expect(page.getByTestId('licence-add-tv')).toHaveAttribute('data-phase', 'waiting', { timeout: 30_000 });
}

/** The link screen's code once it shows (`licence-link`'s `data-code`), as it draws it. */
export async function shownLinkCode(tv: Tv): Promise<string> {
  const screen = tv.page.getByTestId('licence-link');
  await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 30_000 });
  const code = (await screen.getAttribute('data-code')) ?? '';
  expect(code).toMatch(/^[0-9A-Z]{8}$/);
  expect(await text(tv.page, 'licence-link-code')).toBe(`${code.slice(0, 4)} ${code.slice(4)}`);
  return code;
}

/** On the lock card: "I already have a licence", the link screen and its code. */
export async function linkFromCard(tv: Tv): Promise<string> {
  await tv.remote.expectFocus('licence-lock/actions/0');
  await tv.remote.go(tv.next, 'licence-lock/actions/1');
  expect(await text(tv.page, 'lock-have')).toBe(tv.words['lock.have']);
  await tv.remote.go('OK', 'licence-link/actions/0');
  return shownLinkCode(tv);
}

/** On Your TVs: row `index` removed ("Remove"), the list then `count` long. */
export async function removeRow(tv: Tv, index: number, count: number): Promise<void> {
  const { page, remote } = tv;
  await moveTo(remote, `licence-tvs/rows/${index}`);
  await remote.go('OK', 'licence-remove/buttons/0');
  await remote.go(tv.next, 'licence-remove/buttons/1');
  expect(await text(page, 'licence-remove-confirm')).toBe(tv.words['licence.remove']);
  await remote.press('OK');
  await expect(page.getByTestId('licence-tvs')).toHaveAttribute('data-count', String(count), { timeout: 30_000 });
}

/** Your TVs' rows: each one's name and whether it is this TV. */
export async function tvRows(page: Page): Promise<[string, boolean][]> {
  const rows = await page
    .locator('[data-testid^="licence-tv-"]')
    .evaluateAll((nodes) =>
      nodes.filter((row) => /^licence-tv-\d+$/.test(row.getAttribute('data-testid') ?? '')).map((row) => [row.querySelector('.z-row__name')?.textContent ?? '', row.querySelector('[data-testid="licence-tv-self"]') !== null] as [string, boolean]),
    );
  return rows.map(([name, self]) => [stripIsolates(name), self]);
}

/** Your TVs' rows: whether each one shows "Covered" (step 96m2, T8). */
export async function coveredRows(page: Page): Promise<boolean[]> {
  return page
    .locator('[data-testid^="licence-tv-"]')
    .evaluateAll((nodes) => nodes.filter((row) => /^licence-tv-\d+$/.test(row.getAttribute('data-testid') ?? '')).map((row) => row.querySelector('[data-testid="licence-tv-covered"]') !== null));
}
