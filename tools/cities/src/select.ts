/**
 * Which GeoNames cities the TV app lists, and under which names (RELAY step 69c1). Pure: the
 * command (../cities.ts) reads the dumps and writes what this module gives.
 *
 * - **Which cities:** the Arab countries' with 15,000 people or more, the US's and Canada's with
 *   50,000 or more, Europe's with 250,000 or more, and every capital there (`isCandidate`); no
 *   section of a city, settlement, destroyed place or group of places (`LEFT_OUT_CODES`).
 * - **Arabic names:** GeoNames' `ar` alternate names (not `ar-Latn`, not colloquial or historic,
 *   Arabic letters only, no Persian letters), tashkeel and invisible marks stripped
 *   (`displayArabic`); the preferred one, else the short one, else the shortest (a name with «ال»
 *   before one without; of one length, the one with fewer words ending in ه or ى), else the
 *   first. The hand list (hand.ts) writes or corrects names, and is kept as written.
 * - **No Arabic name:** an Arab-country town under 50,000 is left out; one of 50,000 or more must
 *   be in the hand list (`Selection.missing`, which the command refuses). A North American or
 *   European city keeps none (the app shows its English name).
 * - **English names:** GeoNames' own (`Montréal`, `Łódź`), but its ASCII name in the Arab countries
 *   (`Al Hudaydah`, not the transliteration `Al Ḩudaydah`).
 * - **Added rows (step 78y2):** the hand list's `add` lists a row GeoNames files outside the list
 *   under another country, with the entry's names (Jerusalem under Palestine).
 * - **Order:** population, most first (the app ranks search results by it), then the id.
 */

export type Region = 'arab' | 'na' | 'eu';

