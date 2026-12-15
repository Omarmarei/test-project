// RELAY step 69c1: the committed city data (written by `pnpm cities`, tools/cities) and cities.js's
// entry. Pinned cities and names are literals here, checked against GeoNames' own rows and the
// hand list (tools/cities/src/hand.ts), never read from the data under test.
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { City } from './city-book';
import { CITY_TOP, foldText, parseCities, textWords } from './city-book';
import { openCities } from './cities';
import { CITY_DATA, GEONAMES_DATE } from './cities-data';
import { CITY_PICKER_SCREEN } from './city-picker';
import { CityPickerScreen } from './CityPicker';
import { COUNTRIES } from './countries';

const CITIES = parseCities(CITY_DATA);
const file = openCities();
const book = file.book;
const ARAB = ['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'YE', 'EG', 'SD', 'LY', 'TN', 'DZ', 'MA', 'MR', 'JO', 'LB', 'SY', 'PS', 'IQ'];
const NORTH_AMERICA = ['US', 'CA'];
const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'ON', 'PE', 'QC', 'SK', 'YT', 'NT', 'NU'];
/** Harakat, tanween and the superscript alef; the shadda is allowed in a name written by hand («عمّان»). */
const TASHKEEL = /[\u064b-\u0650\u0652-\u065f\u0670\u0640]/u;

const byId = (id: number): City => {
  const found = CITIES.find((c) => c.id === id);
  if (found === undefined) throw new Error(`no city ${id}`);
  return found;
};

