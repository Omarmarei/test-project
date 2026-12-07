import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LazyRule } from './lazy-files';
import { APP_LAZY, lazyProblems } from './lazy-files';

const ROOT = path.resolve('/repo');
const at = (file: string): string => path.join(ROOT, ...file.split('/'));
const lazy = (fileName: string, modules: string[] = []) => ({ fileName, code: '', inlinedBytes: 0, modules: modules.map(at) });
/** A build that keeps every rule: each file with one module of its own. */
const files = () => [lazy('settings.js', ['apps/tv/src/settings/settings.ts']), lazy('en-settings.js', ['apps/tv/src/i18n/en-settings.ts']), lazy('ar.js', ['apps/tv/src/i18n/ar.ts']), lazy('fr.js', ['apps/tv/src/i18n/fr.ts']), lazy('es.js', ['apps/tv/src/i18n/es.ts']), lazy('cities.js', ['apps/tv/src/cities/cities.ts', 'apps/tv/src/cities/cities-data.ts']), lazy('licence.js', ['apps/tv/src/licence/screens/licence.ts', 'packages/core/src/qr.licence.ts']), lazy('remote.js', ['apps/tv/src/remote/remote.ts', 'packages/core/src/qr.ts']), lazy('startup.js', ['apps/tv/src/startup/startup.ts', 'apps/tv/src/backup/backup-start.ts', 'apps/tv/src/backup/BackupStartApp.tsx'])];
const MAIN = [at('apps/tv/src/main.tsx'), at('apps/tv/src/i18n/index.ts'), at('apps/tv/src/i18n/en.ts')];

