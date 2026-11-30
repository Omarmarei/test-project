import type { CityBook } from './city-book';
import { createCityBook, parseCities } from './city-book';
import { CITY_DATA } from './cities-data';
import { COUNTRIES } from './countries';

/**
 * cities.js (RELAY step 69c1): the lazy file's entry (the build names the file after this module;
 * `APP_LAZY` in tools/build/src/lazy-files.ts keeps everything under apps/tv/src/cities/ in it).
 * Main asks for it through apps/tv/src/lazy/cities-file.ts's `loadCities`, never statically.
 */
export function openCities(): CityBook {
  return createCityBook(parseCities(CITY_DATA), COUNTRIES);
}
