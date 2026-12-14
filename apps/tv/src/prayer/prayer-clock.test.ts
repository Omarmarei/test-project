import { signal } from '@preact/signals';
import type { HijriAdjust } from '@lablo/core';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { EngineMute } from '@lablo/player';
import type { AlertedPrayer, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import type { AlertSpec } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import { appI18n } from '../i18n';
import type { Timers } from '../live/live-state';
import type { PrayerActs } from './prayer-clock';
import { PRAYER_ALERT_ACTIONS, PRAYER_CHECK_MS, SCREEN_READER_WAIT_MS, createPrayerClock, prayerAlertId, prayerWords } from './prayer-clock';
import { prayerDayTimes } from './day-times';
import { civilDay } from './prayer-store';

/**
 * The prayer clock (RELAY step 69e2a): a card at each alerted prayer's minute, through the alert
 * host, while Lablo shows; late is now within the alert's length; each prayer once a day.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const en = appI18n('en-US', { isolate: false });
/** A time as the card shows it: no break between its digits and its day's half. */
const cardTime = (i18n: typeof en, ms: number): string => i18n.time(new Date(ms)).split(' ').join(String.fromCharCode(0xa0));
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
const DHUHR = minuteOf(prayerDayTimes(MAKKAH, TODAY, 0)!.dhuhr);
const ASR = minuteOf(prayerDayTimes(MAKKAH, TODAY, 0)!.asr);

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

function setup(doc: PrayerDoc | null, start: number, act?: PrayerActs, hijri: HijriAdjust = 0) {
  const clock = manualTimers(start);
  const settings = signal<PrayerDoc | null>(doc);
  const adjust = signal<HijriAdjust>(hijri);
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
    adjust,
    alerts,
    timers: clock.timers,
    clock: clock.now,
    ...(act === undefined ? {} : { act }),
    lifecycle: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
  });
  const lifecycle = (event: LifecycleEvent): void => {
    for (const listener of listeners.slice()) listener(event);
  };
  return { clock, settings, adjust, shown, prayerClock, lifecycle };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('the prayer clock (RELAY step 69e2a)', () => {
  it("follows the Hijri adjust (step 69f2): Isha 90 minutes after Maghrib on the table's 1 Ramadan with -1, 120 with 0, armed again when it changes", () => {
    const day = { year: 2027, month: 2, day: 8 };
    const doc = withAlerts({ isha: { kind: 'notice' } });
    const table = minuteOf(prayerDayTimes(doc, day, 0)!.isha);
    const viewer = minuteOf(prayerDayTimes(doc, day, -1)!.isha);
    expect(table - viewer).toBe(30 * MINUTE);
    const start = viewer - 20 * MINUTE;
    const t = setup(doc, start, undefined, -1);
    t.prayerClock.start();
    expect(t.clock.due()).toEqual([20 * MINUTE]);
    t.adjust.value = 0;
    expect(t.clock.due()).toEqual([50 * MINUTE]);
    t.clock.advance(20 * MINUTE);
    expect(t.shown).toEqual([]);
    t.clock.advance(30 * MINUTE);
    expect(t.shown.map((s) => s.spec.id)).toEqual(['prayer:isha:2027-2-8']);
    // Back to -1 after the card: Isha's minute already alerted that day, nothing again.
    t.adjust.value = -1;
    expect(t.shown.length).toBe(1);
    t.prayerClock.dispose();
    // Disposed: an adjust changing sets no timer.
    t.adjust.value = 0;
    t.settings.value = withAlerts({ isha: { kind: 'notice' } }, { method: 'mwl' });
    expect(t.clock.due()).toEqual([]);
  });

  it('names an alert by its prayer and the TV’s date, and gives the card one button', () => {
    expect(prayerAlertId('isha', { year: 2026, month: 11, day: 30 })).toBe('prayer:isha:2026-11-30');
    expect(prayerAlertId('fajr', { year: 2027, month: 2, day: 7 })).toBe('prayer:fajr:2027-2-7');
    expect(PRAYER_ALERT_ACTIONS.notice).toEqual(['dismiss']);
    expect(PRAYER_CHECK_MS).toBe(HOUR);
  });

  it('words the card: the prayer, its time and the city in the page’s language', () => {
    const at = new Date(2026, 10, 30, 12, 9).getTime();
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city)).toEqual({ title: 'Dhuhr', message: `Prayer time: ${cardTime(en, at)} in Makkah, Saudi Arabia`, labels: ['OK'] });
    expect(prayerWords(ar, 'isha', at, MAKKAH.city)).toEqual({
      title: ar.t('prayer.isha'),
      message: ar.t('prayerAlert.notice', { time: cardTime(ar, at), city: 'مكة المكرمة، السعودية' }),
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
      const times = prayerDayTimes(MAKKAH, civilDay(MORNING + d * 24 * HOUR), 0)!;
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

/** The player's side as the clock sees it (step 69e2b), with a log of each call. */
function fakeActs(kind: EngineMute = 'stream') {
  const log: string[] = [];
  const state = {
    /** Something plays: a pause or a mute takes. */
    playing: true,
    kind,
    /** The screen reader's answer: `wait` holds it until the test calls `answer`, `fail` rejects. */
    reader: false as boolean | null | 'wait' | 'fail',
    answer: (_on: boolean | null): void => undefined,
  };
  const acts: PrayerActs = {
    pause: () => {
      log.push('pause');
      return state.playing;
    },
    resume: () => {
      log.push('resume');
    },
    mute: () => {
      log.push('mute');
      return state.playing;
    },
    unmute: () => {
      log.push('unmute');
    },
    muteKind: () => {
      log.push('kind');
      return state.kind;
    },
    screenReader: () => {
      log.push('reader');
      const reader = state.reader;
      if (reader === 'fail') return Promise.reject(new Error('no answer'));
      if (reader !== 'wait') return Promise.resolve(reader);
      return new Promise<boolean | null>((resolve) => {
        state.answer = resolve;
      });
    },
  };
  return { acts, log, state };
}

describe('the prayer clock: Pause and Mute (RELAY step 69e2b)', () => {
  const at = new Date(2026, 10, 30, 12, 9).getTime();
  const until = at + 15 * MINUTE;
  const city = 'Makkah, Saudi Arabia';

  it('gives each card its one button and words: OK, "Resume now" or "Sound on"', () => {
    expect(PRAYER_ALERT_ACTIONS).toEqual({ notice: ['dismiss'], paused: ['resume'], muted: ['soundOn'], pausedVoice: ['resume'], pausedNoMute: ['resume'] });
    const [time, end] = [cardTime(en, at), cardTime(en, until)];
    expect(time).toMatch(/^12:09.PM$/);
    expect(time).not.toContain(' ');
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city, 'paused', until)).toEqual({ title: 'Dhuhr', message: `Prayer time: ${time} in ${city}. Paused until ${end}`, labels: ['Resume now'] });
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city, 'muted', until)).toEqual({ title: 'Dhuhr', message: `Prayer time: ${time} in ${city}. Sound off until ${end}`, labels: ['Sound on'] });
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city, 'pausedVoice', until)).toEqual({
      title: 'Dhuhr',
      message: `Prayer time: ${time} in ${city}. Paused until ${end}: muting would silence Voice Guide too`,
      labels: ['Resume now'],
    });
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city, 'pausedNoMute', until)).toEqual({
      title: 'Dhuhr',
      message: `Prayer time: ${time} in ${city}. Paused until ${end}: this TV can't mute Lablo alone`,
      labels: ['Resume now'],
    });
    // A notice's words are 69e2a's, whatever the end.
    expect(prayerWords(en, 'dhuhr', at, MAKKAH.city, 'notice', until)).toEqual(prayerWords(en, 'dhuhr', at, MAKKAH.city));
    expect(prayerWords(ar, 'isha', at, MAKKAH.city, 'pausedVoice', until)).toEqual({
      title: ar.t('prayer.isha'),
      message: ar.t('prayerAlert.pausedVoice', { time: cardTime(ar, at), city: 'مكة المكرمة، السعودية', until: cardTime(ar, until) }),
      labels: [ar.t('prayerAlert.resume')],
    });
    expect(SCREEN_READER_WAIT_MS).toBe(500);
  });

  it('pauses at a Pause alert’s minute, and plays on at its length’s end', async () => {
    const f = fakeActs();
    const t = setup(withAlerts({ dhuhr: { kind: 'pause', minutes: 15 } }), DHUHR - MINUTE, f.acts);
    t.prayerClock.start();
    t.clock.advance(MINUTE - 1);
    expect(f.log).toEqual([]);
    t.clock.advance(1);
    expect(f.log).toEqual(['pause']);
    const { spec } = t.shown[0]!;
    expect(spec).toMatchObject({ actions: ['resume'], until: DHUHR + 15 * MINUTE, priority: ALERT_PRIORITY.high });
    expect(spec.text(en)).toEqual(prayerWords(en, 'dhuhr', DHUHR, MAKKAH.city, 'paused', DHUHR + 15 * MINUTE));
    await flush();
    expect(f.log).toEqual(['pause']);
    t.shown[0]!.answer('timeout');
    await flush();
    expect(f.log).toEqual(['pause', 'resume']);
  });

  it('plays on early on "Resume now" (BACK answers it too), once', async () => {
    const f = fakeActs();
    const t = setup(withAlerts({ dhuhr: { kind: 'pause' } }), DHUHR, f.acts);
    t.prayerClock.start();
    t.shown[0]!.answer('resume');
    await flush();
    t.shown[0]!.answer('timeout');
    await flush();
    expect(f.log).toEqual(['pause', 'resume']);
  });

  it('shows a Pause or a Mute with nothing playing as a notice, and its end does nothing', async () => {
    for (const kind of ['pause', 'mute'] as const) {
      const f = fakeActs();
      f.state.playing = false;
      const t = setup(withAlerts({ dhuhr: { kind } }), DHUHR, f.acts);
      t.prayerClock.start();
      const { spec } = t.shown[0]!;
      expect(spec.actions).toEqual(['dismiss']);
      expect(spec.text(en)).toEqual(prayerWords(en, 'dhuhr', DHUHR, MAKKAH.city));
      // A notice stays its length: a mute's or a pause's own.
      expect(spec.until).toBe(DHUHR + 10 * MINUTE);
      t.shown[0]!.answer('dismiss');
      await flush();
      expect(f.log).toEqual(kind === 'pause' ? ['pause'] : ['kind', 'mute']);
    }
  });

  it('never acts for a Notice, nor without the player’s side', () => {
    const f = fakeActs();
    const t = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR, f.acts);
    t.prayerClock.start();
    expect(f.log).toEqual([]);
    expect(t.shown[0]!.spec.actions).toEqual(['dismiss']);
    const u = setup(withAlerts({ dhuhr: { kind: 'pause' } }), DHUHR);
    u.prayerClock.start();
    expect(u.shown[0]!.spec.actions).toEqual(['dismiss']);
  });

  it('mutes where the mute is Lablo’s stream’s, and gives the sound back at the end or on "Sound on"', async () => {
    const f = fakeActs('stream');
    const t = setup(withAlerts({ dhuhr: { kind: 'mute', minutes: 5 } }), DHUHR, f.acts);
    t.prayerClock.start();
    expect(f.log).toEqual(['kind', 'mute']);
    const { spec } = t.shown[0]!;
    expect(spec.actions).toEqual(['soundOn']);
    expect(spec.text(en)).toEqual(prayerWords(en, 'dhuhr', DHUHR, MAKKAH.city, 'muted', DHUHR + 5 * MINUTE));
    t.shown[0]!.answer('soundOn');
    await flush();
    expect(f.log).toEqual(['kind', 'mute', 'unmute']);
  });

  it('pauses instead where this TV can’t mute Lablo alone', async () => {
    const f = fakeActs('none');
    const t = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, f.acts);
    t.prayerClock.start();
    expect(f.log).toEqual(['kind', 'pause']);
    const { spec } = t.shown[0]!;
    expect(spec.actions).toEqual(['resume']);
    expect(spec.text(en)).toEqual(prayerWords(en, 'dhuhr', DHUHR, MAKKAH.city, 'pausedNoMute', DHUHR + 10 * MINUTE));
    t.shown[0]!.answer('timeout');
    await flush();
    expect(f.log).toEqual(['kind', 'pause', 'resume']);
  });

  it('asks the screen reader where the mute is the TV’s: on, it pauses instead; off or unknown, it mutes', async () => {
    const on = fakeActs('device');
    on.state.reader = true;
    const t = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, on.acts);
    t.prayerClock.start();
    // The card waits for the answer.
    expect(t.shown).toEqual([]);
    await flush();
    expect(on.log).toEqual(['kind', 'reader', 'pause']);
    expect(t.shown[0]!.spec.actions).toEqual(['resume']);
    expect(t.shown[0]!.spec.text(en)).toEqual(prayerWords(en, 'dhuhr', DHUHR, MAKKAH.city, 'pausedVoice', DHUHR + 10 * MINUTE));
    expect(t.clock.due()).toEqual([HOUR]);
    t.shown[0]!.answer('resume');
    await flush();
    expect(on.log).toEqual(['kind', 'reader', 'pause', 'resume']);
    for (const reader of [false, null, 'fail'] as const) {
      const off = fakeActs('device');
      off.state.reader = reader;
      const u = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, off.acts);
      u.prayerClock.start();
      await flush();
      expect(off.log).toEqual(['kind', 'reader', 'mute']);
      expect(u.shown[0]!.spec.actions).toEqual(['soundOn']);
    }
  });

  it('waits at most SCREEN_READER_WAIT_MS for the reader, then takes it as off', async () => {
    const f = fakeActs('device');
    f.state.reader = 'wait';
    const t = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, f.acts);
    t.prayerClock.start();
    t.clock.advance(SCREEN_READER_WAIT_MS - 1);
    await flush();
    expect(t.shown).toEqual([]);
    t.clock.advance(1);
    await flush();
    expect(f.log).toEqual(['kind', 'reader', 'mute']);
    expect(t.shown).toHaveLength(1);
    // A late answer changes nothing.
    f.state.answer(true);
    await flush();
    expect(f.log).toEqual(['kind', 'reader', 'mute']);
    expect(t.shown).toHaveLength(1);
    expect(t.clock.due()).toEqual([HOUR - SCREEN_READER_WAIT_MS]);
    // An answer in time clears the wait.
    const g = fakeActs('device');
    g.state.reader = 'wait';
    const u = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, g.acts);
    u.prayerClock.start();
    g.state.answer(false);
    await flush();
    expect(u.shown).toHaveLength(1);
    expect(u.clock.due()).toEqual([HOUR]);
  });

  it('closes its cards when the app hides: the sound back at once, nothing played on, no card again on show', async () => {
    const f = fakeActs();
    const t = setup(withAlerts({ dhuhr: { kind: 'mute' }, asr: { kind: 'pause' } }), DHUHR, f.acts);
    t.prayerClock.start();
    t.lifecycle('hidden');
    expect(t.shown[0]!.closed).toBe(true);
    expect(f.log).toEqual(['kind', 'mute', 'unmute']);
    await flush();
    t.lifecycle('visible');
    expect(t.shown).toHaveLength(1);
    t.clock.advance(ASR - DHUHR);
    expect(f.log).toEqual(['kind', 'mute', 'unmute', 'pause']);
    t.lifecycle('hidden');
    await flush();
    expect(t.shown[1]!.closed).toBe(true);
    expect(f.log).toEqual(['kind', 'mute', 'unmute', 'pause']);
    t.lifecycle('visible');
    expect(t.shown).toHaveLength(2);
    // A notice's card goes too.
    const u = setup(withAlerts({ dhuhr: { kind: 'notice' } }), DHUHR, fakeActs().acts);
    u.prayerClock.start();
    u.lifecycle('hidden');
    expect(u.shown[0]!.closed).toBe(true);
  });

  it('drops an alert whose reader answer comes after a hide: it alerts late on show', async () => {
    const f = fakeActs('device');
    f.state.reader = 'wait';
    const t = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, f.acts);
    t.prayerClock.start();
    t.lifecycle('hidden');
    f.state.answer(false);
    await flush();
    expect(t.shown).toEqual([]);
    expect(f.log).toEqual(['kind', 'reader']);
    f.state.reader = false;
    t.clock.jump(2 * MINUTE);
    t.lifecycle('visible');
    await flush();
    expect(f.log).toEqual(['kind', 'reader', 'kind', 'reader', 'mute']);
    expect(t.shown).toHaveLength(1);
  });

  it('ends the act when the alert is taken off while its card shows, or while the reader answers', async () => {
    const f = fakeActs();
    const t = setup(withAlerts({ dhuhr: { kind: 'pause' } }), DHUHR, f.acts);
    t.prayerClock.start();
    t.settings.value = MAKKAH;
    await flush();
    expect(f.log).toEqual(['pause', 'resume']);
    const g = fakeActs('device');
    g.state.reader = 'wait';
    const u = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, g.acts);
    u.prayerClock.start();
    u.settings.value = MAKKAH;
    g.state.answer(false);
    await flush();
    expect(g.log).toEqual(['kind', 'reader']);
    expect(u.shown).toEqual([]);
  });

  it('gives the sound back at dispose, and plays nothing on', async () => {
    const f = fakeActs();
    const t = setup(withAlerts({ dhuhr: { kind: 'mute' }, asr: { kind: 'pause' } }), DHUHR, f.acts);
    t.prayerClock.start();
    t.shown[0]!.answer('soundOn');
    await flush();
    t.clock.advance(ASR - DHUHR);
    expect(f.log).toEqual(['kind', 'mute', 'unmute', 'pause']);
    t.prayerClock.dispose();
    await flush();
    expect(t.shown[1]!.closed).toBe(true);
    expect(f.log).toEqual(['kind', 'mute', 'unmute', 'pause']);
    const g = fakeActs();
    const u = setup(withAlerts({ dhuhr: { kind: 'mute' } }), DHUHR, g.acts);
    u.prayerClock.start();
    u.prayerClock.dispose();
    await flush();
    expect(g.log).toEqual(['kind', 'mute', 'unmute']);
  });
});
