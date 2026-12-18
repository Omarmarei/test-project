import type { Language } from '@lablo/ui';
import type { LegalFile } from '../i18n/loaded';
import { LEGAL } from '../i18n/loaded';

/**
 * Main's loader of the terms of use, the privacy policy and the ten key points: a lazy file for each
 * language (legal-en.js, legal-ar.js, legal-fr.js and legal-es.js; ./legal-en.ts and the others), apart
 * from the language's catalog, which every start in it loads. Setup asks for it with the language picked
 * (the agreement shows it), and Settings when "About Lablo" opens. The file comes with the app.
 */
const FILES: { readonly [L in Language]: () => Promise<{ readonly FILE: LegalFile }> } = {
  en: () => import('./legal-en'),
  ar: () => import('./legal-ar'),
  fr: () => import('./legal-fr'),
  es: () => import('./legal-es'),
};

/** Resolves once `language`'s legal text is in `LEGAL`; rejects when its file doesn't load (the next call asks again). */
export function loadLegal(language: Language): Promise<unknown> {
  return LEGAL[language] !== undefined
    ? Promise.resolve()
    : FILES[language]().then((file) => {
        LEGAL[language] = file.FILE;
      });
}
