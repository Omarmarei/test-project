import type { LicenceLockReason } from '@lablo/data/client';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Dialog, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import type { LicenceCheck } from './licence-page';
import { upgradeOffered } from './buy';
import type { LicenceView } from '../licence-schedule';
import { blockedLine, blockedWriteLine, checkLine, elsewhereText } from './LicencePage';
import type { LockAction, LockCard } from './lock-card';
import { LICENCE_EXIT_SCREEN, lockActions } from './lock-card';
import './licence.css';

/**
 * The lock card as drawn (RELAY step 72c), in the Licence page's frame: "Lablo is locked", why,
 * what stays open, the check's line, then Buy, "I already have a licence", "Check now" and
 * Settings. "Exit Lablo?" draws over it while its screen is on top. A kids viewer's card (step
 * 81e2, `who`) has "Who's watching?" in place of Settings, and no "what stays open" line (all of
 * it is in Settings). An offline card (`unchecked`, step 96k3) is titled "Lablo needs the
 * internet", with "Check now" first (the teal one), "Check the connection" next and Buy last; its
 * failed check says the TV still can't reach the internet and where to find out why; one whose
 * licence is past its 60 days without our server (`overdue`) says so, and that it is kept. "Allow this
 * TV's ID" (step 96y) is after Buy while the TV may, with its line under the reason.
 */

/**
 * Why it is locked, in words (`null`, known only from the last start's hint: the trial ended); a
 * TV with no free trial says so (step 78x1b), and a used one that its trial went before (`before`,
 * terms 12.5).
 */
export function lockLine(i18n: AppI18n, reason: LicenceLockReason | null, overdue = false, why?: LicenceView['why'], before = false): string {
  if (reason === 'no-trial') return i18n.t('lock.noTrial');
  if (reason === 'blocked') return blockedLine(i18n, why);
  if (reason === 'unchecked') return i18n.t(overdue ? 'licence.overdue' : 'licence.unchecked');
  return i18n.t(before && reason === 'over' ? 'lock.trialBefore' : 'lock.over');
}

/** "This TV's number: …" (step 94c4; the runtime isolates the ID), or null before the TV has its keys. */
export function tvIdLine(i18n: AppI18n, tvId: string | undefined): string | null {
  return tvId === undefined ? null : i18n.t('licence.tvIdLine', { id: tvId });
}

/** Each button's words and test id; the fourth is "Who's watching?" on a kids viewer's card. */
const LOCK_BUTTONS: Readonly<Record<LockAction, readonly [MessageKey, string]>> = {
  buy: ['lock.buy', 'lock-buy'],
  allow: ['licence.allow', 'lock-allow'],
  have: ['lock.have', 'lock-have'],
  check: ['licence.check', 'lock-check'],
  connection: ['lock.connection', 'lock-connection'],
  settings: ['settings.open', 'lock-settings'],
};

/** The card's title for `reason`. */
function titleKey(reason: LicenceLockReason | null): MessageKey {
  if (reason === 'blocked') return 'lock.blockedTitle';
  return reason === 'unchecked' ? 'lock.offlineTitle' : 'licence.locked';
}

/**
 * The check's line: an offline card's failed check (step 96k3) says the TV still can't reach the
 * internet and to choose "Check the connection" (when the card has it; else the page's line).
 */
function lockCheckLine(i18n: AppI18n, reason: LicenceLockReason | null, check: LicenceCheck, connection: boolean): string | null {
  if (reason === 'unchecked' && check === 'failed' && connection) return i18n.t('lock.stillOffline');
  return checkLine(i18n, check);
}

