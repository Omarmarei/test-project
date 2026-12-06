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
import { bigCatalog, writeBigGuide } from './big-catalog';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * "List density" (RELAY step 82c2), on a panel of 40 channels with a guide and catch-up (a badge
 * on every row), in en-US and ar-SA.
 *
 * Checked: Normal shows 9 two-line rows of 88 px. "List density" is Settings › Appearance's third
 * row; Compact chosen there is kept in `player.options.density` and shows at once on the return:
 * 15 one-line rows of 52 px, 4 px apart (the programme on now beside the name, no next column), and
 * the focus scrolls by 15. "Larger text" on the same page makes them 12 rows of 66 px. A restart
 * keeps Compact; Normal again keeps nothing. Beside the preview a compact row has no programme
 * (the preview's column shows the focused channel's). The text in each of these fits its box in
 * e2e/text-fit.spec.ts.
 */
const catalog = bigCatalog({ channels: 40, categories: 2, archive: { channels: 40, days: 1 } });

let app: MockServer;
let host: string;
let guideDir: string;

test.beforeAll(async () => {
  guideDir = mkdtempSync(path.join(tmpdir(), 'lablo-e2e-density-'));
  const guide = path.join(guideDir, 'guide.xml');
  writeBigGuide(catalog, Date.now(), guide);
  app = await mock({ catalog, xmltvFile: guide, now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});

test.afterAll(async () => {
  await app.close();
  rmSync(guideDir, { recursive: true, force: true });
});

/** A text as drawn, its isolates taken out. */
async function text(page: Page, selector: string): Promise<string> {
  return stripIsolates((await page.locator(selector).first().textContent()) ?? '');
}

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

interface Rows {
  /** The rows drawn, each item's height, and the list's box height. */
  readonly count: number;
  readonly heights: number[];
  readonly box: number;
  /** Rows whose programme on now is under the name rather than beside it. */
  readonly twoLine: number;
  /** Rows with the programme on now, with its time, its progress bar, and with the next column. */
  readonly nows: number;
  readonly times: number;
  readonly bars: number;
  readonly nexts: number;
}

/** What the live list draws now. */
function rows(page: Page): Promise<Rows> {
  return page.evaluate(() => {
    const list = document.querySelector('[data-testid=channels]');
    const items = list === null ? [] : Array.from(list.querySelectorAll('.z-vlist__item'));
    let twoLine = 0;
    for (const item of items) {
      const name = item.querySelector('.z-row__name')?.getBoundingClientRect();
      const now = item.querySelector('.z-row__now')?.getBoundingClientRect();
      if (name !== undefined && now !== undefined && !(now.top < name.bottom && now.bottom > name.top)) twoLine += 1;
    }
    const all = (selector: string): number => (list === null ? 0 : list.querySelectorAll(selector).length);
    return {
      count: items.length,
      heights: items.map((item) => Math.round(item.getBoundingClientRect().height)),
      box: list === null ? 0 : Math.round(list.getBoundingClientRect().height),
      twoLine,
      nows: all('.z-row__now'),
      times: all('.z-row__time'),
      bars: all('.z-row__progress'),
      nexts: all('.z-row__next'),
    };
  });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`Settings › "Appearance" › "List density" shows 15 one-line rows at once and keeps them (${locale}, step 82c2)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const words = tag === 'ar' ? AR : ENGLISH;
    const list = page.getByTestId('channels');
    const density = page.getByTestId('player-settings-density');
    /** Settings › Appearance's row `index` focused, from the live list. */
    const toAppearance = async (index: number): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'appearance');
      await remote.go('OK', 'appearance/rows/0');
      for (let i = 1; i <= index; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
    };
    /** From Settings › Appearance back on the list's first channel. */
    const toList = async (): Promise<void> => {
      await remote.go('BACK', settingsRow('appearance'));
      await remote.go('BACK', 'live/header/5');
      await remote.go('DOWN', 'live/channels/0');
    };
    /** The density row's value: on the row, in its words, and in the profile (none for Normal). */
    const shows = async (value: 'normal' | 'compact'): Promise<void> => {
      await expect(density).toHaveAttribute('data-value', value);
      expect(await text(page, '[data-testid=player-settings-density-value]')).toBe(words[`appearance.density.${value}`]);
      await expect.poll(async () => (await storedOptions(page))?.['density'] ?? null).toBe(value === 'normal' ? null : value);
    };

    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { player: player({ preview: 'off' }) }, `/?locale=${locale}`);
    await remote.expectFocus('live/channels/0', 20_000);
    await settled(page.getByTestId('live'));

    await test.step('Normal: 9 two-line rows of 88 px with their next column', async () => {
      await expect(list).not.toHaveClass(/live__channels--compact/);
      await expect.poll(async () => (await rows(page)).nexts, { timeout: 20_000 }).toBeGreaterThan(0);
      const seen = await rows(page);
      expect(seen.count).toBe(9);
      expect(seen.heights).toEqual(Array.from({ length: 9 }, () => 88));
      expect(seen.twoLine).toBe(seen.nows);
      expect(seen.bars).toBeGreaterThan(0);
    });

    await test.step('"List density", the third row of Appearance, on Normal; Compact shows at once on the return', async () => {
      await toAppearance(2);
      await expect(page.locator('[data-testid=appearance] [role=menu]')).toHaveAttribute('data-count', '5');
      expect(await text(page, '[data-testid=player-settings-density] .settings__name')).toBe(words['appearance.density']);
      expect(await text(page, '[data-testid=player-settings-density] .settings__hint')).toBe(words['appearance.densityHint']);
      await shows('normal');
      await remote.press('OK');
      await shows('compact');
      expect(await storedOptions(page)).toEqual({ preview: 'off', density: 'compact' });
      // The reading end key stops at Compact.
      await remote.press(next);
      await shows('compact');
      await toList();
      await expect(list).toHaveClass(/live__channels--compact/);
      await expect.poll(async () => (await rows(page)).times, { timeout: 20_000 }).toBeGreaterThan(0);
      const seen = await rows(page);
      expect(seen.count).toBe(15);
      expect(seen.heights).toEqual(Array.from({ length: 15 }, () => 52));
      // 15 rows of 52 px, 4 px apart.
      expect(seen.box).toBe(15 * 52 + 14 * 4);
      expect(seen.twoLine).toBe(0);
      expect(seen.nexts).toBe(0);
      expect(seen.nows).toBeGreaterThan(0);
      // The programme's time and title only: no progress bar on one line.
      expect(seen.bars).toBe(0);
    });

    await test.step('the focus scrolls by 15 rows', async () => {
      for (let i = 1; i <= 14; i += 1) await remote.go('DOWN', `live/channels/${i}`);
      await expect(list).toHaveAttribute('data-top', '0');
      await remote.go('DOWN', 'live/channels/15');
      await expect(list).toHaveAttribute('data-top', '1');
      for (let i = 14; i >= 0; i -= 1) await remote.go('UP', `live/channels/${i}`);
      await expect(list).toHaveAttribute('data-top', '0');
    });

    await test.step('"Larger text" on the same page: 12 one-line rows of 66 px; off again, 15', async () => {
      await toAppearance(1);
      await remote.press('OK');
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await toList();
      await expect.poll(async () => (await rows(page)).count).toBe(12);
      const seen = await rows(page);
      expect(seen.heights).toEqual(Array.from({ length: 12 }, () => 66));
      expect(seen.twoLine).toBe(0);
      await toAppearance(1);
      await remote.press('OK');
      await expect(page.locator('html')).not.toHaveAttribute('data-large-text', 'on');
      await toList();
      await expect.poll(async () => (await rows(page)).count).toBe(15);
    });

    await test.step('a restart keeps Compact; Normal again keeps nothing', async () => {
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await expect(list).toHaveClass(/live__channels--compact/);
      expect((await rows(page)).count).toBe(15);
      await toAppearance(2);
      await shows('compact');
      // Round from the last: Normal, the default, kept as no word at all.
      await remote.press('OK');
      await shows('normal');
      expect(await storedOptions(page)).toEqual({ preview: 'off' });
      await toList();
      await expect(list).not.toHaveClass(/live__channels--compact/);
      await expect.poll(async () => (await rows(page)).count).toBe(9);
      expect((await rows(page)).heights).toEqual(Array.from({ length: 9 }, () => 88));
    });

    await test.step('beside the preview a compact row has no programme', async () => {
      await restartWith(page, { player: player({ density: 'compact' }) }, `/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await expect(page.getByTestId('live-preview')).toHaveCount(1);
      await expect(list).toHaveClass(/live__channels--compact/);
      const seen = await rows(page);
      expect(seen.count).toBe(15);
      expect(seen.nows).toBe(0);
      expect(seen.nexts).toBe(0);
    });

    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}
