import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { parseScenario } from '../apps/mock-provider/src/faults';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { stripIsolates } from '../packages/core/src/bidi';
import { colours } from './colours';
import { nowTitles, ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The live list's preview (RELAY step 67b): once the focus rests on a channel for 600 ms, it plays
 * in the box at the list's inline end, through a hole in the screen's background
 * (`html[data-preview]`). The box is where the controller draws (live-state's `previewBox`), in both
 * languages. The mock's synthetic streams don't play on the desktop (they open for the retry
 * ladder's length): the box shows the stage's black. Stream 104 (row 5) is gone from the panel, so
 * its preview fails within seconds: the box's line. player-media.spec.ts plays a real picture in it.
 *
 * Step 67c: OK takes the preview's stream over (the player's screen, no new play), BACK draws the
 * player's stream back into the box (no new preview, no wait), and the radio channel (row 10)
 * never previews.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
/** The screen's background (`--color-bg`, #0b0f14), around the hole. */
const BG = [11, 15, 20];
/** Row 5 of "All channels" is stream 104, gone from the panel (as in player.spec.ts). */
const GONE = 5;
/** Row 10 of "All channels" is the radio channel (stream 108). */
const RADIO = 10;

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  const scenario = parseScenario({ description: 'Stream 104 is gone', rules: [{ match: { path: '/live/**', stream_id: 104 }, faults: [{ type: 'status', status: 404 }] }] }, 'preview-e2e');
  app = await mock({ now: () => Date.now(), scenario });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The stage's `<video>`'s place, as the engine set it (`null`: none made yet). */
function videoBox(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('#stage video') as HTMLVideoElement | null;
    return v === null ? null : { left: v.style.left, top: v.style.top, width: v.style.width, height: v.style.height };
  });
}

/** The column under the box shows row `index`'s channel: its name, and the programme on now from the guide. */
async function expectColumn(column: Locator, index: number, from: number): Promise<void> {
  const channel = ordered[index]!;
  await expect(column.locator('.live__info-name')).toHaveText(channel.name);
  const titles = nowTitles(channel, from - 60_000, Date.now() + 60_000);
  if (titles.length === 0) return;
  const now = column.getByTestId('live-preview-now').locator('.live__info-title');
  expect(titles).toContain(stripIsolates((await now.textContent()) ?? ''));
  await expect(column.getByTestId('live-preview-next').locator('.live__info-title')).not.toBeEmpty();
}

