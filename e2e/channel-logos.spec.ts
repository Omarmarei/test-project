import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { bigCatalog } from './big-catalog';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * "Channel logos" (RELAY step 82c3), on a panel of 40 channels whose logos are white art (as many
 * providers' are), in en-US and ar-SA. Channel 3 has no logo; channel 5's logo fails.
 *
 * Checked: Off (the default) draws no box and asks no logo. "Channel logos" is Settings ›
 * Appearance's fourth row (Off, Small, Large), kept in `player.options.logos`. On the return each
 * row has a box after the number (left of it in Arabic), 72 px wide (Small) or 128 px (Large), as
 * tall as the row's inside less 8 px (72 px; in Compact rows 36 px tall and narrower: 88 px for
 * Large), on `--color-plate`; the logo whole inside it. Channel 3's box and channel 5's (failed) stay empty
 * plates. While a key is held down the list moves and no logo is asked; the new rows' come once it
 * rests. A restart keeps Large; Off again keeps nothing. The rows' text with Large logos fits its
 * box in e2e/text-fit.spec.ts.
 */
const base = bigCatalog({ channels: 40, categories: 2 });
const catalog = { ...base, live: base.live.map((channel, j) => ({ ...channel, logo: j !== 2 })) };
/** Channel 5's logo (stream id 100004) fails. */
const FAILING = 100_004;
/** The list's rest on the full tier: no logo is asked sooner after a key. */
const LIST_REST_MS = 150;

/** A logo drawn for a dark background: white art on a clear ground. */
const WHITE_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
  '<rect x="40" y="40" width="240" height="100" rx="18" fill="none" stroke="#fff" stroke-width="10"/></svg>';

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ catalog });
  host = (await listen(app)).replace(/^http:\/\//, '');
});

test.afterAll(async () => {
  await app.close();
});

