import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import type { AppI18n } from '../../i18n';
import './licence.css';

/**
 * "Share with the TVs on this code?" as drawn (share.ts), in the Licence page's frame: what is
 * shared, where to change it later, then "Share" and "Not now". The words wait for counsel
 * (`COUNSEL_PENDING`, apps/tv/src/i18n/counsel.ts).
 */

/** The screen as drawn, hook-free. */
export function ShareScreenView({ i18n, button }: { i18n: AppI18n; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <div class="licence__page" data-testid="licence-share">
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-share-title">
          {t('licence.shareTitle')}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__p" data-testid="licence-share-body">
          {t('licence.shareBody')}
        </p>
        <p class="licence__p" data-testid="licence-share-later">
          {t('licence.shareLater')}
        </p>
      </div>
      <div class="licence__buttons">
        <Button label={t('licence.shareYes')} variant="primary" {...button(0)} testId="licence-share-yes" />
        <Button label={t('licence.shareNo')} {...button(1)} testId="licence-share-no" />
      </div>
    </div>
  );
}

/** The screen on the live navigator. */
export function ShareScreen({ i18n, binding, focus }: { i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-share-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <ShareScreenView i18n={i18n} button={(i) => buttons.item(i)} />
    </main>
  );
}
