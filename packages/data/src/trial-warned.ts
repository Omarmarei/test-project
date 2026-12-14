/**
 * The trial's last warning shown (RELAY step 96h2, docs/design/ux-pass.md T2), in the profile's
 * optional field `trialWarned` (no field until the first warning, so no version bump). Main shows
 * a card at 7, 3 and 1 day(s) left of the free trial (apps/tv/src/licence/licence-warn.ts) and
 * writes here which one it showed, so each shows once.
 *
 * - `ends`: the trial's end the warning was for (the licence view's `ends`). Keyed by it, so a
 *   backup restored on another TV (its own trial, another end) still warns there.
 * - `bucket`: the smallest of 7/3/1 shown for that end (a whole number of days).
 *
 * **Read with checks** (`trialWarnedOf`): anything else reads as no warning shown. **Written whole**
 * (`applyTrialWarned`): a new end replaces the old one; for the same end only a smaller bucket
 * writes. The TV's own: no sync section carries it (another TV's warning never silences this one),
 * and a source's removal keeps it; the backup sends it inside the sealed profile.
 *
 * Main reads it through `@lablo/data/client`, so this module imports nothing at run time, and
 * stays main-safe: no `JSON.stringify`.
 */

/** The warning shown last. */
export interface TrialWarnedDoc {
  /** The trial's end it was for (ms). */
  ends: number;
  /** The days it warned at: 7, 3 or 1. */
  bucket: number;
}

function own(value: object, name: string): unknown {
  return Object.prototype.hasOwnProperty.call(value, name) ? (value as Record<string, unknown>)[name] : undefined;
}

/** `value` as a warning, or null when it isn't one (a finite end, a whole bucket of at least 1). */
function warnedOf(value: unknown): TrialWarnedDoc | null {
  if (typeof value !== 'object' || value === null) return null;
  const ends = own(value, 'ends');
  const bucket = own(value, 'bucket');
  if (typeof ends !== 'number' || !isFinite(ends)) return null;
  if (typeof bucket !== 'number' || bucket < 1 || Math.floor(bucket) !== bucket) return null;
  return { ends, bucket };
}

/** The warning a profile document of any version holds, checked (see the module's comment), or null. */
export function trialWarnedOf(doc: unknown): TrialWarnedDoc | null {
  return typeof doc === 'object' && doc !== null ? warnedOf(own(doc, 'trialWarned')) : null;
}

/**
 * What the profile's edit stores for `next`: the warning, or `undefined` for no write (not a
 * warning, or one no newer than the stored one: the same end with the same or a bigger bucket).
 */
export function applyTrialWarned(doc: unknown, next: TrialWarnedDoc): TrialWarnedDoc | undefined {
  const read = warnedOf(next);
  if (read === null) return undefined;
  const stored = trialWarnedOf(doc);
  return stored !== null && stored.ends === read.ends && stored.bucket <= read.bucket ? undefined : read;
}
