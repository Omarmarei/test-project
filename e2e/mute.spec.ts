import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * RELAY step 69d: the player's mute, through the test hook (69e's prayer alerts will be its first
 * user), on the desktop's `<video>` with the mock's panel. The element's own sound goes off and
 * stays off across the preview, the full-screen player and a zap; an unmute gives it back. Nothing
 * on screen changes, so one language is enough. The Samsung's mute (the TV's own,
 * `tizen.tvaudiocontrol`) is 69g's, on the TV.
 */
let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The stage's `<video>`: whether it is muted, and how many there are. */
function video(page: Page) {
  return page.evaluate(() => {
    const all = document.querySelectorAll<HTMLVideoElement>('#stage video');
    return { muted: all.length === 0 ? null : all[0]!.muted, count: all.length };
  });
}

test('the mute silences the <video> through the preview, the player and a zap, and the unmute gives the sound back', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);

  // The hook makes the player if nothing played yet; the desktop's engine is the <video>'s.
  expect(await page.evaluate(() => window.__LABLO_TEST__!.mute(true))).toBe('stream');
  expect(await video(page)).toEqual({ muted: true, count: 1 });

  await test.step('the preview and the full-screen player play muted', async () => {
    await remote.go('DOWN', 'live/channels/1');
    await remote.go('UP', 'live/channels/0');
    await remote.press('OK');
    await remote.expectFocus('player/actions/0');
    await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1');
    expect(await video(page)).toEqual({ muted: true, count: 1 });
  });

  await test.step('a zap keeps the mute', async () => {
    await remote.press('CH_UP');
    await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '2');
    expect(await video(page)).toEqual({ muted: true, count: 1 });
  });

  await test.step('the unmute gives the sound back, and it stays on', async () => {
    expect(await page.evaluate(() => window.__LABLO_TEST__!.mute(false))).toBe('stream');
    expect(await video(page)).toEqual({ muted: false, count: 1 });
    await remote.press('CH_DOWN');
    await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '3');
    expect(await video(page)).toEqual({ muted: false, count: 1 });
  });

  expect(errors).toEqual([]);
});