export const ARAB_COUNTRIES: readonly string[] = ['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'YE', 'EG', 'SD', 'LY', 'TN', 'DZ', 'MA', 'MR', 'JO', 'LB', 'SY', 'PS', 'IQ'];
export const NORTH_AMERICA: readonly string[] = ['US', 'CA'];
/** The EU's large members, the UK, Norway, Switzerland, the Balkans and Türkiye. */
export const EUROPE: readonly string[] = ['GB', 'IE', 'FR', 'DE', 'NL', 'BE', 'LU', 'CH', 'AT', 'IT', 'ES', 'PT', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'SK', 'HU', 'SI', 'HR', 'BA', 'RS', 'XK', 'MK', 'AL', 'GR', 'RO', 'BG', 'TR'];

/** The smallest population listed, by region (capitals are listed whatever their size). */
export const THRESHOLDS: Readonly<Record<Region, number>> = { arab: 15_000, na: 50_000, eu: 250_000 };
/** An Arab-country town this large is listed with an Arabic name even when GeoNames has none (the hand list's). */
export const ARABIC_REQUIRED = 50_000;

/** GeoNames' admin1 codes for Canada's provinces and territories (admin1CodesASCII.txt), as their postal abbreviations. */
export const CANADA_PROVINCES: Readonly<Record<string, string>> = {
  '01': 'AB',
  '02': 'BC',
  '03': 'MB',
  '04': 'NB',
  '05': 'NL',
  '07': 'NS',
  '08': 'ON',
  '09': 'PE',
  '10': 'QC',
  '11': 'SK',
  '12': 'YT',
  '13': 'NT',
  '14': 'NU',
};

/** A row of cities15000.txt (readme.txt's "geoname" table), the columns the list uses. */
export interface GeoRow {
  readonly id: number;
  readonly name: string;
  readonly ascii: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly featureCode: string;
  readonly country: string;
  readonly admin1: string;
  readonly population: number;
}

/** A row of alternateNamesV2.txt. */
export interface AltName {
  readonly geonameId: number;
  readonly language: string;
  readonly name: string;
  readonly preferred: boolean;
  readonly short: boolean;
  readonly colloquial: boolean;
  readonly historic: boolean;
}

/** A hand-list entry (hand.ts): any of the three replaces GeoNames' (or adds one). */
export interface HandEntry {
  readonly ar?: string;
  readonly en?: string;
  readonly also?: string;
}

/**
 * A hand-list addition (hand.ts's `add`, step 78y2): a GeoNames row the list doesn't take where
 * GeoNames files it, listed under `country` with these names. Its point, population and feature
 * code stay the row's, and it must be a candidate under `country` (`isCandidate`).
 */
export interface HandAddition {
  readonly country: string;
  readonly ar: string;
  readonly en: string;
  readonly also?: string;
}

export interface HandList {
  readonly names: Readonly<Record<number, HandEntry>>;
  /** Candidates left out, with why (a GeoNames row whose population or place is wrong). */
  readonly exclude: Readonly<Record<number, string>>;
  /** Rows from outside the list, under another country (Jerusalem, which GeoNames files under Israel, under Palestine). */
  readonly add: Readonly<Record<number, HandAddition>>;
}

/** A listed city. Coordinates in hundredths of a degree. */
export interface Selected {
  readonly id: number;
  readonly en: string;
  readonly ar: string | null;
  readonly also: string;
  readonly country: string;
  readonly region: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly population: number;
}

export interface Selection {
  /** The listed cities, most people first. */
  readonly cities: readonly Selected[];
  /** Arab-country towns of `ARABIC_REQUIRED` or more with no Arabic name: the hand list must give them one. */
  readonly missing: readonly GeoRow[];
  /**
   * Hand-list ids whose entry no longer applies (stale entries): a name or an exclusion for no
   * candidate; an addition whose row is gone, is a candidate where GeoNames files it (its names
   * then belong in `names`), or is none under its new country.
   */
  readonly unused: readonly number[];
}

/** The app's data fields (apps/tv/src/cities/city-book.ts's `CityData`; tools never import the app). */
export interface CityFields {
  readonly ids: string;
  readonly en: string;
  readonly ar: string;
  readonly also: string;
  readonly countries: string;
  readonly regions: string;
  readonly latitudes: string;
  readonly longitudes: string;
}

export function regionOf(country: string): Region | null {
  if (ARAB_COUNTRIES.includes(country)) return 'arab';
  if (NORTH_AMERICA.includes(country)) return 'na';
  if (EUROPE.includes(country)) return 'eu';
  return null;
}

const WHOLE = /^-?\d+$/;
const DECIMAL = /^-?\d+(?:\.\d+)?$/;

function whole(text: string, what: string): number {
  if (!WHOLE.test(text)) throw new Error(`${what} '${text}' is not a whole number`);
  return Number(text);
}

function decimal(text: string, what: string): number {
  if (!DECIMAL.test(text)) throw new Error(`${what} '${text}' is not a number`);
  return Number(text);
}

/** A line of cities15000.txt; throws on fewer than its 19 columns or a bad number. */
export function parseGeoRow(line: string): GeoRow {
  const c = line.split('\t');
  if (c.length < 19) throw new Error(`a cities15000 line has ${c.length} columns, not 19: ${line.slice(0, 80)}`);
  const id = whole(c[0]!, 'a geonameid');
  const where = `geoname ${id}`;
  return {
    id,
    name: c[1]!,
    ascii: c[2]!,
    latitude: decimal(c[4]!, `${where}'s latitude`),
    longitude: decimal(c[5]!, `${where}'s longitude`),
    featureCode: c[7]!,
    country: c[8]!,
    admin1: c[10]!,
    population: whole(c[14]!, `${where}'s population`),
  };
}

/**
 * Places that are no town of their own: a section of a city (`PPLX`), a settlement (`STLMT`), a
 * destroyed, abandoned or historical place (`PPLW`, `PPLQ`, `PPLH`), a group of places (`PPLS`).
 */
export const LEFT_OUT_CODES: readonly string[] = ['PPLX', 'STLMT', 'PPLW', 'PPLQ', 'PPLH', 'PPLS'];

/** Whether the list takes `row`: its region's threshold, or a capital; never one of `LEFT_OUT_CODES`. */
export function isCandidate(row: GeoRow): boolean {
  const region = regionOf(row.country);
  if (region === null || LEFT_OUT_CODES.includes(row.featureCode)) return false;
  return row.featureCode === 'PPLC' || row.population >= THRESHOLDS[region];
}

/** A line of alternateNamesV2.txt; null for one with fewer than 8 columns. */
export function parseAltName(line: string): AltName | null {
  const c = line.split('\t');
  if (c.length < 8) return null;
  return {
    geonameId: whole(c[1]!, 'an alternate name geonameid'),
    language: c[2]!,
    name: c[3]!,
    preferred: c[4] === '1',
    short: c[5] === '1',
    colloquial: c[6] === '1',
    historic: c[7] === '1',
  };
}

/** `ar` and its regional tags (`ar-EG`); not `ar-Latn` (a romanised name) or another language. */
export function isArabicLanguage(language: string): boolean {
  return language === 'ar' || (language.startsWith('ar-') && !language.toLowerCase().includes('latn'));
}

/** Harakat, tanween, the shadda and sukun, the marks after them, the superscript alef and tatweel. */
const TASHKEEL = /[\u064b-\u0652\u0656-\u065f\u0670\u0640]/g;
const ALEF_WASLA = /\u0671/g;
/** Bidi marks, embeddings and isolates, zero-width characters and the BOM. */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** A comma (Latin or Arabic) and what follows: GeoNames' Arabic for some North American towns adds the state or county («بورتلاند، أوريغون»). */
const AFTER_COMMA = /[,\u060c].*$/;

/**
 * `name` as the list shows it: presentation forms as plain letters (NFKC), no tashkeel, tatweel or
 * invisible marks, the wasla a plain alef, single spaces, nothing after a comma (step 69c2: the
 * picker's row adds the state where a name repeats).
 */
export function displayArabic(name: string): string {
  return name.normalize('NFKC').replace(INVISIBLE, '').replace(AFTER_COMMA, '').replace(TASHKEEL, '').replace(ALEF_WASLA, 'ا').replace(/\s+/g, ' ').trim();
}

const ARABIC_LETTER = /[\u0621-\u064a]/;
const LATIN_LETTER = /[A-Za-z\u00c0-\u024f\u1e00-\u1eff]/;
/** Letters Persian, Kurdish and Urdu spell with, never Arabic: پ چ ژ ک گ ی. */
const PERSIAN_LETTER = /[\u067e\u0686\u0698\u06a9\u06af\u06cc]/;

/** Whether `name` can be an Arabic name in the list: Arabic letters, no Latin or Persian ones, no `|` (the data's separator). */
export function usableArabic(name: string): boolean {
  return ARABIC_LETTER.test(name) && !LATIN_LETTER.test(name) && !PERSIAN_LETTER.test(name) && !name.includes('|');
}

/** Words ending in ه or ى: «العماره» and «بنى سويف» are the loose spellings of «العمارة» and «بني سويف». */
function looseEnds(name: string): number {
  let count = 0;
  for (const word of name.split(' ')) if (word.endsWith('ه') || word.endsWith('ى')) count += 1;
  return count;
}

/**
 * The Arabic name a city's GeoNames alternates give (the module comment's order), shown without
 * tashkeel; null when none is usable.
 */
export function chooseArabic(names: readonly AltName[]): string | null {
  const usable: AltName[] = [];
  for (const alt of names) {
    if (!isArabicLanguage(alt.language) || alt.historic || alt.colloquial) continue;
    const name = displayArabic(alt.name);
    if (usableArabic(name)) usable.push({ ...alt, name });
  }
  const preferred = usable.find((alt) => alt.preferred) ?? usable.find((alt) => alt.short);
  if (preferred !== undefined) return preferred.name;
  const all = usable.map((alt) => alt.name);
  // «بصرة» and «البصرة»: the city's name has the article.
  const kept = all.filter((name) => !all.includes(`ال${name}`));
  let best: string | null = null;
  for (const name of kept) {
    if (best === null || name.length < best.length || (name.length === best.length && looseEnds(name) < looseEnds(best))) best = name;
  }
  return best;
}

/** The English name: GeoNames' own, or in the Arab countries its ASCII form with plain apostrophes and none in front. */
export function englishName(row: GeoRow): string {
  if (regionOf(row.country) !== 'arab') return row.name.trim();
  return row.ascii.replace(/`/g, "'").replace(/^'+/, '').trim();
}

/** A US city's state (GeoNames' admin1 is its postal code) or a Canadian city's province; null elsewhere. */
export function regionCode(row: GeoRow): string | null {
  if (row.country === 'US') {
    if (!/^[A-Z]{2}$/.test(row.admin1)) throw new Error(`geoname ${row.id}: the US state '${row.admin1}' is not two capitals`);
    return row.admin1;
  }
  if (row.country === 'CA') {
    if (!Object.hasOwn(CANADA_PROVINCES, row.admin1)) throw new Error(`geoname ${row.id}: no Canadian province has admin1 code '${row.admin1}'`);
    return CANADA_PROVINCES[row.admin1]!;
  }
  return null;
}

const byPopulation = (a: { readonly population: number; readonly id: number }, b: { readonly population: number; readonly id: number }): number =>
  b.population - a.population || a.id - b.id;

/** A listed city from its row (the country and region the row's) and its names. */
function selectedOf(row: GeoRow, en: string, ar: string | null, also: string): Selected {
  return {
    id: row.id,
    en,
    ar,
    also,
    country: row.country,
    region: regionCode(row),
    latitude: Math.round(row.latitude * 100),
    longitude: Math.round(row.longitude * 100),
    population: row.population,
  };
}

/** The list from cities15000's rows, the Arabic alternates by geonameid, and the hand list (the module comment's rules). */
export function selectCities(rows: readonly GeoRow[], arabic: ReadonlyMap<number, readonly AltName[]>, hand: HandList): Selection {
  for (const [id, added] of Object.entries(hand.add)) {
    if (Object.hasOwn(hand.names, id) || Object.hasOwn(hand.exclude, id)) throw new Error(`hand.ts: geoname ${id} is in \`add\` and in \`names\` or \`exclude\`: one entry per row`);
    if (!usableArabic(added.ar)) throw new Error(`hand.ts: geoname ${id}'s Arabic name '${added.ar}' is not usable`);
  }
  const used = new Set<number>();
  const cities: Selected[] = [];
  const missing: GeoRow[] = [];
  for (const row of rows) {
    const added = Object.hasOwn(hand.add, row.id) ? hand.add[row.id] : undefined;
    if (added !== undefined && !isCandidate(row)) {
      // GeoNames files it outside the list: listed under the entry's country, if a candidate there.
      const moved: GeoRow = { ...row, country: added.country };
      if (!isCandidate(moved)) continue;
      used.add(row.id);
      cities.push(selectedOf(moved, added.en, added.ar, added.also ?? ''));
      continue;
    }
    if (!isCandidate(row)) continue;
    if (Object.hasOwn(hand.exclude, row.id)) {
      used.add(row.id);
      continue;
    }
    const own = Object.hasOwn(hand.names, row.id) ? hand.names[row.id] : undefined;
    if (own !== undefined) {
      used.add(row.id);
      if (own.ar !== undefined && !usableArabic(own.ar)) throw new Error(`hand.ts: geoname ${row.id}'s Arabic name '${own.ar}' is not usable`);
    }
    const ar = own?.ar ?? chooseArabic(arabic.get(row.id) ?? []);
    if (ar === null && regionOf(row.country) === 'arab') {
      if (row.population >= ARABIC_REQUIRED) missing.push(row);
      continue;
    }
    cities.push(selectedOf(row, own?.en ?? englishName(row), ar, own?.also ?? ''));
  }
  cities.sort(byPopulation);
  missing.sort(byPopulation);
  const listed = new Set([...Object.keys(hand.names), ...Object.keys(hand.exclude), ...Object.keys(hand.add)].map(Number));
  const unused = [...listed].filter((id) => !used.has(id)).sort((a, b) => a - b);
  return { cities, missing, unused };
}

