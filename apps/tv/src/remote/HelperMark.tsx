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
 * new line.
 */

/** The listener's rooms at once (ADR-017: up to three helpers): a line each. */
export const HELPER_MARK_MAX = 3;

/** The mark as drawn, hook-free: nothing with no helper. */
export function HelperMarkView({ i18n, helpers }: { i18n: AppI18n; helpers: readonly ConnectedHelper[] }) {
  if (helpers.length === 0) return null;
  const shown = helpers.slice(0, HELPER_MARK_MAX);
  return (
    <div class="helper-mark" data-testid="helper-mark" data-count={shown.length}>
      {shown.map((helper) => (
        <p key={helper.id} class="helper-mark__line" data-testid="helper-mark-line" data-phone={helper.phone}>
          {i18n.t('remote.helperConnected', { name: helper.name })}
        </p>
      ))}
    </div>
  );
}

export interface HelperMarkProps {
  readonly platform: Pick<Platform, 'info'>;
  /** The helpers connected now, in the order they came (main's helper link). */
  readonly helpers: readonly ConnectedHelper[];
}

/** The mark in the page's language, else the TV's once its catalog is in (as the alerts' root). */
export function HelperMark({ platform, helpers }: HelperMarkProps) {
  const tv = useTvLocale(platform);
  return tv === null ? null : <HelperMarkView i18n={pageI18n(tv)} helpers={helpers} />;
}
