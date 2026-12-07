/**
 * The website's languages (RELAY step 31b; French and Spanish since step 84e2): `?lang=` when
 * given, else the browser's `Accept-Language` in its order of preference, else English.
 */
export const LANGS = ['en', 'ar', 'fr', 'es'] as const;
export type Lang = (typeof LANGS)[number];

/** Each language's name in its own words: the language switch's links. */
export const LANG_NAMES: Readonly<Record<Lang, string>> = { en: 'English', ar: 'العربية', fr: 'Français', es: 'Español' };

/**
 * The locale a page formats prices and dates in: Latin digits in Arabic (as the TV's Arabic writes
 * numbers), and Lablo's markets' French and Spanish (fr-CA, es-US), as the TV's (RELAY step 84a).
 */
export const LOCALES: Readonly<Record<Lang, string>> = { en: 'en', ar: 'ar-u-nu-latn', fr: 'fr-CA', es: 'es-US' };

export function isLang(value: unknown): value is Lang {
  return (LANGS as readonly unknown[]).includes(value);
}

export function dirOf(lang: Lang): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

/** The languages a page's switch offers: every one but the page's own, in `LANGS`' order. */
export function otherLangs(lang: Lang): readonly Lang[] {
  return LANGS.filter((other) => other !== lang);
}

/** The first of our languages in an `Accept-Language` header, by its weights (`q`), or null. */
export function fromAcceptLanguage(header: string | null): Lang | null {
  if (header === null) return null;
  const ranked = header
    .split(',')
    .map((part) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { primary: tag.trim().toLowerCase().split('-')[0], weight: q === undefined ? 1 : Number(q.slice(2)) };
    })
    // A weight of 0 (or one that isn't a number) means "not this one".
    .filter((entry) => entry.weight > 0)
    // Stable: equal weights keep the header's order.
    .sort((a, b) => b.weight - a.weight);
  return ranked.map((entry) => entry.primary).find(isLang) ?? null;
}

/** The page's language: the `lang` query parameter, the browser's preference, or English. */
export function pickLang(param: string | string[] | undefined, acceptLanguage: string | null): Lang {
  const asked = Array.isArray(param) ? param[0] : param;
  return isLang(asked) ? asked : (fromAcceptLanguage(acceptLanguage) ?? 'en');
}
