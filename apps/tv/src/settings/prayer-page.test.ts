import { signal } from '@preact/signals';
import type { Intent } from '@lablo/platform-api';
import type { HijriDoc, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS, PRAYER_ALERT_MINUTES, PRAYER_METHOD_NAMES } from '@lablo/data/client';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { CityChoice } from '../cities/city-picker';
import { prayerDayTimes } from '../prayer/day-times';
import type { PrayerPageRow } from './prayer-page';
import {
  ALERT_CHOICES,
  CALC_ROWS,
  FAR_CHOICES,
  FAR_NORTH_LAT,
  HIJRI_ADJUST_CHOICES,
  HIJRI_SHOW_CHOICES,
  MOVE_CHOICES,
  NEAR_CALC_ROWS,
  NO_CITY_ROWS,
  OFF_ROWS,
  PRAYER_CALC_SCREEN,
  PRAYER_REMOVE_SCREEN,
  PRAYER_ROWS,
  PRAYER_SCREEN,
  PRAYER_TIME_SCREEN,
  SCHOOL_CHOICES,
  SWITCH_CHOICES,
  alertOfAll,
  calcRowsOf,
  createPrayerPage,
  prayerTimeRows,
  prayerValueEnds,
  timeValueEnds,
} from './prayer-page';
import type { ValueEnds } from './player-settings';

/**
 * Settings › "Prayer times" (RELAY step 69e1): the city by the picker, the method, Asr, the
 * far-north rule, today's six times, and a prayer's page with its minutes. Every change goes to
 * main's store whole.
 */

const ROW = 15;
/** 30 November 2026, 10:00 on the TV's clock. */
const NOW = new Date(2026, 10, 30, 10, 0).getTime();

const MAKKAH: CityChoice = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
};
const DUBAI: CityChoice = {
  city: { id: 292223, label: { en: 'Dubai, United Arab Emirates', ar: 'دبي، الإمارات' }, country: 'AE', latitude: 25.08, longitude: 55.31 },
  method: 'dubai',
};
const OSLO: CityChoice = {
  city: { id: 3143244, label: { en: 'Oslo, Norway', ar: 'أوسلو، النرويج' }, country: 'NO', latitude: 59.91, longitude: 10.75 },
  method: 'mwl',
};

function setup(start: PrayerDoc | null = null, startHijri: HijriDoc = {}, startEnabled = true) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const settingsScreen = nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 16, visible: 7 }] });
  settingsScreen.focus('items', ROW);
  const settings = signal<PrayerDoc | null>(start);
  const sets: Array<PrayerDoc | null> = [];
  const hijri = signal<HijriDoc>(startHijri);
  const hijriSets: HijriDoc[] = [];
  const enabled = signal(startEnabled);
  const enabledSets: boolean[] = [];
  const picks: Array<(choice: CityChoice | null) => void> = [];
  let now = NOW;
  const page = createPrayerPage(nav, {
    settings,
    set: (next) => {
      sets.push(next);
      settings.value = next;
    },
    hijri,
    setHijri: (next) => {
      hijriSets.push(next);
      hijri.value = next;
    },
    enabled,
    setEnabled: (on) => {
      enabledSets.push(on);
      enabled.value = on;
    },
    pick: (answer) => {
      picks.push(answer);
      // The picker is a screen over the page while it is open.
      nav.push({ id: 'city-picker', zones: [{ kind: 'list', id: 'field', axis: 'vertical', count: 1 }] });
    },
    clock: () => now,
  });
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = (...keys: Intent[]): void => {
    for (const key of keys) nav.handle(key);
  };
  /** DOWN from the page's city to `row` (with a city: its rows' order is pinned below). */
  const to = (row: PrayerPageRow): void => {
    for (let i = 1; i < PRAYER_ROWS.indexOf(row); i += 1) nav.handle('DOWN');
  };
  /** The top screen's rows. */
  const count = (): number => (nav.top.zone('rows') as { count: number }).count;
  /** The picker answers: it closes first, as the real one does. */
  const answer = (choice: CityChoice | null): void => {
    nav.pop();
    picks[picks.length - 1]!(choice);
  };
  return { nav, page, settings, sets, hijri, hijriSets, enabled, enabledSets, picks, at, press, to, count, answer, setNow: (ms: number) => (now = ms) };
}

const chosen = (choice: CityChoice, more: Partial<PrayerDoc> = {}): PrayerDoc => ({ city: choice.city, method: choice.method, ...more });

