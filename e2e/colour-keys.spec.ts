import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { EN_TIPS } from '../apps/tv/src/i18n/en-tips';
import { stripIsolates } from '../packages/core/src/bidi';
import { tipsShown } from './alerts';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The remote's colour keys (RELAY step 39b) on the mock's panel, in English, Arabic and the
 * pseudo-locale (the dev app maps F1–F4 to red, green, yellow and blue):
 * - the marks (bars under the label since step 96o3, W2): green on the header's "Guide", blue on
 *   its "Search", yellow on the info bar's "Previous channel", red on its "Favourites"; the focus on
 *   a marked bar button earns the start's tip, a key strip saying what the marks are;
 * - the live list: red opens the favourites panel for the focused channel over the list (the
 *   list still painted under it, the panel opaque), and its "Favourites" takes the channel;
 *   green opens the guide on the row and closes it again; blue opens the search;
 * - the player: red opens the star's panel, yellow goes back to the channel before, green closes
 *   the player and opens the guide on its row.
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

async function text(page: Page, testId: string): Promise<string> {
  return stripIsolates((await page.getByTestId(testId).first().textContent()) ?? '');
}

/**
 * The colour key's mark in `button` (step 96o3, W2): its key, its colour, and whether it is a bar
 * under the label (an icon button's icon): inside the button, below the icon or the words' ink (their
 * baseline: text-fit's 0.25 em over the line's bottom; the live header's 56 px buttons leave no room
 * under the whole line), at least 40% of the button's width and centred on it (step 39b's 12 px dot
 * sat in the top-end corner).
 */
async function bar(button: Locator): Promise<{ key: string | null; colour: string; under: boolean }> {
  const mark = button.locator('.z-button__key');
  await expect(mark).toHaveCount(1);
  const box = (await button.boundingBox())!;
  const at = (await mark.boundingBox())!;
  const words = button.locator('.z-button__label, .z-button__icon').last();
  const over = (await words.boundingBox())!;
  const ink = await words.evaluate((el) => (el.classList.contains('z-button__label') ? 0.25 * parseFloat(getComputedStyle(el).fontSize) : 0));
  const colour = await mark.evaluate((el) => getComputedStyle(el).backgroundColor);
  const below = at.y >= over.y + over.height - ink && at.y + at.height <= box.y + box.height;
  const wide = at.width >= 0.4 * box.width && Math.abs(at.x + at.width / 2 - (box.x + box.width / 2)) <= 1;
  return { key: await mark.getAttribute('data-key'), colour, under: below && wide && at.height >= 4 && at.height <= 6 };
}

