import { useEffect } from 'preact/hooks';
import type { Platform } from '@lablo/platform-api';
import type { ItemBinding } from '@lablo/ui';
import { Button, Dialog, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { pageI18n, useTvLocale } from '../i18n/tv-locale';
import type { AlertHost, AlertSpec, AlertWords } from './alert-host';
import { ALERT_ZONE } from './alert-host';
import './alerts.css';

/**
 * The alert host's root (RELAY step 62a). It is an assertive live region that is always in the
 * page, empty while nothing shows; the card goes into it, so the TV's screen reader says the
 * title, the message and the buttons once (Voice Guide read an `aria-live` announcement in S11,
 * and the focus engine never moves DOM focus). Nothing in the card may change while it shows:
 * the reader would say it all again.
 */

/** The alert's words in `i18n`'s language, a label for every button (its answer id if the feature gave none). */
export function alertWords(spec: AlertSpec, i18n: AppI18n): AlertWords {
  const words = spec.text(i18n);
  return { title: words.title, message: words.message, labels: spec.actions.map((id, i) => words.labels[i] ?? id) };
}

/** What the card shows: the alert's id, its answers and its words. */
export interface ShownAlert {
  readonly id: string;
  readonly actions: readonly string[];
  readonly words: AlertWords;
}

/** The root as drawn, hook-free: the live region, and the card in it while one shows. */
export function AlertLayer({ shown, item }: { shown: ShownAlert | null; item: (index: number) => ItemBinding }) {
  return (
    <div class="alerts" aria-live="assertive" aria-atomic="true" data-testid="alerts" data-shown={shown === null ? '' : shown.id}>
      {shown !== null && (
        <Dialog title={shown.words.title} message={shown.words.message} testId="alert">
          {shown.actions.map((id, i) => (
            <Button key={id} label={shown.words.labels[i]!} {...(i === 0 ? { variant: 'primary' as const } : {})} {...item(i)} testId={`alert-${id}`} />
          ))}
        </Dialog>
      )}
    </div>
  );
}

/**
 * The alerts over the app, in the page's language, else the TV's once its catalog is in. The host
 * starts once this root can draw an alert: none takes the keys with nothing on the screen.
 */
export function AlertApp({ platform, host }: { platform: Pick<Platform, 'info'>; host: AlertHost }) {
  const tv = useTvLocale(platform);
  // Read first: the root paints again whenever the alert on show changes.
  const spec = host.shown.value;
  const zone = useZone(host.binding, host.binding.nav.top, ALERT_ZONE);
  const i18n = tv === null ? null : pageI18n(tv);
  const dir = i18n === null ? null : i18n.locale.dir;
  useEffect(() => {
    if (dir === null) return;
    // The arrows follow the buttons' order on the screen (LEFT goes on in Arabic).
    host.binding.nav.setDir(dir);
    host.start();
  }, [host, dir]);
  const shown = spec === null || i18n === null ? null : { id: spec.id, actions: spec.actions, words: alertWords(spec, i18n) };
  return <AlertLayer shown={shown} item={(i) => zone.item(i)} />;
}
