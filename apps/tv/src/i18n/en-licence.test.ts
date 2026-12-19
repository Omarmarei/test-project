// RELAY step 74a1: licence.js's English words live in licence.js (./en-licence.ts), not in main.js;
// step 78a1: remote.js's in remote.js (./en-remote.ts); step 81c2: startup.js's in startup.js (./en-viewers.ts);
// step 82c1: settings.js's in a file of their own, en-settings.js (./en-settings.ts);
// step 96a: onboarding.js's in onboarding.js (./en-onboarding.ts); step 96i2: tips.js's in tips.js (./en-tips.ts);
// step 102d3: the words onboarding.js and settings.js share in a file of their own, en-forms.js (./en-forms.ts).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pseudoLocalize } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { AR } from './ar';
import { EN } from './en';
import { EN_FORMS } from './en-forms';
import { EN_GALLERY } from './en-gallery';
import { EN_LICENCE } from './en-licence';
import { EN_ONBOARDING } from './en-onboarding';
import { EN_PRAYER } from './en-prayer';
import { EN_REMOTE } from './en-remote';
import { EN_SEARCH } from './en-search';
import { EN_SETTINGS } from './en-settings';
import { EN_TIPS } from './en-tips';
import { EN_TOUCH } from './en-touch';
import { EN_VIEWERS } from './en-viewers';
import { ENGLISH } from './english';
import { appI18n } from './index';
import { LOADED, addEnglish } from './loaded';

const SRC = join(__dirname, '..');

/** The app's sources by their path under apps/tv/src: no tests, no catalogs. */
function sources(dir = SRC, found: Array<[string, string]> = []): Array<[string, string]> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const file = relative(SRC, path).replace(/\\/g, '/');
    if (statSync(path).isDirectory()) {
      if (file !== 'i18n') sources(path, found);
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      found.push([file, readFileSync(path, 'utf8')]);
    }
  }
  return found;
}

/** onboarding.js's sources (step 96a; tools/build/src/lazy-files.ts's `APP_LAZY`): the rest of apps/tv/src/onboarding/ is main's. */
const ONBOARDING_FILES = ['onboarding/onboarding.ts', 'onboarding/onboarding-state.ts', 'onboarding/OnboardingApp.tsx', 'onboarding/agree.ts', 'onboarding/AgreePage.tsx', 'onboarding/look-back.ts', 'onboarding/restore-code.ts', 'onboarding/restore-run.ts', 'onboarding/RestoreCodePage.tsx'];

/**
 * tips.js's sources (step 96i2; `APP_LAZY`): the rest of apps/tv/src/tips/ (the start's budget) is main's. And
 * "What's new"'s entries (step 96i5, tips/whats-new.ts): main.js keeps the list, but only names its lines' keys,
 * which tips.js reads (`TipsFile.whatsNew` gets the entry).
 */
const TIPS_FILES = ['tips/tips.ts', 'tips/whats-new.ts'];

/** startup.js's sources outside apps/tv/src/startup/ (step 81c1; `APP_LAZY`): "Looking for your backup" and "Welcome back" (step 102c: their words too). */
const STARTUP_FILES = ['backup/backup-start.ts', 'backup/BackupStartApp.tsx'];

/** search.js's sources (step 96r0; `APP_LAZY`): the rest of apps/tv/src/search/ (the screen's id, the header's icon) is main's. */
const SEARCH_FILES = ['search/search.ts', 'search/search-state.ts', 'search/SearchScreen.tsx'];

/** prayer.js's sources (step 96a; `APP_LAZY`): the rest of apps/tv/src/prayer/ (the settings, the Hijri date, the countdown's words) is main's. */
const PRAYER_FILES = ['prayer/prayer.ts', 'prayer/prayer-clock.ts', 'prayer/prayer-acts.ts', 'prayer/ramadan.ts', 'prayer/day-times.ts'];