describe('the rows', () => {
  it("are the switch, the city, every prayer's alert, the six times, the calculation, the Hijri date and its adjust, the countdown and the removal (step 96t)", () => {
    expect(PRAYER_ROWS).toEqual(['enabled', 'city', 'alertAll', 'fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha', 'calc', 'hijri', 'hijriAdjust', 'countdown', 'remove']);
    expect(CALC_ROWS).toEqual(['method', 'school', 'far']);
    expect(NEAR_CALC_ROWS).toEqual(['method', 'school']);
    // With no city (step 69f2): the switch (step 69h), the city's row and the Hijri date's two.
    expect(NO_CITY_ROWS).toEqual(['enabled', 'city', 'hijri', 'hijriAdjust']);
    // Off (step 69h): the switch alone.
    expect(OFF_ROWS).toEqual(['enabled']);
    expect(SWITCH_CHOICES).toEqual([false, true]);
    expect(HIJRI_SHOW_CHOICES).toEqual([false, true]);
    expect(HIJRI_ADJUST_CHOICES).toEqual([-1, 0, 1]);
    expect(SCHOOL_CHOICES).toEqual(['shafii', 'hanafi']);
    expect(FAR_CHOICES).toEqual(['middle', 'seventh', 'angle']);
    // A prayer's page (step 69e2a): its minutes, its alert, and the alert's length for a pause or a mute.
    expect(prayerTimeRows('isha', undefined)).toEqual(['move', 'alert']);
    expect(prayerTimeRows('fajr', { kind: 'notice' })).toEqual(['move', 'alert']);
    expect(prayerTimeRows('dhuhr', { kind: 'pause' })).toEqual(['move', 'alert', 'for']);
    expect(prayerTimeRows('maghrib', { kind: 'mute', minutes: 30 })).toEqual(['move', 'alert', 'for']);
    // Sunrise is no prayer: no alert.
    expect(prayerTimeRows('sunrise', { kind: 'notice' })).toEqual(['move']);
    expect(ALERT_CHOICES).toEqual(['off', 'notice', 'pause', 'mute']);
  });

  it('moves a time by whole minutes from 30 earlier to 30 later', () => {
    expect(MOVE_CHOICES.length).toBe(61);
    expect(MOVE_CHOICES[0]).toBe(-30);
    expect(MOVE_CHOICES[30]).toBe(0);
    expect(MOVE_CHOICES[60]).toBe(30);
    for (let i = 1; i < MOVE_CHOICES.length; i += 1) expect(MOVE_CHOICES[i]! - MOVE_CHOICES[i - 1]!).toBe(1);
  });
});

