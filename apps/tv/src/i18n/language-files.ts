import type { LanguageFiles } from './index';

/**
 * The app's catalog files: each a dynamic `import()`, which the TV build makes a lazy file named
 * after its module (`apps/tv/src/i18n/ar.ts` → ar.js; RELAY steps 61d, 84c and 84d).
 *
 * Lablo Lab takes ./language-files.lab.ts instead (`LAB_SWAPS` in tools/build/src/bundle.ts): the
 * lab stays one file, so every catalog listed here would be inside it.
 */
export const LANGUAGE_FILES: LanguageFiles = {
  ar: () => import('./ar').then((file) => file.AR),
  fr: () => import('./fr').then((file) => file.FR),
  es: () => import('./es').then((file) => file.ES),
};
