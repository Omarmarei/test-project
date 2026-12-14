import type { Language } from '@lablo/ui';

/**
 * The languages offered and how a code maps to one (RELAY step 96a: out of onboarding-state.ts,
 * which onboarding.js holds, since main.js and settings.js read them too).
 */

/**
 * The languages offered (onboarding, Settings › Language, the phone helper), in the order the
 * language screen shows them. A language joins only in the step that adds its catalog (RELAY 84c,
 * 84d), so nothing offers a language that would show English. French joined in 84c, Spanish in
 * 84d.
 */
export const LANGUAGES: readonly Language[] = ['en', 'ar', 'fr', 'es'];

/** The offered language a normalized code names (`ar`, `en`; Settings reads the page's), else English. */
export function offeredLanguage(code: string, offered: readonly Language[] = LANGUAGES): Language {
  for (let i = 0; i < offered.length; i++) if (offered[i] === code) return offered[i]!;
  return 'en';
}
