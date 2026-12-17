/**
 * The terms of use and the privacy policy (RELAY step 40d), in English, Arabic, French and Spanish
 * (step 84e3), put together for the web app's `/terms` and `/privacy` pages, its home and buy
 * pages, an e2e spec and the tests. The words are ./legal-en.ts's, ./legal-ar.ts's, ./legal-fr.ts's
 * and ./legal-es.ts's, the types, the draft's flag and the facts ./legal-common.ts's: step 84e1
 * split them so the TV takes each language's text with its language's file. The TV never imports
 * this file (it would hold every language).
 *
 * Imports only those parts, which import nothing (zod stays out of the TV and the e2e spec).
 */
import type { LegalChrome, LegalDoc, LegalDocId, LegalLang, LegalText } from './legal-common';
import { LEGAL_FACTS } from './legal-common';
import { arabicLegal } from './legal-ar';
import { englishLegal } from './legal-en';
import { spanishLegal } from './legal-es';
import { frenchLegal } from './legal-fr';

export type { BuyerMailFacts, LegalChrome, LegalDoc, LegalDocId, LegalFacts, LegalLang, LegalSection, LegalText, LegalTexts } from './legal-common';
export { BUYER_MAIL_FACTS, EMAIL_CONFIRM_HOURS, LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_UPDATED, LICENCE_TERMS, RELAY_ROOM_LIMITS, REPORTS_TERMS, RETENTION_DAYS } from './legal-common';

const TEXTS: Readonly<Record<LegalLang, LegalText>> = {
  en: englishLegal(LEGAL_FACTS),
  ar: arabicLegal(LEGAL_FACTS),
  fr: frenchLegal(LEGAL_FACTS),
  es: spanishLegal(LEGAL_FACTS),
};

/** The legal text's languages, in the website's order. */
export const LEGAL_LANGS: readonly LegalLang[] = ['en', 'ar', 'fr', 'es'];

export const LEGAL_DOCS: Readonly<Record<LegalLang, Readonly<Record<LegalDocId, LegalDoc>>>> = { en: TEXTS.en.docs, ar: TEXTS.ar.docs, fr: TEXTS.fr.docs, es: TEXTS.es.docs };

export const LEGAL_CHROME: Readonly<Record<LegalLang, LegalChrome>> = { en: TEXTS.en.chrome, ar: TEXTS.ar.chrome, fr: TEXTS.fr.chrome, es: TEXTS.es.chrome };

export function legalDoc(lang: LegalLang, id: LegalDocId): LegalDoc {
  return LEGAL_DOCS[lang][id];
}