/** The card as drawn, hook-free. */
export function LockCardView({
  i18n,
  reason,
  check,
  exit,
  button,
  exitButton,
  who = false,
  connection = false,
  allow = false,
  elsewhere = null,
  upgrade = false,
  tvId,
  overdue = false,
  why,
  before = false,
}: {
  i18n: AppI18n;
  /** A used TV: its trial went before (`LicenceView.before`, terms 12.5). */
  before?: boolean | undefined;
  /** Why a blocked TV is blocked (`LicenceView.why`, legal Task 13); absent: not said. */
  why?: LicenceView['why'];
  /** A licence past its days without our server (`LicenceView.overdue`). */
  overdue?: boolean | undefined;
  reason: LicenceLockReason | null;
  check: LicenceCheck;
  /** "Check the connection" can open (step 96k3): an offline card has the button. */
  connection?: boolean;
  /** The card has "Allow this TV's ID" (step 96y), and a line that says what it brings. */
  allow?: boolean;
  /** That the Lablo code's Ones cover other TVs (decision 20, step 90b3: `elsewhereText`), or null. */
  elsewhere?: string | null;
  /** The code holds a One and no Home (`upgradeOffered`, step 96m3, T7): "Buy" says "Upgrade to Home". */
  upgrade?: boolean;
  /** The TV ID a blocked card shows for support (step 94c4). */
  tvId?: string | undefined;
  /** "Exit Lablo?" over it. */
  exit: boolean;
  /** A kids viewer's card (step 81e2). */
  who?: boolean;
  button: (index: number) => ItemBinding;
  exitButton: (index: number) => ItemBinding;
}) {
  const { t } = i18n;
  const line = lockCheckLine(i18n, reason, check, connection);
  const blocked = reason === 'blocked';
  const id = blocked ? tvIdLine(i18n, tvId) : null;
  return (
    <div class="licence__page" data-testid="licence-lock" data-reason={reason ?? 'over'} data-check={check}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-lock-title">
          {t(titleKey(reason))}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__p" data-testid="licence-lock-line">
          {lockLine(i18n, reason, overdue, why, before)}
        </p>
        {blocked && (
          // Where to write, and when we answer (terms 19.5, 19.6).
          <p class="licence__p" data-testid="licence-lock-write">
            {blockedWriteLine(i18n)}
          </p>
        )}
        {allow && reason === 'no-trial' && (
          <p class="licence__p" data-testid="licence-lock-allow">
            {t('lock.noTrialChange')}
          </p>
        )}
        {id !== null && (
          <p class="licence__p" data-testid="licence-lock-tv-id">
            {id}
          </p>
        )}
        {elsewhere !== null && !blocked && (
          <p class="licence__p" data-testid="licence-lock-elsewhere">
            {elsewhere}
          </p>
        )}
        {elsewhere !== null && !blocked && (
          // The fix, one press away (step 96m3, T7).
          <p class="licence__p" data-testid="licence-lock-upgrade">
            {t('licence.upgradeHere')}
          </p>
        )}
        {!who && (
          <p class="licence__p licence__check" data-testid="licence-lock-open">
            {t('lock.open')}
          </p>
        )}
        {line !== null && (
          <p class={check === 'failed' ? 'licence__p licence__check licence__check--warn' : 'licence__p licence__check'} role="status" data-testid="licence-lock-check-line" data-tone={check === 'failed' ? 'warn' : 'info'}>
            {line}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        {lockActions(reason, connection, allow).map((action, i) => {
          const [named, testId] = who && action === 'settings' ? (['viewers.switch', 'lock-who'] as const) : LOCK_BUTTONS[action];
          const words = action === 'buy' && upgrade ? 'licence.upgrade' : named;
          return <Button key={action} label={t(words)} variant={i === 0 ? 'primary' : undefined} {...button(i)} testId={testId} />;
        })}
      </div>
      {exit && (
        <Dialog title={t('exit.title')} message={t('exit.message')} testId="exit-dialog">
          <Button label={t('exit.stay')} {...exitButton(0)} testId="exit-stay" />
          <Button label={t('exit.confirm')} {...exitButton(1)} testId="exit-leave" />
        </Dialog>
      )}
    </div>
  );
}

/**
 * The card on the live navigator (licence.js's screens `licence-lock` and `licence-exit`): the
 * live screen paints it while one of them is on top.
 */
export function LockScreen({ lock, i18n, binding, focus }: { lock: LockCard; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const exit = focus.screen === LICENCE_EXIT_SCREEN;
  // The card's buttons are its own screen's (kept, not the navigator's top): under "Exit Lablo?" they draw as they were, unfocused.
  const buttons = useZone(binding, lock.screen ?? binding.nav.top, 'actions');
  const exitButtons = exit ? useZone(binding, binding.nav.top, 'buttons') : null;
  return (
    <main
      class="licence"
      data-testid="licence-lock-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <LockCardView i18n={i18n} reason={lock.reason.value} check={lock.check.value} exit={exit} button={(i) => buttons.item(i)} exitButton={(i) => exitButtons!.item(i)} who={lock.who} connection={lock.connection} allow={lock.allow.value} elsewhere={lock.view === undefined ? null : elsewhereText(i18n, lock.view.value)} upgrade={lock.view !== undefined && upgradeOffered(lock.view.value)} tvId={lock.view?.value?.tvId} overdue={lock.view?.value?.overdue} why={lock.view?.value?.why} before={lock.view?.value?.before} />
    </main>
  );
}
