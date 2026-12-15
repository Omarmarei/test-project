import { signal } from '@preact/signals';
import type { VNode } from 'preact';
import type { HijriDate, Prayer, PrayerTimes } from '@lablo/core';
import type { HijriDoc, PrayerDoc } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { PrayerCalcRow, PrayerPage, PrayerPageRow, PrayerRow } from './prayer-page';
import { CALC_ROWS, NO_CITY_ROWS, OFF_ROWS, PRAYER_ROWS, calcRowsOf, prayerTimeRows } from './prayer-page';
import { NO_TIME, PrayerCalcView, PrayerRemoveView, PrayerTimeView, PrayerTimesView, prayerRowText, shownTime, timeText } from './PrayerPage';
import { Button, Dialog } from '@lablo/ui';

/**
 * Settings › "Prayer times" as drawn (RELAY step 69e1): the city's row as the picker showed it in
 * the page's language, the settings' values, today's times rounded to the minute, the lines under
 * them, and a prayer's page, in English and Arabic.
 */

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
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => (v.props as Props)['data-testid'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};
const propsOf = (node: VNode | undefined): Props => (node === undefined ? {} : (node.props as Props));

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined };
const focused: ItemBinding = { state: 'focused', onHover: () => undefined, onPress: () => undefined };

const MAKKAH: PrayerDoc = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
};

/** A city north of the 48th parallel: "Calculation" has the far-north rule. */
const OSLO: PrayerDoc = {
  city: { id: 3143244, label: { en: 'Oslo, Norway', ar: 'أوسلو، النرويج' }, country: 'NO', latitude: 59.91, longitude: 10.75 },
  method: 'mwl',
};

const at = (h: number, m: number, s = 0): number => new Date(2026, 10, 30, h, m, s).getTime();
const TIMES: PrayerTimes = { fajr: at(5, 12, 29), sunrise: at(6, 31, 31), dhuhr: at(11, 58), asr: at(15, 5), maghrib: at(17, 25), isha: at(18, 55) };
const COMPUTED: PrayerTimes = { ...TIMES, isha: at(18, 52) };

/** 20 Jumada al-Akhirah 1448: the table's date of 30 November 2026. */
const TODAY: HijriDate = { year: 1448, month: 6, day: 20 };

function page(doc: PrayerDoc | null, times: PrayerTimes | null = TIMES, prayer: Prayer | null = null, hijri: HijriDoc = {}, hijriDate: HijriDate | null = TODAY, enabled = true): PrayerPage {
  return {
    settings: signal(doc),
    hijri: signal(hijri),
    enabled: signal(enabled),
    hijriDate: signal(hijriDate),
    rows: signal(!enabled ? OFF_ROWS : doc === null ? NO_CITY_ROWS : PRAYER_ROWS),
    day: signal({ year: 2026, month: 11, day: 30 }),
    times: signal(times),
    computed: signal(times === null ? null : COMPUTED),
    prayer: signal(prayer),
    timeRows: signal(prayer === null ? ['move'] : prayerTimeRows(prayer, prayer === 'sunrise' ? undefined : doc?.alerts?.[prayer])),
    calcRows: signal(calcRowsOf(doc)),
    screen: signal(null),
    open: () => undefined,
    dispose: () => undefined,
  };
}

describe('the times as shown', () => {
  it('rounds to the minute and shows the dash for none', () => {
    expect(shownTime(at(5, 12, 29))).toBe(at(5, 12));
    expect(shownTime(at(5, 12, 30))).toBe(at(5, 13));
    expect(timeText(en, at(5, 12, 31))).toBe('5:13 AM');
    expect(timeText(en, null)).toBe(NO_TIME);
    expect(NO_TIME).toBe('–');
  });
});

