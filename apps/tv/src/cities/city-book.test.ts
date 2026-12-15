// RELAY step 69c1: the city book's parsing, folding and search, on small hand-made data (the
// committed data file has its own tests in cities.test.ts).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { City, CityData, Country } from './city-book';
import { CITY_SEARCH_LIMIT, CITY_TOP, createCityBook, foldText, parseCities, textWords } from './city-book';

const DATA: CityData = {
  ids: '108410,291074,104515',
  en: 'Riyadh|Ras Al Khaimah|Makkah',
  ar: 'الرياض||مكة المكرمة',
  also: '||Mecca',
  countries: 'SAAESA',
  regions: '||',
  latitudes: '2469,2579,2143',
  longitudes: '4672,5594,3983',
};

const city = (id: number, en: string, ar: string | null, extra: Partial<City> = {}): City => ({
  id,
  en,
  ar,
  also: '',
  country: 'SA',
  region: null,
  latitude: 0,
  longitude: 0,
  ...extra,
});

const COUNTRIES: Readonly<Record<string, Country>> = {
  SA: { en: 'Saudi Arabia', ar: 'السعودية', method: 'ummAlQura' },
  US: { en: 'United States', ar: 'الولايات المتحدة', method: 'isna' },
};

describe('parseCities', () => {
  it('reads one city a row from the fields', () => {
    expect(parseCities(DATA)).toEqual([
      { id: 108410, en: 'Riyadh', ar: 'الرياض', also: '', country: 'SA', region: null, latitude: 24.69, longitude: 46.72 },
      { id: 291074, en: 'Ras Al Khaimah', ar: null, also: '', country: 'AE', region: null, latitude: 25.79, longitude: 55.94 },
      { id: 104515, en: 'Makkah', ar: 'مكة المكرمة', also: 'Mecca', country: 'SA', region: null, latitude: 21.43, longitude: 39.83 },
    ]);
  });

  it('reads regions, and negative and small coordinates', () => {
    const data: CityData = {
      ids: '4990510,2643743,1',
      en: 'Dearborn|London|Null Island',
      ar: '|لندن|',
      also: '||',
      countries: 'USGBXX',
      regions: 'MI||',
      latitudes: '4232,5151,-5',
      longitudes: '-8318,-13,0',
    };
    expect(parseCities(data)).toEqual([
      { id: 4990510, en: 'Dearborn', ar: null, also: '', country: 'US', region: 'MI', latitude: 42.32, longitude: -83.18 },
      { id: 2643743, en: 'London', ar: 'لندن', also: '', country: 'GB', region: null, latitude: 51.51, longitude: -0.13 },
      { id: 1, en: 'Null Island', ar: null, also: '', country: 'XX', region: null, latitude: -0.05, longitude: 0 },
    ]);
  });

  it('reads no rows from empty fields', () => {
    expect(parseCities({ ids: '', en: '', ar: '', also: '', countries: '', regions: '', latitudes: '', longitudes: '' })).toEqual([]);
  });

  it('refuses fields that disagree on the count', () => {
    const fields: ReadonlyArray<[keyof CityData, string]> = [
      ['ids', '108410,291074'],
      ['en', 'Riyadh|Ras Al Khaimah|Makkah|Jeddah'],
      ['ar', 'الرياض|'],
      ['also', '|'],
      ['countries', 'SAAE'],
      ['countries', 'SAAESAS'],
      ['regions', '|||'],
      ['latitudes', '2469,2579'],
      ['longitudes', '4672,5594,3983,1'],
    ];
    for (const [field, value] of fields) expect(() => parseCities({ ...DATA, [field]: value }), `${field}: ${value}`).toThrow(/count/);
    // No ids: every other field must be empty too.
    expect(() => parseCities({ ...DATA, ids: '' })).toThrow(/count/);
    expect(() => parseCities({ ids: '', en: 'Riyadh', ar: '', also: '', countries: '', regions: '', latitudes: '', longitudes: '' })).toThrow(/count/);
  });

  it('refuses a bad id or coordinate', () => {
    const bad: ReadonlyArray<[keyof CityData, string]> = [
      ['ids', '108410,x,104515'],
      ['ids', '108410,0,104515'],
      ['ids', '108410,-5,104515'],
      ['ids', '108410,1.5,104515'],
      ['ids', '108410,,104515'],
      ['ids', '108410,1e3,104515'],
      ['ids', '108410,0x1f,104515'],
      ['ids', '108410,99999999999999999999,104515'],
      ['latitudes', '2469,25a9,2143'],
      ['latitudes', '2469,,2143'],
      ['latitudes', '2469,9001,2143'],
      ['latitudes', '2469,-9001,2143'],
      ['latitudes', '2469,25.5,2143'],
      ['longitudes', '4672,18001,3983'],
      ['longitudes', '4672,-18001,3983'],
      ['longitudes', '4672, ,3983'],
    ];
    for (const [field, value] of bad) expect(() => parseCities({ ...DATA, [field]: value }), `${field}: ${value}`).toThrow(/city 2/);
  });

  it('takes the coordinates at their ends', () => {
    const cities = parseCities({ ...DATA, latitudes: '9000,-9000,0', longitudes: '18000,-18000,0' });
    expect(cities.map((c) => [c.latitude, c.longitude])).toEqual([
      [90, 180],
      [-90, -180],
      [0, 0],
    ]);
  });
});