/** The data fields of `cities`, in their order; throws on a value a field can't hold. */
export function encodeCities(cities: readonly Selected[]): CityFields {
  for (const city of cities) {
    const where = `geoname ${city.id}`;
    const texts: ReadonlyArray<[string, string]> = [
      ['English name', city.en],
      ['Arabic name', city.ar ?? ''],
      ['extra words', city.also],
      ['region', city.region ?? ''],
    ];
    for (const [what, text] of texts) if (text.includes('|')) throw new Error(`${where}: its ${what} holds '|', the data's separator`);
    if (!/^[A-Z]{2}$/.test(city.country)) throw new Error(`${where}: the country '${city.country}' is not two capitals`);
    if (!Number.isSafeInteger(city.latitude) || !Number.isSafeInteger(city.longitude)) throw new Error(`${where}: coordinates ${city.latitude},${city.longitude} are not whole hundredths`);
  }
  return {
    ids: cities.map((c) => c.id).join(','),
    en: cities.map((c) => c.en).join('|'),
    ar: cities.map((c) => c.ar ?? '').join('|'),
    also: cities.map((c) => c.also).join('|'),
    countries: cities.map((c) => c.country).join(''),
    regions: cities.map((c) => c.region ?? '').join('|'),
    latitudes: cities.map((c) => c.latitude).join(','),
    longitudes: cities.map((c) => c.longitude).join(','),
  };
}

