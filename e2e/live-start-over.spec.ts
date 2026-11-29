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
 * Start over (RELAY step 66c) by keys, in English and Arabic, after onboarding adds the mock
 * provider's Xtream login, on the real clock (the mock's guide and archive cover now):
 * - **The live info bar:** on "Lablo Test 1 SMPTE" (101, seven days of archive) "Start over"
 *   sits at the end of the programme's line, the seventh button after the row's six. OK on it
 *   plays the programme on air from the archive: the mock is asked for the programme's own
 *   start (`X-Mock-Archive-Start`), and the bar of the catch-up has no "Start over". On "Lablo
 *   Test FR - Mire" (110, no archive) there is none.
 * - **The guide's cell on air:** OK on 101's opens "Watch live" (focused) and "Start over"; Back
 *   closes it on the same cell; "Start over" plays the programme from its start; "Watch live"
 *   plays live. On 110 OK plays at once.
 * The mock's media here is synthetic: the desktop never plays it, so no archive reaches its end
 * (66b's live edge is in player-state.test.ts). Screenshots: artifacts/screenshots.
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

async function text(page: Page, testId: string): Promise<string> {
  return stripIsolates((await page.getByTestId(testId).first().textContent()) ?? '');
}

/** A box's left and right edges. */
async function edges(page: Page, selector: string): Promise<{ left: number; right: number; top: number; bottom: number }> {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
}

/** The archive answers since `from`: each for 101, from `start` (minutes), served. */
async function expectArchiveFrom(from: number, start: number): Promise<void> {
  await expect.poll(() => answers.length).toBeGreaterThan(from);
  const mine = answers.slice(from);
  expect(mine[0]!.url).toMatch(new RegExp(`^/timeshift/${U}/${P}/\\d+/\\d{4}-\\d{2}-\\d{2}:\\d{2}-\\d{2}/101\\.ts$`));
  for (const a of mine) expect([a.status, a.channel, a.start]).toEqual([200, 101, start * 60]);
}

test.describe('start over (RELAY step 66c)', () => {
  test.beforeAll(() => {
    expect([CATCHUP.id, CATCHUP.archiveDays, NONE.id, NONE.archiveDays]).toEqual([101, 7, 110, 0]);
  });

  for (const [locale, dir] of [
    ['en-US', 'ltr'],
    ['ar-SA', 'rtl'],
  ] as const) {
    const words = locale === 'ar-SA' ? AR : EN;
    const next = dir === 'ltr' ? 'RIGHT' : 'LEFT';

    test(`the live info bar's "Start over" at the end of the programme's line, the seventh button (${locale})`, async ({ page }) => {
      test.setTimeout(90_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      await remote.go('DOWN', 'live/channels/1');
      await remote.go('UP', 'live/channels/0');
      await remote.go('OK', 'player/actions/0');
      const player = page.getByTestId('player');
      const button = page.getByTestId('player-start-over');
      await expect(button).toBeVisible();
      expect(await text(page, 'player-start-over')).toBe(words['player.startOver']);
      // On the programme's line, at its end: right in English, left in Arabic; the row of six below it.
      await expect(page.getByTestId('player-now').getByTestId('player-start-over')).toHaveCount(1);
      await expect(page.locator('.player__actions .z-button')).toHaveCount(6);
      const slot = await edges(page, '[data-testid=player-start-over]');
      const title = await edges(page, '[data-testid=player-now] .player__title');
      const row = await edges(page, '.player__actions');
      const bar = await edges(page, '[data-testid=player-bar]');
      if (dir === 'ltr') expect(slot.left).toBeGreaterThanOrEqual(title.right);
      else expect(slot.right).toBeLessThanOrEqual(title.left);
      expect(slot.bottom).toBeLessThanOrEqual(row.top);
      expect(slot.left).toBeGreaterThanOrEqual(bar.left);
      expect(slot.right).toBeLessThanOrEqual(bar.right);
      await page.screenshot({ path: path.join(SHOTS, `live-start-over-bar-${locale === 'ar-SA' ? 'ar' : 'en'}.png`), animations: 'disabled' });

      // The seventh button: past the pencil.
      for (let i = 1; i <= 6; i += 1) await remote.go(next, `player/actions/${i}`);
      await expect(button).toHaveAttribute('data-state', 'focused');
      await remote.press(next);
      await remote.expectFocus('player/actions/6');

      // OK: the programme on air from the archive, from its start.
      const asked = answers.length;
      const before = onAirAt(Date.now());
      await remote.go('OK', 'player/seek/0');
      const after = onAirAt(Date.now());
      const start = Number(await player.getAttribute('data-archive'));
      expect([before.start, after.start]).toContain(start);
      await expect(player).toHaveAttribute('data-playing', '0');
      await expect(page.getByTestId('player-archive')).toBeVisible();
      await expectArchiveFrom(asked, start);
      // The catch-up's bar: no "Start over", the six buttons.
      await expect(button).toHaveCount(0);
      await expect(page.locator('.player__actions .z-button')).toHaveCount(6);
      await page.screenshot({ path: path.join(SHOTS, `live-start-over-playing-${locale === 'ar-SA' ? 'ar' : 'en'}.png`), animations: 'disabled' });

      // A channel without catch-up: its programme on air shows, with no "Start over".
      await remote.go('BACK', 'live/channels/0');
      await remote.go('DOWN', 'live/channels/1');
      await remote.go('DOWN', 'live/channels/2');
      await remote.go('OK', 'player/actions/0');
      await expect(page.getByTestId('player-now')).toBeVisible();
      await expect(player).toHaveAttribute('data-archive', '');
      await expect(button).toHaveCount(0);
      for (let i = 1; i <= 5; i += 1) await remote.go(next, `player/actions/${i}`);
      await remote.press(next);
      await remote.expectFocus('player/actions/5');
      expect(errors).toEqual([]);
    });

    test(`the guide's cell on air: "Watch live" or "Start over" on a channel with catch-up, at once on one without (${locale})`, async ({ page }) => {
      test.setTimeout(90_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
      await settled(live);
      await remote.go('UP', 'live/header/0');
      await remote.go('OK', 'guide/grid/0');
      const screen = page.getByTestId('guide-screen');
      await settled(screen);

      // OK on the cell on air: the menu, its title the programme's, "Watch live" first and focused.
      await remote.go('OK', 'guide-now/actions/0');
      const menu = page.getByTestId('guide-now-menu');
      await expect(menu).toBeVisible();
      const shown = onAirAt(Date.now());
      await expect(menu.locator('.z-dialog__title')).toHaveText(shown.title);
      await expect(menu).toContainText(CATCHUP.name);
      expect(await text(page, 'guide-now-live')).toBe(words['player.watchLive']);
      expect(await text(page, 'guide-now-start-over')).toBe(words['player.startOver']);
      await expect(page.getByTestId('guide-now-live')).toHaveAttribute('data-state', 'focused');
      const live1 = await edges(page, '[data-testid=guide-now-live]');
      const over1 = await edges(page, '[data-testid=guide-now-start-over]');
      if (dir === 'ltr') expect(over1.left).toBeGreaterThan(live1.right);
      else expect(over1.right).toBeLessThan(live1.left);
      expect(over1.top).toBe(live1.top);
      await page.screenshot({ path: path.join(SHOTS, `live-start-over-guide-${locale === 'ar-SA' ? 'ar' : 'en'}.png`), animations: 'disabled' });

      // Back: the guide on the same cell, nothing played.
      await remote.go('BACK', 'guide/grid/0');
      await expect(menu).toHaveCount(0);
      await expect(page.getByTestId('player')).toHaveCount(0);

      // "Start over": the programme on air from the archive, from its start.
      await remote.go('OK', 'guide-now/actions/0');
      await remote.go(next, 'guide-now/actions/1');
      const asked = answers.length;
      const before = onAirAt(Date.now());
      await remote.go('OK', 'player/seek/0');
      const after = onAirAt(Date.now());
      const player = page.getByTestId('player');
      const start = Number(await player.getAttribute('data-archive'));
      expect([before.start, after.start]).toContain(start);
      await expectArchiveFrom(asked, start);
      await remote.go('BACK', 'guide/grid/0');

      // "Watch live": the channel live, its bar with "Start over".
      await remote.go('OK', 'guide-now/actions/0');
      await remote.go('OK', 'player/actions/0');
      await expect(player).toHaveAttribute('data-archive', '');
      await expect(page.getByTestId('player-start-over')).toBeVisible();
      await remote.go('BACK', 'guide/grid/0');

      // A channel without catch-up: OK plays at once.
      await remote.go('DOWN', 'guide/grid/1');
      await remote.go('DOWN', 'guide/grid/2');
      await remote.go('OK', 'player/actions/0');
      await expect(player).toHaveAttribute('data-archive', '');
      await expect(menu).toHaveCount(0);
      await remote.go('BACK', 'guide/grid/2');
      expect(errors).toEqual([]);
    });
  }
});