describe('prayerRowText (RELAY step 69e1)', () => {
  const text = (i18n: typeof en, row: PrayerRow, doc: PrayerDoc | null, times: PrayerTimes | null = TIMES, hijri: HijriDoc = {}, date: HijriDate | null = TODAY) =>
    prayerRowText(i18n, row, doc, times, hijri, date);

  it('asks for a city while none is chosen', () => {
    expect(text(en, 'city', null)).toEqual({ name: 'Choose your city', value: null, hint: 'Lablo computes the prayer times for the city you choose' });
    expect(text(ar, 'city', null)).toEqual({ name: 'اختر مدينتك', value: null, hint: 'يحسب لابلو مواقيت الصلاة للمدينة التي تختارها' });
    // (No other row shows then.)
    expect(text(en, 'method', null)).toEqual({ name: '', value: null, hint: '' });
  });

  it("names the city as the picker showed it, in the page's language", () => {
    expect(text(en, 'city', MAKKAH)).toEqual({ name: 'Makkah, Saudi Arabia', value: null, hint: "Today's times are computed for this city. OK to change it" });
    expect(text(ar, 'city', MAKKAH).name).toBe('مكة، السعودية');
    expect(text(appI18n('en-XA', { isolate: false }), 'city', MAKKAH).name).toBe('Makkah, Saudi Arabia');
  });

  it('shows the method, Asr and the far-north rule in words', () => {
    expect(text(en, 'method', MAKKAH)).toEqual({ name: 'Calculation method', value: 'Umm al-Qura', hint: "Chosen with your city's country. Follow your local mosque" });
    expect(text(ar, 'method', { ...MAKKAH, method: 'isna' }).value).toBe('أمريكا الشمالية');
    const methods: Array<[PrayerDoc['method'], string]> = [
      ['mwl', 'Muslim World League'],
      ['isna', 'North America'],
      ['egypt', 'Egypt'],
      ['karachi', 'Karachi'],
      ['dubai', 'Dubai'],
      ['kuwait', 'Kuwait'],
      ['qatar', 'Qatar'],
    ];
    for (const [method, words] of methods) expect(text(en, 'method', { ...MAKKAH, method }).value).toBe(words);
    expect(text(en, 'school', MAKKAH)).toEqual({ name: 'Asr calculation', value: 'Standard', hint: "Standard: Shafi'i, Maliki and Hanbali. Asr is later for Hanafi" });
    expect(text(en, 'school', { ...MAKKAH, asr: 'hanafi' }).value).toBe('Hanafi');
    expect(text(ar, 'school', MAKKAH).value).toBe('الجمهور');
    expect(text(en, 'far', MAKKAH)).toEqual({ name: 'Far north', value: 'Middle of the night', hint: 'Sets Fajr and Isha where twilight lasts all night in summer' });
    expect(text(en, 'far', { ...MAKKAH, highLatitude: 'seventh' }).value).toBe('A seventh of the night');
    expect(text(en, 'far', { ...MAKKAH, highLatitude: 'angle' }).value).toBe('Twilight angle');
    expect(text(ar, 'far', { ...MAKKAH, highLatitude: 'angle' }).value).toBe('زاوية الشفق');
  });

  it("shows each prayer's time today, and how far it is moved", () => {
    expect(text(en, 'fajr', MAKKAH)).toEqual({ name: 'Fajr', value: '5:12 AM', hint: 'As computed for today · Alert: Off' });
    // Sunrise is no prayer: it has no alert to say.
    expect(text(en, 'sunrise', MAKKAH)).toEqual({ name: 'Sunrise', value: '6:32 AM', hint: 'As computed for today' });
    expect(text(en, 'maghrib', MAKKAH).name).toBe('Maghrib');
    const moved = { ...MAKKAH, adjust: { isha: 3, dhuhr: -1 } };
    expect(text(en, 'isha', moved).hint).toBe('3 min later than computed · Alert: Off');
    expect(text(en, 'dhuhr', moved).hint).toBe('1 min earlier than computed · Alert: Off');
    expect(text(ar, 'isha', moved)).toEqual({ name: 'العشاء', value: ar.time(new Date(at(18, 55))), hint: 'بعد الوقت المحسوب بـ3 دقائق · التنبيه: متوقف' });
    expect(text(ar, 'dhuhr', moved).hint).toBe('قبل الوقت المحسوب بدقيقة · التنبيه: متوقف');
    expect(text(en, 'asr', MAKKAH, null).value).toBe(NO_TIME);
  });

  it('adds a prayer’s alert to its line (step 69e2a): a notice, or a pause or a mute with its length', () => {
    const alerts = { ...MAKKAH, adjust: { dhuhr: 2 }, alerts: { fajr: { kind: 'notice' as const }, dhuhr: { kind: 'pause' as const }, isha: { kind: 'mute' as const, minutes: 30 } } };
    expect(text(en, 'fajr', alerts).hint).toBe('As computed for today · Notice');
    expect(text(en, 'dhuhr', alerts).hint).toBe('2 min later than computed · Pause 10 minutes');
    expect(text(en, 'isha', alerts).hint).toBe('As computed for today · Mute 30 minutes');
    expect(text(en, 'asr', alerts).hint).toBe('As computed for today · Alert: Off');
    expect(text(ar, 'isha', alerts).hint).toBe(`${ar.t('prayer.asComputed')} · ${ar.t('prayer.alert.mute')} ${ar.t('playerSettings.sleepFor', { n: 30 })}`);
    expect(text(ar, 'fajr', alerts).hint).toBe(`${ar.t('prayer.asComputed')} · ${ar.t('prayer.alert.notice')}`);
  });

  it('says every prayer’s alert on one row (step 96t): the one they share, or that they differ', () => {
    const each = (kind: 'notice' | 'pause' | 'mute') => ({ ...MAKKAH, alerts: { fajr: { kind }, dhuhr: { kind }, asr: { kind }, maghrib: { kind }, isha: { kind } } });
    expect(text(en, 'alertAll', MAKKAH)).toEqual({ name: 'Alert for all prayers', value: 'Off', hint: 'Sets all five at once. Open a prayer to set it alone' });
    expect([each('notice'), each('pause'), each('mute')].map((doc) => text(en, 'alertAll', doc).value)).toEqual(['Notice', 'Pause', 'Mute']);
    expect(text(en, 'alertAll', { ...MAKKAH, alerts: { isha: { kind: 'notice' } } }).value).toBe('Mixed');
    expect(text(ar, 'alertAll', { ...MAKKAH, alerts: { isha: { kind: 'notice' } } })).toEqual({ name: 'التنبيه لكل الصلوات', value: 'متنوع', hint: 'يضبط الصلوات الخمس معًا. افتح صلاةً لضبطها وحدها' });
  });

  it('says the method and Asr on "Calculation"’s line, with no value (step 96t)', () => {
    expect(text(en, 'calc', MAKKAH)).toEqual({ name: 'Calculation', value: null, hint: 'Method: Umm al-Qura. Asr: Standard' });
    expect(text(en, 'calc', { ...MAKKAH, method: 'mwl', asr: 'hanafi' }).hint).toBe('Method: Muslim World League. Asr: Hanafi');
    expect(text(ar, 'calc', MAKKAH)).toEqual({ name: 'الحساب', value: null, hint: 'الطريقة: أم القرى. العصر: الجمهور' });
  });

  it("shows the Hijri date's rows with or without a city (step 69f2): on or off with today's date, and the adjust", () => {
    for (const doc of [null, MAKKAH]) {
      expect(text(en, 'hijri', doc)).toEqual({ name: 'Hijri date', value: 'Off', hint: 'Today 20 Jumada al-Akhirah 1448. Shown beside the clock when on' });
      expect(text(en, 'hijri', doc, TIMES, { show: true }).value).toBe('On');
      expect(text(en, 'hijriAdjust', doc)).toEqual({ name: 'Adjust the Hijri date', value: 'No change', hint: 'If your country starts the month a day before or after Umm al-Qura' });
    }
    expect(text(en, 'hijriAdjust', null, null, { adjust: -1 }).value).toBe('1 day behind');
    expect(text(en, 'hijriAdjust', null, null, { show: true, adjust: 1 }).value).toBe('1 day ahead');
    expect(text(ar, 'hijri', null)).toEqual({ name: 'التاريخ الهجري', value: 'متوقف', hint: 'اليوم 20 جمادى الآخرة 1448. يظهر بجانب الساعة عند تفعيله' });
    expect(text(ar, 'hijri', null, null, { show: true }).value).toBe('مفعّل');
    expect(text(ar, 'hijriAdjust', null)).toEqual({ name: 'تعديل التاريخ الهجري', value: 'دون تغيير', hint: 'إن كان بلدك يبدأ الشهر قبل أم القرى أو بعدها بيوم' });
    expect(text(ar, 'hijriAdjust', null, null, { adjust: -1 }).value).toBe('متأخر يومًا');
    expect(text(ar, 'hijriAdjust', null, null, { adjust: 1 }).value).toBe('متقدم يومًا');
    // A date outside the table (a TV whose clock isn't set yet): the dash.
    expect(text(en, 'hijri', null, null, {}, null).hint).toBe(`Today ${NO_TIME}. Shown beside the clock when on`);
  });
});

