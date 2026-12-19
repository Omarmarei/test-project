import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LazyRule } from './lazy-files';
import { APP_LAZY, appLazy, lazyProblems } from './lazy-files';

const ROOT = path.resolve('/repo');
const at = (file: string): string => path.join(ROOT, ...file.split('/'));
const lazy = (fileName: string, modules: string[] = []) => ({ fileName, code: '', inlinedBytes: 0, modules: modules.map(at) });
/** A build that keeps every rule: each file with one module of its own. */
const files = () => [lazy('settings.js', ['apps/tv/src/settings/settings.ts']), lazy('en-settings.js', ['apps/tv/src/i18n/en-settings.ts']), lazy('en-forms.js', ['apps/tv/src/i18n/en-forms.ts']), lazy('ar.js', ['apps/tv/src/i18n/ar.ts']), lazy('fr.js', ['apps/tv/src/i18n/fr.ts']), lazy('es.js', ['apps/tv/src/i18n/es.ts']), ...(['en', 'ar', 'fr', 'es'] as const).map((language) => lazy(`legal-${language}.js`, [`apps/tv/src/legal/legal-${language}.ts`, `packages/protocol/src/legal-${language}.ts`])), lazy('cities.js', ['apps/tv/src/cities/cities.ts', 'apps/tv/src/cities/cities-data.ts']), lazy('licence.js', ['apps/tv/src/licence/screens/licence.ts', 'packages/core/src/qr.licence.ts']), lazy('remote.js', ['apps/tv/src/remote/remote.ts', 'packages/core/src/qr.ts']), lazy('startup.js', ['apps/tv/src/startup/startup.ts', 'apps/tv/src/backup/backup-start.ts', 'apps/tv/src/backup/BackupStartApp.tsx']), lazy('onboarding.js', ['apps/tv/src/onboarding/onboarding.ts', 'apps/tv/src/onboarding/code-text.onboarding.ts']), lazy('prayer.js', ['apps/tv/src/prayer/prayer.ts', 'packages/core/src/prayer-times.ts']), lazy('tips.js', ['apps/tv/src/tips/tips.ts', 'apps/tv/src/i18n/en-tips.ts']), lazy('search.js', ['apps/tv/src/search/search.ts', 'apps/tv/src/i18n/en-search.ts']), lazy('yourdata.js', ['apps/tv/src/your-data/yourdata.ts', 'packages/core/src/qr.yourdata.ts'])];
const MAIN = [at('apps/tv/src/main.tsx'), at('apps/tv/src/create-app.tsx'), at('apps/tv/src/tv-views.tsx'),at('apps/tv/src/i18n/index.ts'), at('apps/tv/src/i18n/en.ts')];

