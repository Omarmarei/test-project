import type { ReadonlySignal } from '@preact/signals';
import type { CivilDay } from '@lablo/core';
import type { AlertedPrayer, PrayerAlert, PrayerCity, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS, PRAYER_ALERT_DEFAULT } from '@lablo/data/client';
import type { AlertHandle, AlertHost, AlertWords } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import type { AppI18n, MessageKey } from '../i18n';
import type { Timers } from '../live/live-state';
import type { LifecycleSource } from '../parental/parental';
import { civilDay, prayerDayTimes } from './prayer-store';

/**
 * The prayer clock (RELAY step 69e2a, architecture.md "Built in step 69e2a"): a card at each
 * alerted prayer's minute, through the alert host (step 62a), while Lablo shows. Modelled on the
 * reminder clock (68b1):
 *
 * - **One timer:** for the next alerted prayer's minute (the minute the page shows: the time
 *   rounded), today's or tomorrow's on the TV's dates, at most `PRAYER_CHECK_MS` ahead (a TV's clock
 *   can jump). Set again when the settings change and when the app shows; none while hidden.
 * - **Late is now** within the alert's length: a start or a show 3 minutes after a 10-minute
 *   alert's minute alerts at once, its card ending at the length's end; past it, nothing.
 * - **Once per prayer and day** in the app's run (`prayerAlertId`): a change that keeps a prayer
 *   alerted (its minutes moved, its kind changed) brings no second card that day; one that takes
 *   its alert off closes its card.
 * - **The card** has one button (OK; BACK answers it too), priority high (over a reminder's), and
 *   ends after the alert's length (a notice's 10 minutes, a pause's or a mute's own). Pause and Mute
 *   show it as a notice does until step 69e2b pauses and mutes.
 */

/** The longest timer the clock sets: it looks again at least this often. */
export const PRAYER_CHECK_MS = 3_600_000;
/** The card's one button: OK. */
export const PRAYER_ALERT_ACTIONS: readonly string[] = ['dismiss'];

const MINUTE = 60_000;
const DAY = 86_400_000;

const PRAYER_KEYS: Readonly<Record<AlertedPrayer, MessageKey>> = {
  fajr: 'prayer.fajr',
  dhuhr: 'prayer.dhuhr',
  asr: 'prayer.asr',
  maghrib: 'prayer.maghrib',
  isha: 'prayer.isha',
};

export interface PrayerClockOptions {
  /** Main's prayer settings (the store's). */
  readonly settings: ReadonlySignal<PrayerDoc | null>;
  readonly alerts: Pick<AlertHost, 'show'>;
  /** The app hidden and shown (default: none). */
  readonly lifecycle?: LifecycleSource;
  /** Default: `setTimeout`. */
  readonly timers?: Timers;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

export interface PrayerClock {
  /** Hears the settings and the app's lifecycle from now on. Only the first call counts. */
  start(): void;
  /** Sets no more timers, and closes its cards. */
  dispose(): void;
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The alert's id: one per prayer and TV date. */
export function prayerAlertId(name: AlertedPrayer, day: CivilDay): string {
  return `prayer:${name}:${day.year}-${day.month}-${day.day}`;
}

/** The card's words: the prayer, its time and the city, in the page's language. */
export function prayerWords(i18n: AppI18n, name: AlertedPrayer, at: number, city: PrayerCity): AlertWords {
  const { t } = i18n;
  const label = i18n.locale.language === 'ar' ? city.label.ar : city.label.en;
  return { title: t(PRAYER_KEYS[name]), message: t('prayerAlert.notice', { time: i18n.time(new Date(at)), city: label }), labels: [t('prayerAlert.ok')] };
}

/** How long an alert's card stays, in minutes: a notice's default, a pause's or a mute's own. */
function lengthOf(alert: PrayerAlert): number {
  return alert.kind === 'notice' ? PRAYER_ALERT_DEFAULT : (alert.minutes ?? PRAYER_ALERT_DEFAULT);
}

export function createPrayerClock(options: PrayerClockOptions): PrayerClock {
  const { settings } = options;
  const timers = options.timers ?? defaultTimers;
  const clock = options.clock ?? Date.now;
  /** The prayers alerted in this run, by alert id: their cards while they show. */
  let handled: Record<string, AlertHandle | true> = {};
  let timer: unknown = null;
  let hidden = false;
  let started = false;
  let disposed = false;
  let unsubscribe: (() => void) | null = null;
  let unlisten: (() => void) | null = null;

  const stopTimer = (): void => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  const fire = (id: string, name: AlertedPrayer, at: number, until: number, city: PrayerCity): void => {
    const card = options.alerts.show({
      id,
      priority: ALERT_PRIORITY.high,
      actions: PRAYER_ALERT_ACTIONS,
      text: (i18n) => prayerWords(i18n, name, at, city),
      until,
    });
    handled[id] = card;
    void card.answer.then(() => {
      if (handled[id] === card) handled[id] = true;
    });
  };

  /** Alerts every prayer whose minute has come within its length, then sets the timer for the next. */
  const arm = (): void => {
    stopTimer();
    const doc = settings.peek();
    if (hidden || doc === null || doc.alerts === undefined) return;
    const now = clock();
    let next = Infinity;
    for (const day of [civilDay(now), civilDay(now + DAY)]) {
      const times = prayerDayTimes(doc, day);
      if (times === null) continue;
      for (let i = 0; i < ALERTED_PRAYERS.length; i += 1) {
        const name = ALERTED_PRAYERS[i]!;
        const alert = doc.alerts[name];
        if (alert === undefined) continue;
        const id = prayerAlertId(name, day);
        const at = Math.round(times[name] / MINUTE) * MINUTE;
        const until = at + lengthOf(alert) * MINUTE;
        if (handled[id] !== undefined || until <= now) continue;
        if (at <= now) fire(id, name, at, until, doc.city);
        else if (at < next) next = at;
      }
    }
    if (next !== Infinity) timer = timers.set(arm, Math.min(next - now, PRAYER_CHECK_MS));
  };

  /** The settings changed: a card whose prayer is no longer alerted closes; then the timer again. */
  const changed = (): void => {
    const alerts = settings.peek()?.alerts;
    for (const id of Object.keys(handled)) {
      const entry = handled[id]!;
      const name = id.split(':')[1] as AlertedPrayer;
      if (alerts?.[name] !== undefined) continue;
      delete handled[id];
      if (entry !== true) entry.close();
    }
    arm();
  };

  return {
    start(): void {
      if (started || disposed) return;
      started = true;
      unsubscribe = settings.subscribe(() => changed());
      if (options.lifecycle !== undefined) {
        unlisten = options.lifecycle((event) => {
          hidden = event === 'hidden';
          if (hidden) stopTimer();
          else arm();
        });
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stopTimer();
      unsubscribe?.();
      unlisten?.();
      const old = handled;
      handled = {};
      for (const id of Object.keys(old)) {
        const entry = old[id]!;
        if (entry !== true) entry.close();
      }
    },
  };
}
