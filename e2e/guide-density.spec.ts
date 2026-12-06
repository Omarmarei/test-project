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
import type { Grid, GridShape } from './guide-grid';
import { COMPACT, NORMAL, SAFE, checkGeometry, readGrid as readAny } from './guide-grid';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { shoot } from './pairing-steps';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * "Guide density" (RELAY step 82e), on a panel of 40 channels with a guide (but every 10th), in
 * en-US and ar-SA.
 *
 * Checked: Normal (the default) is the guide of step 23c: 9 rows of 80 px and two hours. "Guide
 * density" is Settings › Appearance's sixth row (Normal, Compact), kept in
 * `player.options.guideDensity` apart from the list's density. At the guide's next open, Compact
 * draws 14 rows of 52 px, 4 apart, and three hours (7 px a minute), the channel column 460 px:
 * every box where `GUIDE_COMPACT` says (e2e/guide-grid.ts), the channels at the inline start
 * (right in Arabic), each title and name inside its box, a channel without a guide (10) a row of
 * 30-minute placeholders whose short word ("No info") is never cut; the same with "Larger text". CH_DOWN
 * pages by 14. A restart keeps Compact; Normal again keeps nothing and gives 9 rows and two hours.
 * The guide's text fits its boxes at both text sizes in e2e/text-fit.spec.ts.
 */
const catalog = bigCatalog({ channels: 40, categories: 2 });

/** The guide's header above the grid: `GUIDE.headerHeight` in guide-state.ts. */
const HEADER = 110;

let app: MockServer;
let host: string;
let guideDir: string;

test.beforeAll(async () => {
  guideDir = mkdtempSync(path.join(tmpdir(), 'lablo-e2e-guide-density-'));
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

/** Titles and channel names whose box leaves their cell's or channel column's height. */
function spilled(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const inside = (inner: Element, outer: Element): boolean => {
      const a = inner.getBoundingClientRect();
      const b = outer.getBoundingClientRect();
      return a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
    };
    document.querySelectorAll('[data-testid=guide] .z-guide__cell').forEach((cell) => {
      const title = cell.querySelector('.z-guide__title');
      if (title !== null && !inside(title, cell)) out.push(`title ${cell.getAttribute('data-start') ?? ''}`);
    });
    document.querySelectorAll('[data-testid=guide] .z-guide__channel').forEach((channel) => {
      for (const part of Array.from(channel.children)) if (!inside(part, channel)) out.push(`channel ${part.className}`);
    });
    return out;
  });
}

