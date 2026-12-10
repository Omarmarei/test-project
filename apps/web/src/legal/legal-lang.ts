import type { LegalDocId, LegalLang } from '@lablo/protocol/legal';
import type { Lang } from '../phone/lang';

/** The path of a document (here since step 89a, so the site's footer links it without the legal page's styles). */
export function legalPath(id: LegalDocId): string {
  return id === 'terms' ? '/terms' : '/privacy';
}

/**
 * The legal text's language for a page in `lang` (RELAY step 84e2): since step 84e3 every language
 * of the site has its own (English, Arabic, French and Spanish), so it is the page's. Kept as the
 * one place a page asks: a language the site gains before its legal text would stop the build here
 * (`Lang` no longer fits `LegalLang`) until it is given one, or English's. A module of its own, so
 * the buy page can ask without taking the legal page's styles.
 */
export function legalLangOf(lang: Lang): LegalLang {
  return lang;
}