/** The file that holds a source in the TV build: licence.js holds apps/tv/src/licence/screens/, remote.js apps/tv/src/remote/, startup.js apps/tv/src/startup/. */
const holder = (file: string): string =>
  ONBOARDING_FILES.indexOf(file) !== -1
    ? 'onboarding.js'
    : TIPS_FILES.indexOf(file) !== -1
    ? 'tips.js'
    : file.indexOf('licence/screens/') === 0
    ? 'licence.js'
    : file.indexOf('remote/') === 0
      ? 'remote.js'
      : file.indexOf('startup/') === 0 || STARTUP_FILES.indexOf(file) !== -1
        ? 'startup.js'
        : SEARCH_FILES.indexOf(file) !== -1
        ? 'search.js'
        : PRAYER_FILES.indexOf(file) !== -1
        ? 'prayer.js'
        : file.indexOf('touch/') === 0
        ? // The touch app's part (step 103b1; Android's `ANDROID_LAZY`).
          'touch.js'
        : file.indexOf('settings/') === 0 || file.indexOf('your-data/') === 0
          ? // yourdata.js (legal run, Task 11) opens only from Settings, once en-settings.js is in: its words are Settings'.
            'settings.js'
          : 'elsewhere';

/** Each key and the sources that read it (its quoted literal: the screens call `t('licence.make')`), sorted: a folder's own order is another on Linux (CI) than on Windows. */
function readers(keys: readonly string[]): Map<string, string[]> {
  const all = sources();
  const found = new Map<string, string[]>();
  for (const key of keys) {
    const quoted = new RegExp(`['"\`]${key.replace(/\./g, '\\.')}['"\`]`);
    found.set(
      key,
      all.filter(([, text]) => quoted.test(text)).map(([file]) => file).sort(),
    );
  }
  return found;
}

describe("licence.js's English words", () => {
  const read = readers(Object.keys(ENGLISH));

  it('finds the sources (the scan reads the screens and main alike)', () => {
    expect(read.get('licence.make')).toEqual(['licence/screens/LicencePage.tsx']);
    expect(read.get('licence.chip')).toEqual(['live/LiveApp.tsx']);
    expect(read.get('licence.chipPass')).toEqual(['live/LiveApp.tsx']);
    expect(read.get('action.cancel')!.length).toBeGreaterThan(1);
  });

  it('are read by licence.js alone: none is read anywhere else, so main never shows one before the file is in', () => {
    const elsewhere = Object.keys(EN_LICENCE).filter((key) => read.get(key)!.some((file) => holder(file) !== 'licence.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_LICENCE).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word licence.js alone reads: main.js keeps none of them', () => {
    const onlyLicence = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'licence.js');
    });
    expect(onlyLicence).toEqual([]);
  });

  it("share no key with main's English, and together they are the app's English (Arabic has every key)", () => {
    expect(Object.keys(EN_LICENCE).filter((key) => key in EN)).toEqual([]);
    expect(Object.keys(AR).sort()).toEqual(Object.keys(ENGLISH).sort());
    // Main's licence words: the live header's countdown, a trial's and a pass's (step 96h1).
    expect('licence.chip' in EN).toBe(true);
    expect('licence.chipPass' in EN).toBe(true);
    expect('licence.make' in EN).toBe(false);
  });
});

