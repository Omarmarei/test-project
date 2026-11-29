import { signal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { LocatedChannel, Reminder } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AlertSpec } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import { appI18n } from '../i18n';
import type { Timers } from '../live/live-state';
import { REMINDER_ACTIONS, REMINDER_CHECK_MS, REMINDER_LEAD_MS, createReminderClock, reminderAlertId, reminderWords } from './reminder-clock';

const MINUTE = 60_000;
/** Now: epoch minute 29,000,000 (2025), 20 seconds in. */
const NOW = 29_000_000;
const T0 = NOW * MINUTE + 20_000;
const at = (key: string, start: number, title = `P ${start}`, length = 30): Reminder => ({ key, start, end: start + length, title });
const channelOf = (key: string, name = `Channel ${key}`): LocatedChannel =>
  ({ src: 's1', kind: 'live', gen: 1, catIdx: 0, chunk: 0, slot: 0, item: { key, name } }) as unknown as LocatedChannel;

/** Timers run by hand, with a clock that `advance` moves (as in backup-schedule.test.ts). */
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
      // A timer that sets itself again at the same time would run for ever: fail instead (step 68f's mutants).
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
    /** The clock moves with no timer run (the TV's clock set, or a hidden app's timers held). */
    jump(ms: number): void {
      now += ms;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

interface Shown {
  readonly spec: AlertSpec;
  answer(id: string): void;
  closed: boolean;
}

function setup(list: Reminder[], options: { found?: (r: Reminder) => Promise<LocatedChannel | null>; start?: number } = {}) {
  const clock = manualTimers(options.start ?? T0);
  const reminders = signal<readonly Reminder[]>(list);
  const shown: Shown[] = [];
  const alerts = {
    show: (spec: AlertSpec) => {
      let resolve: (answer: string) => void = () => undefined;
      const answer = new Promise<string>((r) => {
        resolve = r;
      });
      const entry: Shown = {
        spec,
        closed: false,
        answer: (id) => resolve(id),
      };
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
  const finds: Reminder[] = [];
  const find = vi.fn((r: Reminder) => {
    finds.push(r);
    return options.found === undefined ? Promise.resolve(channelOf(r.key)) : options.found(r);
  });
  const watch = vi.fn();
  // The store takes a done reminder out of its list.
  const done = vi.fn((r: Reminder) => {
    reminders.value = reminders.value.filter((x) => x.key !== r.key || x.start !== r.start);
  });
  const listeners: ((event: LifecycleEvent) => void)[] = [];
  const lifecycle = (listener: (event: LifecycleEvent) => void) => {
    listeners.push(listener);
    return () => {
      const i = listeners.indexOf(listener);
      if (i !== -1) listeners.splice(i, 1);
    };
  };
  const reminderClock = createReminderClock({ reminders, alerts, find, watch, done, lifecycle, timers: clock.timers, clock: clock.now });
  const emit = (event: LifecycleEvent): void => {
    for (const l of listeners.slice()) l(event);
  };
  return { clock, reminders, shown, find, finds, watch, done, reminderClock, emit, listeners };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the reminder alert (RELAY step 68b1)', () => {
  it('names each reminder by its channel and start', () => {
    expect(reminderAlertId(at('x:s1:live:0-1', 600))).toBe('reminder:x:s1:live:0-1:600');
    expect(REMINDER_ACTIONS).toEqual(['watch', 'dismiss']);
    expect(REMINDER_LEAD_MS).toBe(MINUTE);
  });

  it('says it starts in a minute, or is on now, with the title, the channel and the times, in en and ar', () => {
    const r = at('k', NOW + 1, 'Evening News', 60);
    for (const locale of ['en-US', 'ar-SA']) {
      const i18n = appI18n(locale, { isolate: false });
      const times = `${i18n.time(new Date((NOW + 1) * MINUTE))} – ${i18n.time(new Date((NOW + 61) * MINUTE))}`;
      const soon = reminderWords(i18n, r, 'Channel One', true);
      const now = reminderWords(i18n, r, 'Channel One', false);
      const untitled = reminderWords(i18n, { ...r, title: '' }, 'Channel One', true);
      if (locale === 'en-US') {
        expect(soon).toEqual({ title: 'Starting in 1 minute', message: `Evening News on Channel One, ${times}.`, labels: ['Watch', 'Dismiss'] });
        expect(now).toEqual({ title: 'On now', message: `Evening News on Channel One, ${times}.`, labels: ['Watch', 'Dismiss'] });
        expect(untitled.message).toBe(`A programme on Channel One, ${times}.`);
      } else {
        expect(soon).toEqual({ title: 'يبدأ بعد دقيقة', message: `Evening News على Channel One، ${times}.`, labels: ['شاهد', 'تجاهل'] });
        expect(now.title).toBe('يُعرض الآن');
        expect(untitled.message).toBe(`برنامج على Channel One، ${times}.`);
      }
    }
  });
});

describe('the reminder clock (RELAY step 68b1)', () => {
  it("sets one timer for the soonest reminder's minute before, and alerts then through the host", async () => {
    const t = setup([at('b', NOW + 30), at('a', NOW + 10, 'Evening News', 45)]);
    // (The store keeps them by start: the list is read as given.)
    t.reminders.value = [at('a', NOW + 10, 'Evening News', 45), at('b', NOW + 30)];
    t.reminderClock.start();
    expect(t.clock.due()).toEqual([(NOW + 10) * MINUTE - REMINDER_LEAD_MS - T0]);
    t.clock.advance((NOW + 9) * MINUTE - T0 - 1);
    await flush();
    expect(t.find).not.toHaveBeenCalled();
    t.clock.advance(1);
    await flush();
    expect(t.finds).toEqual([at('a', NOW + 10, 'Evening News', 45)]);
    expect(t.shown).toHaveLength(1);
    const spec = t.shown[0]!.spec;
    expect(spec).toMatchObject({ id: reminderAlertId(at('a', NOW + 10)), priority: ALERT_PRIORITY.normal, actions: ['watch', 'dismiss'], until: (NOW + 55) * MINUTE });
    expect(spec.text(appI18n('en-US', { isolate: false }))).toMatchObject({ title: 'Starting in 1 minute' });
    expect(spec.text(appI18n('en-US', { isolate: false })).message).toMatch(/^Evening News on Channel a, /);
    // The next one's timer is set already.
    expect(t.clock.due()).toEqual([(NOW + 29) * MINUTE - t.clock.now()]);
  });

  it('plays the channel on Watch, then the reminder goes; Dismiss and a timeout only take it out', async () => {
    const t = setup([at('a', NOW + 1), at('b', NOW + 1), at('c', NOW + 1)]);
    t.reminderClock.start();
    await flush();
    expect(t.shown.map((s) => s.spec.id)).toEqual(['a', 'b', 'c'].map((k) => reminderAlertId(at(k, NOW + 1))));
    t.shown[0]!.answer('watch');
    await flush();
    expect(t.watch).toHaveBeenCalledTimes(1);
    expect(t.watch).toHaveBeenCalledWith(channelOf('a'), at('a', NOW + 1));
    expect(t.done).toHaveBeenCalledWith(at('a', NOW + 1));
    t.shown[1]!.answer('dismiss');
    t.shown[2]!.answer('timeout');
    await flush();
    expect(t.watch).toHaveBeenCalledTimes(1);
    expect(t.done.mock.calls.map((c) => (c[0] as Reminder).key)).toEqual(['a', 'b', 'c']);
    expect(t.reminders.value).toEqual([]);
  });

  it('leaves the reminder on a replaced answer', async () => {
    const t = setup([at('a', NOW + 1)]);
    t.reminderClock.start();
    await flush();
    t.shown[0]!.answer('replaced');
    await flush();
    expect(t.done).not.toHaveBeenCalled();
    expect(t.watch).not.toHaveBeenCalled();
  });

  it('alerts at once for one whose minute has come: in its minute before, and on air ("On now")', async () => {
    // At T0 (20 s into minute NOW): `soon` starts next minute, `onAir` started 10 minutes ago.
    const t = setup([at('onAir', NOW - 10), at('soon', NOW + 1), at('later', NOW + 2)]);
    t.reminderClock.start();
    await flush();
    const en = appI18n('en-US', { isolate: false });
    expect(t.shown.map((s) => [s.spec.id, s.spec.text(en).title])).toEqual([
      [reminderAlertId(at('onAir', NOW - 10)), 'On now'],
      [reminderAlertId(at('soon', NOW + 1)), 'Starting in 1 minute'],
    ]);
    expect(t.clock.due()).toEqual([(NOW + 1) * MINUTE - T0]);
    // The words stay as they were queued once the programme starts.
    t.clock.advance(40_000);
    expect(t.shown[1]!.spec.text(en).title).toBe('Starting in 1 minute');
  });

  it('never alerts for one that has ended, and alerts each once while it waits for its answer', async () => {
    const t = setup([at('ended', NOW - 30, 'Old', 30), at('a', NOW + 1)]);
    t.reminderClock.start();
    await flush();
    expect(t.finds.map((r) => r.key)).toEqual(['a']);
    // A new list with the same ones (the store read them again): no second alert.
    t.reminders.value = [at('a', NOW + 1)];
    t.clock.advance(MINUTE);
    await flush();
    expect(t.finds.map((r) => r.key)).toEqual(['a']);
    expect(t.shown).toHaveLength(1);
    expect(t.clock.due()).toEqual([]);
    // One whose programme ends at this very moment has ended.
    const edge = setup([at('edge', NOW - 30, 'Edge', 30)], { start: NOW * MINUTE });
    edge.reminderClock.start();
    await flush();
    expect(edge.find).not.toHaveBeenCalled();
  });

  it("doesn't alert, and takes the reminder out, when its channel isn't found (gone, or locked now)", async () => {
    const t = setup([at('gone', NOW + 1), at('a', NOW + 5)], { found: (r) => Promise.resolve(r.key === 'gone' ? null : channelOf(r.key)) });
    t.reminderClock.start();
    await flush();
    expect(t.shown).toEqual([]);
    expect(t.done).toHaveBeenCalledWith(at('gone', NOW + 1));
    expect(t.reminders.value).toEqual([at('a', NOW + 5)]);
    expect(t.clock.due()).toEqual([(NOW + 4) * MINUTE - T0]);
  });

  it('keeps the reminder when the look-up fails, with no alert in this run', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup([at('a', NOW + 1)], { found: () => Promise.reject(new Error('worker gone')) });
    t.reminderClock.start();
    await flush();
    expect(t.shown).toEqual([]);
    expect(t.done).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    t.reminders.value = [at('a', NOW + 1)];
    await flush();
    expect(t.find).toHaveBeenCalledTimes(1);
  });

  it('drops one taken out while its channel is looked up, or ended meanwhile', async () => {
    let answer: (c: LocatedChannel | null) => void = () => undefined;
    const t = setup([at('a', NOW + 1), at('b', NOW - 29, 'Ends soon', 30)], {
      found: (r) => (r.key === 'a' ? new Promise((resolve) => (answer = resolve)) : new Promise((resolve) => setTimeout(() => resolve(channelOf(r.key)), 0))),
    });
    t.reminderClock.start();
    t.reminders.value = [at('b', NOW - 29, 'Ends soon', 30)];
    answer(channelOf('a'));
    await flush();
    expect(t.shown).toEqual([]);
    expect(t.done).not.toHaveBeenCalled();
    // `b` ends at NOW + 1: past by the time its look-up answers.
    t.clock.jump(MINUTE);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await flush();
    expect(t.shown).toEqual([]);
    expect(t.done).toHaveBeenCalledWith(at('b', NOW - 29, 'Ends soon', 30));
  });

  it('closes the alert of one taken out while it waits, and alerts again for one added back', async () => {
    const t = setup([at('a', NOW + 1)]);
    t.reminderClock.start();
    await flush();
    expect(t.shown).toHaveLength(1);
    // OK on "Reminder set" in the details while the alert waits behind another, or the gate.
    t.reminders.value = [];
    await flush();
    expect(t.shown[0]!.closed).toBe(true);
    expect(t.done).not.toHaveBeenCalled();
    t.reminders.value = [at('a', NOW + 1)];
    await flush();
    expect(t.shown).toHaveLength(2);
    expect(t.shown[1]!.closed).toBe(false);
  });

  it('moves its timer when a sooner reminder comes, and sets none without reminders', async () => {
    const t = setup([]);
    t.reminderClock.start();
    expect(t.clock.due()).toEqual([]);
    t.reminders.value = [at('b', NOW + 30)];
    expect(t.clock.due()).toEqual([(NOW + 29) * MINUTE - T0]);
    t.reminders.value = [at('a', NOW + 10), at('b', NOW + 30)];
    expect(t.clock.due()).toEqual([(NOW + 9) * MINUTE - T0]);
    t.reminders.value = [];
    expect(t.clock.due()).toEqual([]);
  });

  it('looks again at least every hour, so a far reminder still alerts on time', async () => {
    const t = setup([at('far', NOW + 180)]);
    t.reminderClock.start();
    expect(t.clock.due()).toEqual([REMINDER_CHECK_MS]);
    t.clock.advance(REMINDER_CHECK_MS);
    expect(t.clock.due()).toEqual([REMINDER_CHECK_MS]);
    t.clock.advance(REMINDER_CHECK_MS);
    expect(t.clock.due()).toEqual([(NOW + 179) * MINUTE - t.clock.now()]);
    expect(t.find).not.toHaveBeenCalled();
    t.clock.advance((NOW + 179) * MINUTE - t.clock.now());
    await flush();
    expect(t.shown).toHaveLength(1);
  });

  it('stops while the app is hidden, and alerts at once when it comes back (or relaunches) in time', async () => {
    const t = setup([at('a', NOW + 10, 'A', 30), at('b', NOW + 60, 'B', 30)]);
    t.reminderClock.start();
    t.emit('hidden');
    expect(t.clock.due()).toEqual([]);
    // 15 minutes hidden: `a` is on air when the app shows again.
    t.clock.jump(15 * MINUTE);
    t.reminders.value = t.reminders.value.slice();
    expect(t.clock.due()).toEqual([]);
    t.emit('visible');
    await flush();
    expect(t.shown.map((s) => s.spec.text(appI18n('en-US', { isolate: false })).title)).toEqual(['On now']);
    expect(t.clock.due()).toEqual([(NOW + 59) * MINUTE - t.clock.now()]);
    t.emit('hidden');
    t.clock.jump(50 * MINUTE);
    t.emit('relaunch');
    await flush();
    expect(t.shown).toHaveLength(2);
  });

  it('starts once, and after dispose sets no timer, hears nothing and closes its alerts without taking them out', async () => {
    const t = setup([at('a', NOW + 1), at('b', NOW + 30)]);
    t.reminderClock.start();
    t.reminderClock.start();
    expect(t.listeners).toHaveLength(1);
    await flush();
    expect(t.shown).toHaveLength(1);
    expect(t.clock.due()).toHaveLength(1);
    t.reminderClock.dispose();
    await flush();
    expect(t.shown[0]!.closed).toBe(true);
    expect(t.done).not.toHaveBeenCalled();
    expect(t.clock.due()).toEqual([]);
    expect(t.listeners).toHaveLength(0);
    t.reminders.value = [at('c', NOW + 1)];
    t.emit('visible');
    await flush();
    expect(t.clock.due()).toEqual([]);
    expect(t.find).toHaveBeenCalledTimes(1);
    // A look-up that answers after dispose shows nothing.
    let answer: (c: LocatedChannel | null) => void = () => undefined;
    const late = setup([at('a', NOW + 1)], { found: () => new Promise((resolve) => (answer = resolve)) });
    late.reminderClock.start();
    late.reminderClock.dispose();
    answer(channelOf('a'));
    await flush();
    expect(late.shown).toEqual([]);
    expect(late.done).not.toHaveBeenCalled();
  });
});

describe("the reminder clock's edges (RELAY step 68f)", () => {
  const en = appI18n('en-US', { isolate: false });

  it('alerts at once, with no timer, when the minute before starts right now', async () => {
    const t = setup([at('a', NOW + 2)], { start: (NOW + 2) * MINUTE - REMINDER_LEAD_MS });
    t.reminderClock.start();
    await flush();
    expect(t.shown.map((s) => s.spec.text(en).title)).toEqual(['Starting in 1 minute']);
    expect(t.clock.due()).toEqual([]);
  });

  it('says "On now" from the very start of the programme', async () => {
    const t = setup([at('a', NOW + 2)], { start: (NOW + 2) * MINUTE });
    t.reminderClock.start();
    await flush();
    expect(t.shown.map((s) => s.spec.text(en).title)).toEqual(['On now']);
  });

  it('drops one whose programme ends just as its channel is found', async () => {
    let answer: (c: LocatedChannel | null) => void = () => undefined;
    // On air until NOW + 1, the minute after T0's.
    const t = setup([at('a', NOW - 29, 'Ends now', 30)], { found: () => new Promise((resolve) => (answer = resolve)) });
    t.reminderClock.start();
    t.clock.jump((NOW + 1) * MINUTE - T0);
    answer(channelOf('a'));
    await flush();
    expect(t.shown).toEqual([]);
    expect(t.done).toHaveBeenCalledWith(at('a', NOW - 29, 'Ends now', 30));
  });

  it('closes only the alerts of the ones taken out', async () => {
    const t = setup([at('a', NOW + 1), at('b', NOW + 1)]);
    t.reminderClock.start();
    await flush();
    expect(t.shown).toHaveLength(2);
    t.reminders.value = [at('b', NOW + 1)];
    await flush();
    expect(t.shown.map((s) => s.closed)).toEqual([true, false]);
    // `b` answered: it goes, and `a` (taken out) stays out.
    t.shown[1]!.answer('dismiss');
    await flush();
    expect(t.done).toHaveBeenCalledTimes(1);
    expect(t.reminders.value).toEqual([]);
  });

  it('never starts once disposed', async () => {
    const t = setup([at('a', NOW + 1), at('b', NOW + 30)]);
    t.reminderClock.dispose();
    t.reminderClock.start();
    t.reminders.value = [at('c', NOW + 1)];
    t.emit('visible');
    await flush();
    expect(t.find).not.toHaveBeenCalled();
    expect(t.listeners).toHaveLength(0);
    expect(t.clock.due()).toEqual([]);
  });
});