describe('PrayerTimesView', () => {
  it('draws the city’s row and the Hijri date’s two while no city is chosen, the city’s with no value', () => {
    const view = PrayerTimesView({ i18n: en, page: page(null, null), item: () => idle });
    expect(propsOf(byTestId(view, 'prayer-times')[0])['data-count']).toBe(4);
    expect(propsOf(byTestId(view, 'prayer-hijri')[0])).toMatchObject({ 'data-value': 'off', class: 'settings__row settings__switch' });
    expect(propsOf(byTestId(view, 'prayer-hijri')[0])['data-time']).toBeUndefined();
    expect(textOf(byTestId(view, 'prayer-hijri-value')[0])).toBe('Off');
    expect(propsOf(byTestId(view, 'prayer-hijriAdjust')[0])['data-value']).toBe('0');
    expect(textOf(byTestId(view, 'prayer-hijriAdjust-value')[0])).toBe('No change');
    const row = byTestId(view, 'prayer-city')[0];
    expect(textOf(row)).toBe('Choose your cityLablo computes the prayer times for the city you choose');
    expect(propsOf(row)['data-value']).toBe('');
    expect(byTestId(view, 'prayer-city-value')).toEqual([]);
  });

  it('draws the rows in view, each with its value and the time in `data-time`, rounded', () => {
    const view = PrayerTimesView({ i18n: en, page: page({ ...MAKKAH, adjust: { fajr: 2 } }), item: (i) => (i === 2 ? focused : idle) });
    expect(propsOf(byTestId(view, 'prayer-times')[0])['data-count']).toBe(14);
    expect(propsOf(byTestId(view, 'prayer-city')[0])['data-value']).toBe('104515');
    expect(propsOf(byTestId(view, 'prayer-alertAll')[0])).toMatchObject({ 'data-value': 'off', 'data-state': 'focused', class: 'settings__row settings__switch is-focused' });
    expect(textOf(byTestId(view, 'prayer-alertAll-value')[0])).toBe('Off');
    expect(propsOf(byTestId(view, 'prayer-fajr')[0])).toMatchObject({ 'data-value': '2', 'data-time': at(5, 12) });
    expect(propsOf(byTestId(view, 'prayer-sunrise')[0])['data-time']).toBe(at(6, 32));
    expect(propsOf(byTestId(view, 'prayer-alertAll')[0])['data-time']).toBeUndefined();
    // Seven in view from the top: Asr's is the last.
    expect(byTestId(view, 'prayer-asr')).toHaveLength(1);
    expect(byTestId(view, 'prayer-maghrib')).toEqual([]);
  });

  it('draws the rows from the window’s top', () => {
    const view = PrayerTimesView({ i18n: ar, page: page({ ...MAKKAH, alerts: { fajr: { kind: 'mute' } } }), item: () => idle, top: 2, at: 8 });
    expect(byTestId(view, 'prayer-city')).toEqual([]);
    expect(propsOf(byTestId(view, 'prayer-alertAll')[0])['data-value']).toBe('mixed');
    expect(textOf(byTestId(view, 'prayer-alertAll-value')[0])).toBe('متنوع');
    expect(textOf(byTestId(view, 'prayer-isha-value')[0])).toBe(ar.time(new Date(at(18, 55))));
    expect(byTestId(view, 'prayer-calc')).toEqual([]);
  });

  it('draws "Calculation" after the times as a row with no value (step 96t)', () => {
    const view = PrayerTimesView({ i18n: en, page: page(OSLO), item: (i) => (i === 9 ? focused : idle), top: 3, at: 9 });
    const row = byTestId(view, 'prayer-calc')[0];
    expect(propsOf(row)).toMatchObject({ 'data-value': '', 'data-state': 'focused', class: 'settings__row is-focused' });
    expect(textOf(row)).toBe('CalculationMethod: Muslim World League. Asr: Standard');
    expect(byTestId(view, 'prayer-calc-value')).toEqual([]);
  });

  it('draws the Hijri date’s rows at the page’s end (step 69f2), with their stored values', () => {
    const view = PrayerTimesView({ i18n: ar, page: page(MAKKAH, TIMES, null, { show: true, adjust: -1 }, { year: 1448, month: 9, day: 14 }), item: () => idle, top: 5, at: 11 });
    expect(propsOf(byTestId(view, 'prayer-hijri')[0])['data-value']).toBe('on');
    expect(textOf(byTestId(view, 'prayer-hijri')[0])).toContain('14 رمضان 1448');
    expect(propsOf(byTestId(view, 'prayer-hijriAdjust')[0])['data-value']).toBe('-1');
    expect(textOf(byTestId(view, 'prayer-hijriAdjust-value')[0])).toBe('متأخر يومًا');
    expect(propsOf(byTestId(view, 'prayer-hijriAdjust')[0])['data-time']).toBeUndefined();
  });

  it('draws no time while the maths give none', () => {
    const view = PrayerTimesView({ i18n: en, page: page(MAKKAH, null), item: () => idle, top: 2, at: 8 });
    expect(textOf(byTestId(view, 'prayer-isha-value')[0])).toBe(NO_TIME);
    expect(propsOf(byTestId(view, 'prayer-isha')[0])['data-time']).toBeUndefined();
  });
});

