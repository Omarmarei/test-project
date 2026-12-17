import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../../i18n';
import type { LicenceView } from '../licence-schedule';
import type { SureAct, SureScreen, SureState } from './sure';
import { sureActions } from './sure';
import './licence.css';

/** "Are you sure?" as drawn (sure.ts), in the Licence page's frame: what happens, the run's line, then the two buttons. */

const DAY = 86_400_000;

/** Each act's title, first paragraph, and its two buttons. */
const WORDS: Readonly<Record<SureAct, readonly [MessageKey, MessageKey, MessageKey, MessageKey]>> = {
  refund: ['licence.refundTitle', 'licence.refundBody', 'licence.refundYes', 'licence.refundNo'],
  renew: ['licence.renewTitle', 'licence.renewBody', 'licence.renew', 'action.cancel'],
};

/** The second paragraph: the last whole day to ask for the money (`null`: not known), or what to do with the new code. */
export function sureNote(i18n: AppI18n, act: SureAct, view: LicenceView | null): string | null {
  if (act === 'renew') return i18n.t('licence.renewNext');
  const refund = view === null ? undefined : view.refund;
  return refund !== undefined && refund.state === 'open' ? i18n.t('licence.refundUntil', { date: i18n.date(new Date(refund.until - DAY), 'full') }) : null;
}

/** The run's line (`null`: none). */
export function sureLine(i18n: AppI18n, act: SureAct, state: SureState, until: number | null): string | null {
  const { t } = i18n;
  if (state === 'running') return t(act === 'refund' ? 'licence.refundAsking' : 'licence.making');
  if (state === 'late') return t('licence.refundLate');
  if (state === 'capped' && until !== null) return t('licence.removeCapped', { date: i18n.date(new Date(until), 'full') });
  return state === 'failed' ? t(act === 'refund' ? 'licence.refundFailed' : 'licence.makeFailed') : null;
}

/** The screen as drawn, hook-free. */
export function SureScreenView({ i18n, act, state, until, view, button }: { i18n: AppI18n; act: SureAct; state: SureState; until: number | null; view: LicenceView | null; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const [title, body, yes, no] = WORDS[act];
  const note = sureNote(i18n, act, view);
  const line = sureLine(i18n, act, state, until);
  const warn = state !== 'running';
  const actions = sureActions(state);
  return (
    <div class="licence__page" data-testid="licence-sure" data-act={act} data-state={state}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-sure-title">
          {t(title)}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__p" data-testid="licence-sure-body">
          {t(body)}
        </p>
        {note !== null && (
          <p class="licence__p" data-testid="licence-sure-note">
            {note}
          </p>
        )}
        {line !== null && (
          <p class={warn ? 'licence__p licence__check licence__check--warn' : 'licence__p licence__check'} role="status" data-testid="licence-sure-line" data-tone={warn ? 'warn' : 'info'}>
            {line}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        {actions.map((action, i) =>
          action === 'yes' ? (
            <Button key={action} label={t(yes)} variant="primary" {...button(i)} testId="licence-sure-yes" />
          ) : (
            <Button key={action} label={t(actions.length === 1 ? 'action.close' : no)} {...button(i)} testId="licence-sure-no" />
          ),
        )}
      </div>
    </div>
  );
}

/** The screen on the live navigator. */
export function SureScreenOn({ sure, view, i18n, binding, focus }: { sure: SureScreen; view: LicenceView | null; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-sure-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <SureScreenView i18n={i18n} act={sure.act.value} state={sure.state.value} until={sure.until.value} view={view} button={(i) => buttons.item(i)} />
    </main>
  );
}
