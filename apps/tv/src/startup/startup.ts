import { createBackupStart } from '../backup/backup-start';
import { BackupStartApp } from '../backup/BackupStartApp';

/**
 * startup.js (RELAY step 81c1): the start's own screens, which run only before the live screen,
 * so main.js never carries them. "Looking for your backup" and "Welcome back" (step 32c2) are
 * here; the "Who's watching?" picker (step 81c2) joins them.
 *
 * Main loads it through apps/tv/src/lazy/startup-file.ts (its `import()`), with no loading screen
 * of its own: the start's spinner stays up meanwhile. `APP_LAZY` (tools/build/src/lazy-files.ts)
 * fails the build if main.js holds any of these modules.
 */
export interface StartupFile {
  readonly createBackupStart: typeof createBackupStart;
  readonly BackupStartApp: typeof BackupStartApp;
}

export function openStartup(): StartupFile {
  return { createBackupStart, BackupStartApp };
}
