import type { ReadonlySignal } from '@preact/signals';
import type { LocatedChannel, Reminder } from '@lablo/data/client';
import type { AlertHandle, AlertHost, AlertWords } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import type { AppI18n } from '../i18n';
import type { Timers } from '../live/live-state';
import type { LifecycleSource } from '../parental/parental';

/**
 * The reminder clock (RELAY step 68b1, architecture.md "Built in step 68b1"): a reminder's alert
 * one minute before its programme, through the alert host (step 62a), while Lablo is open.
 *
 * - **One timer:** for the soonest reminder not yet handled in this run, `REMINDER_LEAD_MS` before
 *   its start (at most `REMINDER_CHECK_MS` ahead: a TV's clock can jump). Set again whenever the
 *   list changes, and when the app comes back from hidden (or relaunches); none while hidden.
 * - **Late is now:** a reminder whose minute has come and whose programme hasn't ended alerts at
 *   once: at the start ("On now" once it has started), back from hidden, after a late timer.
 * - **The channel at alert time** (`find`: the query worker's `located`): gone from the catalog, or
 *   locked now, and the reminder goes with no alert (an alert would show a locked channel's
 *   programme to whoever is watching). The words are fixed when the alert is queued.
 * - **Each alerts once:** Watch plays the channel (`watch`), then the reminder goes (`done`), as
 *   for Dismiss and a timeout (its `until` is the programme's end). `closed` (taken out meanwhile,
 *   or the clock disposed) and `replaced` leave it. A reminder taken out closes its alert; one
 *   added back alerts again.
 */

/** A reminder alerts this long before its programme starts. */
export const REMINDER_LEAD_MS = 60_000;
/** The longest timer the clock sets: it looks again at least this often (a TV's clock can jump). */
export const REMINDER_CHECK_MS = 3_600_000;
/** The alert's buttons: "Watch", "Dismiss" (BACK answers the last). */
export const REMINDER_ACTIONS: readonly string[] = ['watch', 'dismiss'];

const MINUTE = 60_000;

export interface ReminderClockOptions {
  /** Main's reminders, by start then key (the store's list). */
  readonly reminders: ReadonlySignal<readonly Reminder[]>;
  readonly alerts: Pick<AlertHost, 'show'>;
  /** The reminder's channel at alert time (`null`: gone from the catalog, or locked now). */
  readonly find: (reminder: Reminder) => Promise<LocatedChannel | null>;
  /** Watch: plays the channel. */
  readonly watch: (channel: LocatedChannel, reminder: Reminder) => void;
  /** The reminder has alerted (or can't): it goes. */
  readonly done: (reminder: Reminder) => void;
  /** The app hidden and shown (default: none). */
  readonly lifecycle?: LifecycleSource;
  /** Default: `setTimeout`. */
  readonly timers?: Timers;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

export interface ReminderClock {
  /** Hears the list and the app's lifecycle from now on. Only the first call counts. */
  start(): void;
  /** Sets no more timers, and closes its alerts (their reminders stay). */
  dispose(): void;
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The alert's id: one per programme. */
export function reminderAlertId(reminder: Pick<Reminder, 'key' | 'start'>): string {
  return `reminder:${reminder.key}:${reminder.start}`;
}

/** The alert's words: starting in a minute (`soon`) or on now, with the title, the channel's name and the times. */
export function reminderWords(i18n: AppI18n, reminder: Reminder, channel: string, soon: boolean): AlertWords {
  const { t } = i18n;
  const times = `${i18n.time(new Date(reminder.start * MINUTE))} – ${i18n.time(new Date(reminder.end * MINUTE))}`;
  return {
    title: t(soon ? 'reminder.soon' : 'reminder.onNow'),
    message: reminder.title === '' ? t('reminder.untitled', { channel, times }) : t('reminder.message', { title: reminder.title, channel, times }),
    labels: [t('reminder.watch'), t('reminder.dismiss')],
  };
}

export function createReminderClock(options: ReminderClockOptions): ReminderClock {
  const { reminders } = options;
  const timers = options.timers ?? defaultTimers;
  const clock = options.clock ?? Date.now;
  /** The reminders looked up or alerted in this run, by alert id; their alerts while queued. */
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

  const fire = (reminder: Reminder): void => {
    const id = reminderAlertId(reminder);
    handled[id] = true;
    options.find(reminder).then(
      (channel) => {
        // (Taken out meanwhile, or the clock disposed: its id is forgotten. Added back: a newer look-up has it too.)
        if (handled[id] !== true) return;
        const now = clock();
        if (channel === null || reminder.end * MINUTE <= now) {
          options.done(reminder);
          return;
        }
        const soon = now < reminder.start * MINUTE;
        const name = channel.item.name;
        const alert = options.alerts.show({
          id,
          priority: ALERT_PRIORITY.normal,
          actions: REMINDER_ACTIONS,
          text: (i18n) => reminderWords(i18n, reminder, name, soon),
          until: reminder.end * MINUTE,
        });
        handled[id] = alert;
        void alert.answer.then((answer) => {
          if (handled[id] === alert) handled[id] = true;
          if (answer === 'closed' || answer === 'replaced') return;
          if (answer === 'watch') options.watch(channel, reminder);
          options.done(reminder);
        });
      },
      (error: unknown) => console.warn("A reminder's channel could not be looked up", error),
    );
  };

  /**
   * Alerts every reminder whose minute has come, then sets the timer for the next. (Never after
   * `dispose`: it has stopped the timer, the list's subscription and the lifecycle's listener.)
   */
  const arm = (): void => {
    stopTimer();
    if (hidden) return;
    const now = clock();
    const all = reminders.peek();
    for (let i = 0; i < all.length; i += 1) {
      const reminder = all[i]!;
      if (handled[reminderAlertId(reminder)] !== undefined || reminder.end * MINUTE <= now) continue;
      const at = reminder.start * MINUTE - REMINDER_LEAD_MS;
      if (at <= now) {
        fire(reminder);
        continue;
      }
      // (By start: the first whose minute hasn't come is the soonest.)
      timer = timers.set(arm, Math.min(at - now, REMINDER_CHECK_MS));
      return;
    }
  };

  /** The list changed: the ones taken out are forgotten (their alerts closed), then the timer again. */
  const changed = (): void => {
    const kept: Record<string, AlertHandle | true> = {};
    const all = reminders.peek();
    for (let i = 0; i < all.length; i += 1) {
      const id = reminderAlertId(all[i]!);
      if (handled[id] !== undefined) kept[id] = handled[id]!;
    }
    const old = handled;
    handled = kept;
    for (const id of Object.keys(old)) {
      const entry = old[id]!;
      if (kept[id] === undefined && entry !== true) entry.close();
    }
    arm();
  };

  return {
    start(): void {
      if (started || disposed) return;
      started = true;
      unsubscribe = reminders.subscribe(() => changed());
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
