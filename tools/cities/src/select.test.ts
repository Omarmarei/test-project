// RELAY step 69c1: the city list's selection, names and encoding, on hand-made GeoNames rows.
import { describe, expect, it } from 'vitest';
import type { AltName, GeoRow, HandList, Selected } from './select';
import {
  ARABIC_REQUIRED,
  ARAB_COUNTRIES,
  CANADA_PROVINCES,
  EUROPE,
  NORTH_AMERICA,
  THRESHOLDS,
  chooseArabic,
  dataModule,
  displayArabic,
  encodeCities,
  englishName,
  isArabicLanguage,
  isCandidate,
  parseAltName,
  parseGeoRow,
  regionCode,
  regionOf,
  selectCities,
  usableArabic,
} from './select';

const row = (over: Partial<GeoRow>): GeoRow => ({
  id: 1,
  name: 'Town',
  ascii: 'Town',
  latitude: 0,
  longitude: 0,
  featureCode: 'PPL',
  country: 'SA',
  admin1: '01',
  population: 20_000,
  ...over,
});

const alt = (name: string, over: Partial<AltName> = {}): AltName => ({
  geonameId: 1,
  language: 'ar',
  name,
  preferred: false,
  short: false,
  colloquial: false,
  historic: false,
  ...over,
});

/** cities15000.txt's Makkah line (19 columns, readme.txt's order). */
const MAKKAH_LINE = ['104515', 'Makkah', 'Makkah', 'Mecca,Makka', '21.42664', '39.82563', 'P', 'PPLA', 'SA', '', '14', '', '', '', '1578722', '', '277', 'Asia/Riyadh', '2024-01-01'].join('\t');

describe('the regions', () => {
  it('lists 19 Arab countries, the US and Canada, and 31 European ones, none twice', () => {
    expect(ARAB_COUNTRIES).toHaveLength(19);
    expect(NORTH_AMERICA).toEqual(['US', 'CA']);
    expect(EUROPE).toHaveLength(31);
    const all = [...ARAB_COUNTRIES, ...NORTH_AMERICA, ...EUROPE];
    expect(new Set(all).size).toBe(all.length);
    for (const code of all) expect(code).toMatch(/^[A-Z]{2}$/);
  });

  it('tells the region of a country', () => {
    expect(regionOf('SA')).toBe('arab');
    expect(regionOf('MA')).toBe('arab');
    expect(regionOf('IQ')).toBe('arab');
    expect(regionOf('US')).toBe('na');
    expect(regionOf('CA')).toBe('na');
    expect(regionOf('GB')).toBe('eu');
    expect(regionOf('TR')).toBe('eu');
    expect(regionOf('IR')).toBeNull();
    expect(regionOf('sa')).toBeNull();
    expect(regionOf('')).toBeNull();
  });

  it('has the thresholds of the plan', () => {
    expect(THRESHOLDS).toEqual({ arab: 15_000, na: 50_000, eu: 250_000 });
    expect(ARABIC_REQUIRED).toBe(50_000);
    expect(Object.keys(CANADA_PROVINCES)).toHaveLength(13);
  });
});

describe('parseGeoRow', () => {
  it('reads the columns the list uses', () => {
    expect(parseGeoRow(MAKKAH_LINE)).toEqual({
      id: 104515,
      name: 'Makkah',
      ascii: 'Makkah',
      latitude: 21.42664,
      longitude: 39.82563,
      featureCode: 'PPLA',
      country: 'SA',
      admin1: '14',
      population: 1578722,
    });
  });

  it('refuses a short line or a bad number', () => {
    const columns = MAKKAH_LINE.split('\t');
    expect(() => parseGeoRow(columns.slice(0, 18).join('\t'))).toThrow(/columns/);
    const bad = (at: number, value: string): string => columns.map((c, i) => (i === at ? value : c)).join('\t');
    expect(() => parseGeoRow(bad(0, 'x'))).toThrow(/104515|x/);
    expect(() => parseGeoRow(bad(0, ''))).toThrow();
    expect(() => parseGeoRow(bad(4, 'north'))).toThrow();
    expect(() => parseGeoRow(bad(4, ''))).toThrow();
    expect(() => parseGeoRow(bad(5, '39.8.2'))).toThrow();
    expect(() => parseGeoRow(bad(14, ''))).toThrow();
    expect(() => parseGeoRow(bad(14, '1.5'))).toThrow();
  });
});

