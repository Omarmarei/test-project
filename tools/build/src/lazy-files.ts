import path from 'node:path';
import type { BundleResult } from './bundle';

/**
 * What a split app build must load later (RELAY steps 35e and 61d): its lazy files, by name, and
 * for each, the modules (folders or files) that only it may hold. Such a module in main.js, or in
 * another lazy file, means that something there imports it statically (not through the `import()`
 * that loads its file), so it costs that file again without a word: the build fails instead,
 * naming it.
 */
/**
 * The terms and the privacy policy (step 40d), shared with the web app, in parts since step 84e1:
 * the types and the facts the texts quote, which only the settings read, so only settings.js may
 * hold them, and each language's text, which only its language's file may hold (English
 * en-settings.js's, Arabic ar.js's, French fr.js's and Spanish es.js's, step 84e3). legal.ts, which puts the languages together for the web app,
 * is in no TV file: e2e/tv-bundle.spec.ts looks for each language's lines in every file.
 */
export const LEGAL_MODULE = 'packages/protocol/src/legal-common.ts';
export const LEGAL_EN = 'packages/protocol/src/legal-en.ts';
export const LEGAL_AR = 'packages/protocol/src/legal-ar.ts';
export const LEGAL_FR = 'packages/protocol/src/legal-fr.ts';
export const LEGAL_ES = 'packages/protocol/src/legal-es.ts';

export interface LazyFileRule {
  /** The file the build writes (`settings.js`): its entry module's name plus `.js`. */
  readonly file: string;
  /** Paths relative to the repo's root (a folder ends in `/`) whose modules only this file may hold. */
  readonly only: readonly string[];
}

export interface LazyRule {
  /** Every lazy file the build writes, in any order. */
  readonly files: readonly LazyFileRule[];
}

/**
 * The app's (its test copy's too):
 * - settings.js holds everything under apps/tv/src/settings/ and the legal text's shared part
 *   (legal-common.ts). What main.js keeps to open it is elsewhere (apps/tv/src/lazy/, the guide's
 *   MappingReading, the backup code's codeGroups).
 * - en-settings.js holds Settings' English words (apps/tv/src/i18n/en-settings.ts, step 82c1: the
 *   words only settings.js reads). A file of its own, since settings.js has no room for them:
 *   main.tsx asks for it beside settings.js and adds the words before Settings paints. Settings ›
 *   "Help" and the terms and privacy policy in English (apps/tv/src/i18n/help-en.ts and
 *   packages/protocol/src/legal-en.ts, step 84e1) ride it too.
 * - ar.js holds the Arabic catalog (step 61d): main.js keeps English, the fallback, and
 *   apps/tv/src/i18n/index.ts's `loadLanguage`. fr.js and es.js hold the French and Spanish
 *   catalogs the same way (steps 84c and 84d). Each also holds its language's "Help"
 *   (apps/tv/src/i18n/help-<language>.ts, step 84e1) and its terms and privacy policy
 *   (packages/protocol/src/legal-<language>.ts, steps 84e1 and 84e3), so settings.js holds none
 *   of either.
 * - cities.js holds everything under apps/tv/src/cities/ (step 69c1: GeoNames' cities for prayer
 *   times, the country table, the search): main.js keeps apps/tv/src/lazy/cities-file.ts's
 *   `loadCities`, which settings.js asks too.
 * - licence.js holds everything under apps/tv/src/licence/screens/ (step 72b: the Licence page;
 *   72c's lock card and 74's Buy screen) and their English words (apps/tv/src/i18n/en-licence.ts,
 *   step 74a1): main.js keeps the licence's schedule and chip (apps/tv/src/licence/), the chip's
 *   word, and apps/tv/src/lazy/licence-file.ts's host, which settings.js asks. Samsung Checkout's
 *   store (platform-tizen's `samsung-checkout.ts`, step 76a2) is licence.js's too, and so is its
 *   own copy of core's QR encoder (step 78w4b2a, the website's QR: bundle.ts's `LAZY_COPIES`
 *   names it `qr.licence.ts`).
 * - remote.js holds everything under apps/tv/src/remote/ (step 78a1: the phone remote's companion
 *   and screen), its English words (apps/tv/src/i18n/en-remote.ts) and core's QR encoder (the
 *   QR of the phone page's link): main.js keeps apps/tv/src/lazy/remote-file.ts's host, which
 *   settings.js and the live list's yellow key ask, and the QR's drawing (apps/tv/src/pairing/).
 * - startup.js holds everything under apps/tv/src/startup/ (step 81c1: the start's own screens,
 *   which run only before the live screen) and "Looking for your backup" and "Welcome back"
 *   (apps/tv/src/backup/backup-start.ts and BackupStartApp.tsx, step 32c2, left where they were),
 *   with the "Who's watching?" picker's English words (apps/tv/src/i18n/en-viewers.ts, step
 *   81c2) and its own copies of data's viewers' reader and the parental.ts it imports
 *   (bundle.ts's `LAZY_COPIES`: `viewers.startup.ts`, `parental.startup.ts`): main.js keeps
 *   apps/tv/src/lazy/startup-file.ts's `import()`.
 */