describe("remote.js's English words (step 78a1)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds the remote's screen and Settings' row", () => {
    expect(read.get('remote.disconnect')).toEqual(['remote/RemoteScreen.tsx']);
    expect(read.get('settings.remote')).toEqual(['settings/SettingsScreen.tsx', 'settings/help-text.ts']);
  });

  it('are read by remote.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_REMOTE).filter((key) => read.get(key)!.some((file) => holder(file) !== 'remote.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_REMOTE).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word remote.js alone reads: main.js keeps none of them', () => {
    const onlyRemote = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'remote.js');
    });
    expect(onlyRemote).toEqual([]);
  });

  it("share no key with main's English or licence.js's, and Arabic has every one", () => {
    expect(Object.keys(EN_REMOTE).filter((key) => key in EN || key in EN_LICENCE)).toEqual([]);
    expect(Object.keys(ENGLISH).sort()).toEqual(
      [...Object.keys(EN), ...Object.keys(EN_GALLERY), ...Object.keys(EN_LICENCE), ...Object.keys(EN_REMOTE), ...Object.keys(EN_VIEWERS), ...Object.keys(EN_SETTINGS), ...Object.keys(EN_ONBOARDING), ...Object.keys(EN_TIPS), ...Object.keys(EN_SEARCH), ...Object.keys(EN_PRAYER), ...Object.keys(EN_FORMS), ...Object.keys(EN_TOUCH)].sort(),
    );
    expect(Object.keys(EN_REMOTE).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("startup.js's viewer words (step 81c2)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds the picker's view", () => {
    expect(read.get('viewers.pickTitle')).toEqual(['startup/WhoApp.tsx']);
  });

  it('are read by startup.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_VIEWERS).filter((key) => read.get(key)!.some((file) => holder(file) !== 'startup.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_VIEWERS).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word startup.js alone reads: main.js keeps none of them', () => {
    const onlyStartup = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'startup.js');
    });
    expect(onlyStartup).toEqual([]);
  });

  it("share no key with the other parts, and Arabic has every one", () => {
    expect(Object.keys(EN_VIEWERS).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE)).toEqual([]);
    expect(Object.keys(EN_VIEWERS).filter((key) => !(key in AR))).toEqual([]);
  });

  it('hold "Welcome back"\'s words, which startup.js alone reads (step 102c)', () => {
    expect(holder('backup/BackupStartApp.tsx')).toBe('startup.js');
    expect(holder('backup/backup-schedule.ts')).toBe('elsewhere');
    expect(read.get('backup.welcomeTitle')).toEqual(['backup/BackupStartApp.tsx']);
    expect('backup.welcomeTitle' in EN_VIEWERS && !('backup.welcomeTitle' in EN)).toBe(true);
  });
});

