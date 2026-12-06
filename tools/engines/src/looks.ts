/**
 * Step 82's looks on an old engine (RELAY step 82f): the four themes, the list's density, the
 * channels' logos, the grid view and the compact guide, each drawn by Chromium 68. The onboarding
 * walk (onboarding.ts `lookSteps`) ends with one relaunch a look: the profile's `player.options`
 * seeded from the blank page (`seedExpression`, as e2e's `restartWith` does from the gallery), then
 * the app started again on them. Seeds, not the Appearance rows' keys: the rows are e2e-tested on
 * today's Chromium, and what an old engine can break is the drawing (the themes' blocks, the rows'
 * and tiles' CSS) and the start's apply, both of which a seeded start runs. Every look turns the
 * preview off, so the page paints its own background (as e2e/themes.spec.ts) and no media is tried.
 *
 * - `LOOK_VIEW_FUNCTION`, plain ES5 for the walk's probe: the theme's marks on `<html>`, the
 *   page's colours, and the live screen's rows (with their logo boxes) or tiles, with their boxes.
 * - `lookFailures`: the colours of the look's theme, then the list's rows (their count, sizes and
 *   gaps; the logo boxes after the number, on `--color-plate`) or the grid's tiles where they go.
 *
 * The sizes, colours and option words are kept equal to the app's, tokens.css and the e2e tests'
 * by test/engines-looks.test.ts (tools/* may not import the app or @lablo/ui).
 */
import { list } from './gallery';

export type Theme = 'dark' | 'light' | 'contrast' | 'black';
export const THEMES: readonly Theme[] = ['dark', 'light', 'contrast', 'black'];

export interface Colours {
  readonly bg: string;
  readonly text: string;
  readonly surface: string;
}

/** Each theme's page background and text as drawn, and its `--color-surface` (tokens.css; e2e/themes.spec.ts `COLOURS`). */
export const THEME_COLOURS: Record<Theme, Colours> = {
  dark: { bg: 'rgb(11, 15, 20)', text: 'rgb(232, 238, 245)', surface: '#141b24' },
  light: { bg: 'rgb(233, 237, 242)', text: 'rgb(14, 22, 32)', surface: '#f7f9fb' },
  contrast: { bg: 'rgb(0, 0, 0)', text: 'rgb(255, 255, 255)', surface: '#0d0d0d' },
  black: { bg: 'rgb(0, 0, 0)', text: 'rgb(232, 238, 245)', surface: '#0a0d10' },
};

/** The list's rows in view from the top, each one's height and the gap between them (apps/tv live-state `channelRows`, packages/ui `shownRows`). */
export interface RowShape {
  readonly rows: number;
  readonly height: number;
  readonly gap: number;
}
/** Normal: 9 rows of 88 px; with Larger text 7 taller ones in the same box. */
export const NORMAL_ROWS: RowShape = { rows: 9, height: 88, gap: 8 };
export const NORMAL_LARGE_ROWS: RowShape = { rows: 7, height: 115, gap: 8 };
/** Compact (step 82c2) with Larger text: 12 rows of 66 px, 4 apart (15 of 52 px without). */
export const COMPACT_LARGE_ROWS: RowShape = { rows: 12, height: 66, gap: 4 };

/** A logo box's width (ListRow.css; live.css's Compact rows, step 82c3), and how much shorter than its row it is. */
export const LOGO_WIDTH = { small: 72, large: 128, compactSmall: 48, compactLarge: 88 } as const;
export const LOGO_INSET = 16;

/** The grid view with the preview off (apps/tv live-state `GRID_*`, step 82d): 4 columns, 5 rows of 264 x 148 tiles, 24 px apart. */
export const GRID_LOOK = { columns: 4, rows: 5, width: 264, height: 148, gap: 24 } as const;

export type LookId = 'look-dark' | 'look-light' | 'look-contrast' | 'look-black';

export interface Look {
  readonly id: LookId;
  readonly theme: Theme;
  /** What it shows, for the step's label. */
  readonly label: string;
  /** `player.options` as the profile keeps them (player-memory: an option at its default is absent). */
  readonly options: Readonly<Record<string, string>>;
  readonly largeText: boolean;
  /** The list's rows (null: the grid view's tiles). */
  readonly rows: RowShape | null;
  /** The rows' logo boxes' width (null: no box). */
  readonly logo: number | null;
  /** Then the guide, at "Guide density: Compact". */
  readonly guide: boolean;
}

