import type { Lang } from '../phone/lang';

/**
 * A country's name in the page's language (RELAY step 90e: `/buy`'s line for a code locked to the
 * buyer's country), from the server's ICU (`Intl.DisplayNames`), so the page and its hydration
 * get the same text; the two-letter code itself when ICU names none.
 */
export function countryName(lang: Lang, code: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