describe('the lazy files of a split app build (RELAY steps 35e, 61d, 69c1, 72b, 74a1, 78a1, 81c1, 82c1, 84c, 84d and 96a)', () => {
  it("wants settings.js with all of apps/tv/src/settings/ and the legal documents' page, en-settings.js with Settings' English words, ar.js, fr.js and es.js with the Arabic, French and Spanish catalogs, legal-en.js and the others with the legal text and its key points in one language, cities.js with all of apps/tv/src/cities/, yourdata.js with all of apps/tv/src/your-data/ and its copy of the QR encoder, licence.js with all of apps/tv/src/licence/screens/ and its English words, remote.js with all of apps/tv/src/remote/, its English words and the QR encoder, startup.js with all of apps/tv/src/startup/, the start screens of the backup and the English words of the picker, onboarding.js with the first start's screens, their words and its copies of the backup code's helpers, the legal documents' page and the QR encoder, prayer.js with the prayer alerts' clock, their English words, the Ramadan countdowns and the prayer maths, of which settings.js has its own copies, tips.js with the tips' cards and their English words, and search.js with the search screen and its English words", () => {
    expect(APP_LAZY).toEqual({
      files: [
        { file: 'settings.js', only: ['apps/tv/src/settings/', 'packages/protocol/src/legal-common.ts', 'packages/protocol/src/refunds.ts', 'apps/tv/src/legal/legal-text.ts', 'apps/tv/src/legal/doc-page.ts', 'apps/tv/src/legal/DocPage.tsx', 'apps/tv/src/backup/code-groups.settings.ts', 'apps/tv/src/prayer/day-times.settings.ts', 'packages/core/src/prayer-times.settings.ts'] },
        { file: 'en-settings.js', only: ['apps/tv/src/i18n/en-settings.ts', 'apps/tv/src/i18n/help-en.ts'] },
        { file: 'en-forms.js', only: ['apps/tv/src/i18n/en-forms.ts'] },
        { file: 'ar.js', only: ['apps/tv/src/i18n/ar.ts', 'apps/tv/src/i18n/help-ar.ts'] },
        { file: 'fr.js', only: ['apps/tv/src/i18n/fr.ts', 'apps/tv/src/i18n/help-fr.ts'] },
        { file: 'es.js', only: ['apps/tv/src/i18n/es.ts', 'apps/tv/src/i18n/help-es.ts'] },
        { file: 'legal-en.js', only: ['apps/tv/src/legal/legal-en.ts', 'packages/protocol/src/legal-en.ts', 'packages/protocol/src/legal-key-en.ts'] },
        { file: 'legal-ar.js', only: ['apps/tv/src/legal/legal-ar.ts', 'packages/protocol/src/legal-ar.ts', 'packages/protocol/src/legal-key-ar.ts'] },
        { file: 'legal-fr.js', only: ['apps/tv/src/legal/legal-fr.ts', 'packages/protocol/src/legal-fr.ts', 'packages/protocol/src/legal-key-fr.ts'] },
        { file: 'legal-es.js', only: ['apps/tv/src/legal/legal-es.ts', 'packages/protocol/src/legal-es.ts', 'packages/protocol/src/legal-key-es.ts'] },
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
    });
  });

  it("names search.js's modules in main.js (step 96r0), not its host, the screen's id and the icon main keeps", () => {
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/lazy/search-file.ts'), at('apps/tv/src/search/search-id.ts'), at('apps/tv/src/search/icon.tsx')], lazy: files() }, APP_LAZY, ROOT)).toEqual([]);
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/search/search-state.ts'), at('apps/tv/src/search/SearchScreen.tsx'), at('apps/tv/src/i18n/en-search.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/search/search-state.ts is in main.js: something main.js holds imports it statically (only the import() that loads search.js may)',
      'apps/tv/src/search/SearchScreen.tsx is in main.js: something main.js holds imports it statically (only the import() that loads search.js may)',
      // Its English words too (step 102c).
      'apps/tv/src/i18n/en-search.ts is in main.js: something main.js holds imports it statically (only the import() that loads search.js may)',
    ]);
  });

  it("names tips.js's modules in main.js (steps 96i2, 96i4), not the start's budget and the hosts main keeps", () => {
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/tips/tip-budget.ts'), at('apps/tv/src/lazy/tips-file.ts'), at('apps/tv/src/lazy/tip-strip.tsx')], lazy: files() }, APP_LAZY, ROOT)).toEqual([]);
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/tips/tips.ts'), at('apps/tv/src/tips/TipStrip.tsx'), at('apps/tv/src/i18n/en-tips.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/tips/tips.ts is in main.js: something main.js holds imports it statically (only the import() that loads tips.js may)',
      'apps/tv/src/tips/TipStrip.tsx is in main.js: something main.js holds imports it statically (only the import() that loads tips.js may)',
      'apps/tv/src/i18n/en-tips.ts is in main.js: something main.js holds imports it statically (only the import() that loads tips.js may)',
    ]);
  });

  it("names onboarding.js's modules in main.js (step 96a), not the onboarding modules main keeps, nor the originals of its copies", () => {
    const kept = ['engine-loader.ts', 'form.ts', 'loader.ts', 'load-text.ts', 'start.ts', 'languages.ts', 'code-text.ts'].map((name) => at(`apps/tv/src/onboarding/${name}`));
    expect(lazyProblems({ modules: [...MAIN, ...kept, at('apps/tv/src/backup/code-groups.ts'), at('packages/crypto/src/backup-code.ts'), at('apps/tv/src/lazy/onboarding-file.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([]);
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/onboarding/onboarding-state.ts'), at('apps/tv/src/onboarding/RestoreCodePage.tsx'), at('apps/tv/src/i18n/en-onboarding.ts'), at('apps/tv/src/backup/code-groups.onboarding.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/onboarding/onboarding-state.ts is in main.js: something main.js holds imports it statically (only the import() that loads onboarding.js may)',
      'apps/tv/src/onboarding/RestoreCodePage.tsx is in main.js: something main.js holds imports it statically (only the import() that loads onboarding.js may)',
      'apps/tv/src/i18n/en-onboarding.ts is in main.js: something main.js holds imports it statically (only the import() that loads onboarding.js may)',
      'apps/tv/src/backup/code-groups.onboarding.ts is in main.js: something main.js holds imports it statically (only the import() that loads onboarding.js may)',
    ]);
    // settings.js's copy of the grouping is settings.js's alone.
    const settingsCopyInLicence = files().map((file) => (file.fileName === 'licence.js' ? lazy('licence.js', ['apps/tv/src/licence/screens/licence.ts', 'apps/tv/src/backup/code-groups.settings.ts']) : file));
    expect(lazyProblems({ modules: MAIN, lazy: settingsCopyInLicence }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/backup/code-groups.settings.ts is in licence.js: something licence.js holds imports it statically (only the import() that loads settings.js may)',
    ]);
  });

  it("names prayer.js's modules in main.js (step 96a), not the prayer modules main keeps, and settings.js's copies anywhere else", () => {
    const kept = ['prayer-store.ts', 'hijri-date.ts', 'ramadan-text.ts'].map((name) => at(`apps/tv/src/prayer/${name}`));
    expect(lazyProblems({ modules: [...MAIN, ...kept, at('apps/tv/src/lazy/prayer-file.ts'), at('packages/core/src/hijri.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([]);
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/prayer/prayer-clock.ts'), at('apps/tv/src/prayer/day-times.ts'), at('packages/core/src/prayer-times.ts'), at('apps/tv/src/i18n/en-prayer.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/prayer/prayer-clock.ts is in main.js: something main.js holds imports it statically (only the import() that loads prayer.js may)',
      'apps/tv/src/prayer/day-times.ts is in main.js: something main.js holds imports it statically (only the import() that loads prayer.js may)',
      'packages/core/src/prayer-times.ts is in main.js: something main.js holds imports it statically (only the import() that loads prayer.js may)',
      'apps/tv/src/i18n/en-prayer.ts is in main.js: something main.js holds imports it statically (only the import() that loads prayer.js may)',
    ]);
    // The maths in settings.js itself (not its copy) is prayer.js's; the copy in prayer.js is settings.js's.
    const swapped = files().map((file) =>
      file.fileName === 'settings.js'
        ? lazy('settings.js', ['apps/tv/src/settings/settings.ts', 'packages/core/src/prayer-times.ts'])
        : file.fileName === 'prayer.js'
          ? lazy('prayer.js', ['apps/tv/src/prayer/prayer.ts', 'apps/tv/src/prayer/day-times.settings.ts'])
          : file,
    );
    expect(lazyProblems({ modules: MAIN, lazy: swapped }, APP_LAZY, ROOT)).toEqual([
      'packages/core/src/prayer-times.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads prayer.js may)',
      'apps/tv/src/prayer/day-times.settings.ts is in prayer.js: something prayer.js holds imports it statically (only the import() that loads settings.js may)',
    ]);
  });

  it('passes a build whose main.js holds none of those modules (a file rule names that file alone), in whatever order Rollup writes the files', () => {
    const modules = [...MAIN, at('apps/tv/src/lazy/lazy-file.ts'), at('apps/tv/src/lazy/cities-file.ts'), at('apps/tv/src/cities-other/x.ts'), at('apps/tv/src/settings-other/x.ts'), at('apps/tv/src/i18n/ar-other.ts'), at('apps/tv/src/i18n/ar.tsx'), at('apps/tv/src/licence/licence-schedule.ts'), at('apps/tv/src/licence/licence-chip.ts'), at('apps/tv/src/lazy/licence-file.ts'), at('apps/tv/src/lazy/remote-file.ts'), at('apps/tv/src/pairing/pair-qr.ts'), at('packages/core/src/qr-other.ts'), at('apps/tv/src/lazy/startup-file.ts'), at('apps/tv/src/backup/backup-request.ts'), at('apps/tv/src/backup/lookup-request.ts'), at('apps/tv/src/backup/backup-start.test.ts'), at('apps/tv/src/startup-other/x.ts'), '\0lablo-worker:' + at('apps/tv/src/settings/x.worker.ts')];
    expect(lazyProblems({ modules, lazy: files() }, APP_LAZY, ROOT)).toEqual([]);
    expect(lazyProblems({ modules, lazy: files().reverse() }, APP_LAZY, ROOT)).toEqual([]);
  });

  it('names each module of a lazy file that main.js holds', () => {
    const modules = [...MAIN, at('apps/tv/src/settings/backup-state.ts'), at('apps/tv/src/settings/MappingPage.tsx'), at('apps/tv/src/i18n/ar.ts'), at('apps/tv/src/cities/city-book.ts')];
    expect(lazyProblems({ modules, lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/settings/backup-state.ts is in main.js: something main.js holds imports it statically (only the import() that loads settings.js may)',
      'apps/tv/src/settings/MappingPage.tsx is in main.js: something main.js holds imports it statically (only the import() that loads settings.js may)',
      'apps/tv/src/i18n/ar.ts is in main.js: something main.js holds imports it statically (only the import() that loads ar.js may)',
      'apps/tv/src/cities/city-book.ts is in main.js: something main.js holds imports it statically (only the import() that loads cities.js may)',
    ]);
    // licence.js's page (step 72b).
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/licence/screens/licence-page.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/licence/screens/licence-page.ts is in main.js: something main.js holds imports it statically (only the import() that loads licence.js may)',
    ]);
    // licence.js's English words (step 74a1), not the catalogs beside them.
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/i18n/en-licence.ts'), at('apps/tv/src/i18n/loaded.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/i18n/en-licence.ts is in main.js: something main.js holds imports it statically (only the import() that loads licence.js may)',
    ]);
    // Samsung Checkout's store (step 76a2), not the rest of platform-tizen.
    expect(lazyProblems({ modules: [...MAIN, at('packages/platform-tizen/src/samsung-checkout.ts'), at('packages/platform-tizen/src/index.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'packages/platform-tizen/src/samsung-checkout.ts is in main.js: something main.js holds imports it statically (only the import() that loads licence.js may)',
    ]);
    // remote.js's companion, its English words and the QR encoder (step 78a1), not the rest of core.
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/remote/companion.ts'), at('apps/tv/src/i18n/en-remote.ts'), at('packages/core/src/qr.ts'), at('packages/core/src/index.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/remote/companion.ts is in main.js: something main.js holds imports it statically (only the import() that loads remote.js may)',
      'apps/tv/src/i18n/en-remote.ts is in main.js: something main.js holds imports it statically (only the import() that loads remote.js may)',
      'packages/core/src/qr.ts is in main.js: something main.js holds imports it statically (only the import() that loads remote.js may)',
    ]);
    // startup.js's entry and the backup's start screens (step 81c1) and the picker's words (81c2), not the backup's other modules.
    expect(
      lazyProblems({ modules: [...MAIN, at('apps/tv/src/startup/startup.ts'), at('apps/tv/src/backup/backup-start.ts'), at('apps/tv/src/backup/BackupStartApp.tsx'), at('apps/tv/src/i18n/en-viewers.ts'), at('apps/tv/src/backup/backup-schedule.ts')], lazy: files() }, APP_LAZY, ROOT),
    ).toEqual([
      'apps/tv/src/startup/startup.ts is in main.js: something main.js holds imports it statically (only the import() that loads startup.js may)',
      'apps/tv/src/backup/backup-start.ts is in main.js: something main.js holds imports it statically (only the import() that loads startup.js may)',
      'apps/tv/src/backup/BackupStartApp.tsx is in main.js: something main.js holds imports it statically (only the import() that loads startup.js may)',
      'apps/tv/src/i18n/en-viewers.ts is in main.js: something main.js holds imports it statically (only the import() that loads startup.js may)',
    ]);
    // Settings' English words (step 82c1): a file of their own, in neither main.js nor settings.js.
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/i18n/en-settings.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/i18n/en-settings.ts is in main.js: something main.js holds imports it statically (only the import() that loads en-settings.js may)',
    ]);
    const settingsWithWords = files().map((file) => (file.fileName === 'settings.js' ? lazy('settings.js', ['apps/tv/src/settings/settings.ts', 'apps/tv/src/i18n/en-settings.ts']) : file));
    expect(lazyProblems({ modules: MAIN, lazy: settingsWithWords }, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/i18n/en-settings.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads en-settings.js may)',
    ]);
    // licence.js's copy of the QR encoder (step 78w4b2a), in main.js or in remote.js.
    expect(lazyProblems({ modules: [...MAIN, at('packages/core/src/qr.licence.ts')], lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'packages/core/src/qr.licence.ts is in main.js: something main.js holds imports it statically (only the import() that loads licence.js may)',
    ]);
    const remoteWithCopy = files().map((file) => (file.fileName === 'remote.js' ? lazy('remote.js', ['apps/tv/src/remote/remote.ts', 'packages/core/src/qr.ts', 'packages/core/src/qr.licence.ts']) : file));
    expect(lazyProblems({ modules: MAIN, lazy: remoteWithCopy }, APP_LAZY, ROOT)).toEqual([
      'packages/core/src/qr.licence.ts is in remote.js: something remote.js holds imports it statically (only the import() that loads licence.js may)',
    ]);
  });

  it('names the legal text and the key points when main.js holds them (step 40d), each part by the file that may (steps 84e1 and 84e3)', () => {
    const modules = [...MAIN, at('packages/protocol/src/legal-common.ts'), at('packages/protocol/src/legal-en.ts'), at('packages/protocol/src/legal-ar.ts'), at('packages/protocol/src/legal-fr.ts'), at('packages/protocol/src/legal-es.ts'), at('packages/protocol/src/legal-key-ar.ts'), at('packages/protocol/src/legal-version.ts'), at('packages/protocol/src/legal-other.ts')];
    expect(lazyProblems({ modules, lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'packages/protocol/src/legal-common.ts is in main.js: something main.js holds imports it statically (only the import() that loads settings.js may)',
      'packages/protocol/src/legal-en.ts is in main.js: something main.js holds imports it statically (only the import() that loads legal-en.js may)',
      'packages/protocol/src/legal-ar.ts is in main.js: something main.js holds imports it statically (only the import() that loads legal-ar.js may)',
      'packages/protocol/src/legal-fr.ts is in main.js: something main.js holds imports it statically (only the import() that loads legal-fr.js may)',
      'packages/protocol/src/legal-es.ts is in main.js: something main.js holds imports it statically (only the import() that loads legal-es.js may)',
      'packages/protocol/src/legal-key-ar.ts is in main.js: something main.js holds imports it statically (only the import() that loads legal-ar.js may)',
    ]);
  });

  it("names a language's legal text that settings.js or another language's file holds (step 84e1)", () => {
    const build = { modules: MAIN, lazy: [lazy('settings.js', ['apps/tv/src/settings/settings.ts', 'packages/protocol/src/legal-common.ts', 'packages/protocol/src/legal-en.ts']), lazy('en-settings.js'), lazy('en-forms.js'), lazy('ar.js', ['apps/tv/src/i18n/ar.ts', 'packages/protocol/src/legal-ar.ts', 'packages/protocol/src/legal-common.ts']), lazy('fr.js'), lazy('es.js'), lazy('legal-en.js', ['packages/protocol/src/legal-en.ts']), lazy('legal-ar.js', ['packages/protocol/src/legal-ar.ts', 'packages/protocol/src/legal-key-ar.ts']), lazy('legal-fr.js', ['packages/protocol/src/legal-ar.ts', 'packages/protocol/src/legal-fr.ts', 'packages/protocol/src/legal-es.ts']), lazy('legal-es.js', ['packages/protocol/src/legal-es.ts', 'packages/protocol/src/legal-fr.ts', 'packages/protocol/src/legal-key-ar.ts']), lazy('cities.js'), lazy('licence.js'), lazy('remote.js'), lazy('startup.js'), lazy('onboarding.js'), lazy('prayer.js'), lazy('tips.js'), lazy('search.js'), lazy('yourdata.js')] };
    expect(lazyProblems(build, APP_LAZY, ROOT)).toEqual([
      'packages/protocol/src/legal-en.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads legal-en.js may)',
      'packages/protocol/src/legal-ar.ts is in ar.js: something ar.js holds imports it statically (only the import() that loads legal-ar.js may)',
      'packages/protocol/src/legal-common.ts is in ar.js: something ar.js holds imports it statically (only the import() that loads settings.js may)',
      'packages/protocol/src/legal-ar.ts is in legal-fr.js: something legal-fr.js holds imports it statically (only the import() that loads legal-ar.js may)',
      'packages/protocol/src/legal-es.ts is in legal-fr.js: something legal-fr.js holds imports it statically (only the import() that loads legal-es.js may)',
      'packages/protocol/src/legal-fr.ts is in legal-es.js: something legal-es.js holds imports it statically (only the import() that loads legal-fr.js may)',
      'packages/protocol/src/legal-key-ar.ts is in legal-es.js: something legal-es.js holds imports it statically (only the import() that loads legal-ar.js may)',
    ]);
  });

  it("names a module of one lazy file's that another lazy file holds", () => {
    const build = { modules: MAIN, lazy: [lazy('settings.js', ['apps/tv/src/settings/settings.ts', 'apps/tv/src/i18n/ar.ts', 'apps/tv/src/cities/countries.ts']), lazy('en-settings.js'), lazy('en-forms.js'), lazy('ar.js', ['apps/tv/src/i18n/ar.ts']), lazy('fr.js'), lazy('es.js'), lazy('legal-en.js'), lazy('legal-ar.js'), lazy('legal-fr.js'), lazy('legal-es.js'), lazy('cities.js', ['apps/tv/src/cities/cities.ts']), lazy('licence.js'), lazy('remote.js'), lazy('startup.js'), lazy('onboarding.js'), lazy('prayer.js'), lazy('tips.js'), lazy('search.js'), lazy('yourdata.js')] };
    expect(lazyProblems(build, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/i18n/ar.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads ar.js may)',
      'apps/tv/src/cities/countries.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads cities.js may)',
    ]);
    const own = { modules: MAIN, lazy: [lazy('settings.js', ['apps/tv/src/settings/settings.ts']), lazy('en-settings.js'), lazy('en-forms.js'), lazy('ar.js', ['apps/tv/src/i18n/ar.ts', 'apps/tv/src/settings/language-choice.ts']), lazy('fr.js'), lazy('es.js'), lazy('legal-en.js'), lazy('legal-ar.js'), lazy('legal-fr.js'), lazy('legal-es.js'), lazy('cities.js', ['apps/tv/src/cities/cities.ts']), lazy('licence.js'), lazy('remote.js'), lazy('startup.js'), lazy('onboarding.js'), lazy('prayer.js'), lazy('tips.js'), lazy('search.js'), lazy('yourdata.js')] };
    expect(lazyProblems(own, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/settings/language-choice.ts is in ar.js: something ar.js holds imports it statically (only the import() that loads settings.js may)',
    ]);
  });

  it('wants exactly the lazy files named', () => {
    const modules = MAIN;
    const all = 'settings.js, en-settings.js, en-forms.js, ar.js, fr.js, es.js, legal-en.js, legal-ar.js, legal-fr.js, legal-es.js, cities.js, licence.js, remote.js, startup.js, onboarding.js, prayer.js, tips.js, search.js, yourdata.js';
    expect(lazyProblems({ modules, lazy: [] }, APP_LAZY, ROOT)).toEqual([`the lazy files are none, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [...files(), lazy('help.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are ${all}, help.js, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [lazy('settings.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings.js, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [lazy('settings2.js'), lazy('en-settings.js'), lazy('en-forms.js'), lazy('ar.js'), lazy('fr.js'), lazy('es.js'), lazy('legal-en.js'), lazy('legal-ar.js'), lazy('legal-fr.js'), lazy('legal-es.js'), lazy('cities.js'), lazy('licence.js'), lazy('remote.js'), lazy('startup.js'), lazy('onboarding.js'), lazy('prayer.js'), lazy('tips.js'), lazy('search.js'), lazy('yourdata.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings2.js, en-settings.js, en-forms.js, ar.js, fr.js, es.js, legal-en.js, legal-ar.js, legal-fr.js, legal-es.js, cities.js, licence.js, remote.js, startup.js, onboarding.js, prayer.js, tips.js, search.js, yourdata.js, not ${all}`]);
    // Settings without its words (step 82c1).
    expect(lazyProblems({ modules, lazy: files().filter((file) => file.fileName !== 'en-settings.js') }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings.js, en-forms.js, ar.js, fr.js, es.js, legal-en.js, legal-ar.js, legal-fr.js, legal-es.js, cities.js, licence.js, remote.js, startup.js, onboarding.js, prayer.js, tips.js, search.js, yourdata.js, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [lazy('settings.js'), lazy('ar.js'), lazy('cities.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings.js, ar.js, cities.js, not ${all}`]);
  });

  it("wants touch.js in Android's build only, with the touch app's part and the touch kit (step 103a1)", () => {
    expect(appLazy('tizen')).toBe(APP_LAZY);
    expect(appLazy('webos')).toBe(APP_LAZY);
    expect(appLazy('android').files).toEqual([...APP_LAZY.files, { file: 'touch.js', only: ['apps/tv/src/touch/', 'apps/tv/src/i18n/en-touch.ts', 'packages/ui/src/touch.ts', 'packages/ui/src/touch/'] }]);
    const android = [...files(), lazy('touch.js', ['apps/tv/src/touch/touch.tsx', 'apps/tv/src/i18n/en-touch.ts', 'packages/ui/src/touch.ts', 'packages/ui/src/touch/metrics.ts'])];
    expect(lazyProblems({ modules: MAIN, lazy: android }, appLazy('android'), ROOT)).toEqual([]);
    // The kit in main.js (a static import from main's code): refused.
    expect(lazyProblems({ modules: [...MAIN, at('packages/ui/src/touch/metrics.ts')], lazy: android }, appLazy('android'), ROOT)).toEqual([
      'packages/ui/src/touch/metrics.ts is in main.js: something main.js holds imports it statically (only the import() that loads touch.js may)',
    ]);
    // touch.js's words in main.js (step 103b1): refused, as search.js's are.
    expect(lazyProblems({ modules: [...MAIN, at('apps/tv/src/i18n/en-touch.ts')], lazy: android }, appLazy('android'), ROOT)).toEqual([
      'apps/tv/src/i18n/en-touch.ts is in main.js: something main.js holds imports it statically (only the import() that loads touch.js may)',
    ]);
    // A TV's build with touch.js: refused.
    expect(lazyProblems({ modules: MAIN, lazy: android }, appLazy('tizen'), ROOT)[0]).toMatch(/^the lazy files are .*touch\.js, not /);
  });

  it('takes a rule of one file as before', () => {
    const one: LazyRule = { files: [{ file: 'settings.js', only: ['apps/tv/src/settings/'] }] };
    expect(lazyProblems({ modules: MAIN, lazy: [lazy('settings.js')] }, one, ROOT)).toEqual([]);
    expect(lazyProblems({ modules: MAIN, lazy: [lazy('settings.js'), lazy('ar.js')] }, one, ROOT)).toEqual(['the lazy files are settings.js, ar.js, not settings.js']);
  });
});