describe('the city data', () => {
  it('comes from the GeoNames dumps of a stated day', () => {
    expect(GEONAMES_DATE).toBe('2026-11-29');
  });

  it('has about 2,300 cities with unique ids', () => {
    expect(CITIES.length).toBeGreaterThan(2_200);
    expect(CITIES.length).toBeLessThan(2_500);
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length);
  });

  it('pins these cities, their names and coordinates (to 0.01°)', () => {
    const pins: City[] = [
      { id: 104515, en: 'Makkah', ar: 'مكة المكرمة', also: 'Mecca', country: 'SA', region: null, latitude: 21.43, longitude: 39.83 },
      { id: 108410, en: 'Riyadh', ar: 'الرياض', also: '', country: 'SA', region: null, latitude: 24.69, longitude: 46.72 },
      { id: 292223, en: 'Dubai', ar: 'دبي', also: '', country: 'AE', region: null, latitude: 25.08, longitude: 55.31 },
      { id: 360630, en: 'Cairo', ar: 'القاهرة', also: '', country: 'EG', region: null, latitude: 30.06, longitude: 31.25 },
      { id: 2553604, en: 'Casablanca', ar: 'الدار البيضاء', also: '', country: 'MA', region: null, latitude: 33.59, longitude: -7.61 },
      { id: 250441, en: 'Amman', ar: 'عمّان', also: '', country: 'JO', region: null, latitude: 31.96, longitude: 35.95 },
      { id: 4990510, en: 'Dearborn', ar: 'ديربورن', also: '', country: 'US', region: 'MI', latitude: 42.32, longitude: -83.18 },
      { id: 6167865, en: 'Toronto', ar: 'تورونتو', also: '', country: 'CA', region: 'ON', latitude: 43.65, longitude: -79.38 },
      { id: 2643743, en: 'London', ar: 'لندن', also: '', country: 'GB', region: null, latitude: 51.51, longitude: -0.13 },
    ];
    for (const pin of pins) expect(byId(pin.id), pin.en).toEqual(pin);
  });

  it("lists Jerusalem under Palestine, at GeoNames' point for it (step 78y2: GeoNames files it under Israel)", () => {
    expect(byId(281184)).toEqual({ id: 281184, en: 'Jerusalem', ar: 'القدس', also: 'Al Quds', country: 'PS', region: null, latitude: 31.77, longitude: 35.22 });
    expect(book.country('PS')).toEqual({ en: 'Palestine', ar: 'فلسطين', method: 'egypt' });
    // Ranked by its population (971,800): after Amman (JO, about 1.3 million), before Dearborn.
    expect(CITIES.indexOf(byId(250441))).toBeLessThan(CITIES.indexOf(byId(281184)));
    expect(CITIES.indexOf(byId(281184))).toBeLessThan(CITIES.indexOf(byId(4990510)));
    // East Jerusalem (a city section, PPLX) stays out: one Jerusalem.
    expect(CITIES.filter((c) => /jerusalem/i.test(c.en) || (c.ar ?? '').includes('القدس'))).toEqual([byId(281184)]);
  });

  it("corrects GeoNames' Arabic where it names the wrong place or drops «ال»", () => {
    expect(byId(292672).ar).toBe('الشارقة'); // Sharjah: not the emirate, «إمارة الشارقة»
    expect(byId(2538475).ar).toBe('الرباط');
    expect(byId(99532).ar).toBe('البصرة');
    expect(byId(2210247).ar).toBe('طرابلس'); // Tripoli: no tashkeel
    expect(byId(379252).ar).toBe('الخرطوم');
    expect(byId(109223).ar).toBe('المدينة المنورة');
    expect(byId(285787).ar).toBe('مدينة الكويت');
  });

  it('writes the Arabic of larger towns GeoNames has none for', () => {
    expect(byId(101732)).toMatchObject({ en: 'Unaizah', ar: 'عنيزة' });
    expect(byId(13512674)).toMatchObject({ en: 'Lusail', ar: 'لوسيل' });
    expect(byId(2529013)).toMatchObject({ en: 'Temara', ar: 'تمارة' });
    expect(byId(353802)).toMatchObject({ en: 'Kom Ombo', ar: 'كوم أمبو' });
    expect(byId(353219).ar).toBe('مدينة السادس من أكتوبر');
  });

  it('lists the cities by population, most first', () => {
    // Istanbul, Cairo, New York City, Baghdad, Riyadh, Toronto, Makkah, Dearborn: GeoNames' populations.
    const order = [745044, 360630, 5128581, 98182, 108410, 6167865, 104515, 4990510].map((id) => CITIES.indexOf(byId(id)));
    expect(order[0]).toBe(0);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("gives every city a country of the table, and every country of the table a city", () => {
    const used = new Set(CITIES.map((c) => c.country));
    expect([...used].sort()).toEqual(Object.keys(COUNTRIES).sort());
    expect(Object.keys(COUNTRIES).sort()).toEqual([...ARAB, ...NORTH_AMERICA, 'GB', 'IE', 'FR', 'DE', 'NL', 'BE', 'LU', 'CH', 'AT', 'IT', 'ES', 'PT', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'SK', 'HU', 'SI', 'HR', 'BA', 'RS', 'XK', 'MK', 'AL', 'GR', 'RO', 'BG', 'TR'].sort());
  });

  it('starts each country on the method of its region', () => {
    const method = (codes: string[]): string[] => codes.map((code) => COUNTRIES[code]!.method);
    expect(method(['SA', 'BH', 'OM', 'YE'])).toEqual(['ummAlQura', 'ummAlQura', 'ummAlQura', 'ummAlQura']);
    expect(method(['AE', 'KW', 'QA'])).toEqual(['dubai', 'kuwait', 'qatar']);
    for (const code of ['EG', 'SD', 'LY', 'TN', 'DZ', 'MA', 'MR', 'JO', 'LB', 'SY', 'PS', 'IQ']) expect(COUNTRIES[code]!.method, code).toBe('egypt');
    expect(method(NORTH_AMERICA)).toEqual(['isna', 'isna']);
    for (const code of Object.keys(COUNTRIES).filter((c) => !ARAB.includes(c) && !NORTH_AMERICA.includes(c))) expect(COUNTRIES[code]!.method, code).toBe('mwl');
  });

  it("keeps a North American town's Arabic name without the state GeoNames adds after a comma (step 69c2)", () => {
    expect(byId(4499612).ar).toBe('وينستون-سالم');
    expect(byId(5375911).ar).toBe('مورريتا');
    expect(byId(4250542).ar).toBe('سبرينج فيلد');
  });

  it('gives every Arab-country city an Arabic name: Arabic letters, no Latin, no tashkeel', () => {
    for (const c of CITIES) {
      if (ARAB.includes(c.country)) expect(c.ar, `${c.id} ${c.en}`).not.toBeNull();
      if (c.ar === null) continue;
      expect(c.ar, `${c.id} ${c.en}`).toMatch(/[\u0621-\u064a]/u);
      expect(c.ar, `${c.id} ${c.en}`).not.toMatch(/[A-Za-z\u00c0-\u024f]/u);
      expect(c.ar, `${c.id} ${c.en}`).not.toMatch(TASHKEEL);
      expect(c.ar, `${c.id} ${c.en}`).toBe(c.ar.trim());
      // No state or county after a comma (step 69c2: GeoNames' Arabic for some North American towns has one).
      expect(c.ar, `${c.id} ${c.en}`).not.toMatch(/[,\u060c]/u);
    }
    // Arabic letters and spaces; a damma may mark Oman («عُمان», not Amman).
    for (const country of Object.values(COUNTRIES)) expect(country.ar.replace(/\u064f/gu, '')).toMatch(/^[\u0621-\u064a ]+$/u);
  });

  it('gives every city an English name whose words fold to plain letters and digits', () => {
    for (const c of CITIES) {
      expect(c.en.trim(), String(c.id)).toBe(c.en);
      expect(c.en.length, String(c.id)).toBeGreaterThan(0);
      const words = textWords(c.en);
      expect(words.length, c.en).toBeGreaterThan(0);
      for (const word of words) expect(word, c.en).toMatch(/^[a-z0-9]+$/);
      // No letter outside a-z is left (one would split a word).
      expect(foldText(c.en).replace(/[a-z]/g, ''), c.en).not.toMatch(/\p{L}/u);
    }
  });

  it('gives US and Canadian cities their state or province, and no one else a region', () => {
    for (const c of CITIES) {
      if (c.country === 'US') expect(c.region, c.en).toMatch(/^[A-Z]{2}$/);
      else if (c.country === 'CA') expect(PROVINCES, c.en).toContain(c.region);
      else expect(c.region, c.en).toBeNull();
    }
  });

  it('has one city per label: name, region and country, in either language', () => {
    const labels = (name: (c: City) => string): string[] => CITIES.map((c) => `${name(c)}|${c.region ?? ''}|${c.country}`);
    const repeated = (list: string[]): string[] => list.filter((label, i) => list.indexOf(label) !== i);
    expect(repeated(labels((c) => c.en))).toEqual([]);
    expect(repeated(labels((c) => c.ar ?? c.en))).toEqual([]);
  });

  it('keeps each region inside its part of the map (latitude and longitude not swapped)', () => {
    for (const c of CITIES) {
      const where = `${c.en} ${c.latitude},${c.longitude}`;
      if (ARAB.includes(c.country)) {
        expect(c.latitude, where).toBeGreaterThan(8);
        expect(c.latitude, where).toBeLessThan(38);
        expect(c.longitude, where).toBeGreaterThan(-18);
        expect(c.longitude, where).toBeLessThan(60);
      } else if (NORTH_AMERICA.includes(c.country)) {
        expect(c.latitude, where).toBeGreaterThan(18);
        expect(c.latitude, where).toBeLessThan(72);
        expect(c.longitude, where).toBeGreaterThan(-170);
        expect(c.longitude, where).toBeLessThan(-50);
      } else {
        // The Canary Islands (Las Palmas, Santa Cruz) are Spain's.
        expect(c.latitude, where).toBeGreaterThan(27);
        expect(c.latitude, where).toBeLessThan(72);
        expect(c.longitude, where).toBeGreaterThan(-25);
        expect(c.longitude, where).toBeLessThan(45);
      }
    }
  });
});

describe('openCities (cities.js)', () => {
  it('opens the book on the data and the country table', () => {
    expect(book.cities).toEqual(CITIES);
    expect(book.country('SA')).toEqual(COUNTRIES.SA);
    expect(book.byId(104515)?.en).toBe('Makkah');
  });

  it('gives the picker on the book, its view and its screen (step 69c2)', () => {
    expect(file.Picker).toBe(CityPickerScreen);
    expect(file.screens).toEqual([CITY_PICKER_SCREEN]);
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 1 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const picker = file.createPicker({ nav, platform: { textKey: () => null, onSoftKeyboard: () => () => undefined } });
    picker.open(() => undefined);
    expect(nav.top.id).toBe(CITY_PICKER_SCREEN);
    picker.setQuery('makkah');
    expect(picker.found.value[0]).toBe(book.byId(104515));
  });

  it("suggests a Saudi TV its 8 largest cities by GeoNames' population, Jeddah and Riyadh first (step 96t)", () => {
    const top = book.top('SA', CITY_TOP);
    expect(top).toHaveLength(8);
    expect(top.slice(0, 2).map((city) => city.en)).toEqual(['Jeddah', 'Riyadh']);
    expect(top.map((city) => city.id)).toContain(104515);
    expect(top.every((city) => city.country === 'SA')).toBe(true);
    // A launch country each (the GCC, the US and Canada) has its own.
    for (const code of ['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'US', 'CA']) expect([code, book.top(code, CITY_TOP).length > 0]).toEqual([code, true]);
  });

  it('finds the large cities first, in English and Arabic', () => {
    const first = (text: string): number | undefined => book.search(text)[0]?.id;
    expect(first('makkah')).toBe(104515);
    expect(first('mecca')).toBe(104515);
    expect(first('مكة')).toBe(104515);
    expect(first('riyadh')).toBe(108410);
    expect(first('رياض')).toBe(108410);
    expect(first('الرياض')).toBe(108410);
    expect(first('dubai')).toBe(292223);
    expect(first('دبي')).toBe(292223);
    expect(first('cairo')).toBe(360630);
    expect(first('القاهرة')).toBe(360630);
    expect(first('أبو ظبي')).toBe(292968);
    expect(first('abu dhabi')).toBe(292968);
    expect(first('lodz')).toBe(3093133);
    expect(first('dusseldorf')).toBe(2934246);
    expect(first('montreal')).toBe(6077243);
    expect(first('dearborn')).toBe(4990510);
    expect(first('toronto')).toBe(6167865);
    expect(first('london')).toBe(2643743);
    expect(first('ras al khaimah')).toBe(291074);
  });

  it('finds Jerusalem by its names and "Al Quds" (step 78y2)', () => {
    for (const text of ['القدس', 'قدس', 'jerusalem', 'Jerusalem', 'al quds', 'Al-Quds', 'quds']) {
      expect(book.search(text).map((c) => c.id), text).toEqual([281184]);
    }
  });

  it('tells same-named US cities apart by their state', () => {
    const springfields = book.search('springfield');
    expect(springfields.map((c) => c.region).sort()).toEqual(['IL', 'MA', 'MO', 'OH', 'OR']);
  });

  it('stops at 50', () => {
    expect(book.search('a')).toHaveLength(50);
    expect(book.search('ال')).toHaveLength(50);
  });
});
