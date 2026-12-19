import { EN_PRAYER } from '../i18n/en-prayer';
import { addEnglish } from '../i18n/loaded';
import { createPrayerClock } from './prayer-clock';
import { playerActs } from './prayer-acts';
import { ramadanCountdown } from './ramadan';

/**
 * prayer.js (RELAY step 96a): the prayer alerts' clock with its Pause and Mute, the Ramadan
 * countdowns and the day's times they take (./day-times.ts, with core's maths), which run only
 * while the prayer feature is on with a city chosen, so main.js never carries them.
 *
 * Main keeps the settings (./prayer-store.ts), the Hijri date beside the clock (./hijri-date.ts)
 * and the countdown's words (./ramadan-text.ts). Settings › "Prayer times" has its own copies of
 * the day's times and core's maths (the build's `LAZY_COPIES`).
 *
 * Main loads it through apps/tv/src/lazy/prayer-file.ts (its `import()`) the first time the
 * feature is on with a city. `APP_LAZY` (tools/build/src/lazy-files.ts) fails the build if main.js
 * holds any of its modules.
 */
export interface PrayerFile {
  readonly createPrayerClock: typeof createPrayerClock;
  readonly playerActs: typeof playerActs;
  readonly ramadanCountdown: typeof ramadanCountdown;
}

/** prayer.js's English words (../i18n/en-prayer.ts, step 102d3) join the app's as it opens: only its cards read them. */
export function openPrayer(): PrayerFile {
  addEnglish(EN_PRAYER);
  return { createPrayerClock, playerActs, ramadanCountdown };
}
