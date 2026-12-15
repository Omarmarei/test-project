import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Platform } from '@lablo/platform-api';
import type { AppI18n } from '../i18n';
import { pageI18n, useTvLocale } from '../i18n/tv-locale';
import type { ConnectedHelper } from '../lazy/helper-link';
import './helper-mark.css';

/**
 * The helper's mark (RELAY step 79b3b, ADR-017 "Helper connected"): while a helper phone is
 * connected, a small mark in the top-end corner says so, a line per helper ("‹name› is
 * connected": the name is an argument, so the app isolates it as provider text; a line each, so
 * no plural forms). It is remote.js's (main.js is near its budget): main's root (main.tsx) paints
 * it over every screen and the player, under the gate and the alerts, once a helper's connection
 * has loaded the file, and is the polite live region it goes into, so the TV's reader says each
 * new line. Under them, "Type on your phone" for a moment after the TV keyboard's "Phone" key (step
 * 96x): the companion's `typing`; and "Sound turned off from the phone" while its mute is on and the
 * TV's own remote can't end it (`muted`).
 */

/** The listener's rooms at once (ADR-017: up to three helpers): a line each. */
export const HELPER_MARK_MAX = 3;

/** The mark as drawn, hook-free: nothing with no helper, no phone to type on and the sound on. */
export function HelperMarkView({ i18n, helpers, typing = false, muted = false }: { i18n: AppI18n; helpers: readonly ConnectedHelper[]; typing?: boolean; muted?: boolean }) {
  if (helpers.length === 0 && !typing && !muted) return null;
  const shown = helpers.slice(0, HELPER_MARK_MAX);
  return (
    <div class="helper-mark" data-testid="helper-mark" data-count={shown.length}>
      {shown.map((helper) => (
        <p key={helper.id} class="helper-mark__line" data-testid="helper-mark-line" data-phone={helper.phone}>
          {i18n.t('remote.helperConnected', { name: helper.name })}
        </p>
      ))}
      {typing && (
        <p key="typing" class="helper-mark__line" data-testid="phone-typing">
          {i18n.t('remote.typeHere')}
        </p>
      )}
      {muted && (
        <p key="muted" class="helper-mark__line" data-testid="phone-muted">
          {i18n.t('remote.soundOff')}
        </p>
      )}
    </div>
  );
}

export interface HelperMarkProps {
  readonly platform: Pick<Platform, 'info'>;
  /** The helpers connected now, in the order they came (main's helper link). */
  readonly helpers: readonly ConnectedHelper[];
  /** The keyboard's "Phone" key waits for the phone's first text (step 96x). */
  readonly typing: boolean;
  /** The phone turned the player's own sound off (step 96x). */
  readonly muted: boolean;
}

/**
 * Calls `changed` with `root`'s `lang` at each change of it, until the answer is called (step
 * 79d2): the mark's root paints only when the helpers change, and a language switch (Settings', or
 * a helper's while connected) sets `<html lang>` once its catalog is in.
 */
export function watchLang(root: HTMLElement, changed: (lang: string) => void, Observer: typeof MutationObserver = MutationObserver): () => void {
  const seen = new Observer(() => changed(root.lang));
  seen.observe(root, { attributes: true, attributeFilter: ['lang'] });
  return () => seen.disconnect();
}

/** The mark in the page's language, else the TV's once its catalog is in (as the alerts' root), drawn again at a switch. */
export function HelperMark({ platform, helpers, typing, muted }: HelperMarkProps) {
  const tv = useTvLocale(platform);
  const lang = useSignal(document.documentElement.lang);
  useEffect(
    () =>
      watchLang(document.documentElement, (next) => {
        lang.value = next;
      }),
    [],
  );
  return tv === null ? null : <HelperMarkView key={lang.value} i18n={pageI18n(tv)} helpers={helpers} typing={typing} muted={muted} />;
}
