import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import type { AppI18n } from '../../i18n';
import type { AllowScreen, AllowState } from './allow';
import './licence.css';

/**
 * "Allow this TV's ID" as drawn (RELAY step 96y, S6; allow.ts), in the Licence page's frame: what
 * the ID is for, that it never leaves the TV, the run's line, then "Allow" and "Not now". The
 * words are counsel's drafts (`COUNSEL_PENDING`, apps/tv/src/i18n/counsel.ts).
 */

/** The run's line (`null`: none). */
export function allowLine(i18n: AppI18n, state: AllowState): string | null {
  if (state === 'allowing') return i18n.t('licence.allowing');
  if (state === 'no-id') return i18n.t('licence.allowNoId');
  return state === 'failed' ? i18n.t('licence.allowFailed') : null;
}

/** The screen as drawn, hook-free. */
export function AllowScreenView({ i18n, state, button }: { i18n: AppI18n; state: AllowState; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const line = allowLine(i18n, state);
  const warn = state === 'failed' || state === 'no-id';
  return (
    <div class="licence__page" data-testid="licence-allow" data-state={state}>
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-allow-title">
          {t('licence.allowTitle')}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__p" data-testid="licence-allow-body">
          {t('licence.allowBody')}
        </p>
        <p class="licence__p" data-testid="licence-allow-id">
          {t('licence.allowId')}
        </p>
        {line !== null && (
          <p class={warn ? 'licence__p licence__check licence__check--warn' : 'licence__p licence__check'} role="status" data-testid="licence-allow-line" data-tone={warn ? 'warn' : 'info'}>
            {line}
          </p>
        )}
      </div>
      <div class="licence__buttons">
        <Button label={t('licence.allowYes')} variant="primary" {...button(0)} testId="licence-allow-yes" />
        <Button label={t('licence.allowNo')} {...button(1)} testId="licence-allow-no" />
      </div>
    </div>
  );
}

/** The screen on the live navigator. */
export function AllowScreenOn({ allow, i18n, binding, focus }: { allow: AllowScreen; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return (
    <main
      class="licence"
      data-testid="licence-allow-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <AllowScreenView i18n={i18n} state={allow.state.value} button={(i) => buttons.item(i)} />
    </main>
  );
}
