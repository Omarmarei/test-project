import type { Catalog } from '@lablo/ui';
import type { HelpTexts } from '../settings/help-text';
import type { MessageKey } from './en';
import type { FileLanguage, LanguageFiles } from './index';
import { HELP } from './loaded';

/** Keeps a language's Settings › "Help" (RELAY step 84e1), and answers its catalog: both came in its one file. */
function withHelp(language: FileLanguage, help: HelpTexts, catalog: Catalog<MessageKey>): Catalog<MessageKey> {
  HELP[language] = help;
  return catalog;
}

/**
 * The app's catalog files: each a dynamic `import()`, which the TV build makes a lazy file named
 * after its module (`apps/tv/src/i18n/ar.ts` → ar.js; RELAY steps 61d, 84c and 84d). Each file
 * also brings its language's Settings › "Help" (step 84e1), kept in `HELP` as the catalog arrives.
 * The terms and the privacy policy are files of their own (../legal/legal-files.ts).
 *
 * Lablo Lab takes ./language-files.lab.ts instead (`LAB_SWAPS` in tools/build/src/bundle.ts): the
 * lab stays one file, so every catalog listed here would be inside it.
 */
export const LANGUAGE_FILES: LanguageFiles = {
  ar: () => import('./ar').then((file) => withHelp('ar', file.arabicHelp, file.AR)),
  fr: () => import('./fr').then((file) => withHelp('fr', file.frenchHelp, file.FR)),
  es: () => import('./es').then((file) => withHelp('es', file.spanishHelp, file.ES)),
};