describe("search.js's words (step 102c)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds the search screen in search.js, and the header's button and Help's title elsewhere", () => {
    expect(read.get('search.field')).toEqual(['search/SearchScreen.tsx']);
    expect(holder('search/search-id.ts')).toBe('elsewhere');
    expect(read.get('search.title')).toEqual(['search/SearchScreen.tsx', 'settings/help-text.ts']);
  });

  it('are read by search.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_SEARCH).filter((key) => read.get(key)!.some((file) => holder(file) !== 'search.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_SEARCH).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word search.js alone reads: main.js keeps none of them', () => {
    const onlySearch = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'search.js');
    });
    expect(onlySearch).toEqual([]);
  });

  it('share no key with the other parts, and Arabic has every one', () => {
    expect(Object.keys(EN_SEARCH).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS || key in EN_SETTINGS || key in EN_ONBOARDING || key in EN_TIPS)).toEqual([]);
    expect(Object.keys(EN_SEARCH).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("prayer.js's words (step 102d3)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds the alerts' cards in prayer.js, and the prayers' names and the countdown elsewhere", () => {
    expect(read.get('prayerAlert.ok')).toEqual(['prayer/prayer-clock.ts']);
    expect(holder('prayer/prayer-clock.ts')).toBe('prayer.js');
    expect(holder('prayer/prayer-store.ts')).toBe('elsewhere');
    expect(holder('prayer/ramadan-text.ts')).toBe('elsewhere');
  });

  it('are read by prayer.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_PRAYER).filter((key) => read.get(key)!.some((file) => holder(file) !== 'prayer.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_PRAYER).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word prayer.js alone reads: main.js keeps none of them', () => {
    const onlyPrayer = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'prayer.js');
    });
    expect(onlyPrayer).toEqual([]);
  });

  it('share no key with the other parts, and Arabic has every one', () => {
    expect(Object.keys(EN_PRAYER).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS || key in EN_SETTINGS || key in EN_ONBOARDING || key in EN_TIPS || key in EN_SEARCH)).toEqual([]);
    expect(Object.keys(EN_PRAYER).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("touch.js's words (step 103b1)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds the tab bar in touch.js, and its other tabs' words in main", () => {
    expect(read.get('touch.library')).toEqual(['touch/touch-live.tsx']);
    expect(read.get('touch.search')).toEqual(['touch/touch-live.tsx']);
    expect(holder('touch/touch-live.tsx')).toBe('touch.js');
    expect(read.get('guide.title')!.every((file) => holder(file) === 'touch.js')).toBe(false);
  });

  it('are read by touch.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_TOUCH).filter((key) => read.get(key)!.some((file) => holder(file) !== 'touch.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_TOUCH).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word touch.js alone reads: main.js keeps none of them', () => {
    const onlyTouch = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'touch.js');
    });
    expect(onlyTouch).toEqual([]);
  });

  it('share no key with the other parts, and every language has every one', () => {
    expect(Object.keys(EN_TOUCH).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS || key in EN_SETTINGS || key in EN_ONBOARDING || key in EN_TIPS || key in EN_SEARCH || key in EN_PRAYER || key in EN_FORMS || key in EN_GALLERY)).toEqual([]);
    expect(Object.keys(EN_TOUCH).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("Settings' English words (step 82c1)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds Settings' views", () => {
    expect(read.get('appearance.theme')).toEqual(['settings/PlayerSettingsPage.tsx']);
    expect(holder('settings/PlayerSettingsPage.tsx')).toBe('settings.js');
  });

  it('are read by settings.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_SETTINGS).filter((key) => read.get(key)!.some((file) => holder(file) !== 'settings.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_SETTINGS).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word settings.js alone reads: main.js keeps none of them', () => {
    const onlySettings = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'settings.js');
    });
    expect(onlySettings).toEqual([]);
  });

  it('share no key with the other parts, and Arabic has every one', () => {
    expect(Object.keys(EN_SETTINGS).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS)).toEqual([]);
    expect(Object.keys(EN_SETTINGS).filter((key) => !(key in AR))).toEqual([]);
    // Most of Settings' English (453 words at step 82c1); a word another screen also reads stays in main's part.
    expect(Object.keys(EN_SETTINGS).length).toBeGreaterThan(400);
  });
});