export const APP_LAZY: LazyRule = {
  files: [
    { file: 'settings.js', only: ['apps/tv/src/settings/', LEGAL_MODULE] },
    { file: 'en-settings.js', only: ['apps/tv/src/i18n/en-settings.ts', 'apps/tv/src/i18n/help-en.ts', LEGAL_EN] },
    { file: 'ar.js', only: ['apps/tv/src/i18n/ar.ts', 'apps/tv/src/i18n/help-ar.ts', LEGAL_AR] },
    { file: 'fr.js', only: ['apps/tv/src/i18n/fr.ts', 'apps/tv/src/i18n/help-fr.ts', LEGAL_FR] },
    { file: 'es.js', only: ['apps/tv/src/i18n/es.ts', 'apps/tv/src/i18n/help-es.ts', LEGAL_ES] },
    { file: 'cities.js', only: ['apps/tv/src/cities/'] },
    { file: 'licence.js', only: ['apps/tv/src/licence/screens/', 'apps/tv/src/i18n/en-licence.ts', 'packages/platform-tizen/src/samsung-checkout.ts', 'packages/core/src/qr.licence.ts'] },
    { file: 'remote.js', only: ['apps/tv/src/remote/', 'apps/tv/src/i18n/en-remote.ts', 'packages/core/src/qr.ts'] },
    {
      file: 'startup.js',
      only: ['apps/tv/src/startup/', 'apps/tv/src/backup/backup-start.ts', 'apps/tv/src/backup/BackupStartApp.tsx', 'apps/tv/src/i18n/en-viewers.ts', 'packages/data/src/viewers.startup.ts', 'packages/data/src/parental.startup.ts'],
    },
  ],
};

/** The rule whose modules include `file` (a path relative to the root), if any. */
function ownerOf(rule: LazyRule, file: string): LazyFileRule | undefined {
  return rule.files.find((lazy) => lazy.only.some((only) => (only.endsWith('/') ? file.startsWith(only) : file === only)));
}

/** What breaks `rule` in a split build of the app; [] when nothing does. */
export function lazyProblems(bundle: Pick<BundleResult, 'modules' | 'lazy'>, rule: LazyRule, root: string): string[] {
  const problems: string[] = [];
  const written = bundle.lazy.map((file) => file.fileName);
  const wanted = rule.files.map((file) => file.file);
  // (Rollup writes the files in an order of its own.)
  if (written.slice().sort().join(',') !== wanted.slice().sort().join(',')) {
    problems.push(`the lazy files are ${written.length === 0 ? 'none' : written.join(', ')}, not ${wanted.join(', ')}`);
  }
  const holders = [{ fileName: 'main.js', modules: bundle.modules }, ...bundle.lazy];
  for (const holder of holders) {
    for (const id of holder.modules) {
      // (Rollup's own modules: the worker strings, CommonJS helpers.)
      if (id.startsWith('\0')) continue;
      const file = path.relative(root, id).split(path.sep).join('/');
      const owner = ownerOf(rule, file);
      if (owner !== undefined && owner.file !== holder.fileName) {
        problems.push(`${file} is in ${holder.fileName}: something ${holder.fileName} holds imports it statically (only the import() that loads ${owner.file} may)`);
      }
    }
  }
  return problems;
}