describe('isCandidate', () => {
  it('takes each region from its threshold', () => {
    expect(isCandidate(row({ country: 'SA', population: 15_000 }))).toBe(true);
    expect(isCandidate(row({ country: 'SA', population: 14_999 }))).toBe(false);
    expect(isCandidate(row({ country: 'US', population: 50_000 }))).toBe(true);
    expect(isCandidate(row({ country: 'US', population: 49_999 }))).toBe(false);
    expect(isCandidate(row({ country: 'DE', population: 250_000 }))).toBe(true);
    expect(isCandidate(row({ country: 'DE', population: 249_999 }))).toBe(false);
  });

  it('takes capitals of any size, never a section of a city, a settlement, a destroyed or abandoned place or a group of places, and nothing outside the regions', () => {
    expect(isCandidate(row({ country: 'LU', population: 20_000, featureCode: 'PPLC' }))).toBe(true);
    expect(isCandidate(row({ country: 'CA', population: 1_000, featureCode: 'PPLC' }))).toBe(true);
    expect(isCandidate(row({ country: 'LU', population: 20_000, featureCode: 'PPLA' }))).toBe(false);
    expect(isCandidate(row({ country: 'SA', population: 900_000, featureCode: 'PPLX' }))).toBe(false);
    expect(isCandidate(row({ country: 'IR', population: 9_000_000, featureCode: 'PPLC' }))).toBe(false);
    for (const featureCode of ['STLMT', 'PPLW', 'PPLQ', 'PPLH', 'PPLS']) expect(isCandidate(row({ country: 'PS', population: 60_000, featureCode })), featureCode).toBe(false);
    for (const featureCode of ['PPL', 'PPLA', 'PPLA2', 'PPLL', 'PPLG']) expect(isCandidate(row({ country: 'PS', population: 60_000, featureCode })), featureCode).toBe(true);
  });
});