/** The profile's `player.options` (absent: `null`), read from IndexedDB. */
function storedOptions(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const player = (req.result as { doc?: { player?: { options?: Record<string, unknown> } } } | undefined)?.doc?.player;
            resolve(player?.options ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** No channel played last (the start stays on the live screen), with these options. */
function player(options: Record<string, string>): Record<string, unknown> {
  return { last: null, containers: {}, redirects: {}, tracks: {}, options };
}

interface Boxes {
  /** Each drawn row's box: its size, whether it sits between the number and the name's part, its pictures. */
  readonly boxes: { readonly width: number; readonly height: number; readonly row: number; readonly afterNumber: boolean; readonly beforeName: boolean; readonly img: boolean; readonly loaded: boolean; readonly fit: string; readonly plate: boolean }[];
  /** Rows drawn. */
  readonly rows: number;
}

/** The boxes the live list draws now (`rtl`: the box sits left of the number). */
function boxes(page: Page, rtl: boolean): Promise<Boxes> {
  return page.evaluate((rtl) => {
    // The plate's colour as the page resolves it.
    const probe = document.createElement('div');
    probe.style.background = 'var(--color-plate)';
    document.body.appendChild(probe);
    const plate = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const items = Array.from(document.querySelectorAll('[data-testid=channels] .z-vlist__item'));
    const boxes = [];
    for (const item of items) {
      const box = item.querySelector<HTMLElement>('.z-row__logo');
      if (box === null) continue;
      const rect = box.getBoundingClientRect();
      const number = item.querySelector('.z-row__number')!.getBoundingClientRect();
      const row = item.querySelector('.z-row')!.getBoundingClientRect();
      const main = item.querySelector('.z-row__main')!.getBoundingClientRect();
      const img = box.querySelector<HTMLImageElement>('.z-row__logo-img');
      boxes.push({
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        row: Math.round(row.height),
        afterNumber: rtl ? rect.right <= number.left : rect.left >= number.right,
        beforeName: rtl ? rect.left >= main.right : rect.right <= main.left,
        img: img !== null,
        loaded: img !== null && img.complete && img.naturalWidth > 0,
        fit: img === null ? '' : getComputedStyle(img).objectFit,
        plate: getComputedStyle(box).backgroundColor === plate,
      });
    }
    return { boxes, rows: items.length };
  }, rtl);
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`Settings › "Appearance" › "Channel logos" draws a box per row, loads the logos at rest and keeps the choice (${locale}, step 82c3)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const words = tag === 'ar' ? AR : ENGLISH;
    const rtl = tag === 'ar';
    const list = page.getByTestId('channels');
    const row = page.getByTestId('player-settings-logos');
    /** Each logo asked, by stream id, with when. */
    const asked: { id: number; at: number }[] = [];
    await page.route(/\/images\/channel-(\d+)\.png$/, (route) => {
      const id = Number(/channel-(\d+)\.png$/.exec(route.request().url())![1]);
      asked.push({ id, at: Date.now() });
      return id === FAILING ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: WHITE_LOGO });
    });
    /** Settings › Appearance's "Channel logos" row focused, from the live list. */
    const toLogos = async (): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'appearance');
      await remote.go('OK', 'appearance/rows/0');
      for (let i = 1; i <= 3; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
    };
    const toList = async (): Promise<void> => {
      await remote.go('BACK', settingsRow('appearance'));
      await remote.go('BACK', 'live/header/5');
      await remote.go('DOWN', 'live/channels/0');
    };
    /** The row's value: on the row, in its words, and in the profile (none for Off). */
    const shows = async (value: 'off' | 'small' | 'large'): Promise<void> => {
      await expect(row).toHaveAttribute('data-value', value);
      expect(stripIsolates((await page.locator('[data-testid=player-settings-logos-value]').textContent()) ?? '')).toBe(words[`appearance.logos.${value}`]);
      await expect.poll(async () => (await storedOptions(page))?.['logos'] ?? null).toBe(value === 'off' ? null : value);
    };
    /** The rows in view once their logos settled: 8 pictures (channel 3 has none, channel 5's failed). */
    const settledBoxes = async (): Promise<Boxes> => {
      await expect.poll(async () => (await boxes(page, rtl)).boxes.filter((b) => b.loaded).length, { timeout: 20_000 }).toBe(7);
      return boxes(page, rtl);
    };

    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { player: player({ preview: 'off' }) }, `/?locale=${locale}`);
    await remote.expectFocus('live/channels/0', 20_000);
    await settled(page.getByTestId('live'));

    await test.step('Off: no box, no logo asked', async () => {
      await page.waitForTimeout(600);
      expect((await boxes(page, rtl)).boxes).toEqual([]);
      expect(asked).toEqual([]);
    });

    await test.step('"Channel logos", the fourth row of Appearance: Off, Small, Large; Small shows on the return', async () => {
      await toLogos();
      await expect(page.locator('[data-testid=appearance] [role=menu]')).toHaveAttribute('data-count', '6');
      expect(stripIsolates((await page.locator('[data-testid=player-settings-logos] .settings__name').textContent()) ?? '')).toBe(words['appearance.logos']);
      expect(stripIsolates((await page.locator('[data-testid=player-settings-logos] .settings__hint').textContent()) ?? '')).toBe(words['appearance.logosHint']);
      await shows('off');
      await remote.press('OK');
      await shows('small');
      await remote.press(next);
      await shows('large');
      // The reading end key stops at Large; the other way back to Small.
      await remote.press(next);
      await shows('large');
      await remote.press(next === 'RIGHT' ? 'LEFT' : 'RIGHT');
      await shows('small');
      expect(await storedOptions(page)).toEqual({ preview: 'off', logos: 'small' });
      await toList();
      const seen = await settledBoxes();
      expect(seen.boxes).toHaveLength(9);
      for (const box of seen.boxes) expect(box).toMatchObject({ width: 72, height: 72, row: 88, afterNumber: true, beforeName: true, plate: true });
      // Channel 3 (no logo) and channel 5 (failed): empty plates.
      expect(seen.boxes.map((b) => b.img)).toEqual([true, true, false, true, false, true, true, true, true]);
      expect(seen.boxes.filter((b) => b.img).every((b) => b.loaded && b.fit === 'contain')).toBe(true);
      // Asked once each: the nine rows' but channel 3's.
      expect(asked.map((a) => a.id).sort()).toEqual([100_000, 100_001, 100_003, 100_004, 100_005, 100_006, 100_007, 100_008]);
    });

    await test.step('no logo is asked while a key is held: the new rows\' come once the list rests', async () => {
      const before = asked.length;
      // The page's own times (step 95c): under load a press can reach the page more than the rest
      // after the one before it, and then the rows in view rightly ask for their logos. So each
      // logo is judged by when the page started it against the last key the page saw.
      await page.evaluate(() => {
        const w = window as unknown as { __logoKeys: number[] };
        w.__logoKeys = [];
        window.addEventListener('keydown', () => w.__logoKeys.push(Date.now()), true);
        performance.setResourceTimingBufferSize(10_000);
        performance.clearResourceTimings();
      });
      // A held key: a press each 50 ms, faster than the rest (150 ms).
      for (let i = 0; i < 16; i += 1) {
        await remote.press('DOWN');
        await page.waitForTimeout(50);
      }
      await remote.expectFocus('live/channels/16');
      const held = await page.evaluate(() => ({
        keys: (window as unknown as { __logoKeys: number[] }).__logoKeys,
        logos: performance
          .getEntriesByType('resource')
          .filter((e) => /channel-\d+\.png$/.test(e.name))
          .map((e) => ({ id: Number(/channel-(\d+)\.png$/.exec(e.name)![1]), at: performance.timeOrigin + e.startTime })),
      }));
      expect(held.keys).toHaveLength(16);
      // The hold held: some presses came faster than the rest, or this step checks nothing.
      expect(held.keys.slice(1).filter((at, i) => at - held.keys[i]! < LIST_REST_MS).length).toBeGreaterThan(0);
      const early = held.logos.filter((logo) => {
        const lastKey = held.keys.filter((at) => at <= logo.at).pop();
        return lastKey !== undefined && logo.at - lastKey < LIST_REST_MS - 10;
      });
      expect(early).toEqual([]);
      // Rested: the rows now in view (8-16).
      await expect.poll(() => asked.slice(before).map((a) => a.id).sort(), { timeout: 10_000 }).toEqual([100_009, 100_010, 100_011, 100_012, 100_013, 100_014, 100_015, 100_016]);
      for (let i = 15; i >= 0; i -= 1) await remote.go('UP', `live/channels/${i}`);
    });

    await test.step('Large: 128 px boxes, kept through a restart; in Compact rows 88 x 36 px', async () => {
      await toLogos();
      await remote.press('OK');
      await shows('large');
      await toList();
      for (const box of (await settledBoxes()).boxes) expect(box).toMatchObject({ width: 128, height: 72, afterNumber: true, beforeName: true, plate: true });
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      for (const box of (await settledBoxes()).boxes) expect(box).toMatchObject({ width: 128, height: 72 });
      await restartWith(page, { player: player({ preview: 'off', logos: 'large', density: 'compact' }) }, `/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await expect(list).toHaveClass(/live__channels--compact/);
      await expect.poll(async () => (await boxes(page, rtl)).boxes.filter((b) => b.loaded).length, { timeout: 20_000 }).toBe(13);
      const compact = await boxes(page, rtl);
      expect(compact.boxes).toHaveLength(15);
      for (const box of compact.boxes) expect(box).toMatchObject({ width: 88, height: 36, row: 52, afterNumber: true, beforeName: true, plate: true });
    });

    await test.step('Off again keeps nothing and draws no box', async () => {
      await toLogos();
      await shows('large');
      // Round from the last: Off, the default, kept as no word at all.
      await remote.press('OK');
      await shows('off');
      expect(await storedOptions(page)).toEqual({ preview: 'off', density: 'compact' });
      await toList();
      await expect(list.locator('.z-row__logo')).toHaveCount(0);
    });

    // Channel 5's logo fails by design.
    expect(errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e))).toEqual([]);
  });
}
