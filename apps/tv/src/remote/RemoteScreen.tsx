import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Spinner, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import { QrCode, groupedCode } from '../pairing/PairPage';
import type { Companion, RemoteAction, RemoteView } from './companion';
import { REMOTE_ACTIONS, REMOTE_SCREEN, remoteActions } from './companion';
import './remote.css';

/**
 * The phone remote's screen as drawn (RELAY step 78a1): the pairing screen's classes (its CSS is
 * main's, pair.css) with the remote's own words, from remote.js's English part and ar.ts. The QR
 * code is never mirrored; its link is data (`data-link`, which the e2e opens as the phone would).
 * Step 78a2b: the typed code under the QR's steps, with pairing's words and layout (the address,
 * then the code in two groups), and the question about a phone that came with it (`allow`: the six
 * digits left to right in both languages).
 */

/** A technical name inside a sentence: never translated (an argument, so it is isolated in Arabic). */
const QR_NAME = 'QR';

const BUTTONS: Readonly<Record<RemoteAction, MessageKey>> = {
  done: 'pair.done',
  retry: 'loading.retry',
  'new-code': 'pair.newCode',
  disconnect: 'remote.disconnect',
  allow: 'remote.allow',
  refuse: 'remote.refuse',
};

/** The six digits as the phone page shows them: two groups of three. */
export function groupedSas(sas: string): string {
  return sas.slice(0, 3) + ' ' + sas.slice(3);
}

/** The status line under the QR code. */
function codeStatus(i18n: AppI18n, view: Extract<RemoteView, { kind: 'code' }>): string {
  const { t } = i18n;
  if (!view.up) return t('remote.reconnecting');
  return view.phone ? t('remote.joining') : t('pair.waiting');
}

/** What a paired view says: the TV's own link first, then where the phone is. */
function pairedText(i18n: AppI18n, view: Extract<RemoteView, { kind: 'paired' }>): string {
  const { t } = i18n;
  if (!view.up) return t('remote.reconnecting');
  if (view.phone === 'away') return t('remote.away');
  if (view.phone === 'left') return t('remote.left');
  return t('remote.connectedBody');
}

/** What the view says under the title (called as a function: the tests walk it). */
export function remoteBody(i18n: AppI18n, view: RemoteView) {
  const { t } = i18n;
  if (view.kind === 'code') {
    const typed = view.typed;
    return (
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text">{t('remote.what')}</p>
          <p class="pair__text">{t('pair.scan', { qr: QR_NAME })}</p>
          {typed !== null && <p class="pair__text">{t('pair.open')}</p>}
          {typed !== null && (
            <p class="pair__address" dir="ltr" translate={false} data-testid="remote-address">
              {typed.address}
            </p>
          )}
          {typed !== null && <p class="pair__text">{t('pair.enter')}</p>}
          {typed !== null && (
            <p class="pair__code" dir="ltr" translate={false} data-testid="remote-code">
              {groupedCode(typed.code)}
            </p>
          )}
          <p class={view.up ? 'pair__state' : 'pair__state pair__state--trouble'} role="status" data-testid="remote-state">
            {codeStatus(i18n, view)}
          </p>
        </div>
        <div class="pair__side">
          <QrCode code={{ qr: view.qr, typed: t('remote.title') }} />
          <p class="pair__private">{t('remote.private')}</p>
        </div>
      </div>
    );
  }
  if (view.kind === 'allow') {
    return (
      <div data-testid="remote-ask">
        <p class="pair__text">{t('remote.allowBody')}</p>
        <p class="pair__code" dir="ltr" translate={false} data-testid="remote-sas">
          {groupedSas(view.sas)}
        </p>
      </div>
    );
  }
  if (view.kind === 'opening') {
    return (
      <div class="pair__progress">
        <Spinner size="m" label={t('pair.opening')} />
        <p class="pair__status">{t('pair.opening')}</p>
      </div>
    );
  }
  if (view.kind === 'unavailable') {
    return (
      <p class="pair__text pair__error" role="alert" data-testid="remote-error">
        {view.failure === 'rate' ? t('pair.rate') : t('remote.unavailable')}
      </p>
    );
  }
  if (view.kind === 'paired') {
    return (
      <p class={view.up && view.phone === 'here' ? 'pair__text' : 'pair__text remote__notice'} role="status" data-testid="remote-state">
        {pairedText(i18n, view)}
      </p>
    );
  }
  return (
    <p class="pair__text" data-testid="remote-ended">
      {view.why === 'time' || view.why === 'gone' ? t('remote.ended') : t('remote.stopped')}
    </p>
  );
}

/** The screen as drawn for a view, hook-free (the tests call it as a function). */
export function RemoteContent({ i18n, view, button }: { i18n: AppI18n; view: RemoteView; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const actions = remoteActions(view.kind);
  return (
    <div
      class="pair"
      data-testid="remote"
      data-view={view.kind}
      data-link={view.kind === 'code' ? view.link : ''}
      data-up={view.kind === 'code' || view.kind === 'paired' ? String(view.up) : ''}
      data-phone={view.kind === 'paired' ? view.phone : view.kind === 'code' ? String(view.phone) : ''}
      data-failure={view.kind === 'unavailable' ? view.failure : ''}
      data-why={view.kind === 'ended' ? view.why : ''}
      data-code={view.kind === 'code' && view.typed !== null ? view.typed.code : ''}
      data-sas={view.kind === 'allow' ? view.sas : ''}
    >
      <h1 class="pair__title" data-testid="remote-title">
        {view.kind === 'paired' ? t('remote.connected') : view.kind === 'allow' ? t('remote.allowTitle') : t('remote.title')}
      </h1>
      {remoteBody(i18n, view)}
      <div class="pair__actions">
        {actions.map((action, i) => (
          <Button key={action} label={t(BUTTONS[action])} variant={i === 0 && (action !== 'done' || view.kind === 'paired') ? 'primary' : undefined} {...button(i)} testId={`remote-${action}`} />
        ))}
      </div>
    </div>
  );
}

/** The phone remote's screen on the live navigator (remote.js's `Screen`). */
export function RemoteScreen({ companion, i18n, binding, focus }: { companion: Pick<Companion, 'view'>; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, REMOTE_ACTIONS);
  return (
    <main
      class="remote"
      data-testid="remote-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <RemoteContent i18n={i18n} view={companion.view.value} button={(i) => buttons.item(i)} />
    </main>
  );
}

/** The screens remote.js paints on the live navigator. */
export const REMOTE_SCREENS: readonly string[] = [REMOTE_SCREEN];
