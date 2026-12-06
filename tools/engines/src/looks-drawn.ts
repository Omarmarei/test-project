/**
 * Test support (looks.test.ts, onboarding.test.ts): the live screen's look as the app draws it
 * for each of step 82f's looks, box by box, in either direction: the theme's marks and colours,
 * and the list's rows (with their logo boxes) or the grid's tiles where they go. The checks pass
 * on it, and a test breaks one thing to see them fail.
 */
import { SAFE_AREA } from './gallery';
import type { LiveLanguage } from './live';
import type { Look, LookBox, LookRow, LookView, Theme } from './looks';
import { GRID_LOOK, THEME_COLOURS, rgbOf } from './looks';

/** Each theme's `--color-plate` (tokens.css). */
export const PLATES: Record<Theme, string> = { dark: '#1d2733', light: '#1d2733', contrast: '#1a1a1a', black: '#151b22' };

/** The channels' zone with the preview off: after the 440 px rail and its 32 px gap, to the safe area's inline end, under the header. */
const ZONE_FROM = 472;
const ZONE_TOP = 188;

export function drawnLook(look: Look, language: LiveLanguage): LookView {
  const rtl = language === 'ar';
  const zone: LookBox = rtl
    ? { left: SAFE_AREA.left, right: SAFE_AREA.right - ZONE_FROM, top: ZONE_TOP, bottom: SAFE_AREA.bottom }
    : { left: SAFE_AREA.left + ZONE_FROM, right: SAFE_AREA.right, top: ZONE_TOP, bottom: SAFE_AREA.bottom };
  /** `width` px at `from` px from the zone's inline start, from `top` to `bottom`. */
  const placed = (from: number, width: number, top: number, bottom: number): LookBox =>
    rtl ? { left: zone.right - from - width, right: zone.right - from, top, bottom } : { left: zone.left + from, right: zone.left + from + width, top, bottom };
  const rows: LookRow[] = [];
  const tiles: Array<{ i: number; box: LookBox }> = [];
  const shape = look.rows;
  if (shape !== null) {
    for (let i = 0; i < shape.rows; i += 1) {
      const top = ZONE_TOP + i * (shape.height + shape.gap);
      const bottom = top + shape.height;
      const logo = look.logo === null ? null : placed(100, look.logo, top + 8, bottom - 8);
      rows.push({
        i,
        box: placed(0, zone.right - zone.left, top, bottom),
        number: placed(16, 72, top + 12, bottom - 12),
        name: placed(look.logo === null ? 100 : 112 + look.logo, 300, top + 12, bottom - 12),
        logo,
        logoGround: logo === null ? null : rgbOf(PLATES[look.theme]),
      });
    }
  } else {
    for (let i = 0; i < GRID_LOOK.columns * GRID_LOOK.rows; i += 1) {
      const top = ZONE_TOP + Math.floor(i / GRID_LOOK.columns) * (GRID_LOOK.height + GRID_LOOK.gap);
      tiles.push({ i, box: placed((i % GRID_LOOK.columns) * (GRID_LOOK.width + GRID_LOOK.gap), GRID_LOOK.width, top, top + GRID_LOOK.height) });
    }
  }
  const colours = THEME_COLOURS[look.theme];
  return {
    theme: look.theme === 'dark' ? null : look.theme,
    largeText: look.largeText ? 'on' : null,
    bg: colours.bg,
    text: colours.text,
    surface: colours.surface,
    plate: PLATES[look.theme],
    grid: shape === null,
    columns: shape === null ? GRID_LOOK.columns : 1,
    zone,
    rows,
    tiles,
  };
}
