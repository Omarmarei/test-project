import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { stripIsolates } from '../packages/core/src/bidi';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * A preview left resting (RELAY step 67d2), on a clock the test moves (`page.clock`, in jumps, as
 * still-watching.spec.ts does), in English and Arabic:
 * - the live list's preview counts "Still watching?"'s hours (4 until Settings says otherwise)
 *   from its start and from each key: a key within them starts the count again;
 * - with no key for the hours it ends with no prompt: the box is a panel again with a line saying
 *   why, the page's hole closes, the stage's `<video>` drops its stream, and nothing is asked of
 *   the provider after, however long it rests;
 * - any key brings it back: the line goes at once, and the focused channel plays after its wait;
 * - the sleep timer (Settings › "Player"'s seventh row) ends a preview too, with its own line.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

let app: MockServer;
let host: string;
/** Every live stream request the mock received, in order. */
const streams: string[] = [];

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  app.addHook('onRequest', async (request) => {
    if (request.url.indexOf('/live/') === 0) streams.push(request.url);
  });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The stage's `<video>`'s stream (`null`: none, or stopped: the engine drops its `src`). */
function videoSrc(page: Page): Promise<string | null> {
  return page.evaluate(() => document.querySelector('#stage video')?.getAttribute('src') ?? null);
}

for (const [locale, lang] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
] as const) {
  test(`ends a preview left resting after "Still watching?"'s hours or the sleep timer, says why, and a key brings it back, in ${lang}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const catalog = lang === 'ar' ? AR : EN;
    const next = lang === 'ar' ? 'LEFT' : 'RIGHT';
    const remote = new RemoteDriver(page);
    await page.clock.install();
    const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.expectFocus('live/channels/0');
    await settled(root);
    const column = page.getByTestId('live-preview');
    const rested = page.getByTestId('live-preview-rested');
    const html = page.locator('html');
    await expect(column).toHaveAttribute('data-previews', '1', { timeout: 5_000 });
    await expect(column).toHaveAttribute('data-on', 'true');

    await test.step('a key within the hours starts the count again', async () => {
      await page.clock.fastForward('03:59:00');
      // INFO does nothing on the list: it only counts as a key.
      await remote.press('INFO');
      await page.clock.fastForward('03:59:00');
      await expect(column).toHaveAttribute('data-on', 'true');
      await expect(rested).toHaveCount(0);
      await expect(column).toHaveAttribute('data-previews', '1');
    });

    await test.step('four hours with no key: a panel with its line, the stream stopped, nothing asked after', async () => {
      await page.clock.fastForward('00:01:05');
      await expect(column).toHaveAttribute('data-on', 'false');
      await expect(rested).toHaveAttribute('data-reason', 'idle');
      expect(stripIsolates((await rested.textContent()) ?? '')).toBe(stripIsolates(catalog['live.previewRested']));
      await expect(html).not.toHaveAttribute('data-preview', 'on');
      await expect.poll(() => videoSrc(page)).toBeNull();
      const asked = streams.length;
      await page.clock.fastForward('02:00:00');
      await page.waitForTimeout(2_000);
      expect(streams.length).toBe(asked);
      expect(await videoSrc(page)).toBeNull();
      await expect(column).toHaveAttribute('data-previews', '1');
      await expect(rested).toHaveAttribute('data-reason', 'idle');
      await remote.expectFocus('live/channels/0');
      await page.screenshot({ path: path.join(SHOTS, `live-preview-rested-${lang}.png`), animations: 'disabled' });
    });

    await test.step('a key brings it back: the line goes at once, the focused channel plays after its wait', async () => {
      const asked = streams.length;
      await remote.go('DOWN', 'live/channels/1');
      await expect(rested).toHaveCount(0);
      await expect(column).toHaveAttribute('data-previews', '2', { timeout: 5_000 });
      await expect(column).toHaveAttribute('data-on', 'true');
      await expect(html).toHaveAttribute('data-preview', 'on');
      await expect.poll(() => streams.length).toBeGreaterThan(asked);
    });

    await test.step('the sleep timer ends a preview too, with its own line', async () => {
      // Settings › "Player" › "Sleep timer": 30 minutes, then back on the list's first channel.
      await remote.go('UP', 'live/channels/0');
      await openSettings(remote, next);
      await toSettingsRow(remote, 'player');
      await remote.go('OK', 'player-settings/rows/0');
      for (let i = 1; i <= 6; i += 1) await remote.go('DOWN', `player-settings/rows/${i}`);
      await remote.press(next);
      await expect(page.getByTestId('player-settings-sleep')).toHaveAttribute('data-value', '30');
      await remote.go('BACK', settingsRow('player'));
      await remote.go('BACK', 'live/header/5');
      await remote.go('DOWN', 'live/channels/0');
      await expect(column).toHaveAttribute('data-on', 'true', { timeout: 5_000 });
      const previews = await column.getAttribute('data-previews');
      await page.clock.fastForward('00:29:00');
      await expect(column).toHaveAttribute('data-on', 'true');
      await expect(rested).toHaveCount(0);
      await page.clock.fastForward('00:01:05');
      await expect(column).toHaveAttribute('data-on', 'false');
      await expect(rested).toHaveAttribute('data-reason', 'sleep');
      expect(stripIsolates((await rested.textContent()) ?? '')).toBe(stripIsolates(catalog['live.previewSlept']));
      await expect.poll(() => videoSrc(page)).toBeNull();
      await expect(column).toHaveAttribute('data-previews', previews!);
      await page.screenshot({ path: path.join(SHOTS, `live-preview-slept-${lang}.png`), animations: 'disabled' });
    });

    // The mock's synthetic streams don't play on the desktop: the browser logs nothing else.
    expect(errors.filter((e) => e.indexOf('status of 404') === -1)).toEqual([]);
  });
}
