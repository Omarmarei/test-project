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
 * the types and the facts the texts quote, which settings.js holds (onboarding.js has its own copy,
 * for the agreement), and each language's text with its ten key points, which only its own file may
 * hold (legal-en.js, legal-ar.js, legal-fr.js, legal-es.js). legal.ts, which puts the languages
 * together for the web app, is in no TV file: e2e/tv-bundle.spec.ts looks for each language's lines in every file.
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
 *   (legal-common.ts) with the documents' page (apps/tv/src/legal/). What main.js keeps to open it is elsewhere (apps/tv/src/lazy/, the guide's
 *   MappingReading, the backup code's codeGroups).
 * - en-settings.js holds Settings' English words (apps/tv/src/i18n/en-settings.ts, step 82c1: the
 *   words only settings.js reads). A file of its own, since settings.js has no room for them:
 *   main.tsx asks for it beside settings.js and adds the words before Settings paints. Settings ›
 *   "Help" in English (apps/tv/src/i18n/help-en.ts, step 84e1) rides it too.
 * - en-forms.js holds the source form's and the backup restore's English words
 *   (apps/tv/src/i18n/en-forms.ts, step 102d3): setup (onboarding.js) and Settings both read them,
 *   so main asks for it beside each of the two.
 * - ar.js holds the Arabic catalog (step 61d): main.js keeps English, the fallback, and
 *   apps/tv/src/i18n/index.ts's `loadLanguage`. fr.js and es.js hold the French and Spanish
 *   catalogs the same way (steps 84c and 84d). Each also holds its language's "Help"
 *   (apps/tv/src/i18n/help-<language>.ts, step 84e1), so settings.js holds none of it.
 * - legal-en.js, legal-ar.js, legal-fr.js and legal-es.js each hold one language's terms, privacy
 *   policy and ten key points (packages/protocol/src/legal-<language>.ts and legal-key-<language>.ts):
 *   only setup's agreement and Settings' "About Lablo" read them, and main.js keeps
 *   apps/tv/src/legal/legal-files.ts's `import()`s.
 * - yourdata.js holds everything under apps/tv/src/your-data/ (legal run, Task 11: Settings › "Your
 *   data") with its own copy of the QR encoder: settings.js had no room for it. main.js keeps
 *   main.tsx's `yourData` loader (step 102b, `AppFiles`), which settings.js asks.
 * - cities.js holds everything under apps/tv/src/cities/ (step 69c1: GeoNames' cities for prayer
 *   times, the country table, the search): main.js keeps main.tsx's `cities` loader, held once by
 *   apps/tv/src/lazy/cities-file.ts's `createCitiesLoader` in createApp, which settings.js asks too.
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
 * - onboarding.js holds the first start's screens (step 96a: apps/tv/src/onboarding/onboarding.ts,
 *   the screens, their state, "Restore with a backup code") and their English words
 *   (apps/tv/src/i18n/en-onboarding.ts): main.js keeps the rest of apps/tv/src/onboarding/, which
 *   the live screen, Settings, licence.js and the pairing screen read too, the pairing screen's
 *   view (main passes it in), and apps/tv/src/lazy/onboarding-file.ts's `import()`. Its own
 *   copies of the backup code's typing, grouping and reading (bundle.ts's `LAZY_COPIES`:
 *   `code-text.onboarding.ts`, `code-groups.onboarding.ts`, `backup-code.onboarding.ts`), whose
 *   originals licence.js holds, and of the legal documents' page, the facts it quotes and the QR
 *   encoder (the agreement: `DocPage.onboarding.tsx` and the others);
 *   settings.js's Backup page has its own copy of the grouping (`code-groups.settings.ts`).
 * - prayer.js holds the prayer alerts' clock with its Pause and Mute, the Ramadan countdowns, the
 *   day's times and core's prayer maths (step 96a: apps/tv/src/prayer/prayer.ts), and since step
 *   102d3 the cards' English words (apps/tv/src/i18n/en-prayer.ts): main.js keeps the
 *   prayer settings, the Hijri date, the countdown's words and apps/tv/src/lazy/prayer-file.ts's
 *   `import()`. settings.js's "Prayer times" page has its own copies of the day's times and the maths
 *   (bundle.ts's `LAZY_COPIES`: `day-times.settings.ts`, `prayer-times.settings.ts`).
 * - tips.js holds the one-time tips' cards (step 96i2: apps/tv/src/tips/tips.ts), the key strip
 *   (step 96i4: apps/tv/src/tips/TipStrip.tsx) and their English words (apps/tv/src/i18n/en-tips.ts):
 *   main.js keeps the start's budget (apps/tv/src/tips/tip-budget.ts), apps/tv/src/lazy/tips-file.ts's
 *   host and `import()`, and the strip's host and root (apps/tv/src/lazy/tip-strip.tsx).
 * - search.js holds the search screen (step 96r0: apps/tv/src/search/search.ts, its state and its
 *   view), and since step 102c its English words (apps/tv/src/i18n/en-search.ts): main.js keeps
 *   apps/tv/src/lazy/search-file.ts's host and `import()`, the screen's id (search-id.ts), the
 *   header button's icon (icon.tsx) and its two words (`search.open`, `search.title`).
 */
export const APP_LAZY: LazyRule = {
  files: [
    { file: 'settings.js', only: ['apps/tv/src/settings/', LEGAL_MODULE, 'packages/protocol/src/refunds.ts', 'apps/tv/src/legal/legal-text.ts', 'apps/tv/src/legal/doc-page.ts', 'apps/tv/src/legal/DocPage.tsx', 'apps/tv/src/backup/code-groups.settings.ts', 'apps/tv/src/prayer/day-times.settings.ts', 'packages/core/src/prayer-times.settings.ts'] },
    { file: 'en-settings.js', only: ['apps/tv/src/i18n/en-settings.ts', 'apps/tv/src/i18n/help-en.ts'] },
    { file: 'en-forms.js', only: ['apps/tv/src/i18n/en-forms.ts'] },
    { file: 'ar.js', only: ['apps/tv/src/i18n/ar.ts', 'apps/tv/src/i18n/help-ar.ts'] },
    { file: 'fr.js', only: ['apps/tv/src/i18n/fr.ts', 'apps/tv/src/i18n/help-fr.ts'] },
    { file: 'es.js', only: ['apps/tv/src/i18n/es.ts', 'apps/tv/src/i18n/help-es.ts'] },
    { file: 'legal-en.js', only: ['apps/tv/src/legal/legal-en.ts', LEGAL_EN, 'packages/protocol/src/legal-key-en.ts'] },
    { file: 'legal-ar.js', only: ['apps/tv/src/legal/legal-ar.ts', LEGAL_AR, 'packages/protocol/src/legal-key-ar.ts'] },
    { file: 'legal-fr.js', only: ['apps/tv/src/legal/legal-fr.ts', LEGAL_FR, 'packages/protocol/src/legal-key-fr.ts'] },
    { file: 'legal-es.js', only: ['apps/tv/src/legal/legal-es.ts', LEGAL_ES, 'packages/protocol/src/legal-key-es.ts'] },
    { file: 'cities.js', only: ['apps/tv/src/cities/'] },
    { file: 'licence.js', only: ['apps/tv/src/licence/screens/', 'apps/tv/src/i18n/en-licence.ts', 'packages/platform-tizen/src/samsung-checkout.ts', 'packages/core/src/qr.licence.ts'] },
    { file: 'remote.js', only: ['apps/tv/src/remote/', 'apps/tv/src/i18n/en-remote.ts', 'packages/core/src/qr.ts'] },
    {
      file: 'startup.js',
      only: ['apps/tv/src/startup/', 'apps/tv/src/backup/backup-start.ts', 'apps/tv/src/backup/BackupStartApp.tsx', 'apps/tv/src/i18n/en-viewers.ts', 'packages/data/src/viewers.startup.ts', 'packages/data/src/parental.startup.ts'],
    },
    {
      file: 'onboarding.js',
      only: [
        'apps/tv/src/onboarding/onboarding.ts',
        'apps/tv/src/onboarding/onboarding-state.ts',
        'apps/tv/src/onboarding/OnboardingApp.tsx',
        'apps/tv/src/onboarding/agree.ts',
        'apps/tv/src/onboarding/AgreePage.tsx',
        'apps/tv/src/legal/doc-page.onboarding.ts',
        'apps/tv/src/legal/DocPage.onboarding.tsx',
        'apps/tv/src/legal/legal-text.onboarding.ts',
        'packages/protocol/src/legal-common.onboarding.ts',
        'packages/protocol/src/refunds.onboarding.ts',
        'packages/core/src/qr.onboarding.ts',
        'apps/tv/src/onboarding/look-back.ts',
        'apps/tv/src/onboarding/restore-code.ts',
        'apps/tv/src/onboarding/restore-run.ts',
        'apps/tv/src/onboarding/RestoreCodePage.tsx',
        'apps/tv/src/i18n/en-onboarding.ts',
        'apps/tv/src/onboarding/code-text.onboarding.ts',
        'apps/tv/src/backup/code-groups.onboarding.ts',
        'packages/crypto/src/backup-code.onboarding.ts',
      ],
    },
    {
      file: 'prayer.js',
      only: ['apps/tv/src/prayer/prayer.ts', 'apps/tv/src/prayer/prayer-clock.ts', 'apps/tv/src/prayer/prayer-acts.ts', 'apps/tv/src/prayer/ramadan.ts', 'apps/tv/src/prayer/day-times.ts', 'packages/core/src/prayer-times.ts', 'apps/tv/src/i18n/en-prayer.ts'],
    },
    { file: 'tips.js', only: ['apps/tv/src/tips/tips.ts', 'apps/tv/src/tips/TipStrip.tsx', 'apps/tv/src/i18n/en-tips.ts'] },
    { file: 'search.js', only: ['apps/tv/src/search/search.ts', 'apps/tv/src/search/search-state.ts', 'apps/tv/src/search/SearchScreen.tsx', 'apps/tv/src/i18n/en-search.ts'] },
    { file: 'yourdata.js', only: ['apps/tv/src/your-data/', 'packages/core/src/qr.yourdata.ts'] },
  ],
};

/**
 * Android's (step 103a1): the TVs' files, and touch.js with the touch app's part for a phone or
 * tablet (apps/tv/src/touch/) and the touch kit (packages/ui/src/touch/). main.js keeps only its
 * `import()` (main.tsx, behind `touchApp()`, which a TV's build folds to false).
 */
export const ANDROID_LAZY: LazyRule = {
  files: [...APP_LAZY.files, { file: 'touch.js', only: ['apps/tv/src/touch/', 'apps/tv/src/i18n/en-touch.ts', 'packages/ui/src/touch.ts', 'packages/ui/src/touch/'] }],
};

/** The rule the app's split build of `platform` keeps. */
export function appLazy(platform: string): LazyRule {
  return platform === 'android' ? ANDROID_LAZY : APP_LAZY;
}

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
