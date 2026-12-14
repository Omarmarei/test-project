import { useEffect, useState } from 'preact/hooks';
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

/** A remote key the strip draws (step 96o2b): Left as an arrow (Noto Sans has none), OK as its word. */
export type StripKey = 'left' | 'ok';

/** A key and what it does: "◀ Rewind". */
export interface StripPart {
  readonly key: StripKey;
  /** What the key does, in the UI's language. */
  readonly word: string;
  /** The key's name, in the UI's language, for a screen reader (the drawn key has no text of its own). */
  readonly name: string;
}

/** A strip's words: a plain line, or keys and what they do ("◀ Rewind · OK Pause", step 96o2b). */
export type StripWords = string | readonly StripPart[];

export interface StripProps {
  readonly platform: Pick<Platform, 'info'>;
  /** Its words in the UI's language. */
  readonly text: (i18n: AppI18n) => StripWords;
  /**
   * The element it sits just above (a selector: step 96o2b's `.player__bar`, the info bar, whose
   * height changes with its rows and the text size), measured when it paints; none, or none found:
   * the bottom of the safe area.
   */
  readonly above?: string;
}

/** The space between the strip and the element it sits above (px). */
export const STRIP_ABOVE_GAP = 16;

/**
 * A key as drawn: OK in a key cap (the remote's own marking, in every language: `translate` off), Left
 * as an arrow in one. Never mirrored: the remote's Left key points left in Arabic too.
 */
function KeyCap({ part }: { part: StripPart }) {
  return (
    <span class="tip-strip__key" data-key={part.key} role="img" aria-label={part.name} translate={false} dir="ltr">
      {part.key === 'ok' ? (
        'OK'
      ) : (
        <svg class="tip-strip__arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M11 2.5 3.5 8 11 13.5Z" fill="currentColor" />
        </svg>
      )}
    </span>
  );
}

/** The strip as drawn, hook-free: a line on an opaque pill, centred; `bottom` (px from the screen's foot) places it above an element. */
export function StripLine({ words, bottom }: { words: StripWords; bottom?: number }) {
  return (
    <div class="tip-strip" data-testid="tip-strip" style={bottom === undefined ? undefined : { bottom: `${bottom}px` }}>
      <p class="tip-strip__line">
        {typeof words === 'string'
          ? words
          : words.map((part, index) => (
              <span class="tip-strip__part" key={part.key}>
                {index > 0 && (
                  <span class="tip-strip__dot" aria-hidden="true">
                    ·
                  </span>
                )}
                <KeyCap part={part} />
                {part.word}
              </span>
            ))}
      </p>
    </div>
  );
}

/** Where a strip sits above `selector`'s element: its distance from the screen's foot (`undefined`: none found). */
export function bottomAbove(selector: string | undefined, root: Pick<Document, 'querySelector' | 'documentElement'> = document): number | undefined {
  const element = selector === undefined ? null : root.querySelector(selector);
  if (element === null) return undefined;
  return Math.round(root.documentElement.clientHeight - element.getBoundingClientRect().top + STRIP_ABOVE_GAP);
}

/** What `followAbove` needs of a ResizeObserver (Chromium 68 has one; `null`: none). */
export type SizeObserver = new (changed: () => void) => { observe(element: Element): void; disconnect(): void };

/**
 * Sets `bottomAbove(selector)` now and again each time the element's size changes (96o4: the player's
 * bar sits on the safe area's foot, so a line in it coming or going moves its top). Returns the stop.
 */
export function followAbove(
  selector: string | undefined,
  set: (bottom: number | undefined) => void,
  root: Pick<Document, 'querySelector' | 'documentElement'> = document,
  Observer: SizeObserver | null = typeof ResizeObserver === 'undefined' ? null : ResizeObserver,
): () => void {
  set(bottomAbove(selector, root));
  const element = selector === undefined ? null : root.querySelector(selector);
  if (element === null || Observer === null) return () => undefined;
  const observer = new Observer(() => set(bottomAbove(selector, root)));
  observer.observe(element);
  return () => observer.disconnect();
}

/** The strip in the page's language (the TV's until the page has one), above `above`'s element when one shows. */
export function TipStrip({ platform, text, above }: StripProps) {
  const tv = useTvLocale(platform);
  // Measured as it paints, again once painted (the element is another root's, the player's, whose own
  // paint may come after this one's in the same pass), and each time the element's size changes.
  const [bottom, setBottom] = useState(() => bottomAbove(above));
  useEffect(() => followAbove(above, setBottom), [above]);
  return tv === null ? null : <StripLine words={text(pageI18n(tv))} bottom={bottom} />;
}
