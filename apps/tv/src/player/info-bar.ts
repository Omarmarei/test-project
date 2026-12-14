/**
 * "Info bar stays" (step 96n1, W4): the seconds the player's info bar stays after the last key,
 * once the stream shows a picture. Settings › "Player" offers `INFO_BAR_SECONDS`; the profile keeps
 * a choice in `player.options.infoBar` as text (`'10'`, `'30'`), absent for the default.
 */

/** The values Settings › "Player" offers, in seconds. */
export const INFO_BAR_SECONDS: readonly number[] = [5, 10, 30];

/** Until set. */
export const DEFAULT_INFO_BAR = 5;

/** A value as one of `INFO_BAR_SECONDS`: a number or its text that is one of them, else the default. */
export function asInfoBar(value: unknown): number {
  for (let i = 0; i < INFO_BAR_SECONDS.length; i += 1) {
    const seconds = INFO_BAR_SECONDS[i]!;
    if (value === seconds || value === String(seconds)) return seconds;
  }
  return DEFAULT_INFO_BAR;
}
