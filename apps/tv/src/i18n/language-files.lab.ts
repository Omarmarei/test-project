import type { LanguageFiles } from './index';

/**
 * Lablo Lab's stand-in for ./language-files.ts (`LAB_SWAPS` in tools/build/src/bundle.ts, RELAY
 * step 84c): Arabic alone, which the lab's own checks use. The lab is one file, so each catalog
 * would sit inside it (French alone took it over its 500 KB budget); any other language shows
 * English there, as a language with no file does. The catalog alone: the lab has no Settings, so
 * ar.ts's Settings › "Help" (step 84e1) stays out of it (its 4.4 KB, tree-shaken).
 */
export const LANGUAGE_FILES: LanguageFiles = {
  ar: () => import('./ar').then((file) => file.AR),
};