/** One look a theme, the layouts spread over them; Larger text where it is tightest (Compact rows with Large logos). */
export const LOOKS: readonly Look[] = [
  {
    id: 'look-dark',
    theme: 'dark',
    label: 'Dark, Channel view Grid, Larger text',
    options: { preview: 'off', largeText: 'on', view: 'grid' },
    largeText: true,
    rows: null,
    logo: null,
    guide: false,
  },
  {
    id: 'look-light',
    theme: 'light',
    label: 'Light, List density Compact, Channel logos Large, Larger text',
    options: { preview: 'off', largeText: 'on', theme: 'light', density: 'compact', logos: 'large' },
    largeText: true,
    rows: COMPACT_LARGE_ROWS,
    logo: LOGO_WIDTH.compactLarge,
    guide: false,
  },
  {
    id: 'look-contrast',
    theme: 'contrast',
    label: 'High contrast, Channel logos Small',
    options: { preview: 'off', theme: 'contrast', logos: 'small' },
    largeText: false,
    rows: NORMAL_ROWS,
    logo: LOGO_WIDTH.small,
    guide: false,
  },
  {
    id: 'look-black',
    theme: 'black',
    label: 'Black, Guide density Compact, Larger text',
    options: { preview: 'off', largeText: 'on', theme: 'black', guideDensity: 'compact' },
    largeText: true,
    rows: NORMAL_LARGE_ROWS,
    logo: null,
    guide: true,
  },
];

export const lookOf = (id: LookId): Look => LOOKS.find((look) => look.id === id)!;

export interface LookBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A row of the channel list as drawn: its box, its number's, name's and logo box's, and the logo box's background. */
export interface LookRow {
  readonly i: number;
  readonly box: LookBox | null;
  readonly number: LookBox | null;
  readonly name: LookBox | null;
  readonly logo: LookBox | null;
  readonly logoGround: string | null;
}

/** The live screen's look as the walk's probe reads it (`LOOK_VIEW_FUNCTION`). */
export interface LookView {
  /** `<html data-theme>` and `<html data-large-text>` (null: absent). */
  readonly theme: string | null;
  readonly largeText: string | null;
  /** The body's background and text as drawn, and its `--color-surface` and `--color-plate`. */
  readonly bg: string;
  readonly text: string;
  readonly surface: string;
  readonly plate: string;
  /** The channels' zone: a grid (`z-vgrid`), its columns (`data-columns`) and box. */
  readonly grid: boolean;
  readonly columns: number;
  readonly zone: LookBox | null;
  readonly rows: readonly LookRow[];
  readonly tiles: ReadonlyArray<{ readonly i: number; readonly box: LookBox }>;
}

/** In-page helper (plain ES5, inside the walk's probe): `lookView(liveRoot)` reads a `LookView`, or null off the live screen. */
export const LOOK_VIEW_FUNCTION = `function lookView(live) {
    if (!live) return null;
    function box(el) {
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }
    function items(root, selector) {
      return root ? Array.prototype.slice.call(root.querySelectorAll(selector)) : [];
    }
    var root = document.documentElement;
    var body = getComputedStyle(document.body);
    var zone = live.querySelector('[data-testid="channels"]');
    return {
      theme: root.getAttribute('data-theme'),
      largeText: root.getAttribute('data-large-text'),
      bg: body.backgroundColor,
      text: body.color,
      surface: body.getPropertyValue('--color-surface').trim(),
      plate: getComputedStyle(root).getPropertyValue('--color-plate').trim(),
      grid: zone !== null && (' ' + zone.className + ' ').indexOf(' z-vgrid ') !== -1,
      columns: zone ? Number(zone.getAttribute('data-columns') || '1') : 0,
      zone: box(zone),
      rows: items(zone, '.z-vlist__item').map(function (item) {
        var logo = item.querySelector('.z-row__logo');
        return {
          i: Number(item.getAttribute('data-index')),
          box: box(item.querySelector('.z-row')),
          number: box(item.querySelector('.z-row__number')),
          name: box(item.querySelector('.z-row__name')),
          logo: box(logo),
          logoGround: logo ? getComputedStyle(logo).backgroundColor : null
        };
      }),
      tiles: items(zone, '.z-vgrid__item').map(function (item) {
        return { i: Number(item.getAttribute('data-index')), box: box(item) };
      })
    };
  }`;

