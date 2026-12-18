/**
 * A store submission's fields (RELAY step 94h2), pure so the release tracker's form can import them
 * without the server's database modules: the platforms, the statuses, the note's length and the
 * check of what the form sends. The database's CHECKs (`StoreSubmission_*`) hold the same.
 */

/** The stores' platforms: the TVs' and, from step 100b, Android's (CHECK `StoreSubmission_platform`). */
export const STORE_PLATFORMS = ['tizen', 'webos', 'android'] as const;
export type StorePlatform = (typeof STORE_PLATFORMS)[number];

/** A submission's steps in a store's portal; `withdrawn` is one taken back (rows are never deleted). */
export const STORE_STATUSES = ['submitted', 'review', 'rejected', 'approved', 'live', 'withdrawn'] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

/** The longest note (CHECK `StoreSubmission_note`). */
export const NOTE_MAX = 500;

/** An app version as the TVs send it (`appVersion` in @lablo/protocol; CHECK `StoreSubmission_version`). */
export const APP_VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

export interface SubmissionInput {
  readonly platform: StorePlatform;
  readonly version: string;
  readonly status: StoreStatus;
  readonly note: string;
}

export type SubmissionAnswer = { readonly ok: true } | { readonly ok: false; readonly reason: 'bad-input'; readonly field: string };

/** `{ platform, version, status, note }` as the form sends them, or the first field that is wrong. */
export function submissionInput(input: unknown): SubmissionInput | { readonly field: string } {
  if (typeof input !== 'object' || input === null) return { field: 'platform' };
  const values = input as Readonly<Record<string, unknown>>;
  const platform = STORE_PLATFORMS.find((one) => one === values.platform);
  if (platform === undefined) return { field: 'platform' };
  const version = typeof values.version === 'string' ? values.version.trim() : '';
  if (!APP_VERSION.test(version)) return { field: 'version' };
  const status = STORE_STATUSES.find((one) => one === values.status);
  if (status === undefined) return { field: 'status' };
  const note = values.note === undefined ? '' : typeof values.note === 'string' ? values.note.trim() : null;
  if (note === null || note.length > NOTE_MAX) return { field: 'note' };
  return { platform, version, status, note };
}