describe("onboarding.js's words (step 96a)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds onboarding's screens, and the form's words that Settings shares", () => {
    expect(read.get('agree.yes')).toEqual(['onboarding/AgreePage.tsx']);
    expect(holder('onboarding/AgreePage.tsx')).toBe('onboarding.js');
    // The form's hint: onboarding and Settings › Sources, so en-forms.js's (step 102d3).
    expect(holder('onboarding/form.ts')).toBe('elsewhere');
    expect('onboarding.typeHint' in EN_FORMS).toBe(true);
  });

  it('are read by onboarding.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_ONBOARDING).filter((key) => read.get(key)!.some((file) => holder(file) !== 'onboarding.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_ONBOARDING).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word onboarding.js alone reads: main.js keeps none of them', () => {
    const onlyOnboarding = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'onboarding.js');
    });
    expect(onlyOnboarding).toEqual([]);
  });

  it('share no key with the other parts, and Arabic has every one', () => {
    expect(Object.keys(EN_ONBOARDING).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS || key in EN_SETTINGS)).toEqual([]);
    expect(Object.keys(EN_ONBOARDING).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("the source form's words, en-forms.js (step 102d3)", () => {
  const read = readers(Object.keys(ENGLISH));
  /** Setup's and Settings' files, the two that load en-forms.js. */
  const loads = (file: string): boolean => holder(file) === 'onboarding.js' || holder(file) === 'settings.js';

  it('finds the form in setup and in Settings', () => {
    expect(read.get('field.server')).toEqual(['onboarding/OnboardingApp.tsx', 'settings/SettingsScreen.tsx', 'settings/SourceDialogs.tsx']);
    expect(read.get('onboarding.typeHint')).toEqual(['onboarding/OnboardingApp.tsx', 'settings/SourceDialogs.tsx']);
    expect(read.get('backup.restoreNewer')).toEqual(['onboarding/RestoreCodePage.tsx', 'settings/BackupPage.tsx']);
  });

  it('are read by onboarding.js and settings.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_FORMS).filter((key) => !read.get(key)!.every(loads));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_FORMS).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word only those two read: main.js keeps none of them', () => {
    const onlyThem = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every(loads);
    });
    expect(onlyThem).toEqual([]);
    // The name field's label: the favourites panel's too, so main's.
    expect('field.name' in EN).toBe(true);
  });

  it('share no key with the other parts, and Arabic has every one', () => {
    expect(Object.keys(EN_FORMS).filter((key) => key in EN || key in EN_SETTINGS || key in EN_ONBOARDING)).toEqual([]);
    expect(Object.keys(EN_FORMS).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("tips.js's words (step 96i2)", () => {
  const read = readers(Object.keys(ENGLISH));

  it("finds the tips' cards in tips.js, and main's budget elsewhere", () => {
    expect(read.get('tips.showMe')).toEqual(['tips/tips.ts']);
    expect(holder('tips/tips.ts')).toBe('tips.js');
    expect(holder('tips/tip-budget.ts')).toBe('elsewhere');
  });

  it('are read by tips.js alone, every one of them', () => {
    const elsewhere = Object.keys(EN_TIPS).filter((key) => read.get(key)!.some((file) => holder(file) !== 'tips.js'));
    expect(elsewhere).toEqual([]);
    const unread = Object.keys(EN_TIPS).filter((key) => read.get(key)!.length === 0);
    expect(unread).toEqual([]);
  });

  it('take every word tips.js alone reads: main.js keeps none of them', () => {
    const onlyTips = Object.keys(EN).filter((key) => {
      const files = read.get(key)!;
      return files.length > 0 && files.every((file) => holder(file) === 'tips.js');
    });
    expect(onlyTips).toEqual([]);
  });

  it('share no key with the other parts, and Arabic has every one', () => {
    expect(Object.keys(EN_TIPS).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS || key in EN_SETTINGS || key in EN_ONBOARDING)).toEqual([]);
    expect(Object.keys(EN_TIPS).filter((key) => !(key in AR))).toEqual([]);
  });
});

describe("the developer gallery's words (./en-gallery.ts, legal Task 13)", () => {
  const read = readers(Object.keys(ENGLISH));

  it('are read by the galleries alone, every one of them, and main.js keeps none', () => {
    expect(Object.keys(EN_GALLERY).filter((key) => read.get(key)!.length === 0 || read.get(key)!.some((file) => file.indexOf('gallery/') !== 0))).toEqual([]);
    expect(Object.keys(EN).filter((key) => key.indexOf('gallery.') === 0)).toEqual([]);
    expect(Object.keys(EN_GALLERY).filter((key) => key in EN || key in EN_LICENCE || key in EN_REMOTE || key in EN_VIEWERS || key in EN_SETTINGS || key in EN_ONBOARDING || key in EN_TIPS || !(key in AR))).toEqual([]);
  });
});

describe('addEnglish', () => {
  const kept = LOADED.en;
  afterEach(() => {
    LOADED.en = kept;
  });

  it("adds licence.js's words to the app's English, keeping main's; a runtime made before finds them", () => {
    // (test/vitest-setup.ts adds them, as on a TV once licence.js has loaded.)
    expect(LOADED.en).toEqual(ENGLISH);
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    const before = appI18n('en-US', { isolate: false });
    const pseudo = appI18n('en-XA', { isolate: false });
    // Until licence.js is in, its key has no English: the runtime shows the key.
    expect(appI18n('en-US').t('licence.make')).toBe('licence.make');
    addEnglish(EN_LICENCE);
    expect(before.t('licence.make')).toBe('Make a Lablo code');
    expect(pseudo.t('licence.make')).toBe(pseudoLocalize(EN_LICENCE['licence.make']));
    expect(appI18n('en-US', { isolate: false }).t('lock.buy')).toBe('Buy');
    expect(appI18n('en-US', { isolate: false }).t('action.cancel')).toBe(EN['action.cancel']);
    expect(LOADED.en).toEqual({ ...EN, ...EN_LICENCE });
    // Main's catalog stays as written.
    expect('licence.make' in EN).toBe(false);
    // Twice is the same.
    addEnglish(EN_LICENCE);
    expect(LOADED.en).toEqual({ ...EN, ...EN_LICENCE });
    // remote.js's part (step 78a1) beside it.
    expect(appI18n('en-US').t('remote.title')).toBe('remote.title');
    addEnglish(EN_REMOTE);
    expect(before.t('remote.title')).toBe('Phone remote');
    expect(LOADED.en).toEqual({ ...EN, ...EN_LICENCE, ...EN_REMOTE });
    // startup.js's part (step 81c2) too.
    expect(appI18n('en-US').t('viewers.pickTitle')).toBe('viewers.pickTitle');
    addEnglish(EN_VIEWERS);
    expect(before.t('viewers.pickTitle')).toBe("Who's watching?");
    expect(LOADED.en).toEqual({ ...EN, ...EN_LICENCE, ...EN_REMOTE, ...EN_VIEWERS });
    // And en-settings.js's (step 82c1).
    expect(appI18n('en-US').t('appearance.theme')).toBe('appearance.theme');
    addEnglish(EN_SETTINGS);
    expect(before.t('appearance.theme')).toBe('Theme');
    // And onboarding.js's (step 96a).
    expect(appI18n('en-US').t('agree.yes')).toBe('agree.yes');
    addEnglish(EN_ONBOARDING);
    expect(before.t('agree.yes')).toBe('I agree');
    // And tips.js's (step 96i2).
    expect(appI18n('en-US').t('tips.showMe')).toBe('tips.showMe');
    addEnglish(EN_TIPS);
    expect(before.t('tips.showMe')).toBe('Show me');
    // And search.js's (step 102c).
    expect(appI18n('en-US').t('search.field')).toBe('search.field');
    addEnglish(EN_SEARCH);
    expect(before.t('search.field')).toBe('Channels, movies and series');
    // And prayer.js's (step 102d3).
    expect(appI18n('en-US').t('prayerAlert.resume')).toBe('prayerAlert.resume');
    addEnglish(EN_PRAYER);
    expect(before.t('prayerAlert.resume')).toBe('Resume now');
    // And en-forms.js's (step 102d3).
    expect(appI18n('en-US').t('field.server')).toBe('field.server');
    addEnglish(EN_FORMS);
    expect(before.t('field.server')).toBe('Server address');
    // And the developer gallery's (legal Task 13: out of main.js).
    expect(appI18n('en-US').t('gallery.title')).toBe('gallery.title');
    addEnglish(EN_GALLERY);
    expect(before.t('gallery.title')).toBe('Components');
    // And touch.js's (step 103b1).
    expect(appI18n('en-US').t('touch.library')).toBe('touch.library');
    addEnglish(EN_TOUCH);
    expect(before.t('touch.library')).toBe('Library');
    expect(LOADED.en).toEqual(ENGLISH);
  });

  it('leaves Arabic as it is', () => {
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    addEnglish(EN_LICENCE);
    expect(LOADED.ar).toBe(AR);
    expect(appI18n('ar-SA').t('licence.make')).toBe(AR['licence.make']);
  });
});