const RED = 'rgb(255, 90, 95)';
const GREEN = 'rgb(76, 198, 106)';
const YELLOW = 'rgb(242, 201, 76)';
const BLUE = 'rgb(76, 154, 255)';

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'en-XA', tag: 'en-XA' },
] as const) {
  const words = tag === 'ar' ? AR : EN;
  const rtl = tag === 'ar';
  const next = rtl ? 'LEFT' : 'RIGHT';

  test(`the colour keys: the marks, the guide's keys, the tip; red, green and blue on the list, red, yellow and green in the player (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const player = page.getByTestId('player');
    const panel = page.getByTestId('favourites');

    await test.step("the header's bars: green under \"Guide\", blue under \"Search\"'s icon", async () => {
      expect(await bar(page.getByTestId('live-guide'))).toEqual({ key: 'green', colour: GREEN, under: true });
      expect(await bar(page.getByTestId('live-search'))).toEqual({ key: 'blue', colour: BLUE, under: true });
      // None on the others.
      await expect(page.locator('[data-testid=live-movies] .z-button__key, [data-testid=live-settings] .z-button__key')).toHaveCount(0);
    });

    await test.step('red on the list: the favourites panel for the focused channel over the list; "Favourites" takes it', async () => {
      await remote.go('DOWN', 'live/channels/1');
      await remote.press('RED');
      await remote.expectFocus('favourites/lists/0');
      await expect(panel).toHaveClass('tracks tracks--solid');
      // Under the header, where the list starts.
      const head = (await page.locator('.live__header').boundingBox())!;
      expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(head.y + head.height);
      await expect(page.getByTestId('live')).toBeVisible();
      await expect(player).toHaveCount(0);
      if (tag !== 'en-XA') {
        expect(await text(page, 'favourites-list-0')).toBe(words['category.favourites']);
        expect(stripIsolates((await panel.locator('h2').textContent()) ?? '')).toBe(words['favourites.title']);
      }
      await expect(page.getByTestId('favourites-list-0')).toHaveAttribute('data-checked', 'false');
      await page.screenshot({ path: path.join(SHOTS, `colour-red-list-${tag}.png`), animations: 'disabled' });
      await remote.press('OK');
      await expect(panel).toHaveAttribute('data-pending', '0');
      await expect(page.getByTestId('favourites-list-0')).toHaveAttribute('data-checked', 'true');
      await remote.press('BACK');
      await remote.expectFocus('live/channels/1');
      await expect(panel).toHaveCount(0);
      await settled(live);
      // "New list" opens its form over the list; Back closes the form, then STOP the panel.
      await remote.press('RED');
      await remote.expectFocus('favourites/lists/0');
      await remote.go('DOWN', 'favourites/lists/1');
      await remote.press('OK');
      await remote.expectFocus('favourite-new/field/0');
      await expect(page.getByTestId('favourite-new')).toBeVisible();
      await expect(page.getByTestId('live')).toBeVisible();
      await remote.go('BACK', 'favourites/lists/1');
      await remote.press('STOP');
      await remote.expectFocus('live/channels/1');
      await expect(panel).toHaveCount(0);
      // The rail has the list after "All channels".
      if (tag !== 'en-XA') expect(await text(page, 'chip-1')).toContain(words['category.favourites']);
      // Red in the rail: nothing.
      await remote.go(rtl ? 'RIGHT' : 'LEFT', 'live/rail/0');
      await remote.press('RED');
      await remote.expectFocus('live/rail/0');
      await expect(panel).toHaveCount(0);
      await remote.go(next, 'live/channels/1');
    });

    await test.step("green on the list: the guide on the row, its key line; closed by green again; blue: the search", async () => {
      await remote.go('GREEN', 'guide/grid/1');
      // The guide's keys (step 96o3, W2): "OK Details · CH Page · ● Close" at the end of the details line, after
      // the programme's times in the page's direction, inside the safe area; the green key in its colour.
      const keys = page.getByTestId('guide-keys');
      const parts = keys.locator('[data-key]');
      await expect(parts).toHaveCount(3);
      expect(await parts.evaluateAll((els) => els.map((el) => el.getAttribute('data-key')))).toEqual(['ok', 'ch', 'green']);
      expect(await keys.locator('.guide__key-colour').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(GREEN);
      if (tag !== 'en-XA') expect(stripIsolates((await keys.textContent()) ?? '')).toBe(`OK${words['guide.keyDetails']}·CH${words['guide.keyPage']}·${words['guide.keyClose']}`);
      const line = (await keys.boundingBox())!;
      const when = (await page.getByTestId('guide-when').boundingBox())!;
      const details = (await page.getByTestId('guide-details').boundingBox())!;
      expect(rtl ? line.x + line.width <= when.x : line.x >= when.x + when.width).toBe(true);
      expect([line.y >= details.y - 1, line.y + line.height <= details.y + details.height + 1]).toEqual([true, true]);
      expect([line.x >= 96, line.x + line.width <= 1920 - 96]).toEqual([true, true]);
      await page.screenshot({ path: path.join(SHOTS, `colour-guide-keys-${tag}.png`), animations: 'disabled' });
      await remote.go('GREEN', 'live/channels/1');
      await remote.go('BLUE', 'search/field/0');
      await remote.go('BACK', 'live/channels/1');
    });

    await test.step("the player: the info bar's bars, red the star's panel, yellow the channel before, green the guide", async () => {
      await remote.press('OK');
      // With no channel before, the bar opens on its second button (step 96b).
      await remote.expectFocus('player/actions/1');
      expect(await bar(page.getByTestId('player-previous'))).toEqual({ key: 'yellow', colour: YELLOW, under: true });
      expect(await bar(page.getByTestId('player-favourite'))).toEqual({ key: 'red', colour: RED, under: true });
      await page.screenshot({ path: path.join(SHOTS, `colour-player-bar-${tag}.png`), animations: 'disabled' });
      // Red: the panel over the player, the channel already in "Favourites".
      await remote.press('RED');
      await remote.expectFocus('favourites/lists/0');
      await expect(player).toHaveAttribute('data-favourites', 'true');
      await expect(panel).toHaveClass('tracks');
      await expect(page.getByTestId('favourites-list-0')).toHaveAttribute('data-checked', 'true');
      await remote.go('BACK', 'player/actions/1');
      // Yellow: as PRE-CH.
      await remote.press('CH_UP');
      await expect(player).toHaveAttribute('data-playing', '2');
      // The start's tip (step 96o3, `colour-keys`): the focus on "Previous channel", now with a channel
      // before, earns the key strip "Coloured marks match the coloured keys on your remote" just above the bar.
      await remote.go(rtl ? 'RIGHT' : 'LEFT', 'player/actions/0');
      const strip = page.getByTestId('tip-strip');
      await expect(strip).toBeVisible();
      if (tag !== 'en-XA') expect(stripIsolates((await strip.textContent()) ?? '')).toBe(tag === 'ar' ? AR['tips.colourKeys'] : EN_TIPS['tips.colourKeys']);
      const above = (await page.locator('.player__bar').boundingBox())!;
      const line = (await strip.locator('.tip-strip__line').boundingBox())!;
      expect(line.y + line.height).toBeLessThanOrEqual(above.y);
      await expect.poll(() => tipsShown(page)).toContain('colour-keys');
      // It follows the bar while it shows (96o4: a line in the bar that came or went moved the bar's top and
      // left the strip 32 px off): the bar 32 px taller, then as it was, the strip 16 px above it each time.
      const infoBar = page.locator('.player__bar');
      const gap = async (): Promise<number> => {
        const [top, at] = [(await infoBar.boundingBox())!, (await strip.locator('.tip-strip__line').boundingBox())!];
        return Math.round(top.y - (at.y + at.height));
      };
      expect(await gap()).toBe(16);
      // Its content 32 px taller, as a line would make it (the observer watches the content box).
      const before = (await infoBar.boundingBox())!;
      await infoBar.evaluate((element, height) => {
        (element as HTMLElement).style.minHeight = `${height}px`;
      }, before.height + 32);
      expect((await infoBar.boundingBox())!.y).toBeCloseTo(before.y - 32, 0);
      await expect.poll(gap).toBe(16);
      await infoBar.evaluate((element) => {
        (element as HTMLElement).style.minHeight = '';
      });
      await expect.poll(gap).toBe(16);
      await page.screenshot({ path: path.join(SHOTS, `colour-keys-strip-${tag}.png`), animations: 'disabled' });
      // A key hides it.
      await remote.press('YELLOW');
      await expect(strip).toHaveCount(0);
      await expect(player).toHaveAttribute('data-playing', '1');
      // Green: the player closes, the guide shows the channel's row.
      await remote.go('GREEN', 'guide/grid/1');
      await expect(player).toHaveCount(0);
      await remote.go('BACK', 'live/channels/1');
    });

    expect(errors).toEqual([]);
  });
}