/**
 * Writes `options` as the stored profile's `player.options` (the player document kept, or made),
 * from a page with no worker holding the profile (the blank page); `SEED_RESULT` then reads `ok`,
 * or what stopped it. Plain ES5.
 */
export function seedExpression(options: Readonly<Record<string, string>>, database: { readonly name: string; readonly profileStore: string; readonly profileKey: string }): string {
  return `(function () {
  window.__labloSeed = 'writing';
  var options = ${JSON.stringify(options)};
  var settled = false;
  function done(value) {
    if (settled) return;
    settled = true;
    window.__labloSeed = value;
  }
  function failed(error) { done('error: ' + String(error && error.name || error)); }
  var open = indexedDB.open('${database.name}');
  open.onerror = function () { failed(open.error); };
  open.onsuccess = function () {
    var db = open.result;
    try {
      var tx = db.transaction('${database.profileStore}', 'readwrite');
      var store = tx.objectStore('${database.profileStore}');
      var request = store.get('${database.profileKey}');
      request.onsuccess = function () {
        var record = request.result;
        if (!record || !record.doc) {
          done('error: no profile');
          tx.abort();
          return;
        }
        var player = record.doc.player;
        if (!player || typeof player !== 'object') {
          player = {};
          record.doc.player = player;
        }
        player.options = options;
        store.put(record);
      };
      tx.oncomplete = function () { db.close(); done('ok'); };
      tx.onabort = function () { db.close(); failed(tx.error || 'aborted'); };
      tx.onerror = function () { failed(tx.error); };
    } catch (error) {
      db.close();
      failed(error);
    }
  };
  return JSON.stringify('writing');
})()`;
}
export const SEED_RESULT = `JSON.stringify(window.__labloSeed || 'none')`;

const near = (got: number, want: number): boolean => Math.abs(got - want) < 0.5;
const px = (n: number): string => String(Math.round(n * 10) / 10);
const width = (b: LookBox): number => b.right - b.left;
const height = (b: LookBox): number => b.bottom - b.top;

/** `#rrggbb` as `getComputedStyle` draws it: `rgb(r, g, b)`. */
export function rgbOf(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (m === null) return hex;
  return `rgb(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)})`;
}

/** The theme's marks on `<html>` and the page's colours. */
export function colourFailures(look: Look, view: LookView): string[] {
  const failures: string[] = [];
  const theme = look.theme === 'dark' ? null : look.theme;
  if (view.theme !== theme) failures.push(`<html data-theme> is ${view.theme === null ? 'absent' : `"${view.theme}"`}, expected ${theme === null ? 'none (dark)' : `"${theme}"`}`);
  const large = look.largeText ? 'on' : null;
  if (view.largeText !== large) failures.push(`<html data-large-text> is ${view.largeText === null ? 'absent' : `"${view.largeText}"`}, expected ${large === null ? 'none' : `"${large}"`}`);
  const want = THEME_COLOURS[look.theme];
  if (view.bg !== want.bg) failures.push(`the page's background is ${view.bg}, expected ${look.theme}'s ${want.bg}`);
  if (view.text !== want.text) failures.push(`the page's text is ${view.text}, expected ${look.theme}'s ${want.text}`);
  if (view.surface !== want.surface) failures.push(`--color-surface is ${view.surface || 'unset'}, expected ${look.theme}'s ${want.surface}`);
  return failures;
}

