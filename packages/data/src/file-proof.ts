/**
 * The PIN's file proof (RELAY step 96e, ux-pass F3): a TV whose sources are all files from the
 * phone has no login to type, so the phone sends the file again and the TV compares it with the
 * stored one. The ingest worker reads the file through for a sample of its stream addresses
 * (`sampleFileUrls`, file-sample.ts: nothing is written) and the query worker asks whether one of
 * the TV's file sources holds them all (`QueryService.fileMatches`). The addresses never leave the
 * TV and are never logged (the telemetry rule).
 *
 * This module has no parser in it: the query worker imports it.
 */

/** How many distinct addresses the sample keeps, spread over the file. */
export const FILE_SAMPLE = 20;

/**
 * Whether a stored file source whose distinct addresses are `held` proves the phone's file: it
 * holds every address of `sample`, and the sample is big enough to tell (`FILE_SAMPLE`, or all of
 * a smaller source's addresses), so a file of one line copied out of a big list does not pass.
 */
export function fileHolds(sample: readonly string[], held: ReadonlySet<string>): boolean {
  if (sample.length === 0 || held.size === 0) return false;
  let distinct = 0;
  const seen = new Set<string>();
  for (const url of sample) {
    if (!held.has(url)) return false;
    if (!seen.has(url)) {
      seen.add(url);
      distinct += 1;
    }
  }
  return distinct >= Math.min(FILE_SAMPLE, held.size);
}
