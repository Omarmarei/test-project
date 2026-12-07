import type { LegalDoc, LegalText } from '@lablo/protocol/legal-common';
import { LEGAL_FACTS } from '@lablo/protocol/legal-common';
import { LEGAL } from '../i18n/loaded';

/**
 * Settings › "About Lablo"'s terms of use and privacy policy in a page's language (RELAY step
 * 84e1). Each language's text came with its language's file, as its catalog did (English with
 * en-settings.js, Arabic with ar.js: ../i18n/loaded.ts's `LEGAL`), so settings.js holds only
 * @lablo/protocol's legal-common.ts, the types and the facts the texts quote. A language with no
 * text of its own reads English's (French and Spanish until step 84e3); the text says which
 * language it is in (`lang`), which the draft's mark follows.
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread.
 */

export type LegalLanguage = keyof typeof LEGAL;

const NO_DOC: LegalDoc = { title: '', sections: [] };

/** What a page shows with no text at all, which never happens: main keeps English before Settings opens. */
const NO_TEXT: LegalText = {
  lang: 'en',
  docs: { terms: NO_DOC, privacy: NO_DOC },
  chrome: {
    about: '',
    aboutLine: '',
    disclaimer: [],
    credits: [],
    version: '',
    terms: '',
    termsHint: '',
    privacy: '',
    privacyHint: '',
    previous: '',
    next: '',
    close: '',
    pageOf: () => '',
    updated: '',
    contact: '',
    switchTo: '',
    switchLabel: '',
  },
};

/** The legal text a page in `language` shows: its own once its file has come, English's otherwise. */
export function legalText(language: LegalLanguage): LegalText {
  const texts = LEGAL[language] ?? LEGAL.en;
  return texts === undefined ? NO_TEXT : texts(LEGAL_FACTS);
}
