import type { Platform } from '@lablo/platform-api';
import type { AppI18n } from '../i18n';
import { pageI18n, useTvLocale } from '../i18n/tv-locale';
import './tip-strip.css';

/**
 * The key strip (RELAY step 96i4, docs/design/ux-pass.md L2): one line of words at the bottom of
 * the screen, over the screens and the player, under the alerts, for a few seconds. It has no key
 * listener and nothing in it takes the focus or the pointer, so every key goes on to the screen
 * under it. Main's host (apps/tv/src/lazy/tip-strip.tsx) shows it and hides it after 8 s or at
 * the first key. Its first users are the watch group's key tips (ux-pass W1, W2).
 */

export interface StripProps {
  readonly platform: Pick<Platform, 'info'>;
  /** Its words in the UI's language. */
  readonly text: (i18n: AppI18n) => string;
}

/** The strip as drawn, hook-free: a line on an opaque pill, centred. */
export function StripLine({ text }: { text: string }) {
  return (
    <div class="tip-strip" data-testid="tip-strip">
      <p class="tip-strip__line">{text}</p>
    </div>
  );
}

/** The strip in the page's language (the TV's until the page has one). */
export function TipStrip({ platform, text }: StripProps) {
  const tv = useTvLocale(platform);
  return tv === null ? null : <StripLine text={text(pageI18n(tv))} />;
}
