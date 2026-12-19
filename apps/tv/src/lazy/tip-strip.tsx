import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { Platform } from '@lablo/platform-api';
import type { StripProps, TipsFile } from '../tips/tips';

/**
 * Main's host of the key strip (RELAY step 96i4, docs/design/ux-pass.md L2). The strip itself is
 * tips.js's (apps/tv/src/tips/TipStrip.tsx), painted in main's own root between the helper's mark
 * and the alerts. Unlike a tip's card it takes no key: nothing here or in tips.js listens to the
 * keys. The live screen tells `key()` of each key it hears (LiveApp's `onKey`), and the alert host
 * of each key on a card (main's `alertKey`); the first one hides the strip, and so do 8 s.
 */

/** How long a strip shows with no key. */
export const STRIP_MS = 8_000;

/** The strip on show: tips.js's component, its words and what it sits above. */
export interface TipStripView {
  readonly Strip: TipsFile['Strip'];
  readonly text: StripProps['text'];
  readonly above?: string;
}

export interface TipStripHost {
  readonly shown: ReadonlySignal<TipStripView | null>;
  /**
   * Shows a strip of `text` once tips.js is in, in place of one on show, above `above`'s element
   * (`StripProps.above`): true then, false when tips.js could not load.
   */
  show(text: StripProps['text'], above?: string): Promise<boolean>;
  /** A key was pressed: the strip on show hides. */
  key(): void;
  /** The strip on show hides (step 96o2b: the info bar it sat above went). */
  hide(): void;
}

/** `load`: the entry's tips file (`AppFiles.tips`). */
export function createTipStrip(load: () => Promise<Pick<TipsFile, 'Strip'>>): TipStripHost {
  const shown = signal<TipStripView | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const hide = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    shown.value = null;
  };
  return {
    shown,
    show: (text, above) =>
      load().then(
        (file) => {
          hide();
          shown.value = { Strip: file.Strip, text, above };
          timer = setTimeout(hide, STRIP_MS);
          return true;
        },
        (error: unknown) => {
          console.warn('tips.js could not be loaded', error);
          return false;
        },
      ),
    key: () => {
      if (shown.peek() !== null) hide();
    },
    hide,
  };
}

/** The strip's root (main.tsx's own): a polite live region that is always in the page, tips.js's strip inside it while one shows. */
export function TipStripRoot({ platform, host }: { platform: Pick<Platform, 'info'>; host: Pick<TipStripHost, 'shown'> }) {
  const view = host.shown.value;
  return (
    <div role="status" aria-live="polite" data-testid="tip-strip-root">
      {view !== null && <view.Strip platform={platform} text={view.text} above={view.above} />}
    </div>
  );
}
