import type { Catalog } from '@lablo/ui';
import type { LegalTexts } from '@lablo/protocol/legal-common';
import type { HelpTexts } from '../settings/help-text';
import type { MessageKey } from './en';
import type { FileLanguage, LanguageFiles } from './index';
import { HELP, LEGAL } from './loaded';

/**
 * Keeps a language's Settings › "Help" and its "About Lablo" legal text (RELAY steps 84e1 and
 * 84e3), and answers its catalog: all came in its one file.
 */
function withTexts(language: FileLanguage, help: HelpTexts, catalog: Catalog<MessageKey>, legal: LegalTexts): Catalog<MessageKey> {
  HELP[language] = help;
  LEGAL[language] = legal;
  return catalog;
}

/**
 * The app's catalog files: each a dynamic `import()`, which the TV build makes a lazy file named
 * after its module (`apps/tv/src/i18n/ar.ts` → ar.js; RELAY steps 61d, 84c and 84d). Each file
 * also brings its language's Settings › "Help" and its terms and privacy policy (steps 84e1 and
 * 84e3), kept in `HELP` and `LEGAL` as the catalog arrives.
 *
 * Lablo Lab takes ./language-files.lab.ts instead (`LAB_SWAPS` in tools/build/src/bundle.ts): the
 * lab stays one file, so every catalog listed here would be inside it.
 */
export const LANGUAGE_FILES: LanguageFiles = {
  ar: () => import('./ar').then((file) => withTexts('ar', file.arabicHelp, file.AR, file.arabicLegal)),
  fr: () => import('./fr').then((file) => withTexts('fr', file.frenchHelp, file.FR, file.frenchLegal)),
  es: () => import('./es').then((file) => withTexts('es', file.spanishHelp, file.ES, file.spanishLegal)),
};