/** The placeholders a whole slot long (none cut by the view's edges): their words, and whether each is cut short. */
function placeholders(page: Page): Promise<Array<{ row: string; text: string; cut: boolean }>> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-testid=guide] .z-guide__cell.is-gap'))
      .filter((cell) => Number(cell.dataset['end']) - Number(cell.dataset['start']) >= 30 && !/is-cut-(start|end)/.test(cell.className))
      .map((cell) => {
        const title = cell.querySelector<HTMLElement>('.z-guide__title')!;
        return { row: cell.closest('[data-row]')?.getAttribute('data-row') ?? '', text: title.textContent ?? '', cut: title.scrollWidth > title.clientWidth + 1 };
      }),
  );
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`Settings › "Appearance" › "Guide density" draws 14 rows and three hours in the guide and keeps it (${locale}, step 82e)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rtl = tag === 'ar';
    const next = rtl ? 'LEFT' : 'RIGHT';
    const back = rtl ? 'RIGHT' : 'LEFT';
    const words = rtl ? AR : ENGLISH;
    const row = page.getByTestId('player-settings-guideDensity');
    const grid = page.getByTestId('guide');

    /** Settings › Appearance's row `index` focused, from the live screen ("Guide density" is the sixth). */
    const toAppearance = async (index: number): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'appearance');
      await remote.go('OK', 'appearance/rows/0');
      for (let i = 1; i <= index; i += 1) await remote.go('DOWN', `appearance/rows/${i}`);
    };
    const toLive = async (): Promise<void> => {
      await remote.go('BACK', settingsRow('appearance'));
      await remote.go('BACK', 'live/header/5');
      await remote.go('DOWN', 'live/channels/0');
    };
    /** The row's value: on the row, in its words, and in the profile (none for Normal). */
    const shows = async (value: 'normal' | 'compact'): Promise<void> => {
      await expect(row).toHaveAttribute('data-value', value);
      expect(stripIsolates((await page.locator('[data-testid=player-settings-guideDensity-value]').textContent()) ?? '')).toBe(words[`appearance.density.${value}`]);
      await expect.poll(async () => (await storedOptions(page))?.['guideDensity'] ?? null).toBe(value === 'normal' ? null : value);
    };
    /** From the live list's first row: the header's "Guide", OK, the grid once its rows are read. */
    const openGuide = async (): Promise<Grid> => {
      // UP lands on the header's button focused last ("Settings" after Settings): back to "Guide", the first.
      await remote.press('UP');
      await expect.poll(() => remote.focusPath()).toMatch(/^live\/header\/\d+$/);
      for (let i = Number(((await remote.focusPath()) ?? '').split('/')[2]) - 1; i >= 0; i -= 1) await remote.go(back, `live/header/${i}`);
      await remote.expectFocus('live/header/0');
      await remote.go('OK', 'guide/grid/0');
      await settled(page.getByTestId('guide-screen'));
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      return readAny(page, 'guide-screen', '.guide__header > *');
    };
    const closeGuide = async (): Promise<void> => {
      await remote.go('BACK', 'live/channels/0');
    };
    /** The grid as `shape` draws it, from its top row, under the header; every channel's row in order. */
    const checkGuide = async (g: Grid, shape: GridShape): Promise<void> => {
      await expect(grid).toHaveAttribute('data-span', String(shape.span));
      expect(g.dir).toBe(rtl ? 'rtl' : 'ltr');
      expect(g.count).toBe(40);
      expect(g.box.top - SAFE.top).toBeCloseTo(HEADER, 0);
      checkGeometry(g, shape);
      expect(g.rows).toHaveLength(shape.rows);
      for (const drawn of g.rows) {
        expect(drawn.number).toBe(String(drawn.row + 1));
        expect(drawn.name).toBe(catalog.live[drawn.row]!.name);
      }
      expect(await spilled(page)).toEqual([]);
      // Channel 10 has no guide: in Compact's 14 rows (not Normal's 9) a row of whole-slot
      // placeholders in the short word; none cut.
      const empty = await placeholders(page);
      expect(empty.filter((p) => p.row === '9')).toHaveLength(shape.rows > 9 ? shape.span / 30 : 0);
      expect(empty.map((p) => p.text)).toEqual(empty.map(() => words[shape === COMPACT ? 'guide.noInfoShort' : 'guide.noInfo']));
      expect(empty.filter((p) => p.cut)).toEqual([]);
    };

    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { player: player({ preview: 'off' }) }, `/?locale=${locale}`);
    await remote.expectFocus('live/channels/0', 20_000);
    await settled(page.getByTestId('live'));

    await test.step('Normal, the default: 9 rows of 80 px and two hours', async () => {
      await checkGuide(await openGuide(), NORMAL);
      await closeGuide();
    });

    await test.step('"Guide density", the sixth row of Appearance: Normal, Compact, kept apart from the list\'s density', async () => {
      await toAppearance(5);
      await expect(page.locator('[data-testid=appearance] [role=menu]')).toHaveAttribute('data-count', '6');
      expect(stripIsolates((await page.locator('[data-testid=player-settings-guideDensity] .settings__name').textContent()) ?? '')).toBe(words['appearance.guideDensity']);
      expect(stripIsolates((await page.locator('[data-testid=player-settings-guideDensity] .settings__hint').textContent()) ?? '')).toBe(words['appearance.guideDensityHint']);
      await shows('normal');
      await remote.press('OK');
      await shows('compact');
      // The reading end key stops at Compact; the other way back to Normal, then Compact again.
      await remote.press(next);
      await shows('compact');
      await remote.press(back);
      await shows('normal');
      await remote.press(next);
      await shows('compact');
      await expect(page.getByTestId('player-settings-density')).toHaveAttribute('data-value', 'normal');
      expect(await storedOptions(page)).toEqual({ preview: 'off', guideDensity: 'compact' });
      await toLive();
      // The live list keeps its own density.
      await expect(page.getByTestId('channels')).not.toHaveClass(/live__channels--compact/);
    });

    await test.step('Compact: 14 rows of 52 px and three hours, every box where GUIDE_COMPACT says; CH_DOWN pages by 14', async () => {
      const g = await openGuide();
      await checkGuide(g, COMPACT);
      expect(g.top).toBe(0);
      await shoot(page, `guide-compact-${tag}`);
      await remote.go('CH_DOWN', 'guide/grid/14');
      await settled(page.getByTestId('guide-screen'));
      const paged = await readAny(page, 'guide-screen', '.guide__header > *');
      expect(paged.top).toBe(14);
      checkGeometry(paged, COMPACT);
      await remote.go('CH_UP', 'guide/grid/0');
      await closeGuide();
    });

    await test.step('"Larger text": the same 14 rows, each title and name inside its box', async () => {
      await toAppearance(1);
      await remote.press('OK');
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await toLive();
      await checkGuide(await openGuide(), COMPACT);
      await shoot(page, `guide-compact-${tag}-large`);
      await closeGuide();
      await toAppearance(1);
      await remote.press('OK');
      await expect(page.locator('html')).not.toHaveAttribute('data-large-text', 'on');
      await toLive();
    });

    await test.step('a restart keeps Compact; Normal again keeps nothing and gives 9 rows and two hours', async () => {
      await restartWith(page, { player: player({ preview: 'off', guideDensity: 'compact' }) }, `/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await checkGuide(await openGuide(), COMPACT);
      await closeGuide();
      await toAppearance(5);
      await shows('compact');
      await remote.press('OK');
      await shows('normal');
      expect(await storedOptions(page)).toEqual({ preview: 'off' });
      await toLive();
      await checkGuide(await openGuide(), NORMAL);
      await closeGuide();
    });

    expect(errors).toEqual([]);
  });
}
