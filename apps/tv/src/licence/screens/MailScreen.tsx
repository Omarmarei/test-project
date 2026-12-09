import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Spinner, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import { QrCode } from '../../pairing/PairPage';
import type { MailAction, MailCode, MailPhase, MailScreen, MailTrouble } from './mail';
import { mailActions } from './mail';
import './licence.css';

/**
 * "Get reminders by email" as drawn (decision 16, RELAY step 87g2): the link screen's layout
 * (pair.css), as "Buy on your phone"'s. The QR code is data, never mirrored; there is no typed
 * address (the link's token is too long to type), so the lines say what the address is for.
 */

/** A technical name inside a sentence: never translated (an argument, so it is isolated in Arabic). */
const QR_NAME = 'QR';

const MAIL_BUTTONS: Readonly<Record<MailAction, readonly [MessageKey, 'primary' | undefined]>> = {
  again: ['loading.retry', 'primary'],
  close: ['action.close', undefined],
};

/** Each trouble's line. */
export const MAIL_TROUBLES: Readonly<Record<MailTrouble, MessageKey>> = {
  code: 'licence.mailCode',
  network: 'licence.mailNetwork',
  unavailable: 'licence.mailUnavailable',
};

function mailBody(i18n: AppI18n, phase: MailPhase, trouble: MailTrouble | null, code: MailCode | null) {
  const { t } = i18n;
  if (phase === 'ready' && code !== null) {
    return (
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text">{t('pair.scan', { qr: QR_NAME })}</p>
          <p class="pair__text" data-testid="licence-mail-body">
            {t('licence.mailBody')}
          </p>
          <p class="pair__text" data-testid="licence-mail-confirm">
            {t('licence.mailConfirm')}
          </p>
        </div>
        <div class="pair__side">
          <QrCode code={{ qr: code.qr, typed: t('licence.mail') }} />
        </div>
      </div>
    );
  }
  if (phase === 'failed') {
    return (
      <p class="pair__text pair__error" role="alert" data-testid="licence-mail-error" data-trouble={trouble ?? ''}>
        {t(MAIL_TROUBLES[trouble ?? 'unavailable'])}
      </p>
    );
  }
  const status = t('licence.mailAsking');
  return (
    <div class="pair__progress">
      <Spinner size="m" label={status} />
      <p class="pair__status" data-testid="licence-mail-asking">
        {status}
      </p>
    </div>
  );
}

/** "Get reminders by email" as drawn, hook-free (the tests call it as a function). */
export function MailScreenView({ i18n, phase, trouble, code, button }: { i18n: AppI18n; phase: MailPhase; trouble: MailTrouble | null; code: MailCode | null; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <div class="pair" data-testid="licence-mail" data-phase={phase} data-link={phase === 'ready' && code !== null ? code.link : ''}>
      <h1 class="pair__title" data-testid="licence-mail-title">
        {t('licence.mail')}
      </h1>
      {mailBody(i18n, phase, trouble, code)}
      <div class="pair__actions">
        {mailActions(phase).map((action, i) => {
          const [words, variant] = MAIL_BUTTONS[action];
          return <Button key={action} label={t(words)} variant={variant} {...button(i)} testId={'licence-mail-' + action} />;
        })}
      </div>
    </div>
  );
}

/** "Get reminders by email" on the live navigator. */
export function MailScreenOn({ mail, i18n, binding, focus }: { mail: MailScreen; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-mail-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <MailScreenView i18n={i18n} phase={mail.phase.value} trouble={mail.trouble.value} code={mail.code.value} button={(i) => buttons.item(i)} />
    </main>
  );
}
