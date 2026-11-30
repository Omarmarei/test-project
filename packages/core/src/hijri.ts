/**
 * The Umm al-Qura Hijri date (RELAY step 69b; PLAN-2 §6.8).
 *
 * Saudi Arabia's civil calendar, the one the Gulf follows for Ramadan and the Eids. Since 1423 AH
 * the month starts on the day after the 29th when, at Makkah, the conjunction comes before sunset
 * and the moon sets after the sun; otherwise the month runs to 30 days (R.H. van Gent, "The Umm
 * al-Qura Calendar of Saudi Arabia", quoting KACST). Lablo doesn't compute that rule: the
 * authority's published months are what people follow, so the month lengths come from a table.
 *
 * **The table** covers 1440–1500 AH (11 September 2018 to 16 November 2077): one bit per month,
 * 30 days or 29, generated once from Node 24's ICU (`islamic-umalqura`), which matches van Gent's
 * principal days for 1440–1450. The script is in `hijri.test.ts`. Pure ES2019 with no `Intl`: the
 * TVs' ICU may not carry the calendar.
 *
 * **The adjust** (−1, 0 or +1 days) follows a country or mosque that starts the months a day later
 * (−1) or earlier (+1) than Umm al-Qura: the Hijri date of civil day D with adjust a is the table's
 * date of D + a.
 *
 * Month names live in the UI catalogs, not here (ADR-011: Western digits in Arabic too).
 */
import type { CivilDay } from './prayer-times';

/** `month` 1–12, Muharram first. */
export interface HijriDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Days the months start earlier (+1) or later (−1) than Umm al-Qura. */
export type HijriAdjust = -1 | 0 | 1;

export const HIJRI_FIRST_YEAR = 1440;
export const HIJRI_LAST_YEAR = 1500;

const DAY = 86_400_000;
/** 1 Muharram 1440 (11 September 2018), in days since 1970-01-01. */
const FIRST_DAY = 17_785;

/**
 * Three hex characters a year, 1440 first: bit `month − 1` set when that month has 30 days, clear
 * when it has 29.
 */
const MONTHS =
  '2ba5b55aad55a9a92e26e55dada6d46a5b27a4d4ad56db5a754f49e92d26a563566b5baab92b2568ba9b55aada5b4da9b52a9a536276575af26d46a95552ad4bd9ba574b69b52a9552da5d4daad96b2e95e2ac9692eaad56ad65d4a';

function monthBits(year: number): number {
  const at = (year - HIJRI_FIRST_YEAR) * 3;
  return parseInt(MONTHS.slice(at, at + 3), 16);
}

function lengthOf(bits: number, month: number): number {
  return 29 + ((bits >> (month - 1)) & 1);
}

function isAdjust(adjust: number): boolean {
  return adjust === -1 || adjust === 0 || adjust === 1;
}

/** 29 or 30, or `null` for a month outside the table. */
export function hijriMonthLength(year: number, month: number): number | null {
  if (!Number.isInteger(year) || year < HIJRI_FIRST_YEAR || year > HIJRI_LAST_YEAR) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return lengthOf(monthBits(year), month);
}

/**
 * The Hijri date of a civil day (a day past the month's end rolls over, as in `Date.UTC`), or
 * `null` outside the table.
 */
export function hijriFromCivil(day: CivilDay, adjust: HijriAdjust = 0): HijriDate | null {
  if (!isAdjust(adjust)) return null;
  let rest = Date.UTC(day.year, day.month - 1, day.day) / DAY + adjust - FIRST_DAY;
  // A day that isn't a number (NaN) falls through the walk to null.
  if (rest < 0) return null;
  for (let year = HIJRI_FIRST_YEAR; year <= HIJRI_LAST_YEAR; year++) {
    const bits = monthBits(year);
    for (let month = 1; month <= 12; month++) {
      const length = lengthOf(bits, month);
      if (rest < length) return { year, month, day: rest + 1 };
      rest -= length;
    }
  }
  return null;
}

/** The civil day of a Hijri date, or `null` when the date isn't in the table. */
export function civilFromHijri(hijri: HijriDate, adjust: HijriAdjust = 0): CivilDay | null {
  const length = hijriMonthLength(hijri.year, hijri.month);
  if (length === null || !isAdjust(adjust)) return null;
  if (!Number.isInteger(hijri.day) || hijri.day < 1 || hijri.day > length) return null;
  let n = FIRST_DAY + hijri.day - 1 - adjust;
  for (let year = HIJRI_FIRST_YEAR; year <= hijri.year; year++) {
    const bits = monthBits(year);
    const months = year < hijri.year ? 12 : hijri.month - 1;
    for (let month = 1; month <= months; month++) n += lengthOf(bits, month);
  }
  const date = new Date(n * DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}
