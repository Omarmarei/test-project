import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import { LARGE_TEXT_ROWS, setRowScale } from '@lablo/ui';

/**
 * How text looks (RELAY step 43, Omar's answers): "Larger text" (ONE on/off row, about +25% on
 * every text size, tokens.css `html[data-large-text='on']`) and the captions' background and
 * colour (Settings › "Player"). The profile keeps them (`player-memory.ts`, `player.options`);
 * main reads them at the start (`set`) and Settings changes them through main. Plain signals, so
 * the subtitle overlay draws again at once. Main-safe: no regex, `trim`, `.sort(` or spread.
 */

/** The box behind a caption: today's scrim first (the default), none, or a solid black. */
export type CaptionBackground = 'dark' | 'none' | 'solid';
export const CAPTION_BACKGROUNDS: readonly CaptionBackground[] = ['dark', 'none', 'solid'];
export const DEFAULT_CAPTION_BACKGROUND: CaptionBackground = 'dark';

/** The caption's text colour: white (the default), then three that read on a dark box. */
export type CaptionColor = 'white' | 'yellow' | 'cyan' | 'green';
export const CAPTION_COLORS: readonly CaptionColor[] = ['white', 'yellow', 'cyan', 'green'];
export const DEFAULT_CAPTION_COLOR: CaptionColor = 'white';

/**
 * The app's colours (RELAY step 82a2): dark (the default, tokens.css `:root`), then the themes
 * `<html data-theme>` names (tokens.css; the player stays dark in each). Each TV's own, like
 * Larger text: `player.options.theme`.
 */
export type Theme = 'dark' | 'light' | 'contrast' | 'black';
export const THEMES: readonly Theme[] = ['dark', 'light', 'contrast', 'black'];
export const DEFAULT_THEME: Theme = 'dark';

/** A stored word as a theme (anything unknown is the default). */
export function asTheme(value: unknown): Theme {
  return THEMES.indexOf(value as Theme) !== -1 ? (value as Theme) : DEFAULT_THEME;
}

/**
 * The live channel list's density (RELAY step 82c2): two-line rows (the default), or one line per
 * channel, more of them in view (live-state.ts `COMPACT_ROW`). Each TV's own: `player.options.density`.
 */
export type Density = 'normal' | 'compact';
export const DENSITIES: readonly Density[] = ['normal', 'compact'];
export const DEFAULT_DENSITY: Density = 'normal';

/** A stored word as a density (anything unknown is the default). */
export function asDensity(value: unknown): Density {
  return value === 'compact' ? 'compact' : DEFAULT_DENSITY;
}

/**
 * Channel logos in the live list's rows (RELAY step 82c3): none (the default), or a box at the
 * row's start, 72 px wide (small) or 128 px (large). Each TV's own: `player.options.logos`.
 */
export type Logos = 'off' | 'small' | 'large';
export const LOGO_SIZES: readonly Logos[] = ['off', 'small', 'large'];
export const DEFAULT_LOGOS: Logos = 'off';

/** A stored word as a logo size (anything unknown is the default). */
export function asLogos(value: unknown): Logos {
  return value === 'small' || value === 'large' ? value : DEFAULT_LOGOS;
}

/**
 * How the live screen shows its channels (RELAY step 82d): the list (the default), or a grid of
 * tiles, each the channel's logo above its name. Each TV's own: `player.options.view`.
 */
export type ChannelView = 'list' | 'grid';
export const CHANNEL_VIEWS: readonly ChannelView[] = ['list', 'grid'];
export const DEFAULT_VIEW: ChannelView = 'list';

/** A stored word as a channel view (anything unknown is the default). */
export function asView(value: unknown): ChannelView {
  return value === 'grid' ? 'grid' : DEFAULT_VIEW;
}

/** A stored word as a background (anything unknown is the default). */
export function asCaptionBackground(value: unknown): CaptionBackground {
  return CAPTION_BACKGROUNDS.indexOf(value as CaptionBackground) !== -1 ? (value as CaptionBackground) : DEFAULT_CAPTION_BACKGROUND;
}

/** A stored word as a colour (anything unknown is the default). */
export function asCaptionColor(value: unknown): CaptionColor {
  return CAPTION_COLORS.indexOf(value as CaptionColor) !== -1 ? (value as CaptionColor) : DEFAULT_CAPTION_COLOR;
}

export interface Appearance {
  readonly largeText: ReadonlySignal<boolean>;
  readonly captionBackground: ReadonlySignal<CaptionBackground>;
  readonly captionColor: ReadonlySignal<CaptionColor>;
  readonly theme: ReadonlySignal<Theme>;
  setLargeText(on: boolean): void;
  setCaptionBackground(value: CaptionBackground): void;
  setCaptionColor(value: CaptionColor): void;
  setTheme(value: Theme): void;
}

/**
 * The values and what to do when large text or the theme changes (main sets `data-large-text`
 * and `data-theme` on `<html>`).
 */
export function createAppearance(onLargeText: (on: boolean) => void, onTheme: (value: Theme) => void = () => undefined): Appearance {
  const largeText = signal(false);
  const captionBackground = signal<CaptionBackground>(DEFAULT_CAPTION_BACKGROUND);
  const captionColor = signal<CaptionColor>(DEFAULT_CAPTION_COLOR);
  const theme = signal<Theme>(DEFAULT_THEME);
  return {
    largeText,
    captionBackground,
    captionColor,
    theme,
    setTheme(value: Theme): void {
      theme.value = value;
      onTheme(value);
    },
    setLargeText(on: boolean): void {
      largeText.value = on;
      // Lists' rows grow with the text (step 58a): set before anything draws them again.
      setRowScale(on ? LARGE_TEXT_ROWS : 1);
      onLargeText(on);
    },
    setCaptionBackground(value: CaptionBackground): void {
      captionBackground.value = value;
    },
    setCaptionColor(value: CaptionColor): void {
      captionColor.value = value;
    },
  };
}

/** The app's own (main and the player read it; Settings changes it through main). */
export const appearance: Appearance = createAppearance(
  (on) => setLargeTextAttribute(document.documentElement, on),
  (value) => setThemeAttribute(document.documentElement, value),
);

/** `<html data-theme>`: the theme's word, absent for the dark theme (tokens.css `:root`). */
export function setThemeAttribute(root: Element, value: Theme): void {
  if (value === DEFAULT_THEME) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', value);
}

/** `<html data-large-text>`: `on` while large text is on, else absent. */
export function setLargeTextAttribute(root: Element, on: boolean): void {
  if (on) root.setAttribute('data-large-text', 'on');
  else root.removeAttribute('data-large-text');
}
