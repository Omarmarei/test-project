import { signal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { AlertedPrayer, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import type { AlertSpec } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import { appI18n } from '../i18n';
import type { Timers } from '../live/live-state';
import { PRAYER_ALERT_ACTIONS, PRAYER_CHECK_MS, createPrayerClock, prayerAlertId, prayerWords } from './prayer-clock';
import { civilDay, prayerDayTimes } from './prayer-store';

/**
 * The prayer clock (RELAY step 69e2a): a card at each alerted prayer's minute, through the alert
 * host, while Lablo shows; late is now within the alert's length; each prayer once a day.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });

const MAKKAH: PrayerDoc = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
};
const withAlerts = (alerts: PrayerDoc['alerts'], more: Partial<PrayerDoc> = {}): PrayerDoc => ({ ...MAKKAH, ...more, alerts });

/** 30 November 2026, 06:00 on the TV's clock. */
const MORNING = new Date(2026, 10, 30, 6, 0).getTime();
const TODAY = civilDay(MORNING);
const TOMORROW = civilDay(MORNING + 24 * HOUR);
/** Today's Dhuhr as the clock alerts it: the shown minute. */
const minuteOf = (ms: number): number => Math.round(ms / MINUTE) * MINUTE;
const DHUHR = minuteOf(prayerDayTimes(MAKKAH, TODAY)!.dhuhr);
const ASR = minuteOf(prayerDayTimes(MAKKAH, TODAY)!.asr);

/** Timers run by hand, with a clock that `advance` moves (as in reminder-clock.test.ts). */
function manualTimers(start: number) {
  let now = start;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: Timers = {
    set: (run, ms) => {
      seq += 1;
      queue.push({ id: seq, at: now + ms, run });
      return seq;
    },
    clear: (handle) => {
      const i = queue.findIndex((t) => t.id === handle);
      if (i !== -1) queue.splice(i, 1);
    },
  };
  return {
    timers,
    now: () => now,
    due: () => queue.map((t) => t.at - now).sort((a, b) => a - b),
    advance(ms: number): void {
      const end = now + ms;
      for (let runs = 0; ; runs++) {
        if (runs > 10_000) throw new Error('The timers ran over 10,000 times in one advance');
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = next.at;
        next.run();
      }
      now = end;
    },
    jump(ms: number): void {
      now += ms;
    },
  };
}

interface Shown {
  readonly spec: AlertSpec;
  answer(id: string): void;
  closed: boolean;
}

function setup(doc: PrayerDoc | null, start: number) {
  const clock = manualTimers(start);
  const settings = signal<PrayerDoc | null>(doc);
  const shown: Shown[] = [];
  const alerts = {
    show: (spec: AlertSpec) => {
      let resolve: (answer: string) => void = () => undefined;
      const answer = new Promise<string>((r) => {
        resolve = r;
      });
      const entry: Shown = { spec, closed: false, answer: (id) => resolve(id) };
      shown.push(entry);
      return {
        answer,
        close: () => {
          entry.closed = true;
          resolve('closed');
        },
      };
    },
  };
  const listeners: Array<(event: LifecycleEvent) => void> = [];
  const prayerClock = createPrayerClock({
    settings,
    alerts,
    timers: clock.timers,
    clock: clock.now,
    lifecycle: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
  });
  const lifecycle = (event: LifecycleEvent): void => {
    for (const listener of listeners.slice()) listener(event);
  };
  return { clock, settings, shown, prayerClock, lifecycle };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('the prayer clock (RELAY step 69e2a)', () => {
  it('names an alert by its prayer and the TV’s date, and gives the card one button', () => {
    expect(prayerAlertId('isha', { year: 2026, month: 11, day: 30 })).toBe('prayer:isha:2026-11-30');
    expect(prayerAlertId('fajr', { year: 2027, month: 2, day: 7 })).toBe('prayer:fajr:2027-2-7');
    expect(PRAYER_ALERT_ACTIONS).toEqual(['dismiss']);
    expect(PRAYER_CHECK_MS).toBe(HOUR);
  });

  it('words the card: the prayer, its time and the city in the page’s language', () => {
    const at = new Date(2026, 10, 30, 12, 9).getTime();
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city)).toEqual({ title: 'Dhuhr', message: `Prayer time: ${en.time(new Date(at))} in Makkah, Saudi Arabia`, labels: ['OK'] });
    expect(prayerWords(ar, 'isha', at, MAKKAH.city)).toEqual({
      title: ar.t('prayer.isha'),
      message: ar.t('prayerAlert.notice', { time: ar.time(new Date(at)), city: 'مكة المكرمة، السعودية' }),
      labels: [ar.t('prayerAlert.ok')],
    });
  });

  it('shows a card at an alerted prayer’s minute, over everything, ending after 10 minutes', () => {
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR - 5 * MINUTE);
    t.prayerClock.start();
    expect(t.shown).toEqual([]);
    expect(t.clock.due()).toEqual([5 * MINUTE]);
    t.clock.advance(5 * MINUTE - 1);
    expect(t.shown).toEqual([]);
    t.clock.advance(1);
    expect(t.shown).toHaveLength(1);
    const { spec } = t.shown[0]!;
    expect(spec).toMatchObject({ id: prayerAlertId('dhuhr', TODAY), priority: ALERT_PRIORITY.high, actions: ['dismiss'], until: DHUHR + 10 * MINUTE });
    expect(spec.text(en)).toEqual(prayerWords(en, 'dhuhr', DHUHR, MAKKAH.city));
  });

  it('looks again at least every hour (a TV’s clock can jump)', () => {
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR - 5 * HOUR);
    t.prayerClock.start();
    expect(t.clock.due()).toEqual([HOUR]);
    t.clock.jump(5 * HOUR - MINUTE);
    t.clock.advance(MINUTE);
    expect(t.shown).toHaveLength(1);
  });

  it('alerts late at once within its length (a pause’s or a mute’s own), and not past it', () => {
    const late = setup(withAlerts({ dhuhr: { kind: 'pause', minutes: 20 } }), DHUHR + 15 * MINUTE);
    late.prayerClock.start();
    expect(late.shown).toHaveLength(1);
    expect(late.shown[0]!.spec.until).toBe(DHUHR + 20 * MINUTE);
    const past = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR + 10 * MINUTE);
    past.prayerClock.start();
    expect(past.shown).toEqual([]);
    // The next is tomorrow's Dhuhr.
    expect(past.clock.due()).toEqual([HOUR]);
  });

  it('alerts only the prayers set, each once a day, then the same prayer tomorrow', async () => {
    const t = setup(withAlerts({ asr: { kind: 'mute' } }), DHUHR - MINUTE);
    t.prayerClock.start();
    t.clock.advance(ASR - DHUHR + 2 * MINUTE);
    expect(t.shown.map((s) => s.spec.id)).toEqual([prayerAlertId('asr', TODAY)]);
    t.shown[0]!.answer('dismiss');
    await flush();
    // A change that keeps the prayer alerted (its minutes moved) brings no second card today.
    t.settings.value = withAlerts({ asr: { kind: 'mute' } }, { adjust: { asr: 1 } });
    expect(t.shown).toHaveLength(1);
    // (Tomorrow's Asr, a minute later with the move, can be a minute later again: within its length.)
    t.clock.advance(24 * HOUR + 3 * MINUTE);
    expect(t.shown.map((s) => s.spec.id)).toEqual([prayerAlertId('asr', TODAY), prayerAlertId('asr', TOMORROW)]);
  });

  it('closes a card whose alert is taken off, and alerts nothing without settings or alerts', () => {
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' }, asr: { kind: 'notice' } }), DHUHR);
    t.prayerClock.start();
    expect(t.shown).toHaveLength(1);
    t.settings.value = withAlerts({ asr: { kind: 'notice' } });
    expect(t.shown[0]!.closed).toBe(true);
    t.settings.value = null;
    expect(t.clock.due()).toEqual([]);
    t.settings.value = MAKKAH;
    expect(t.clock.due()).toEqual([]);
    t.clock.advance(ASR - DHUHR);
    expect(t.shown).toHaveLength(1);
  });

  it('sets no timer while hidden, and alerts late on show', () => {
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR - HOUR);
    t.prayerClock.start();
    t.lifecycle('hidden');
    expect(t.clock.due()).toEqual([]);
    t.clock.jump(HOUR + 3 * MINUTE);
    expect(t.shown).toEqual([]);
    t.lifecycle('visible');
    expect(t.shown).toHaveLength(1);
    expect(t.shown[0]!.spec.until).toBe(DHUHR + 10 * MINUTE);
  });

  it('alerts nothing while hidden, even when the settings change', () => {
    const t = setup(MAKKAH, DHUHR + MINUTE);
    t.prayerClock.start();
    t.lifecycle('hidden');
    t.settings.value = withAlerts({ dhuhr: { kind: 'notice' } });
    expect(t.shown).toEqual([]);
    expect(t.clock.due()).toEqual([]);
    t.lifecycle('visible');
    expect(t.shown).toHaveLength(1);
  });

  it('alerts at the minute the page shows: the time rounded, not cut', () => {
    // A prayer computed 30 seconds or more past its minute (on one of the next days).
    let found: { name: AlertedPrayer; at: number } | null = null;
    for (let d = 0; d < 30 && found === null; d += 1) {
      const times = prayerDayTimes(MAKKAH, civilDay(MORNING + d * 24 * HOUR))!;
      for (const name of ALERTED_PRAYERS) {
        if (times[name] % MINUTE >= 30_000) {
          found = { name, at: times[name] };
          break;
        }
      }
    }
    expect(found).not.toBeNull();
    const { name, at } = found!;
    const cut = Math.floor(at / MINUTE) * MINUTE;
    const t = setup(withAlerts({ [name]: { kind: 'notice' } }), cut - MINUTE);
    t.prayerClock.start();
    t.clock.advance(MINUTE);
    expect(t.shown).toEqual([]);
    t.clock.advance(MINUTE);
    expect(t.shown.map((s) => s.spec.until)).toEqual([cut + MINUTE + 10 * MINUTE]);
  });

  it('alerts a prayer again when its alert, taken off, is put back within its length', () => {
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR);
    t.prayerClock.start();
    expect(t.shown).toHaveLength(1);
    t.settings.value = MAKKAH;
    expect(t.shown[0]!.closed).toBe(true);
    t.clock.advance(2 * MINUTE);
    t.settings.value = withAlerts({ dhuhr: { kind: 'notice' } });
    expect(t.shown).toHaveLength(2);
    expect(t.shown[1]!.spec.until).toBe(DHUHR + 10 * MINUTE);
  });

  it('starts once, and dispose closes its cards and sets no more timers', () => {
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR);
    t.prayerClock.start();
    t.prayerClock.start();
    expect(t.shown).toHaveLength(1);
    t.prayerClock.dispose();
    expect(t.shown[0]!.closed).toBe(true);
    expect(t.clock.due()).toEqual([]);
    t.settings.value = withAlerts({ dhuhr: { kind: 'notice' }, asr: { kind: 'notice' } });
    t.lifecycle('visible');
    expect(t.clock.due()).toEqual([]);
    t.prayerClock.start();
    expect(t.shown).toHaveLength(1);
  });
});
