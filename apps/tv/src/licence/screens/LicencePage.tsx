import { LEGAL_CONTACT, LICENCE_TERMS } from '@lablo/protocol/legal-common';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import { PASS_NOTICE_DAYS, licenceDaysLeft } from '../licence-chip';
import type { LicenceView } from '../licence-schedule';
import { onesElsewhere } from '../licence-schedule';
import { upgradeOffered } from './buy';
import type { HouseholdMaking } from './household';
import { householdLine } from './household';
import type { LicenceAction, LicenceCheck, LicencePage } from './licence-page';
import { LICENCE_SEAT_LIMIT, licenceActions } from './licence-page';
import './licence.css';

/**
 * Settings › "Licence" as drawn (RELAY step 72b): the title, the state's heading and its line,
 * the TVs on the licence (when it has any), the household's line (step 73a), the check's line,
 * then "Buy a licence" when offered (first since step 96k2), the Lablo code's buttons (73a,
 * 73b1), "Check now" and "Close". "Allow this TV's ID" (step 96y) comes after Buy.
 */

/** Each button's words, test id and look. */
const BUTTONS: Readonly<Record<LicenceAction, readonly [MessageKey, string, 'primary' | undefined]>> = {
  // Buy is the primary button (step 96k2, T3); with none, the page has no primary button.
  buy: ['licence.buy', 'licence-buy', 'primary'],
  allow: ['licence.allow', 'licence-allow-open', undefined],
  make: ['licence.make', 'licence-make', undefined],
  add: ['licence.add', 'licence-add', undefined],
  // The lock card's words with no seat; a seated TV whose code isn't kept says "Type your Lablo code" (step 96l3, T12).
  join: ['lock.have', 'licence-join', undefined],
  show: ['licence.show', 'licence-show', undefined],
  tvs: ['licence.tvs', 'licence-tvs', undefined],
  renew: ['licence.renew', 'licence-renew', undefined],
  refund: ['licence.refund', 'licence-refund', undefined],
  copy: ['licence.copy', 'licence-copy', undefined],
  check: ['licence.check', 'licence-check', undefined],
  close: ['action.close', 'licence-close', undefined],
};

export interface LicenceText {
  readonly heading: string;
  readonly line: string;
  /** "TVs on your Lablo code: 2 of 5", or null with none. */
  readonly seats: string | null;
  /** That the code's Ones cover other TVs (`elsewhereText`), or null. */
  readonly elsewhere: string | null;
}

/**
 * That the Lablo code's One covers another TV (or its Ones other TVs) when this TV is in its trial
 * or locked on a code holding Ones (decision 20, RELAY step 90b3: `onesElsewhere`); null otherwise.
 * The Licence page, the lock card and the Buy screen say it.
 */
export function elsewhereText(i18n: AppI18n, view: LicenceView | null): string | null {
  const ones = onesElsewhere(view);
  if (ones === 0) return null;
  return i18n.t(ones === 1 ? 'licence.oneElsewhere' : 'licence.onesElsewhere');
}

/**
 * The days left and the end's date, or that it ended (a trial or a pass past its end, before the
 * worker's run locks it): `over`, the trial's or the pass's words.
 */
function leftLine(i18n: AppI18n, view: LicenceView, clock: number, ends: number, over: MessageKey): string {
  const days = licenceDaysLeft(view, clock);
  return days === 0 ? i18n.t(over) : i18n.t('licence.left', { n: days, date: i18n.date(new Date(ends), 'full') });
}

/** The working days within which we answer an objection to a block (terms 19.6). */
export const BLOCK_ANSWER_DAYS = 5;

/** Each reason for a block in words (terms 19.2 and 19.5; legal Task 13). */
const BLOCKED_WHY: Readonly<Record<NonNullable<LicenceView['why']>, MessageKey>> = {
  order: 'licence.blockedOrder',
  notice: 'licence.blockedNotice',
  security: 'licence.blockedSecurity',
  misuse: 'licence.blockedMisuse',
};

/** Each reason for a warning in words (terms 20.3; legal Task 13). */
const WARN_WHY: Readonly<Record<NonNullable<LicenceView['why']>, MessageKey>> = {
  order: 'licence.warnOrder',
  notice: 'licence.warnNotice',
  security: 'licence.warnSecurity',
  misuse: 'licence.warnMisuse',
};

/**
 * A warning on the TV or its household (terms 20.3: the reason and the time to put it right), or
 * null: the reason, the date, what may follow and where to write. It takes the place of the
 * state's own line while it runs.
 */
export function warnLine(i18n: AppI18n, view: LicenceView): string | null {
  const notice = view.notice;
  if (notice === undefined || notice.kind !== 'warn') return null;
  return `${i18n.t(WARN_WHY[notice.why])} ${i18n.t('licence.warnUntil', { date: i18n.date(new Date(notice.until), 'full'), email: LEGAL_CONTACT })}`;
}

