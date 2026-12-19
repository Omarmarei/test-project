import { signal } from '@preact/signals';

/**
 * A touch screen's text size and safe areas (RELAY step 102e3). Every size the kit's text sets is
 * in `rem`, so one number on the page's root scales it all: the system's font size (Android's
 * `fontScale`, which the shell hands over: the WebView's own text zoom stays at 100 so the TV
 * layout never scales) times "Larger text". Lists size their rows from it (`remPx`), so the rows
 * a zone counts are the rows drawn. The safe areas are the shell's insets as CSS variables
 * (`--tk-safe-*`): `env(safe-area-inset-*)` is Chromium 69+, and the WebView of an older phone
 * has none.
 */

/** The root text size at the system's default font size, in CSS px (Android's 16 sp body). */
export const TOUCH_ROOT_PX = 16;
/** "Larger text" on a touch screen: a quarter bigger, as on the TV (`LARGE_TEXT_ROWS`). */
export const TOUCH_LARGE_TEXT = 1.25;
/** Android's font scales: from 0.85 ("Small") to 2 (the largest, Android 14). */
export const FONT_SCALE_MIN = 0.85;
export const FONT_SCALE_MAX = 2;

/** The screen's edges the system draws over (status bar, cut-out, gesture bar), in CSS px, by physical side. */
export interface SafeInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export interface TouchMetrics {
  /** The system's font scale (1 by default). */
  readonly fontScale: number;
  /** The profile's "Larger text". */
  readonly largeText: boolean;
  readonly insets: SafeInsets;
}

/** The root's text size in px: the system's font scale (kept in Android's range) times "Larger text". */
export function touchRootPx(fontScale: number, largeText: boolean): number {
  const scale = fontScale > 0 && fontScale < Infinity ? Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, fontScale)) : 1;
  return Math.round(TOUCH_ROOT_PX * scale * (largeText ? TOUCH_LARGE_TEXT : 1) * 100) / 100;
}

/** An inset as CSS: whole px, never negative. */
function insetPx(value: number): string {
  return `${value > 0 && value < Infinity ? Math.round(value) : 0}px`;
}

/** The properties the page's root takes: its text size and the four `--tk-safe-*` variables. */
export function touchRootStyle(metrics: TouchMetrics): ReadonlyArray<readonly [string, string]> {
  const { insets } = metrics;
  return [
    ['font-size', `${touchRootPx(metrics.fontScale, metrics.largeText)}px`],
    ['--tk-safe-top', insetPx(insets.top)],
    ['--tk-safe-right', insetPx(insets.right)],
    ['--tk-safe-bottom', insetPx(insets.bottom)],
    ['--tk-safe-left', insetPx(insets.left)],
  ];
}

/** The root's text size in px, as last applied: lists read it to size their rows. */
export const touchRoot = signal(TOUCH_ROOT_PX);

/** Something with a style to set: the page's `<html>`. */
export interface StyleTarget {
  readonly style: { setProperty(name: string, value: string): void };
}

/**
 * Applies `metrics` to the page's root (`document.documentElement`): at the start, and again when
 * the shell reports a change (the phone turned, the font size changed) or "Larger text" changes.
 */
export function applyTouchMetrics(root: StyleTarget, metrics: TouchMetrics): void {
  for (const [name, value] of touchRootStyle(metrics)) root.style.setProperty(name, value);
  touchRoot.value = touchRootPx(metrics.fontScale, metrics.largeText);
}

/** `rem` in whole px at a root of `rootPx`, and never under `min`. */
export function remPx(rem: number, rootPx: number, min = 0): number {
  return Math.max(min, Math.round(rem * rootPx));
}

/** The rows of `rowPx` a box `boxPx` tall holds whole: a zone's `visible` (at least one). */
export function fitRows(boxPx: number, rowPx: number): number {
  if (!(rowPx > 0) || !(boxPx > 0)) return 1;
  return Math.max(1, Math.floor(boxPx / rowPx));
}
