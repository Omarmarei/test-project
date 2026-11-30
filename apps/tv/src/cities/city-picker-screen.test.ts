// RELAY step 69c2: the city picker as drawn, called as functions over a real picker (their
// components are not expanded). The e2e draws the real list in English and Arabic.
import type { VNode } from 'preact';
import type { Focus, ItemBinding } from '@lablo/ui';
import { bindFocus, createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { City, Country } from './city-book';
import { createCityBook } from './city-book';
import { CITY_PICKER, createCityPicker } from './city-picker';
import { CityPickerScreen, CityRow, cityHint } from './CityPicker';

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const byClass = (root: unknown, cls: string): VNode[] => walk(root).filter((v) => String((v.props as Props).class ?? '').split(' ').indexOf(cls) !== -1);
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => (v.props as Props)['data-testid'] === id || (v.props as Props).testId === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};
const propsOf = (node: VNode | undefined): Props => (node === undefined ? {} : (node.props as Props));

const city = (id: number, en: string, ar: string | null, country: string, region: string | null = null): City => ({ id, en, ar, also: '', country, region, latitude: 1, longitude: 2 });
const CITIES: City[] = [city(1, 'Makkah', 'مكة المكرمة', 'SA'), city(2, 'Springfield', null, 'US', 'IL'), city(3, 'Springfield', null, 'US', 'MA'), city(4, 'Toronto', 'تورونتو', 'CA', 'ON')];
const COUNTRIES: Record<string, Country> = {
  SA: { en: 'Saudi Arabia', ar: 'السعودية', method: 'ummAlQura' },
  US: { en: 'United States', ar: 'الولايات المتحدة', method: 'isna' },
  CA: { en: 'Canada', ar: 'كندا', method: 'isna' },
};

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const item = (state: ItemBinding['state']): ItemBinding => ({ state, onHover: () => undefined, onPress: () => undefined });

function draw() {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'header', axis: 'horizontal', count: 5 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const picker = createCityPicker({ nav, book: createCityBook(CITIES, COUNTRIES), platform: { textKey: () => null, onSoftKeyboard: () => () => undefined } });
  picker.open(() => undefined);
  const binding = bindFocus(nav);
  const focus = (): Focus => nav.snapshot();
  return { nav, picker, page: (i18n = en) => CityPickerScreen({ picker, i18n, binding, focus: focus() }) };
}