for (const [locale, lang] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
] as const) {
  test(`plays the focused channel in the box once the focus rests, and ends it as the focus leaves, in ${lang}`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackErrors(page);
    // The gone channel's requests: the browser logs each 404.
    const unexpected = (): string[] => errors.filter((e) => e.indexOf('status of 404') === -1);
    const ar = lang === 'ar';
    const catalog = ar ? AR : EN;
    const remote = new RemoteDriver(page);
    const from = Date.now();
    const root = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.expectFocus('live/channels/0');
    await settled(root);
    const column = page.getByTestId('live-preview');
    const html = page.locator('html');

    // The first rest: one preview, in the box: the stage's <video> where the box is, mirrored in Arabic.
    await expect(column).toHaveAttribute('data-previews', '1', { timeout: 5_000 });
    await expect(column).toHaveAttribute('data-on', 'true');
    await expect(html).toHaveAttribute('data-preview', 'on');
    const x = ar ? 96 : 1184;
    expect(await page.getByTestId('live-screen').boundingBox()).toEqual({ x, y: 134, width: 640, height: 360 });
    expect(await videoBox(page)).toEqual({ left: `${x}px`, top: '134px', width: '640px', height: '360px' });
    // The hole: the stage's black in the box; the screen's background beside it and under the column's lines.
    const gap = ar ? 96 + 640 + 16 : 1184 - 16;
    expect(await colours(page, [[x + 40, 160], [x + 600, 470], [gap, 300], [x + 320, 1000]])).toEqual([[0, 0, 0], [0, 0, 0], BG, BG]);
    // The hole's shadow paints under the screen's parts (z-index -1): the focused row's ring shows over it.
    const ring = (await page.locator('[data-testid=channels] .z-row.is-focused').boundingBox())!;
    const [edge] = await colours(page, [[Math.round(ring.x + 2), Math.round(ring.y + ring.height / 2)]]);
    expect(edge).not.toEqual(BG);
    expect(Math.max(...edge!)).toBeGreaterThan(100);
    // Under the box, the focused channel: its name, and now/next from the guide. The rows have no next column beside it.
    await expectColumn(column, 0, from);
    await expect(page.locator('[data-testid=channels] .z-row__next')).toHaveCount(0);
    await expect(page.getByTestId('live-preview-failed')).toHaveCount(0);

    // Moves inside the wait open nothing: one preview for the row the focus rests on.
    await remote.press('DOWN', 'DOWN', 'DOWN');
    await remote.expectFocus('live/channels/3');
    await expect(column).toHaveAttribute('data-previews', '2', { timeout: 5_000 });
    await page.waitForTimeout(1_500);
    await expect(column).toHaveAttribute('data-previews', '2');
    await expectColumn(column, 3, from);

    // The gone channel: its preview fails, a line in the box (no card, the focus stays on the list).
    await remote.press('DOWN', 'DOWN');
    await remote.expectFocus(`live/channels/${GONE}`);
    await expect(column).toHaveAttribute('data-previews', '3', { timeout: 5_000 });
    const failed = page.getByTestId('live-preview-failed');
    await expect(failed).toBeVisible({ timeout: 20_000 });
    await expect(column).toHaveAttribute('data-state', 'failed');
    expect(stripIsolates((await failed.textContent()) ?? '')).toBe(stripIsolates(catalog['live.previewFailed']));
    await remote.expectFocus(`live/channels/${GONE}`);
    await expect(page.getByTestId('player')).toHaveCount(0);
    // Inside the box, under the hole's edge: the line paints over the stage.
    await page.screenshot({ path: path.join(SHOTS, `live-preview-${lang}.png`), animations: 'disabled' });

    // The rail ends it: the page opaque again, the box a panel.
    await remote.go(ar ? 'RIGHT' : 'LEFT', 'live/rail/0');
    await expect(column).toHaveAttribute('data-on', 'false');
    await expect(html).toHaveAttribute('data-preview', 'off');
    await expect(failed).toHaveCount(0);
    await page.waitForTimeout(1_000);
    await expect(column).toHaveAttribute('data-previews', '3');
    // The header ends nothing new and starts nothing.
    await remote.press('UP');
    await page.waitForTimeout(1_000);
    await expect(column).toHaveAttribute('data-previews', '3');
    await expect(html).toHaveAttribute('data-preview', 'off');
    // Back on the list: again after the wait.
    await remote.press('DOWN');
    await remote.expectFocus('live/rail/0');
    await remote.go(ar ? 'LEFT' : 'RIGHT', `live/channels/${GONE}`);
    await remote.press('UP', 'UP');
    await remote.expectFocus('live/channels/3');
    await expect(column).toHaveAttribute('data-previews', '4', { timeout: 5_000 });
    await expect(html).toHaveAttribute('data-preview', 'on');

    // OK opens the player on the preview's stream (step 67c): the whole screen, the hole closed, one play, no new preview.
    await remote.press('OK');
    await expect.poll(() => remote.focusPath()).toMatch(/^player\/(actions|card)\/0$/);
    await expect(html).toHaveAttribute('data-preview', 'off');
    await expect(html).toHaveAttribute('data-player', 'on');
    await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '1');
    expect(await videoBox(page)).toEqual({ left: '0px', top: '0px', width: '100%', height: '100%' });
    // Back (step 67c): the list on its row, the stream back in the box at once: no wait, no new preview.
    await remote.press('BACK');
    await remote.expectFocus('live/channels/3');
    await expect(column).toHaveAttribute('data-on', 'true');
    await expect(html).toHaveAttribute('data-preview', 'on');
    expect(await videoBox(page)).toEqual({ left: `${x}px`, top: '134px', width: '640px', height: '360px' });
    await page.waitForTimeout(1_500);
    await expect(column).toHaveAttribute('data-previews', '4');
    await expectColumn(column, 3, from);
    // OK and Back again, then to the rail at once: the kept stream ends with the move (the list knew it was on).
    await remote.press('OK');
    await expect(page.getByTestId('player')).toHaveAttribute('data-plays', '2');
    await remote.press('BACK');
    await remote.expectFocus('live/channels/3');
    await remote.go(ar ? 'RIGHT' : 'LEFT', 'live/rail/0');
    await expect(column).toHaveAttribute('data-on', 'false');
    await page.waitForTimeout(1_000);
    await expect(column).toHaveAttribute('data-on', 'false');
    await expect(column).toHaveAttribute('data-previews', '4');
    await remote.go(ar ? 'LEFT' : 'RIGHT', 'live/channels/3');
    await expect(column).toHaveAttribute('data-previews', '5', { timeout: 5_000 });

    // The radio channel never previews: a move ends the preview, and its row has no wait.
    await remote.press('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN');
    await remote.expectFocus(`live/channels/${RADIO}`);
    await expect(column).toHaveAttribute('data-on', 'false');
    await expect(html).toHaveAttribute('data-preview', 'off');
    await page.waitForTimeout(1_500);
    await expect(column).toHaveAttribute('data-previews', '5');
    await expect(column).toHaveAttribute('data-on', 'false');
    await expect(column.locator('.live__info-name')).toHaveText(ordered[RADIO]!.name);
    expect(unexpected()).toEqual([]);
  });
}
