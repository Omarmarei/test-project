import type { LegalKeyTexts, LegalTexts } from '@lablo/protocol/legal-common';
import type { HelpTexts } from '../settings/help-text';
import type { MessageKey } from './en';
import { EN } from './en';

type AppCatalog = Readonly<Record<MessageKey, string>>;

/**
 * The catalogs the app has now (RELAY step 61d): English always (main.js holds it: the source,
 * the fallback, the first start's), every other language once its file has loaded
 * (`loadLanguage` in ./index.ts; ar.js). Kept apart from ./index.ts, with nothing but the
 * catalogs to import (not even @lablo/ui's types: the root project type-checks test/ without
 * JSX), so a test setup can register a catalog at almost no cost (test/vitest-setup.ts).
 *
 * English comes in parts (step 74a1): main's (./en.ts) from the start, and licence.js's words
 * (./en-licence.ts) once that file adds them (`addEnglish`). Until then a licence.js key has no
 * English and the runtime would show the key itself, which no screen does: only licence.js's
 * screens read those keys (./en-licence.test.ts), and they paint after the file has loaded.
 */
export const LOADED: { en: AppCatalog; ar?: AppCatalog; fr?: AppCatalog; es?: AppCatalog } = { en: EN as Partial<AppCatalog> as AppCatalog };

/**
 * Adds a lazy file's English words to the app's English (licence.js's, step 74a1). It makes a new
 * object, so main's catalog stays as written; a runtime made before finds them too (for a key its
 * own catalog lacks it reads `LOADED.en`).
 */
export function addEnglish(words: Partial<AppCatalog>): void {
  LOADED.en = { ...LOADED.en, ...words };
}

/**
 * Settings › "Help"'s words, per language (RELAY step 84e1): each comes with its language's file,
 * as the catalog does, so settings.js holds none. English with en-settings.js (main's `settings`
 * loader, beside `addEnglish`), the others with ar.js, fr.js and es.js (./language-files.ts).
 * `helpTopic` (settings/help-text.ts) reads them; a type-only import brings their shape.
 */
export const HELP: { en?: HelpTexts; ar?: HelpTexts; fr?: HelpTexts; es?: HelpTexts } = {};

/** A language's legal file: its terms of use and privacy policy, and the ten key points. */
export interface LegalFile {
  readonly texts: LegalTexts;
  readonly keys: LegalKeyTexts;
}

/**
 * The legal files in, per language: each a lazy file of its own (../legal/legal-files.ts), asked for
 * when setup shows the agreement or Settings opens "About Lablo". `legalText` and `legalKeys`
 * (../legal/legal-text.ts) read them; a type-only import brings their shape.
 */
export const LEGAL: { en?: LegalFile; ar?: LegalFile; fr?: LegalFile; es?: LegalFile } = {};
