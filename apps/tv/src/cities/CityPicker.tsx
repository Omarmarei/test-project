import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { TextField, VirtualList, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import type { CityLanguage, CityPicker } from './city-picker';
import { CITY_FIELD, CITY_FIELD_ID, CITY_PICKER, CITY_RESULTS, cityWhere } from './city-picker';
import './city-picker.css';

/**
 * The city picker (RELAY step 69c2), painted instead of the live screen while it is on top of the
 * live navigator: the title, the field, then the cities found, one line each: the name, then
 * ", Country" (", IL, United States" where the name repeats). The name and the rest are two flex
 * items, each its own bidi paragraph, so an English name in an Arabic row needs no marks.
 */

/** The page's language for the rows (the pseudo-locale reads English). */
function languageOf(i18n: AppI18n): CityLanguage {
  return i18n.locale.language === 'ar' ? 'ar' : 'en';
}

/** The line under the field: what to type, or that the text finds no city. */
export function cityHint(i18n: AppI18n, picker: Pick<CityPicker, 'query' | 'found'>): string {
  return picker.query.value.trim() !== '' && picker.found.value.length === 0 ? i18n.t('cities.none') : i18n.t('cities.hint');
}

function rowClass(item: ItemBinding): string {
  const state = item.state === 'focused' ? ' is-focused' : item.state === 'memory' ? ' is-memory' : '';
  return `city-picker__row${state}`;
}

export function CityRow({ i18n, picker, index, item }: { i18n: AppI18n; picker: CityPicker; index: number; item: ItemBinding }) {
  const city = picker.found.value[index];
  const language = languageOf(i18n);
  const line = city === undefined ? null : picker.line(city, language);
  return (
    <div
      class={rowClass(item)}
      role="option"
      data-testid={`city-${index}`}
      data-state={item.state}
      data-id={city === undefined ? '' : city.id}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      {line !== null && (
        <span class="city-picker__name" dir="auto" translate={false}>
          {line.name}
        </span>
      )}
      {line !== null && <span class="city-picker__where">{cityWhere(line, language)}</span>}
    </div>
  );
}

interface Props {
  readonly picker: CityPicker;
  readonly i18n: AppI18n;
  readonly binding: FocusBinding;
  readonly focus: Focus;
}

export function CityPickerScreen({ picker, i18n, binding, focus }: Props) {
  const { t } = i18n;
  const screen = picker.screen.value;
  if (screen === null) return null;
  const field = useZone(binding, screen, CITY_FIELD);
  const found = picker.found.value;
  const query = picker.query.value;
  return (
    <main
      class="city-picker"
      data-testid="city-picker"
      data-ready="true"
      data-language={i18n.locale.pseudo ? 'pseudo' : i18n.locale.language}
      data-query={query}
      data-count={found.length}
      data-editing={picker.editor.editing.value ?? ''}
      data-screen={focus.screen}
      data-zone={focus.zone}
      data-index={focus.index}
      data-pointer={String(focus.pointer)}
      data-dir={focus.dir}
    >
      <header class="city-picker__header">
        <h1 class="city-picker__title">{t('cities.title')}</h1>
      </header>
      <div class="city-picker__field">
        <TextField
          id={CITY_FIELD_ID}
          label={t('cities.field')}
          value={query}
          hint={cityHint(i18n, picker)}
          onValue={(value) => picker.setQuery(value)}
          edit={picker.editor.field(CITY_FIELD_ID)}
          {...field.item(0)}
          testId="city-field"
        />
      </div>
      {found.length > 0 && (
        <VirtualList
          binding={binding}
          screen={screen}
          zone={CITY_RESULTS}
          itemSize={CITY_PICKER.rowHeight}
          gap={CITY_PICKER.rowGap}
          class="city-picker__list"
          testId="city-results"
          renderItem={(i, item) => <CityRow i18n={i18n} picker={picker} index={i} item={item} />}
        />
      )}
    </main>
  );
}
