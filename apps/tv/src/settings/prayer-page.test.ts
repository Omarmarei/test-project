import { signal } from '@preact/signals';
import type { Intent } from '@lablo/platform-api';
import type { HijriDoc, PrayerDoc } from '@lablo/data/client';
import { PRAYER_METHOD_NAMES } from '@lablo/data/client';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { CityChoice } from '../cities/city-picker';
import { prayerDayTimes } from '../prayer/prayer-store';
import { ALERT_CHOICES, FAR_CHOICES, HIJRI_ADJUST_CHOICES, HIJRI_SHOW_CHOICES, MOVE_CHOICES, NO_CITY_ROWS, PRAYER_ROWS, PRAYER_SCREEN, PRAYER_TIME_SCREEN, SCHOOL_CHOICES, createPrayerPage, prayerTimeRows } from './prayer-page';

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

function setup(start: PrayerDoc | null = null, startHijri: HijriDoc = {}) {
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
  /** The picker answers: it closes first, as the real one does. */
  const answer = (choice: CityChoice | null): void => {
    nav.pop();
    picks[picks.length - 1]!(choice);
  };
  return { nav, page, settings, sets, hijri, hijriSets, picks, at, press, answer, setNow: (ms: number) => (now = ms) };
}

const chosen = (choice: CityChoice, more: Partial<PrayerDoc> = {}): PrayerDoc => ({ city: choice.city, method: choice.method, ...more });

describe('the rows', () => {
  it('are the city, the method, Asr, the far-north rule, the six times, then the Hijri date and its adjust', () => {
    expect(PRAYER_ROWS).toEqual(['city', 'method', 'school', 'far', 'fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha', 'hijri', 'hijriAdjust']);
    // With no city (step 69f2): the city's row and the Hijri date's two.
    expect(NO_CITY_ROWS).toEqual(['city', 'hijri', 'hijriAdjust']);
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
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
    expect(t.page.rows.value).toEqual(NO_CITY_ROWS);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(3);
    t.press('DOWN', 'DOWN', 'DOWN');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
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
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(12);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
    t.press('DOWN', 'DOWN');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
  });

  it('keeps everything on Back in the picker', () => {
    const t = setup(chosen(MAKKAH, { asr: 'hanafi' }));
    t.page.open();
    t.press('OK');
    t.answer(null);
    expect(t.sets).toEqual([]);
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 0`);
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
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(3);
    // The focus kept within the rows (step 69f2: the last is the Hijri date's adjust).
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
  });

  it('goes round the methods on OK, and steps towards the reading end on LEFT and RIGHT, stopping at the ends', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.press('DOWN', 'OK');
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
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.press('DOWN', 'DOWN', 'OK');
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
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 4`);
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
    for (let i = 0; i < 6; i += 1) t.press('DOWN');
    t.press('OK');
    expect(t.page.prayer.value).toBe('dhuhr');
    expect(t.at()).toBe(`${PRAYER_TIME_SCREEN} · rows 0`);
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(2);
    t.press('BACK');
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 6`);
  });

  it('moves the time a minute with LEFT and RIGHT, towards the reading end, up to 30 either way', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    for (let i = 0; i < 4; i += 1) t.press('DOWN');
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
    for (let i = 0; i < 9; i += 1) t.press('DOWN');
    t.press('OK');
    expect(t.page.prayer.value).toBe('isha');
    t.press('OK');
    expect(t.settings.value!.adjust).toEqual({ fajr: 4, isha: -30 });
  });

  it('opens for sunrise too', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    for (let i = 0; i < 5; i += 1) t.press('DOWN');
    t.press('OK', 'RIGHT');
    expect(t.page.prayer.value).toBe('sunrise');
    expect(t.settings.value!.adjust).toEqual({ sunrise: 1 });
  });
});

describe('dispose', () => {
  it('stops following the store', () => {
    const t = setup(chosen(MAKKAH));
    t.page.open();
    t.page.dispose();
    t.settings.value = null;
    expect((t.nav.top.zone('rows') as { count: number }).count).toBe(12);
  });
});

describe('a prayer’s alert (RELAY step 69e2a)', () => {
  /** Settings at Makkah with `more`, the page open on prayer row `row` (4 Fajr … 9 Isha), its page opened. */
  function onPrayer(row: number, more: Partial<PrayerDoc> = {}) {
    const t = setup(chosen(MAKKAH, more));
    t.page.open();
    for (let i = 0; i < row; i += 1) t.press('DOWN');
    t.press('OK');
    const count = (): number => (t.nav.top.zone('rows') as { count: number }).count;
    return { ...t, count };
  }

  it('steps through Off, Notice, Pause and Mute on the alert’s row, towards the reading end, stopping at the ends', () => {
    const t = onPrayer(9);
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
    const t = onPrayer(6, { adjust: { dhuhr: 2 }, alerts: { fajr: { kind: 'mute', minutes: 5 } } });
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
    const t = onPrayer(7);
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
    const t = onPrayer(8, { alerts: { maghrib: { kind: 'pause' } } });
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
    const t = onPrayer(5);
    expect(t.page.prayer.value).toBe('sunrise');
    expect(t.count()).toBe(1);
    t.press('DOWN', 'RIGHT');
    expect(t.settings.value!.adjust).toEqual({ sunrise: 1 });
    expect('alerts' in t.settings.value!).toBe(false);
  });

  it('follows the store while a prayer’s page is open, and stops after Back', () => {
    const t = onPrayer(4);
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
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 4`);
    const top = t.nav.top;
    t.settings.value = chosen(MAKKAH);
    expect(t.nav.top).toBe(top);
    expect((top.zone('rows') as { count: number }).count).toBe(12);
    // The closed page's screen hears no more.
    expect(updates).toEqual([]);
  });

  it('stops following the store at dispose, a prayer’s page open', () => {
    const t = onPrayer(4, { alerts: { fajr: { kind: 'mute' } } });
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
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 1`);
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
    expect(t.at()).toBe(`${PRAYER_SCREEN} · rows 2`);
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
    for (let i = 0; i < 11; i += 1) t.press('DOWN');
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
