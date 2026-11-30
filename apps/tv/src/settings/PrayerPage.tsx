import type { AsrSchool, HighLatitudeRule, Prayer, PrayerMethod, PrayerTimes } from '@lablo/core';
import type { PrayerDoc } from '@lablo/data/client';
import type { FocusBinding, ItemBinding, Screen } from '@lablo/ui';
import { useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import type { PrayerPage, PrayerPageRow } from './prayer-page';
import { PRAYER_TIME_ROWS } from './prayer-page';
import { settingsWindow } from './settings-window';

/**
 * Settings › "Prayer times" as drawn (RELAY step 69e1): "Player"'s rows (the name, the value beside
 * it, the line under it). The city's row is drawn as the settings list's rows (its name and a line,
 * no value): its name is the city's row as the picker showed it, in the page's language, so a long
 * one has the whole line. It takes the page's direction (a Latin name in an Arabic row still reads
 * from the right, its country to its left). The six times show today's time, rounded to the minute, in the TV's zone
 * (`i18n.time`); their line says how far the viewer moved it. A prayer's page says today's time and
 * the computed one above its "Move the time" row.
 */

const METHOD_TEXT: Readonly<Record<PrayerMethod, MessageKey>> = {
  ummAlQura: 'prayer.method.ummAlQura',
  mwl: 'prayer.method.mwl',
  isna: 'prayer.method.isna',
  egypt: 'prayer.method.egypt',
  karachi: 'prayer.method.karachi',
  dubai: 'prayer.method.dubai',
  kuwait: 'prayer.method.kuwait',
  qatar: 'prayer.method.qatar',
};
const SCHOOL_TEXT: Readonly<Record<AsrSchool, MessageKey>> = { shafii: 'prayer.school.shafii', hanafi: 'prayer.school.hanafi' };
const FAR_TEXT: Readonly<Record<HighLatitudeRule, MessageKey>> = { middle: 'prayer.far.middle', seventh: 'prayer.far.seventh', angle: 'prayer.far.angle' };
export const PRAYER_TEXT: Readonly<Record<Prayer, MessageKey>> = {
  fajr: 'prayer.fajr',
  sunrise: 'prayer.sunrise',
  dhuhr: 'prayer.dhuhr',
  asr: 'prayer.asr',
  maghrib: 'prayer.maghrib',
  isha: 'prayer.isha',
};

/** A time the maths can't give (no word: the same in every language). */
export const NO_TIME = '–';

const MINUTE = 60_000;

/** A time rounded to the minute (ms), as the rows show it. */
export function shownTime(ms: number): number {
  return Math.round(ms / MINUTE) * MINUTE;
}

/** A time as a row shows it: rounded to the minute, in the TV's zone; the dash for none. */
export function timeText(i18n: AppI18n, ms: number | null): string {
  return ms === null ? NO_TIME : i18n.time(new Date(shownTime(ms)));
}

function rowClass(base: string, item: ItemBinding): string {
  return item.state === 'focused' ? `${base} is-focused` : item.state === 'memory' ? `${base} is-memory` : base;
}

/** How far a prayer is moved, as its row's line says it. */
function movedText(i18n: AppI18n, minutes: number): string {
  if (minutes === 0) return i18n.t('prayer.asComputed');
  return minutes > 0 ? i18n.t('prayer.later', { n: minutes }) : i18n.t('prayer.earlier', { n: -minutes });
}

/** A row's name, its value (`null`: the city's row, which has none) and its line. */
export function prayerRowText(i18n: AppI18n, row: PrayerPageRow, doc: PrayerDoc | null, times: PrayerTimes | null): { name: string; value: string | null; hint: string } {
  const { t } = i18n;
  if (row === 'city') {
    if (doc === null) return { name: t('cities.title'), value: null, hint: t('prayer.chooseHint') };
    return { name: i18n.locale.language === 'ar' ? doc.city.label.ar : doc.city.label.en, value: null, hint: t('prayer.cityHint') };
  }
  if (doc === null) return { name: '', value: null, hint: '' };
  if (row === 'method') return { name: t('prayer.method'), value: t(METHOD_TEXT[doc.method]), hint: t('prayer.methodHint') };
  if (row === 'school') return { name: t('prayer.school'), value: t(SCHOOL_TEXT[doc.asr ?? 'shafii']), hint: t('prayer.schoolHint') };
  if (row === 'far') return { name: t('prayer.far'), value: t(FAR_TEXT[doc.highLatitude ?? 'middle']), hint: t('prayer.farHint') };
  return { name: t(PRAYER_TEXT[row]), value: timeText(i18n, times === null ? null : times[row]), hint: movedText(i18n, doc.adjust?.[row] ?? 0) };
}

/** A row's value as stored (`data-value`): the method, `shafii` or `hanafi`, the rule, a prayer's minutes; the city's id. */
function rawValue(row: PrayerPageRow, doc: PrayerDoc | null): string {
  if (doc === null) return '';
  if (row === 'city') return String(doc.city.id);
  if (row === 'method') return doc.method;
  if (row === 'school') return doc.asr ?? 'shafii';
  if (row === 'far') return doc.highLatitude ?? 'middle';
  return String(doc.adjust?.[row] ?? 0);
}

/** One row (called, not a component, so VNode tests see it). */
function prayerRow(i18n: AppI18n, row: PrayerPageRow, doc: PrayerDoc | null, times: PrayerTimes | null, binding: ItemBinding) {
  const text = prayerRowText(i18n, row, doc, times);
  const time = row === 'city' || row === 'method' || row === 'school' || row === 'far' || times === null ? undefined : shownTime(times[row]);
  if (text.value === null) {
    return (
      <div key={row} class={rowClass('settings__row', binding)} role="menuitem" data-testid={`prayer-${row}`} data-state={binding.state} data-value={rawValue(row, doc)} onMouseMove={binding.onHover} onClick={binding.onPress}>
        <span class="settings__name">{text.name}</span>
        <span class="settings__hint">{text.hint}</span>
      </div>
    );
  }
  return (
    <div
      key={row}
      class={rowClass('settings__row settings__switch', binding)}
      role="menuitem"
      data-testid={`prayer-${row}`}
      data-state={binding.state}
      data-value={rawValue(row, doc)}
      data-time={time}
      onMouseMove={binding.onHover}
      onClick={binding.onPress}
    >
      <div class="settings__top">
        <span class="settings__name">{text.name}</span>
        <span class="settings__value" data-testid={`prayer-${row}-value`}>
          {text.value}
        </span>
      </div>
      <span class="settings__hint">{text.hint}</span>
    </div>
  );
}

/** The page as drawn, hook-free: the rows in its window from `top`. */
export function PrayerTimesView({ i18n, page, item, top = 0, at }: { i18n: AppI18n; page: PrayerPage; item: (index: number) => ItemBinding; top?: number; at?: number }) {
  const { t } = i18n;
  const doc = page.settings.value;
  const rows = page.rows.value;
  const times = page.times.value;
  const { from, to, height } = settingsWindow(top, rows.length, at);
  return (
    <div class="settings__page" data-testid="prayer-times" data-count={rows.length}>
      <header class="settings__header">
        <h1 class="settings__title">{t('settings.prayer')}</h1>
      </header>
      <div class="settings__items" role="menu" data-top={from} data-count={rows.length} style={{ '--settings-row': `${height}px` }}>
        {rows.slice(from, to).map((row, n) => prayerRow(i18n, row, doc, times, item(from + n)))}
      </div>
    </div>
  );
}

/** "Move the time"'s value: not moved, or how far. */
function moveValue(i18n: AppI18n, minutes: number): string {
  if (minutes === 0) return i18n.t('prayer.moveNone');
  return minutes > 0 ? i18n.t('prayer.moveLater', { n: minutes }) : i18n.t('prayer.moveEarlier', { n: -minutes });
}

/** A prayer's page as drawn, hook-free: today's time and the computed one, then its rows. */
export function PrayerTimeView({ i18n, page, item }: { i18n: AppI18n; page: PrayerPage; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const doc = page.settings.value;
  const name = page.prayer.value;
  if (doc === null || name === null) return null;
  const times = page.times.value;
  const computed = page.computed.value;
  const minutes = doc.adjust?.[name] ?? 0;
  const binding = item(0);
  const { height } = settingsWindow(0, PRAYER_TIME_ROWS.length);
  return (
    <div class="settings__page" data-testid="prayer-time" data-prayer={name}>
      <header class="settings__header">
        <h1 class="settings__title">{t(PRAYER_TEXT[name])}</h1>
      </header>
      <p class="guides__intro" data-testid="prayer-time-intro">
        {t('prayer.intro', { time: timeText(i18n, times === null ? null : times[name]), computed: timeText(i18n, computed === null ? null : computed[name]) })}
      </p>
      <div class="settings__items" role="menu" data-count={PRAYER_TIME_ROWS.length} style={{ '--settings-row': `${height}px` }}>
        <div class={rowClass('settings__row settings__switch', binding)} role="menuitem" data-testid="prayer-move" data-state={binding.state} data-value={String(minutes)} onMouseMove={binding.onHover} onClick={binding.onPress}>
          <div class="settings__top">
            <span class="settings__name">{t('prayer.move')}</span>
            <span class="settings__value" data-testid="prayer-move-value">
              {moveValue(i18n, minutes)}
            </span>
          </div>
          <span class="settings__hint">{t('prayer.moveHint')}</span>
        </div>
      </div>
    </div>
  );
}

/** The page on its own screen (the picker's loading screen and the picker go over it). */
export function PrayerTimesPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: PrayerPage }) {
  const screen = page.screen.value;
  if (screen === null) return null;
  return <PrayerRows i18n={i18n} binding={binding} screen={screen} page={page} />;
}

function PrayerRows({ i18n, binding, screen, page }: { i18n: AppI18n; binding: FocusBinding; screen: Screen; page: PrayerPage }) {
  const zone = useZone(binding, screen, 'rows');
  return <PrayerTimesView i18n={i18n} page={page} item={(i) => zone.item(i)} top={zone.position.top} at={zone.position.index} />;
}

export function PrayerTimePage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: PrayerPage }) {
  const zone = useZone(binding, binding.nav.top, 'rows');
  return <PrayerTimeView i18n={i18n} page={page} item={(i) => zone.item(i)} />;
}
