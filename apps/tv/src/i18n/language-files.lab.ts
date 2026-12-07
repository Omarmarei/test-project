import type { LanguageFiles } from './index';

/**
 * Lablo Lab's stand-in for ./language-files.ts (`LAB_SWAPS` in tools/build/src/bundle.ts, RELAY
 * step 84c): Arabic alone, which the lab's own checks use. The lab is one file, so each catalog
 * would sit inside it (French alone took it over its 500 KB budget); any other language shows
 * English there, as a language with no file does.
 */
export const LANGUAGE_FILES: LanguageFiles = {
  ar: () => import('./ar').then((file) => file.AR),
};