const FIELDS: ReadonlyArray<keyof CityFields> = ['ids', 'en', 'ar', 'also', 'countries', 'regions', 'latitudes', 'longitudes'];

/** apps/tv/src/cities/cities-data.ts's text: the dumps' date, the licence line, each field one quoted string. */
export function dataModule(fields: CityFields, date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`the dumps' date '${date}' is not YYYY-MM-DD`);
  const quoted = (field: keyof CityFields): string => {
    const value = fields[field];
    if (/[\\\n\r]/.test(value)) throw new Error(`the ${field} field holds a backslash or a line break`);
    return `'${value.replace(/'/g, "\\'")}'`;
  };
  return [
    `// Generated by \`pnpm cities\` (tools/cities/cities.ts) from GeoNames' cities15000 and alternateNamesV2 of ${date}. Don't edit:`,
    '// change tools/cities/src/hand.ts or select.ts and run `pnpm cities` again (RELAY step 69c1).',
    '// City names and coordinates: GeoNames (geonames.org), CC BY 4.0, filtered and changed by Lablo; provided as is (README.md).',
    "import type { CityData } from './city-book';",
    '',
    `export const GEONAMES_DATE = '${date}';`,
    '',
    'export const CITY_DATA: CityData = {',
    ...FIELDS.map((field) => `  ${field}: ${quoted(field)},`),
    '};',
    '',
  ].join('\n');
}