describe('PrayerCalcView (RELAY step 96t, ux-pass G5)', () => {
  it("says the five prayers' times today, without Sunrise, above the method and Asr", () => {
    const view = PrayerCalcView({ i18n: en, page: page({ ...MAKKAH, asr: 'hanafi' }), item: (i) => (i === 1 ? focused : idle) });
    expect(propsOf(byTestId(view, 'prayer-calc-page')[0])['data-count']).toBe(2);
    expect(textOf(walk(view).find((v) => v.type === 'h1'))).toBe('Calculation');
    expect(textOf(byTestId(view, 'prayer-calc-times')[0])).toBe('Fajr 5:12 AM · Dhuhr 11:58 AM · Asr 3:05 PM · Maghrib 5:25 PM · Isha 6:55 PM');
    expect(propsOf(byTestId(view, 'prayer-method')[0])).toMatchObject({ 'data-value': 'ummAlQura', 'data-state': 'idle', class: 'settings__row settings__switch' });
    expect(propsOf(byTestId(view, 'prayer-method')[0])['data-time']).toBeUndefined();
    expect(textOf(byTestId(view, 'prayer-method-value')[0])).toBe('Umm al-Qura');
    expect(propsOf(byTestId(view, 'prayer-school')[0])).toMatchObject({ 'data-value': 'hanafi', 'data-state': 'focused' });
    expect(byTestId(view, 'prayer-far')).toEqual([]);
  });

  it('has the far-north rule for a city that far, and says the times in Arabic', () => {
    const view = PrayerCalcView({ i18n: ar, page: page({ ...OSLO, highLatitude: 'seventh' }), item: () => idle });
    expect(propsOf(byTestId(view, 'prayer-calc-page')[0])['data-count']).toBe(3);
    expect(propsOf(byTestId(view, 'prayer-far')[0])['data-value']).toBe('seventh');
    expect(textOf(byTestId(view, 'prayer-calc-times')[0])).toContain(`الفجر ${ar.time(new Date(at(5, 12)))} · الظهر `);
    expect(propsOf(byTestId(PrayerCalcView({ i18n: en, page: page(OSLO), item: () => idle }), 'prayer-far')[0])['data-value']).toBe('middle');
  });

  it('draws the dash for times the maths give none, and nothing without a city', () => {
    expect(textOf(byTestId(PrayerCalcView({ i18n: en, page: page(MAKKAH, null), item: () => idle }), 'prayer-calc-times')[0])).toContain(`Fajr ${NO_TIME} · Dhuhr ${NO_TIME}`);
    expect(PrayerCalcView({ i18n: en, page: page(null, null), item: () => idle })).toBeNull();
  });
});

