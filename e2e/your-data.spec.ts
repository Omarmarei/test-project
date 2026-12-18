import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page, Route } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import type { MessageKey } from '../apps/tv/src/i18n';
import { stripIsolates } from '../packages/core/src/bidi';
import type { TvDataResponse, TvEraseKept } from '../packages/protocol/src/tv-data';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, shownSettingsRows, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * Settings › "Your data" (legal run, Task 11), in English, Arabic, French and Spanish with Larger
 * text, against the API's answers faked at `/v1/tv/data`, `/v1/tv/erase` and `/v1/telemetry/erase`
 * (the real routes are proven by `apps/web/test/tv-data.web.test.ts`):
 *
 * - The row, between "Licence" and "About", with its name and line; the page in two columns (what
 *   this TV keeps and what the server keeps, counted, on the reading side; the buttons and the
 *   address on the other), nothing clipped and inside the safe area.
 * - "Show it on my phone": the QR screen, its link the API's origin, the page's path and the TV's
 *   language; Close returns to the button.
 * - The erase's question (Cancel first): Cancel sends nothing; "Erase" sends the TV's two fields
 *   once, then says what stays, line by line, and reads the server's part again.
 * - "Clear this TV"'s question, cancelled; in English the clear itself (the test's own context,
 *   thrown away after): the app starts again at setup.
 */

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };
const DAY = 86_400_000;
const B43 = (c: string): string => c.repeat(43);

/** The page's path as the server signs one (`TV_DATA_TOKEN`'s shape: a TV and its household). */
const PAGE = `/data/d${(Date.now() + 10 * 60_000).toString(36)}~${B43('A')}~${B43('B')}.${B43('C')}`;
/** What stays after the erase, as the fake server answers: all four, the longest the page shows (the seat stays when the code removed its TVs for the month). */
const KEPT: readonly TvEraseKept[] = ['trial-used', 'licence', 'agreement', 'seat'];
const KEPT_KEY: Record<TvEraseKept, MessageKey> = { 'trial-used': 'yourData.keptTrial', licence: 'yourData.keptLicence', agreement: 'yourData.keptAgreement', seat: 'yourData.keptSeat' };

const NOW = Date.now();
/** Everything kept: the TV (2 lines: its record and its countries), its seat, a licence, an agreement, the household. */
const BEFORE: TvDataResponse = {
  held: {
    tv: { platform: 'browser', firstSeen: NOW - 3 * DAY, lockFrom: null, lockCountry: null, noTrial: false, blockedAt: null, blockedWhy: null, warnWhy: null, warnUntil: null, lastCheckAt: NOW, lastAppVersion: '1.1.0', country: 'SA', storeCountry: null, vpnSeenAt: null, failedCodes: 0, failedTryAt: null },
    countries: [
      { country: 'SA', firstSeen: NOW - 3 * DAY, lastSeen: NOW, checks: 4 },
      { country: 'AE', firstSeen: NOW - 2 * DAY, lastSeen: NOW - DAY, checks: 1 },
    ],
    seat: { seat: 's1', addedAt: NOW - 2 * DAY, seenAt: NOW, labelSealed: true },
    licences: [{ id: 'l1', kind: 'one', store: 'web', until: null, createdAt: NOW - DAY, refundedAt: null, stoppedAt: null, stopEnds: null, amount: '12.99', currency: 'USD', usd: '12.99', country: 'SA', region: null, channel: null, termsVersion: '2026-12', agreedAt: NOW - DAY, of: 'household' }],
    agreements: [{ kind: 'terms', version: '2026-12', lang: 'en', agreedAt: NOW - 3 * DAY, receivedAt: NOW - 3 * DAY, country: 'SA', storeCountry: null }],
    household: { createdAt: NOW - 2 * DAY, tvs: 2, syncCopies: 1, syncBytes: 2048, mails: 1, paymentStarted: null },
  },
  page: PAGE,
};
/** After the erase: what stays (the record, marked; the licence; the agreement; the seat, its name erased, and so the household). */
const AFTER: TvDataResponse = { held: { ...BEFORE.held, countries: [] }, page: PAGE };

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

interface Calls {
  data: string[];
  erase: string[];
  reports: number;
  erased: boolean;
}

