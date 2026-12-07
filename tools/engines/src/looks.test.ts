import { runInNewContext } from 'node:vm';
import { parse } from 'acorn';
import { describe, expect, it } from 'vitest';
import type { LiveLanguage } from './live';
import type { Look, LookView } from './looks';
import {
  COMPACT_LARGE_ROWS,
  LOGO_WIDTH,
  LOOKS,
  LOOK_VIEW_FUNCTION,
  NORMAL_LARGE_ROWS,
  NORMAL_ROWS,
  SEED_RESULT,
  THEMES,
  THEME_COLOURS,
  lookFailures,
  lookOf,
  rgbOf,
  seedExpression,
} from './looks';
import { PLATES, drawnLook } from './looks-drawn';

const DB = { name: 'lablo', profileStore: 'profile', profileKey: 'current' } as const;
const LANGUAGES: readonly LiveLanguage[] = ['en', 'ar'];

/** The look drawn, then changed by `change`. */
function changed(look: Look, language: LiveLanguage, change: (view: LookView) => Partial<LookView>): LookView {
  const view = drawnLook(look, language);
  return { ...view, ...change(view) };
}

describe('the looks (RELAY step 82f)', () => {
  it('draws each theme once, the layouts spread over them, Larger text on the tightest rows', () => {
    expect(LOOKS.map((look) => look.theme)).toEqual(THEMES);
    expect(LOOKS.map((look) => look.id)).toEqual(['look-dark', 'look-light', 'look-contrast', 'look-black']);
    // Each seeds the preview off (the page paints its own background), and names an option only off its default.
    for (const look of LOOKS) {
      expect(look.options['preview']).toBe('off');
      expect(look.options['theme']).toBe(look.theme === 'dark' ? undefined : look.theme);
      expect(look.options['largeText'] === 'on').toBe(look.largeText);
    }
    expect(lookOf('look-dark')).toMatchObject({ options: { view: 'grid' }, rows: null, logo: null, guide: false });
    expect(lookOf('look-light')).toMatchObject({ options: { density: 'compact', logos: 'large' }, rows: COMPACT_LARGE_ROWS, logo: LOGO_WIDTH.compactLarge, guide: false });
    expect(lookOf('look-contrast')).toMatchObject({ options: { logos: 'small' }, rows: NORMAL_ROWS, logo: LOGO_WIDTH.small, guide: false });
    expect(lookOf('look-black')).toMatchObject({ options: { guideDensity: 'compact' }, rows: NORMAL_LARGE_ROWS, logo: null, guide: true });
    expect(LOOKS.filter((look) => look.guide)).toHaveLength(1);
  });

  it('reads the look with a plain ES5 probe', () => {
    expect(() => parse(`(${LOOK_VIEW_FUNCTION})`, { ecmaVersion: 5, sourceType: 'script' })).not.toThrow();
    expect(() => parse(seedExpression(lookOf('look-light').options, DB), { ecmaVersion: 5, sourceType: 'script' })).not.toThrow();
    expect(() => parse(SEED_RESULT, { ecmaVersion: 5, sourceType: 'script' })).not.toThrow();
    expect(LOOK_VIEW_FUNCTION).toContain("getAttribute('data-theme')");
    expect(LOOK_VIEW_FUNCTION).toContain("getAttribute('data-large-text')");
    expect(LOOK_VIEW_FUNCTION).toContain("getPropertyValue('--color-surface')");
    expect(LOOK_VIEW_FUNCTION).toContain("getPropertyValue('--color-plate')");
  });

  it('turns a token into the colour getComputedStyle draws', () => {
    expect(rgbOf('#1d2733')).toBe('rgb(29, 39, 51)');
    expect(rgbOf(' #FFD400 ')).toBe('rgb(255, 212, 0)');
    expect(rgbOf('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)');
  });
});

describe('lookFailures', () => {
  it('passes each look drawn as the app draws it, in both languages', () => {
    for (const look of LOOKS) for (const language of LANGUAGES) expect(lookFailures(look, drawnLook(look, language), language === 'ar' ? 'rtl' : 'ltr'), `${look.id} ${language}`).toEqual([]);
  });

  it("checks the theme's marks on <html> and the page's colours", () => {
    const light = lookOf('look-light');
    const dark = THEME_COLOURS.dark;
    // The light theme's block never applied: the attribute is there, the colours are dark's.
    expect(lookFailures(light, changed(light, 'en', () => ({ bg: dark.bg, text: dark.text, surface: dark.surface })), 'ltr')).toEqual([
      "the page's background is rgb(11, 15, 20), expected light's rgb(233, 237, 242)",
      "the page's text is rgb(232, 238, 245), expected light's rgb(14, 22, 32)",
      "--color-surface is #141b24, expected light's #f7f9fb",
    ]);
    expect(lookFailures(light, changed(light, 'en', () => ({ theme: null, largeText: null })), 'ltr')).toEqual([
      '<html data-theme> is absent, expected "light"',
      '<html data-large-text> is absent, expected "on"',
    ]);
    const darkLook = lookOf('look-dark');
    expect(lookFailures(darkLook, changed(darkLook, 'ar', () => ({ theme: 'light', surface: '' })), 'rtl')).toEqual([
      '<html data-theme> is "light", expected none (dark)',
      "--color-surface is unset, expected dark's #141b24",
    ]);
    expect(lookFailures(lookOf('look-contrast'), null, 'ltr')).toEqual(['the live screen is not drawn']);
  });

  it("checks the list's rows: from the top, their height and gap", () => {
    const light = lookOf('look-light');
    // Larger text never scaled the Compact rows: 15 of 52 px.
    const unscaled = changed(light, 'en', (v) => ({ rows: [...v.rows, ...v.rows.slice(0, 3).map((row, n) => ({ ...row, i: 12 + n }))] }));
    expect(lookFailures(light, unscaled, 'ltr')).toEqual(['the list draws rows 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, expected 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11']);
    const tall = changed(light, 'en', (v) => ({ rows: v.rows.map((row) => ({ ...row, box: { ...row.box!, bottom: row.box!.bottom + 22 } })) }));
    expect(lookFailures(light, tall, 'ltr')[0]).toMatch(/^12 of 12 rows wrong: row 0 is 88 px tall, expected 66/);
    const apart = changed(light, 'ar', (v) => ({ rows: v.rows.map((row) => ({ ...row, box: { ...row.box!, top: row.box!.top + row.i * 4, bottom: row.box!.bottom + row.i * 4 } })) }));
    expect(lookFailures(light, apart, 'rtl')[0]).toMatch(/^11 of 12 rows wrong: row 1 is 74 px below the first row, expected 70/);
    expect(lookFailures(light, { ...drawnLook(lookOf('look-dark'), 'en'), theme: 'light', largeText: 'on', bg: THEME_COLOURS.light.bg, text: THEME_COLOURS.light.text, surface: THEME_COLOURS.light.surface }, 'ltr')).toEqual([
      'the channels are a grid, expected the list',
    ]);
  });

  it('checks the logo boxes: their size, between the number and the name, on the plate; and none without logos', () => {
    const contrast = lookOf('look-contrast');
    const wide = changed(contrast, 'en', (v) => ({ rows: v.rows.map((row) => ({ ...row, logo: { ...row.logo!, right: row.logo!.right + 56 } })) }));
    expect(lookFailures(contrast, wide, 'ltr')[0]).toMatch(/^9 of 9 rows wrong: row 0's logo box is 128 px wide, expected 72/);
    const short = changed(contrast, 'en', (v) => ({ rows: v.rows.map((row) => ({ ...row, logo: { ...row.logo!, bottom: row.logo!.bottom - 36 } })) }));
    expect(lookFailures(contrast, short, 'ltr')[0]).toMatch(/^9 of 9 rows wrong: row 0's logo box is 36 px tall, expected 72/);
    // In Arabic the box sits left of the number: drawn on its right instead, it is out of order.
    const mirrored = changed(contrast, 'ar', (v) => ({ rows: v.rows.map((row) => ({ ...row, logo: { ...row.logo!, left: row.number!.right + 8, right: row.number!.right + 80 } })) }));
    expect(lookFailures(contrast, mirrored, 'rtl')[0]).toMatch(/^9 of 9 rows wrong: row 0's logo box is not between the number and the name \(from the right\)/);
    const bare = changed(contrast, 'en', (v) => ({ rows: v.rows.map((row) => ({ ...row, logoGround: 'rgba(0, 0, 0, 0)' })) }));
    expect(lookFailures(contrast, bare, 'ltr')[0]).toMatch(new RegExp(`^9 of 9 rows wrong: row 0's logo box is on rgba\\(0, 0, 0, 0\\), expected the plate ${rgbOf(PLATES.contrast).replace(/[()]/g, '\\$&')}`));
    const none = changed(contrast, 'en', (v) => ({ rows: v.rows.map((row) => ({ ...row, logo: null, logoGround: null })) }));
    expect(lookFailures(contrast, none, 'ltr')[0]).toMatch(/^9 of 9 rows wrong: row 0 draws no logo box/);
    const black = lookOf('look-black');
    const extra = changed(black, 'en', (v) => ({ rows: v.rows.map((row) => ({ ...row, logo: row.number })) }));
    expect(lookFailures(black, extra, 'ltr')[0]).toMatch(/^7 of 7 rows wrong: row 0 draws a logo box, expected none/);
  });

  it("checks the grid's tiles: 4 columns from the zone's inline start, 5 rows, each 264 x 148", () => {
    const dark = lookOf('look-dark');
    expect(lookFailures(dark, changed(dark, 'en', () => ({ columns: 2 })), 'ltr')).toEqual(['the grid has 2 columns, expected 4']);
    expect(lookFailures(dark, changed(dark, 'en', (v) => ({ tiles: v.tiles.slice(0, 8) })), 'ltr')).toEqual([
      'the grid draws tiles 0, 1, 2, 3, 4, 5, 6, 7, expected 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19',
    ]);
    // Arabic's tiles drawn left to right: the first one at the zone's left, not its right.
    const ltrInAr = changed(dark, 'ar', (v) => ({ tiles: drawnLook(dark, 'en').tiles.map((t) => ({ ...t, box: { ...t.box, left: t.box.left - 472, right: t.box.right - 472 } })), zone: v.zone }));
    expect(lookFailures(dark, ltrInAr, 'rtl')[0]).toMatch(/^20 of 20 tiles wrong: tile 0 starts 992 px from the zone's inline start, expected 0/);
    const small = changed(dark, 'en', (v) => ({ tiles: v.tiles.map((t) => ({ ...t, box: { ...t.box, bottom: t.box.bottom - 30 } })) }));
    expect(lookFailures(dark, small, 'ltr')[0]).toMatch(/^20 of 20 tiles wrong: tile 0 is 264 x 118, expected 264 x 148/);
    const stacked = changed(dark, 'en', (v) => ({ tiles: v.tiles.map((t) => ({ ...t, box: { ...t.box, top: v.tiles[0]!.box.top, bottom: v.tiles[0]!.box.bottom } })) }));
    expect(lookFailures(dark, stacked, 'ltr')[0]).toMatch(/^16 of 20 tiles wrong: tile 4 is 0 px below the first tile, expected 172/);
    expect(lookFailures(dark, drawnLook(lookOf('look-light'), 'en'), 'ltr')).toContain('the channels are a list, expected the grid');
  });
});

/** A profile store that answers asynchronously, as IndexedDB does: its record, and what was put back. */
function fakeStore(record: unknown) {
  const stored: { value: unknown; closed: boolean } = { value: record, closed: false };
  const later = (fn: () => void): void => {
    setTimeout(fn, 0);
  };
  const indexedDB = {
    open(_name: string) {
      const open: Record<string, unknown> = {};
      later(() => {
        open['result'] = {
          transaction(_store: string, _mode: string) {
            let aborted = false;
            let put: unknown;
            const tx: Record<string, unknown> = { error: null };
            tx['abort'] = () => {
              aborted = true;
              later(() => (tx['onabort'] as (() => void) | undefined)?.());
            };
            tx['objectStore'] = () => ({
              get(_key: string) {
                const req: Record<string, unknown> = {};
                later(() => {
                  req['result'] = structuredClone(stored.value);
                  (req['onsuccess'] as () => void)();
                  later(() => {
                    if (aborted) return;
                    if (put !== undefined) stored.value = put;
                    (tx['oncomplete'] as () => void)();
                  });
                });
                return req;
              },
              put(value: unknown) {
                put = structuredClone(value);
              },
            });
            return tx;
          },
          close() {
            stored.closed = true;
          },
        };
        (open['onsuccess'] as () => void)();
      });
      return open;
    },
  };
  return { indexedDB, stored };
}

async function seed(record: unknown, options: Record<string, string>): Promise<{ result: unknown; stored: { value: unknown; closed: boolean } }> {
  const { indexedDB, stored } = fakeStore(record);
  const window: Record<string, unknown> = {};
  expect(JSON.parse(runInNewContext(seedExpression(options, DB), { window, indexedDB, JSON, String }) as string)).toBe('writing');
  const read = (): unknown => JSON.parse(runInNewContext(SEED_RESULT, { window, JSON }) as string);
  for (let wait = 0; wait < 100 && read() === 'writing'; wait += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  // The transaction ends after the answer: let an abort or a late put land before reading the store.
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { result: read(), stored };
}

describe('seedExpression', () => {
  it("writes the look's options as player.options, keeping the rest of the player's document and the profile", async () => {
    const options = { ...lookOf('look-light').options };
    const record = { id: 'current', doc: { sources: [{ id: 's1' }], player: { last: { id: 7 }, options: { clock: 'on' } } } };
    const { result, stored } = await seed(record, options);
    expect(result).toBe('ok');
    expect(stored.value).toEqual({ id: 'current', doc: { sources: [{ id: 's1' }], player: { last: { id: 7 }, options } } });
    expect(stored.closed).toBe(true);
  });

  it("makes the player's document when the profile has none", async () => {
    const options = { ...lookOf('look-dark').options };
    const { result, stored } = await seed({ id: 'current', doc: { sources: [] } }, options);
    expect(result).toBe('ok');
    expect(stored.value).toEqual({ id: 'current', doc: { sources: [], player: { options } } });
  });

  it('says so when there is no profile to write into, and writes nothing', async () => {
    const { result, stored } = await seed(undefined, { preview: 'off' });
    expect(result).toBe('error: no profile');
    expect(stored.value).toBeUndefined();
  });

  it('reads "none" before any seed ran', () => {
    expect(JSON.parse(runInNewContext(SEED_RESULT, { window: {}, JSON }) as string)).toBe('none');
  });
});