describe('Settings › "Prayer times" (RELAY step 69e1)', () => {
  it('opens with the city’s row and the Hijri date’s two while no city is chosen, and OK on the city opens the picker', () => {
    const t = setup();
    t.page.open();
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 1`);
    expect(t.page.rows.value).toEqual(NO_CITY_ROWS);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(4);
    t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 3`);
    t.press('UP', 'UP');
    t.press('OK');
    expect(t.picks.length).toBe(1);
    expect(t.at()).toBe('city-picker · field 0');
  });

  it('keeps the city its country’s method on a pick, then shows every row, the focus on the city', () => {
    const t = setup();
    t.page.open();
    t.press('OK');
    t.answer(MAKKAH);
    expect(t.sets).toEqual([chosen(MAKKAH)]);
    expect(t.page.rows.value).toEqual(PRAYER_ROWS);
    expect(t.count()).toBe(14);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 1`);
    t.press('DOWN', 'DOWN');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 3`);
  });

  it('keeps everything on Back in the picker', () => {
    const t = setup(chosen(MAKKAH, { asr: 'hanafi' }));
    t.page.open();
    t.press('OK');
    t.answer(null);
    expect(t.sets).toEqual([]);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 1`);
  });

  it('changes nothing when the city picked is the one set', () => {
    const t = setup(chosen(MAKKAH, { method: 'mwl', adjust: { fajr: 2 } }));
    t.page.open();
    t.press('OK');
    t.answer(MAKKAH);
    expect(t.sets).toEqual([]);
  });

  it('brings a new city’s method, keeps Asr, the far-north rule and the alerts, and drops the minutes', () => {
    const t = setup(chosen(MAKKAH, { method: 'mwl', asr: 'hanafi', highLatitude: 'angle', adjust: { fajr: 2 }, alerts: { isha: { kind: 'pause', minutes: 20 } } }));
    t.page.open();
    t.press('OK');
    t.answer(DUBAI);
    expect(t.sets).toEqual([{ city: DUBAI.city, method: 'dubai', asr: 'hanafi', highLatitude: 'angle', alerts: { isha: { kind: 'pause', minutes: 20 } } }]);
  });

  it('shows the rows again when the store takes the settings away, and the zone follows', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.press('DOWN', 'DOWN', 'DOWN');
    t.settings.value = null;
    expect(t.page.rows.value).toEqual(NO_CITY_ROWS);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(4);
    // The focus kept within the rows (step 69f2: the last is the Hijri date's adjust).
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 3`);
  });

  it('goes round the methods on OK, and steps towards the reading end on LEFT and RIGHT, stopping at the ends', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('calc');
    t.press('OK', 'OK');
    expect(t.sets.map((s) => s!.method)).toEqual(['mwl']);
    t.press('RIGHT', 'RIGHT');
    expect(t.sets.map((s) => s!.method)).toEqual(['mwl', 'isna', 'egypt']);
    t.nav.setDir('rtl');
    t.press('RIGHT');
    expect(t.settings.value!.method).toBe('isna');
    t.nav.setDir('ltr');
    for (let i = 0; i < 10; i += 1) t.press('RIGHT');
    expect(t.settings.value!.method).toBe('qatar');
    const count = t.sets.length;
    t.press('RIGHT');
    expect(t.sets.length).toBe(count);
    // OK at the last goes back to the first.
    t.press('OK');
    expect(t.settings.value!.method).toBe(PRAYER_METHOD_NAMES[0]);
  });

  it('switches Asr and the far-north rule, storing the defaults as no field', () => {
    const t = setup(chosen(OSLO));
    t.page.open();
    t.to('calc');
    t.press('OK', 'DOWN', 'OK');
    expect(t.settings.value!.asr).toBe('hanafi');
    t.press('OK');
    expect(t.settings.value!.asr).toBeUndefined();
    t.press('DOWN', 'OK');
    expect(t.settings.value!.highLatitude).toBe('seventh');
    t.press('RIGHT');
    expect(t.settings.value!.highLatitude).toBe('angle');
    t.press('LEFT', 'LEFT');
    expect(t.settings.value!.highLatitude).toBeUndefined();
    expect(t.sets.length).toBe(6);
    expect('asr' in t.settings.value!).toBe(false);
    expect('highLatitude' in t.settings.value!).toBe(false);
  });

  it("gives today's times with the minutes and without, for the TV's date at the opening", () => {
    const doc = chosen(MAKKAH, { adjust: { isha: 3 } });
    const t = setup(doc);
    t.page.open();
    const day = { year: 2026, month: 11, day: 30 };
    expect(t.page.day.value).toEqual(day);
    expect(t.page.times.value).toEqual(prayerDayTimes(doc, day, 0));
    expect(t.page.computed.value).toEqual(prayerDayTimes(doc, day, 0, false));
    // The next opening reads the clock again.
    t.press('BACK');
    t.setNow(new Date(2026, 11, 1, 0, 5).getTime());
    t.page.open();
    expect(t.page.day.value).toEqual({ year: 2026, month: 12, day: 1 });
    // And so does a change.
    t.setNow(new Date(2026, 11, 2, 0, 5).getTime());
    t.press('DOWN', 'OK');
    expect(t.page.day.value).toEqual({ year: 2026, month: 12, day: 2 });
  });

  it('gives no times while no city is chosen', () => {
    const t = setup();
    t.page.open();
    expect(t.page.times.value).toBeNull();
    expect(t.page.computed.value).toBeNull();
  });

  it('moves nothing with LEFT or RIGHT on the city or a time', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.press('LEFT', 'RIGHT');
    for (let i = 0; i < 4; i += 1) t.press('DOWN');
    t.press('LEFT', 'RIGHT');
    expect(t.sets).toEqual([]);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 5`);
  });

  it('closes on Back, back to its row of the settings', () => {
    const t = setup(chosen(MAKKAH));
    expect(t.page.screen.value).toBeNull();
    t.page.open();
    expect(t.page.screen.value).toBe(t.nav.top);
    // The picker over it: the page keeps its own screen.
    t.press('OK');
    expect(t.page.screen.value).not.toBe(t.nav.top);
    expect(t.page.screen.value!.id).toBe(PRAYER_SCREEN);
    t.answer(null);
    t.press('BACK');
    expect(t.page.screen.value).toBeNull();
    expect(t.at()).toBe(`settings · items ${ROW}`);
  });
});

describe('a prayer’s page', () => {
  it('opens on OK on a time, with its two rows, and Back returns to that time', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('dhuhr');
    t.press('OK');
    expect(t.page.prayer.value).toBe('dhuhr');
    expect(t.at()).toBe(`${PRAYER_TIME_SCREEN} · rows 0`);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(2);
    t.press('BACK');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 5`);
  });

  it('moves the time a minute with LEFT and RIGHT, towards the reading end, up to 30 either way', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('fajr');
    t.press('OK');
    expect(t.page.prayer.value).toBe('fajr');
    t.press('RIGHT', 'RIGHT');
    expect(t.settings.value!.adjust).toEqual({ fajr: 2 });
    t.nav.setDir('rtl');
    t.press('RIGHT', 'RIGHT', 'RIGHT');
    expect(t.settings.value!.adjust).toEqual({ fajr: -1 });
    t.press('LEFT');
    expect('adjust' in t.settings.value!).toBe(false);
    t.nav.setDir('ltr');
    for (let i = 0; i < 40; i += 1) t.press('LEFT');
    expect(t.settings.value!.adjust).toEqual({ fajr: -30 });
    const count = t.sets.length;
    t.press('LEFT');
    expect(t.sets.length).toBe(count);
    // OK goes round: from 30 earlier to 29 earlier.
    t.press('OK');
    expect(t.settings.value!.adjust).toEqual({ fajr: -29 });
  });

  it('keeps the other prayers’ minutes, and wraps from 30 later to 30 earlier on OK', () => {
    const t = setup(chosen(MAKKAH, { adjust: { isha: 30, fajr: 4 } }));
    t.page.open();
    t.to('isha');
    t.press('OK');
    expect(t.page.prayer.value).toBe('isha');
    t.press('OK');
    expect(t.settings.value!.adjust).toEqual({ fajr: 4, isha: -30 });
  });

  it('opens for sunrise too', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('sunrise');
    t.press('OK', 'RIGHT');
    expect(t.page.prayer.value).toBe('sunrise');
    expect(t.settings.value!.adjust).toEqual({ sunrise: 1 });
  });
});

