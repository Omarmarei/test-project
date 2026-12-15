import type { Navigator } from '@lablo/ui';
import type { CityBook } from '../cities/city-book';
import type { CitiesFile } from '../cities/cities';
import type { CityChoice, CityPicker, CityPickerOptions } from '../cities/city-picker';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { LazyFile } from './lazy-file';
import { createLazyFile } from './lazy-file';

/**
 * Main's loader of cities.js (RELAY step 69c1): the city list for prayer times, a lazy file the
 * build writes from apps/tv/src/cities/cities.ts. Its `import()` lives here, in main, because a
 * lazy file may depend only on main (tools/build/src/amd-loader.ts): the settings (settings.js)
 * and the picker (69c2) ask this loader, never import the file themselves.
 *
 * Main keeps only this and the types: the data, the country table and the search are cities.js's
 * alone (`APP_LAZY` holds everything under apps/tv/src/cities/). A screen that waits on it shows the
 * loading screen through `createLazyFile` (./lazy-file.ts), which brings the time limit.
 */
export interface CitiesLoader<T> {
  /**
   * What the file gives: loads cities.js once (an ask while it loads waits for the same load), and
   * keeps what it gave. A failed load is forgotten, so the next ask loads again.
   */
  load(): Promise<T>;
  /** What the file gave once it has loaded, else null. */
  loaded(): T | null;
}

export function createCitiesLoader<T>(file: () => Promise<T>): CitiesLoader<T> {
  let book: T | null = null;
  let loading: Promise<T> | null = null;
  return {
    loaded: () => book,
    load() {
      if (book !== null) return Promise.resolve(book);
      if (loading !== null) return loading;
      let asked: Promise<T>;
      try {
        asked = file();
      } catch (error) {
        asked = Promise.reject(error);
      }
      loading = asked.then(
        (value) => {
          book = value;
          loading = null;
          return value;
        },
        (error: unknown) => {
          loading = null;
          throw error;
        },
      );
      return loading;
    },
  };
}

/** The app's: cities.js (the build names a lazy file after its module, `apps/tv/src/cities/cities.ts`). */
const cities = createCitiesLoader(() => import('../cities/cities').then((file) => file.openCities()));

/** cities.js's book, picker and view (loaded on the first ask). */
export function loadCitiesFile(): Promise<CitiesFile> {
  return cities.load();
}

/** The city book, from cities.js (loaded on the first ask). */
export function loadCities(): Promise<CityBook> {
  return cities.load().then((file) => file.book);
}

/** The loading screen's id while cities.js loads for the picker (settings.js's is `LOADING_SCREEN`). */
export const CITIES_LOADING = 'cities-loading';

/** cities.js, loaded, with the picker main made on it. */
export interface OpenedCities {
  readonly file: CitiesFile;
  readonly picker: CityPicker;
}

export interface CityPickerHostOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly platform: CityPickerOptions['platform'];
  /** The TV's country, asked with the file (step 96t: the picker's suggestions); null when the TV can't say. */
  readonly country: () => Promise<string | null>;
  /** Default: the app's cities.js (`loadCitiesFile`). */
  readonly load?: () => Promise<CitiesFile>;
  readonly timers?: SchedulerTimers;
}

export interface CityPickerHost {
  /** The loading screen's phase and the file once loaded: the live screen paints both. */
  readonly file: LazyFile<OpenedCities>;
  /**
   * Opens the picker (after cities.js's loading screen the first time); `answer` gets the pick as
   * the prayer settings keep it (step 69e1: the picker's `choice`), or null on Back. Back on the
   * loading screen opens nothing.
   */
  pick(answer: (choice: CityChoice | null) => void): void;
}

/**
 * The city picker's host in main (RELAY step 69c2): the first pick loads cities.js behind its
 * loading screen and makes the picker once; each pick opens it. Settings › "Prayer times" asks it
 * (step 69e1), and the test hook (`__LABLO_TEST__.openCityPicker`).
 */
export function createCityPickerHost(options: CityPickerHostOptions): CityPickerHost {
  const { nav, platform, country } = options;
  const load = options.load ?? loadCitiesFile;
  const file = createLazyFile<OpenedCities>({
    nav,
    id: CITIES_LOADING,
    timers: options.timers,
    load: () => Promise.all([load(), country()]).then(([loaded, tv]) => ({ file: loaded, picker: loaded.createPicker({ nav, platform, country: tv }) })),
  });
  return {
    file,
    pick: (answer) => file.use((opened) => opened.picker.open((city) => answer(city === null ? null : opened.picker.choice(city)))),
  };
}