describe('Arabic names', () => {
  it('reads alternateNamesV2 lines', () => {
    expect(parseAltName(['7', '104515', 'ar', 'مكة المكرمة', '1', '', '', '', '', ''].join('\t'))).toEqual(alt('مكة المكرمة', { geonameId: 104515, preferred: true }));
    expect(parseAltName(['8', '104515', 'ar', 'مكة', '', '1', '', '', '', ''].join('\t'))).toEqual(alt('مكة', { geonameId: 104515, short: true }));
    expect(parseAltName(['9', '5', 'ar', 'x', '', '', '1', '1', '', ''].join('\t'))).toEqual(alt('x', { geonameId: 5, colloquial: true, historic: true }));
    expect(parseAltName(['9', '5', 'ar', 'x', '', '', ''].join('\t'))).toBeNull();
  });

  it('takes ar and its regional tags, not ar-Latn or other languages', () => {
    for (const tag of ['ar', 'ar-EG', 'ar-SA']) expect(isArabicLanguage(tag), tag).toBe(true);
    for (const tag of ['ar-Latn', 'ar-latn', 'arz', 'ary', 'fa', 'en', 'link', '']) expect(isArabicLanguage(tag), tag).toBe(false);
  });

  it('strips tashkeel, the shadda, tatweel and bidi marks for display, reads presentation forms, and plain-alefs the wasla', () => {
    expect(displayArabic('طَرَابُلُس')).toBe('طرابلس');
    expect(displayArabic('رَأْس ٱلْخَيْمَة')).toBe('رأس الخيمة');
    expect(displayArabic('جدّة')).toBe('جدة');
    expect(displayArabic('الريـاض')).toBe('الرياض');
    expect(displayArabic('اَلدَّوْحَة')).toBe('الدوحة');
    expect(displayArabic('بغدادٌ هٰذا')).toBe('بغداد هذا');
    expect(displayArabic('  السيب   الجديدة ')).toBe('السيب الجديدة');
    // Some North American towns' Arabic adds the state or the county after a comma (step 69c2): the town alone (its row carries the state).
    expect(displayArabic('بورتلاند، أوريغون')).toBe('بورتلاند');
    expect(displayArabic('مورريتا، ريفيرسيدي، كاليفورنيا')).toBe('مورريتا');
    expect(displayArabic('دايتون, أوهايو')).toBe('دايتون');
    // GeoNames' Hafar Al-Batin ends in a left-to-right mark; El Oued is in presentation forms.
    expect(displayArabic('حفر الباطن\u200e')).toBe('حفر الباطن');
    expect(displayArabic('\u200f\u202bحفر\u2066\u200b الباطن\u2069\u202c\ufeff')).toBe('حفر الباطن');
    expect(displayArabic('\u0627\ufedf\ufeee\u0627\u062f\u0649')).toBe('الوادى');
  });

  it('takes a name with Arabic letters and no Latin or Persian ones', () => {
    expect(usableArabic('الرياض')).toBe(true);
    expect(usableArabic('مدينة 6 أكتوبر')).toBe(true);
    expect(usableArabic('Kirkūk')).toBe(false);
    expect(usableArabic('Taif الطائف')).toBe(false);
    expect(usableArabic('دهک')).toBe(false);
    expect(usableArabic('أگادیر')).toBe(false);
    expect(usableArabic('پارس')).toBe(false);
    expect(usableArabic('چاه')).toBe(false);
    expect(usableArabic('ژرف')).toBe(false);
    expect(usableArabic('الرياض|')).toBe(false);
    expect(usableArabic('')).toBe(false);
    expect(usableArabic('  ')).toBe(false);
  });

  it('chooses the preferred name, else the short one', () => {
    expect(chooseArabic([alt('مكة', { short: true }), alt('مكة المكرمة', { preferred: true })])).toBe('مكة المكرمة');
    expect(chooseArabic([alt('جزيرة أبوظبي وجزر داخلية اخرى'), alt('أبوظبي', { short: true })])).toBe('أبوظبي');
  });

  it('else the shortest, with «ال» before the same name without it, else the first', () => {
    expect(chooseArabic([alt('إمارة الشارقة'), alt('الشارقة'), alt('مدينة الشارقة')])).toBe('الشارقة');
    expect(chooseArabic([alt('رباط'), alt('الرباط')])).toBe('الرباط');
    expect(chooseArabic([alt('بصرة'), alt('البصرة')])).toBe('البصرة');
    expect(chooseArabic([alt('حماة'), alt('حماه')])).toBe('حماة');
    expect(chooseArabic([alt('طَرَابُلُس'), alt('طرابلس')])).toBe('طرابلس');
  });

  it('takes the final ة of a word over ه, and its final ي over ى, between names of one length', () => {
    expect(chooseArabic([alt('العماره'), alt('العمارة')])).toBe('العمارة');
    expect(chooseArabic([alt('الناصرية'), alt('الناصريه')])).toBe('الناصرية');
    expect(chooseArabic([alt('الوادى'), alt('وادي سوف', { historic: true }), alt('الوادي')])).toBe('الوادي');
    expect(chooseArabic([alt('بنى سويف'), alt('بني سويف')])).toBe('بني سويف');
    expect(chooseArabic([alt('حماه'), alt('حماة')])).toBe('حماة');
    expect(chooseArabic([alt('طه')])).toBe('طه');
  });

  it('skips historic, colloquial, Latin-script, Persian-letter and other-language names, preferred or not', () => {
    expect(chooseArabic([alt('Kirkūk', { language: 'ar-Latn', preferred: true }), alt('كركوك')])).toBe('كركوك');
    expect(chooseArabic([alt('دهک', { preferred: true }), alt('دهوك')])).toBe('دهوك');
    expect(chooseArabic([alt('بحري قديم', { preferred: true, historic: true }), alt('الخرطوم بحري')])).toBe('الخرطوم بحري');
    expect(chooseArabic([alt('بحري', { preferred: true, colloquial: true }), alt('الخرطوم بحري')])).toBe('الخرطوم بحري');
    expect(chooseArabic([alt('تهران', { language: 'fa', preferred: true }), alt('طهران')])).toBe('طهران');
    expect(chooseArabic([alt('ود مدني', { historic: true })])).toBeNull();
    expect(chooseArabic([])).toBeNull();
  });
});