describe('"Alert for all prayers" (RELAY step 96t, ux-pass G5)', () => {
  type Alerts = NonNullable<PrayerDoc['alerts']>;
  const all = (alert: Alerts['fajr']): Alerts => ({ fajr: alert!, dhuhr: alert!, asr: alert!, maghrib: alert!, isha: alert! });

  /** Settings at Makkah with `alerts`, the page open on the row. */
  function onAll(alerts?: Alerts) {
    const t = setup(chosen(MAKKAH, alerts === undefined ? {} : { alerts }));
    t.page.open();
    t.to('alertAll');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
    return t;
  }

  it('is the one alert the five prayers have, or "mixed"', () => {
    expect(ALERTED_PRAYERS).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(alertOfAll(chosen(MAKKAH))).toBe('off');
    expect(alertOfAll(chosen(MAKKAH, { alerts: all({ kind: 'pause' }) }))).toBe('pause');
    // Different lengths are still one alert.
    expect(alertOfAll(chosen(MAKKAH, { alerts: { ...all({ kind: 'mute' }), isha: { kind: 'mute', minutes: 30 } } }))).toBe('mute');
    // One prayer without it, the first or the last, or one with another.
    const { fajr: _fajr, ...noFajr } = all({ kind: 'notice' });
    const { isha: _isha, ...noIsha } = all({ kind: 'notice' });
    expect(alertOfAll(chosen(MAKKAH, { alerts: noFajr }))).toBe('mixed');
    expect(alertOfAll(chosen(MAKKAH, { alerts: noIsha }))).toBe('mixed');
    expect(alertOfAll(chosen(MAKKAH, { alerts: { ...all({ kind: 'notice' }), asr: { kind: 'mute' } } }))).toBe('mixed');
  });

  it('gives the five prayers the alert in one write each step, and takes them all out at Off', () => {
    const t = onAll();
    t.press('RIGHT');
    expect(t.sets).toEqual([chosen(MAKKAH, { alerts: all({ kind: 'notice' }) })]);
    t.press('RIGHT');
    expect(t.sets[1]).toEqual(chosen(MAKKAH, { alerts: all({ kind: 'pause' }) }));
    t.press('RIGHT');
    expect(t.sets[2]).toEqual(chosen(MAKKAH, { alerts: all({ kind: 'mute' }) }));
    t.press('RIGHT');
    expect(t.sets.length).toBe(3);
    t.press('OK');
    expect(t.sets[3]).toEqual(chosen(MAKKAH));
    expect('alerts' in t.sets[3]!).toBe(false);
    t.press('LEFT');
    expect(t.sets.length).toBe(4);
    t.nav.setDir('rtl');
    t.press('LEFT');
    expect(t.sets[4]).toEqual(chosen(MAKKAH, { alerts: all({ kind: 'notice' }) }));
    expect(t.sets.length).toBe(5);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
  });

  it("keeps each prayer's own length from a pause to a mute, and the moved minutes", () => {
    const t = setup(chosen(MAKKAH, { adjust: { asr: 4 }, alerts: { ...all({ kind: 'pause' }), isha: { kind: 'pause', minutes: 30 } } }));
    t.page.open();
    t.to('alertAll');
    t.press('RIGHT');
    expect(t.sets).toEqual([chosen(MAKKAH, { adjust: { asr: 4 }, alerts: { ...all({ kind: 'mute' }), isha: { kind: 'mute', minutes: 30 } } })]);
  });

  it('sets all five from "mixed", which it never writes: LEFT to Off, RIGHT and OK to Notice', () => {
    const mixed: Alerts = { fajr: { kind: 'mute', minutes: 5 }, isha: { kind: 'notice' } };
    const left = onAll(mixed);
    left.press('LEFT');
    expect(left.sets).toEqual([chosen(MAKKAH)]);
    for (const key of ['RIGHT', 'OK'] as const) {
      const t = onAll(mixed);
      t.press(key);
      expect(t.sets).toEqual([chosen(MAKKAH, { alerts: all({ kind: 'notice' }) })]);
    }
    // In Arabic, RIGHT is towards the reading start: Off.
    const ar = onAll(mixed);
    ar.nav.setDir('rtl');
    ar.press('RIGHT');
    expect(ar.sets).toEqual([chosen(MAKKAH)]);
  });
});

