import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { AsrSchool, CivilDay, HighLatitudeRule, HijriAdjust, HijriDate, Prayer, PrayerTimes } from '@lablo/core';
import { hijriFromCivil } from '@lablo/core';
import type { AlertedPrayer, HijriDoc, PrayerAlert, PrayerAlertKind, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS, PRAYER_ADJUST_MAX, PRAYER_ALERT_DEFAULT, PRAYER_ALERT_KINDS, PRAYER_ALERT_MINUTES, PRAYER_METHOD_NAMES } from '@lablo/data/client';
import type { Navigator, Screen, ScreenSpec, ZoneSpec } from '@lablo/ui';
import type { CityChoice } from '../cities/city-picker';
import { prayerDayTimes } from '../prayer/day-times';
import { civilDay } from '../prayer/prayer-store';
import type { ValueEnds } from './player-settings';
import { endsOf, nextValue, stepOf, switchEnds } from './player-settings';
import { SETTINGS_VISIBLE } from './settings-window';

/**
 * Settings › "Prayer times" (RELAY step 69e1, architecture.md "Built in step 69e1"): the city
 * the times are for, how they are computed, and today's six times; a prayer's page moves its time.
 *
 *   city     "Choose your city" until one is chosen (then the page's only row); then the city's
 *            row as the picker showed it. OK opens the picker (main's host: cities.js's loading
 *            screen the first time). Back in the picker keeps everything; the city set again
 *            changes nothing; a new city brings its country's method and drops the minutes (they
 *            followed the old city's mosque), keeping Asr and the far-north rule.
 *   alertAll (step 96t, ux-pass G5) the five prayers' alert at once: Off, Notice, Pause, Mute; "Mixed"
 *            while they differ, which no key sets (LEFT gives Off; OK and RIGHT give Notice). A
 *            prayer's own length of a pause or a mute stays its own.
 *   fajr … isha   today's times (sunrise among them); OK opens the prayer's page
 *   calc     (step 96t) "Calculation": OK opens its page (`PRAYER_CALC_SCREEN`), today's five times
 *            over the rows that decide them:
 *              method   core's eight methods
 *              school   Asr: standard (Shafi'i, Maliki, Hanbali), Hanafi
 *              far      the far-north rule: the middle of the night, a seventh of it, the twilight
 *                       angle. Only for a city at `FAR_NORTH_LAT` or nearer a pole, or while a
 *                       rule other than the first is stored (it moves the times anywhere).
 *   hijri    (step 69f2) the Hijri date beside the clock: Off, On; its line says today's date
 *   hijriAdjust      a day behind Umm al-Qura's table, as it, a day ahead (the times and the
 *            Ramadan countdowns follow it). These two show before a city is chosen too.
 *
 * Step 69h (Omar, 2026-11-30: prayer features can be turned off):
 *
 *   enabled  the prayer feature: Off, On (row 0, always). Off leaves it the page's only row and
 *            hides the times, the alerts, the Hijri date and the countdowns everywhere (main's
 *            store gives its readers nothing), keeping every setting. The page opens on the
 *            city's row while on (OK picks a city, as before), on the switch while off.
 *   countdown        the Ramadan countdowns: Off, On (with a city; on stored as no field).
 *   remove   "Remove the city" (with a city; the last row): OK asks first (`PRAYER_REMOVE_SCREEN`,
 *            "Cancel" focused); "Remove" takes the prayer settings out (the city, the method,
 *            the minutes, the alerts, the countdown's switch), keeps the Hijri date's and the
 *            switch, and puts the focus on the city's row.
 *
 * The value rows change as "Player"'s do (`nextValue`): OK goes round, LEFT and RIGHT step towards
 * the reading end and stop at the ends. A prayer's page has "Move the time": whole minutes from
 * -`PRAYER_ADJUST_MAX` to +`PRAYER_ADJUST_MAX`; then (step 69e2a, not Sunrise) "Alert": Off, Notice,
 * Pause, Mute; and "For" while a pause or a mute is chosen: its length (`PRAYER_ALERT_MINUTES`). The
 * zone follows the rows. A new city keeps the alerts (the viewer's habit, not the mosque's).
 *
 * Every change goes to main's store whole (`PrayerHost.set`), which shows it at once. The times
 * are core's for the TV's local date (`civilDay`), read at each opening and each change; the rows
 * follow the store while the page is open (a write that failed can take the city away again).
 */

