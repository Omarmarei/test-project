import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { deriveBackupMaster, deriveHouseholdKey, householdKeys, licenceKeys, toBase64Url } from '@lablo/crypto';
import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { t as phoneSay } from '../apps/web/src/phone/catalog';
import { E2E_DATABASE, serverUrl, withDatabase } from '../apps/web/test/web-db';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { appIdFor } from '../tv-defines.config';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { doc } from './config-server';
import { leaks } from './no-plaintext';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * RELAY step 87g2 (decision 16): Settings › Licence › "Get reminders by email" against the real API
 * (`next start` and `lablo_e2e`, through the test front), its QR's link opened on a phone.
 *
 * - **The TV:** "Make a Lablo code" (the real household route), then a pass for the household
 *   (support's pass voucher, `pnpm licence voucher --kind pass`, redeemed with the TV's own id on
 *   the real route: since decision 20 a pass is a voucher's only, and the reminders are for a
 *   licence that ends) and "Check now":
 *   the page gets the row after Your TVs. A server that can't mail (a 503, answered on the page's
 *   route) says so, and "Try again" asks the real route: the QR of `<API>/remind?t=<the household's
 *   mail link>&lang=<the TV's language>`.
 * - **The phone** (a Pixel 7) opens that link: the reminders page in the TV's language takes an
 *   address; the confirm mail (the e2e server's memory sender, `/dev/mail`) links the confirm page,
 *   whose button starts the reminders.
 * - **Nothing else:** the address reached the server only from the phone; the code and the
 *   household key in no request.
 */

/** The real API (`next start`), as playwright.web.config.ts starts it. */
const API = `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`;
const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = { platform: 'browser', appId: appIdFor('webos') } as const;
/** The dev app's version (`__APP_VERSION__`: apps/tv/package.json's). */
const APP_VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string }).version;
const DAY = 86_400_000;
/** The TV's licence check, on the front's origin. */
const CHECK = '**/v1/licence/check';
/** The TV's ask for the household's mail link. */
const MAIL_LINK = '**/v1/licence/mail-link';

/** One pass voucher, made as support makes one: `pnpm licence voucher --kind pass --yes` on `lablo_e2e`. */
function makePassVoucher(): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const result = spawnSync(process.execPath, [tsx, 'apps/web/admin/licence.ts', 'voucher', '--kind', 'pass', '--yes'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: withDatabase(serverUrl(), E2E_DATABASE) },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const output = `${result.stdout}${result.stderr}`;
  expect(result.status, output).toBe(0);
  const code = /^\s+([0-9A-HJKMNP-TV-Z]{12})\s*$/m.exec(result.stdout)?.[1];
  expect(code, output).toBeDefined();
  return code!;
}