describe('"Calculation" (RELAY step 96t, ux-pass G5)', () => {
  const city = (latitude: number): PrayerDoc => ({ ...chosen(MAKKAH), city: { ...MAKKAH.city, latitude } });

  it('has the far-north rule only from 48 degrees of the equator, or while one is stored', () => {
    expect(FAR_NORTH_LAT).toBe(48);
    // Riyadh, Dubai; Oslo; the parallel itself and just under it; the far south.
    expect(calcRowsOf(city(24.69))).toBe(NEAR_CALC_ROWS);
    expect(calcRowsOf(chosen(DUBAI))).toBe(NEAR_CALC_ROWS);
    expect(calcRowsOf(chosen(OSLO))).toBe(CALC_ROWS);
    expect(calcRowsOf(city(48))).toBe(CALC_ROWS);
    expect(calcRowsOf(city(47.99))).toBe(NEAR_CALC_ROWS);
    expect(calcRowsOf(city(-54.81))).toBe(CALC_ROWS);
    expect(calcRowsOf(city(-33.87))).toBe(NEAR_CALC_ROWS);
    // A stored rule moves the times at any latitude: it must stay in reach.
    expect(calcRowsOf(chosen(MAKKAH, { highLatitude: 'seventh' }))).toBe(CALC_ROWS);
    expect(calcRowsOf(null)).toBe(NEAR_CALC_ROWS);
  });

  it('opens on OK on its row over the page, with its rows, and Back returns to the row', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('calc');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 9`);
    t.press('LEFT', 'RIGHT');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 9`);
    t.press('OK');
    expect(t.at()).toBe(`${PRAYER_CALC_SCREEN} · rows 0`);
    expect(t.page.calcRows.value).toEqual(['method', 'school']);
    expect(t.count()).toBe(2);
    // The page under it keeps its own screen.
    expect(t.page.screen.value!.id).toBe(PRAYER_SCREEN);
    t.press('DOWN', 'DOWN');
    expect(t.at()).toBe(`${PRAYER_CALC_SCREEN} · rows 1`);
    t.press('BACK');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 9`);
    expect(t.sets).toEqual([]);
    t.press('BACK');
    expect(t.at()).toBe(`settings · items ${ROW}`);
  });

  it('has the third row for Oslo', () => {
    const t = setup(chosen(OSLO));
    t.page.open();
    t.to('calc');
    t.press('OK');
    expect(t.count()).toBe(3);
    t.press('DOWN', 'DOWN');
    expect(t.at()).toBe(`${PRAYER_CALC_SCREEN} · rows 2`);
  });

  it('keeps the far-north row under the focus as its stored rule goes; the next opening leaves it out', () => {
    const t = setup(chosen(MAKKAH, { highLatitude: 'seventh' }));
    t.page.open();
    t.to('calc');
    t.press('OK', 'DOWN', 'DOWN', 'LEFT');
    expect(t.sets).toEqual([chosen(MAKKAH)]);
    expect(t.page.calcRows.value).toEqual(CALC_ROWS);
    expect(t.at()).toBe(`${PRAYER_CALC_SCREEN} · rows 2`);
    t.press('RIGHT');
    expect(t.sets[1]).toEqual(chosen(MAKKAH, { highLatitude: 'seventh' }));
    t.press('LEFT', 'BACK', 'OK');
    expect(t.page.calcRows.value).toEqual(NEAR_CALC_ROWS);
    expect(t.count()).toBe(2);
  });

  it("moves today's times with the method", () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('calc');
    t.press('OK', 'RIGHT');
    expect(t.page.times.value).toEqual(prayerDayTimes(chosen(MAKKAH, { method: 'mwl' }), { year: 2026, month: 11, day: 30 }, 0));
  });
});

describe('dispose', () => {
  it('stops following the store', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.page.dispose();
    t.settings.value = null;
    expect(t.count()).toBe(14);
  });
});

describe('a prayer’s alert (RELAY step 69e2a)', () => {
  /** Settings at Makkah with `more`, the page open on `row`, its page opened. */
  function onPrayer(row: PrayerPageRow, more: Partial<PrayerDoc> = {}) {
    const t = setup(chosen(MAKKAH, more));
    t.page.open();
    t.to(row);
    t.press('OK');
    return t;
  }

  it('steps through Off, Notice, Pause and Mute on the alert’s row, towards the reading end, stopping at the ends', () => {
    const t = onPrayer('isha');
    expect(t.page.prayer.value).toBe('isha');
    t.press('DOWN');
    expect(t.at()).toBe(`${PRAYER_TIME_SCREEN} · rows 1`);
    t.press('RIGHT');
    expect(t.settings.value!.alerts).toEqual({ isha: { kind: 'notice' } });
    t.press('RIGHT');
    expect(t.settings.value!.alerts).toEqual({ isha: { kind: 'pause' } });
    t.press('RIGHT');
    expect(t.settings.value!.alerts).toEqual({ isha: { kind: 'mute' } });
    const count = t.sets.length;
    t.press('RIGHT');
    expect(t.sets.length).toBe(count);
    t.nav.setDir('rtl');
    t.press('RIGHT', 'RIGHT', 'RIGHT');
    expect('alerts' in t.settings.value!).toBe(false);
    t.press('RIGHT');
    expect(t.sets.length).toBe(count + 3);
  });

  it('goes round the alerts on OK, keeping the other prayers’ alerts and the minutes', () => {
    const t = onPrayer('dhuhr', { adjust: { dhuhr: 2 }, alerts: { fajr: { kind: 'mute', minutes: 5 } } });
    expect(t.page.prayer.value).toBe('dhuhr');
    t.press('DOWN');
    const seen: unknown[] = [];
    for (let i = 0; i < 4; i += 1) {
      t.press('OK');
      seen.push(t.settings.value!.alerts?.dhuhr ?? 'off');
    }
    expect(seen).toEqual([{ kind: 'notice' }, { kind: 'pause' }, { kind: 'mute' }, 'off']);
    expect(t.settings.value).toEqual(chosen(MAKKAH, { adjust: { dhuhr: 2 }, alerts: { fajr: { kind: 'mute', minutes: 5 } } }));
  });

  it('shows "For" only for a pause or a mute: the zone follows', () => {
    const t = onPrayer('asr');
    expect(t.page.prayer.value).toBe('asr');
    expect(t.page.timeRows.value).toEqual(['move', 'alert']);
    expect(t.count()).toBe(2);
    t.press('DOWN', 'RIGHT');
    expect(t.count()).toBe(2);
    t.press('RIGHT');
    expect(t.page.timeRows.value).toEqual(['move', 'alert', 'for']);
    expect(t.count()).toBe(3);
    t.press('DOWN');
    expect(t.at()).toBe(`${PRAYER_TIME_SCREEN} · rows 2`);
    t.press('UP', 'LEFT');
    expect(t.count()).toBe(2);
    expect(t.at()).toBe(`${PRAYER_TIME_SCREEN} · rows 1`);
  });

  it('steps the length from 5 to 30 minutes on "For", storing 10 as none, and keeps it from a pause to a mute', () => {
    const t = onPrayer('maghrib', { alerts: { maghrib: { kind: 'pause' } } });
    expect(t.page.prayer.value).toBe('maghrib');
    t.press('DOWN', 'DOWN');
    t.press('RIGHT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause', minutes: 15 } });
    t.press('RIGHT', 'RIGHT', 'RIGHT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause', minutes: 30 } });
    t.press('LEFT', 'LEFT', 'LEFT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause' } });
    t.press('LEFT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause', minutes: 5 } });
    const count = t.sets.length;
    t.press('LEFT');
    expect(t.sets.length).toBe(count);
    // OK goes round: from 5 to 10, … 30 to 5.
    t.press('OK');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause' } });
    t.press('RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause', minutes: 5 } });
    // A mute keeps the length; a notice has none, and a pause again starts from 10.
    t.press('UP', 'RIGHT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'mute', minutes: 5 } });
    t.press('LEFT', 'LEFT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'notice' } });
    t.press('RIGHT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'pause' } });
    // A mute's length steps as a pause's, and it stays a mute.
    t.press('RIGHT', 'DOWN', 'RIGHT');
    expect(t.settings.value!.alerts).toEqual({ maghrib: { kind: 'mute', minutes: 15 } });
  });

  it('gives Sunrise no alert: its page keeps its one row', () => {
    const t = onPrayer('sunrise');
    expect(t.page.prayer.value).toBe('sunrise');
    expect(t.count()).toBe(1);
    t.press('DOWN', 'RIGHT');
    expect(t.settings.value!.adjust).toEqual({ sunrise: 1 });
    expect('alerts' in t.settings.value!).toBe(false);
  });

  it('follows the store while a prayer’s page is open, and stops after Back', () => {
    const t = onPrayer('fajr');
    t.settings.value = chosen(MAKKAH, { alerts: { fajr: { kind: 'mute' } } });
    expect(t.count()).toBe(3);
    const fajr = t.nav.top;
    const updates: number[] = [];
    const update = fajr.update.bind(fajr);
    fajr.update = (spec) => {
      updates.push((spec as { count: number }).count);
      update(spec);
    };
    t.press('BACK');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 3`);
    const top = t.nav.top;
    t.settings.value = chosen(MAKKAH);
    expect(t.nav.top).toBe(top);
    expect((top.zone('rows') as { count: number }).count).toBe(14);
    // The closed page's screen hears no more.
    expect(updates).toEqual([]);
  });

  it('stops following the store at dispose, a prayer’s page open', () => {
    const t = onPrayer('fajr', { alerts: { fajr: { kind: 'mute' } } });
    const fajr = t.nav.top;
    const updates: number[] = [];
    const update = fajr.update.bind(fajr);
    fajr.update = (spec) => {
      updates.push((spec as { count: number }).count);
      update(spec);
    };
    t.page.dispose();
    t.settings.value = chosen(MAKKAH);
    expect(updates).toEqual([]);
    expect(t.count()).toBe(3);
  });
});

