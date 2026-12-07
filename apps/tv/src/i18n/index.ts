import type { Catalog, I18n, I18nOptions, Language, LocaleSettings } from '@lablo/ui';
import { createI18n, resolveLocale } from '@lablo/ui';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import { LOAD_LIMIT_MS } from '../lazy/lazy-file';
import type { MessageKey } from './en';
import { LANGUAGE_FILES } from './language-files';
import { LOADED } from './loaded';

export type { MessageKey } from './en';

export type AppI18n = I18n<MessageKey>;

/** The languages that are files of their own: every one but English (main.js holds English). */
export type FileLanguage = Exclude<Language, 'en'>;

/**
 * How each language's file loads: a dynamic `import()`, which the TV build makes `<language>.js`.
 * A language with no file shows English: the app has every one since RELAY step 84d, Lablo Lab
 * Arabic alone (./language-files.lab.ts).
 */
export type LanguageFiles = { readonly [L in FileLanguage]?: () => Promise<Catalog<MessageKey>> };

/** The catalogs in now: English always, the others once loaded. */
export type LoadedCatalogs = { readonly en: Catalog<MessageKey> } & { [L in FileLanguage]?: Catalog<MessageKey> };

export interface Languages {
  /** Whether `language`'s catalog is in (English always is). */
  has(language: Language): boolean;
  /**
   * Loads `language`'s file once (a call while it loads waits for the same one) and answers the
   * language that will show: `language`, or `en` when its file failed or took longer than
   * `LOAD_LIMIT_MS`. A failed file is asked for again the next time; one that comes after the
   * limit is still kept.
   */
  load(language: Language): Promise<Language>;
}

const defaultTimers: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

function inCatalogs(loaded: LoadedCatalogs, language: Language): boolean {
  return language === 'en' || loaded[language] !== undefined;
}

/**
 * Catalogs other than English load on demand (RELAY step 61d, ADR-011's amendment): one file per
 * language, so a viewer loads only theirs. `files` loads each; `loaded` is where they go.
 */
export function createLanguages(files: LanguageFiles, loaded: LoadedCatalogs, timers: SchedulerTimers = defaultTimers): Languages {
  const asked: { [L in FileLanguage]?: Promise<Language> } = {};
  const has = (language: Language): boolean => inCatalogs(loaded, language);
  return {
    has,
    load(language) {
      if (language === 'en' || has(language)) return Promise.resolve(language);
      const open = files[language];
      if (open === undefined) return Promise.resolve('en');
      const waiting = asked[language];
      if (waiting !== undefined) return waiting;
      const answer = new Promise<Language>((resolve) => {
        let settled = false;
        let limit: unknown = null;
        const done = (shown: Language): void => {
          if (settled) return;
          settled = true;
          if (limit !== null) timers.clear(limit);
          delete asked[language];
          resolve(shown);
        };
        limit = timers.set(() => done('en'), LOAD_LIMIT_MS);
        let file: Promise<Catalog<MessageKey>>;
        try {
          file = open();
        } catch (error) {
          file = Promise.reject(error);
        }
        file.then(
          (catalog) => {
            loaded[language] = catalog;
            done(language);
          },
          () => done('en'),
        );
      });
      asked[language] = answer;
      return answer;
    },
  };
}

/** The app's: ar.js, fr.js and es.js (./language-files.ts; the lab's has Arabic alone). */
const languages = createLanguages(LANGUAGE_FILES, LOADED);

/** Loads `language`'s catalog for a screen about to paint in it; answers the language that will show. */
export function loadLanguage(language: Language): Promise<Language> {
  return languages.load(language);
}

/** Whether `language`'s catalog is in. */
export function hasLanguage(language: Language): boolean {
  return inCatalogs(LOADED, language);
}

/**
 * `language` in `locale`'s region, so the formats keep the region's (a viewer who picked English
 * on an ar-SA TV gets en-SA). The pseudo-locale and a locale with no region give the bare
 * language.
 */
export function languageTag(language: Language, locale: Pick<LocaleSettings, 'region'>): string {
  return locale.region === '' ? language : `${language}-${locale.region}`;
}

/** English in `locale`'s region: what shows while (or when) its own catalog isn't in. */
export function englishTag(locale: Pick<LocaleSettings, 'region'>): string {
  return languageTag('en', locale);
}

/**
 * The locale a picked language shows in: the TV's own when it is the TV's language (or none is
 * picked), else the picked one in the TV's region (`languageTag`).
 */
export function pickedLocale(tv: LocaleSettings, picked: Language | null, country: string | null): LocaleSettings {
  return picked === null || picked === tv.language ? tv : resolveLocale(languageTag(picked, tv), { country });
}

/**
 * The app's runtime for a locale tag (`ar-SA`, `en-XA`) or resolved settings. A language whose
 * catalog isn't in gives English in the same region (`ar-SA` → `en-SA`, left to right), so no
 * screen paints Arabic layout with English words: a screen calls `loadLanguage` first.
 */
export function appI18n(locale: string | LocaleSettings, options?: I18nOptions): AppI18n {
  const settings = typeof locale === 'string' ? resolveLocale(locale, options) : locale;
  return createI18n(LOADED, hasLanguage(settings.language) ? settings : resolveLocale(englishTag(settings), options), options);
}

/**
 * Each language's own name, for a language switch. Not in the catalogs: a language is offered
 * under its own name in every language (and in en-XA), and the label carries its `lang`.
 */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: 'English', ar: 'العربية', fr: 'Français', es: 'Español' };

/**
 * Each language's own "Choose your language", for onboarding's first screen (RELAY step 84a2). Not
 * in the catalogs, as `LANGUAGE_NAMES`: that screen shows every offered language's title, and
 * loads no language's file for it. (84h's reviewers check the French and the Spanish.)
 */
export const CHOOSE_LANGUAGE: Readonly<Record<Language, string>> = {
  en: 'Choose your language',
  ar: 'اختر لغتك',
  fr: 'Choisissez votre langue',
  es: 'Elija su idioma',
};

/**
 * The language `steps` places after `from` in `languages`, round the list (the gallery's language
 * button, step 84a2). A language not in the list counts as the first, which is what shows for it.
 */
export function stepLanguage(from: Language, steps: number, languages: readonly Language[]): Language {
  const at = Math.max(0, languages.indexOf(from));
  return languages[(at + steps) % languages.length] ?? from;
}