describe('englishName and regionCode', () => {
  it("takes the ASCII name in the Arab countries, apostrophes plain and none in front", () => {
    expect(englishName(row({ name: 'Al Ḩudaydah', ascii: 'Al Hudaydah', country: 'YE' }))).toBe('Al Hudaydah');
    expect(englishName(row({ name: 'Madīnat ‘Īsá', ascii: 'Madinat `Isa', country: 'BH' }))).toBe("Madinat 'Isa");
    expect(englishName(row({ name: '’Aïn el Turk', ascii: "'Ain el Turk", country: 'DZ' }))).toBe('Ain el Turk');
    expect(englishName(row({ name: '‘Izbat al Burj', ascii: '`Izbat al Burj ', country: 'EG' }))).toBe('Izbat al Burj');
  });

  it("takes GeoNames' own name elsewhere", () => {
    expect(englishName(row({ name: 'Düsseldorf', ascii: 'Duesseldorf', country: 'DE' }))).toBe('Düsseldorf');
    expect(englishName(row({ name: 'Montréal', ascii: 'Montreal', country: 'CA' }))).toBe('Montréal');
  });

  it("gives a US city its state, a Canadian one its province, and others none", () => {
    expect(regionCode(row({ country: 'US', admin1: 'MI' }))).toBe('MI');
    expect(regionCode(row({ country: 'CA', admin1: '08' }))).toBe('ON');
    expect(regionCode(row({ country: 'CA', admin1: '10' }))).toBe('QC');
    expect(regionCode(row({ country: 'SA', admin1: '14' }))).toBeNull();
    expect(regionCode(row({ country: 'GB', admin1: 'ENG' }))).toBeNull();
    expect(() => regionCode(row({ country: 'CA', admin1: '06' }))).toThrow(/06/);
    expect(() => regionCode(row({ country: 'US', admin1: '' }))).toThrow();
    expect(() => regionCode(row({ country: 'US', admin1: 'mi' }))).toThrow();
  });
});

