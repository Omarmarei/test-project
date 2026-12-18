import type { LicenceHeldCount } from '@lablo/data/client';
import type { TvEraseKept } from '@lablo/protocol/tv-data';
import type { Focus, FocusBinding, ItemBinding, Screen } from '@lablo/ui';
import { Button, Dialog, Spinner, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import { QrCode } from '../pairing/PairPage';
import type { YourDataAction, YourDataDone, YourDataLink, YourDataPage, YourDataStatus } from './your-data';
import { YOUR_DATA_CANCEL, YOUR_DATA_CONFIRM, YOUR_DATA_DONE, YOUR_DATA_LINK_MINUTES, YOUR_DATA_PHONE, YOUR_DATA_YES } from './your-data';

/**
 * Settings › "Your data" (legal run, Task 11): the header; what this TV keeps; what our server
 * keeps, counted (a spinner while reading, the read's failure, or "nothing"); the buttons, one under
 * the other; the address to write to. The phone's QR is a screen of its own (the pairing page's
 * layout); the question before an erase or a clear, and what it did, are dialogs.
 */

/** The working days we answer within (the privacy policy's). */
const ANSWER_DAYS = 5;

const ACTION_KEY: Record<YourDataAction, MessageKey> = { phone: 'yourData.phone', erase: 'yourData.erase', clear: 'yourData.clear' };
const KEPT_KEY: Record<TvEraseKept, MessageKey> = { 'trial-used': 'yourData.keptTrial', licence: 'yourData.keptLicence', agreement: 'yourData.keptAgreement', seat: 'yourData.keptSeat' };

/** The server's part as lines, counted. */
export function heldLines(i18n: AppI18n, held: LicenceHeldCount): string[] {
  const { t } = i18n;
  const lines: string[] = [];
  if (held.tv) lines.push(t('yourData.tv'), t('yourData.countries', { count: i18n.number(held.countries) }));
  if (held.seat) lines.push(t('yourData.seat'));
  if (held.licences > 0) lines.push(t('yourData.licences', { count: i18n.number(held.licences) }));
  if (held.agreements > 0) lines.push(t('yourData.agreements', { count: i18n.number(held.agreements) }));
  if (held.household !== null) lines.push(t('yourData.household', { tvs: i18n.number(held.household.tvs), copies: i18n.number(held.household.syncCopies), mails: i18n.number(held.household.mails) }));
  return lines;
}

/** What the last erase or clear did, as lines: the first says how it went, then what stayed. */
export function doneLines(i18n: AppI18n, done: YourDataDone, email: string): string[] {
  const { t } = i18n;
  if (done === 'partial') return [t('yourData.partial')];
  if (done === 'failed') return [t('yourData.eraseFailed')];
  if (done === 'blocked') return [t('yourData.blocked', { email })];
  if (done === 'clear-failed') return [t('yourData.clearFailed')];
  if (done.erased.length === 0) return [t('yourData.erased')];
  return [t('yourData.erasedKept')].concat(done.erased.map((kept) => t(KEPT_KEY[kept])));
}

/** The page as drawn, hook-free. */
export function YourDataView({ i18n, email, status, held, actions, item }: { i18n: AppI18n; email: string; status: YourDataStatus; held: LicenceHeldCount | null; actions: readonly YourDataAction[]; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const lines = status === 'ready' && held !== null ? heldLines(i18n, held) : [];
  return (
    <div class="settings__page your-data" data-testid="your-data" data-status={status}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="your-data-title">
          {t('settings.yourData')}
        </h1>
      </header>
      <div class="your-data__body">
        <div class="your-data__kept">
          <h2 class="your-data__heading">{t('yourData.hereTitle')}</h2>
          <p class="your-data__text" data-testid="your-data-here">
            {t('yourData.here')}
          </p>
          <h2 class="your-data__heading">{t('yourData.serverTitle')}</h2>
          <div data-testid="your-data-server" data-count={lines.length}>
            {status === 'loading' ? (
              <Spinner size="m" />
            ) : status === 'failed' ? (
              <p class="your-data__text">{t('yourData.failedRead')}</p>
            ) : status === 'blocked' ? (
              <p class="your-data__text">{t('yourData.blocked', { email })}</p>
            ) : lines.length === 0 ? (
              <p class="your-data__text">{t('yourData.nothing')}</p>
            ) : (
              <ul class="your-data__lines">
                {lines.map((line, i) => (
                  <li key={i} class="your-data__text" data-testid={`your-data-line-${i}`}>
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div class="your-data__side" data-testid="your-data-actions">
          {actions.map((action, i) => (
            <Button key={action} label={t(ACTION_KEY[action])} variant={action === 'clear' ? 'danger' : undefined} {...item(i)} testId={`your-data-${action}`} />
          ))}
          <p class="your-data__text" data-testid="your-data-write">
            {t('yourData.write', { email, days: i18n.number(ANSWER_DAYS) })}
          </p>
        </div>
      </div>
    </div>
  );
}

/** The phone's QR, drawn as the pairing page. */
export function YourDataPhoneView({ i18n, link, button }: { i18n: AppI18n; link: YourDataLink; button: ItemBinding }) {
  const { t } = i18n;
  return (
    <div class="pair" data-testid="your-data-phone-page" data-link={link.url}>
      <h1 class="pair__title">{t('yourData.phoneTitle')}</h1>
      <div class="pair__body">
        <div class="pair__steps">
          <p class="pair__text">{t('yourData.phoneBody', { minutes: i18n.number(YOUR_DATA_LINK_MINUTES) })}</p>
        </div>
        <div class="pair__side">
          <QrCode code={{ qr: link.qr, typed: link.url }} />
        </div>
      </div>
      <div class="pair__actions">
        <Button label={t('action.close')} variant="primary" {...button} testId="your-data-phone-close" />
      </div>
    </div>
  );
}

/** The question before an erase or a clear: "Cancel" first. */
export function YourDataQuestionView({ i18n, what, item }: { i18n: AppI18n; what: 'erase' | 'clear'; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={t(what === 'erase' ? 'yourData.eraseTitle' : 'yourData.clearTitle')} message={t(what === 'erase' ? 'yourData.eraseBody' : 'yourData.clearBody')} testId="your-data-confirm">
      <div class="guides__actions">
        <Button label={t('action.cancel')} {...item(YOUR_DATA_CANCEL)} testId="your-data-confirm-cancel" />
        <Button label={t(what === 'erase' ? 'yourData.eraseYes' : 'yourData.clearYes')} variant="danger" {...item(YOUR_DATA_YES)} testId="your-data-confirm-yes" />
      </div>
    </Dialog>
  );
}

/** What the erase or the clear did: its lines, then "Close". */
export function YourDataDoneView({ i18n, email, done, button }: { i18n: AppI18n; email: string; done: YourDataDone; button: ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog
      title={t('settings.yourData')}
      wide
      body={
        <div role="status" data-testid="your-data-done-lines">
          {doneLines(i18n, done, email).map((line, i) => (
            <p key={i} class="z-dialog__message">
              {line}
            </p>
          ))}
        </div>
      }
      testId="your-data-done"
    >
      <div class="guides__actions">
        <Button label={t('action.close')} variant="primary" {...button} testId="your-data-done-close" />
      </div>
    </Dialog>
  );
}

function Done({ i18n, binding, email, done }: { i18n: AppI18n; binding: FocusBinding; email: string; done: YourDataDone }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <YourDataDoneView i18n={i18n} email={email} done={done} button={zone.item(0)} />;
}

function Question({ i18n, binding, what }: { i18n: AppI18n; binding: FocusBinding; what: 'erase' | 'clear' }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <YourDataQuestionView i18n={i18n} what={what} item={zone.item} />;
}

function Phone({ i18n, binding, link }: { i18n: AppI18n; binding: FocusBinding; link: YourDataLink }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <YourDataPhoneView i18n={i18n} link={link} button={zone.item(0)} />;
}

export function YourDataPageScreen({ i18n, binding, focus, page }: { i18n: AppI18n; binding: FocusBinding; focus: Focus; page: YourDataPage }) {
  const screen = page.screen.value;
  return screen === null ? null : <Shown i18n={i18n} binding={binding} focus={focus} page={page} screen={screen} />;
}

function Shown({ i18n, binding, focus, page, screen }: { i18n: AppI18n; binding: FocusBinding; focus: Focus; page: YourDataPage; screen: Screen }) {
  const zone = useZone(binding, screen, 'actions');
  const link = page.link.value;
  if (focus.screen === YOUR_DATA_PHONE && link !== null) return <Phone i18n={i18n} binding={binding} link={link} />;
  const asking = page.asking.value;
  const done = page.done.value;
  return (
    <>
      <YourDataView i18n={i18n} email={page.email} status={page.status.value} held={page.held.value} actions={page.actions.value} item={zone.item} />
      {focus.screen === YOUR_DATA_CONFIRM && asking !== null && <Question i18n={i18n} binding={binding} what={asking} />}
      {focus.screen === YOUR_DATA_DONE && done !== null && <Done i18n={i18n} binding={binding} email={page.email} done={done} />}
    </>
  );
}
