import type { ReadonlySignal } from '@preact/signals';
import type { CivilDay, HijriAdjust } from '@lablo/core';
import type { AlertedPrayer, PrayerAlert, PrayerCity, PrayerDoc } from '@lablo/data/client';
import type { EngineMute } from '@lablo/player';
import { ALERTED_PRAYERS, PRAYER_ALERT_DEFAULT } from '@lablo/data/client';
import type { AlertHandle, AlertHost, AlertWords } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import type { AppI18n, MessageKey } from '../i18n';
import type { Timers } from '../live/live-state';
import type { LifecycleSource } from '../parental/parental';
import { prayerDayTimes } from './day-times';
import { civilDay } from './prayer-store';

/**
 * The prayer clock (RELAY step 69e2a, architecture.md "Built in step 69e2a"): a card at each
 * alerted prayer's minute, through the alert host (step 62a), while Lablo shows. Modelled on the
 * reminder clock (68b1):
 *
 * - **One timer:** for the next alerted prayer's minute (the minute the page shows: the time
 *   rounded), today's or tomorrow's on the TV's dates, at most `PRAYER_CHECK_MS` ahead (a TV's clock
 *   can jump). Set again when the settings or the Hijri adjust change (step 69f2) and when the app
 *   shows; none while hidden.
 * - **Late is now** within the alert's length: a start or a show 3 minutes after a 10-minute
 *   alert's minute alerts at once, its card ending at the length's end; past it, nothing.
 * - **Once per prayer and day** in the app's run (`prayerAlertId`): a change that keeps a prayer
 *   alerted (its minutes moved, its kind changed) brings no second card that day; one that takes
 *   its alert off closes its card.
 * - **The card** has one button (BACK answers it too), priority high (over a reminder's), and
 *   ends after the alert's length (a notice's 10 minutes, a pause's or a mute's own).
 *
 * Pause and Mute (step 69e2b, architecture.md "Built in step 69e2b"), through `act`:
 *
 * - **Pause:** what plays pauses (`PrayerActs.pause`: a movie, a catch-up, live by 66d's hold, the
 *   live list's preview); the card says until when, with "Resume now". **Mute:** the sound goes
 *   (`mute`: the player's controller, the preview's too), with "Sound on". Nothing playing: the
 *   card is a notice ("OK").
 * - **The mute's rule:** where Lablo can't mute alone (`muteKind` `none`), or where its mute is the
 *   TV's own (`device`) while the screen reader is on (the mute would silence Voice Guide reading
 *   the card), the alert pauses instead and the card says why. The reader is asked at the minute,
 *   for `SCREEN_READER_WAIT_MS` at most (no answer, or `null`: off); the card shows after it.
 * - **The end:** the length's end, the button, BACK, or the alert taken off: the sound comes back,
 *   what was paused plays on (while the pause is still the alert's: the player decides). The app
 *   hiding closes the cards: the sound back at once, nothing played on, no card again on show.
 */

/** The longest timer the clock sets: it looks again at least this often. */
export const PRAYER_CHECK_MS = 3_600_000;
/**
 * What a prayer's card says the alert did (step 69e2b), and its words' key (`prayerAlert.<card>`):
 * nothing (a notice), a pause, a mute, or a pause in a mute's place (the screen reader on where the
 * mute is the TV's own; no mute on this TV).
 */
export type PrayerCard = 'notice' | 'paused' | 'muted' | 'pausedVoice' | 'pausedNoMute';

/** Each card's one button (BACK answers it too): OK, "Resume now" or "Sound on". */
export const PRAYER_ALERT_ACTIONS: Readonly<Record<PrayerCard, readonly string[]>> = {
  notice: ['dismiss'],
  paused: ['resume'],
  muted: ['soundOn'],
  pausedVoice: ['resume'],
  pausedNoMute: ['resume'],
};

/** How long the clock waits for the screen reader's answer before it takes it as off (ms). */
export const SCREEN_READER_WAIT_MS = 500;

const MINUTE = 60_000;
const DAY = 86_400_000;

const PRAYER_KEYS: Readonly<Record<AlertedPrayer, MessageKey>> = {
  fajr: 'prayer.fajr',
  dhuhr: 'prayer.dhuhr',
  asr: 'prayer.asr',
  maghrib: 'prayer.maghrib',
  isha: 'prayer.isha',
};

