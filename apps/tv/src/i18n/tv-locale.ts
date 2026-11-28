import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Platform } from '@lablo/platform-api';
import { resolveLocale } from '@lablo/ui';
import type { AppI18n } from './index';
import { appI18n, loadLanguage } from './index';

/**
 * The language of a root over the app (the gate's, step 30c2a; the alerts', step 62a): what the
 * page shows, else the TV's.
 */

/** The TV's locale tag and country. */
export interface TvLocale {
  readonly tag: string;
  readonly country: string | null;
}

/**
 * The TV's locale once its language's catalog is in (step 61d), `null` until then. A TV that
 * can't say gives `en-US`.
 */
export function useTvLocale(platform: Pick<Platform, 'info'>): TvLocale | null {
  const tv = useSignal<TvLocale | null>(null);
  useEffect(() => {
    let closed = false;
    platform.info().then(
      (info) =>
        void loadLanguage(resolveLocale(info.locale, { country: info.country }).language).then(() => {
          if (!closed) tv.value = { tag: info.locale, country: info.country };
        }),
      () => {
        if (!closed) tv.value = { tag: 'en-US', country: null };
      },
    );
    return () => {
      closed = true;
    };
  }, [platform]);
  return tv.value;
}

/**
 * The UI's language as the page shows it (`<html lang>`, which onboarding and the live screen
 * set from the language picked, once its catalog is in), else the TV's, in the TV's region.
 */
export function pageI18n(tv: TvLocale): AppI18n {
  const page = document.documentElement.lang;
  return appI18n(resolveLocale(page === '' ? tv.tag : page, { country: tv.country }));
}