describe('foldText', () => {
  it('drops case and accents, and spells out letters with no decomposition', () => {
    expect(foldText('Düsseldorf')).toBe('dusseldorf');
    expect(foldText('ŁÓDŹ')).toBe('lodz');
    expect(foldText('İstanbul')).toBe('istanbul');
    expect(foldText('Montréal')).toBe('montreal');
    expect(foldText('Straße')).toBe('strasse');
    expect(foldText('Ærøskøbing')).toBe('aeroskobing');
    expect(foldText('Œuf Đakovo Þórshöfn Ðað Dıyarbakır Ħamrun')).toBe('oeuf dakovo thorshofn dad diyarbakir hamrun');
  });

  it('drops apostrophes inside a word', () => {
    expect(foldText('Ta’if')).toBe('taif');
    expect(foldText("Ha'il")).toBe('hail');
    expect(foldText('‘Anah ʻAqrah ʼIbri `Izra')).toBe('anah aqrah ibri izra');
  });

  it('folds Arabic letter forms, tashkeel and tatweel', () => {
    expect(foldText('أَبُوظَبْيٌ')).toBe('ابوظبي');
    expect(foldText('إربد')).toBe('اربد');
    expect(foldText('آسفي')).toBe('اسفي');
    expect(foldText('رأس ٱلخيمة')).toBe('راس الخيمه');
    expect(foldText('مكّة')).toBe('مكه');
    expect(foldText('المنيا مستشفى')).toBe('المنيا مستشفي');
    expect(foldText('الريـــاض')).toBe('الرياض');
    expect(foldText('مؤتة الطائف')).toBe('موته الطايف');
    expect(foldText('دهک یزد')).toBe('دهك يزد');
    expect(foldText('عُمان')).toBe('عمان');
    // NFKD splits hamza and madda off: every mark up to U+065F goes.
    expect(foldText('\u0627\u0653\u0627\u0654\u0627\u0655\u0627\u065f')).toBe('اااا');
    expect(foldText('\u0670')).toBe('');
  });

  it('reads Arabic-Indic digits as Western ones', () => {
    expect(foldText('٦ أكتوبر ۱۰')).toBe('6 اكتوبر 10');
  });
});

describe('textWords', () => {
  it('splits at spaces, hyphens, dashes and stops', () => {
    expect(textWords('Ras al-Khaimah')).toEqual(['ras', 'al', 'khaimah']);
    expect(textWords("St. John's")).toEqual(['st', 'johns']);
    expect(textWords('Winston–Salem (NC)')).toEqual(['winston', 'salem', 'nc']);
    expect(textWords('  Riyadh,Jeddah  ')).toEqual(['riyadh', 'jeddah']);
    expect(textWords('مدينة ٦ أكتوبر، الجيزة')).toEqual(['مدينه', '6', 'اكتوبر', 'الجيزه']);
  });

  it('gives no words for nothing but spaces and stops', () => {
    expect(textWords('')).toEqual([]);
    expect(textWords('  - . ،  ')).toEqual([]);
  });

  it('gives words of letters and digits only, for any text', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (text) => {
        for (const word of textWords(text)) expect(word).not.toMatch(/[\s\-.,'’‘`|()،]/u);
      }),
    );
  });
});

