import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { programmes } from '../apps/mock-provider/src/epg';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { stripIsolates } from '../packages/core/src/bidi';
import { guideOf, ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * Rewind on live, and "Go live" (RELAY step 66e), by keys, in English and Arabic, after onboarding
 * adds the mock provider's Xtream login, on the real clock (the mock's guide and archive cover now):
 * - **RW** on "Lablo Test 1 SMPTE" (101, seven days of archive) shows the programme on air as a
 *   catch-up with a seek waiting five minutes back, then asks the mock's archive for that minute
 *   (cut down), or for the programme's start when it began less than five minutes ago
 *   (`X-Mock-Archive-Start`). "Go live" sits at the end of the seek bar's row, the seventh button;
 *   OK on it plays the channel live.
 * - **LEFT with the bar hidden** (INFO hides it) asks for a minute back. FF past now goes live.
 * - **RW then FF before the keys rest** asks the archive nothing and plays nothing.
 * - **On "Lablo Test FR - Mire"** (110, no archive) RW does nothing, and LEFT with the bar hidden
 *   shows the bar.
 * The mock's media here is synthetic: the desktop never plays it (the picture is in
 * player-media.spec.ts). Screenshots: artifacts/screenshots.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;

/** One archive answer of the mock: the path asked and the window it served. */
interface ArchiveAnswer {
  readonly url: string;
  readonly status: number;
  readonly channel: number;
  readonly start: number;
}

let app: MockServer;
let host: string;
const answers: ArchiveAnswer[] = [];

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  // Before listen: the hook sees every answer.
  app.addHook('onResponse', async (request, reply) => {
    const start = reply.getHeader('x-mock-archive-start');
    if (request.url.indexOf('/timeshift/') === -1 && start === undefined) return;
    answers.push({ url: request.url, status: reply.statusCode, channel: Number(reply.getHeader('x-mock-archive-channel') ?? NaN), start: Number(start ?? NaN) });
  });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

const CATCHUP = ordered[0]!;
const NONE = ordered[2]!;

/** 101's programme on air at `ms`, in minutes. */
function onAirAt(ms: number): { start: number; end: number; title: string } {
  const p = programmes(guideOf(CATCHUP)!, ms, ms + 1)[0]!;
  return { start: p.start / MINUTE, end: p.stop / MINUTE, title: p.title };
}

/** The minute a rewind of `stepMs` at `ms` plays from: the target's minute, or the programme on air's start. */
function rewoundTo(ms: number, stepMs: number): number {
  return Math.max(Math.floor((ms - stepMs) / MINUTE), onAirAt(ms).start);
}

/** A box's edges. */
async function edges(page: Page, selector: string): Promise<{ left: number; right: number; top: number; bottom: number }> {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
}

/** The archive answers since `from`: each for 101, served from one of `starts` (minutes); that start. */
async function expectArchiveFrom(from: number, starts: readonly number[]): Promise<number> {
  await expect.poll(() => answers.length, { timeout: 10_000 }).toBeGreaterThan(from);
  const mine = answers.slice(from);
  expect(mine[0]!.url).toMatch(new RegExp(`^/timeshift/${U}/${P}/\\d+/\\d{4}-\\d{2}-\\d{2}:\\d{2}-\\d{2}/101\\.ts$`));
  const start = mine[0]!.start / 60;
  expect(starts).toContain(start);
  for (const a of mine) expect([a.status, a.channel, a.start]).toEqual([200, 101, start * 60]);
  return start;
}

