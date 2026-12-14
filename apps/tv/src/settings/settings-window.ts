import type { ListWindow } from '@lablo/ui';
import { SCREEN, fits, listWindow, shownRowSize, shownRows } from '@lablo/ui';
import type { SettingsItem } from './settings-items';
import { settingsHeading } from './settings-items';

/**
 * The settings pages' rows: their size and how many are in view (step 38c1's settings list; step
 * 39d's "Player" page, whose eighth row made it scroll too). Its own module so that the "Player"
 * page needs nothing from `settings-state.ts`, which builds it.
 */

/** A settings row's height and the gap between rows (settings.css uses the same numbers). */
export const SETTINGS_ROW = { height: 120, gap: 8 } as const;

/** The rows in view: the safe area less the header (56 px and a 24 px gap). */
export const SETTINGS_VISIBLE = fits(SCREEN.height - 2 * SCREEN.safeY - 56 - 24, SETTINGS_ROW.height, SETTINGS_ROW.gap);

/**
 * A settings page's rows as drawn (step 58a): with larger text, fewer and taller (`shownRows`,
 * as the focus engine scrolls them), from the focus engine's `top`, kept on the focused row
 * `at`. `height` is each row's, for `--settings-row` (settings.css).
 */
export function settingsWindow(top: number, count: number, at?: number, visible = SETTINGS_VISIBLE): ListWindow & { readonly height: number } {
  const { from, to } = listWindow(top, count, shownRows(visible), at);
  return { from, to, height: shownRowSize(visible, SETTINGS_ROW.height, SETTINGS_ROW.gap) };
}

/** A section's heading above its rows (step 96d, G1; settings.css `.settings__section`): 40 px, the rows' 8 px gap above it. */
export const SETTINGS_HEADING = 40;

/**
 * The settings list's rows in view with its section headings (step 96d, G1): the most rows, up to
 * `SETTINGS_VISIBLE`, such that every window of them and its headings (`settingsHeading`) fits
 * the box of `SETTINGS_VISIBLE` plain rows. The focus engine scrolls by it, so the rows it
 * scrolls through are the rows drawn; with larger text it shows fewer of the same box's rows.
 */
export function settingsVisible(list: readonly SettingsItem[]): number {
  const pitch = SETTINGS_ROW.height + SETTINGS_ROW.gap;
  const box = SETTINGS_VISIBLE * pitch - SETTINGS_ROW.gap;
  for (let n = SETTINGS_VISIBLE; n > 1; n -= 1) {
    let fit = true;
    for (let from = 0; fit && (from === 0 || from + n <= list.length); from += 1) {
      let headings = 0;
      for (let i = from; i < from + n && i < list.length; i += 1) if (settingsHeading(list, i, from) !== null) headings += 1;
      fit = n * pitch - SETTINGS_ROW.gap + headings * SETTINGS_HEADING <= box;
    }
    if (fit) return n;
  }
  return 1;
}
