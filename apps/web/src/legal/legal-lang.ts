import type { LegalLang } from '@lablo/protocol/legal';
import type { Lang } from '../phone/lang';

/**
 * The legal text's language for a page in `lang` (RELAY step 84e2): English and Arabic have their
 * own; French and Spanish read English's until counsel's text in theirs (step 84e3), as the TV's
 * About does. A module of its own, so the buy page can ask without taking the legal page's styles.
 */
export function legalLangOf(lang: Lang): LegalLang {
  return lang === 'ar' ? 'ar' : 'en';
}