test.describe('rewind on live, and "Go live" (RELAY step 66e)', () => {
  test.beforeAll(() => {
    expect([CATCHUP.id, CATCHUP.archiveDays, NONE.id, NONE.archiveDays]).toEqual([101, 7, 110, 0]);
  });

  for (const [locale, dir] of [
    ['en-US', 'ltr'],
    ['ar-SA', 'rtl'],
  ] as const) {
    const words = locale === 'ar-SA' ? AR : EN;
    const next = dir === 'ltr' ? 'RIGHT' : 'LEFT';
    const tag = locale === 'ar-SA' ? 'ar' : 'en';

    test(`RW asks the archive five minutes back, "Go live" plays live, LEFT with the bar hidden a minute back (${locale})`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      await remote.go('DOWN', 'live/channels/1');
      await remote.go('UP', 'live/channels/0');
      await remote.go('OK', 'player/actions/1');
      const player = page.getByTestId('player');
      await expect(page.getByTestId('player-now')).toBeVisible();
      await expect(player).toHaveAttribute('data-archive', '');

      // RW: the programme on air as a catch-up, the seek waiting five minutes back (or at the programme's start), then one play.
      const seek = page.getByTestId('player-seek');
      let asked = answers.length;
      let before = Date.now();
      await remote.press('RW');
      await remote.expectFocus('player/seek/0');
      await expect(seek).toHaveAttribute('data-behind', /^[1-5]$/);
      let after = Date.now();
      const onAir = Number(await player.getAttribute('data-archive'));
      expect([onAirAt(before).start, onAirAt(after).start]).toContain(onAir);
      const from = await expectArchiveFrom(asked, [rewoundTo(before, 5 * MINUTE), rewoundTo(after, 5 * MINUTE)]);
      await expect(seek).toHaveAttribute('data-seeking', 'false');
      expect(Number(await seek.getAttribute('data-at'))).toBe(from * MINUTE);
      await expect(seek).toHaveAttribute('data-behind', /^[1-9]\d*$/);
      expect(stripIsolates((await page.getByTestId('player-aired').textContent()) ?? '')).toContain(tag === 'ar' ? 'متأخر عن البث المباشر' : 'min behind live');

      // "Go live" at the end of the seek bar's row, by the live end of the timeline: at the right in both
      // languages (step 96o1, W9; it sat at the left in Arabic, beside 0:00); the row of five below it.
      const button = page.getByTestId('player-go-live');
      await expect(button).toBeVisible();
      expect(stripIsolates((await button.textContent()) ?? '')).toBe(words['player.goLive']);
      await expect(page.locator('.player__seek-row').getByTestId('player-go-live')).toHaveCount(1);
      await expect(page.locator('.player__actions .z-button')).toHaveCount(5);
      const slot = await edges(page, '[data-testid=player-go-live]');
      const bar = await edges(page, '[data-testid=player-seek]');
      const row = await edges(page, '.player__actions');
      const box = await edges(page, '[data-testid=player-bar]');
      expect(slot.left).toBeGreaterThanOrEqual(bar.right);
      // "… min behind live" after the timeline's live end, the Paused mark (when shown) before its start.
      const aired = await edges(page, '[data-testid=player-aired]');
      const length = await edges(page, '[data-testid=player-seek] .player__length');
      const elapsed = await edges(page, '[data-testid=player-seek] .player__elapsed');
      expect(aired.left).toBeGreaterThanOrEqual(length.right);
      expect(elapsed.left).toBeLessThan(length.left);
      expect(slot.top).toBeLessThan(bar.bottom);
      expect(slot.bottom).toBeGreaterThan(bar.top);
      expect(slot.bottom).toBeLessThanOrEqual(row.top);
      expect(slot.left).toBeGreaterThanOrEqual(box.left);
      expect(slot.right).toBeLessThanOrEqual(box.right);
      await page.screenshot({ path: path.join(SHOTS, `live-rewind-${tag}.png`), animations: 'disabled' });

      // The last button, past "Edit"; OK: the channel live, nothing more from the archive.
      await remote.go('DOWN', 'player/actions/1');
      for (let i = 2; i <= 5; i += 1) await remote.go(next, `player/actions/${i}`);
      await expect(button).toHaveAttribute('data-state', 'focused');
      const plays = Number(await player.getAttribute('data-plays'));
      asked = answers.length;
      await remote.press('OK');
      await expect(player).toHaveAttribute('data-plays', String(plays + 1));
      await expect(player).toHaveAttribute('data-archive', '');
      await expect(button).toHaveCount(0);
      await expect(page.getByTestId('player-start-over')).toBeVisible();
      await page.waitForTimeout(1000);
      expect(answers.length).toBe(asked);

      // INFO hides the bar; LEFT then rewinds a minute.
      await remote.press('INFO');
      await expect(player).toHaveAttribute('data-info', 'false');
      asked = answers.length;
      before = Date.now();
      await remote.press('LEFT');
      await expect(player).toHaveAttribute('data-info', 'true');
      await expect(player).not.toHaveAttribute('data-archive', '');
      after = Date.now();
      await expectArchiveFrom(asked, [rewoundTo(before, MINUTE), rewoundTo(after, MINUTE)]);

      // FF past now: live again.
      const again = Number(await player.getAttribute('data-plays'));
      await remote.press('FF');
      await expect(player).toHaveAttribute('data-archive', '', { timeout: 5_000 });
      await expect(player).toHaveAttribute('data-plays', String(again + 1));
      expect(errors).toEqual([]);
    });

    test(`RW then FF before the keys rest asks nothing; a channel without catch-up rewinds nothing (${locale})`, async ({ page }) => {
      test.setTimeout(90_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      await remote.go('DOWN', 'live/channels/1');
      await remote.go('UP', 'live/channels/0');
      await remote.go('OK', 'player/actions/1');
      const player = page.getByTestId('player');
      const seek = page.getByTestId('player-seek');
      await expect(page.getByTestId('player-now')).toBeVisible();

      // Back at now before the keys rest: the bar live again, no play, nothing asked.
      const plays = Number(await player.getAttribute('data-plays'));
      const asked = answers.length;
      await remote.press('RW', 'FF');
      await expect(seek).toHaveCount(0, { timeout: 5_000 });
      await expect(player).toHaveAttribute('data-archive', '');
      await page.waitForTimeout(1500);
      expect(answers.length).toBe(asked);
      await expect(player).toHaveAttribute('data-plays', String(plays));
      await remote.expectFocus('player/actions/1');

      // 110: no archive. RW does nothing; LEFT with the bar hidden shows it.
      await remote.press('CH_UP', 'CH_UP');
      await expect(player).toHaveAttribute('data-playing', '2');
      const zapped = Number(await player.getAttribute('data-plays'));
      await remote.press('RW');
      await page.waitForTimeout(1000);
      await expect(seek).toHaveCount(0);
      await expect(player).toHaveAttribute('data-plays', String(zapped));
      await remote.press('INFO');
      await expect(player).toHaveAttribute('data-info', 'false');
      await remote.press('LEFT');
      await expect(player).toHaveAttribute('data-info', 'true');
      await expect(seek).toHaveCount(0);
      await expect(player).toHaveAttribute('data-archive', '');
      expect(answers.length).toBe(asked);
      expect(errors).toEqual([]);
    });
  }
});
