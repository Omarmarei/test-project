// RELAY step 69c2: the city picker's state (the screen on the live navigator, the field, the rows).
import type { Intent, KeyLike, TextKey } from '@lablo/platform-api';
import type { EditableLike } from '@lablo/ui';
import { SCREEN, createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { City, Country } from './city-book';
import { createCityBook } from './city-book';
import { CITY_BODY, CITY_FIELD, CITY_FIELD_ID, CITY_JOIN, CITY_PICKER, CITY_PICKER_SCREEN, CITY_RESULTS, CITY_VISIBLE, cityWhere, createCityPicker } from './city-picker';

const city = (id: number, en: string, ar: string | null, country: string, region: string | null = null): City => ({ id, en, ar, also: '', country, region, latitude: 1, longitude: 2 });

/** In population order, as the data is. */
const CITIES: City[] = [
  city(1, 'Makkah', 'مكة المكرمة', 'SA'),
  city(2, 'Springfield', null, 'US', 'IL'),
  city(3, 'Toronto', 'تورونتو', 'CA', 'ON'),
  city(4, 'Springfield', null, 'US', 'MA'),
  city(5, 'Columbus', 'كولومبوس', 'US', 'OH'),
  city(6, 'Portland', 'بورتلاند', 'US', 'OR'),
  city(7, 'Columbus', null, 'US', 'GA'),
  city(8, 'Portland', 'بورتلاند', 'US', 'ME'),
  city(9, 'Springfield', null, 'AU'),
  city(10, 'London', 'لندن', 'GB'),
  city(11, 'London', 'لندن', 'CA', 'ON'),
];
const COUNTRIES: Record<string, Country> = {
  SA: { en: 'Saudi Arabia', ar: 'السعودية', method: 'ummAlQura' },
  US: { en: 'United States', ar: 'الولايات المتحدة', method: 'isna' },
  CA: { en: 'Canada', ar: 'كندا', method: 'isna' },
  GB: { en: 'United Kingdom', ar: 'المملكة المتحدة', method: 'mwl' },
};

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function setup(cities: readonly City[] = CITIES, country: string | null | undefined = null) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 5 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
    now: () => 0,
  });
  const input: EditableLike & { focused: number; blurred: number } = {
    focused: 0,
    blurred: 0,
    focus() {
      this.focused += 1;
    },
    blur() {
      this.blurred += 1;
    },
  };
  const find = vi.fn((id: string) => (id === CITY_FIELD_ID ? input : null));
  let listening = 0;
  const platform = {
    textKey: (event: KeyLike): TextKey | null => (event.key === 'Enter' ? 'done' : event.key === 'Escape' ? 'close' : null),
    onSoftKeyboard: () => {
      listening += 1;
      return () => {
        listening -= 1;
      };
    },
  };
  const book = createCityBook(cities, COUNTRIES);
  const picker = createCityPicker({ nav, book, platform, country, find, now: () => 10_000 });
  const answers: Array<number | null> = [];
  const answer = (found: City | null): void => {
    answers.push(found === null ? null : found.id);
  };
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await flush();
  };
  const ids = (): number[] => picker.found.value.map((c) => c.id);
  return { nav, book, picker, input, answers, answer, at, press, ids, listening: () => listening };
}

describe('the city picker’s layout numbers', () => {
  it('fits 9 rows of 72 px under the header and the field', () => {
    expect(CITY_BODY).toBe(SCREEN.height - 2 * SCREEN.safeY - 56 - 24 - 150 - 16);
    expect(CITY_VISIBLE).toBe(9);
    expect(CITY_VISIBLE * (CITY_PICKER.rowHeight + CITY_PICKER.rowGap) - CITY_PICKER.rowGap).toBeLessThanOrEqual(CITY_BODY);
    expect((CITY_VISIBLE + 1) * (CITY_PICKER.rowHeight + CITY_PICKER.rowGap) - CITY_PICKER.rowGap).toBeGreaterThan(CITY_BODY);
    expect([CITY_PICKER_SCREEN, CITY_FIELD, CITY_RESULTS, CITY_FIELD_ID]).toEqual(['city-picker', 'field', 'results', 'city-field']);
  });
});

