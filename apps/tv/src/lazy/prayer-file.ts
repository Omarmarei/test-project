import type { ReadonlySignal } from '@preact/signals';
import type { PrayerDoc } from '@lablo/data/client';
import type { PrayerFile } from '../prayer/prayer';

/**
 * Main's loader of prayer.js (RELAY step 96a): the prayer alerts' clock and the Ramadan
 * countdowns, a lazy file the build writes from apps/tv/src/prayer/prayer.ts. Its `import()` lives
 * here, in main, because a lazy file may depend only on main (tools/build/src/amd-loader.ts).
 *
 * The file loads the first time the prayer feature is on with a city chosen (the store's `active`
 * set): at the start, or later from Settings. Nothing waits for it and nothing shows meanwhile:
 * the clock and the countdowns begin once it is in (a few tens of ms from the TV's own storage).
 * The file comes with the app, so a load that fails is a TV short of memory or a broken install:
 * a warning, and the next change of the settings asks for it again.
 */
export interface PrayerLoadOptions {
  /** The prayer settings while the feature is on (the store's `active`; `null`: off or no city). */
  readonly active: ReadonlySignal<PrayerDoc | null>;
  /** Runs once, with the file, once it is in. */
  readonly opened: (file: PrayerFile) => void;
  /** Default: the app's prayer.js. */
  readonly load?: () => Promise<PrayerFile>;
}

const importPrayer = (): Promise<PrayerFile> => import('../prayer/prayer').then((file) => file.openPrayer());

/** Loads prayer.js once `active` is set, and hands it to `opened`. Returns the end of the watch. */
export function loadPrayerWhenOn(options: PrayerLoadOptions): () => void {
  const load = options.load ?? importPrayer;
  /** A load asked for or done: no second one (a failure clears it). */
  let asked = false;
  return options.active.subscribe((doc) => {
    if (doc === null || asked) return;
    asked = true;
    load().then(options.opened, (error: unknown) => {
      asked = false;
      console.warn('prayer.js could not be loaded', error);
    });
  });
}
