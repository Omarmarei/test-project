/**
 * Cairo calendar days and Sunday-to-Saturday weeks (RELAY step 94f, "Rules for every part"): every
 * "day", "yesterday", "week" and "month" of the admin panel's totals is one of Cairo's, summer time
 * included. A day is its `YYYY-MM-DD` text. The results never depend on the process's own time
 * zone (`TZ`): only `Intl` with Cairo's zone and UTC arithmetic.
 *
 * Egypt's clocks go forward at midnight (the last Friday of April starts at 01:00) and back at
 * midnight (the last Thursday of October has 25 hours), so a day is 23, 24 or 25 hours long, and
 * `cairoDayStart` is that day's first instant.
 */

export const CAIRO_ZONE = 'Africa/Cairo';

const DAY_MS = 86_400_000;
const DAY_TEXT = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const WALL = new Intl.DateTimeFormat('en-GB', { timeZone: CAIRO_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Cairo's wall clock at `at` (whole seconds), read as if it were UTC: its difference from `at` is Cairo's offset. */
function wall(at: number): number {
  const parts = WALL.formatToParts(new Date(at));
  const part = (type: string): number => Number(parts.find((one) => one.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
}

/** `day`'s midnight in UTC; a RangeError for any text that isn't a real `YYYY-MM-DD` day. */
function utcMidnight(day: string): number {
  const match = DAY_TEXT.exec(day);
  const at = match === null ? Number.NaN : Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day) throw new RangeError(`not a day: ${day}`);
  return at;
}

const dayText = (utc: number): string => new Date(utc).toISOString().slice(0, 10);

/** The Cairo day `at` falls in. */
export function cairoDay(at: number): string {
  // The wall clock drops the milliseconds, which never move it across midnight.
  return dayText(wall(at));
}

/**
 * The first instant of Cairo's `day`: its midnight, or 01:00 when the clocks skip midnight. Two
 * reads of Cairo's offset: the first guess at midnight's offset, then the offset at that guess.
 */
export function cairoDayStart(day: string): number {
  const midnight = utcMidnight(day);
  const guess = midnight - (wall(midnight) - midnight);
  return midnight - (wall(guess) - guess);
}

/** The day `days` after `day` (before it when negative). */
export function addDays(day: string, days: number): string {
  return dayText(utcMidnight(day) + days * DAY_MS);
}

/** The Sunday that starts `day`'s week (Sunday to Saturday, the business week's calendar). */
export function weekOf(day: string): string {
  const midnight = utcMidnight(day);
  return dayText(midnight - new Date(midnight).getUTCDay() * DAY_MS);
}