/** The list's rows from the top: as many as the shape says, its height, its gap; each logo box after the number and before the name, on the plate. */
export function rowsFailures(view: LookView, shape: RowShape, logo: number | null, dir: string): string[] {
  if (view.grid) return ['the channels are a grid, expected the list'];
  const rtl = dir === 'rtl';
  const got = view.rows.map((row) => row.i);
  const want = Array.from({ length: shape.rows }, (_r, n) => n);
  if (got.join() !== want.join()) return [`the list draws rows ${got.join(', ') || 'none'}, expected ${want.join(', ')}`];
  const first = view.rows[0]!.box;
  const plate = rgbOf(view.plate);
  /** The `n`th row's problems, into `wrong`. */
  const check = (row: LookRow, n: number, wrong: string[]): void => {
    const at = `row ${row.i}`;
    if (row.box === null || first === null) {
      wrong.push(`${at} draws no row`);
      return;
    }
    if (!near(height(row.box), shape.height)) wrong.push(`${at} is ${px(height(row.box))} px tall, expected ${shape.height}`);
    const top = row.box.top - first.top;
    if (!near(top, n * (shape.height + shape.gap))) wrong.push(`${at} is ${px(top)} px below the first row, expected ${n * (shape.height + shape.gap)}`);
    if (logo === null) {
      if (row.logo !== null) wrong.push(`${at} draws a logo box, expected none`);
      return;
    }
    if (row.logo === null) {
      wrong.push(`${at} draws no logo box`);
      return;
    }
    const box = row.logo;
    if (!near(width(box), logo)) wrong.push(`${at}'s logo box is ${px(width(box))} px wide, expected ${logo}`);
    if (!near(height(box), shape.height - LOGO_INSET)) wrong.push(`${at}'s logo box is ${px(height(box))} px tall, expected ${shape.height - LOGO_INSET}`);
    if (box.top < row.box.top - 0.5 || box.bottom > row.box.bottom + 0.5) wrong.push(`${at}'s logo box is not inside its row`);
    if (row.number !== null && row.name !== null) {
      const ordered = rtl ? box.right <= row.number.left + 0.5 && box.left >= row.name.right - 0.5 : box.left >= row.number.right - 0.5 && box.right <= row.name.left + 0.5;
      if (!ordered) wrong.push(`${at}'s logo box is not between the number and the name (from the ${rtl ? 'right' : 'left'})`);
    }
    if (row.logoGround !== plate) wrong.push(`${at}'s logo box is on ${row.logoGround ?? 'nothing'}, expected the plate ${plate}`);
  };
  const problems: string[] = [];
  let rowsWrong = 0;
  view.rows.forEach((row, n) => {
    const wrong: string[] = [];
    check(row, n, wrong);
    if (wrong.length > 0) rowsWrong += 1;
    problems.push(...wrong);
  });
  return problems.length === 0 ? [] : [`${rowsWrong} of ${view.rows.length} rows wrong: ${list(problems)}`];
}

/** The grid's tiles in view: each one's size, its column from the zone's inline start and its row from the first tile's top. */
export function tileFailures(view: LookView, dir: string): string[] {
  const G = GRID_LOOK;
  if (!view.grid || view.zone === null) return ['the channels are a list, expected the grid'];
  const failures: string[] = [];
  if (view.columns !== G.columns) failures.push(`the grid has ${view.columns} columns, expected ${G.columns}`);
  const rtl = dir === 'rtl';
  const zone = view.zone;
  const count = G.columns * G.rows;
  const tiles = view.tiles.filter((tile) => tile.i < count);
  const got = tiles.map((tile) => tile.i);
  const want = Array.from({ length: count }, (_t, n) => n);
  if (got.join() !== want.join()) return [...failures, `the grid draws tiles ${got.join(', ') || 'none'}, expected ${want.join(', ')}`];
  const problems: string[] = [];
  let tilesWrong = 0;
  const top = tiles[0]!.box.top;
  for (const tile of tiles) {
    const at = `tile ${tile.i}`;
    const b = tile.box;
    const wrong: string[] = [];
    if (!near(width(b), G.width) || !near(height(b), G.height)) wrong.push(`${at} is ${px(width(b))} x ${px(height(b))}, expected ${G.width} x ${G.height}`);
    const column = tile.i % G.columns;
    const row = Math.floor(tile.i / G.columns);
    const from = rtl ? zone.right - b.right : b.left - zone.left;
    if (!near(from, column * (G.width + G.gap))) wrong.push(`${at} starts ${px(from)} px from the zone's inline start, expected ${column * (G.width + G.gap)}`);
    if (!near(b.top - top, row * (G.height + G.gap))) wrong.push(`${at} is ${px(b.top - top)} px below the first tile, expected ${row * (G.height + G.gap)}`);
    if (wrong.length > 0) tilesWrong += 1;
    problems.push(...wrong);
  }
  if (problems.length > 0) failures.push(`${tilesWrong} of ${count} tiles wrong: ${list(problems)}`);
  return failures;
}

/** Everything wrong with a look on the live screen: its colours, then its rows or its tiles. */
export function lookFailures(look: Look, view: LookView | null, dir: string): string[] {
  if (view === null) return ['the live screen is not drawn'];
  const failures = colourFailures(look, view);
  failures.push(...(look.rows === null ? tileFailures(view, dir) : rowsFailures(view, look.rows, look.logo, dir)));
  return failures;
}