describe('the Hijri date’s rows (RELAY step 69f2)', () => {
  /** 8 February 2027 (the table's 1 Ramadan 1448), 10:00 on the TV's clock. */
  const RAMADAN_1 = new Date(2027, 1, 8, 10, 0).getTime();

  it('switches the date on and off on OK, LEFT and RIGHT, off stored as no field, with no city', () => {
    const t = setup();
    t.page.open();
    t.press('DOWN');
    t.press('OK');
    expect(t.hijriSets).toEqual([{ show: true }]);
    t.press('OK');
    expect(t.hijriSets[1]).toEqual({});
    t.press('LEFT');
    expect(t.hijriSets.length).toBe(2);
    t.press('RIGHT');
    expect(t.hijriSets[2]).toEqual({ show: true });
    t.press('RIGHT');
    expect(t.hijriSets.length).toBe(3);
    t.press('LEFT');
    expect(t.hijriSets[3]).toEqual({});
    // Neither the picker nor a prayer's page opened, and the prayer settings stayed as they were.
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
    expect(t.picks).toEqual([]);
    expect(t.sets).toEqual([]);
  });

  it('steps the adjust from a day behind to a day ahead, stopping at the ends; OK goes round; the date shown stays', () => {
    const t = setup(null, { show: true });
    t.page.open();
    t.press('DOWN', 'DOWN');
    t.press('RIGHT');
    expect(t.hijriSets).toEqual([{ show: true, adjust: 1 }]);
    t.press('RIGHT');
    expect(t.hijriSets.length).toBe(1);
    t.press('LEFT');
    expect(t.hijriSets[1]).toEqual({ show: true });
    t.press('LEFT');
    expect(t.hijriSets[2]).toEqual({ show: true, adjust: -1 });
    t.press('LEFT');
    expect(t.hijriSets.length).toBe(3);
    t.press('OK');
    expect(t.hijriSets[3]).toEqual({ show: true });
    t.press('OK', 'OK');
    expect(t.hijriSets.slice(4)).toEqual([{ show: true, adjust: 1 }, { show: true, adjust: -1 }]);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 3`);
  });

  it('come after the six times with a city; the times and today’s Hijri date follow the adjust', () => {
    const t = setup(chosen(MAKKAH), { adjust: -1 });
    t.setNow(RAMADAN_1);
    t.page.open();
    const day = { year: 2027, month: 2, day: 8 };
    expect(t.page.times.value).toEqual(prayerDayTimes(chosen(MAKKAH), day, -1));
    expect((t.page.times.value!.isha - t.page.times.value!.maghrib) / 60_000).toBe(90);
    expect(t.page.computed.value).toEqual(prayerDayTimes(chosen(MAKKAH), day, -1, false));
    expect(t.page.hijriDate.value).toEqual({ year: 1448, month: 8, day: 30 });
    t.to('hijriAdjust');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 11`);
    t.press('RIGHT');
    expect(t.hijriSets).toEqual([{}]);
    expect((t.page.times.value!.isha - t.page.times.value!.maghrib) / 60_000).toBe(120);
    expect(t.page.hijriDate.value).toEqual({ year: 1448, month: 9, day: 1 });
    t.press('UP', 'OK');
    expect(t.hijriSets[1]).toEqual({ show: true });
    expect(t.sets).toEqual([]);
  });

  it('reads the TV’s date again at each change', () => {
    const t = setup(null);
    t.setNow(RAMADAN_1);
    t.page.open();
    expect(t.page.hijriDate.value).toEqual({ year: 1448, month: 9, day: 1 });
    t.setNow(new Date(2027, 1, 9, 0, 5).getTime());
    t.press('DOWN', 'OK');
    expect(t.page.day.value).toEqual({ year: 2027, month: 2, day: 9 });
    expect(t.page.hijriDate.value).toEqual({ year: 1448, month: 9, day: 2 });
  });

  it('follows the store: a Hijri write that failed shows its settings again', () => {
    const t = setup(null, { show: true });
    t.page.open();
    expect(t.page.hijri.value).toEqual({ show: true });
    t.hijri.value = { adjust: 1 };
    expect(t.page.hijri.value).toEqual({ adjust: 1 });
    expect(t.page.hijriDate.value).toEqual({ year: 1448, month: 6, day: 21 });
  });
});

