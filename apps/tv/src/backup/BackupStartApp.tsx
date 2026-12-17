import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo } from 'preact/hooks';
import type { Platform } from '@lablo/platform-api';
import type { Focus, ItemBinding, Language, LocaleSettings } from '@lablo/ui';
import { Button, Spinner, connectRemote, resolveLocale, useFocus, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { appI18n, loadLanguage, pickedLocale } from '../i18n';
import type { BackupStart } from './backup-start';
import { BACKUP_START_ZONE } from './backup-start';
import '../onboarding/onboarding.css';

/**
 * "Welcome back" (RELAY step 32c2), in onboarding's panel and the restored profile's language: its
 * one line about files to send again from the phone, one about sources that need their login again
 * (step 32d4b), "Continue". The root carries the focus as onboarding's does (`data-screen`,
 * `data-zone`, `data-index`), for the e2e's remote driver.
 */
export function BackupStartView({ start, i18n, item, focus }: { start: BackupStart; i18n: AppI18n; item: ItemBinding; focus: Pick<Focus, 'zone' | 'index'> }) {
  const { t } = i18n;
  const shownIn = i18n.locale.pseudo ? 'pseudo' : i18n.locale.language;
  const files = start.files.value;
  const logins = start.logins.value;
  const guides = start.guides.value;
  return (
    <main
      class="onboarding"
      data-testid="backup-start"
      data-screen="welcome"
      data-zone={focus.zone}
      data-index={focus.index}
      data-language={shownIn}
      data-sources={start.sources.value}
      data-files={files}
      data-logins={logins}
      data-guides={guides}
    >
      <div class="onboarding__panel">
        <h1 class="onboarding__title" data-testid="backup-title">
          {t('backup.welcomeTitle')}
        </h1>
        {/* "Your channels are loading now" only when one will: a file is sent again, a login given again (step 32d4b). */}
        <p class="onboarding__text" data-testid="backup-body">
          {start.sources.value > files + logins ? t('backup.welcomeBody') : t('backup.welcomeBack')}
        </p>
        {files > 0 && (
          <p class="onboarding__note" data-testid="backup-files">
            {t('backup.welcomeFiles', { settings: t('settings.title'), sources: t('sources.title'), add: t('sources.addPhone') })}
          </p>
        )}
        {logins > 0 && (
          <p class="onboarding__note" data-testid="backup-logins">
            {t('backup.welcomeLogins', { n: logins, settings: t('settings.title'), sources: t('sources.title') })}
          </p>
        )}
        {guides > 0 && (
          <p class="onboarding__note" data-testid="backup-guides">
            {logins > 0
              ? t('backup.welcomeGuides', { n: guides, settings: t('settings.title'), guides: t('guides.title') })
              : t('backup.welcomeGuidesNext', { n: guides, settings: t('settings.title'), guides: t('guides.title') })}
          </p>
        )}
        <div class="onboarding__actions">
          <Button label={t('backup.continue')} variant="primary" {...item} testId="backup-continue" />
        </div>
      </div>
    </main>
  );
}

function BackupStartScreen({ start, i18n }: { start: BackupStart; i18n: AppI18n }) {
  // Re-renders on each focus change (the button's state).
  const focus = useFocus(start.binding);
  const zone = useZone(start.binding, start.binding.nav.top, BACKUP_START_ZONE);
  return <BackupStartView start={start} i18n={i18n} item={zone.item(0)} focus={focus} />;
}

/** The TV's own locale, as the platform reports it. */
export interface TvLocale {
  readonly tag: string;
  readonly country: string | null;
}

/**
 * The start's locale: the restored language (`picked`; `null`: the TV's) in the TV's region, as the
 * live screen does.
 */
export function startLocale(tv: TvLocale, picked: Language | null): LocaleSettings {
  return pickedLocale(resolveLocale(tv.tag, { country: tv.country }), picked, tv.country);
}

/**
 * The screen once the TV's locale and the restored language's file are in, setting `<html lang dir>`
 * and the remote's LEFT/RIGHT before it is painted; the start's spinner until then.
 */
export function BackupStartApp({ platform, start }: { platform: Platform; start: BackupStart }) {
  const tv = useSignal<TvLocale | null>(null);
  useEffect(() => {
    let closed = false;
    const keep = (locale: TvLocale): void => {
      void loadLanguage(resolveLocale(locale.tag, { country: locale.country }).language).then(() => {
        if (!closed) tv.value = locale;
      });
    };
    platform.info().then(
      (info) => keep({ tag: info.locale, country: info.country }),
      () => keep({ tag: 'en-US', country: null }),
    );
    return () => {
      closed = true;
    };
  }, [platform]);
  const known = tv.value;
  const shown = start.screen.value !== null;
  const picked = start.language.value;
  const i18n = useMemo(() => (known === null || !shown ? null : appI18n(startLocale(known, picked))), [known, shown, picked]);
  useLayoutEffect(() => {
    if (i18n === null) return;
    start.nav.setDir(i18n.locale.dir);
    document.documentElement.lang = i18n.locale.tag;
    document.documentElement.dir = i18n.locale.dir;
  }, [start, i18n]);
  useEffect(() => connectRemote({ platform, nav: start.nav, target: window }), [platform, start]);

  if (i18n === null) {
    return (
      <main class="onboarding" data-testid="onboarding" data-ready="false">
        <Spinner size="l" />
      </main>
    );
  }
  return <BackupStartScreen start={start} i18n={i18n} />;
}