describe('PrayerTimeView', () => {
  it("says today's time and the computed one, then the move", () => {
    const view = PrayerTimeView({ i18n: en, page: page({ ...MAKKAH, adjust: { isha: 3 } }, TIMES, 'isha'), item: () => focused });
    expect(propsOf(byTestId(view, 'prayer-time')[0])['data-prayer']).toBe('isha');
    expect(textOf(view)).toContain('Isha');
    expect(textOf(byTestId(view, 'prayer-time-intro')[0])).toBe('Today 6:55 PM, computed 6:52 PM. Match it to your local mosque.');
    expect(propsOf(byTestId(view, 'prayer-move')[0])).toMatchObject({ 'data-value': '3', 'data-state': 'focused' });
    expect(textOf(byTestId(view, 'prayer-move-value')[0])).toBe('3 min later');
  });

  it('says the move in each direction and in Arabic', () => {
    const later = (doc: PrayerDoc, i18n = en): string => textOf(byTestId(PrayerTimeView({ i18n, page: page(doc, TIMES, 'fajr'), item: () => idle }), 'prayer-move-value')[0]);
    expect(later(MAKKAH)).toBe('Not moved');
    expect(later({ ...MAKKAH, adjust: { fajr: -1 } })).toBe('1 min earlier');
    expect(later({ ...MAKKAH, adjust: { fajr: 2 } }, ar)).toBe('بعده بدقيقتين');
    expect(later({ ...MAKKAH, adjust: { fajr: -11 } }, ar)).toBe('قبله بـ11 دقيقة');
    expect(later(MAKKAH, ar)).toBe('دون تحريك');
  });

  it('draws the dash for a time the maths give none', () => {
    const view = PrayerTimeView({ i18n: en, page: page(MAKKAH, null, 'fajr'), item: () => idle });
    expect(textOf(byTestId(view, 'prayer-time-intro')[0])).toBe(`Today ${NO_TIME}, computed ${NO_TIME}. Match it to your local mosque.`);
  });

  it('draws the alert’s row after the move (step 69e2a), Off by default, with its line', () => {
    const view = PrayerTimeView({ i18n: en, page: page(MAKKAH, TIMES, 'isha'), item: (i) => (i === 1 ? focused : idle) });
    expect(propsOf(walk(view).find((v) => (v.props as Props)['role'] === 'menu'))['data-count']).toBe(2);
    expect(propsOf(byTestId(view, 'prayer-alert')[0])).toMatchObject({ 'data-value': 'off', 'data-state': 'focused' });
    expect(textOf(byTestId(view, 'prayer-alert')[0])).toBe("AlertOffNo alert at this prayer's time");
    expect(byTestId(view, 'prayer-for')).toEqual([]);
  });

  it('says each alert, and draws "For" with its length for a pause or a mute', () => {
    const draw = (alert: NonNullable<PrayerDoc['alerts']>['isha'], i18n = en) => PrayerTimeView({ i18n, page: page({ ...MAKKAH, alerts: { isha: alert! } }, TIMES, 'isha'), item: () => idle });
    const notice = draw({ kind: 'notice' });
    expect(textOf(byTestId(notice, 'prayer-alert')[0])).toBe("AlertNoticeA card at the prayer's time, for 10 minutes");
    expect(byTestId(notice, 'prayer-for')).toEqual([]);
    const pause = draw({ kind: 'pause' });
    expect(propsOf(walk(pause).find((v) => (v.props as Props)['role'] === 'menu'))['data-count']).toBe(3);
    expect(propsOf(byTestId(pause, 'prayer-alert')[0])['data-value']).toBe('pause');
    expect(textOf(byTestId(pause, 'prayer-alert')[0])).toBe("AlertPausePlayback pauses at the prayer's time, then plays on");
    expect(propsOf(byTestId(pause, 'prayer-for')[0])['data-value']).toBe('10');
    expect(textOf(byTestId(pause, 'prayer-for')[0])).toBe('For10 minutesHow long playback stays paused');
    const mute = draw({ kind: 'mute', minutes: 5 });
    expect(textOf(byTestId(mute, 'prayer-alert')[0])).toBe("AlertMuteThe sound goes off at the prayer's time, then comes back");
    expect(propsOf(byTestId(mute, 'prayer-for')[0])['data-value']).toBe('5');
    expect(textOf(byTestId(mute, 'prayer-for-value')[0])).toBe('5 minutes');
    expect(textOf(byTestId(mute, 'prayer-for')[0])).toContain('How long the sound stays off');
    const arabic = draw({ kind: 'mute', minutes: 15 }, ar);
    expect(textOf(byTestId(arabic, 'prayer-alert-value')[0])).toBe(ar.t('prayer.alert.mute'));
    expect(textOf(byTestId(arabic, 'prayer-for-value')[0])).toBe(ar.t('playerSettings.sleepFor', { n: 15 }));
  });

  it('draws no alert for Sunrise', () => {
    const view = PrayerTimeView({ i18n: en, page: page(MAKKAH, TIMES, 'sunrise'), item: () => idle });
    expect(byTestId(view, 'prayer-alert')).toEqual([]);
    expect(byTestId(view, 'prayer-move')).toHaveLength(1);
  });

  it('draws nothing without settings or a prayer', () => {
    expect(PrayerTimeView({ i18n: en, page: page(null, null, 'fajr'), item: () => idle })).toBeNull();
    expect(PrayerTimeView({ i18n: en, page: page(MAKKAH, TIMES, null), item: () => idle })).toBeNull();
  });
});

