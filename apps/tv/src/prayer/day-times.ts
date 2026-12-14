import type { CivilDay, HijriAdjust, PrayerOptions, PrayerTimes } from '@lablo/core';
import { prayerTimes } from '@lablo/core/prayer-times';
import type { PrayerDoc } from '@lablo/data/client';
import { isRamadan } from './prayer-store';

/**
 * The day's prayer times (RELAY step 69e1; its own module since step 96a): core's maths
 * (`prayer-times.ts`) on the TV's local date (`civilDay`), the times UTC epoch ms, shown in the
 * TV's zone. Umm al-Qura's Isha moves to 120 minutes after Maghrib in the Hijri month of Ramadan
 * (`isRamadan`), with the viewer's Hijri adjust (step 69f2).
 *
 * Only prayer.js (the alert clock, the Ramadan countdowns) and Settings › "Prayer times" need it,
 * so main.js doesn't hold it: prayer.js has this module and core's maths, which it imports as
 * `@lablo/core/prayer-times`, and settings.js its own copies of both (the build's `LAZY_COPIES`).
 */

/**
 * `doc`'s times on `day` (UTC epoch ms), Ramadan's by the viewer's Hijri `adjust` (step 69f2),
 * with its minutes unless `withAdjust` is false (the computed times a prayer's page shows beside);
 * `null` when the maths can't give them.
 */
export function prayerDayTimes(doc: PrayerDoc, day: CivilDay, adjust: HijriAdjust, withAdjust = true): PrayerTimes | null {
  const base: PrayerOptions = { method: doc.method, asr: doc.asr ?? 'shafii', highLatitude: doc.highLatitude ?? 'middle', ramadan: isRamadan(day, adjust) };
  const options: PrayerOptions = withAdjust && doc.adjust !== undefined ? { ...base, adjust: doc.adjust } : base;
  return prayerTimes(day, doc.city, options);
}