describe('the prayer feature’s switch (RELAY step 69h)', () => {
  it('opens on the city’s row while on, the switch above it; on the switch alone while off', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 1`);
    expect(t.page.enabled.value).toBe(true);
    t.press('UP');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
    const off = setup(chosen(MAKKAH), { show: true }, false);
    off.page.open();
    expect(off.page.rows.value).toEqual(OFF_ROWS);
    expect((off.nav.top.zone('rows') as { count: number }).count).toBe(1);
    expect(off.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
  });

  it('switches off and on with OK, LEFT and RIGHT; off shows the switch alone and keeps every setting', () => {
    const t = setup(chosen(MAKKAH, { alerts: { isha: { kind: 'mute' } } }), { show: true });
    t.page.open();
    t.press('UP', 'OK');
    expect(t.enabledSets).toEqual([false]);
    expect(t.page.rows.value).toEqual(OFF_ROWS);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(1);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
    // LEFT stops at Off (the reading start in English); RIGHT goes on.
    t.press('LEFT');
    expect(t.enabledSets.length).toBe(1);
    t.press('RIGHT');
    expect(t.enabledSets[1]).toBe(true);
    expect(t.page.rows.value).toEqual(PRAYER_ROWS);
    expect(t.count()).toBe(14);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
    t.press('RIGHT');
    expect(t.enabledSets.length).toBe(2);
    t.press('OK');
    expect(t.enabledSets[2]).toBe(false);
    // The settings and the Hijri date's stayed as they were.
    expect(t.sets).toEqual([]);
    expect(t.hijriSets).toEqual([]);
    expect(t.picks).toEqual([]);
  });

  it('steps towards the reading end in Arabic: LEFT turns it on', () => {
    const t = setup(null, {}, false);
    t.page.open();
    t.nav.setDir('rtl');
    t.press('RIGHT');
    expect(t.enabledSets).toEqual([]);
    t.press('LEFT');
    expect(t.enabledSets).toEqual([true]);
    expect(t.page.rows.value).toEqual(NO_CITY_ROWS);
  });

  it('follows the store: a switch write that failed shows the rows again', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.enabled.value = false;
    expect(t.page.rows.value).toEqual(OFF_ROWS);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(1);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
    t.enabled.value = true;
    expect(t.count()).toBe(14);
  });

  it('has no city, Hijri or time rows to act on while off: OK and LEFT/RIGHT touch only the switch', () => {
    const t = setup(chosen(MAKKAH), {}, false);
    t.page.open();
    t.press('DOWN', 'DOWN', 'OK');
    expect(t.picks).toEqual([]);
    expect(t.enabledSets).toEqual([true]);
  });
});

describe('the Ramadan countdown’s row (RELAY step 69h)', () => {
  it('switches the countdown off and on, on stored as no field', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.to('countdown');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 12`);
    t.press('OK');
    expect(t.sets).toEqual([chosen(MAKKAH, { countdown: false })]);
    t.press('LEFT');
    expect(t.sets.length).toBe(1);
    t.press('RIGHT');
    expect(t.sets[1]).toEqual(chosen(MAKKAH));
    expect('countdown' in t.sets[1]!).toBe(false);
    t.press('RIGHT');
    expect(t.sets.length).toBe(2);
    t.press('OK');
    expect(t.sets[2]).toEqual(chosen(MAKKAH, { countdown: false }));
    expect(t.hijriSets).toEqual([]);
    expect(t.enabledSets).toEqual([]);
  });

  it('keeps the countdown switched off on a new city', () => {
    const t = setup(chosen(MAKKAH, { countdown: false }));
    t.page.open();
    t.press('OK');
    t.answer(DUBAI);
    expect(t.sets).toEqual([{ city: DUBAI.city, method: 'dubai', countdown: false }]);
  });
});