describe('the switch, the countdown and the removal as drawn (RELAY step 69h)', () => {
  const text = (i18n: typeof en, row: PrayerPageRow, doc: PrayerDoc | null, enabled = true) => prayerRowText(i18n, row, doc, TIMES, {}, TODAY, enabled);

  it('names the switch with its state and what Off does, in English and Arabic', () => {
    expect(text(en, 'enabled', MAKKAH)).toEqual({ name: 'Prayer times', value: 'On', hint: 'Off hides the times, alerts, Hijri date and Ramadan countdown' });
    expect(text(en, 'enabled', null, false)).toEqual({ name: 'Prayer times', value: 'Off', hint: 'Nothing about prayer shows. Your settings are kept' });
    expect(text(ar, 'enabled', MAKKAH)).toEqual({ name: 'مواقيت الصلاة', value: 'مفعّلة', hint: 'عند الإيقاف تختفي المواقيت والتنبيهات والتاريخ الهجري والعد التنازلي' });
    // On with no city (step 96t): nothing shows yet, so the line asks for one.
    expect(text(en, 'enabled', null)).toEqual({ name: 'Prayer times', value: 'On', hint: 'Choose a city to see the times' });
    expect(text(ar, 'enabled', null)).toEqual({ name: 'مواقيت الصلاة', value: 'مفعّلة', hint: 'اختر مدينة لعرض المواقيت' });
    expect(text(ar, 'enabled', MAKKAH, false)).toEqual({ name: 'مواقيت الصلاة', value: 'متوقفة', hint: 'لا يظهر شيء من ميزات الصلاة. تبقى إعداداتك محفوظة' });
  });

  it('names the countdown’s row with its state, and the removal with no value', () => {
    expect(text(en, 'countdown', MAKKAH)).toEqual({ name: 'Ramadan countdown', value: 'On', hint: 'Iftar and Suhoor beside the clock in Ramadan' });
    expect(text(en, 'countdown', { ...MAKKAH, countdown: false }).value).toBe('Off');
    expect(text(ar, 'countdown', MAKKAH)).toEqual({ name: 'العد التنازلي لرمضان', value: 'مفعّل', hint: 'موعد الإفطار والإمساك بجانب الساعة في رمضان' });
    expect(text(ar, 'countdown', { ...MAKKAH, countdown: false }).value).toBe('متوقف');
    expect(text(en, 'remove', MAKKAH)).toEqual({ name: 'Remove the city', value: null, hint: 'Prayer times stop until you choose a city again' });
    expect(text(ar, 'remove', MAKKAH)).toEqual({ name: 'إزالة المدينة', value: null, hint: 'تتوقف مواقيت الصلاة حتى تختار مدينة من جديد' });
  });

  it('draws the switch alone while off, with its stored state', () => {
    const view = PrayerTimesView({ i18n: en, page: page(MAKKAH, TIMES, null, { show: true }, TODAY, false), item: () => focused });
    expect(propsOf(byTestId(view, 'prayer-times')[0])['data-count']).toBe(1);
    expect(propsOf(byTestId(view, 'prayer-enabled')[0])).toMatchObject({ 'data-value': 'off', class: 'settings__row settings__switch is-focused' });
    expect(textOf(byTestId(view, 'prayer-enabled-value')[0])).toBe('Off');
    expect(byTestId(view, 'prayer-city')).toEqual([]);
    expect(byTestId(view, 'prayer-hijri')).toEqual([]);
  });

  it('draws the switch first while on, then the city; the countdown and the removal end the page', () => {
    const top = PrayerTimesView({ i18n: en, page: page(MAKKAH), item: () => idle });
    expect(propsOf(byTestId(top, 'prayer-enabled')[0])['data-value']).toBe('on');
    expect(propsOf(byTestId(top, 'prayer-city')[0])['data-value']).toBe('104515');
    const end = PrayerTimesView({ i18n: ar, page: page({ ...MAKKAH, countdown: false }), item: () => idle, top: 7, at: 13 });
    expect(propsOf(byTestId(end, 'prayer-countdown')[0])['data-value']).toBe('off');
    expect(textOf(byTestId(end, 'prayer-countdown-value')[0])).toBe('متوقف');
    const remove = byTestId(end, 'prayer-remove')[0];
    expect(propsOf(remove)['data-value']).toBe('');
    expect(textOf(remove)).toBe('إزالة المدينةتتوقف مواقيت الصلاة حتى تختار مدينة من جديد');
    expect(byTestId(end, 'prayer-remove-value')).toEqual([]);
    const on = PrayerTimesView({ i18n: en, page: page(MAKKAH), item: () => idle, top: 7, at: 12 });
    expect(propsOf(byTestId(on, 'prayer-countdown')[0])['data-value']).toBe('on');
  });

  it('draws the question: "Remove" as the danger button, then "Cancel"', () => {
    const asked = PrayerRemoveView({ i18n: en, item: (i) => (i === 1 ? focused : idle) });
    expect(asked.type).toBe(Dialog);
    expect(asked.props as Props).toMatchObject({ title: 'Remove the city?', message: 'Its prayer times, the minutes you moved and the alerts go with it. The Hijri date stays.', testId: 'prayer-remove-ask' });
    const buttons = (dialog: VNode) => walk(dialog).filter((v) => v.type === Button).map((b) => [(b.props as Props)['label'], (b.props as Props)['variant'], (b.props as Props)['testId'], (b.props as Props)['state']]);
    expect(buttons(asked)).toEqual([
      ['Remove', 'danger', 'prayer-remove-yes', 'idle'],
      ['Cancel', undefined, 'prayer-remove-no', 'focused'],
    ]);
    const arAsked = PrayerRemoveView({ i18n: ar, item: () => idle });
    expect(arAsked.props as Props).toMatchObject({ title: 'إزالة المدينة؟', message: 'تُحذف معها مواقيت الصلاة والدقائق التي عدّلتها والتنبيهات. يبقى التاريخ الهجري.' });
    expect(buttons(arAsked).map((b) => b[0])).toEqual(['إزالة', 'إلغاء']);
  });

  it('draws the question over the page when given', () => {
    const dialog = PrayerRemoveView({ i18n: en, item: () => idle });
    const root = PrayerTimesView({ i18n: en, page: page(MAKKAH), item: () => idle, dialog });
    expect(walk(root)).toContain(dialog);
  });
});

