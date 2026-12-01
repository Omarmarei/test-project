import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import { codeGroups } from '../../backup/code-groups';
import type { AppI18n } from '../../i18n';
import type { LicencePage } from './licence-page';
import './licence.css';

/**
 * The Lablo code (RELAY step 73a), licence.js's screen over the Licence page: the code in groups
 * of four (data: left to right in both languages, never translated), what it is for, where to see
 * it again, and "Done". Back closes it too.
 */

/** The screen as drawn, hook-free. */
export function CodeScreenView({ i18n, code, button }: { i18n: AppI18n; code: string; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <div class="licence__page" data-testid="licence-code">
      <header class="licence__header">
        <h1 class="licence__title" data-testid="licence-code-title">
          {t('licence.codeTitle')}
        </h1>
      </header>
      <div class="licence__body">
        <p class="licence__code" dir="ltr" translate={false} data-testid="licence-code-value" data-code={code}>
          {codeGroups(code)}
        </p>
        <p class="licence__p" data-testid="licence-code-body">
          {t('licence.codeBody')}
        </p>
        <p class="licence__p licence__check" data-testid="licence-code-later">
          {t('licence.codeLater')}
        </p>
      </div>
      <div class="licence__buttons">
        <Button label={t('licence.codeDone')} variant="primary" {...button(0)} testId="licence-code-done" />
      </div>
    </div>
  );
}

/** The screen on the live navigator: the page's code while it shows. */
export function CodeScreen({ page, i18n, binding, focus }: { page: LicencePage; i18n: AppI18n; binding: FocusBinding; focus: Focus }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  const code = page.code.value;
  return (
    <main
      class="licence"
      data-testid="licence-code-screen"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      {code !== null && <CodeScreenView i18n={i18n} code={code} button={(i) => buttons.item(i)} />}
    </main>
  );
}
