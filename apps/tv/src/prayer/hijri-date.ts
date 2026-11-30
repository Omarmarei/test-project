import type { HijriDate } from '@lablo/core';
import { hijriFromCivil } from '@lablo/core';
import type { HijriDoc } from '@lablo/data/client';
import { shapeDigits } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import { civilDay } from './prayer-store';

/**
 * The Hijri date beside the clock (RELAY step 69f2, architecture.md "Built in step 69f2"): with
 * the option on (Settings › "Prayer times" › "Hijri date", the profile's `hijri`), the live header
 * shows it in the meta line's place (Ramadan's countdown wins), and the info bar before the clock.
 *
 * - **The day:** the TV's local date (midnight to midnight, as Umm al-Qura dates civil days; the
 *   countdowns cover the evening), with the viewer's adjust (−1, 0, +1), from core's table
 *   (`hijriFromCivil`); none outside it (2018–2077: a TV whose clock isn't set yet shows none).
 * - **The words:** each month's key holds the whole date ("{day} Ramadan {year}"), so an Arabic
 *   message is never placeholders alone; the day in the locale's digits, the year too but with no
 *   thousands separator (`i18n.number` would write "1,448").
 *
 * Main-safe: core's table is main's already (prayer-store.ts); settings.js imports this free.
 */

/** The months' keys, Muharram first. */
export const HIJRI_MONTHS: readonly MessageKey[] = ['hijri.m1', 'hijri.m2', 'hijri.m3', 'hijri.m4', 'hijri.m5', 'hijri.m6', 'hijri.m7', 'hijri.m8', 'hijri.m9', 'hijri.m10', 'hijri.m11', 'hijri.m12'];

/** Today's Hijri date at `now` (ms) with the viewer's adjust, shown or not (the settings row says it); null outside the table. */
export function hijriToday(settings: HijriDoc, now: number): HijriDate | null {
  return hijriFromCivil(civilDay(now), settings.adjust ?? 0);
}

/** The date beside the clock at `now`, or null (the option off, or outside the table). */
export function shownHijri(settings: HijriDoc, now: number): HijriDate | null {
  return settings.show === true ? hijriToday(settings, now) : null;
}

/** "14 Ramadan 1448", «14 رمضان 1448». */
export function hijriText(i18n: AppI18n, date: HijriDate): string {
  return i18n.t(HIJRI_MONTHS[date.month - 1]!, { day: date.day, year: shapeDigits(String(date.year), i18n.locale.digits) });
}