/** Why the TV is blocked (the token's `why`), or that it is, for a block without a reason. */
export function blockedLine(i18n: AppI18n, why: LicenceView['why']): string {
  return i18n.t(why === undefined ? 'licence.blocked' : BLOCKED_WHY[why]);
}

/** Where to write about a block, and that we answer within 5 working days (terms 19.5, 19.6). */
export function blockedWriteLine(i18n: AppI18n): string {
  return i18n.t('licence.blockedWrite', { email: LEGAL_CONTACT, days: i18n.number(BLOCK_ANSWER_DAYS) });
}

/**
 * Why it is locked: not checked for too long (a licence: no internet for more than 60 days), no free trial on this TV (step 78x1b), else the
 * trial ended (decision 20, step 90b3: a pass voucher runs past the trial, and a licence refunded
 * or moved leaves the TV its own trial, so a TV locked `over` is always past its trial: its own, or
 * one before this install, `before`, terms 12.5).
 */
function lockedLine(i18n: AppI18n, view: LicenceView): string {
  const { reason } = view;
  if (reason === 'no-trial') return i18n.t('licence.noTrial');
  if (reason === 'blocked') return `${blockedLine(i18n, view.why)} ${blockedWriteLine(i18n)}`;
  if (reason === 'unchecked') return i18n.t(view.overdue === true ? 'licence.overdue' : 'licence.unchecked');
  // A used TV: the server ended a trial this install would still run (terms 12.5).
  return i18n.t(view.before === true && reason === 'over' ? 'licence.trialBefore' : 'licence.over');
}

/**
 * The state in words at `clock` (the TV's: the days count on the trusted clock, as the chip's). A
 * warning (`warnLine`) takes the line's place, after a locked TV's own line.
 */
export function licenceText(i18n: AppI18n, view: LicenceView | null, clock: number): LicenceText {
  const text = stateText(i18n, view, clock);
  const warned = view === null ? null : warnLine(i18n, view);
  if (warned === null) return text;
  return { ...text, line: view?.state === 'locked' ? `${text.line} ${warned}` : warned };
}

function stateText(i18n: AppI18n, view: LicenceView | null, clock: number): LicenceText {
  const { t } = i18n;
  if (view === null) return { heading: t('licence.unknown'), line: t('licence.unknownLine'), seats: null, elsewhere: null };
  const seats = view.seats > 0 ? t('licence.seats', { n: view.seats, max: LICENCE_SEAT_LIMIT }) : null;
  const elsewhere = elsewhereText(i18n, view);
  if (view.state === 'trial') return { heading: t('licence.trial'), line: view.ends === null ? t('licence.over') : leftLine(i18n, view, clock, view.ends, 'licence.over'), seats, elsewhere };
  if (view.state === 'licensed') {
    // Legal Task 13: a licence from a code the panel stopped (terms 9.3) says when it ends and where to write.
    const stop = view.notice;
    const line = stop?.kind !== 'stopping' ? null : t('licence.stopping', { date: i18n.date(new Date(stop.until), 'full'), email: LEGAL_CONTACT });
    // Decision 20 (step 90b3): a One or a Home, paid once; a pass voucher ends.
    if (view.ends === null) return view.kind === 'one' ? { heading: t('licence.one'), line: line ?? t('licence.oneLine'), seats, elsewhere } : { heading: t('licence.home'), line: line ?? t('licence.homeLine'), seats, elsewhere };
    const days = licenceDaysLeft(view, clock);
    return { heading: t('licence.pass'), line: line ?? (days > PASS_NOTICE_DAYS ? t('licence.until', { date: i18n.date(new Date(view.ends), 'full') }) : leftLine(i18n, view, clock, view.ends, 'licence.passOver')), seats, elsewhere };
  }
  if (view.state === 'locked') return { heading: t('licence.locked'), line: lockedLine(i18n, view), seats, elsewhere };
  // The terms' "Free trial": with payments off there is no countdown, but a TV that goes trialDays without our server locks.
  return { heading: t('licence.exempt'), line: t('licence.exemptLine', { days: LICENCE_TERMS.trialDays }), seats, elsewhere };
}

/** "Check now"'s line: none before a check, "Checking…", then how it went. */
export function checkLine(i18n: AppI18n, check: LicenceCheck): string | null {
  if (check === 'checking') return i18n.t('licence.checking');
  if (check === 'checked') return i18n.t('licence.checked');
  return check === 'failed' ? i18n.t('licence.checkFailed') : null;
}

/**
 * The page as drawn, hook-free. `household`: the page has the Lablo code's button (a host, step
 * 73a); `making`: how "Make a Lablo code" went; `buy`: it has a Buy screen, `bought`: a purchase
 * or a voucher worked (step 74a3).
 */
