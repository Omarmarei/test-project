import type { PrayerMethod } from '@lablo/core';

/**
 * The cities a viewer picks a place from for prayer times (RELAY step 69c1, PLAN-2 §6.8): GeoNames'
 * cities (CC BY 4.0; README.md beside this file), filtered and changed by Lablo, in cities.js, a
 * lazy file main.js loads on the first ask (apps/tv/src/lazy/cities-file.ts).
 *
 * **The data** (`CityData`, written by `pnpm cities`, tools/cities): one string per field, a row
 * per city in population order, most first, so a search ranks by the row's place. Parsed once on
 * load (`parseCities`), which is cheaper to ship and to parse than an object literal per city.
 *
 * **The search** (`CityBook.search`): each word typed is the start of a word of the city's English
 * name, its Arabic name or its extra search words (`also`: Mecca for Makkah), compared folded
 * (`foldText`: case, accents, tashkeel and Arabic letter forms ignored). An Arabic word that starts
 * with «ال» also counts without it (رياض finds الرياض). Results keep the rows' order, at most
 * `CITY_SEARCH_LIMIT`. Plain string work: no typed arrays (core's search.ts and normalize.ts stay
 * in the workers).
 */

/** The data file's fields: a row per city, the same count in each. */
export interface CityData {
  /** GeoNames ids, decimal, `,` between rows. */
  readonly ids: string;
  /** English names, `|` between rows. */
  readonly en: string;
  /** Arabic names, `|` between rows; empty for a city without one (it shows its English name). */
  readonly ar: string;
  /** Extra search words (other spellings, English or Arabic), `|` between rows; mostly empty. */
  readonly also: string;
  /** ISO 3166 two-letter country codes, two characters a row, nothing between. */
  readonly countries: string;
  /** The US state or Canadian province (`MI`, `ON`), `|` between rows; empty elsewhere. */
  readonly regions: string;
  /** Hundredths of a degree, `,` between rows (2,143 is 21.43° N). */
  readonly latitudes: string;
  readonly longitudes: string;
}

export interface City {
  /** GeoNames' id: the city's lasting key (a profile keeps it, step 69e). */
  readonly id: number;
  readonly en: string;
  /** Null: no Arabic name (a North American or European city), so Arabic shows the English one. */
  readonly ar: string | null;
  /** Extra search words, never shown (`Mecca` for Makkah, «أبو ظبي» for «أبوظبي»); empty for none. */
  readonly also: string;
  /** ISO 3166 two-letter code (`SA`). */
  readonly country: string;
  /** The US state or Canadian province (`MI`, `ON`); null elsewhere. */
  readonly region: string | null;
  /** Degrees, to two decimals (about a kilometre: seconds of prayer time). */
  readonly latitude: number;
  readonly longitude: number;
}

/** A country of the list: its names (Chromium 68 has no `Intl.DisplayNames`) and its default prayer method. */
export interface Country {
  readonly en: string;
  readonly ar: string;
  /** The method its cities start with (praytimes.org's regions; the viewer can change it, step 69e). */
  readonly method: PrayerMethod;
}

/** At most this many results a search. */
export const CITY_SEARCH_LIMIT = 50;
/** The picker's suggestions with nothing typed (step 96t): this many of the TV country's cities. */
export const CITY_TOP = 8;

export interface CityBook {
  /** Every city, in population order. */
  readonly cities: readonly City[];
  /** The cities whose names have a word starting with each word of `text`, in row order; [] for no words. */
  search(text: string, limit?: number): City[];
  /** The `limit` largest cities of the country `code` (either case), most people first; [] for a country not in the book. */
  top(code: string, limit: number): City[];
  byId(id: number): City | null;
  /** A country of the list by its code, or null. */
  country(code: string): Country | null;
}


/** A field's rows: `count` of them, split at `separator` (an empty field is one empty row, or none when there are no cities). */
function rows(text: string, separator: string, count: number): string[] {
  if (count === 0) return text === '' ? [] : [text];
  return text.split(separator);
}

const ID = /^[0-9]+$/;
const HUNDREDTHS = /^-?[0-9]+$/;

function coordinate(text: string, limit: number, what: string, row: number): number {
  const value = Number(text);
  if (!HUNDREDTHS.test(text) || value > limit || value < -limit) throw new Error(`city ${row + 1}: the ${what} '${text}' is not whole hundredths of a degree within ${limit / 100}°`);
  return value / 100;
}