/** The player's side of a Pause or a Mute (step 69e2b): main's player and its controller. */
export interface PrayerActs {
  /** Pauses what plays (`false`: nothing the alert may pause; the card is a notice). */
  pause(): boolean;
  /** Plays on what `pause` paused, while the pause is still the alert's. */
  resume(): void;
  /** Turns the sound off (`false`: nothing sounds; the card is a notice). */
  mute(): boolean;
  /** Gives back the sound `mute` took. */
  unmute(): void;
  /** What a mute silences here: Lablo's stream, the TV's every sound (Voice Guide's too), or nothing. */
  muteKind(): EngineMute;
  /** Whether the TV's screen reader is on (`null`: it can't tell, taken as off). */
  screenReader(): Promise<boolean | null>;
}

export interface PrayerClockOptions {
  /** Main's prayer settings (the store's). */
  readonly settings: ReadonlySignal<PrayerDoc | null>;
  /** The viewer's Hijri adjust (step 69f2, the store's): Isha's 120 minutes in Ramadan follow it. */
  readonly adjust: ReadonlySignal<HijriAdjust>;
  readonly alerts: Pick<AlertHost, 'show'>;
  /** The app hidden and shown (default: none). */
  readonly lifecycle?: LifecycleSource;
  /** Default: `setTimeout`. */
  readonly timers?: Timers;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
  /** Pause and Mute (step 69e2b; absent: every alert is a notice). */
  readonly act?: PrayerActs;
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

/** A no-break space: a time on the card never breaks between its digits and its day's half ("6:08 ص"). */
const NO_BREAK = String.fromCharCode(0xa0);

/** A time as the card shows it: the page's, unbroken. */
function cardTime(i18n: AppI18n, ms: number): string {
  return i18n.time(new Date(ms)).split(' ').join(NO_BREAK);
}

/** Each card's words and button label. */
const CARD_WORDS: Readonly<Record<PrayerCard, readonly [MessageKey, MessageKey]>> = {
  notice: ['prayerAlert.notice', 'prayerAlert.ok'],
  paused: ['prayerAlert.paused', 'prayerAlert.resume'],
  muted: ['prayerAlert.muted', 'prayerAlert.soundOn'],
  pausedVoice: ['prayerAlert.pausedVoice', 'prayerAlert.resume'],
  pausedNoMute: ['prayerAlert.pausedNoMute', 'prayerAlert.resume'],
};

/** The card's words: the prayer, its time and the city, in the page's language; what the alert did, until `until`. */
export function prayerWords(i18n: AppI18n, name: AlertedPrayer, at: number, city: PrayerCity, card: PrayerCard = 'notice', until = at): AlertWords {
  const { t } = i18n;
  const label = i18n.locale.language === 'ar' ? city.label.ar : city.label.en;
  const [message, button] = CARD_WORDS[card];
  return { title: t(PRAYER_KEYS[name]), message: t(message, { time: cardTime(i18n, at), city: label, until: cardTime(i18n, until) }), labels: [t(button)] };
}

/** How long an alert's card stays, in minutes: a pause's or a mute's own, else the default (a notice never keeps minutes: `prayerOf`). */
function lengthOf(alert: PrayerAlert): number {
  return alert.minutes ?? PRAYER_ALERT_DEFAULT;
}

/** A prayer alerted in this run (step 69e2b): its card, what it did, and whether that has ended. */
interface Alerted {
  /** `null` while the clock waits for the screen reader. */
  card: AlertHandle | null;
  did: PrayerCard;
  /** Its end came (an answer, a hide, dispose, the alert taken off while the reader answers): nothing more to do. */
  over: boolean;
}

export function createPrayerClock(options: PrayerClockOptions): PrayerClock {
  const { settings, act } = options;
  const timers = options.timers ?? defaultTimers;
  const clock = options.clock ?? Date.now;
  /** The prayers alerted in this run, by alert id. */
  let handled: Record<string, Alerted> = {};
  let timer: unknown = null;
  let hidden = false;
  let started = false;
  let disposed = false;
  let unsubscribe: (() => void) | null = null;
  let unadjust: (() => void) | null = null;
  let unlisten: (() => void) | null = null;

  const stopTimer = (): void => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  /** The alert's end gives back what it took: the sound, and (`resume`) what it paused. */
  const undo = (entry: Alerted, resume: boolean): void => {
    entry.over = true;
    if (entry.did === 'muted') act!.unmute();
    else if (entry.did !== 'notice' && resume) act!.resume();
  };

  /** Whether the TV's screen reader is on, waiting `SCREEN_READER_WAIT_MS` at most (then off; `null` is off). */
  const readerOn = (): Promise<boolean> =>
    new Promise((resolve) => {
      // (A promise answers once: a late answer, or the cap after one, changes nothing.)
      const done = (on: boolean): void => {
        timers.clear(cap);
        resolve(on);
      };
      const cap = timers.set(() => done(false), SCREEN_READER_WAIT_MS);
      act!.screenReader().then(
        (on) => done(on === true),
        () => done(false),
      );
    });

  const fire = (id: string, name: AlertedPrayer, alert: PrayerAlert, at: number, until: number, city: PrayerCity): void => {
    const entry: Alerted = { card: null, did: 'notice', over: false };
    handled[id] = entry;
    const show = (did: PrayerCard): void => {
      entry.did = did;
      const card = options.alerts.show({
        id,
        priority: ALERT_PRIORITY.high,
        actions: PRAYER_ALERT_ACTIONS[did],
        text: (i18n) => prayerWords(i18n, name, at, city, did, until),
        until,
      });
      entry.card = card;
      // The length's end, the button or BACK (its button), the alert taken off: what it took comes back.
      void card.answer.then(() => {
        if (!entry.over) undo(entry, true);
      });
    };
    if (act === undefined || alert.kind === 'notice') show('notice');
    else if (alert.kind === 'pause') show(act.pause() ? 'paused' : 'notice');
    else {
      const kind = act.muteKind();
      if (kind === 'none') show(act.pause() ? 'pausedNoMute' : 'notice');
      else if (kind === 'stream') show(act.mute() ? 'muted' : 'notice');
      else {
        // The TV's own mute would silence Voice Guide reading the card: with it on, a pause instead.
        void readerOn().then((on) => {
          if (entry.over) return;
          if (on) show(act.pause() ? 'pausedVoice' : 'notice');
          else show(act.mute() ? 'muted' : 'notice');
        });
      }
    }
  };

  /** Alerts every prayer whose minute has come within its length, then sets the timer for the next. */
  const arm = (): void => {
    stopTimer();
    const doc = settings.peek();
    if (hidden || doc === null || doc.alerts === undefined) return;
    const now = clock();
    let next = Infinity;
    for (const day of [civilDay(now), civilDay(now + DAY)]) {
      const times = prayerDayTimes(doc, day, options.adjust.peek());
      if (times === null) continue;
      for (let i = 0; i < ALERTED_PRAYERS.length; i += 1) {
        const name = ALERTED_PRAYERS[i]!;
        const alert = doc.alerts[name];
        if (alert === undefined) continue;
        const id = prayerAlertId(name, day);
        const at = Math.round(times[name] / MINUTE) * MINUTE;
        const until = at + lengthOf(alert) * MINUTE;
        if (handled[id] !== undefined || until <= now) continue;
        if (at <= now) fire(id, name, alert, at, until, doc.city);
        else if (at < next) next = at;
      }
    }
    if (next !== Infinity) timer = timers.set(arm, Math.min(next - now, PRAYER_CHECK_MS));
  };

  /** The settings changed: a card whose prayer is no longer alerted closes (its end comes); then the timer again. */
  const changed = (): void => {
    const alerts = settings.peek()?.alerts;
    for (const id of Object.keys(handled)) {
      const entry = handled[id]!;
      const name = id.split(':')[1] as AlertedPrayer;
      if (alerts?.[name] !== undefined) continue;
      delete handled[id];
      // Waiting for the screen reader: its answer acts on nothing.
      if (entry.card === null) entry.over = true;
      else entry.card.close();
    }
    arm();
  };

  /**
   * The app hides, or the clock ends: each card closes, the sound comes back at once, and nothing
   * paused plays on (the player's own hide rules). A prayer whose card showed isn't alerted again;
   * one still waiting for the screen reader is (late is now on show).
   */
  const endAll = (): void => {
    for (const id of Object.keys(handled)) {
      const entry = handled[id]!;
      if (entry.over) continue;
      if (entry.card === null) {
        entry.over = true;
        delete handled[id];
        continue;
      }
      undo(entry, false);
      entry.card.close();
    }
  };

  return {
    start(): void {
      if (started || disposed) return;
      started = true;
      unsubscribe = settings.subscribe(() => changed());
      // The Hijri adjust (step 69f2) moves Isha on Ramadan's first day and the day after its last: the timer again.
      unadjust = options.adjust.subscribe(() => arm());
      if (options.lifecycle !== undefined) {
        unlisten = options.lifecycle((event) => {
          hidden = event === 'hidden';
          if (!hidden) {
            arm();
            return;
          }
          stopTimer();
          endAll();
        });
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stopTimer();
      unsubscribe?.();
      unadjust?.();
      unlisten?.();
      endAll();
      handled = {};
    },
  };
}
