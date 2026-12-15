import type { AsrSchool, HighLatitudeRule, HijriAdjust, HijriDate, Prayer, PrayerMethod, PrayerTimes } from '@lablo/core';
import type { HijriDoc, PrayerAlert, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS, PRAYER_ALERT_DEFAULT } from '@lablo/data/client';
import type { ComponentChildren } from 'preact';
import type { FocusBinding, ItemBinding, Screen } from '@lablo/ui';
import { Button, Dialog, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import { hijriText } from '../prayer/hijri-date';
import type { PrayerAlertChoice, PrayerPage, PrayerRow, PrayerTimeRow } from './prayer-page';
import { REMOVE_NO, REMOVE_YES, alertOfAll, isPrayer, prayerValueEnds, timeValueEnds } from './prayer-page';
import { settingsWindow } from './settings-window';
import { steppedValue } from './stepped-value';

/**
 * Settings › "Prayer times" as drawn (RELAY step 69e1): "Player"'s rows (the name, the value beside
 * it, the line under it). The city's row is drawn as the settings list's rows (its name and a line,
 * no value): its name is the city's row as the picker showed it, in the page's language, so a long
 * one has the whole line. It takes the page's direction (a Latin name in an Arabic row still reads
 * from the right, its country to its left). The six times show today's time, rounded to the minute, in the TV's zone
 * (`i18n.time`); their line says how far the viewer moved it, and its alert (step 69e2a). A prayer's
 * page says today's time and the computed one above its "Move the time" row, then "Alert" and, for a
 * pause or a mute, "For" (not on Sunrise). The Hijri date's two rows (step 69f2) end the page, and
 * show before a city is chosen too: "Hijri date" On or Off with today's date on its line (the adjust
 * applied), and its adjust.
 *
 * Step 69h: the prayer feature's switch first ("Prayer times" On or Off, its line saying what Off
 * does, or that nothing shows), alone while off; with a city, "Ramadan countdown" On or Off and
 * "Remove the city" (drawn as the city's row: a name and a line, no value) end the page. The
 * removal's question is drawn over the page ("Remove" as the danger button, then "Cancel").
 *
 * Step 96t (ux-pass G5): "Alert for all prayers" above the times, each time's line ending with its
 * alert ("Alert: Off" for none), and "Calculation" below them, drawn as the city's row: its line
 * says the method and Asr; its page says the five times above the rows that decide them.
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

const ALERT_TEXT: Readonly<Record<PrayerAlertChoice | 'mixed', MessageKey>> = { off: 'prayer.alert.off', notice: 'prayer.alert.notice', pause: 'prayer.alert.pause', mute: 'prayer.alert.mute', mixed: 'prayer.alert.mixed' };
/** The adjust's words: a day behind, as Umm al-Qura's table (no change, step 96t), a day ahead. */
const ADJUST_TEXT: Readonly<Record<HijriAdjust, MessageKey>> = { [-1]: 'prayer.hijriAdjust.behind', 0: 'prayer.hijriAdjust.none', 1: 'prayer.hijriAdjust.ahead' };
const ALERT_HINT: Readonly<Record<PrayerAlertChoice, MessageKey>> = { off: 'prayer.alertHint.off', notice: 'prayer.alertHint.notice', pause: 'prayer.alertHint.pause', mute: 'prayer.alertHint.mute' };

/** Between a prayer's move and its alert on its row's line (no word: the same in every language). */
export const ALERT_JOIN = ' · ';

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

/** A pause's or a mute's length: "10 minutes". */
function lengthText(i18n: AppI18n, alert: PrayerAlert): string {
  return i18n.t('playerSettings.sleepFor', { n: alert.minutes ?? PRAYER_ALERT_DEFAULT });
}

/** A prayer's alert as its row's line ends: "Alert: Off" (step 96t), "Notice", "Pause 10 minutes". */
function alertLine(i18n: AppI18n, alert: PrayerAlert | undefined): string {
  if (alert === undefined) return i18n.t('prayer.alertOff');
  const kind = i18n.t(ALERT_TEXT[alert.kind]);
  return alert.kind === 'notice' ? kind : `${kind} ${lengthText(i18n, alert)}`;
}

/**
 * A row's name, its value (`null`: the city's row, "Calculation" and the removal, which have none) and its line;
 * the Hijri date's rows (step 69f2) from `hijri` and today's date `date`, with or without a city;
 * the switch (step 69h) from `enabled`.
 */
export function prayerRowText(
  i18n: AppI18n,
  row: PrayerRow,
  doc: PrayerDoc | null,
  times: PrayerTimes | null,
  hijri: HijriDoc,
  date: HijriDate | null,
  enabled = true,
): { name: string; value: string | null; hint: string } {
  const { t } = i18n;
  if (row === 'enabled') return { name: t('prayer.enabled'), value: t(enabled ? 'prayer.enabled.on' : 'prayer.enabled.off'), hint: t(!enabled ? 'prayer.enabledHint.off' : doc === null ? 'prayer.enabledHint.noCity' : 'prayer.enabledHint.on') };
  if (row === 'hijri') return { name: t('prayer.hijri'), value: t(hijri.show === true ? 'prayer.hijri.on' : 'prayer.hijri.off'), hint: t('prayer.hijriHint', { date: date === null ? NO_TIME : hijriText(i18n, date) }) };
  if (row === 'hijriAdjust') return { name: t('prayer.hijriAdjust'), value: t(ADJUST_TEXT[hijri.adjust ?? 0]), hint: t('prayer.hijriAdjustHint') };
  if (row === 'city') {
    if (doc === null) return { name: t('cities.title'), value: null, hint: t('prayer.chooseHint') };
    return { name: i18n.locale.language === 'ar' ? doc.city.label.ar : doc.city.label.en, value: null, hint: t('prayer.cityHint') };
  }
  if (doc === null) return { name: '', value: null, hint: '' };
  if (row === 'alertAll') return { name: t('prayer.alertAll'), value: t(ALERT_TEXT[alertOfAll(doc)]), hint: t('prayer.alertAllHint') };
  if (row === 'calc') return { name: t('prayer.calc'), value: null, hint: t('prayer.calcHint', { method: t(METHOD_TEXT[doc.method]), school: t(SCHOOL_TEXT[doc.asr ?? 'shafii']) }) };
  if (row === 'method') return { name: t('prayer.method'), value: t(METHOD_TEXT[doc.method]), hint: t('prayer.methodHint') };
  if (row === 'school') return { name: t('prayer.school'), value: t(SCHOOL_TEXT[doc.asr ?? 'shafii']), hint: t('prayer.schoolHint') };
  if (row === 'far') return { name: t('prayer.far'), value: t(FAR_TEXT[doc.highLatitude ?? 'middle']), hint: t('prayer.farHint') };
  if (row === 'countdown') return { name: t('prayer.countdown'), value: t(doc.countdown === false ? 'prayer.countdown.off' : 'prayer.countdown.on'), hint: t('prayer.countdownHint') };
  if (row === 'remove') return { name: t('prayer.remove'), value: null, hint: t('prayer.removeHint') };
  const moved = movedText(i18n, doc.adjust?.[row] ?? 0);
  return { name: t(PRAYER_TEXT[row]), value: timeText(i18n, times === null ? null : times[row]), hint: row === 'sunrise' ? moved : `${moved}${ALERT_JOIN}${alertLine(i18n, doc.alerts?.[row])}` };
}

/**
 * A row's value as stored (`data-value`): the method, `shafii` or `hanafi`, the rule, a prayer's
 * minutes; the city's id; the Hijri date `on` or `off`, its adjust (step 69f2); the switch and the
 * countdown `on` or `off`, nothing for the removal (step 69h) nor "Calculation"; every prayer's
 * alert or `mixed` (step 96t).
 */
function rawValue(row: PrayerRow, doc: PrayerDoc | null, hijri: HijriDoc, enabled: boolean): string {
  if (row === 'enabled') return enabled ? 'on' : 'off';
  if (row === 'hijri') return hijri.show === true ? 'on' : 'off';
  if (row === 'hijriAdjust') return String(hijri.adjust ?? 0);
  if (doc === null) return '';
  if (row === 'city') return String(doc.city.id);
  if (row === 'alertAll') return alertOfAll(doc);
  if (row === 'method') return doc.method;
  if (row === 'school') return doc.asr ?? 'shafii';
  if (row === 'far') return doc.highLatitude ?? 'middle';
  if (row === 'countdown') return doc.countdown === false ? 'off' : 'on';
  if (row === 'remove' || row === 'calc') return '';
  return String(doc.adjust?.[row] ?? 0);
}

/** One row (called, not a component, so VNode tests see it). */
function prayerRow(i18n: AppI18n, row: PrayerRow, doc: PrayerDoc | null, times: PrayerTimes | null, hijri: HijriDoc, date: HijriDate | null, enabled: boolean, binding: ItemBinding) {
  const text = prayerRowText(i18n, row, doc, times, hijri, date, enabled);
  const raw = rawValue(row, doc, hijri, enabled);
  const time = !isPrayer(row) || times === null ? undefined : shownTime(times[row]);
  if (text.value === null) {
    return (
      <div key={row} class={rowClass('settings__row', binding)} role="menuitem" data-testid={`prayer-${row}`} data-state={binding.state} data-value={raw} onMouseMove={binding.onHover} onClick={binding.onPress}>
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
      data-value={raw}
      data-time={time}
      onMouseMove={binding.onHover}
      onClick={binding.onPress}
    >
      <div class="settings__top">
        <span class="settings__name">{text.name}</span>
        {steppedValue(text.value, `prayer-${row}-value`, prayerValueEnds(row, doc, hijri, enabled), binding)}
      </div>
      <span class="settings__hint">{text.hint}</span>
    </div>
  );
}

/** The page as drawn, hook-free: the rows in its window from `top`; the removal's question over it (step 69h). */
export function PrayerTimesView({
  i18n,
  page,
  item,
  top = 0,
  at,
  dialog = null,
}: {
  i18n: AppI18n;
  page: PrayerPage;
  item: (index: number) => ItemBinding;
  top?: number;
  at?: number;
  dialog?: ComponentChildren;
}) {
  const { t } = i18n;
  const doc = page.settings.value;
  const enabled = page.enabled.value;
  const rows = page.rows.value;
  const times = page.times.value;
  const hijri = page.hijri.value;
  const date = page.hijriDate.value;
  const { from, to, height } = settingsWindow(top, rows.length, at);
  return (
    <div class="settings__page" data-testid="prayer-times" data-count={rows.length}>
      <header class="settings__header">
        <h1 class="settings__title">{t('settings.prayer')}</h1>
      </header>
      <div class="settings__items" role="menu" data-top={from} data-count={rows.length} style={{ '--settings-row': `${height}px` }}>
        {rows.slice(from, to).map((row, n) => prayerRow(i18n, row, doc, times, hijri, date, enabled, item(from + n)))}
      </div>
      {dialog}
    </div>
  );
}

/**
 * "Calculation" as drawn, hook-free (step 96t): the five prayers' times today in one line, so a
 * change shows what it does to them, then the rows that decide them.
 */
export function PrayerCalcView({ i18n, page, item }: { i18n: AppI18n; page: PrayerPage; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const doc = page.settings.value;
  if (doc === null) return null;
  const times = page.times.value;
  const rows = page.calcRows.value;
  const { height } = settingsWindow(0, rows.length);
  return (
    <div class="settings__page" data-testid="prayer-calc-page" data-count={rows.length}>
      <header class="settings__header">
        <h1 class="settings__title">{t('prayer.calc')}</h1>
      </header>
      <p class="guides__intro" data-testid="prayer-calc-times">
        {ALERTED_PRAYERS.map((name) => `${t(PRAYER_TEXT[name])} ${timeText(i18n, times === null ? null : times[name])}`).join(ALERT_JOIN)}
      </p>
      <div class="settings__items" role="menu" data-count={rows.length} style={{ '--settings-row': `${height}px` }}>
        {rows.map((row, i) => prayerRow(i18n, row, doc, times, page.hijri.value, page.hijriDate.value, page.enabled.value, item(i)))}
      </div>
    </div>
  );
}

/** "Remove the city"'s question as drawn, hook-free (step 69h): "Remove" first, then "Cancel" (focused first). */
export function PrayerRemoveView({ i18n, item }: { i18n: AppI18n; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={t('prayer.removeTitle')} message={t('prayer.removeBody')} testId="prayer-remove-ask">
      <Button label={t('prayer.removeYes')} variant="danger" {...item(REMOVE_YES)} testId="prayer-remove-yes" />
      <Button label={t('action.cancel')} {...item(REMOVE_NO)} testId="prayer-remove-no" />
    </Dialog>
  );
}

function PrayerRemove({ i18n, binding }: { i18n: AppI18n; binding: FocusBinding }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <PrayerRemoveView i18n={i18n} item={(index) => zone.item(index)} />;
}

/** "Move the time"'s value: not moved, or how far. */
function moveValue(i18n: AppI18n, minutes: number): string {
  if (minutes === 0) return i18n.t('prayer.moveNone');
  return minutes > 0 ? i18n.t('prayer.moveLater', { n: minutes }) : i18n.t('prayer.moveEarlier', { n: -minutes });
}

/** A prayer's page's row: its name, its value and its line (called, not a component, so VNode tests see it). */
function timeRow(i18n: AppI18n, row: PrayerTimeRow, minutes: number, alert: PrayerAlert | undefined, binding: ItemBinding) {
  const { t } = i18n;
  const kind: PrayerAlertChoice = alert?.kind ?? 'off';
  const text =
    row === 'move'
      ? { name: t('prayer.move'), value: moveValue(i18n, minutes), hint: t('prayer.moveHint'), raw: String(minutes) }
      : row === 'alert'
        ? { name: t('prayer.alert'), value: t(ALERT_TEXT[kind]), hint: t(ALERT_HINT[kind], { n: PRAYER_ALERT_DEFAULT }), raw: kind }
        : { name: t('prayer.for'), value: alert === undefined ? '' : lengthText(i18n, alert), hint: t(kind === 'mute' ? 'prayer.forHint.mute' : 'prayer.forHint.pause'), raw: String(alert?.minutes ?? PRAYER_ALERT_DEFAULT) };
  return (
    <div key={row} class={rowClass('settings__row settings__switch', binding)} role="menuitem" data-testid={`prayer-${row}`} data-state={binding.state} data-value={text.raw} onMouseMove={binding.onHover} onClick={binding.onPress}>
      <div class="settings__top">
        <span class="settings__name">{text.name}</span>
        {steppedValue(text.value, `prayer-${row}-value`, timeValueEnds(row, minutes, alert), binding)}
      </div>
      <span class="settings__hint">{text.hint}</span>
    </div>
  );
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
  const alert = name === 'sunrise' ? undefined : doc.alerts?.[name];
  const rows = page.timeRows.value;
  const { height } = settingsWindow(0, rows.length);
  return (
    <div class="settings__page" data-testid="prayer-time" data-prayer={name}>
      <header class="settings__header">
        <h1 class="settings__title">{t(PRAYER_TEXT[name])}</h1>
      </header>
      <p class="guides__intro" data-testid="prayer-time-intro">
        {t('prayer.intro', { time: timeText(i18n, times === null ? null : times[name]), computed: timeText(i18n, computed === null ? null : computed[name]) })}
      </p>
      <div class="settings__items" role="menu" data-count={rows.length} style={{ '--settings-row': `${height}px` }}>
        {rows.map((row, i) => timeRow(i18n, row, minutes, alert, item(i)))}
      </div>
    </div>
  );
}

/**
 * The page on its own screen (the picker's loading screen and the picker go over it); `asking`:
 * the removal's question is on top (step 69h).
 */
export function PrayerTimesPage({ i18n, binding, page, asking = false }: { i18n: AppI18n; binding: FocusBinding; page: PrayerPage; asking?: boolean }) {
  const screen = page.screen.value;
  if (screen === null) return null;
  return <PrayerRows i18n={i18n} binding={binding} screen={screen} page={page} asking={asking} />;
}

function PrayerRows({ i18n, binding, screen, page, asking }: { i18n: AppI18n; binding: FocusBinding; screen: Screen; page: PrayerPage; asking: boolean }) {
  const zone = useZone(binding, screen, 'rows');
  const dialog = asking ? <PrayerRemove i18n={i18n} binding={binding} /> : null;
  return <PrayerTimesView i18n={i18n} page={page} item={(i) => zone.item(i)} top={zone.position.top} at={zone.position.index} dialog={dialog} />;
}

export function PrayerCalcPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: PrayerPage }) {
  const zone = useZone(binding, binding.nav.top, 'rows');
  return <PrayerCalcView i18n={i18n} page={page} item={(i) => zone.item(i)} />;
}

export function PrayerTimePage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: PrayerPage }) {
  const zone = useZone(binding, binding.nav.top, 'rows');
  return <PrayerTimeView i18n={i18n} page={page} item={(i) => zone.item(i)} />;
}
