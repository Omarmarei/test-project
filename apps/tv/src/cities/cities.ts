import type { City, CityBook } from './city-book';
import { createCityBook, parseCities } from './city-book';
import { CITY_DATA } from './cities-data';
import type { CityChoice, CityLanguage, CityLine, CityPicker, CityPickerOptions } from './city-picker';
import { CITY_PICKER_SCREEN, createCityLines, createCityPicker } from './city-picker';
import { CityPickerScreen } from './CityPicker';
import { COUNTRIES } from './countries';

/**
 * cities.js (RELAY step 69c1): the lazy file's entry (the build names the file after this module;
 * `APP_LAZY` in tools/build/src/lazy-files.ts keeps everything under apps/tv/src/cities/ in it).
 * Main asks for it through apps/tv/src/lazy/cities-file.ts, never statically.
 *
 * What it gives (step 69c2), as settings.js gives `LoadedSettings`: the book, the picker made on
 * it, and the picker's view with its screen, which the live screen paints while it is on top
 * (main can't import the view: it is cities.js's).
 */
export interface CitiesFile {
  readonly book: CityBook;
  /** A city's words in `language`, as the picker's rows show them (step 96j3: the prayer offer's city button). */
  line(city: City, language: CityLanguage): CityLine;
  /** A city as the prayer settings keep it, as the picker's pick gives it (step 96j3: the prayer offer's one-press city). */
  choice(city: City): CityChoice;
  /** A picker on the book (main makes one, the first time it is asked to open). */
  createPicker(options: Omit<CityPickerOptions, 'book'>): CityPicker;
  /** Paints the picker while one of `screens` is on top. */
  readonly Picker: typeof CityPickerScreen;
  readonly screens: readonly string[];
}

export function openCities(): CitiesFile {
  const book = createCityBook(parseCities(CITY_DATA), COUNTRIES);
  const { line, choice } = createCityLines(book);
  return { book, line, choice, createPicker: (options) => createCityPicker({ ...options, book }), Picker: CityPickerScreen, screens: [CITY_PICKER_SCREEN] };
}
