import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { devSignedAnswer } from '../tools/engines/src/config';
import { REMINDER, answerOf, expectAnswer, expectShown, notice, pushAlert, shownAlert } from './alerts';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * RELAY step 62a: the alert host, through the test hook (no feature queues an alert yet), on the
 * mock's panel in English and Arabic:
 * - over the live screen: the card in the screen's language, its first button focused; every key
 *   is the card's (the list under it doesn't move); the arrows go along its buttons (LEFT in
 *   Arabic), OK answers the focused one; then the keys are the list's again. The root is an
 *   assertive live region holding the card, for the TV's screen reader;
 * - over the guide: BACK answers the last button and the guide stays open;
 * - over the player: the stream plays on under it, CH+ doesn't zap, OK answers;
 * - the queue: a higher priority first, then the older; an alert past its time ends as `timeout`;
 * - the gate's notice goes first: an alert waits under it and shows once it closes;
 * - a key on an alert is the viewer's: "Still watching?" (4 hours by default) counts from it.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The player's plays and the videos on the stage. */
function playing(page: Page) {
  return page.evaluate(() => ({
    plays: document.querySelector('[data-testid=player]')?.getAttribute('data-plays') ?? null,
    videos: document.querySelectorAll('#stage video').length,
  }));
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';
  const words = (pair: { en: string; ar: string }): string => (tag === 'ar' ? pair.ar : pair.en);

  test(`an alert over live, the guide and the player takes the keys and answers OK and BACK (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const region = page.getByTestId('alerts');
    // Always in the page, empty: an assertive live region the card goes into.
    await expect(region).toHaveAttribute('aria-live', 'assertive');
    await expect(region).toHaveAttribute('aria-atomic', 'true');
    await expect(region).toHaveAttribute('data-shown', '');
    await expect(page.getByTestId('alert')).toHaveCount(0);

    await test.step('over the live screen', async () => {
      await pushAlert(page, REMINDER);
      await expectShown(page, 'reminder');
      expect(await shownAlert(page)).toEqual({
        id: 'reminder',
        title: words(REMINDER.title),
        message: words(REMINDER.message),
        labels: REMINDER.actions.map((action) => words(action.label)),
        focused: 0,
      });
      // The screen reader's region holds the whole card.
      const said = (await region.textContent()) ?? '';
      expect(said).toContain(words(REMINDER.message).slice(0, 20));
      await expect(page.locator('html')).toHaveAttribute('lang', tag === 'ar' ? 'ar-SA' : 'en-US');
      await page.screenshot({ path: path.join(SHOTS, `alert-live-${tag}.png`), animations: 'disabled' });
      // Every key is the card's: the list under it doesn't move.
      await remote.press('DOWN', 'DOWN', 'UP', 'CH_DOWN');
      await remote.expectFocus('live/channels/0');
      expect((await shownAlert(page)).focused).toBe(0);
      // Along its buttons, in the screen's direction; past the end nothing moves.
      await remote.press(next);
      await expect.poll(async () => (await shownAlert(page)).focused).toBe(1);
      await remote.press(next, next);
      await expect.poll(async () => (await shownAlert(page)).focused).toBe(2);
      await remote.press(back);
      await expect.poll(async () => (await shownAlert(page)).focused).toBe(1);
      expect(await answerOf(page, 'reminder')).toBeUndefined();
      await remote.press('OK');
      await expectAnswer(page, 'reminder', 'later');
      await expectShown(page, '');
      await expect(page.getByTestId('alert')).toHaveCount(0);
      // The keys are the list's again.
      await remote.go('DOWN', 'live/channels/1');
    });

    await test.step('over the guide: BACK answers the last button, the guide stays', async () => {
      await remote.go('UP', 'live/channels/0');
      await remote.go('GUIDE', 'guide/grid/0');
      await pushAlert(page, REMINDER);
      await expectShown(page, 'reminder');
      await page.screenshot({ path: path.join(SHOTS, `alert-guide-${tag}.png`), animations: 'disabled' });
      await remote.press('DOWN');
      await remote.press('BACK');
      await expectAnswer(page, 'reminder', 'dismiss');
      await expectShown(page, '');
      await remote.expectFocus('guide/grid/0');
      await expect(page.getByTestId('guide-screen')).toBeVisible();
      // The guide has its keys back.
      await remote.go('DOWN', 'guide/grid/1');
      await remote.go('BACK', 'live/channels/1');
    });

    await test.step('over the player: the stream plays on, CH+ does not zap, OK answers', async () => {
      await remote.go('UP', 'live/channels/0');
      await remote.press('OK');
      await remote.expectFocus('player/actions/0');
      await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1');
      expect((await playing(page)).videos).toBe(1);
      await pushAlert(page, notice('over-player', { priority: 'high' }));
      await expectShown(page, 'over-player');
      await page.screenshot({ path: path.join(SHOTS, `alert-player-${tag}.png`), animations: 'disabled' });
      await remote.press('CH_UP', 'RIGHT');
      await page.waitForTimeout(600);
      expect(await playing(page)).toEqual({ plays: '1', videos: 1 });
      await remote.press('OK');
      await expectAnswer(page, 'over-player', 'ok');
      await expectShown(page, '');
      // The player is as it was, and has its keys back.
      await remote.expectFocus('player/actions/0');
      expect(await playing(page)).toEqual({ plays: '1', videos: 1 });
    });

    expect(errors).toEqual([]);
  });
}

test('the queue: a higher priority first, then the older; an alert past its time ends as timeout', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  await pushAlert(page, notice('normal-1'));
  await pushAlert(page, notice('low', { priority: 'low' }));
  await pushAlert(page, notice('normal-2'));
  await expectShown(page, 'normal-1');
  await pushAlert(page, notice('high', { priority: 'high' }));
  await expectShown(page, 'high');
  expect(await answerOf(page, 'normal-1')).toBeUndefined();
  for (const id of ['high', 'normal-1', 'normal-2', 'low']) {
    await expectShown(page, id);
    await remote.press('OK');
    await expectAnswer(page, id, 'ok');
  }
  await expectShown(page, '');
  // An alert with a time: it ends by itself, and the list has the keys again.
  const until = await page.evaluate(() => Date.now() + 1_500);
  await pushAlert(page, notice('timed', { until }));
  await expectShown(page, 'timed');
  await expectAnswer(page, 'timed', 'timeout');
  await expectShown(page, '');
  await remote.go('DOWN', 'live/channels/1');
  expect(errors).toEqual([]);
});

test("the gate's notice goes first: an alert waits under it and shows once it closes", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  const server = await startConfigServer(devSignedAnswer(doc({ kill: [{ id: 'news', match: {}, mode: 'notice', message: { en: 'Lablo news.', ar: 'أخبار لابلو.' } }] })));
  try {
    await page.goto(`/?locale=en-US&api=${encodeURIComponent(server.origin)}`);
    const gate = page.getByTestId('gate');
    await expect(gate).toHaveAttribute('data-id', 'news');
    await pushAlert(page, notice('waits'));
    // The gate has the screen and the keys: the alert waits.
    await page.waitForTimeout(500);
    await expectShown(page, '');
    expect(await answerOf(page, 'waits')).toBeUndefined();
    await remote.press('OK');
    await expect(gate).toHaveCount(0);
    // Then the alert, with the keys.
    await expectShown(page, 'waits');
    await remote.press('OK');
    await expectAnswer(page, 'waits', 'ok');
    await expectShown(page, '');
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test(`a key on an alert is the viewer's: "Still watching?" counts from it`, async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.clock.install();
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  await remote.press('OK');
  await remote.expectFocus('player/actions/0');
  const player = page.getByTestId('player');
  await page.clock.fastForward('03:59:00');
  await expect(player).toHaveAttribute('data-still', '');
  // The only key in four hours is on an alert.
  await pushAlert(page, notice('key'));
  await expectShown(page, 'key');
  await remote.press('OK');
  await expectAnswer(page, 'key', 'ok');
  await page.clock.fastForward('03:59:00');
  await expect(player).toHaveAttribute('data-still', '');
  // Four hours after it, the prompt asks.
  await page.clock.fastForward('00:01:05');
  await expect(player).toHaveAttribute('data-still', 'idle');
  expect(errors).toEqual([]);
});