/** The rows of `data`; throws when its fields don't agree on the count or hold a bad number. */
export function parseCities(data: CityData): City[] {
  const ids = data.ids === '' ? [] : data.ids.split(',');
  const count = ids.length;
  const en = rows(data.en, '|', count);
  const ar = rows(data.ar, '|', count);
  const also = rows(data.also, '|', count);
  const regions = rows(data.regions, '|', count);
  const latitudes = rows(data.latitudes, ',', count);
  const longitudes = rows(data.longitudes, ',', count);
  const counts: Array<[string, number]> = [
    ['en', en.length],
    ['ar', ar.length],
    ['also', also.length],
    ['countries', data.countries.length / 2],
    ['regions', regions.length],
    ['latitudes', latitudes.length],
    ['longitudes', longitudes.length],
  ];
  for (const [field, n] of counts) {
    if (n !== count) throw new Error(`the city data's ${field} field holds ${n} rows, not the ids' count ${count}`);
  }
  const cities: City[] = [];
  for (let i = 0; i < count; i += 1) {
    const id = Number(ids[i]);
    if (!ID.test(ids[i]!) || id < 1 || !Number.isSafeInteger(id)) throw new Error(`city ${i + 1}: the id '${ids[i]}' is not a positive whole number`);
    cities.push({
      id,
      en: en[i]!,
      ar: ar[i] === '' ? null : ar[i]!,
      also: also[i]!,
      country: data.countries.slice(i * 2, i * 2 + 2),
      region: regions[i] === '' ? null : regions[i]!,
      latitude: coordinate(latitudes[i]!, 9000, 'latitude', i),
      longitude: coordinate(longitudes[i]!, 18000, 'longitude', i),
    });
  }
  return cities;
}

/** Letters with no decomposition, spelled as people type them. */
const SPELLED: Readonly<Record<string, string>> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h' };
/** Accents (what NFKD splits off), tashkeel with the hamza and madda NFKD splits off أ إ آ ؤ ئ, the superscript alef, tatweel. */
const MARKS = /[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g;
/** Apostrophes and the ayn and hamza signs of romanised names (Ta’if, ‘Anah). */
const APOSTROPHES = /['\u2018\u2019`\u02bc\u02bb]/g;
const SPELLED_LETTERS = /[\u00df\u00e6\u0153\u00f8\u0142\u0111\u00f0\u00fe\u0131\u0127]/g;
const ALEF_WASLA = /\u0671/g;
const TEH_MARBUTA = /\u0629/g;
const ALEF_MAKSURA = /\u0649/g;
/** The Persian kaf and yeh (a name typed on a Persian layout). */
const PERSIAN_KAF = /\u06a9/g;
const PERSIAN_YEH = /\u06cc/g;
/** Arabic-Indic and Persian digits. */
const ARABIC_DIGITS = /[\u0660-\u0669]/g;
const PERSIAN_DIGITS = /[\u06f0-\u06f9]/g;
/** Anything but a folded letter or digit splits words. */
const NOT_WORD = /[^0-9a-z\u0621-\u064a\u066e-\u06d3]+/;

/** `text` as names are compared: lower case, no accents, tashkeel or tatweel, Arabic letter forms folded. */
export function foldText(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(MARKS, '')
    .replace(APOSTROPHES, '')
    .replace(SPELLED_LETTERS, (letter) => SPELLED[letter]!)
    .replace(ALEF_WASLA, 'ا')
    .replace(TEH_MARBUTA, 'ه')
    .replace(ALEF_MAKSURA, 'ي')
    .replace(PERSIAN_KAF, 'ك')
    .replace(PERSIAN_YEH, 'ي')
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(PERSIAN_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x6f0));
}

/** The folded words of `text`: what a search compares. */
export function textWords(text: string): string[] {
  return foldText(text)
    .split(NOT_WORD)
    .filter((word) => word !== '');
}

/** A city's words: its names' and extra words, and each «ال» word again without it. */
function cityWords(city: City): string[] {
  const words = textWords(`${city.en} ${city.ar ?? ''} ${city.also}`);
  const all = words.slice();
  for (const word of words) if (word.length > 2 && word.indexOf('ال') === 0) all.push(word.slice(2));
  return all;
}

export function createCityBook(cities: readonly City[], countries: Readonly<Record<string, Country>>): CityBook {
  const byId = new Map<number, City>();
  for (const city of cities) byId.set(city.id, city);
  /** Each city's words, built on the first search (opening the book stays quick). */
  let words: string[][] | null = null;
  return {
    cities,
    search(text, limit = CITY_SEARCH_LIMIT) {
      const typed = textWords(text);
      if (typed.length === 0) return [];
      if (words === null) words = cities.map(cityWords);
      const found: City[] = [];
      for (let i = 0; i < cities.length && found.length < limit; i += 1) {
        const own = words[i]!;
        if (typed.every((start) => own.some((word) => word.indexOf(start) === 0))) found.push(cities[i]!);
      }
      return found;
    },
    top(code, limit) {
      const country = code.toUpperCase();
      return cities.filter((city) => city.country === country).slice(0, limit);
    },
    byId: (id) => byId.get(id) ?? null,
    country: (code) => (Object.prototype.hasOwnProperty.call(countries, code) ? countries[code]! : null),
  };
}
