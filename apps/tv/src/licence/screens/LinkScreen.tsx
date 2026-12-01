import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Spinner, useZone } from '@lablo/ui';
import type { PairStatus } from '@lablo/protocol';
import type { AppI18n, MessageKey } from '../../i18n';
import { QrCode, groupedCode } from '../../pairing/PairPage';
import type { LinkAction, LinkScreen as Link, LinkView } from './link';
import { linkActions } from './link';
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
  'new-code': 'pair.newCode',
  see: 'licence.seeTvs',
};

/** What the view says under the title (called as a function: the tests walk it). */
function linkBody(i18n: AppI18n, view: LinkView) {
  const { t } = i18n;
  if (view.kind === 'code') {
    return (
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text">{t('pair.scan', { qr: QR_NAME })}</p>
          <p class="pair__text">{t('pair.open')}</p>
          <p class="pair__address" dir="ltr" translate={false} data-testid="licence-link-address">
            {view.code.typed}
          </p>
          <p class="pair__text">{t('pair.enter')}</p>
          <p class="pair__code" dir="ltr" translate={false} data-testid="licence-link-code">
            {groupedCode(view.code.code)}
          </p>
          <p class="pair__text">{t('licence.linkPhone')}</p>
          {/* Step 73b2b2: or a TV already on the code (Your TVs › "Add a TV"). */}
          <p class="pair__text" data-testid="licence-link-tv">
            {t('licence.linkTv')}
          </p>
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
          <Button key={action} label={t(BUTTONS[action])} variant={i === 0 && action !== 'close' ? 'primary' : undefined} {...button(i)} testId={`licence-link-${action}`} />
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