describe('the city picker', () => {
  it('opens on the field with nothing typed, and OK there opens the keyboard', async () => {
    const t = setup();
    expect(t.picker.screen.value).toBeNull();
    t.picker.open(t.answer);
    expect(t.at()).toBe('city-picker · field 0');
    expect(t.picker.screen.value).toBe(t.nav.top);
    expect([t.picker.query.value, t.ids()]).toEqual(['', []]);
    await t.press('OK');
    expect(t.input.focused).toBe(1);
    expect(t.picker.editor.editing.value).toBe(CITY_FIELD_ID);
    expect(t.answers).toEqual([]);
  });

  it('searches the book at each change of the text, in its order, and lists the rows under the field', async () => {
    const t = setup();
    t.picker.open(t.answer);
    t.picker.setQuery('spring');
    expect(t.picker.query.value).toBe('spring');
    expect(t.ids()).toEqual([2, 4, 9]);
    expect(t.at()).toBe('city-picker · field 0');
    await t.press('DOWN');
    expect(t.at()).toBe('city-picker · results 0');
    await t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('city-picker · results 2');
    await t.press('UP', 'UP', 'UP');
    expect(t.at()).toBe('city-picker · field 0');
    t.picker.setQuery('مكة');
    expect(t.ids()).toEqual([1]);
    t.picker.setQuery('portland me');
    expect(t.ids()).toEqual([]);
    t.picker.setQuery('  ');
    expect(t.ids()).toEqual([]);
    expect(t.picker.query.value).toBe('  ');
  });

  it("lists the TV country's largest cities while nothing is typed (step 96t): DOWN and OK pick one", async () => {
    const t = setup(CITIES, 'US');
    t.picker.open(t.answer);
    expect(t.picker.query.value).toBe('');
    expect(t.ids()).toEqual([2, 4, 5, 6, 7, 8]);
    expect(t.at()).toBe('city-picker · field 0');
    await t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe('city-picker · results 2');
    await t.press('OK');
    expect(t.answers).toEqual([5]);
    // The next opening lists them again, from the field.
    t.picker.open(t.answer);
    expect(t.ids()).toEqual([2, 4, 5, 6, 7, 8]);
    expect(t.at()).toBe('city-picker · field 0');
  });

  it('gives the suggestions their place back as the text goes, and none to a text with no words', async () => {
    const t = setup(CITIES, 'CA');
    t.picker.open(t.answer);
    expect(t.ids()).toEqual([3, 11]);
    t.picker.setQuery('spring');
    expect(t.ids()).toEqual([2, 4, 9]);
    t.picker.setQuery('-');
    expect(t.ids()).toEqual([]);
    t.picker.setQuery(' ');
    expect(t.ids()).toEqual([3, 11]);
    t.picker.setQuery('');
    expect(t.ids()).toEqual([3, 11]);
    await t.press('DOWN', 'DOWN');
    expect(t.at()).toBe('city-picker · results 1');
  });

  it('suggests 8 cities at most, and none for a country not in the book or a TV that can’t say its own', () => {
    const many = Array.from({ length: 12 }, (_, i) => city(i + 1, `Town ${i}`, null, i === 0 ? 'SA' : 'US'));
    const t = setup(many, 'US');
    t.picker.open(t.answer);
    expect(t.ids()).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    for (const country of ['FR', null, undefined]) {
      const none = setup(CITIES, country);
      none.picker.open(none.answer);
      expect(none.ids()).toEqual([]);
    }
  });

  it('lists at most 50 rows', () => {
    const many: City[] = [];
    for (let i = 1; i <= 60; i += 1) many.push(city(i, `Town ${i}`, null, 'US', 'TX'));
    const t = setup(many);
    t.picker.open(t.answer);
    t.picker.setQuery('town');
    expect(t.ids()).toHaveLength(50);
    expect(t.ids()[49]).toBe(50);
    expect(t.picker.screen.value!.position(CITY_RESULTS)).toMatchObject({ index: 0, top: 0 });
    expect(t.picker.screen.value!.zone(CITY_RESULTS)).toMatchObject({ count: 50, visible: CITY_VISIBLE });
  });

  it('lists new text from the top, and takes the focus back to the field when no row is left', async () => {
    const many: City[] = [];
    for (let i = 1; i <= 30; i += 1) many.push(city(i, `Town ${i}`, null, 'US', 'TX'));
    const t = setup(many);
    t.picker.open(t.answer);
    t.picker.setQuery('town');
    await t.press('DOWN');
    for (let i = 0; i < 12; i += 1) await t.press('DOWN');
    expect(t.at()).toBe('city-picker · results 12');
    expect(t.picker.screen.value!.position(CITY_RESULTS).top).toBeGreaterThan(0);
    // (The pointer can change the text with the focus in the list.)
    t.picker.setQuery('town 1');
    expect(t.ids()).toEqual([1, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(t.at()).toBe('city-picker · results 0');
    expect(t.picker.screen.value!.position(CITY_RESULTS).top).toBe(0);
    await t.press('DOWN');
    t.picker.setQuery('zzz');
    expect(t.ids()).toEqual([]);
    expect(t.at()).toBe('city-picker · field 0');
  });

  it('answers the city OK picks, once, and closes', async () => {
    const t = setup();
    t.picker.open(t.answer);
    t.picker.setQuery('springfield');
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.answers).toEqual([4]);
    expect(t.picker.screen.value).toBeNull();
    expect(t.nav.top.id).toBe('live');
    await t.press('OK');
    expect(t.answers).toEqual([4]);
  });

  it('goes back from the rows to the field, and from the field closes with no city', async () => {
    const t = setup();
    t.picker.open(t.answer);
    t.picker.setQuery('toronto');
    await t.press('DOWN', 'BACK');
    expect(t.at()).toBe('city-picker · field 0');
    expect(t.answers).toEqual([]);
    await t.press('BACK');
    expect(t.answers).toEqual([null]);
    expect(t.picker.screen.value).toBeNull();
    expect(t.nav.top.id).toBe('live');
  });

  it('opens again with nothing typed', async () => {
    const t = setup();
    t.picker.open(t.answer);
    t.picker.setQuery('makkah');
    await t.press('DOWN', 'OK');
    t.picker.open(t.answer);
    expect([t.picker.query.value, t.ids()]).toEqual(['', []]);
    expect(t.at()).toBe('city-picker · field 0');
    t.picker.setQuery('mak');
    await t.press('DOWN', 'OK');
    expect(t.answers).toEqual([1, 1]);
  });

  it('answers an earlier caller with no city when another opens it, and the later one with the pick', async () => {
    const t = setup();
    const first: Array<number | null> = [];
    t.picker.open((found) => first.push(found === null ? null : found.id));
    t.picker.setQuery('toronto');
    t.picker.open(t.answer);
    expect(first).toEqual([null]);
    expect(t.at()).toBe('city-picker · field 0');
    expect(t.picker.query.value).toBe('toronto');
    await t.press('DOWN', 'OK');
    expect(first).toEqual([null]);
    expect(t.answers).toEqual([3]);
    // One screen only: the pick closed it onto the live screen.
    expect(t.nav.top.id).toBe('live');
  });

  it('searches nothing once closed', async () => {
    const t = setup();
    t.picker.open(t.answer);
    await t.press('BACK');
    t.picker.setQuery('makkah');
    expect(t.picker.query.value).toBe('makkah');
    expect(t.ids()).toEqual([]);
  });

  it('stops listening to the keyboard, and its binding stops following the editor, when disposed', async () => {
    const t = setup();
    expect(t.listening()).toBe(1);
    t.picker.open(t.answer);
    t.picker.dispose();
    expect(t.listening()).toBe(0);
    // (The editor itself still gives the input focus: only what the page draws stops following.)
    await t.press('OK');
    expect(t.input.focused).toBe(1);
    expect(t.picker.editor.editing.value).toBeNull();
  });
});

describe('a row’s words', () => {
  it('names the city and its country in the language, the English name where there is no Arabic one', () => {
    const t = setup();
    expect(t.picker.line(CITIES[0]!, 'en')).toEqual({ name: 'Makkah', region: null, country: 'Saudi Arabia' });
    expect(t.picker.line(CITIES[0]!, 'ar')).toEqual({ name: 'مكة المكرمة', region: null, country: 'السعودية' });
    expect(t.picker.line(CITIES[2]!, 'en')).toEqual({ name: 'Toronto', region: null, country: 'Canada' });
    expect(t.picker.line(CITIES[1]!, 'ar')).toMatchObject({ name: 'Springfield', country: 'الولايات المتحدة' });
  });

  it('adds the state or province only where the name repeats in its country, in that language', () => {
    const t = setup();
    const regions = (language: 'en' | 'ar'): Array<string | null> => CITIES.map((c) => t.picker.line(c, language).region);
    // Springfield (US x2), Columbus (US x2 in English), Portland (US x2); the Australian Springfield and each London are alone in their countries.
    expect(regions('en')).toEqual([null, 'IL', null, 'MA', 'OH', 'OR', 'GA', 'ME', null, null, null]);
    // In Arabic one Columbus has an Arabic name and the other shows its English one: no repeat.
    expect(regions('ar')).toEqual([null, 'IL', null, 'MA', null, 'OR', null, 'ME', null, null, null]);
  });

  it('shows the code of a country missing from the table', () => {
    const t = setup();
    expect(t.picker.line(CITIES[8]!, 'en').country).toBe('AU');
    expect(t.picker.line(CITIES[8]!, 'ar').country).toBe('AU');
  });

  it('writes the part after the name with the language’s comma', () => {
    expect(CITY_JOIN).toEqual({ en: ', ', ar: '، ' });
    expect(cityWhere({ name: 'Springfield', region: 'IL', country: 'United States' }, 'en')).toBe(', IL, United States');
    expect(cityWhere({ name: 'Makkah', region: null, country: 'Saudi Arabia' }, 'en')).toBe(', Saudi Arabia');
    expect(cityWhere({ name: 'Springfield', region: 'IL', country: 'الولايات المتحدة' }, 'ar')).toBe('، IL، الولايات المتحدة');
    expect(cityWhere({ name: 'مكة المكرمة', region: null, country: 'السعودية' }, 'ar')).toBe('، السعودية');
  });
});

describe('a pick for the prayer settings (step 69e1)', () => {
  it('gives the city as the profile keeps it: its row in each language, its country and place, and the country’s method', () => {
    const t = setup();
    expect(t.picker.choice(CITIES[0]!)).toEqual({
      city: { id: 1, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' }, country: 'SA', latitude: 1, longitude: 2 },
      method: 'ummAlQura',
    });
    // The state where the name repeats; the English name where there is no Arabic one.
    expect(t.picker.choice(CITIES[1]!)).toEqual({
      city: { id: 2, label: { en: 'Springfield, IL, United States', ar: 'Springfield، IL، الولايات المتحدة' }, country: 'US', latitude: 1, longitude: 2 },
      method: 'isna',
    });
    expect(t.picker.choice(CITIES[9]!).method).toBe('mwl');
  });

  it('gives the Muslim World League’s method for a country missing from the table', () => {
    const t = setup();
    expect(t.picker.choice(CITIES[8]!)).toEqual({ city: { id: 9, label: { en: 'Springfield, AU', ar: 'Springfield، AU' }, country: 'AU', latitude: 1, longitude: 2 }, method: 'mwl' });
  });
});