export const PRAYER_SCREEN = 'prayer-times';
/** A prayer's page, over the prayer times. */
export const PRAYER_TIME_SCREEN = 'prayer-time';
/** "Calculation", over the prayer times (step 96t). */
export const PRAYER_CALC_SCREEN = 'prayer-calc';
/** "Remove the city"'s question, over the prayer times (step 69h). */
export const PRAYER_REMOVE_SCREEN = 'prayer-remove';
/** The question's buttons: "Remove", then "Cancel" (which has the focus). */
export const REMOVE_YES = 0;
export const REMOVE_NO = 1;

/**
 * The page's rows (their order is step 96t's): the switch (step 69h), the city, every prayer's
 * alert, the six times, "Calculation", the Hijri date's two (step 69f2), the countdown and the
 * removal (step 69h).
 */
export type PrayerPageRow = 'enabled' | 'city' | 'alertAll' | Prayer | 'calc' | 'hijri' | 'hijriAdjust' | 'countdown' | 'remove';
export const PRAYER_ROWS: readonly PrayerPageRow[] = ['enabled', 'city', 'alertAll', 'fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha', 'calc', 'hijri', 'hijriAdjust', 'countdown', 'remove'];
/** The page's rows while no city is chosen: the date needs none (step 69f2). */
export const NO_CITY_ROWS: readonly PrayerPageRow[] = ['enabled', 'city', 'hijri', 'hijriAdjust'];
/** The page's rows while the prayer feature is off (step 69h): the switch alone. */
export const OFF_ROWS: readonly PrayerPageRow[] = ['enabled'];
/** The city's row while on: the page opens on it. */
const CITY_ROW = 1;

/** "Calculation"'s rows (step 96t), and those with no far-north rule to choose. */
export type PrayerCalcRow = 'method' | 'school' | 'far';
export const CALC_ROWS: readonly PrayerCalcRow[] = ['method', 'school', 'far'];
export const NEAR_CALC_ROWS: readonly PrayerCalcRow[] = ['method', 'school'];
/** A row of either page. */
export type PrayerRow = PrayerPageRow | PrayerCalcRow;

/** Degrees from the equator where twilight can last all night in summer: the far-north rule shows from here. */
export const FAR_NORTH_LAT = 48;

/** "Calculation"'s rows for `doc`: the far-north rule where it can matter, or where one is stored (see the module's comment). */
export function calcRowsOf(doc: PrayerDoc | null): readonly PrayerCalcRow[] {
  return doc !== null && (Math.abs(doc.city.latitude) >= FAR_NORTH_LAT || doc.highLatitude !== undefined) ? CALC_ROWS : NEAR_CALC_ROWS;
}

/** An Off / On row's values (the switch, the countdown, the Hijri date): off first. */
export const SWITCH_CHOICES: readonly boolean[] = [false, true];
/** "Hijri date"'s values: off first (the default). */
export const HIJRI_SHOW_CHOICES: readonly boolean[] = SWITCH_CHOICES;
/** "Adjust the Hijri date"'s values: a day behind, as the table (the default), a day ahead. */
export const HIJRI_ADJUST_CHOICES: readonly HijriAdjust[] = [-1, 0, 1];

/** Asr's values: standard first (the default). */
export const SCHOOL_CHOICES: readonly AsrSchool[] = ['shafii', 'hanafi'];
/** The far-north rules: the middle of the night first (the default). */
export const FAR_CHOICES: readonly HighLatitudeRule[] = ['middle', 'seventh', 'angle'];

