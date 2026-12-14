import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Spinner, useZone } from '@lablo/ui';
import type { PairStatus } from '@lablo/protocol';
import type { AppI18n, MessageKey } from '../../i18n';
import { QrCode, groupedCode } from '../../pairing/PairPage';
import type { LinkAction, LinkScreen as Link, LinkView } from './link';
import { linkActions, linkPrimary } from './link';
import { JOIN_NOTICES } from './SeatsScreens';
import './licence.css';

/**
 * "Add this TV to your Lablo code" as drawn (RELAY step 73b2a): the pairing screen's classes (its
 * CSS is main's, pair.css) with the link's own words. The code, the address and the QR code are
 * data, left to right in both languages (`dir="ltr"`, `translate=false`); the QR code is never
 * mirrored. Every word comes from the catalogs, the pairing screen's where they say the same.
 */

/** A technical name inside a sentence: never translated (an argument, so it is isolated in Arabic). */
const QR_NAME = 'QR';

const BUTTONS: Readonly<Record<LinkAction, MessageKey>> = {
  type: 'licence.linkType',
  close: 'action.close',
  retry: 'loading.retry',
  'new-code': 'licence.newLinkCode',
  see: 'licence.seeTvs',
};

/** What the view says under the title (called as a function: the tests walk it). */
function linkBody(i18n: AppI18n, view: LinkView) {
  const { t } = i18n;
  if (view.kind === 'code') {
    // Step 96l2 (T6): the other TV first (Your TVs › "Add a TV" takes the link code), the phone
    // after it in smaller words; the step numbers are arguments, so they follow the digit setting.
    return (
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text" data-testid="licence-link-step1">
            {t('licence.linkStep1', { n: 1 })}
          </p>
          <p class="pair__text" data-testid="licence-link-step2">
            {t('licence.linkStep2', { n: 2 })}
          </p>
          <p class="pair__code" dir="ltr" translate={false} data-testid="licence-link-code">
            {groupedCode(view.code.code)}
          </p>
          <p class="pair__text licence-link__phone" data-testid="licence-link-phone">
            {t('licence.linkPhoneRoute', { qr: QR_NAME })}
          </p>
          <p class="pair__text licence-link__phone">{t('licence.linkPhone')}</p>
          <p class={view.trouble ? 'pair__state pair__state--trouble' : 'pair__state'} role="status" data-testid="licence-link-state">
            {view.trouble ? t('pair.trouble') : t('pair.waiting')}
          </p>
          {view.note === 'unreadable' && (
            <p class="pair__note" data-testid="licence-link-note">
              {t('pair.unreadable')}
            </p>
          )}
        </div>
        <div class="pair__side">
          <QrCode code={view.code} />
          <p class="pair__address licence-link__address" dir="ltr" translate={false} data-testid="licence-link-address">
            {view.code.typed}
          </p>
          <p class="pair__private">{t('licence.linkPrivate')}</p>
        </div>
      </div>
    );
  }
  if (view.kind === 'opening' || view.kind === 'joining') {
    const status = view.kind === 'opening' ? t('pair.opening') : t('licence.joiningBody');
    return (
      <div class="pair__progress">
        <Spinner size="m" label={status} />
        <p class="pair__status">{status}</p>
        {view.kind === 'opening' && view.note === 'unreadable' && (
          <p class="pair__note" data-testid="licence-link-note">
            {t('pair.unreadable')}
          </p>
        )}
      </div>
    );
  }
  if (view.kind === 'unavailable') {
    return (
      <p class="pair__text pair__error" role="alert" data-testid="licence-link-error" data-failure={view.failure}>
        {view.failure === 'rate' ? t('pair.rate') : t('pair.unavailable')}
      </p>
    );
  }
  if (view.kind === 'ended') {
    return (
      <p class="pair__text" data-testid="licence-link-ended">
        {t('pair.ended')}
      </p>
    );
  }
  return (
    <p class="pair__text pair__error" role="alert" data-testid="licence-link-notice" data-notice={view.notice}>
      {t(JOIN_NOTICES[view.notice])}
    </p>
  );
}

/** The link screen as drawn for a view, hook-free (the tests call it as a function). */
export function LinkContent({ i18n, view, sent, button }: { i18n: AppI18n; view: LinkView; sent: PairStatus | null; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const actions = linkActions(view);
  const primary = linkPrimary(view);
  return (
    <div
      class="pair"
      data-testid="licence-link"
      data-view={view.kind}
      data-code={view.kind === 'code' ? view.code.code : ''}
      data-trouble={String(view.kind === 'code' && view.trouble)}
      data-notice={view.kind === 'failed' ? view.notice : ''}
      data-sent={sent ?? ''}
    >
      <h1 class="pair__title" data-testid="licence-link-title">
        {view.kind === 'joining' ? t('licence.adding') : t('licence.linkTitle')}
      </h1>
      {linkBody(i18n, view)}
      <div class="pair__actions">
        {actions.map((action, i) => (
          <Button key={action} label={t(BUTTONS[action])} variant={action === primary ? 'primary' : undefined} {...button(i)} testId={`licence-link-${action}`} />
        ))}
      </div>
    </div>
  );
}

/** The link screen on the live navigator. */
export function LinkScreen({ link, i18n, binding, focus }: { link: Link; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-link-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <LinkContent i18n={i18n} view={link.view.value} sent={link.sent.value} button={(i) => buttons.item(i)} />
    </main>
  );
}