describe('the city picker as drawn (step 69c2)', () => {
  it('draws nothing once closed', () => {
    const t = draw();
    t.nav.handle('BACK');
    expect(t.page()).toBeNull();
  });

  it('opens with the title, the field and its hint, and no list', () => {
    const t = draw();
    const page = t.page();
    expect(propsOf(page!)).toMatchObject({ 'data-testid': 'city-picker', 'data-query': '', 'data-count': 0, 'data-editing': '', 'data-screen': 'city-picker', 'data-zone': 'field', 'data-index': 0, 'data-language': 'en' });
    expect(textOf(byClass(page, 'city-picker__title'))).toBe('Choose your city');
    const [field] = byTestId(page, 'city-field');
    expect(propsOf(field)).toMatchObject({ id: 'city-field', label: 'City', value: '', hint: 'Type the start of the name, in English or Arabic' });
    expect(byTestId(page, 'city-results')).toHaveLength(0);
  });

  it('lists the rows under the field once the text finds cities, and passes the field’s text to the search', () => {
    const t = draw();
    const [field] = byTestId(t.page(), 'city-field');
    (propsOf(field).onValue as (value: string) => void)('spring');
    const page = t.page();
    expect(propsOf(page!)).toMatchObject({ 'data-query': 'spring', 'data-count': 2 });
    expect(propsOf(byTestId(page, 'city-field')[0])).toMatchObject({ value: 'spring', hint: 'Type the start of the name, in English or Arabic' });
    const [list] = byTestId(page, 'city-results');
    expect(propsOf(list)).toMatchObject({ zone: 'results', itemSize: CITY_PICKER.rowHeight, gap: CITY_PICKER.rowGap });
    const drawn = (propsOf(list).renderItem as (i: number, binding: ItemBinding) => VNode)(1, item('focused'));
    // (A component's node: called to draw it.)
    const row = (drawn.type as (props: unknown) => VNode)(drawn.props);
    expect(textOf(row)).toBe('Springfield, MA, United States');
  });

  it('says so when the text finds no city', () => {
    const t = draw();
    t.picker.setQuery('zzz');
    expect(propsOf(byTestId(t.page(), 'city-field')[0]).hint).toBe('No city in the list starts like this.');
    expect(byTestId(t.page(), 'city-results')).toHaveLength(0);
    t.picker.setQuery('   ');
    expect(propsOf(byTestId(t.page(), 'city-field')[0]).hint).toBe('Type the start of the name, in English or Arabic');
  });

  it('draws the page in Arabic', () => {
    const t = draw();
    const page = t.page(ar);
    expect(propsOf(page!)['data-language']).toBe('ar');
    expect(textOf(byClass(page, 'city-picker__title'))).toBe('اختر مدينتك');
    expect(propsOf(byTestId(page, 'city-field')[0])).toMatchObject({ label: 'المدينة', hint: 'اكتب بداية الاسم بالعربية أو الإنجليزية' });
    t.picker.setQuery('qqq');
    expect(cityHint(ar, t.picker)).toBe('لا توجد في القائمة مدينة تبدأ هكذا.');
  });
});

describe('a city’s row', () => {
  it('draws the name as data, then the country, with the row’s state and the city’s id', () => {
    const t = draw();
    t.picker.setQuery('makkah');
    const row = CityRow({ i18n: en, picker: t.picker, index: 0, item: item('focused') }) as VNode;
    expect(propsOf(row)).toMatchObject({ class: 'city-picker__row is-focused', role: 'option', 'data-testid': 'city-0', 'data-state': 'focused', 'data-id': 1 });
    const [name] = byClass(row, 'city-picker__name');
    expect(propsOf(name)).toMatchObject({ dir: 'auto', translate: false });
    expect(textOf(name)).toBe('Makkah');
    expect(textOf(byClass(row, 'city-picker__where'))).toBe(', Saudi Arabia');
    expect(propsOf(CityRow({ i18n: en, picker: t.picker, index: 0, item: item('memory') }) as VNode).class).toBe('city-picker__row is-memory');
    expect(propsOf(CityRow({ i18n: en, picker: t.picker, index: 0, item: item('idle') }) as VNode).class).toBe('city-picker__row');
  });

  it('draws Arabic rows with the Arabic names, an English name where a city has none, and the state where the name repeats', () => {
    const t = draw();
    t.picker.setQuery('makkah');
    expect(textOf(CityRow({ i18n: ar, picker: t.picker, index: 0, item: item('idle') }))).toBe('مكة المكرمة، السعودية');
    t.picker.setQuery('springfield');
    const row = CityRow({ i18n: ar, picker: t.picker, index: 0, item: item('idle') });
    expect(textOf(byClass(row, 'city-picker__name'))).toBe('Springfield');
    expect(textOf(byClass(row, 'city-picker__where'))).toBe('، IL، الولايات المتحدة');
    t.picker.setQuery('toronto');
    expect(textOf(CityRow({ i18n: ar, picker: t.picker, index: 0, item: item('idle') }))).toBe('تورونتو، كندا');
  });

  it('draws an empty row past the last city', () => {
    const t = draw();
    t.picker.setQuery('makkah');
    const row = CityRow({ i18n: en, picker: t.picker, index: 5, item: item('idle') }) as VNode;
    expect(propsOf(row)).toMatchObject({ 'data-testid': 'city-5', 'data-id': '' });
    expect(textOf(row)).toBe('');
  });
});