/** A POST to the API through the front, as a TV sends it; its status and parsed answer. */
async function post(front: ApiFront, route: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const answer = await fetch(`${front.origin}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: answer.status, body: await answer.json() };
}

/** The mails the e2e server's memory sender holds for `email`, the newest first. */
async function mailsTo(email: string): Promise<Array<{ subject: string; text: string }>> {
  return ((await (await fetch(`${API}/dev/mail?to=${encodeURIComponent(email)}`)).json()) as { mails: Array<{ subject: string; text: string }> }).mails;
}

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

let fronts = 0;

async function withFront(run: (front: ApiFront) => Promise<void>): Promise<void> {
  fronts += 1;
  const front = await startApiFront({ upstream: API, address: `10.237.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}
const focus = (page: Page): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');
const testIds = (page: Page, selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''));

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';

  test(`"Get reminders by email": a pass on a Lablo code, the QR opened on a phone, an address sent, the confirm mail's link pressed (${locale})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    const email = `tv-remind-${tag}-${Date.now()}@example.com`;
    const device = `e2e-api-87g2-${tag}-${Date.now()}`;
    try {
      await withFront(async (front) => {
        // Every TV locked after its trial; the checks can't reach the server yet, so the TV counts its own.
        front.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
        await page.route(CHECK, (route) => route.abort());
        const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `device=${device}&api=${encodeURIComponent(front.origin)}&locale=${locale}`);
        await settled(live);
        await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 20_000 }).toEqual(['trial', 0, false]);
        const posts = (to: string) => front.forwarded.filter((f) => f.path === to && f.method === 'POST');

        let code = '';
        let householdId = '';
        await test.step('"Make a Lablo code": the real household route; a trial gets no reminders row (nor Buy, before it locks)', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'licence');
          await remote.go('OK', 'licence/actions/0');
          await remote.go(next, 'licence/actions/1');
          await remote.press('OK');
          await expect(page.getByTestId('licence-code-screen')).toBeVisible({ timeout: 60_000 });
          code = (await page.getByTestId('licence-code-value').getAttribute('data-code')) ?? '';
          householdId = householdKeys(await deriveHouseholdKey(code)).householdId;
          await remote.go('OK', 'licence/actions/1');
          expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-check', 'licence-show', 'licence-tvs', 'licence-close']);
        });

        await test.step('a pass for the household (a pass voucher redeemed with the TV\'s own id), then "Check now": the row after Your TVs', async () => {
          // The TV's own id and secret, from its device ID (as the app derives them).
          const tv = licenceKeys(await deriveBackupMaster(device, BUILD.platform, BUILD.appId));
          const redeemed = await post(front, '/v1/licence/redeem', { tvId: tv.tvId, secret: tv.secret, platform: BUILD.platform, appVersion: APP_VERSION, code: makePassVoucher() });
          // The TV has a seat: the pass is its household's.
          expect(redeemed.status).toBe(200);
          const token = JSON.parse((redeemed.body as { doc: string }).doc) as Record<string, unknown>;
          expect(token).toMatchObject({ state: 'licensed', licence: { kind: 'pass' }, seats: 1, codeLicence: { kind: 'pass' } });
          await page.unroute(CHECK);
          await remote.go(back, 'licence/actions/0');
          await remote.press('OK');
          await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.seats, v.household])), { timeout: 30_000 }).toEqual(['licensed', 1, true]);
          expect((await licence(page))?.ends ?? 0).toBeGreaterThan(Date.now() + 360 * DAY);
          await expect(page.getByTestId('licence-mail')).toBeVisible();
          expect(await testIds(page, '.licence__buttons [data-testid]')).toEqual(['licence-check', 'licence-show', 'licence-tvs', 'licence-mail', 'licence-buy', 'licence-close']);
          expect(await text(page, 'licence-mail')).toBe(words['licence.mail']);
        });

        let link = '';
        await test.step('a server that can\'t mail: its line and "Try again"; then the real route\'s link in the QR', async () => {
          await page.route(MAIL_LINK, (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
          for (let i = 1; i <= 3; i++) await remote.go(next, `licence/actions/${i}`);
          await remote.go('OK', 'licence-mail/actions/0');
          const screen = page.getByTestId('licence-mail');
          await expect(screen).toHaveAttribute('data-phase', 'failed', { timeout: 30_000 });
          await expect(page.getByTestId('licence-mail-error')).toHaveAttribute('data-trouble', 'unavailable');
          expect(await text(page, 'licence-mail-error')).toBe(words['licence.mailUnavailable']);
          expect(await testIds(page, '.pair__actions [data-testid]')).toEqual(['licence-mail-again', 'licence-mail-close']);
          await remote.expectFocus('licence-mail/actions/0');
          await page.unroute(MAIL_LINK);
          await remote.press('OK');
          await expect(screen).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
          await remote.expectFocus('licence-mail/actions/0');
          expect(await testIds(page, '.pair__actions [data-testid]')).toEqual(['licence-mail-close']);
          // (The 503 was the page's own: the front saw one ask, the real route's.)
          expect(posts('/v1/licence/mail-link').map((f) => f.status)).toEqual([200]);
          link = (await screen.getAttribute('data-link')) ?? '';
          const token = new RegExp(`^${front.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/remind\\?t=([A-Za-z0-9_-]{43})\\.([0-9]{13})\\.[A-Za-z0-9_-]{43}&lang=${tag}$`).exec(link);
          expect(token, link).not.toBeNull();
          expect(token![1]).toBe(householdId);
          // (It ends two hours on, by the server's clock.)
          expect(Math.abs(Number(token![2]) - (Date.now() + 2 * 3_600_000))).toBeLessThan(5 * 60_000);
          expect(await text(page, 'licence-mail-body')).toBe(words['licence.mailBody']);
          expect(await text(page, 'licence-mail-confirm')).toBe(words['licence.mailConfirm']);
          await expect(page.locator('[data-testid=licence-mail] .pair__qr')).toBeVisible();
        });

        const tab = await phone.newPage();
        await test.step('the phone opens the link: the reminders page in the TV\'s language takes an address', async () => {
          await tab.goto(link);
          const root = tab.getByTestId('remind');
          await expect(root).toHaveAttribute('lang', tag);
          await expect(tab.getByTestId('remind-title')).toHaveText(phoneSay(tag, 'remind.ask.title'));
          await tab.getByTestId('remind-email').fill(email);
          await tab.getByTestId('remind-send').click();
          await expect(tab.getByTestId('remind-note')).toHaveText(phoneSay(tag, 'remind.ask.sent', { hours: EMAIL_CONFIRM_HOURS }));
        });

        await test.step('the confirm mail\'s link: the confirm page, whose button starts the reminders', async () => {
          const mails = await mailsTo(email);
          expect(mails).toHaveLength(1);
          const found = new RegExp(`https?://[^\\s/]+(/remind/confirm\\?t=[^\\s&]+&lang=${tag})`).exec(mails[0]!.text);
          expect(found, 'the confirm mail links /remind/confirm in the TV\'s language').not.toBeNull();
          await tab.goto(new URL(found![1]!, link).toString());
          await expect(tab.getByTestId('remind-confirm')).toHaveAttribute('lang', tag);
          await tab.getByTestId('remind-confirm-press').click();
          await expect(tab.getByTestId('remind-confirm')).toHaveAttribute('data-view', 'done');
          await expect(tab.getByTestId('remind-confirm-result')).toHaveText(phoneSay(tag, 'remind.confirm.done'));
        });

        await test.step('Close: back on the row; Back leaves the page', async () => {
          await remote.go('OK', 'licence/actions/3');
          await remote.go('BACK', settingsRow('licence'));
          expect(await focus(page)).toBe(settingsRow('licence'));
        });

        // The address came only from the phone (the TV never sees it); the code and the household key reached no request.
        expect(front.received.filter((r) => r.body.toString('utf8').includes(email)).map((r) => r.path)).toEqual(['/v1/buyer/remind']);
        const key = await deriveHouseholdKey(code);
        for (const received of front.received) expect(leaks(received.body.toString('utf8'), [code, toBase64Url(key), toBase64Url(householdKeys(key).labelKey)]), received.path).toEqual([]);
      });
    } finally {
      await phone.close();
    }
    expect(errors).toEqual([]);
  });
}