describe('the lazy files of a split app build (RELAY steps 35e, 61d, 69c1, 72b, 74a1, 78a1, 81c1, 82c1, 84c and 84d)', () => {
  it("wants settings.js with all of apps/tv/src/settings/ and the legal text, en-settings.js with Settings' English words, ar.js, fr.js and es.js with the Arabic, French and Spanish catalogs, cities.js with all of apps/tv/src/cities/, licence.js with all of apps/tv/src/licence/screens/ and its English words, remote.js with all of apps/tv/src/remote/, its English words and the QR encoder, and startup.js with all of apps/tv/src/startup/, the start screens of the backup and the English words of the picker", () => {
    expect(APP_LAZY).toEqual({
      files: [
        { file: 'settings.js', only: ['apps/tv/src/settings/', 'packages/protocol/src/legal-common.ts'] },
        { file: 'en-settings.js', only: ['apps/tv/src/i18n/en-settings.ts', 'apps/tv/src/i18n/help-en.ts', 'packages/protocol/src/legal-en.ts'] },
        { file: 'ar.js', only: ['apps/tv/src/i18n/ar.ts', 'apps/tv/src/i18n/help-ar.ts', 'packages/protocol/src/legal-ar.ts'] },
        { file: 'fr.js', only: ['apps/tv/src/i18n/fr.ts', 'apps/tv/src/i18n/help-fr.ts', 'packages/protocol/src/legal-fr.ts'] },
        { file: 'es.js', only: ['apps/tv/src/i18n/es.ts', 'apps/tv/src/i18n/help-es.ts', 'packages/protocol/src/legal-es.ts'] },
        { file: 'cities.js', only: ['apps/tv/src/cities/'] },
        { file: 'licence.js', only: ['apps/tv/src/licence/screens/', 'apps/tv/src/i18n/en-licence.ts', 'packages/platform-tizen/src/samsung-checkout.ts', 'packages/core/src/qr.licence.ts'] },
        { file: 'remote.js', only: ['apps/tv/src/remote/', 'apps/tv/src/i18n/en-remote.ts', 'packages/core/src/qr.ts'] },
        {
          file: 'startup.js',
          only: ['apps/tv/src/startup/', 'apps/tv/src/backup/backup-start.ts', 'apps/tv/src/backup/BackupStartApp.tsx', 'apps/tv/src/i18n/en-viewers.ts', 'packages/data/src/viewers.startup.ts', 'packages/data/src/parental.startup.ts'],
        },
      ],
    });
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

  it('names the legal text when main.js holds it (step 40d), each part by the file that may (steps 84e1 and 84e3)', () => {
    const modules = [...MAIN, at('packages/protocol/src/legal-common.ts'), at('packages/protocol/src/legal-en.ts'), at('packages/protocol/src/legal-ar.ts'), at('packages/protocol/src/legal-fr.ts'), at('packages/protocol/src/legal-es.ts'), at('packages/protocol/src/legal-other.ts')];
    expect(lazyProblems({ modules, lazy: files() }, APP_LAZY, ROOT)).toEqual([
      'packages/protocol/src/legal-common.ts is in main.js: something main.js holds imports it statically (only the import() that loads settings.js may)',
      'packages/protocol/src/legal-en.ts is in main.js: something main.js holds imports it statically (only the import() that loads en-settings.js may)',
      'packages/protocol/src/legal-ar.ts is in main.js: something main.js holds imports it statically (only the import() that loads ar.js may)',
      'packages/protocol/src/legal-fr.ts is in main.js: something main.js holds imports it statically (only the import() that loads fr.js may)',
      'packages/protocol/src/legal-es.ts is in main.js: something main.js holds imports it statically (only the import() that loads es.js may)',
    ]);
  });

  it("names a language's legal text that settings.js or another language's file holds (step 84e1)", () => {
    const build = { modules: MAIN, lazy: [lazy('settings.js', ['apps/tv/src/settings/settings.ts', 'packages/protocol/src/legal-common.ts', 'packages/protocol/src/legal-en.ts']), lazy('en-settings.js', ['apps/tv/src/i18n/en-settings.ts', 'packages/protocol/src/legal-en.ts']), lazy('ar.js', ['apps/tv/src/i18n/ar.ts', 'packages/protocol/src/legal-ar.ts', 'packages/protocol/src/legal-common.ts']), lazy('fr.js', ['packages/protocol/src/legal-ar.ts', 'packages/protocol/src/legal-fr.ts', 'packages/protocol/src/legal-es.ts']), lazy('es.js', ['packages/protocol/src/legal-es.ts', 'packages/protocol/src/legal-fr.ts']), lazy('cities.js'), lazy('licence.js'), lazy('remote.js'), lazy('startup.js')] };
    expect(lazyProblems(build, APP_LAZY, ROOT)).toEqual([
      'packages/protocol/src/legal-en.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads en-settings.js may)',
      'packages/protocol/src/legal-common.ts is in ar.js: something ar.js holds imports it statically (only the import() that loads settings.js may)',
      'packages/protocol/src/legal-ar.ts is in fr.js: something fr.js holds imports it statically (only the import() that loads ar.js may)',
      'packages/protocol/src/legal-es.ts is in fr.js: something fr.js holds imports it statically (only the import() that loads es.js may)',
      'packages/protocol/src/legal-fr.ts is in es.js: something es.js holds imports it statically (only the import() that loads fr.js may)',
    ]);
  });

  it("names a module of one lazy file's that another lazy file holds", () => {
    const build = { modules: MAIN, lazy: [lazy('settings.js', ['apps/tv/src/settings/settings.ts', 'apps/tv/src/i18n/ar.ts', 'apps/tv/src/cities/countries.ts']), lazy('en-settings.js'), lazy('ar.js', ['apps/tv/src/i18n/ar.ts']), lazy('fr.js'), lazy('es.js'), lazy('cities.js', ['apps/tv/src/cities/cities.ts']), lazy('licence.js'), lazy('remote.js'), lazy('startup.js')] };
    expect(lazyProblems(build, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/i18n/ar.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads ar.js may)',
      'apps/tv/src/cities/countries.ts is in settings.js: something settings.js holds imports it statically (only the import() that loads cities.js may)',
    ]);
    const own = { modules: MAIN, lazy: [lazy('settings.js', ['apps/tv/src/settings/settings.ts']), lazy('en-settings.js'), lazy('ar.js', ['apps/tv/src/i18n/ar.ts', 'apps/tv/src/settings/language-choice.ts']), lazy('fr.js'), lazy('es.js'), lazy('cities.js', ['apps/tv/src/cities/cities.ts']), lazy('licence.js'), lazy('remote.js'), lazy('startup.js')] };
    expect(lazyProblems(own, APP_LAZY, ROOT)).toEqual([
      'apps/tv/src/settings/language-choice.ts is in ar.js: something ar.js holds imports it statically (only the import() that loads settings.js may)',
    ]);
  });

  it('wants exactly the lazy files named', () => {
    const modules = MAIN;
    const all = 'settings.js, en-settings.js, ar.js, fr.js, es.js, cities.js, licence.js, remote.js, startup.js';
    expect(lazyProblems({ modules, lazy: [] }, APP_LAZY, ROOT)).toEqual([`the lazy files are none, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [...files(), lazy('help.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are ${all}, help.js, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [lazy('settings.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings.js, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [lazy('settings2.js'), lazy('en-settings.js'), lazy('ar.js'), lazy('fr.js'), lazy('es.js'), lazy('cities.js'), lazy('licence.js'), lazy('remote.js'), lazy('startup.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings2.js, en-settings.js, ar.js, fr.js, es.js, cities.js, licence.js, remote.js, startup.js, not ${all}`]);
    // Settings without its words (step 82c1).
    expect(lazyProblems({ modules, lazy: files().filter((file) => file.fileName !== 'en-settings.js') }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings.js, ar.js, fr.js, es.js, cities.js, licence.js, remote.js, startup.js, not ${all}`]);
    expect(lazyProblems({ modules, lazy: [lazy('settings.js'), lazy('ar.js'), lazy('cities.js')] }, APP_LAZY, ROOT)).toEqual([`the lazy files are settings.js, ar.js, cities.js, not ${all}`]);
  });

  it('takes a rule of one file as before', () => {
    const one: LazyRule = { files: [{ file: 'settings.js', only: ['apps/tv/src/settings/'] }] };
    expect(lazyProblems({ modules: MAIN, lazy: [lazy('settings.js')] }, one, ROOT)).toEqual([]);
    expect(lazyProblems({ modules: MAIN, lazy: [lazy('settings.js'), lazy('ar.js')] }, one, ROOT)).toEqual(['the lazy files are settings.js, ar.js, not settings.js']);
  });
});