describe('"Remove the city" (RELAY step 69h)', () => {
  /** The page at Makkah with `more`, the focus on "Remove the city" (the last row). */
  function onRemove(more: Partial<PrayerDoc> = {}, hijri: HijriDoc = {}) {
    const t = setup(chosen(MAKKAH, more), hijri);
    t.page.open();
    t.to('remove');
    return t;
  }

  it('is the last row, and asks first: OK opens the question with "Cancel" focused', () => {
    const t = onRemove();
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 13`);
    t.press('LEFT', 'RIGHT');
    expect(t.sets).toEqual([]);
    t.press('OK');
    expect(t.at()).toBe(`${PRAYER_REMOVE_SCREEN} · actions 1`);
    expect(t.page.screen.value!.id).toBe(PRAYER_SCREEN);
    expect(t.sets).toEqual([]);
  });

  it('keeps everything on "Cancel" or Back, back on the row', () => {
    const t = onRemove();
    t.press('OK', 'OK');
    expect(t.sets).toEqual([]);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 13`);
    t.press('OK', 'BACK');
    expect(t.sets).toEqual([]);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 13`);
  });

  it('takes the settings out on "Remove": the city’s row with the focus, the Hijri date and the switch kept', () => {
    const t = onRemove({ alerts: { isha: { kind: 'pause' } }, adjust: { fajr: 3 }, countdown: false }, { show: true, adjust: 1 });
    t.press('OK', 'LEFT');
    expect(t.at()).toBe(`${PRAYER_REMOVE_SCREEN} · actions 0`);
    t.press('OK');
    expect(t.sets).toEqual([null]);
    expect(t.page.rows.value).toEqual(NO_CITY_ROWS);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(4);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 1`);
    expect(t.hijriSets).toEqual([]);
    expect(t.enabledSets).toEqual([]);
    expect(t.page.hijri.value).toEqual({ show: true, adjust: 1 });
    // OK on the city's row opens the picker again.
    t.press('OK');
    expect(t.picks.length).toBe(1);
  });

  it('shows no countdown or removal row while no city is chosen', () => {
    const t = setup();
    t.page.open();
    expect(t.page.rows.value.indexOf('countdown')).toBe(-1);
    expect(t.page.rows.value.indexOf('remove')).toBe(-1);
  });
});

describe("a value's ends (RELAY step 96s, ux-pass G3)", () => {
  /** Every store's writes so far. */
  const writes = (t: ReturnType<typeof setup>): number => t.sets.length + t.hijriSets.length + t.enabledSets.length;
  const MANY = 80;

  /** From its start to its end by RIGHT: `ends` says at each value what LEFT and RIGHT do there. */
  function walkValues(t: ReturnType<typeof setup>, ends: () => ValueEnds | null): number {
    for (let i = 0; i < MANY; i += 1) t.press('LEFT');
    let seen = 1;
    for (; seen < MANY; seen += 1) {
      const before = writes(t);
      const now = ends();
      expect(now?.first).toBe(seen === 1);
      t.press('RIGHT');
      expect(now?.last).toBe(writes(t) === before);
      if (writes(t) === before) return seen;
    }
    return seen;
  }

  it('are where LEFT or RIGHT changes nothing, on every row they step', () => {
    const counts: Record<string, number> = {};
    for (const row of ['enabled', 'alertAll', 'hijri', 'hijriAdjust', 'countdown'] as const) {
      const t = setup(chosen(MAKKAH));
      t.page.open();
      t.nav.top.focus('rows', PRAYER_ROWS.indexOf(row));
      counts[row] = walkValues(t, () => prayerValueEnds(row, t.settings.value, t.hijri.value, t.enabled.value));
    }
    // "Calculation"'s page (step 96t).
    for (const row of CALC_ROWS) {
      const t = setup(chosen(OSLO));
      t.page.open();
      t.nav.top.focus('rows', PRAYER_ROWS.indexOf('calc'));
      t.press('OK');
      t.nav.top.focus('rows', CALC_ROWS.indexOf(row));
      counts[row] = walkValues(t, () => prayerValueEnds(row, t.settings.value, t.hijri.value, t.enabled.value));
    }
    expect(counts).toEqual({ enabled: 2, alertAll: ALERT_CHOICES.length, method: PRAYER_METHOD_NAMES.length, school: 2, far: FAR_CHOICES.length, hijri: 2, hijriAdjust: HIJRI_ADJUST_CHOICES.length, countdown: 2 });
  });

  it('is at neither end while the alerts differ (step 96t): LEFT and RIGHT both change them', () => {
    expect(prayerValueEnds('alertAll', chosen(MAKKAH, { alerts: { fajr: { kind: 'mute' } } }), {}, true)).toEqual({ first: false, last: false });
  });

  it('are none on the rows they step nowhere: the city, a time, "Calculation", the removal; nor on a setting with no city', () => {
    const doc = chosen(MAKKAH);
    for (const row of ['city', 'fajr', 'isha', 'calc', 'remove'] as const) expect([row, prayerValueEnds(row, doc, {}, true)]).toEqual([row, null]);
    expect(prayerValueEnds('method', null, {}, true)).toBeNull();
    expect(prayerValueEnds('hijri', null, {}, true)).toEqual({ first: true, last: false });
  });

  it("are where LEFT or RIGHT changes nothing on a prayer's page: its minutes, its alert, the alert's length", () => {
    const counts: Record<string, number> = {};
    (['move', 'alert', 'for'] as const).forEach((row, index) => {
      const t = setup(chosen(MAKKAH, { alerts: { fajr: { kind: 'pause' } } }));
      t.page.open();
      t.nav.top.focus('rows', PRAYER_ROWS.indexOf('fajr'));
      t.press('OK');
      t.nav.top.focus('rows', index);
      const doc = (): PrayerDoc => t.settings.value!;
      counts[row] = walkValues(t, () => timeValueEnds(row, doc().adjust?.fajr ?? 0, doc().alerts?.fajr));
    });
    expect(counts).toEqual({ move: 61, alert: 4, for: PRAYER_ALERT_MINUTES.length });
  });
});
