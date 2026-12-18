import type { LegalDoc, LegalKeys, LegalText } from '@lablo/protocol/legal-common';
import { LEGAL_FACTS } from '@lablo/protocol/legal-common';
import { LEGAL } from '../i18n/loaded';

/**
 * The terms of use, the privacy policy and the key points in a page's language (RELAY step 84e1).
 * Each language's are a file of their own (./legal-files.ts loads it into ../i18n/loaded.ts's
 * `LEGAL` before a page opens), so settings.js and onboarding.js hold only @lablo/protocol's
 * legal-common.ts, the types and the facts the texts quote. A language whose file hasn't come
 * reads English's, if that is in; the text says which language it is in (`lang`), which the
 * draft's mark follows.
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread.
 */

export type LegalLanguage = keyof typeof LEGAL;

const NO_DOC: LegalDoc = { title: '', sections: [] };

/** What a page shows with no text at all, which never happens: a page opens once its text is in. */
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
    colon: '',
  },
};

/** The legal text a page in `language` shows: its own once its file has come, English's otherwise. */
export function legalText(language: LegalLanguage): LegalText {
  const texts = LEGAL[language] ?? LEGAL.en;
  return texts === undefined ? NO_TEXT : texts.texts(LEGAL_FACTS);
}

/** The key points in `language`, `null` while no file is in. */
export function legalKeys(language: LegalLanguage): LegalKeys | null {
  const texts = LEGAL[language] ?? LEGAL.en;
  return texts === undefined ? null : texts.keys(LEGAL_FACTS);
}
