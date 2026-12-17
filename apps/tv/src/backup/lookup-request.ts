/**
 * The look-up's request: setup's "I used Lablo on this TV before" (onboarding/look-back.ts) reads
 * the TV's device ID, derives the backup's keys in the backup worker and asks the API once whether
 * this TV has a backup. Pressing it is the yes to this one search, so it is the one read of the ID
 * that waits for no kept answer. The ID itself never leaves the TV (the server sees a lookup ID
 * derived from it).
 *
 * Only main.tsx calls this, for that press (lookup-request.test.ts scans the app). Every other read
 * goes through `backupRequest`, which reads the ID only after this TV's own yes to that use.
 */
import type { BackupCallRequest } from '@lablo/data/client';
import type { Platform } from '@lablo/platform-api';
import type { BackupBuild } from './backup-request';
import { readDeviceSecret } from './backup-request';

/**
 * The request for `DataEngine.restoreBackup`, with the API's origin `base`; `null` when the platform
 * gives no device ID (the browser, a refused or failed read): there is nothing to look under then.
 */
export function lookupRequest(platform: Pick<Platform, 'deviceSecret'>, build: BackupBuild, base: string): Promise<BackupCallRequest | null> {
  return readDeviceSecret(platform).then((secret) => (secret === null ? null : { platform: build.platform, appId: build.appId, secret, base }));
}