describe('createCityBook', () => {
  const RIYADH = city(108410, 'Riyadh', 'الرياض');
  const RAK = city(291074, 'Ras Al Khaimah', 'رأس الخيمة', { country: 'AE' });
  const MAKKAH = city(104515, 'Makkah', 'مكة المكرمة', { also: 'Mecca' });
  const AL_AIN = city(292913, 'Al Ain City', 'العين', { country: 'AE' });
  const ABU_DHABI = city(292968, 'Abu Dhabi', 'أبوظبي', { country: 'AE', also: 'أبو ظبي' });
  const DEARBORN = city(4990510, 'Dearborn', null, { country: 'US', region: 'MI' });
  const ROWS = [RIYADH, RAK, MAKKAH, AL_AIN, ABU_DHABI, DEARBORN];
  const book = createCityBook(ROWS, COUNTRIES);

  it('keeps the cities in their order', () => {
    expect(book.cities).toEqual(ROWS);
  });

  it('finds a city by the start of a word of its English name, in any case', () => {
    expect(book.search('riy')).toEqual([RIYADH]);
    expect(book.search('RIYADH')).toEqual([RIYADH]);
    expect(book.search('khai')).toEqual([RAK]);
    expect(book.search('dear')).toEqual([DEARBORN]);
  });

  it('needs the start of a word, not its middle or more than the word', () => {
    expect(book.search('yadh')).toEqual([]);
    expect(book.search('haimah')).toEqual([]);
    expect(book.search('riyadhs')).toEqual([]);
  });

  it('needs every word typed, in any order', () => {
    expect(book.search('ras khai')).toEqual([RAK]);
    expect(book.search('khaimah ras')).toEqual([RAK]);
    expect(book.search('ras riyadh')).toEqual([]);
    expect(book.search('al ain')).toEqual([AL_AIN]);
  });

  it('finds Arabic names, folded, and an «ال» word without it', () => {
    expect(book.search('الرياض')).toEqual([RIYADH]);
    expect(book.search('الري')).toEqual([RIYADH]);
    expect(book.search('رياض')).toEqual([RIYADH]);
    expect(book.search('ياض')).toEqual([]);
    expect(book.search('رأس الخيمة')).toEqual([RAK]);
    expect(book.search('راس خيمه')).toEqual([RAK]);
    expect(book.search('مكه')).toEqual([MAKKAH]);
    expect(book.search('مكرمه')).toEqual([MAKKAH]);
    expect(book.search('عين')).toEqual([AL_AIN]);
    expect(book.search('ال')).toEqual([RIYADH, RAK, MAKKAH, AL_AIN]);
  });

  it("finds a city by its extra search words, and by its Arabic name's own spelling", () => {
    expect(book.search('mecca')).toEqual([MAKKAH]);
    expect(book.search('أبو ظبي')).toEqual([ABU_DHABI]);
    expect(book.search('ابوظ')).toEqual([ABU_DHABI]);
    expect(book.search('abu dh')).toEqual([ABU_DHABI]);
  });

  it('keeps the rows order and stops at the limit', () => {
    expect(book.search('a')).toEqual([RAK, AL_AIN, ABU_DHABI]);
    expect(book.search('a', 2)).toEqual([RAK, AL_AIN]);
    expect(book.search('a', 0)).toEqual([]);
    const towns = Array.from({ length: CITY_SEARCH_LIMIT + 10 }, (_, i) => city(i + 1, `Town ${i + 1}`, null));
    const many = createCityBook(towns, COUNTRIES);
    expect(CITY_SEARCH_LIMIT).toBe(50);
    expect(many.search('town')).toEqual(towns.slice(0, 50));
    expect(many.search('town', 100)).toEqual(towns);
    expect(many.search('town 6')).toEqual([towns[5], ...towns.slice(59, 60)]);
  });

  it('finds nothing for no words', () => {
    expect(book.search('')).toEqual([]);
    expect(book.search('   ')).toEqual([]);
    expect(book.search(' - ')).toEqual([]);
  });

  it('takes «ال» off the start of a word only', () => {
    const mountains = city(7, 'Jibal', 'جبال');
    expect(createCityBook([mountains], COUNTRIES).search('ال')).toEqual([]);
    expect(createCityBook([mountains], COUNTRIES).search('جب')).toEqual([mountains]);
  });

  it("gives a country's largest cities in the rows' order, at most the limit, its code in either case (step 96t)", () => {
    expect(CITY_TOP).toBe(8);
    expect(book.top('AE', 8)).toEqual([RAK, AL_AIN, ABU_DHABI]);
    expect(book.top('AE', 2)).toEqual([RAK, AL_AIN]);
    expect(book.top('sa', 8)).toEqual([RIYADH, MAKKAH]);
    expect(book.top('ZZ', 8)).toEqual([]);
    expect(book.top('', 8)).toEqual([]);
  });

  it('gives a city by its id', () => {
    expect(book.byId(291074)).toBe(RAK);
    expect(book.byId(4990510)).toBe(DEARBORN);
    expect(book.byId(1)).toBeNull();
  });

  it("gives a country of the list, and nothing else (not the table's own keys)", () => {
    expect(book.country('SA')).toEqual(COUNTRIES.SA);
    expect(book.country('US')?.method).toBe('isna');
    expect(book.country('ZZ')).toBeNull();
    expect(book.country('constructor')).toBeNull();
    expect(book.country('toString')).toBeNull();
    expect(book.country('__proto__')).toBeNull();
  });

  it('answers any text with rows of the book, in order, within the limit', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), fc.integer({ min: 0, max: 10 }), (text, limit) => {
        const found = book.search(text, limit);
        expect(found.length).toBeLessThanOrEqual(limit);
        const at = found.map((c) => ROWS.indexOf(c));
        expect(at.every((i) => i >= 0)).toBe(true);
        expect(at).toEqual([...at].sort((a, b) => a - b));
      }),
    );
  });
});
