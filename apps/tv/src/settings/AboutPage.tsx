import type { FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { draftView, local, paragraphView, textOf } from '../legal/DocPage';
import type { AboutPage } from './about-page';
import { ABOUT_ROWS } from './about-page';

/**
 * Settings › "About Lablo" as drawn (RELAY step 40d): the list (the row's name and the line under
 * it) and the info page (version and disclaimer). A document's page is ../legal/DocPage.tsx's, and so
 * is how the legal text's words are drawn.
 */

function rowClass(item: ItemBinding): string {
  return item.state === 'focused' ? 'settings__row is-focused' : item.state === 'memory' ? 'settings__row is-memory' : 'settings__row';
}

/** The list's rows' words. */
export function aboutRowText(i18n: AppI18n, row: (typeof ABOUT_ROWS)[number]): { name: string; hint: string } {
  const chrome = textOf(i18n).chrome;
  // The first row's own TV words (step 96d, G6): the list's title already says "About Lablo".
  if (row === 'info') return { name: i18n.t('about.infoRow'), hint: local(i18n, chrome.aboutLine) };
  return row === 'terms' ? { name: local(i18n, chrome.terms), hint: local(i18n, chrome.termsHint) } : { name: local(i18n, chrome.privacy), hint: local(i18n, chrome.privacyHint) };
}

/** The list as drawn, hook-free: the version at its header's end (step 96d, G6), when the app has one. */
export function AboutListView({ i18n, item, version = null }: { i18n: AppI18n; item: (index: number) => ItemBinding; version?: string | null }) {
  const { t } = i18n;
  return (
    <div class="settings__page" data-testid="about">
      <header class="settings__header">
        <h1 class="settings__title">{t('settings.about')}</h1>
        {version === null ? null : (
          // One text, so the pseudo-locale wraps it whole (numbers joined by dots keep their order in Arabic).
          <span class="settings__end" data-testid="about-version-line">
            {t('about.versionLine', { version })}
          </span>
        )}
      </header>
      <div class="settings__items" role="menu" data-count={ABOUT_ROWS.length}>
        {ABOUT_ROWS.map((row, n) => {
          const binding = item(n);
          const text = aboutRowText(i18n, row);
          return (
            <div key={row} class={rowClass(binding)} role="menuitem" data-testid={`about-row-${row}`} data-state={binding.state} onMouseMove={binding.onHover} onClick={binding.onPress}>
              <div class="settings__top">
                <span class="settings__name">{text.name}</span>
              </div>
              <span class="settings__hint">{text.hint}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The info page as drawn, hook-free. */
export function AboutInfoView({ i18n, version, tvId = null, button }: { i18n: AppI18n; version: string | null; tvId?: string | null; button: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const legal = textOf(i18n);
  const chrome = legal.chrome;
  return (
    <div class="settings__page help" data-testid="about-info">
      <header class="settings__header">
        <h1 class="settings__title">{local(i18n, chrome.about)}</h1>
      </header>
      <div class="help__body">
        {draftView(i18n, legal)}
        {version === null ? null : (
          <p class="help__p help__mail" data-testid="about-version">
            <span>{local(i18n, chrome.version)} </span>
            <span class="help__address" dir="ltr" translate={false}>
              {version}
            </span>
          </p>
        )}
        {tvId === null ? null : (
          <p class="help__p help__mail" data-testid="about-tv-id">
            <span>{t('settings.tvId')} </span>
            <span class="help__address" dir="ltr" translate={false}>
              {tvId}
            </span>
          </p>
        )}
        {chrome.disclaimer.map((text, n) => paragraphView(i18n, text, n))}
        {chrome.credits.map((text, n) => (
          <p key={`credit-${n}`} class="help__p help__credits" data-testid="about-credits">
            {local(i18n, text)}
          </p>
        ))}
      </div>
      <div class="help__buttons">
        <Button label={t('action.close')} variant="primary" {...button(0)} testId="about-close" />
      </div>
    </div>
  );
}

export function AboutListPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: AboutPage }) {
  const zone = useZone(binding, binding.nav.top, 'rows');
  return <AboutListView i18n={i18n} item={(i) => zone.item(i)} version={page.version} />;
}

export function AboutInfoPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: AboutPage }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  return <AboutInfoView i18n={i18n} version={page.version} tvId={page.tvId()} button={(i) => buttons.item(i)} />;
}