describe('selectCities', () => {
  const RIYADH = row({ id: 108410, name: 'Riyadh', ascii: 'Riyadh', latitude: 24.68773, longitude: 46.72185, featureCode: 'PPLC', country: 'SA', admin1: '10', population: 4_205_961 });
  const SMALL = row({ id: 11, name: 'Small', ascii: 'Small', country: 'EG', population: 20_000 });
  const BIG = row({ id: 12, name: 'Big', ascii: 'Big', country: 'MA', population: ARABIC_REQUIRED });
  const UNDER = row({ id: 13, name: 'Under', ascii: 'Under', country: 'MA', population: ARABIC_REQUIRED - 1 });
  const DEARBORN = row({ id: 4990510, name: 'Dearborn', ascii: 'Dearborn', latitude: 42.32226, longitude: -83.17631, country: 'US', admin1: 'MI', population: 95_171 });
  const LONDON = row({ id: 2643743, name: 'London', ascii: 'London', latitude: 51.50853, longitude: -0.12574, featureCode: 'PPLC', country: 'GB', admin1: 'ENG', population: 8_961_989 });
  const TEHRAN = row({ id: 112931, name: 'Tehran', country: 'IR', featureCode: 'PPLC', population: 7_153_309 });
  const SECTION = row({ id: 14, name: 'Section', country: 'SA', featureCode: 'PPLX', population: 900_000 });
  const WRONG = row({ id: 15, name: 'Wrong', ascii: 'Wrong', country: 'PS', population: 56_746 });
  const ROWS = [SMALL, BIG, UNDER, DEARBORN, LONDON, TEHRAN, SECTION, WRONG, RIYADH];
  const ARABIC = new Map<number, AltName[]>([
    [108410, [alt('الرياض', { geonameId: 108410 })]],
    [2643743, [alt('لندن', { geonameId: 2643743 })]],
    [112931, [alt('طهران', { geonameId: 112931 })]],
  ]);
  const NO_HAND: HandList = { names: {}, exclude: {}, add: {} };

  const selected = (over: Partial<Selected>): Selected => ({ id: 1, en: '', ar: null, also: '', country: 'SA', region: null, latitude: 0, longitude: 0, population: 0, ...over });

  it('lists the candidates with Arabic, most people first, coordinates in hundredths', () => {
    const { cities, missing, unused } = selectCities(ROWS, ARABIC, NO_HAND);
    expect(cities).toEqual([
      selected({ id: 2643743, en: 'London', ar: 'لندن', country: 'GB', latitude: 5151, longitude: -13, population: 8_961_989 }),
      selected({ id: 108410, en: 'Riyadh', ar: 'الرياض', country: 'SA', latitude: 2469, longitude: 4672, population: 4_205_961 }),
      selected({ id: 4990510, en: 'Dearborn', ar: null, country: 'US', region: 'MI', latitude: 4232, longitude: -8318, population: 95_171 }),
    ]);
    // Big and Wrong (50,000 and up) need a name; Small and Under (under 50,000) are left out.
    expect(missing).toEqual([WRONG, BIG]);
    expect(unused).toEqual([]);
  });

  it('takes the hand list: written and corrected names, extra words, exclusions', () => {
    const hand: HandList = {
      names: {
        12: { ar: 'بيج' },
        13: { ar: 'أندر' },
        108410: { ar: 'مدينة الرياض', also: 'Riad' },
        4990510: { en: 'Dearborn City', ar: 'ديربورن' },
      },
      exclude: { 15: 'GeoNames gives a village 56,746 people' },
      add: {},
    };
    const { cities, missing, unused } = selectCities(ROWS, ARABIC, hand);
    expect(cities.map((c) => [c.id, c.en, c.ar, c.also])).toEqual([
      [2643743, 'London', 'لندن', ''],
      [108410, 'Riyadh', 'مدينة الرياض', 'Riad'],
      [4990510, 'Dearborn City', 'ديربورن', ''],
      [12, 'Big', 'بيج', ''],
      [13, 'Under', 'أندر', ''],
    ]);
    expect(missing).toEqual([]);
    expect(unused).toEqual([]);
  });

  it('keeps a hand-written name as written (a shadda stays)', () => {
    const { cities } = selectCities([RIYADH], new Map(), { names: { 108410: { ar: 'الرّياض' } }, exclude: {}, add: {} });
    expect(cities[0]?.ar).toBe('الرّياض');
  });

  it('orders equal populations by id', () => {
    const a = row({ id: 30, country: 'US', admin1: 'NY', population: 60_000 });
    const b = row({ id: 20, country: 'US', admin1: 'NY', population: 60_000 });
    expect(selectCities([a, b], new Map(), NO_HAND).cities.map((c) => c.id)).toEqual([20, 30]);
  });

  it('reports hand entries that match no candidate', () => {
    const hand: HandList = { names: { 999: { ar: 'لا' }, 112931: { ar: 'طهران' }, 14: { ar: 'قسم' } }, exclude: { 998: 'gone', 108410: 'here' }, add: {} };
    const { cities, unused } = selectCities(ROWS, ARABIC, hand);
    expect(unused).toEqual([14, 998, 999, 112931]);
    expect(cities.map((c) => c.id)).not.toContain(108410);
  });

  it('refuses a hand-written Arabic name that is not usable', () => {
    expect(() => selectCities([RIYADH], new Map(), { names: { 108410: { ar: 'Riyadh' } }, exclude: {}, add: {} })).toThrow(/108410/);
  });

  describe('the hand list\'s additions (step 78y2): a row from outside the list, under another country', () => {
    // GeoNames files the city under a country outside the list (as Jerusalem, 281184, under IL).
    const ELSEWHERE = row({ id: 281184, name: 'Yerushalayim', ascii: 'Yerushalayim', latitude: 31.76904, longitude: 35.21633, featureCode: 'PPLA', country: 'IL', admin1: '06', population: 971_800 });
    const ADD: HandList['add'] = { 281184: { country: 'PS', ar: 'القدس', en: 'Jerusalem', also: 'Al Quds' } };
    const hand = (over: Partial<HandList> = {}): HandList => ({ names: {}, exclude: {}, add: ADD, ...over });

    it('lists the row under the new country with its names, and the row\'s point and population, in population order', () => {
      expect(isCandidate(ELSEWHERE)).toBe(false);
      const { cities, unused } = selectCities([...ROWS, ELSEWHERE], ARABIC, hand({ exclude: { 15: 'wrong' }, names: { 12: { ar: 'بيج' } } }));
      expect(cities.find((c) => c.id === 281184)).toEqual(selected({ id: 281184, en: 'Jerusalem', ar: 'القدس', also: 'Al Quds', country: 'PS', region: null, latitude: 3177, longitude: 3522, population: 971_800 }));
      expect(cities.map((c) => c.id)).toEqual([2643743, 108410, 281184, 4990510, 12]);
      expect(unused).toEqual([]);
    });

    it("leaves `also` empty when the entry has none, and ignores GeoNames' Arabic for the row", () => {
      const arabic = new Map<number, AltName[]>([[281184, [alt('أورشليم', { geonameId: 281184, preferred: true })]]]);
      const { cities } = selectCities([ELSEWHERE], arabic, hand({ add: { 281184: { country: 'PS', ar: 'القدس', en: 'Jerusalem' } } }));
      expect(cities).toEqual([selected({ id: 281184, en: 'Jerusalem', ar: 'القدس', also: '', country: 'PS', latitude: 3177, longitude: 3522, population: 971_800 })]);
    });

    it('reports an addition whose row is gone, already listed where GeoNames files it, or no candidate under the new country', () => {
      const gone = selectCities(ROWS, ARABIC, hand());
      expect(gone.unused).toEqual([281184]);
      expect(gone.cities.map((c) => c.id)).not.toContain(281184);
      // GeoNames now files it under a listed country: the usual rules list it once, with GeoNames' names.
      const filed = row({ ...ELSEWHERE, country: 'JO', name: 'Filed', ascii: 'Filed' });
      const listed = selectCities([filed], new Map([[281184, [alt('مدينة', { geonameId: 281184 })]]]), hand());
      expect(listed.unused).toEqual([281184]);
      expect(listed.cities).toEqual([selected({ id: 281184, en: 'Filed', ar: 'مدينة', country: 'JO', latitude: 3177, longitude: 3522, population: 971_800 })]);
      // Under its new country the row is too small, or a section of a city.
      for (const over of [{ population: THRESHOLDS.arab - 1 }, { featureCode: 'PPLX' }]) {
        const result = selectCities([row({ ...ELSEWHERE, ...over })], new Map(), hand());
        expect(result.unused, JSON.stringify(over)).toEqual([281184]);
        expect(result.cities, JSON.stringify(over)).toEqual([]);
      }
      // A capital under the new country's rules is listed whatever its size.
      expect(selectCities([row({ ...ELSEWHERE, featureCode: 'PPLC', population: 100 })], new Map(), hand()).cities.map((c) => c.id)).toEqual([281184]);
    });

    it('takes the new country\'s region: a US addition gets its state from the row', () => {
      const add: HandList['add'] = { 7: { country: 'US', ar: 'مدينة', en: 'Town' } };
      const { cities } = selectCities([row({ id: 7, country: 'MX', admin1: 'TX', population: 60_000 })], new Map(), hand({ add }));
      expect(cities.map((c) => [c.id, c.country, c.region])).toEqual([[7, 'US', 'TX']]);
    });

    it('refuses an addition that names, or excludes, the same row too, and an unusable Arabic name', () => {
      expect(() => selectCities([ELSEWHERE], new Map(), hand({ names: { 281184: { ar: 'القدس' } } }))).toThrow(/281184/);
      expect(() => selectCities([ELSEWHERE], new Map(), hand({ exclude: { 281184: 'twice' } }))).toThrow(/281184/);
      expect(() => selectCities([ELSEWHERE], new Map(), hand({ add: { 281184: { country: 'PS', ar: 'Jerusalem', en: 'Jerusalem' } } }))).toThrow(/281184/);
    });
  });
});

