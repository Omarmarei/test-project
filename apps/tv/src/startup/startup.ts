import { createBackupStart } from '../backup/backup-start';
import { BackupStartApp } from '../backup/BackupStartApp';
import { EN_VIEWERS } from '../i18n/en-viewers';
import { addEnglish } from '../i18n/loaded';
import type { ViewersOptions, ViewersPage } from './viewers-page';
import { VIEWER_SCREENS, createViewersPage } from './viewers-page';
import { ViewersPageScreen } from './ViewersPage';
import { createWho } from './who';
import { WhoApp } from './WhoApp';

/**
 * startup.js (RELAY step 81c1): the start's own screens, which run only before the live screen,
 * so main.js never carries them. "Looking for your backup" and "Welcome back" (step 32c2), and
 * the "Who's watching?" picker (step 81c2), with its English words (../i18n/en-viewers.ts), added
 * to the app's English when the file opens. Settings › "Viewers" (step 81d1) is here too: it
 * shares the picker's circles, words and copies of the data readers, so the viewers' screens are
 * one file (settings.js has no room for them).
 *
 * Main loads it through apps/tv/src/lazy/startup-file.ts (its `import()`s): at the start with no
 * loading screen of its own (the start's spinner stays up meanwhile), and from Settings behind
 * one. The loader runs the file once, whoever asks first. `APP_LAZY`
 * (tools/build/src/lazy-files.ts) fails the build if main.js holds any of these modules.
 */
export interface StartupFile {
  readonly createBackupStart: typeof createBackupStart;
  readonly BackupStartApp: typeof BackupStartApp;
  readonly createWho: typeof createWho;
  readonly WhoApp: typeof WhoApp;
}

/** Settings › "Viewers" (step 81d1): the page, its screens on the live navigator, and how they paint. */
export interface ViewersFile {
  readonly page: ViewersPage;
  readonly screens: readonly string[];
  readonly Screen: typeof ViewersPageScreen;
}

export function openStartup(): StartupFile {
  addEnglish(EN_VIEWERS);
  return { createBackupStart, BackupStartApp, createWho, WhoApp };
}

export function openViewers(options: ViewersOptions): ViewersFile {
  addEnglish(EN_VIEWERS);
  return { page: createViewersPage(options), screens: VIEWER_SCREENS, Screen: ViewersPageScreen };
}
