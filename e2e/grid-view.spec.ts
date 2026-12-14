import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { answerTip } from './alerts';
import { bigCatalog, writeBigGuide } from './big-catalog';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { shoot } from './pairing-steps';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * "Channel view" (RELAY step 82d), on a panel of 40 channels with a guide (but every 10th) whose
 * logos are white art, in en-US and ar-SA. Channel 3 has no logo; even channels' logos are wide (5:1).
 *
 * Checked: List (the default) draws the list's rows. "Channel view" is Settings › Appearance's
 * fifth row (List, Grid), kept in `player.options.view`. On the return the channels are a grid of
 * 264 x 148 tiles 24 px apart: 4 columns and 5 rows with the preview off, the first tile at the
 * list's inline start (right in Arabic) and the next one beside it on the reading side. A tile is
 * the channel's logo whole on `--color-plate` above its name and the programme on now (channel 3:
 * the plate and its name), its number on a plate at the top's inline start, clear of the logo;
 * the same with "Larger text" (the tiles keep their size, the logo gets smaller). The keys move as a grid (the reading key along a row, DOWN a row, CH_DOWN a window, the other
 * key at the first column to the rail and back); OK plays the focused tile's channel. A restart
 * keeps Grid; beside the preview's column the grid has 2 columns. List again keeps nothing. The
 * tiles' text fits its box at both text sizes in e2e/text-fit.spec.ts.
 */
const base = bigCatalog({ channels: 40, categories: 2 });
const catalog = { ...base, live: base.live.map((channel, j) => ({ ...channel, logo: j !== 2 })) };

/** A logo drawn for a dark background: white art on a clear ground. */
const WHITE_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
  '<rect x="40" y="40" width="240" height="100" rx="18" fill="none" stroke="#fff" stroke-width="10"/></svg>';
/** A wide logo (5:1, as many channels' wordmarks): it fills its box's width, so it would run under the number's plate. */
const WIDE_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="100" viewBox="0 0 500 100">' +
  '<rect x="5" y="5" width="490" height="90" rx="12" fill="none" stroke="#fff" stroke-width="10"/></svg>';

let app: MockServer;
let host: string;
let guideDir: string;