describe('encodeCities and dataModule', () => {
  const two: Selected[] = [
    { id: 108410, en: 'Riyadh', ar: 'الرياض', also: '', country: 'SA', region: null, latitude: 2469, longitude: 4672, population: 4_205_961 },
    { id: 4990510, en: "Ta'if, MI", ar: null, also: 'Dearborn Heights', country: 'US', region: 'MI', latitude: 4232, longitude: -8318, population: 95_171 },
  ];

  it('writes one string per field', () => {
    expect(encodeCities(two)).toEqual({
      ids: '108410,4990510',
      en: "Riyadh|Ta'if, MI",
      ar: 'الرياض|',
      also: '|Dearborn Heights',
      countries: 'SAUS',
      regions: '|MI',
      latitudes: '2469,4232',
      longitudes: '4672,-8318',
    });
    expect(encodeCities([])).toEqual({ ids: '', en: '', ar: '', also: '', countries: '', regions: '', latitudes: '', longitudes: '' });
  });

  it("refuses what the fields can't hold", () => {
    const one = two[0]!;
    expect(() => encodeCities([{ ...one, en: 'A|B' }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, ar: 'ا|ب' }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, also: 'a|b' }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, region: 'M|' }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, country: 'S' }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, country: 'sa' }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, latitude: 24.69 }])).toThrow(/108410/);
    expect(() => encodeCities([{ ...one, longitude: Number.NaN }])).toThrow(/108410/);
  });

  it('writes a TypeScript module with the date, the licence and the fields quoted', () => {
    const text = dataModule(encodeCities(two), '2026-11-29');
    expect(text.split('\n').slice(0, 3)).toEqual([
      "// Generated by `pnpm cities` (tools/cities/cities.ts) from GeoNames' cities15000 and alternateNamesV2 of 2026-11-29. Don't edit:",
      '// change tools/cities/src/hand.ts or select.ts and run `pnpm cities` again (RELAY step 69c1).',
      '// City names and coordinates: GeoNames (geonames.org), CC BY 4.0, filtered and changed by Lablo; provided as is (README.md).',
    ]);
    expect(text).toContain("import type { CityData } from './city-book';");
    expect(text).toContain("export const GEONAMES_DATE = '2026-11-29';");
    expect(text).toContain("  en: 'Riyadh|Ta\\'if, MI',");
    expect(text).toContain("  ar: 'الرياض|',");
    expect(text).toContain("  longitudes: '4672,-8318',");
    expect(text.endsWith('};\n')).toBe(true);
  });

  it('refuses a bad date, a backslash or a line break', () => {
    const fields = encodeCities(two);
    expect(() => dataModule(fields, '2026-1-29')).toThrow(/date/);
    expect(() => dataModule({ ...fields, en: 'a\\b' }, '2026-11-29')).toThrow(/en/);
    expect(() => dataModule({ ...fields, also: 'a\nb' }, '2026-11-29')).toThrow(/also/);
  });
});
