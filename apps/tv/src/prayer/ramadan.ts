import type { CivilDay, HijriAdjust } from '@lablo/core';
import type { PrayerDoc } from '@lablo/data/client';
import type { AppI18n } from '../i18n';
import { civilDay, isRamadan, prayerDayTimes } from './prayer-store';

/**
 * The Iftar and Suhoor countdowns (RELAY step 69f1, architecture.md "Built in step 69f1"), drawn in
 * the live header and the info bar beside the clock, with a city chosen for prayer times.
 *
 * The Islamic day starts at sunset: with D the TV's local date, on a fast day (D in Ramadan) the
 * countdown runs to D's Fajr (Suhoor ends) and then to D's Maghrib (Iftar); from D's Maghrib, when
 * D + 1 is a fast day, to D + 1's Fajr (the night before 1 Ramadan has one; Eid's eve has none).
 * The times are the viewer's (the prayer page's minutes included), rounded to the minute as the
 * rows and the alerts show them; a day the maths can't give shows nothing. The month is the
 * table's with the viewer's Hijri adjust (`isRamadan`, step 69f2): the fast days move with it.
 *
 * Main-safe: core's maths and the table are main's already (prayer-store.ts).
 */

/** What a Ramadan countdown counts down to. */
export type FastEvent = 'iftar' | 'suhoor';

export interface RamadanCountdown {
  readonly kind: FastEvent;
  /**
   * The minute it comes (UTC epoch ms). (Not `at`: Babel adds core-js's `Array.prototype.at` to a
   * file for any property of that name.)
   */
  readonly due: number;
}

const MINUTE = 60_000;

/** `doc`'s Fajr and Maghrib on `day`, rounded to the minute; null when the maths can't give them. */
function fastTimes(doc: PrayerDoc, day: CivilDay, adjust: HijriAdjust): { fajr: number; maghrib: number } | null {
  const times = prayerDayTimes(doc, day, adjust);
  return times === null ? null : { fajr: Math.round(times.fajr / MINUTE) * MINUTE, maghrib: Math.round(times.maghrib / MINUTE) * MINUTE };
}

/**
 * The countdown at `now` (ms) for the prayer settings `doc` and the viewer's Hijri `adjust`, or null
 * (none chosen, not Ramadan, no times).
 */
export function ramadanCountdown(doc: PrayerDoc | null, now: number, adjust: HijriAdjust): RamadanCountdown | null {
  // (Step 69h: the countdown switched off on the prayer page.)
  if (doc === null || doc.countdown === false) return null;
  const day = civilDay(now);
  const d = new Date(now);
  const next = civilDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12).getTime());
  const fasting = isRamadan(day, adjust);
  const eve = isRamadan(next, adjust);
  if (!fasting && !eve) return null;
  const today = fastTimes(doc, day, adjust);
  if (today === null) return null;
  if (fasting && now < today.fajr) return { kind: 'suhoor', due: today.fajr };
  if (fasting && now < today.maghrib) return { kind: 'iftar', due: today.maghrib };
  if (!eve || now < today.maghrib) return null;
  const tomorrow = fastTimes(doc, next, adjust);
  return tomorrow === null ? null : { kind: 'suhoor', due: tomorrow.fajr };
}

/** "Iftar in 2 h 14 min", "Suhoor ends in 45 min": the minutes left rounded up (the clock shows the minute begun). */
export function countdownText(i18n: AppI18n, countdown: RamadanCountdown, now: number): string {
  const left = Math.ceil((countdown.due - now) / MINUTE);
  const h = Math.floor(left / 60);
  const m = left % 60;
  const time = h > 0 ? i18n.t('movie.hours', { h: i18n.number(h), m: i18n.number(m) }) : i18n.t('movie.minutes', { m: i18n.number(m) });
  return i18n.t(countdown.kind === 'iftar' ? 'ramadan.iftar' : 'ramadan.suhoor', { time });
}
