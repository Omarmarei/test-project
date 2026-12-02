import type { Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { REMOTE_RELAY_ORIGIN, REMOTE_RELAY_TTL_MS } from './remote-relay';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import type { Misfit } from './text-fit';
import { misfits } from './text-fit';

/**
 * RELAY step 78a1 (ADR-017): the TV's "Phone remote" against the real relay (`wrangler dev`, rooms
 * of 30 s) and the real phone page `/r` (`next start`, through the test front), in English and
 * Arabic. Settings › "Phone remote" loads remote.js behind its own loading screen (the first load
 * held), then first answers "too many" and "unavailable" (the room opens answered by the test),
 * and "Try again" opens a room: its QR's link is the API's `/r` with the room and its key. A phone opens the link and the TV lets it in at once: "Phone connected" on the TV,
 * connected on the phone. Back keeps the phone, the live list's yellow key comes back to it, and
 * "Disconnect the phone" ends it on both. The yellow key opens a new room, which ends with its
 * time; "New code" opens another, and "Done" closes it. Each view's text fits its box at both text
 * sizes (`html[data-large-text]`, as main sets it; the screen has no list, whose rows Larger text
 * also scales).
 *
 * The TV's room opens go out with a TEST-NET `cf-connecting-ip` of their own, so the relay's 10
 * opens a minute for 127.0.0.1 stay with e2e/remote-page-api.spec.ts. Each test opens 4 rooms.
 */

/** The relay's room opens, as the TV's companion worker asks them. */
const ROOMS = `${REMOTE_RELAY_ORIGIN}/v1/rooms`;
/** A run's own TEST-NET addresses for the relay's open limit, a pair a run. */
const SEED = Math.floor(Date.now() / 1000) % 120;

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
  const front = await startApiFront({ upstream: `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`, address: `10.245.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

/** The room opens the test answers itself, in turn (`null`: on to the relay). */
type Held = { status: number; headers: Record<string, string> } | null;

/**
 * The TV's room opens: each goes to the relay with `address` as Cloudflare's caller, unless the
 * test holds an answer for it. Counts the opens that reached the relay.
 */
async function routeRooms(page: Page, address: string): Promise<{ held: Held[]; opened: () => number }> {
  const held: Held[] = [];
  let opened = 0;
  await page.route(ROOMS, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    const answer = held.shift() ?? null;
    if (answer !== null) return route.fulfill({ status: answer.status, headers: { 'Access-Control-Allow-Origin': '*', ...answer.headers }, body: '{}' });
    opened += 1;
    return route.continue({ headers: { ...request.headers(), 'cf-connecting-ip': address } });
  });
  return { held, opened: () => opened };
}

const LINK = (origin: string): RegExp => new RegExp(`^${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/r#r=[A-Za-z0-9_-]{22}&k=[A-Za-z0-9_-]{43}$`);

for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the phone remote by its QR: a phone let in, kept on Back, the yellow key, disconnected, a room's end and a new code (${locale})`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `192.0.2.${SEED * 2 + n}`);
    const screen: Locator = page.getByTestId('remote');
    const found: Record<string, Misfit[]> = {};
    /** The screen's text at both sizes, as main sets them, back to normal after. */
    const fits = async (name: string): Promise<void> => {
      for (const large of [false, true]) {
        await page.evaluate((on) => {
          if (on) document.documentElement.setAttribute('data-large-text', 'on');
          else document.documentElement.removeAttribute('data-large-text');
        }, large);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(150);
        const list = await misfits(page);
        const label = `${name}-${large ? 'large' : 'normal'}`;
        if (list.length > 0) found[label] = list;
        await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-${label}.png`, animations: 'disabled' });
      }
      await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
    };
    const toLive = async (): Promise<void> => {
      await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\//);
    };

    await withFront(async (front) => {
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));

      await test.step('Settings › "Phone remote": too many rooms, then the relay unavailable; "Try again" leads', async () => {
        rooms.held.push({ status: 429, headers: { 'Retry-After': '60' } }, { status: 503, headers: {} });
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await expect(page.getByTestId('settings-remote')).toContainText(words['settings.remote']);
        // remote.js's own loading screen on a slow first load: the dev server serves its entry as a module, held for 2 s.
        await page.route(/\/src\/remote\/remote\.ts/, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 2_000));
          await route.continue();
        });
        await remote.press('OK');
        const loading = page.getByTestId('lazy-loading');
        await expect(loading).toHaveAttribute('data-phase', 'spinner');
        await expect(loading).toHaveAttribute('data-screen', 'remote-loading');
        await remote.expectFocus('phone-remote/actions/0', 15_000);
        await page.unroute(/\/src\/remote\/remote\.ts/);
        await expect(screen).toHaveAttribute('data-view', 'unavailable');
        await expect(screen).toHaveAttribute('data-failure', 'rate');
        await expect(page.getByTestId('remote-error')).toHaveText(words['pair.rate']);
        await expect(page.getByTestId('remote-retry')).toHaveText(words['loading.retry']);
        await fits('rate');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-failure', 'status');
        await expect(page.getByTestId('remote-error')).toHaveText(words['remote.unavailable']);
        await fits('unavailable');
        expect(rooms.opened()).toBe(0);
      });

      let first = '';
      await test.step("a room: the QR of the phone page's link; the phone let in at once", async () => {
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code');
        first = (await screen.getAttribute('data-link'))!;
        expect(first).toMatch(LINK(front.origin));
        expect(rooms.opened()).toBe(1);
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        await expect(screen).toHaveAttribute('data-phone', 'false');
        await expect(page.getByTestId('pair-qr')).toBeVisible();
        await expect(page.getByTestId('remote-title')).toHaveText(words['remote.title']);
        await expect(page.getByTestId('remote-state')).toHaveText(words['pair.waiting']);
        await remote.expectFocus('phone-remote/actions/0');
      });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        const phoneView = phone.getByTestId('remote');
        await test.step('the phone opens the link: connected on both, no digits to compare', async () => {
          await phone.goto(first);
          await expect(phoneView).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await expect(phoneView).toHaveAttribute('lang', tag);
          await expect(screen).toHaveAttribute('data-view', 'paired');
          await expect(screen).toHaveAttribute('data-phone', 'here');
          await expect(page.getByTestId('remote-title')).toHaveText(words['remote.connected']);
          await expect(page.getByTestId('remote-state')).toHaveText(words['remote.connectedBody']);
          await expect(page.getByTestId('remote-disconnect')).toHaveText(words['remote.disconnect']);
          await remote.expectFocus('phone-remote/actions/0');
          await fits('paired');
        });

        await test.step('Back keeps the phone; the live list’s yellow key comes back to it', async () => {
          await remote.go('BACK', settingsRow('remote'));
          await remote.press('BACK');
          await toLive();
          await remote.press('YELLOW');
          await remote.expectFocus('phone-remote/actions/0');
          await expect(screen).toHaveAttribute('data-view', 'paired');
          await expect(screen).toHaveAttribute('data-phone', 'here');
          await expect(phoneView).toHaveAttribute('data-view', 'connected');
          expect(rooms.opened()).toBe(1);
        });

        await test.step('"Disconnect the phone": the live list on the TV, the TV’s goodbye on the phone', async () => {
          await remote.go(next, 'phone-remote/actions/1');
          await remote.go(next, 'phone-remote/actions/2');
          await remote.press('OK');
          await toLive();
          await expect(phoneView).toHaveAttribute('data-view', 'ended', { timeout: 10_000 });
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'bye');
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }

      let second = '';
      await test.step("the yellow key opens a new room, which ends with its time; \"New code\" leads", async () => {
        await remote.press('YELLOW');
        await remote.expectFocus('phone-remote/actions/0');
        await expect(screen).toHaveAttribute('data-view', 'code');
        second = (await screen.getAttribute('data-link'))!;
        expect(second).toMatch(LINK(front.origin));
        expect(second).not.toBe(first);
        expect(rooms.opened()).toBe(2);
        await expect(screen).toHaveAttribute('data-view', 'ended', { timeout: REMOTE_RELAY_TTL_MS + 15_000 });
        await expect(screen).toHaveAttribute('data-why', 'time');
        await expect(page.getByTestId('remote-ended')).toHaveText(words['remote.ended']);
        await expect(page.getByTestId('remote-new-code')).toHaveText(words['pair.newCode']);
        await remote.expectFocus('phone-remote/actions/0');
        await fits('ended');
      });

      await test.step('"New code": another room; "Done" closes it', async () => {
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code');
        const third = (await screen.getAttribute('data-link'))!;
        expect(third).toMatch(LINK(front.origin));
        expect(third).not.toBe(second);
        expect(rooms.opened()).toBe(3);
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        await fits('code');
        await remote.expectFocus('phone-remote/actions/0');
        await remote.press('OK');
        await toLive();
        await expect(page.getByTestId('remote-screen')).toHaveCount(0);
      });
    });

    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}
