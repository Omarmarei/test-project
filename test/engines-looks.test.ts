// RELAY step 82f: the old-engine harness checks step 82's looks (the themes, the list's density,
// the channels' logos, the grid view and the compact guide) with its own constants and ES5 probe
// (tools/* may not import the app, @lablo/ui or @lablo/data). This keeps them equal to tokens.css,
// to the app's sizes and stored option words, and to the e2e tests'.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GUIDE_COMPACT_SPAN as APP_COMPACT_SPAN, GUIDE_COMPACT_VISIBLE } from '../apps/tv/src/guide/guide-state';
import { CHANNEL_VIEWS, DENSITIES, LOGO_SIZES, THEMES as APP_THEMES } from '../apps/tv/src/player/appearance';
import type { ChannelView, Density, Logos, Theme as AppTheme } from '../apps/tv/src/player/appearance';
import { createPlayerMemory } from '../apps/tv/src/player/player-memory';
import { GRID_COLUMNS, GRID_GAP, GRID_ROWS, LIVE, channelRows } from '../apps/tv/src/live/live-state';
import type { ProfileEdit } from '../packages/data/src/profile';
// The index the app's `@lablo/ui` resolves to (the root has no `@lablo/ui` dependency).
import { GUIDE_COMPACT as APP_COMPACT, LARGE_TEXT_ROWS, LAYOUT, guideWidth, setRowScale, shownRowSize, shownRows } from '../packages/ui/src/index';
import { GUIDE_COMPACT, GUIDE_COMPACT_ROWS, GUIDE_COMPACT_SPAN, guideWidth as harnessWidth } from '../tools/engines/src/guide';
import type { Look, RowShape } from '../tools/engines/src/looks';
import { COMPACT_LARGE_ROWS, GRID_LOOK, LOGO_INSET, LOGO_WIDTH, LOOKS, LOOK_VIEW_FUNCTION, NORMAL_LARGE_ROWS, NORMAL_ROWS, THEMES, THEME_COLOURS, rgbOf } from '../tools/engines/src/looks';
import { PLATES } from '../tools/engines/src/looks-drawn';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

/** A CSS file's rule bodies by selector (comments out; a selector list stays one key). */
function rules(css: string): Map<string, string> {
  const out = new Map<string, string>();
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.set(m[1]!.trim(), m[2]!);
  return out;
}

/** A declaration's value in a rule body (undefined: not declared there). */
function declared(body: string | undefined, property: string): string | undefined {
  if (body === undefined) return undefined;
  const escaped = property.replace(/[-]/g, '\\-');
  return new RegExp(`(?:^|;|\\s)${escaped}\\s*:\\s*([^;]+);`).exec(body)?.[1]?.trim();
}

const TOKENS = rules(read('packages/ui/src/styles/tokens.css'));
const themeBlock = (theme: AppTheme): string | undefined => (theme === 'dark' ? undefined : TOKENS.get(`html[data-theme='${theme}']:not([data-player='on'])`));
/** A token as the theme has it: its own block's, else `:root`'s. */
const token = (theme: AppTheme, name: string): string => declared(themeBlock(theme), name) ?? declared(TOKENS.get(':root'), name)!;

describe("the looks' colours of the old-engine harness (RELAY step 82f)", () => {
  it('has every theme the app has, in its order, and one look each', () => {
    expect(THEMES).toEqual(APP_THEMES);
    expect(LOOKS.map((look) => look.theme)).toEqual([...APP_THEMES]);
    for (const theme of APP_THEMES) if (theme !== 'dark') expect(themeBlock(theme), theme).toBeDefined();
  });

  it("expects each theme's background, text and surface as tokens.css gives them, and its plate", () => {
    for (const theme of APP_THEMES) {
      const want = { bg: rgbOf(token(theme, '--color-bg')), text: rgbOf(token(theme, '--color-text')), surface: token(theme, '--color-surface') };
      expect(THEME_COLOURS[theme], theme).toEqual(want);
      expect(PLATES[theme], theme).toBe(token(theme, '--color-plate'));
    }
    // The themes' e2e checks the same colours on today's Chromium.
    const spec = read('e2e/themes.spec.ts');
    for (const theme of APP_THEMES) {
      const c = THEME_COLOURS[theme];
      expect(spec, theme).toContain(`  ${theme}: { bg: '${c.bg}', text: '${c.text}', surface: '${c.surface}' },`);
    }
  });
});