describe("the focused row's chevrons (RELAY step 96s, ux-pass G3)", () => {
  /** A value's two chevrons, as their classes past `settings__step` (`null`: none drawn). */
  const steps = (root: unknown, value: string): Array<string | null> =>
    ['back', 'on'].map((side) => {
      const step = byTestId(root, `${value}-${side}`)[0];
      return step === undefined ? null : String(propsOf(step)['class']).replace(/^settings__step /, '').replace('settings__step--', '');
    });
  /** The page with `row` focused. */
  const on = (row: PrayerPageRow, doc: PrayerDoc | null = MAKKAH, hijri: HijriDoc = {}) => {
    const at = PRAYER_ROWS.indexOf(row);
    const top = Math.max(0, at - 6);
    return PrayerTimesView({ i18n: en, page: page(doc, TIMES, null, hijri), item: (i) => (i === at ? focused : idle), top, at });
  };

  it('are on each side of a setting LEFT and RIGHT step, dimmed towards an end; none on the other rows', () => {
    expect(steps(on('alertAll'), 'prayer-alertAll-value')).toEqual(['back is-end', 'on']);
    expect(steps(on('alertAll', { ...MAKKAH, alerts: { isha: { kind: 'mute' } } }), 'prayer-alertAll-value')).toEqual(['back', 'on']);
    expect(steps(on('hijri'), 'prayer-hijri-value')).toEqual(['back is-end', 'on']);
    expect(steps(on('hijri', MAKKAH, { show: true }), 'prayer-hijri-value')).toEqual(['back', 'on is-end']);
    const root = on('alertAll');
    for (const row of ['enabled', 'city', 'fajr', 'sunrise', 'asr']) expect([row, ...steps(root, `prayer-${row}-value`)]).toEqual([row, null, null]);
  });

  it('are on "Calculation"’s settings (step 96t), and not on its row', () => {
    const calc = (row: PrayerCalcRow, doc: PrayerDoc) => PrayerCalcView({ i18n: en, page: page(doc), item: (i) => (i === CALC_ROWS.indexOf(row) ? focused : idle) });
    expect(steps(calc('method', MAKKAH), 'prayer-method-value')).toEqual(['back is-end', 'on']);
    expect(steps(calc('school', MAKKAH), 'prayer-school-value')).toEqual(['back is-end', 'on']);
    expect(steps(calc('school', { ...MAKKAH, asr: 'hanafi' }), 'prayer-school-value')).toEqual(['back', 'on is-end']);
    expect(steps(calc('far', { ...OSLO, highLatitude: 'seventh' }), 'prayer-far-value')).toEqual(['back', 'on']);
    expect(steps(calc('method', OSLO), 'prayer-far-value')).toEqual([null, null]);
    expect(steps(on('calc'), 'prayer-calc-value')).toEqual([null, null]);
  });

  it('are not on the focused city nor on a focused time: LEFT and RIGHT step neither', () => {
    expect(steps(on('city'), 'prayer-city-value')).toEqual([null, null]);
    expect(steps(on('fajr'), 'prayer-fajr-value')).toEqual([null, null]);
  });

  it("are on a prayer's page: its minutes, its alert and the alert's length", () => {
    const draw = (doc: PrayerDoc) => PrayerTimeView({ i18n: en, page: page(doc, TIMES, 'isha'), item: () => focused });
    const none = draw(MAKKAH);
    expect(steps(none, 'prayer-move-value')).toEqual(['back', 'on']);
    expect(steps(none, 'prayer-alert-value')).toEqual(['back is-end', 'on']);
    const ends = draw({ ...MAKKAH, adjust: { isha: 30 }, alerts: { isha: { kind: 'mute', minutes: 5 } } });
    expect(steps(ends, 'prayer-move-value')).toEqual(['back', 'on is-end']);
    expect(steps(ends, 'prayer-alert-value')).toEqual(['back', 'on is-end']);
    expect(steps(ends, 'prayer-for-value')).toEqual(['back is-end', 'on']);
  });
});
