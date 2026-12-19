import type { PickedFile, ScreenMetrics, TouchScreen } from '@lablo/platform-api';
import { phoneScreen } from '@lablo/platform-api';

/**
 * The desktop loop's touch app (`?ui=touch`, RELAY step 103a1): the phone's screen facts a shell
 * would hand over, from the page's address: `fontScale=1.3` (the system's font size) and
 * `insets=top,right,bottom,left` in CSS px. `window.labloMetrics('fontScale=…&insets=…')` sends a
 * change, as the shell does on a rotation. Only the browser build holds it (platform.ts).
 */
export function devMetrics(search: string): ScreenMetrics {
  const value = (name: string): string | null => new RegExp(`[?&]${name}=([^&]*)`).exec(search)?.[1] ?? null;
  const scale = Number(value('fontScale') ?? '1');
  const sides = (value('insets') ?? '').split(',').map(Number);
  const side = (i: number): number => {
    const px = sides[i];
    return px !== undefined && isFinite(px) && px > 0 ? px : 0;
  };
  return {
    fontScale: isFinite(scale) && scale > 0 ? scale : 1,
    insets: { top: side(0), right: side(1), bottom: side(2), left: side(3) },
  };
}

/** Whether the desktop loop shows the touch app (`?ui=touch`). */
export function devTouchAsked(search: string): boolean {
  return /[?&]ui=touch(&|$)/.test(search);
}

/**
 * The fake shell's screen, its changes from `window.labloMetrics`. A phone or a tablet as Android's
 * shell tells them (step 103a2a): by the short side of `screen` (the window's at its start).
 */
export function devTouchScreen(
  search: string,
  host: Record<string, unknown>,
  screen: { readonly width: number; readonly height: number },
  pick?: () => Promise<PickedFile | null>,
): TouchScreen {
  let now = devMetrics(search);
  const listeners = new Set<(metrics: ScreenMetrics) => void>();
  host.labloMetrics = (query: string): void => {
    now = devMetrics(`?${query}`);
    for (const listener of [...listeners]) listener(now);
  };
  return {
    phone: phoneScreen(screen.width, screen.height),
    metrics: () => now,
    onMetrics(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...(pick === undefined ? {} : { pickFile: pick }),
  };
}

/**
 * The fake shell's file picker (step 103a2b): the browser's own, a file `<input>`; the picked file
 * at a `blob:` address, as the shell serves one on the page's origin. Playwright answers it with its
 * `filechooser` event. Backing out gives null where the browser says so (`cancel`).
 *
 * `host` is the window: `host.URL`, never the global `URL`, which would make Babel add core-js's
 * URL and URLSearchParams polyfills to this module, and so to every TV build's main.js (platform.ts
 * imports it there; 1.5 KB, Samsung's over its budget).
 */
export function devPickFile(host: { readonly document: Document; readonly URL: { createObjectURL(file: Blob): string } }): () => Promise<PickedFile | null> {
  return () =>
    new Promise((resolve) => {
      const input = host.document.createElement('input');
      input.type = 'file';
      input.accept = '.m3u,.m3u8,.txt';
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        resolve(file === undefined ? null : { name: file.name, size: file.size, url: host.URL.createObjectURL(file) });
      });
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
}