/** The three routes faked on the page (the data worker's requests included). */
async function fakeApi(page: Page): Promise<Calls> {
  const calls: Calls = { data: [], erase: [], reports: 0, erased: false };
  const json = (route: Route, body: unknown): Promise<void> => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await page.route('**/v1/tv/data', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
    calls.data.push(route.request().postData() ?? '');
    return json(route, calls.erased ? AFTER : BEFORE);
  });
  await page.route('**/v1/tv/erase', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
    calls.erase.push(route.request().postData() ?? '');
    calls.erased = true;
    return json(route, { kept: KEPT });
  });
  await page.route('**/v1/telemetry/erase', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
    calls.reports += 1;
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  return calls;
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
/** A catalog line up to its first placeholder. */
const head = (line: string): string => line.split('{')[0]!;

for (const { locale, tag, words } of [
  { locale: 'en-US', tag: 'en', words: ENGLISH },
  { locale: 'ar-SA', tag: 'ar', words: AR },
  { locale: 'fr-CA', tag: 'fr', words: FR },
  { locale: 'es-US', tag: 'es', words: ES },
] as const) {
  const rtl = tag === 'ar';
  const next = rtl ? 'LEFT' : 'RIGHT';
  const w = (key: MessageKey): string => (words as Record<string, string>)[key]!;

  test(`Settings › "Your data": the page, the phone's QR, the erase and what stays, the clear's question, with Larger text (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const calls = await fakeApi(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));

    const inside = async (id: string): Promise<void> => {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, id).not.toBeNull();
      expect(box!.x, id).toBeGreaterThanOrEqual(SAFE.left);
      expect(box!.y, id).toBeGreaterThanOrEqual(SAFE.top);
      expect(box!.x + box!.width, id).toBeLessThanOrEqual(SAFE.right);
      expect(box!.y + box!.height, id).toBeLessThanOrEqual(SAFE.bottom);
    };

    await test.step('the row: under "Licence" (when it shows), above "About", with its name and line', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'yourData');
      const rows = await shownSettingsRows(remote);
      expect(rows.indexOf('about')).toBe(rows.indexOf('yourData') + 1);
      expect(stripIsolates((await page.locator('[data-testid=settings-yourData] .settings__name').textContent()) ?? '')).toBe(w('settings.yourData'));
      expect(stripIsolates((await page.locator('[data-testid=settings-yourData] .settings__hint').textContent()) ?? '')).toBe(w('settings.yourDataHint'));
      await remote.go('DOWN', settingsRow('about', rows));
      await remote.go('UP', settingsRow('yourData', rows));
    });

    await test.step('the page: two columns, the server\'s part counted, three buttons, nothing clipped', async () => {
      await remote.press('OK');
      await expect(page.getByTestId('your-data')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      await expect(page.getByTestId('your-data-phone')).toBeVisible();
      await remote.expectFocus('your-data/actions/0');
      expect(calls.data).toHaveLength(1);
      expect(calls.data[0]).toContain('"tvId"');
      expect(calls.data[0]).toContain('"secret"');
      expect(await text(page, 'your-data-title')).toBe(w('settings.yourData'));
      expect(await text(page, 'your-data-here')).toBe(w('yourData.here'));
      await expect(page.getByTestId('your-data-server')).toHaveAttribute('data-count', '6');
      expect(await text(page, 'your-data-line-0')).toBe(w('yourData.tv'));
      expect(await text(page, 'your-data-line-2')).toBe(w('yourData.seat'));
      expect((await text(page, 'your-data-line-1')).startsWith(head(w('yourData.countries')))).toBe(true);
      expect((await text(page, 'your-data-line-5')).startsWith(head(w('yourData.household')))).toBe(true);
      expect([await text(page, 'your-data-phone'), await text(page, 'your-data-erase'), await text(page, 'your-data-clear')]).toEqual([w('yourData.phone'), w('yourData.erase'), w('yourData.clear')]);
      expect((await text(page, 'your-data-write')).startsWith(head(w('yourData.write')))).toBe(true);
      // Two columns: the kept part on the reading side, the buttons beside it, both starting at one height.
      const kept = await page.locator('.your-data__kept').boundingBox();
      const side = await page.getByTestId('your-data-actions').boundingBox();
      expect(kept).not.toBeNull();
      expect(side).not.toBeNull();
      if (rtl) expect(side!.x + side!.width).toBeLessThanOrEqual(kept!.x + 1);
      else expect(kept!.x + kept!.width).toBeLessThanOrEqual(side!.x + 1);
      expect(Math.abs(kept!.y - side!.y)).toBeLessThan(40);
      await page.screenshot({ path: path.join(SHOTS, `your-data-${tag}-page.png`), animations: 'disabled' });
      // (The title is in every Settings page's shared header: not checked here.)
      for (const id of ['your-data-server', 'your-data-phone', 'your-data-erase', 'your-data-clear', 'your-data-write']) await inside(id);
      expect(await misfits(page, '[data-testid=your-data]')).toEqual([]);
    });

    await test.step('"Show it on my phone": the QR of the API\'s page in the TV\'s language; Close returns', async () => {
      await remote.go('OK', 'your-data-phone/actions/0');
      const link = `${config.origin}${PAGE}?lang=${tag}`;
      await expect(page.getByTestId('your-data-phone-page')).toHaveAttribute('data-link', link);
      await expect(page.getByTestId('pair-qr')).toBeVisible();
      // (The link is too long to type: the code alone, its label the link.)
      await expect(page.getByTestId('pair-qr')).toHaveAttribute('aria-label', link);
      expect((await page.locator('[data-testid=your-data-phone-page] .pair__title').textContent()) ?? '').toContain(stripIsolates(w('yourData.phoneTitle')));
      await page.screenshot({ path: path.join(SHOTS, `your-data-${tag}-phone.png`), animations: 'disabled' });
      for (const id of ['pair-qr', 'your-data-phone-close']) await inside(id);
      expect(await misfits(page, '[data-testid=your-data-phone-page]')).toEqual([]);
      await remote.go('OK', 'your-data/actions/0');
      await remote.go('DOWN', 'your-data/actions/1');
    });

    await test.step('the erase\'s question, Cancel first: Cancel sends nothing', async () => {
      await remote.go('OK', 'your-data-confirm/actions/0');
      expect(stripIsolates((await page.getByTestId('your-data-confirm').textContent()) ?? '')).toContain(w('yourData.eraseTitle'));
      expect([await text(page, 'your-data-confirm-cancel'), await text(page, 'your-data-confirm-yes')]).toEqual([w('action.cancel'), w('yourData.eraseYes')]);
      await page.screenshot({ path: path.join(SHOTS, `your-data-${tag}-erase-question.png`), animations: 'disabled' });
      for (const id of ['your-data-confirm-cancel', 'your-data-confirm-yes']) await inside(id);
      expect(await misfits(page, '[data-testid=your-data-confirm]')).toEqual([]);
      await remote.go('OK', 'your-data/actions/1');
      expect(calls.erase).toEqual([]);
    });

    await test.step('"Erase": one request with the TV\'s fields, then what stays, line by line, and the server\'s part read again', async () => {
      await remote.go('OK', 'your-data-confirm/actions/0');
      await remote.go(next, 'your-data-confirm/actions/1');
      await remote.press('OK');
      await remote.expectFocus('your-data-done/actions/0', 20_000);
      expect(calls.erase).toHaveLength(1);
      expect(calls.erase[0]).toBe(calls.data[0]);
      const lines = (await page.locator('[data-testid=your-data-done-lines] p').allTextContents()).map(stripIsolates);
      expect(lines).toEqual([w('yourData.erasedKept')].concat(KEPT.map((kept) => w(KEPT_KEY[kept]))));
      await expect.poll(() => calls.data.length).toBe(2);
      await page.screenshot({ path: path.join(SHOTS, `your-data-${tag}-erased.png`), animations: 'disabled' });
      expect(await misfits(page, '[data-testid=your-data-done]')).toEqual([]);
      for (const id of ['your-data-done-lines', 'your-data-done-close']) await inside(id);
      // "Close": the page under it, read again: everything but the countries stays (their count says 0).
      await remote.go('OK', 'your-data/actions/1');
      await expect(page.getByTestId('your-data-done')).toHaveCount(0);
      await expect(page.getByTestId('your-data-server')).toHaveAttribute('data-count', '6');
      await expect.poll(() => text(page, 'your-data-line-1')).toMatch(/[0٠]$/);
      await expect(page.getByTestId('your-data-phone')).toBeVisible();
      expect(await misfits(page, '[data-testid=your-data]')).toEqual([]);
    });

    await test.step('"Clear this TV"\'s question, cancelled; Back returns to the row', async () => {
      // The focus stays on "Erase" (the same three buttons after the read).
      await remote.expectFocus('your-data/actions/1');
      await remote.go('DOWN', 'your-data/actions/2');
      await remote.go('OK', 'your-data-confirm/actions/0');
      expect(stripIsolates((await page.getByTestId('your-data-confirm').textContent()) ?? '')).toContain(w('yourData.clearTitle'));
      expect(await text(page, 'your-data-confirm-yes')).toBe(w('yourData.clearYes'));
      await page.screenshot({ path: path.join(SHOTS, `your-data-${tag}-clear-question.png`), animations: 'disabled' });
      expect(await misfits(page, '[data-testid=your-data-confirm]')).toEqual([]);
      await remote.go('OK', 'your-data/actions/2');
      await remote.press('BACK');
      await remote.expectFocus(settingsRow('yourData', await shownSettingsRows(remote)));
    });

    if (tag === 'en') {
      await test.step('"Clear": the database goes and the app starts again at setup (this test\'s context only)', async () => {
        await remote.press('OK');
        await expect(page.getByTestId('your-data')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
        await remote.go('DOWN', 'your-data/actions/1');
        await remote.go('DOWN', 'your-data/actions/2');
        await remote.go('OK', 'your-data-confirm/actions/0');
        await remote.go(next, 'your-data-confirm/actions/1');
        await remote.press('OK');
        const onboarding = page.getByTestId('onboarding');
        await expect(onboarding).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
        await remote.expectFocus('language/languages/0');
      });
    }

    expect(errors).toEqual([]);
  });
}