test.beforeAll(async () => {
  guideDir = mkdtempSync(path.join(tmpdir(), 'lablo-e2e-grid-'));
  const guide = path.join(guideDir, 'guide.xml');
  writeBigGuide(catalog, Date.now(), guide);
  app = await mock({ catalog, xmltvFile: guide, now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});

test.afterAll(async () => {
  await app.close();
  rmSync(guideDir, { recursive: true, force: true });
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

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface TileSeen {
  readonly index: number;
  /** The tile's box. */
  readonly box: Rect;
  readonly title: string;
  readonly subtitle: string | null;
  readonly number: string;
  /** The number's plate. */
  readonly plate: Rect;
  /** The picture as drawn inside its box (`object-fit: contain`), or null when there is none. */
  readonly drawn: Rect | null;
  readonly loaded: boolean;
  readonly fit: string;
  /** The caption's top (the name's line). */
  readonly caption: number;
  /** The tile's ground is `--color-plate`. */
  readonly ground: boolean;
}

interface Grid {
  readonly kind: 'grid' | 'list';
  readonly columns: number;
  readonly count: number;
  readonly box: Rect;
  /** The rail's box: the grid sits at its reading end. */
  readonly rail: Rect;
  readonly tiles: readonly TileSeen[];
}

/** The channels' zone as drawn now: a grid's tiles, or (`kind: 'list'`) none. */
function grid(page: Page): Promise<Grid> {
  return page.evaluate(() => {
    const rect = (el: Element): Rect => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
    };
    const probe = document.createElement('div');
    probe.style.background = 'var(--color-plate)';
    document.body.appendChild(probe);
    const plate = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const zone = document.querySelector<HTMLElement>('[data-testid=channels]')!;
    const rail = document.querySelector('[data-testid=rail]')!;
    const tiles: TileSeen[] = [];
    for (const item of Array.from(zone.querySelectorAll<HTMLElement>('.z-vgrid__item'))) {
      const tile = item.querySelector<HTMLElement>('.z-tile')!;
      const img = tile.querySelector<HTMLImageElement>('.z-tile__image');
      let drawn: Rect | null = null;
      if (img !== null && img.complete && img.naturalWidth > 0) {
        // The content box, then the picture `contain`ed and centred in it.
        const r = img.getBoundingClientRect();
        const s = getComputedStyle(img);
        const left = r.left + parseFloat(s.paddingLeft);
        const top = r.top + parseFloat(s.paddingTop);
        const width = r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        const height = r.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
        const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        const x = left + (width - w) / 2;
        const y = top + (height - h) / 2;
        drawn = { left: Math.round(x), top: Math.round(y), right: Math.round(x + w), bottom: Math.round(y + h) };
      }
      const subtitle = tile.querySelector('.z-tile__subtitle');
      tiles.push({
        index: Number(item.dataset['index']),
        box: rect(item),
        title: tile.querySelector('.z-tile__title')!.textContent ?? '',
        subtitle: subtitle === null ? null : subtitle.textContent,
        number: tile.querySelector('.live__tile-number')?.textContent ?? '',
        plate: rect(tile.querySelector('.live__tile-number')!),
        drawn,
        loaded: drawn !== null,
        fit: img === null ? '' : getComputedStyle(img).objectFit,
        caption: Math.round(tile.querySelector('.z-tile__title')!.getBoundingClientRect().top),
        ground: getComputedStyle(tile).backgroundColor === plate,
      });
    }
    return {
      kind: zone.classList.contains('z-vgrid') ? 'grid' : 'list',
      columns: Number(zone.dataset['columns'] ?? '1'),
      count: Number(zone.dataset['count'] ?? '0'),
      box: rect(zone),
      rail: rect(rail),
      tiles,
    } as Grid;
  });
}

/** Whether two boxes overlap. */
function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`Settings › "Appearance" › "Channel view" shows the channels as a grid of tiles and keeps it (${locale}, step 82d)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rtl = tag === 'ar';
    // The reading key, and the other one.
    const next = rtl ? 'LEFT' : 'RIGHT';
    const back = rtl ? 'RIGHT' : 'LEFT';
    const words = rtl ? AR : ENGLISH;
    const list = page.getByTestId('channels');
    const row = page.getByTestId('player-settings-view');
    // Even channels' logos are wide (channel 2 is stream 100001).
    await page.route(/\/images\/channel-(\d+)\.png$/, (route) => {
      const id = Number(/channel-(\d+)\.png$/.exec(route.request().url())![1]);
      return route.fulfill({ contentType: 'image/svg+xml', body: id % 2 === 1 ? WIDE_LOGO : WHITE_LOGO });
    });
    /** Settings › Appearance's row `index` focused, from the live screen ("Channel view" is the fifth). */
    const toAppearance = async (index: number): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'appearance');
      await remote.go('OK', 'appearance/rows/0');
      for (let i = 1; i <= index; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
    };
    const toView = (): Promise<void> => toAppearance(4);
    const toList = async (): Promise<void> => {
      await remote.go('BACK', settingsRow('appearance'));
      await remote.go('BACK', 'live/header/5');
      await remote.go('DOWN', 'live/channels/0');
    };
    /** The row's value: on the row, in its words, and in the profile (none for List). */
    const shows = async (value: 'list' | 'grid'): Promise<void> => {
      await expect(row).toHaveAttribute('data-value', value);
      expect(stripIsolates((await page.locator('[data-testid=player-settings-view-value]').textContent()) ?? '')).toBe(words[`appearance.view.${value}`]);
      await expect.poll(async () => (await storedOptions(page))?.['view'] ?? null).toBe(value === 'list' ? null : value);
    };
    /** The grid once its `tiles` tiles in view have their logos (all but channel 3's). */
    const settledGrid = async (tiles: number): Promise<Grid> => {
      await expect
        .poll(
          async () => {
            const seen = await grid(page);
            return { tiles: seen.tiles.length, missing: seen.tiles.filter((t) => !t.loaded && t.index !== 2).map((t) => t.index) };
          },
          { timeout: 20_000 },
        )
        .toEqual({ tiles, missing: [] });
      return grid(page);
    };
    /** The tiles sit in `columns` columns 24 px apart from the list's inline start, rows 24 px apart. */
    const checkPlaces = (seen: Grid, columns: number, rows: number): void => {
      expect(seen).toMatchObject({ kind: 'grid', columns });
      expect(seen.tiles).toHaveLength(columns * rows);
      for (const [k, tile] of seen.tiles.entries()) {
        expect(tile.box.right - tile.box.left).toBe(264);
        expect(tile.box.bottom - tile.box.top).toBe(148);
        const column = k % columns;
        const line = Math.floor(k / columns);
        // From the inline start: the left edge in English, the right edge in Arabic.
        const from = rtl ? seen.box.right - tile.box.right : tile.box.left - seen.box.left;
        expect(from).toBe(column * (264 + 24));
        expect(tile.box.top - seen.box.top).toBe(line * (148 + 24));
      }
      // The grid sits at the rail's reading end.
      expect(rtl ? seen.box.right <= seen.rail.left : seen.box.left >= seen.rail.right).toBe(true);
    };
    /** Each tile: its number, its name, the plate; the logo whole above the caption, clear of the number's plate (channel 3: none). */
    const checkTiles = (seen: Grid): void => {
      for (const tile of seen.tiles) {
        const n = tile.index + 1;
        expect(tile.number).toBe(String(n));
        expect(tile.title).toBe(catalog.live[tile.index]!.name);
        expect(tile.ground).toBe(true);
        // The programme on now under the name, but where the channel has no guide (every 10th).
        if (n % 10 === 0) expect(tile.subtitle).toBeNull();
        if (tile.index === 2) {
          expect(tile.drawn).toBeNull();
          continue;
        }
        expect(tile.fit).toBe('contain');
        const drawn = tile.drawn!;
        expect(drawn.left).toBeGreaterThanOrEqual(tile.box.left);
        expect(drawn.right).toBeLessThanOrEqual(tile.box.right);
        expect(drawn.top).toBeGreaterThanOrEqual(tile.box.top);
        expect(drawn.bottom).toBeLessThanOrEqual(tile.caption);
        // Big enough to tell apart, a wide logo too, with Larger text too.
        expect(drawn.bottom - drawn.top).toBeGreaterThanOrEqual(24);
        expect(drawn.right - drawn.left).toBeGreaterThanOrEqual(60);
        expect(overlaps(drawn, tile.plate)).toBe(false);
        // The number's plate at the top's inline start.
        expect(rtl ? tile.box.right - tile.plate.right : tile.plate.left - tile.box.left).toBeLessThan(24);
        expect(tile.plate.top - tile.box.top).toBeLessThan(24);
      }
    };

    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { player: player({ preview: 'off' }) }, `/?locale=${locale}`);
    await remote.expectFocus('live/channels/0', 20_000);
    await settled(page.getByTestId('live'));

    await test.step('List, the default: the list\'s rows, no tile', async () => {
      expect((await grid(page)).kind).toBe('list');
      await expect(list.locator('.z-tile')).toHaveCount(0);
    });

    await test.step('"Channel view", the fifth row of Appearance: List, Grid; Grid shows on the return', async () => {
      await toView();
      await expect(page.locator('[data-testid=appearance] [role=menu]')).toHaveAttribute('data-count', '6');
      expect(stripIsolates((await page.locator('[data-testid=player-settings-view] .settings__name').textContent()) ?? '')).toBe(words['appearance.view']);
      expect(stripIsolates((await page.locator('[data-testid=player-settings-view] .settings__hint').textContent()) ?? '')).toBe(words['appearance.viewHint']);
      await shows('list');
      await remote.press('OK');
      await shows('grid');
      // The reading end key stops at Grid; the other way back to List, then Grid again.
      await remote.press(next);
      await shows('grid');
      await remote.press(back);
      await shows('list');
      await remote.press(next);
      await shows('grid');
      expect(await storedOptions(page)).toEqual({ preview: 'off', view: 'grid' });
      await toList();
      await expect(list).toHaveClass(/live__grid/);
    });

    await test.step('4 columns x 5 rows of 264 x 148 tiles from the inline start; each the logo above the name and the programme on now', async () => {
      const seen = await settledGrid(20);
      checkPlaces(seen, 4, 5);
      expect(seen.count).toBe(40);
      checkTiles(seen);
      await expect.poll(async () => (await grid(page)).tiles.filter((t) => t.subtitle !== null).length, { timeout: 15_000 }).toBe(18);
      await shoot(page, `grid-view-${tag}`);
    });

    await test.step('"Larger text": the same 4 x 5 tiles, the logo still whole above the two-line caption', async () => {
      await toAppearance(1);
      await remote.press('OK');
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await toList();
      await expect.poll(async () => (await grid(page)).tiles.filter((t) => t.subtitle !== null).length, { timeout: 15_000 }).toBe(18);
      const seen = await settledGrid(20);
      checkPlaces(seen, 4, 5);
      checkTiles(seen);
      await shoot(page, `grid-view-${tag}-large`);
      await toAppearance(1);
      await remote.press('OK');
      await expect(page.locator('html')).not.toHaveAttribute('data-large-text', 'on');
      await toList();
    });

    await test.step('the keys move as a grid: along a row, down a row, a window on CH_DOWN, the first column to the rail and back', async () => {
      await remote.go(next, 'live/channels/1');
      await remote.go(next, 'live/channels/2');
      await remote.go('DOWN', 'live/channels/6');
      await remote.go(back, 'live/channels/5');
      await remote.go(back, 'live/channels/4');
      await remote.press(back);
      await expect.poll(() => remote.focusPath()).toMatch(/^live\/rail\//);
      await remote.go(next, 'live/channels/4');
      await remote.go('CH_DOWN', 'live/channels/24');
      await expect(list).toHaveAttribute('data-top', '5');
      const seen = await settledGrid(20);
      expect(seen.tiles.map((t) => t.index)).toEqual(Array.from({ length: 20 }, (_v, i) => 20 + i));
      checkPlaces(seen, 4, 5);
      await remote.go('UP', 'live/channels/20');
      await remote.go('CH_UP', 'live/channels/0');
      await expect(list).toHaveAttribute('data-top', '0');
    });

    await test.step('OK plays the focused tile\'s channel; BACK comes back to it', async () => {
      await remote.go('DOWN', 'live/channels/4');
      await remote.go(next, 'live/channels/5');
      await remote.press('OK');
      const playerScreen = page.getByTestId('player');
      await expect(playerScreen).toHaveAttribute('data-playing', '5');
      await expect(page.getByTestId('player-number')).toHaveText('6');
      await remote.press('BACK');
      await remote.expectFocus('live/channels/5');
      await expect(list).toHaveClass(/live__grid/);
    });

    await test.step('a restart keeps Grid; beside the preview\'s column, 2 columns', async () => {
      await restartWith(page, { player: player({ preview: 'off', view: 'grid' }) }, `/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      // An Arabic TV's first start after a play: the prayer offer (step 96j3); "Not now".
      if (tag === 'ar') await answerTip(page, 'prayer-offer', () => remote.press('BACK'));
      checkPlaces(await settledGrid(20), 4, 5);
      await restartWith(page, { player: player({ view: 'grid' }) }, `/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await expect(page.getByTestId('live-preview')).toHaveCount(1);
      const narrow = await settledGrid(10);
      checkPlaces(narrow, 2, 5);
      checkTiles(narrow);
      // The grid stays clear of the preview's column.
      const preview = await page.getByTestId('live-preview').boundingBox();
      expect(rtl ? narrow.box.left >= Math.round(preview!.x + preview!.width) : narrow.box.right <= Math.round(preview!.x)).toBe(true);
      await remote.go(next, 'live/channels/1');
      await remote.go('DOWN', 'live/channels/3');
    });

    await test.step('List again keeps nothing and draws the rows', async () => {
      await restartWith(page, { player: player({ preview: 'off', view: 'grid' }) }, `/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await toView();
      await shows('grid');
      await remote.press('OK');
      await shows('list');
      expect(await storedOptions(page)).toEqual({ preview: 'off' });
      await toList();
      await expect(list).not.toHaveClass(/live__grid/);
      await expect(list.locator('.z-tile')).toHaveCount(0);
      expect((await grid(page)).kind).toBe('list');
    });

    expect(errors).toEqual([]);
  });
}
