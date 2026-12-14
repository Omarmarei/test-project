import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { programmes } from '../apps/mock-provider/src/epg';
import { parseScenario } from '../apps/mock-provider/src/faults';
import type { MockServer } from '../apps/mock-provider/src/server';
import { requestTz } from '../apps/mock-provider/src/state';
import { parseTimeshiftStart } from '../apps/mock-provider/src/time';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { stripIsolates } from '../packages/core/src/bidi';
import { guideOf, ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

/**
 * Catch-up from live under the provider's lag (RELAY step 66f), by keys, in English and Arabic,
 * after onboarding adds the mock provider's Xtream login, on the real clock, over 66a's scenario
 * `catchup-lag` (every archive behind now by `lag_s`; a start inside it answers 404 "Not in the
 * archive yet", with no `X-Mock-Archive-*` headers, so the start is read from the URL):
 * - **120 s:** INFO hides the bar on "Lablo Test 1 SMPTE" (101), LEFT rewinds a minute. That minute
 *   is 60–119 s back, so the mock refuses it (every URL and retry of the controller's ladder); the
 *   player then asks a minute further back (120–179 s), which the mock serves. No card between.
 * - **240 s:** both are refused; the channel plays live, and the hint "This part isn't in the
 *   channel's archive yet: back to live" shows, inside its box at both text sizes.
 * LEFT is pressed in the first half of a minute (past its first 3 s), at least three minutes into the programme on air:
 * so the first minute stays refused through the ladder's retries, and a minute further back is
 * still the programme's. The desktop plays none of this synthetic media (the picture of the step
 * back is in player-media.spec.ts). Screenshots: artifacts/screenshots.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;

/** The page's errors but the refusals' own: the browser logs each archive answered 404. */
const unexpected = (errors: readonly string[]): string[] => errors.filter((e) => e !== 'console: Failed to load resource: the server responded with a status of 404 (Not Found)');

/** One archive answer of the mock: its status and the start the URL asked for (epoch ms). */
interface ArchiveAnswer {
  readonly status: number;
  readonly start: number;
}

let app: MockServer;
let host: string;
const answers: ArchiveAnswer[] = [];

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  // Before listen: the hook sees every answer, refusals included.
  app.addHook('onResponse', async (request, reply) => {
    const found = /^\/timeshift\/[^/]+\/[^/]+\/\d+\/([^/]+)\/101\.(?:ts|m3u8)$/.exec(request.url);
    if (found === null) return;
    answers.push({ status: reply.statusCode, start: parseTimeshiftStart(decodeURIComponent(found[1]!), requestTz(app.mockState, request)) ?? NaN });
  });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The scenario `catchup-lag` with `lag` seconds (the shipped one has 120). */
function lagOf(lag: number): void {
  app.mockState.scenario = parseScenario({ description: `Every archive ${lag} s behind now`, rules: [{ faults: [{ type: 'catchup-lag', lag_s: lag }] }] }, 'catchup-lag');
}

const CATCHUP = ordered[0]!;

/** 101's programme on air at `ms`: its start (epoch ms). */
function onAirStart(ms: number): number {
  return programmes(guideOf(CATCHUP)!, ms, ms + 1)[0]!.start;
}

/**
 * Waits for the first half of a minute, past its first 3 s, at least three minutes into the
 * programme on air. (The 3 s: the mock's archive ends at now − lag in whole seconds, so a minute
 * further back asked in the minute's first second ends where the archive does and is refused too.
 * A gone stream fails at once since step 42b, so the step back now comes within a second.)
 */
async function goodMoment(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const now = Date.now();
        if (now % MINUTE >= 3_000 && now % MINUTE < 20_000 && now - onAirStart(now) >= 3 * MINUTE) return true;
        await page.waitForTimeout(500);
        return false;
      },
      { timeout: 240_000, intervals: [0] },
    )
    .toBe(true);
}

/** The bar's bottom (the hint over the bar) has every line inside its box, at both text sizes. */
async function expectFits(page: Page, root: string): Promise<void> {
  expect(await misfits(page, root)).toEqual([]);
  await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));
  try {
    await page.waitForTimeout(300);
    expect(await misfits(page, root)).toEqual([]);
  } finally {
    await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
  }
}

/**
 * Waits for a good moment on the live list (the synthetic live stream never plays here, so the
 * player opens just before the key), opens the player on 101 live, hides the bar and presses
 * LEFT: the minute asked first (epoch ms).
 */