/** "Move the time"'s values: whole minutes, earliest first. */
export const MOVE_CHOICES: readonly number[] = (() => {
  const out: number[] = [];
  for (let n = -PRAYER_ADJUST_MAX; n <= PRAYER_ADJUST_MAX; n += 1) out.push(n);
  return out;
})();

/** A prayer's page's rows: its minutes, its alert (step 69e2a), the alert's length. */
export type PrayerTimeRow = 'move' | 'alert' | 'for';

/** "Alert"'s values: Off (no entry) first, then the alerts. */
export type PrayerAlertChoice = 'off' | PrayerAlertKind;
export const ALERT_CHOICES: readonly PrayerAlertChoice[] = ['off', ...PRAYER_ALERT_KINDS];

/** What "Alert for all prayers" shows (step 96t): the five prayers' one alert, or that they differ. */
export function alertOfAll(doc: PrayerDoc): PrayerAlertChoice | 'mixed' {
  const kinds = ALERTED_PRAYERS.map((name): PrayerAlertChoice => doc.alerts?.[name]?.kind ?? 'off');
  return kinds.every((kind) => kind === kinds[0]) ? kinds[0]! : 'mixed';
}

const MOVE_ONLY: readonly PrayerTimeRow[] = ['move'];
const WITH_ALERT: readonly PrayerTimeRow[] = ['move', 'alert'];
const WITH_LENGTH: readonly PrayerTimeRow[] = ['move', 'alert', 'for'];

/** Prayer `name`'s page's rows with `alert` set: Sunrise has no alert; "For" only for a pause or a mute. */
export function prayerTimeRows(name: Prayer, alert: PrayerAlert | undefined): readonly PrayerTimeRow[] {
  if (name === 'sunrise') return MOVE_ONLY;
  return alert === undefined || alert.kind === 'notice' ? WITH_ALERT : WITH_LENGTH;
}

/** Row `row`'s value's place among what LEFT and RIGHT step it through (step 96s, G3); `null`: they don't (the city, a prayer's time, "Calculation", the removal). */
export function prayerValueEnds(row: PrayerRow, doc: PrayerDoc | null, hijri: HijriDoc, enabled: boolean): ValueEnds | null {
  if (row === 'enabled') return switchEnds(enabled);
  if (row === 'hijri') return switchEnds(hijri.show === true);
  if (row === 'hijriAdjust') return endsOf(HIJRI_ADJUST_CHOICES, hijri.adjust ?? 0);
  if (doc === null) return null;
  // ("Mixed" is none of the choices: at neither end.)
  if (row === 'alertAll') return endsOf<PrayerAlertChoice | 'mixed'>(ALERT_CHOICES, alertOfAll(doc));
  if (row === 'method') return endsOf(PRAYER_METHOD_NAMES, doc.method);
  if (row === 'school') return endsOf(SCHOOL_CHOICES, doc.asr ?? 'shafii');
  if (row === 'far') return endsOf(FAR_CHOICES, doc.highLatitude ?? 'middle');
  return row === 'countdown' ? switchEnds(doc.countdown !== false) : null;
}

/** The same for a prayer's page's row: its minutes, its alert, the alert's length. */
export function timeValueEnds(row: PrayerTimeRow, minutes: number, alert: PrayerAlert | undefined): ValueEnds {
  if (row === 'move') return endsOf(MOVE_CHOICES, minutes);
  if (row === 'alert') return endsOf(ALERT_CHOICES, alert === undefined ? 'off' : alert.kind);
  return endsOf(PRAYER_ALERT_MINUTES, alert?.minutes ?? PRAYER_ALERT_DEFAULT);
}

