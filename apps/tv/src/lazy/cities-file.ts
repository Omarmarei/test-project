import type { CityBook } from '../cities/city-book';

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
export interface CitiesLoader {
  /**
   * The book: loads cities.js once (an ask while it loads waits for the same load), and keeps what
   * it gave. A failed load is forgotten, so the next ask loads again.
   */
  load(): Promise<CityBook>;
  /** The book once it has loaded, else null. */
  loaded(): CityBook | null;
}

export function createCitiesLoader(file: () => Promise<CityBook>): CitiesLoader {
  let book: CityBook | null = null;
  let loading: Promise<CityBook> | null = null;
  return {
    loaded: () => book,
    load() {
      if (book !== null) return Promise.resolve(book);
      if (loading !== null) return loading;
      let asked: Promise<CityBook>;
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

/** The city book, from cities.js (loaded on the first ask). */
export function loadCities(): Promise<CityBook> {
  return cities.load();
}
