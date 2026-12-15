import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { EditorBinding, Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { SCREEN, bindEditor, createTextEditor, fits } from '@lablo/ui';
import type { PrayerMethod } from '@lablo/core';
import type { PrayerCity } from '@lablo/data/client';
import type { City, CityBook } from './city-book';
import { CITY_TOP } from './city-book';

/**
 * The city picker (RELAY step 69c2, PLAN-2 §6.8): where a viewer picks the place prayer times are
 * for. A screen on the live navigator, in cities.js with the book (main opens it through
 * apps/tv/src/lazy/cities-file.ts's `createCityPickerHost`; Settings › "Prayer times" will, 69e).
 *
 *   field    (the city's name: OK opens the keyboard; each change searches again)
 *   results  (the cities found, in the book's order: the most people first; OK picks one; with
 *             nothing typed, the TV country's largest, step 96t)
 *
 * - **A search per change of the text**, synchronous (`book.search`: at most 50 rows); new text
 *   lists from the top. Nothing typed lists the TV country's `CITY_TOP` largest cities (step 96t;
 *   none when the TV can't say its country, or the book has no city there); text with no words in
 *   it lists nothing.
 * - **OK on a row** closes the picker and answers that city; **Back** in the results goes to the
 *   field, and on the field closes the picker and answers null. An open while it shows answers the
 *   earlier caller null and serves the new one: every open is answered once.
 * - **A row's words** (`line`): the name and the country in the page's language (a city with no
 *   Arabic name keeps its English one), and the US state or Canadian province only where the name
 *   repeats in its country in that language (five Springfields).
 */

/** The screen's id on the navigator, and its zones'. */
export const CITY_PICKER_SCREEN = 'city-picker';
export const CITY_FIELD = 'field';
export const CITY_RESULTS = 'results';
/** The DOM id of the field's input (the text editor finds it by this). */
export const CITY_FIELD_ID = 'city-field';

/** Sizes, all layout constants (no DOM measuring). city-picker.css uses the same numbers. */
export const CITY_PICKER = {
  /** The header (as the search screen's): 56 px and a 24 px gap. */
  headerHeight: 56,
  headerGap: 24,
  /** The field: its 32 px label and 8 px gap, its 72 px box, an 8 px gap and its 30 px note (TextField.css). */
  fieldHeight: 150,
  fieldGap: 16,
  /** A row: one line, the name then the country. */
  rowHeight: 72,
  rowGap: 8,
} as const;

/** Under the header and the field, the rows. */
export const CITY_BODY = SCREEN.height - 2 * SCREEN.safeY - CITY_PICKER.headerHeight - CITY_PICKER.headerGap - CITY_PICKER.fieldHeight - CITY_PICKER.fieldGap;
export const CITY_VISIBLE = fits(CITY_BODY, CITY_PICKER.rowHeight, CITY_PICKER.rowGap);

export type CityLanguage = 'en' | 'ar';

/** A row's words in one language. */
export interface CityLine {
  readonly name: string;
  /** The state or province, where the name repeats in its country; else null. */
  readonly region: string | null;
  readonly country: string;
}

/**
 * What joins a row's parts. The names are cities.js's data, not catalog words, and a catalog
 * template of placeholders alone has no Arabic letter (i18n/catalogs.test.ts), so the comma is here.
 */
export const CITY_JOIN: Readonly<Record<CityLanguage, string>> = { en: ', ', ar: '، ' };

/** The part of a row after the name: `, IL, United States`. */
export function cityWhere(line: CityLine, language: CityLanguage): string {
  const join = CITY_JOIN[language];
  return line.region === null ? `${join}${line.country}` : `${join}${line.region}${join}${line.country}`;
}

/**
 * What a pick gives Settings › "Prayer times" (step 69e1): the city as the profile keeps it (its row
 * in each language, so main never loads cities.js to show it), and the method its country starts
 * with (the Muslim World League's for a country missing from the table).
 */
export interface CityChoice {
  readonly city: PrayerCity;
  readonly method: PrayerMethod;
}

export interface CityPickerOptions {
  /** The live screen's navigator: the picker is a screen on it. */
  readonly nav: Navigator;
  readonly book: CityBook;
  readonly platform: TextEditorOptions['platform'];
  /** The TV's country (`platform.info().country`; default `null`, a TV that can't say): its largest cities show with nothing typed. */
  readonly country?: string | null;
  /** Finds the field's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** The clock (the click pairing in the editor). */
  readonly now?: () => number;
}

export interface CityPicker {
  /** The screen while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly editor: EditorBinding;
  /** What is typed in the field. */
  readonly query: ReadonlySignal<string>;
  /** The rows: the cities the text finds, at most 50; the suggestions with nothing typed. */
  readonly found: ReadonlySignal<readonly City[]>;
  /** A row's words in `language`. */
  line(city: City, language: CityLanguage): CityLine;
  /** The pick as the prayer settings keep it (step 69e1). */
  choice(city: City): CityChoice;
  /** Opens the picker on the field, with nothing typed; `answer` gets the city picked, or null. */
  open(answer: (city: City | null) => void): void;
  setQuery(value: string): void;
  dispose(): void;
}

const FIELD_ZONE: ZoneSpec = { kind: 'list', id: CITY_FIELD, axis: 'vertical', count: 1, neighbours: { down: CITY_RESULTS } };

function resultsZone(count: number): ZoneSpec {
  return { kind: 'list', id: CITY_RESULTS, axis: 'vertical', count, visible: CITY_VISIBLE, neighbours: { up: CITY_FIELD } };
}

/** A city's name in `language`: a city with no Arabic name keeps its English one. */
function cityName(city: City, language: CityLanguage): string {
  return language === 'ar' && city.ar !== null ? city.ar : city.en;
}

/** A city's words (`line`) and what a pick of it gives (`choice`), on one book. */
export interface CityLines {
  line(city: City, language: CityLanguage): CityLine;
  choice(city: City): CityChoice;
}

/**
 * The picker's rows and its pick, on `book` (step 96j3: cities.js' `choice` too, for the prayer
 * offer's one-press city, so both store a city alike). How many cities share each name in its
 * country is counted per language on the first line asked.
 */
export function createCityLines(book: CityBook): CityLines {
  /** How many cities share each name in its country, by language. */
  const repeats: Partial<Record<CityLanguage, Map<string, number>>> = {};

  const counted = (language: CityLanguage): Map<string, number> => {
    let counts = repeats[language];
    if (counts === undefined) {
      counts = new Map();
      for (const city of book.cities) {
        const key = `${city.country}|${cityName(city, language)}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      repeats[language] = counts;
    }
    return counts;
  };

  const line = (city: City, language: CityLanguage): CityLine => {
    const name = cityName(city, language);
    const country = book.country(city.country);
    const repeated = counted(language).get(`${city.country}|${name}`)! > 1;
    return { name, region: repeated ? city.region : null, country: country === null ? city.country : country[language] };
  };

  return {
    line,
    choice(city) {
      const label = (language: CityLanguage): string => {
        const words = line(city, language);
        return words.name + cityWhere(words, language);
      };
      const country = book.country(city.country);
      return {
        city: { id: city.id, label: { en: label('en'), ar: label('ar') }, country: city.country, latitude: city.latitude, longitude: city.longitude },
        method: country === null ? 'mwl' : country.method,
      };
    },
  };
}

export function createCityPicker(options: CityPickerOptions): CityPicker {
  const { nav, book } = options;
  const screen = signal<Screen | null>(null);
  const query = signal('');
  const found = signal<readonly City[]>([]);
  /** Who the open picker answers. */
  let waiting: ((city: City | null) => void) | null = null;
  const lines = createCityLines(book);
  /** The rows with nothing typed. */
  const suggested: readonly City[] = typeof options.country === 'string' ? book.top(options.country, CITY_TOP) : [];

  /** Closes the picker and answers `city`. */
  const close = (city: City | null): void => {
    const answer = waiting;
    waiting = null;
    screen.value = null;
    nav.pop();
    answer!(city);
  };

  const textEditor = createTextEditor({ platform: options.platform, nav, find: options.find, now: options.now });
  const editor = bindEditor(textEditor);

  return {
    screen,
    editor,
    query,
    found,
    line: lines.line,
    choice: lines.choice,
    open(answer) {
      const earlier = waiting;
      waiting = answer;
      if (earlier !== null) {
        earlier(null);
        return;
      }
      query.value = '';
      found.value = suggested;
      screen.value = nav.push({
        id: CITY_PICKER_SCREEN,
        zones: [FIELD_ZONE, resultsZone(suggested.length)],
        onIntent: (intent, focus) => {
          if (intent !== 'BACK') return false;
          if (focus.zone === CITY_RESULTS) screen.value!.focus(CITY_FIELD, 0);
          else close(null);
          return true;
        },
        onSelect: (focus) => {
          if (focus.zone === CITY_FIELD) textEditor.open(CITY_FIELD_ID);
          else close(found.value[focus.index]!);
        },
      });
    },
    setQuery(value) {
      query.value = value;
      // (The field shows only with the picker.)
      const shown = screen.value;
      if (shown === null) return;
      const cities = value.trim() === '' ? suggested : book.search(value);
      found.value = cities;
      shown.reset(CITY_RESULTS);
      shown.update(resultsZone(cities.length));
      if (cities.length === 0 && shown.active === CITY_RESULTS) shown.focus(CITY_FIELD, 0);
    },
    dispose() {
      editor.dispose();
      textEditor.dispose();
    },
  };
}
