import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { Viewport } from '@lablo/ui';

/** A screen of `width` x `height` with the TV's 5% margins (1920x1080 gives `SCREEN`). */
function viewport(width: number, height: number): Viewport {
  return { width, height, safeX: Math.round(width * 0.05), safeY: Math.round(height * 0.05) };
}

/**
 * The desktop loop's stand-in for a touch screen's size (RELAY step 102d3; `pnpm dev` only: main.tsx
 * reads it behind `__PLATFORM__ === 'browser'`, so no TV build holds it). `?viewport=1200x1920` sizes
 * the screens' rows, columns and tiles for that screen (the CSS stays the TV's), and
 * `window.labloScreen(width, height)` gives a new one at run time, as a phone turning would.
 * `undefined` without the parameter: the TV's `SCREEN`.
 */
export function devScreen(search: string): ReadonlySignal<Viewport> | undefined {
  const found = /[?&]viewport=(\d+)x(\d+)/.exec(search);
  if (found === null) return undefined;
  const screen = signal(viewport(Number(found[1]), Number(found[2])));
  (window as { labloScreen?: (width: number, height: number) => void }).labloScreen = (width, height) => {
    screen.value = viewport(width, height);
  };
  return screen;
}