export function LicencePageView({
  i18n,
  view,
  check,
  clock,
  button,
  household = false,
  making = 'idle',
  adding = false,
  buy = false,
  allow = false,
  bought = false,
  copy = false,
}: {
  i18n: AppI18n;
  view: LicenceView | null;
  check: LicenceCheck;
  clock: number;
  button: (index: number) => ItemBinding;
  household?: boolean;
  making?: HouseholdMaking;
  adding?: boolean;
  buy?: boolean;
  /** "Allow this TV's ID" can open (step 96y). */
  allow?: boolean;
  bought?: boolean;
  /** "Your copy of the contract" can show (`LicencePage.copyable`). */
  copy?: boolean;
}) {
  const { t } = i18n;
  const text = licenceText(i18n, view, clock);
  // A licence goes on while our server is down: that is the failed check's line.
  const down = view !== null && view.state === 'licensed' && view.reach === 'us-down';
  const line = down && check === 'failed' ? null : checkLine(i18n, check);
  // A blocked TV with no code has none of the code's buttons (step 94c4): no line about what one is for.
  const codeless = view !== null && view.reason === 'blocked' && view.seats === 0;
  const home = household && !codeless ? householdLine(i18n, view, making, adding) : null;
  const actions = licenceActions(view, household, buy, allow, copy);
  return (
    <div class="licence__page" data-testid="licence" data-state={view === null ? 'unknown' : view.state} data-reason={view === null || view.reason === null ? '' : view.reason} data-check={check}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-title">
          {t('settings.licence')}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__heading" data-testid="licence-heading">
          {text.heading}
        </p>
        <p class="licence__p" data-testid="licence-line">
          {text.line}
        </p>
        {text.elsewhere !== null && (
          <p class="licence__p" data-testid="licence-elsewhere">
            {text.elsewhere}
          </p>
        )}
        {text.elsewhere !== null && (
          // The fix, one press away on Buy (step 96m3, T7).
          <p class="licence__p" data-testid="licence-upgrade-line">
            {t('licence.upgradeHere')}
          </p>
        )}
        {text.seats !== null && (
          <p class="licence__p" data-testid="licence-seats">
            {text.seats}
          </p>
        )}
        {home !== null &&
          (home.tone === null ? (
            <p class="licence__p" data-testid="licence-household-line">
              {home.text}
            </p>
          ) : (
            <p class={home.tone === 'warn' ? 'licence__p licence__check licence__check--warn' : 'licence__p licence__check'} role="status" data-testid="licence-household-line" data-tone={home.tone}>
              {home.text}
            </p>
          ))}
        {down && (
          <p class="licence__p licence__check" role="status" data-testid="licence-us-down">
            {t('licence.usDown')}
          </p>
        )}
        {line !== null && (
          <p class={check === 'failed' ? 'licence__p licence__check licence__check--warn' : 'licence__p licence__check'} role="status" data-testid="licence-check-line" data-tone={check === 'failed' ? 'warn' : 'info'}>
            {line}
          </p>
        )}
        {bought && (
          <p class="licence__p licence__check" role="status" data-testid="licence-bought-line">
            {t('licence.thanks')}
          </p>
        )}
        {view !== null && view.refund !== undefined && view.refund.state === 'asked' && (
          <p class="licence__p licence__check" role="status" data-testid="licence-refund-line">
            {t('licence.refundAsked')}
          </p>
        )}
        {view !== null && view.tvId !== undefined && (
          <p class="licence__p" data-testid="licence-tv-id">
            {t('licence.tvIdLine', { id: view.tvId })}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        {actions.map((action, i) => {
          const [words, testId, variant] = BUTTONS[action];
          // Every TV on a code holding a One and no Home is offered the upgrade in Home's place (step
          // 90c2), covered or not: the button says so (step 96m3, T7; the Buy screen still lists a One).
          const shown = action === 'buy' && upgradeOffered(view) ? 'licence.upgrade' : action === 'join' && view !== null && view.seats > 0 ? 'licence.join' : words;
          return <Button key={action} label={t(shown)} variant={variant} {...button(i)} testId={testId} />;
        })}
      </div>
    </div>
  );
}

/**
 * The page on the live navigator (licence.js's `Screen`): the live screen paints it while it is on
 * top. Its days count on the time of each paint (an answer paints it again), not on a time the
 * live screen gave earlier: a pass ending in 3 days read 4 a few seconds after its answer.
 */
export function LicenceScreen({ page, i18n, binding, focus }: { page: LicencePage; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <LicencePageView i18n={i18n} view={page.view.value} check={page.check.value} clock={Date.now()} button={(i) => buttons.item(i)} household={page.household} making={page.making.value} adding={page.adding.value} buy={page.buy !== null} allow={page.allow} bought={page.bought.value} copy={page.copyable} />
    </main>
  );
}