/** The edits a fresh player memory writes for a look's settings, as the profile then keeps them. */
function storedOptions(set: (memory: ReturnType<typeof createPlayerMemory>) => void): Record<string, string> {
  const edits: ProfileEdit[] = [];
  const memory = createPlayerMemory({ edit: (edit) => (edits.push(edit), Promise.resolve(true)), now: () => 1000 });
  memory.load({ doc: { v: 3, sources: [] }, newer: false, migratedFrom: null });
  set(memory);
  const options: Record<string, string> = {};
  for (const edit of edits) {
    if (edit.kind !== 'player' || edit.change.field !== 'option') continue;
    if (edit.change.value === null) delete options[edit.change.name];
    else options[edit.change.name] = edit.change.value;
  }
  return options;
}

interface LookSettings {
  readonly theme: AppTheme;
  readonly largeText: boolean;
  readonly density: Density;
  readonly logos: Logos;
  readonly view: ChannelView;
  readonly guideDensity: Density;
}

/** What each look means in the app's words (the option words checked against the app's lists). */
const SETTINGS: Record<Look['id'], LookSettings> = {
  'look-dark': { theme: 'dark', largeText: true, density: 'normal', logos: 'off', view: 'grid', guideDensity: 'normal' },
  'look-light': { theme: 'light', largeText: true, density: 'compact', logos: 'large', view: 'list', guideDensity: 'normal' },
  'look-contrast': { theme: 'contrast', largeText: false, density: 'normal', logos: 'small', view: 'list', guideDensity: 'normal' },
  'look-black': { theme: 'black', largeText: true, density: 'normal', logos: 'off', view: 'list', guideDensity: 'compact' },
};

describe("the looks' seeds of the old-engine harness (RELAY step 82f)", () => {
  it("seeds player.options as the app's own settings write them, the preview off", () => {
    for (const look of LOOKS) {
      const s = SETTINGS[look.id];
      expect(APP_THEMES).toContain(s.theme);
      expect(DENSITIES).toContain(s.density);
      expect(DENSITIES).toContain(s.guideDensity);
      expect(LOGO_SIZES).toContain(s.logos);
      expect(CHANNEL_VIEWS).toContain(s.view);
      const written = storedOptions((memory) => {
        memory.setPreview(false);
        memory.setLargeText(s.largeText);
        memory.setTheme(s.theme);
        memory.setDensity(s.density);
        memory.setLogos(s.logos);
        memory.setView(s.view);
        memory.setGuideDensity(s.guideDensity);
      });
      expect(look.options, look.id).toEqual(written);
      expect(look.theme).toBe(s.theme);
      expect(look.largeText).toBe(s.largeText);
    }
  });

  it('reads back as the look at the start (player-memory `load`)', () => {
    for (const look of LOOKS) {
      const memory = createPlayerMemory({ edit: () => Promise.resolve(true), now: () => 1000 });
      memory.load({ doc: { v: 3, sources: [], player: { options: { ...look.options } } }, newer: false, migratedFrom: null });
      const s = SETTINGS[look.id];
      expect(
        { theme: memory.theme(), largeText: memory.largeText(), density: memory.density(), logos: memory.logos(), view: memory.view(), guideDensity: memory.guideDensity(), preview: memory.preview() },
        look.id,
      ).toEqual({ ...s, preview: false });
    }
  });
});

