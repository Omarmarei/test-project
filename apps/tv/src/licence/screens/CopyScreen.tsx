import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import type { AppI18n } from '../../i18n';
import { QrCode } from '../../pairing/PairPage';
import type { CopyCode, LicencePage } from './licence-page';
import './licence.css';

/**
 * "Your copy of the contract" (legal run Task 10 step 3), licence.js's screen over the Licence page:
 * the site's copy of what this TV bought (seller, price, terms, refund) as a QR code for a phone,
 * with "Done". The layout is "Buy on your phone"'s (pair.css); the QR code is data, never mirrored.
 */

/** A technical name inside a sentence: never translated (an argument, so it is isolated in Arabic). */
const QR_NAME = 'QR';

/** The screen as drawn, hook-free. */
export function CopyScreenView({ i18n, copy, button }: { i18n: AppI18n; copy: CopyCode; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <div class="pair" data-testid="licence-copy-page" data-link={copy.link}>
      <h1 class="pair__title" data-testid="licence-copy-title">
        {t('licence.copyTitle')}
      </h1>
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text">{t('pair.scan', { qr: QR_NAME })}</p>
          <p class="pair__text" data-testid="licence-copy-body">
            {t('licence.copyBody')}
          </p>
        </div>
        <div class="pair__side">
          <QrCode code={{ qr: copy.qr, typed: copy.link }} />
        </div>
      </div>
      <div class="pair__actions">
        <Button label={t('licence.codeDone')} variant="primary" {...button(0)} testId="licence-copy-done" />
      </div>
    </div>
  );
}

/** The screen on the live navigator: the page's copy while it shows. */
export function CopyScreen({ page, i18n, binding, focus }: { page: LicencePage; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  const copy = page.copy.value;
  return (
    <main
      class="licence"
      data-testid="licence-copy-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {copy !== null && <CopyScreenView i18n={i18n} copy={copy} button={(i) => buttons.item(i)} />}
    </main>
  );
}
