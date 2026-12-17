/**
 * What the backup and the licence workers are asked for (architecture.md §3.3 B, RELAY step 32b):
 * the TV's device ID (Tizen's DUID, webOS's LGUDID) only after this TV's own "yes" to that use of it
 * (`tv.answers`: the backup's and the trial's are two answers); otherwise, and when the platform
 * gives none, `null`, and the worker uses the backup code instead. The platform's own APIs answer
 * only on the main thread, so the ID is read here and passed to the worker; it is never sent
 * anywhere or logged.
 */
import type { LoadedProfile, TvAnswers } from '@lablo/data';
import type { BackupPrepareRequest } from '@lablo/data/client';
import { readTvAnswers } from '@lablo/data/client';
import type { Platform } from '@lablo/platform-api';

/** The build's half of the scrypt salt: `__PLATFORM__` and `__APP_ID__`. */
export interface BackupBuild {
  readonly platform: string;
  readonly appId: string;
}

/**
 * The request for `DataEngine.prepareBackup`. `said` is this TV's answer about that use of its ID:
 * `true` reads the device ID; `false` and `null` (not answered) never call the platform. An ID that
 * is missing, blank, or can't be read counts as none.
 */
export function backupRequest(platform: Pick<Platform, 'deviceSecret'>, said: boolean | null, build: BackupBuild): Promise<BackupPrepareRequest> {
  const request = (secret: string | null): BackupPrepareRequest => ({ platform: build.platform, appId: build.appId, secret });
  if (said !== true) return Promise.resolve(request(null));
  return readDeviceSecret(platform).then(request);
}

/**
 * The platform's device ID, or `null` when it gives none, a blank one, or the read fails. Called
 * only by `backupRequest` (after a "yes") and `lookupRequest` (setup's "I used Lablo on this TV before"):
 * lookup-request.test.ts scans the app for any other caller.
 */
export function readDeviceSecret(platform: Pick<Platform, 'deviceSecret'>): Promise<string | null> {
  let asked: Promise<string | null>;
  try {
    asked = platform.deviceSecret();
  } catch {
    return Promise.resolve(null);
  }
  return asked.then(
    (secret) => (typeof secret === 'string' && secret.trim() !== '' ? secret : null),
    () => null,
  );
}

/** This TV's own answers, as the query worker gave them beside the profile (none without a profile). */
export function answersOf(profile: LoadedProfile | null): TvAnswers {
  return readTvAnswers(profile === null ? undefined : profile.tv);
}