describe("the looks' rows, logos and tiles of the old-engine harness (RELAY step 82f)", () => {
  afterEach(() => setRowScale(1));

  /** The live list's rows from the top as the app draws them (live-state `channelRows`, VirtualList's `shownRows`). */
  function appRows(density: Density, largeText: boolean): RowShape {
    setRowScale(largeText ? LARGE_TEXT_ROWS : 1);
    const { visible, size, gap } = channelRows(density);
    return { rows: shownRows(visible), height: shownRowSize(visible, size, gap), gap };
  }

  it("expects the list's rows the app lays out for each density and text size", () => {
    expect(NORMAL_ROWS).toEqual(appRows('normal', false));
    expect(NORMAL_LARGE_ROWS).toEqual(appRows('normal', true));
    expect(COMPACT_LARGE_ROWS).toEqual(appRows('compact', true));
    for (const look of LOOKS) {
      const s = SETTINGS[look.id];
      if (s.view === 'grid') expect(look.rows, look.id).toBeNull();
      else expect(look.rows, look.id).toEqual(appRows(s.density, s.largeText));
    }
  });

  it("expects the logo boxes ListRow.css and live.css draw: their widths, and their row's height less the ring's and 8 px", () => {
    const row = rules(read('packages/ui/src/components/ListRow.css'));
    const live = rules(read('apps/tv/src/live/live.css'));
    expect(declared(row.get('.z-row__logo--small'), 'width')).toBe(`${LOGO_WIDTH.small}px`);
    expect(declared(row.get('.z-row__logo--large'), 'width')).toBe(`${LOGO_WIDTH.large}px`);
    expect(declared(live.get('.live__channels--compact .z-row__logo--small'), 'width')).toBe(`${LOGO_WIDTH.compactSmall}px`);
    expect(declared(live.get('.live__channels--compact .z-row__logo--large'), 'width')).toBe(`${LOGO_WIDTH.compactLarge}px`);
    // The box is `calc(100% - 8px)` of the row's inside, the focus ring's border on both edges.
    expect(declared(row.get('.z-row__logo'), 'height')).toBe('calc(100% - 8px)');
    expect(declared(row.get('.z-row__logo'), 'background')).toBe('var(--color-plate)');
    expect(declared(row.get('.z-row'), 'border')).toBe('var(--focus-ring) solid transparent');
    expect(LOGO_INSET).toBe(2 * Number.parseInt(token('dark', '--focus-ring'), 10) + 8);
    for (const look of LOOKS) {
      const s = SETTINGS[look.id];
      const want = s.view === 'grid' || s.logos === 'off' ? null : LOGO_WIDTH[s.density === 'compact' ? (s.logos === 'small' ? 'compactSmall' : 'compactLarge') : s.logos];
      expect(look.logo, look.id).toBe(want);
    }
  });

  it('expects the grid view live-state lays out with the preview off', () => {
    expect(GRID_LOOK).toEqual({ columns: GRID_COLUMNS, rows: GRID_ROWS, width: LAYOUT.tileWidth, height: LAYOUT.tileHeight, gap: GRID_GAP });
    // looks-drawn.ts's zone starts after the rail and its gap.
    expect(read('tools/engines/src/looks-drawn.ts')).toContain(`const ZONE_FROM = ${LIVE.railWidth + LIVE.columnGap};`);
  });

  it('expects the compact guide packages/ui and guide-state draw', () => {
    expect(GUIDE_COMPACT).toEqual(APP_COMPACT);
    expect(GUIDE_COMPACT_SPAN).toBe(APP_COMPACT_SPAN);
    expect(GUIDE_COMPACT_ROWS).toBe(GUIDE_COMPACT_VISIBLE);
    for (const span of [60, 120, GUIDE_COMPACT_SPAN]) expect(harnessWidth(span, GUIDE_COMPACT)).toBe(guideWidth(span, APP_COMPACT));
    expect(LOOKS.filter((look) => look.guide).map((look) => SETTINGS[look.id].guideDensity)).toEqual(['compact']);
  });
});

describe("the looks' probe of the old-engine harness (RELAY step 82f)", () => {
  it('reads the marks and class names the app sets', () => {
    const probe = LOOK_VIEW_FUNCTION;
    const appearance = read('apps/tv/src/player/appearance.ts');
    for (const mark of ["root.setAttribute('data-large-text', 'on');", "root.setAttribute('data-theme', value);"]) expect(appearance, mark).toContain(mark);
    expect(probe).toContain("root.getAttribute('data-theme')");
    expect(probe).toContain("root.getAttribute('data-large-text')");
    // The channels' zone: the list or the grid, both with the test id.
    const live = read('apps/tv/src/live/LiveApp.tsx');
    expect(live.match(/testId="channels"/g)).toHaveLength(2);
    expect(probe).toContain(`live.querySelector('[data-testid="channels"]')`);
    const grid = read('packages/ui/src/components/VirtualGrid.tsx');
    for (const mark of ['class="z-vgrid__item" data-index={i}', 'class={`z-vgrid${', 'data-columns={columns}']) expect(grid, mark).toContain(mark);
    for (const mark of ["' z-vgrid '", "'data-columns'", "'.z-vgrid__item'"]) expect(probe, mark).toContain(mark);
    expect(read('packages/ui/src/components/VirtualList.tsx')).toContain('class="z-vlist__item" data-index={i}');
    expect(probe).toContain("'.z-vlist__item'");
    const row = read('packages/ui/src/components/ListRow.tsx');
    for (const mark of ["focusClass('z-row', state)", 'class="z-row__number"', 'class="z-row__name"', 'class={`z-row__logo z-row__logo--${logo.size}`}']) expect(row, mark).toContain(mark);
    for (const mark of ["'.z-row'", "'.z-row__number'", "'.z-row__name'", "'.z-row__logo'"]) expect(probe, mark).toContain(mark);
  });
});