async function minuteBack(page: Page, remote: RemoteDriver): Promise<number> {
  await remote.go('DOWN', 'live/channels/1');
  await remote.go('UP', 'live/channels/0');
  await goodMoment(page);
  await remote.go('OK', 'player/actions/1');
  const player = page.getByTestId('player');
  await expect(page.getByTestId('player-now')).toBeVisible();
  await expect(player).toHaveAttribute('data-archive', '');
  await remote.press('INFO');
  await expect(player).toHaveAttribute('data-info', 'false');
  const pressed = Date.now();
  await remote.press('LEFT');
  await expect(player).not.toHaveAttribute('data-archive', '');
  // Still in the minute's first 40 s (the ladder's retries then stay inside the lag).
  expect(pressed % MINUTE).toBeLessThan(40_000);
  return Math.floor((pressed - MINUTE) / MINUTE) * MINUTE;
}

test.describe('catch-up from live under the provider\'s lag (RELAY step 66f)', () => {
  test.beforeAll(() => {
    expect([CATCHUP.id, CATCHUP.archiveDays]).toEqual([101, 7]);
  });

  for (const [locale, tag] of [
    ['en-US', 'en'],
    ['ar-SA', 'ar'],
  ] as const) {
    const words = tag === 'ar' ? AR : EN;

    test(`a refused minute is asked a minute further back, with no card (lag 120 s, ${locale})`, async ({ page }) => {
      test.setTimeout(330_000);
      lagOf(120);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      const from = answers.length;
      const first = await minuteBack(page, remote);
      // The minute a minute back: refused on every URL and retry; then a minute further back, served.
      await expect.poll(() => answers.slice(from).some((a) => a.status === 200), { timeout: 60_000 }).toBe(true);
      const mine = answers.slice(from);
      expect(mine[0]).toEqual({ status: 404, start: first });
      const refused = mine.filter((a) => a.start === first);
      const back = mine.filter((a) => a.start === first - MINUTE);
      expect(refused.length + back.length).toBe(mine.length);
      expect(refused.every((a) => a.status === 404)).toBe(true);
      expect(back.length).toBeGreaterThan(0);
      expect(back.every((a) => a.status === 200)).toBe(true);
      // Still the programme on air, from the archive, behind live; no card, no hint.
      const player = page.getByTestId('player');
      await expect(player).not.toHaveAttribute('data-archive', '');
      await expect(page.getByTestId('player-card')).toHaveCount(0);
      await expect(page.getByTestId('player-not-yet')).toHaveCount(0);
      await expect(page.getByTestId('player-seek')).toHaveAttribute('data-behind', /^[2-9]$/);
      expect(unexpected(errors)).toEqual([]);
    });

    test(`the step back refused too: live, with the hint (lag 240 s, ${locale})`, async ({ page }) => {
      test.setTimeout(330_000);
      lagOf(240);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      const from = answers.length;
      const player = page.getByTestId('player');
      const first = await minuteBack(page, remote);
      const plays = Number(await player.getAttribute('data-plays'));
      // Both minutes refused, then the channel live with the hint (the archive gone from the bar).
      const hint = page.getByTestId('player-not-yet');
      await expect(hint).toBeVisible({ timeout: 60_000 });
      await expect(player).toHaveAttribute('data-archive', '');
      expect(stripIsolates((await hint.textContent()) ?? '')).toBe(words['player.notYet']);
      await expectFits(page, '.player__bottom');
      await page.screenshot({ path: path.join(SHOTS, `live-lag-${tag}.png`), animations: 'disabled' });
      // The archive's play (after the keys rested), its step back, then live: three plays more.
      expect(Number(await player.getAttribute('data-plays'))).toBe(plays + 3);
      const mine = answers.slice(from);
      expect(mine.length).toBeGreaterThan(1);
      expect(mine[0]!.start).toBe(first);
      expect(new Set(mine.map((a) => a.start))).toEqual(new Set([first, first - MINUTE]));
      expect(mine.every((a) => a.status === 404)).toBe(true);
      await expect(page.getByTestId('player-card')).toHaveCount(0);
      // It goes after the bar's time.
      await expect(hint).toHaveCount(0, { timeout: 10_000 });
      expect(unexpected(errors)).toEqual([]);
    });
  }
});