/** What main gives (step 69e1): its prayer store, and the city picker's host. */
export interface PrayerHost {
  /** The settings as main's store shows them (`null`: no city chosen). */
  readonly settings: ReadonlySignal<PrayerDoc | null>;
  /** New settings, whole: the store shows them at once and writes them. */
  set(next: PrayerDoc | null): void;
  /** The Hijri date's settings as main's store shows them (step 69f2; `{}`: the defaults). */
  readonly hijri: ReadonlySignal<HijriDoc>;
  /** New Hijri settings, whole: the store shows them at once and writes them. */
  setHijri(next: HijriDoc): void;
  /** The prayer feature on (step 69h), as main's store shows it. */
  readonly enabled: ReadonlySignal<boolean>;
  /** The prayer feature on or off: the store shows it at once and writes it. */
  setEnabled(on: boolean): void;
  /** Opens the city picker; `answer` gets the pick, or null on Back. */
  pick(answer: (choice: CityChoice | null) => void): void;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

export interface PrayerPage {
  /**
   * The page's screen while it is open (its view binds to it, not to the top screen: the picker's
   * loading screen and the picker go over it).
   */
  readonly screen: ReadonlySignal<Screen | null>;
  /** The store's settings. */
  readonly settings: ReadonlySignal<PrayerDoc | null>;
  /** The store's Hijri settings (step 69f2). */
  readonly hijri: ReadonlySignal<HijriDoc>;
  /** The prayer feature on (step 69h). */
  readonly enabled: ReadonlySignal<boolean>;
  /** Today's Hijri date with the adjust, shown or not (`null`: outside the table). */
  readonly hijriDate: ReadonlySignal<HijriDate | null>;
  /** The rows on show: the switch alone while off; no settings or times until a city is chosen. */
  readonly rows: ReadonlySignal<readonly PrayerPageRow[]>;
  /** The TV's date the times are for (read at each opening and each change). */
  readonly day: ReadonlySignal<CivilDay>;
  /** Today's times with the minutes (`null`: no city, or the maths can't). */
  readonly times: ReadonlySignal<PrayerTimes | null>;
  /** Today's times as computed, without the minutes. */
  readonly computed: ReadonlySignal<PrayerTimes | null>;
  /** The prayer whose page was opened last. */
  readonly prayer: ReadonlySignal<Prayer | null>;
  /** That prayer's page's rows (step 69e2a). */
  readonly timeRows: ReadonlySignal<readonly PrayerTimeRow[]>;
  /** "Calculation"'s rows, as its last opening found them (step 96t: they stay while it is open). */
  readonly calcRows: ReadonlySignal<readonly PrayerCalcRow[]>;
  /** Opens the page over the settings. */
  open(): void;
  /** Stops following the store. */
  dispose(): void;
}

/** Whether `row` is one of the six times. */
export function isPrayer(row: PrayerRow | undefined): row is Prayer {
  return row === 'fajr' || row === 'sunrise' || row === 'dhuhr' || row === 'asr' || row === 'maghrib' || row === 'isha';
}

/** `doc` with prayer `name` moved to `minutes` (0: not moved); no `adjust` once no prayer is moved. */
function moved(doc: PrayerDoc, name: Prayer, minutes: number): PrayerDoc {
  const adjust: Partial<Record<Prayer, number>> = { ...doc.adjust };
  if (minutes === 0) delete adjust[name];
  else adjust[name] = minutes;
  const out: PrayerDoc = { ...doc, adjust };
  if (Object.keys(adjust).length === 0) delete out.adjust;
  return out;
}

/** `doc` with prayer `name`'s alert `alert` (`null`: Off); no `alerts` once none is set. */
function alerted(doc: PrayerDoc, name: AlertedPrayer, alert: PrayerAlert | null): PrayerDoc {
  const alerts: Partial<Record<AlertedPrayer, PrayerAlert>> = { ...doc.alerts };
  if (alert === null) delete alerts[name];
  else alerts[name] = alert;
  const out: PrayerDoc = { ...doc, alerts };
  if (Object.keys(alerts).length === 0) delete out.alerts;
  return out;
}

/** A pause or a mute of `minutes` (the default stored as none). */
function lasting(kind: PrayerAlertKind, minutes: number): PrayerAlert {
  return minutes === PRAYER_ALERT_DEFAULT ? { kind } : { kind, minutes };
}

/** `choice` as an alert in `was`'s place (`null`: Off): a pause's length goes to a mute, and back. */
function chosenAlert(choice: PrayerAlertChoice, was: PrayerAlert | undefined): PrayerAlert | null {
  if (choice === 'off') return null;
  return choice === 'notice' ? { kind: choice } : lasting(choice, was?.minutes ?? PRAYER_ALERT_DEFAULT);
}

export function createPrayerPage(nav: Navigator, host: PrayerHost): PrayerPage {
  const clock = host.clock ?? Date.now;
  const { settings, hijri, enabled } = host;
  const day = signal<CivilDay>(civilDay(clock()));
  const prayer = signal<Prayer | null>(null);
  const screen = signal<Screen | null>(null);
  const rows = computed(() => (!enabled.value ? OFF_ROWS : settings.value === null ? NO_CITY_ROWS : PRAYER_ROWS));
  const adjust = computed<HijriAdjust>(() => hijri.value.adjust ?? 0);
  const times = computed(() => (settings.value === null ? null : prayerDayTimes(settings.value, day.value, adjust.value)));
  const computedTimes = computed(() => (settings.value === null ? null : prayerDayTimes(settings.value, day.value, adjust.value, false)));
  const hijriDate = computed(() => hijriFromCivil(day.value, adjust.value));
  const timeRows = computed(() => {
    const name = prayer.value;
    if (name === null) return MOVE_ONLY;
    return prayerTimeRows(name, name === 'sunrise' ? undefined : settings.value?.alerts?.[name]);
  });
  const calcRows = signal<readonly PrayerCalcRow[]>(NEAR_CALC_ROWS);
  let unfollow: (() => void) | null = null;
  let unfollowTime: (() => void) | null = null;

  const zone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: SETTINGS_VISIBLE });

  /** Stores `next` (the times are read for the TV's date again); `null` takes the settings out (step 69h). */
  const store = (next: PrayerDoc | null): void => {
    day.value = civilDay(clock());
    host.set(next);
  };

  /** Stores the Hijri settings `next` (the date and the times read for the TV's date again). */
  const storeHijri = (next: HijriDoc): void => {
    day.value = civilDay(clock());
    host.setHijri(next);
  };

  /** "Hijri date" or its adjust moved by `step` (step 69f2): with or without a city. */
  const changeHijri = (row: 'hijri' | 'hijriAdjust', step: 0 | 1 | -1): void => {
    const now = hijri.peek();
    const out: HijriDoc = { ...now };
    if (row === 'hijri') {
      const on = now.show === true;
      const next = nextValue(HIJRI_SHOW_CHOICES, on, step);
      if (next === on) return;
      if (next) out.show = true;
      else delete out.show;
    } else {
      const was = now.adjust ?? 0;
      const next = nextValue(HIJRI_ADJUST_CHOICES, was, step);
      if (next === was) return;
      if (next === 0) delete out.adjust;
      else out.adjust = next;
    }
    storeHijri(out);
  };

  const pickCity = (): void => {
    host.pick((choice) => {
      const doc = settings.peek();
      if (choice === null || (doc !== null && doc.city.id === choice.city.id)) return;
      const next: PrayerDoc = { city: choice.city, method: choice.method };
      if (doc?.asr !== undefined) next.asr = doc.asr;
      if (doc?.highLatitude !== undefined) next.highLatitude = doc.highLatitude;
      if (doc?.alerts !== undefined) next.alerts = doc.alerts;
      if (doc?.countdown !== undefined) next.countdown = doc.countdown;
      store(next);
    });
  };

  /** Every prayer's alert moved by `step` (step 96t), in one write; from "Mixed", LEFT is Off and the rest Notice. */
  const changeAll = (doc: PrayerDoc, step: 0 | 1 | -1): void => {
    const now = alertOfAll(doc);
    const next = now === 'mixed' ? (step === -1 ? 'off' : 'notice') : nextValue(ALERT_CHOICES, now, step);
    if (next === now) return;
    let out = doc;
    for (const name of ALERTED_PRAYERS) out = alerted(out, name, chosenAlert(next, doc.alerts?.[name]));
    store(out);
  };

  /** Row `row`'s value moved by `step` (OK: 0, round the values; LEFT/RIGHT: towards an end). */
  const change = (row: PrayerRow | undefined, step: 0 | 1 | -1): void => {
    if (row === 'hijri' || row === 'hijriAdjust') {
      changeHijri(row, step);
      return;
    }
    if (row === 'enabled') {
      const on = enabled.peek();
      const next = nextValue(SWITCH_CHOICES, on, step);
      if (next !== on) host.setEnabled(next);
      return;
    }
    const doc = settings.peek();
    if (doc === null) return;
    if (row === 'alertAll') changeAll(doc, step);
    else if (row === 'method') {
      const method = nextValue(PRAYER_METHOD_NAMES, doc.method, step);
      if (method !== doc.method) store({ ...doc, method });
    } else if (row === 'school') {
      const asr = doc.asr ?? 'shafii';
      const next = nextValue(SCHOOL_CHOICES, asr, step);
      if (next === asr) return;
      const out: PrayerDoc = { ...doc };
      if (next === 'hanafi') out.asr = 'hanafi';
      else delete out.asr;
      store(out);
    } else if (row === 'far') {
      const rule = doc.highLatitude ?? 'middle';
      const next = nextValue(FAR_CHOICES, rule, step);
      if (next === rule) return;
      const out: PrayerDoc = { ...doc };
      if (next === 'middle') delete out.highLatitude;
      else out.highLatitude = next;
      store(out);
    } else if (row === 'countdown') {
      const shown = doc.countdown !== false;
      const next = nextValue(SWITCH_CHOICES, shown, step);
      if (next === shown) return;
      const out: PrayerDoc = { ...doc };
      if (next) delete out.countdown;
      else out.countdown = false;
      store(out);
    }
  };

  /** The open prayer's minutes moved by `step`. */
  const move = (step: 0 | 1 | -1): void => {
    const doc = settings.peek();
    const name = prayer.peek();
    if (doc === null || name === null) return;
    const minutes = doc.adjust?.[name] ?? 0;
    const next = nextValue(MOVE_CHOICES, minutes, step);
    if (next !== minutes) store(moved(doc, name, next));
  };

  /** The open prayer's alert moved by `step` along Off, Notice, Pause, Mute; a pause's length goes to a mute, and back. */
  const changeAlert = (step: 0 | 1 | -1): void => {
    const doc = settings.peek();
    const name = prayer.peek();
    if (doc === null || name === null || name === 'sunrise') return;
    const alert = doc.alerts?.[name];
    const now: PrayerAlertChoice = alert?.kind ?? 'off';
    const next = nextValue(ALERT_CHOICES, now, step);
    if (next === now) return;
    store(alerted(doc, name, chosenAlert(next, alert)));
  };

  /** The open prayer's pause or mute made `step` longer or shorter. */
  const changeLength = (step: 0 | 1 | -1): void => {
    const doc = settings.peek();
    const name = prayer.peek();
    if (doc === null || name === null || name === 'sunrise') return;
    const alert = doc.alerts?.[name];
    if (alert === undefined || alert.kind === 'notice') return;
    const minutes = alert.minutes ?? PRAYER_ALERT_DEFAULT;
    const next = nextValue(PRAYER_ALERT_MINUTES, minutes, step);
    if (next !== minutes) store(alerted(doc, name, lasting(alert.kind, next)));
  };

  /** The prayer's page's row `index` moved by `step`. */
  const changeTime = (index: number, step: 0 | 1 | -1): void => {
    const row = timeRows.peek()[index];
    if (row === 'move') move(step);
    else if (row === 'alert') changeAlert(step);
    else if (row === 'for') changeLength(step);
  };

  const openPrayer = (name: Prayer): void => {
    prayer.value = name;
    const opened = nav.push({
      id: PRAYER_TIME_SCREEN,
      zones: [zone(timeRows.peek().length)],
      onIntent: (intent, focus) => {
        if (intent === 'BACK') {
          unfollowTime?.();
          unfollowTime = null;
          nav.pop();
          return true;
        }
        if (intent !== 'LEFT' && intent !== 'RIGHT') return false;
        changeTime(focus.index, stepOf(intent, focus.dir));
        return true;
      },
      onSelect: (focus) => changeTime(focus.index, 0),
    });
    // (`subscribe` calls at once: the count is the opening's already.) "For" comes and goes with the alert.
    unfollowTime = timeRows.subscribe((list) => opened.update(zone(list.length)));
  };

  /** "Calculation" (step 96t): the method, Asr and, where it matters, the far-north rule. */
  const openCalc = (): void => {
    calcRows.value = calcRowsOf(settings.peek());
    nav.push({
      id: PRAYER_CALC_SCREEN,
      zones: [zone(calcRows.peek().length)],
      onIntent: (intent, focus) => {
        if (intent === 'BACK') {
          nav.pop();
          return true;
        }
        if (intent !== 'LEFT' && intent !== 'RIGHT') return false;
        change(calcRows.peek()[focus.index], stepOf(intent, focus.dir));
        return true;
      },
      onSelect: (focus) => change(calcRows.peek()[focus.index], 0),
    });
  };

  /** "Remove the city" (step 69h): asks first, "Cancel" focused; "Remove" takes the settings out, the focus on the city's row. */
  const askRemove = (): void => {
    const asked = nav.push({
      id: PRAYER_REMOVE_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        nav.pop();
        return true;
      },
      onSelect: (focus) => {
        nav.pop();
        if (focus.index !== REMOVE_YES) return;
        store(null);
        // (The rows follow the store at once: the city's row is there to take the focus.)
        screen.peek()?.focus('rows', CITY_ROW);
      },
    });
    // The safe answer first: the city, the minutes and the alerts can't be had back by this page.
    asked.focus('actions', REMOVE_NO);
  };

  const close = (): void => {
    unfollow?.();
    unfollow = null;
    screen.value = null;
    nav.pop();
  };

  const spec: ScreenSpec = {
    id: PRAYER_SCREEN,
    zones: [zone(1)],
    onIntent: (intent, focus) => {
      if (intent === 'BACK') {
        close();
        return true;
      }
      if (intent !== 'LEFT' && intent !== 'RIGHT') return false;
      // (The city's row, the times and "Calculation" have no value: nothing moves.)
      change(rows.peek()[focus.index], stepOf(intent, focus.dir));
      return true;
    },
    onSelect: (focus) => {
      const row = rows.peek()[focus.index];
      if (row === 'city') pickCity();
      else if (isPrayer(row)) openPrayer(row);
      else if (row === 'calc') openCalc();
      else if (row === 'remove') askRemove();
      else change(row, 0);
    },
  };

  return {
    screen,
    settings,
    hijri,
    enabled,
    hijriDate,
    rows,
    day,
    times,
    computed: computedTimes,
    prayer,
    timeRows,
    calcRows,
    open(): void {
      day.value = civilDay(clock());
      const opened = nav.push({ ...spec, zones: [zone(rows.peek().length)] });
      // (Step 69h: the switch is row 0; while on, the page opens on the city's row below it.)
      if (enabled.peek()) opened.focus('rows', CITY_ROW);
      screen.value = opened;
      // (`subscribe` calls at once: the count is the opening's already.)
      unfollow = rows.subscribe((list) => opened.update(zone(list.length)));
    },
    dispose(): void {
      unfollow?.();
      unfollow = null;
      unfollowTime?.();
      unfollowTime = null;
    },
  };
}
