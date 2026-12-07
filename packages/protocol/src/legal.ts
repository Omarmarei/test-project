/**
 * The terms of use and the privacy policy (RELAY step 40d), in English and Arabic, put together
 * for the web app's `/terms` and `/privacy` pages, its home and buy pages, an e2e spec and the
 * tests. The words are ./legal-en.ts's and ./legal-ar.ts's, the types, the draft's flag and the
 * facts ./legal-common.ts's: step 84e1 split them so the TV takes each language's text with its
 * language's file. The TV never imports this file (it would hold every language).
 *
 * Imports only those three, which import nothing (zod stays out of the TV and the e2e spec).
 */
import type { LegalChrome, LegalDoc, LegalDocId, LegalLang } from './legal-common';
import { LEGAL_FACTS } from './legal-common';
import { arabicLegal } from './legal-ar';
import { englishLegal } from './legal-en';

export type { LegalChrome, LegalDoc, LegalDocId, LegalFacts, LegalLang, LegalSection, LegalText, LegalTexts } from './legal-common';
export { EMAIL_CONFIRM_HOURS, LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_UPDATED, RETENTION_DAYS } from './legal-common';

const EN = englishLegal(LEGAL_FACTS);
const AR = arabicLegal(LEGAL_FACTS);

export const LEGAL_DOCS: Readonly<Record<LegalLang, Readonly<Record<LegalDocId, LegalDoc>>>> = { en: EN.docs, ar: AR.docs };

export const LEGAL_CHROME: Readonly<Record<LegalLang, LegalChrome>> = { en: EN.chrome, ar: AR.chrome };

export function legalDoc(lang: LegalLang, id: LegalDocId): LegalDoc {
  return LEGAL_DOCS[lang][id];
}
