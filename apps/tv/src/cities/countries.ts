import type { Country } from './city-book';

/**
 * The cities' countries (RELAY step 69c1): their names in English and Arabic, for "City, Country"
 * rows (Chromium 68 has no `Intl.DisplayNames`), and the prayer method a city there starts with.
 *
 * **Default methods** from praytimes.org's regions ("Methods"): "Arabian Peninsula" is Umm al-Qura
 * (SA, BH, OM, YE), with the Emirates, Kuwait and Qatar on their own methods; "Africa, Syria,
 * Lebanon" is Egypt's, and Jordan, Palestine and Iraq too (no region names them: the nearest one,
 * a reversible call); "North America (US and Canada)" is ISNA; "Europe" is MWL, Türkiye too
 * (Diyanet's own method is not one of the eight).
 *
 * The same countries as tools/cities's selection: a test checks that every city's country is here
 * and every country here has a city.
 */
export const COUNTRIES: Readonly<Record<string, Country>> = {
  // The Gulf and the Arabian Peninsula.
  SA: { en: 'Saudi Arabia', ar: 'السعودية', method: 'ummAlQura' },
  AE: { en: 'United Arab Emirates', ar: 'الإمارات', method: 'dubai' },
  KW: { en: 'Kuwait', ar: 'الكويت', method: 'kuwait' },
  QA: { en: 'Qatar', ar: 'قطر', method: 'qatar' },
  BH: { en: 'Bahrain', ar: 'البحرين', method: 'ummAlQura' },
  OM: { en: 'Oman', ar: 'عُمان', method: 'ummAlQura' },
  YE: { en: 'Yemen', ar: 'اليمن', method: 'ummAlQura' },
  // Egypt, Sudan and the Maghreb.
  EG: { en: 'Egypt', ar: 'مصر', method: 'egypt' },
  SD: { en: 'Sudan', ar: 'السودان', method: 'egypt' },
  LY: { en: 'Libya', ar: 'ليبيا', method: 'egypt' },
  TN: { en: 'Tunisia', ar: 'تونس', method: 'egypt' },
  DZ: { en: 'Algeria', ar: 'الجزائر', method: 'egypt' },
  MA: { en: 'Morocco', ar: 'المغرب', method: 'egypt' },
  MR: { en: 'Mauritania', ar: 'موريتانيا', method: 'egypt' },
  // The Levant and Iraq.
  JO: { en: 'Jordan', ar: 'الأردن', method: 'egypt' },
  LB: { en: 'Lebanon', ar: 'لبنان', method: 'egypt' },
  SY: { en: 'Syria', ar: 'سوريا', method: 'egypt' },
  PS: { en: 'Palestine', ar: 'فلسطين', method: 'egypt' },
  IQ: { en: 'Iraq', ar: 'العراق', method: 'egypt' },
  // North America.
  US: { en: 'United States', ar: 'الولايات المتحدة', method: 'isna' },
  CA: { en: 'Canada', ar: 'كندا', method: 'isna' },
  // Europe.
  GB: { en: 'United Kingdom', ar: 'المملكة المتحدة', method: 'mwl' },
  IE: { en: 'Ireland', ar: 'أيرلندا', method: 'mwl' },
  FR: { en: 'France', ar: 'فرنسا', method: 'mwl' },
  DE: { en: 'Germany', ar: 'ألمانيا', method: 'mwl' },
  NL: { en: 'Netherlands', ar: 'هولندا', method: 'mwl' },
  BE: { en: 'Belgium', ar: 'بلجيكا', method: 'mwl' },
  LU: { en: 'Luxembourg', ar: 'لوكسمبورغ', method: 'mwl' },
  CH: { en: 'Switzerland', ar: 'سويسرا', method: 'mwl' },
  AT: { en: 'Austria', ar: 'النمسا', method: 'mwl' },
  IT: { en: 'Italy', ar: 'إيطاليا', method: 'mwl' },
  ES: { en: 'Spain', ar: 'إسبانيا', method: 'mwl' },
  PT: { en: 'Portugal', ar: 'البرتغال', method: 'mwl' },
  SE: { en: 'Sweden', ar: 'السويد', method: 'mwl' },
  NO: { en: 'Norway', ar: 'النرويج', method: 'mwl' },
  DK: { en: 'Denmark', ar: 'الدنمارك', method: 'mwl' },
  FI: { en: 'Finland', ar: 'فنلندا', method: 'mwl' },
  PL: { en: 'Poland', ar: 'بولندا', method: 'mwl' },
  CZ: { en: 'Czechia', ar: 'التشيك', method: 'mwl' },
  SK: { en: 'Slovakia', ar: 'سلوفاكيا', method: 'mwl' },
  HU: { en: 'Hungary', ar: 'المجر', method: 'mwl' },
  SI: { en: 'Slovenia', ar: 'سلوفينيا', method: 'mwl' },
  HR: { en: 'Croatia', ar: 'كرواتيا', method: 'mwl' },
  BA: { en: 'Bosnia and Herzegovina', ar: 'البوسنة والهرسك', method: 'mwl' },
  RS: { en: 'Serbia', ar: 'صربيا', method: 'mwl' },
  XK: { en: 'Kosovo', ar: 'كوسوفو', method: 'mwl' },
  MK: { en: 'North Macedonia', ar: 'مقدونيا الشمالية', method: 'mwl' },
  AL: { en: 'Albania', ar: 'ألبانيا', method: 'mwl' },
  GR: { en: 'Greece', ar: 'اليونان', method: 'mwl' },
  RO: { en: 'Romania', ar: 'رومانيا', method: 'mwl' },
  BG: { en: 'Bulgaria', ar: 'بلغاريا', method: 'mwl' },
  TR: { en: 'Türkiye', ar: 'تركيا', method: 'mwl' },
};
