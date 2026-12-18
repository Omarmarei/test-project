import { signal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import { describe, expect, it } from 'vitest';
import type { AlertSpec } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import { appI18n } from '../i18n';
import type { LicenceView } from './licence-schedule';
import type { TrialWarned } from './licence-warn';
import { TRIAL_WARN_ACTIONS, TRIAL_WARN_BUCKETS, TRIAL_WARN_ID, startTrialWarn, trialWarnWords, trialWarning } from './licence-warn';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
/** The trial's end, `days` whole days from NOW less an hour (so the chip reads `days`). */
const endsIn = (days: number): number => NOW + days * DAY - 3_600_000;

function view(state: LicenceView['state'], fields: Partial<LicenceView> = {}): LicenceView {
  return { state, ends: null, reason: null, seats: 0, household: false, ahead: 0, ...fields };
}
const trial = (days: number, fields: Partial<LicenceView> = {}): LicenceView => view('trial', { ends: endsIn(days), ...fields });

describe('trialWarning (RELAY step 96h2, ux-pass T2)', () => {
  it('keeps its buckets and its card by value: 1, 3 and 7 days; Buy then Later', () => {
    expect(TRIAL_WARN_BUCKETS).toEqual([1, 3, 7]);
    expect(TRIAL_WARN_ID).toBe('trial-ends');
    expect(TRIAL_WARN_ACTIONS).toEqual(['buy', 'later']);
  });

  it('warns a trial from 7 days left, in the smallest bucket that holds the days', () => {
    expect(trialWarning(trial(8), NOW, null)).toBeNull();
    expect(trialWarning(trial(42), NOW, null)).toBeNull();
    expect(trialWarning(trial(7), NOW, null)).toEqual({ days: 7, bucket: 7 });
    expect(trialWarning(trial(6), NOW, null)).toEqual({ days: 6, bucket: 7 });
    expect(trialWarning(trial(4), NOW, null)).toEqual({ days: 4, bucket: 7 });
    expect(trialWarning(trial(3), NOW, null)).toEqual({ days: 3, bucket: 3 });
    expect(trialWarning(trial(2), NOW, null)).toEqual({ days: 2, bucket: 3 });
    expect(trialWarning(trial(1), NOW, null)).toEqual({ days: 1, bucket: 1 });
  });

  it('counts on the trusted clock (the view\'s ahead): a TV clock set back adds no days', () => {
    expect(trialWarning(trial(10, { ahead: 3 * DAY }), NOW, null)).toEqual({ days: 7, bucket: 7 });
  });

  it('warns once a bucket for one end: a smaller bucket again, another end afresh', () => {
    const ends = endsIn(5);
    expect(trialWarning(trial(5), NOW, { ends, bucket: 7 })).toBeNull();
    expect(trialWarning(trial(5), NOW, { ends, bucket: 3 })).toBeNull();
    const same = view('trial', { ends });
    expect(trialWarning(same, NOW + 2 * DAY, { ends, bucket: 7 })).toEqual({ days: 3, bucket: 3 });
    expect(trialWarning(same, NOW + 4 * DAY, { ends, bucket: 3 })).toEqual({ days: 1, bucket: 1 });
    expect(trialWarning(same, NOW + 4 * DAY, { ends, bucket: 1 })).toBeNull();
    // A backup restored on another TV: its own trial, another end.
    expect(trialWarning(trial(5), NOW, { ends: ends + DAY, bucket: 1 })).toEqual({ days: 5, bucket: 7 });
  });

  it('gives a TV first opened at 2 days left one card (bucket 3), not three', () => {
    const first = trialWarning(trial(2), NOW, null);
    expect(first).toEqual({ days: 2, bucket: 3 });
    expect(trialWarning(trial(2), NOW, { ends: endsIn(2), bucket: first!.bucket })).toBeNull();
  });

  it('warns nothing past the end, nor a licensed, locked or exempt TV, nor none known', () => {
    expect(trialWarning(view('trial', { ends: NOW - 1 }), NOW, null)).toBeNull();
    expect(trialWarning(view('trial'), NOW, null)).toBeNull();
    expect(trialWarning(view('licensed', { ends: endsIn(3), kind: 'pass' }), NOW, null)).toBeNull();
    expect(trialWarning(view('locked', { reason: 'over' }), NOW, null)).toBeNull();
    expect(trialWarning(view('exempt'), NOW, null)).toBeNull();
    expect(trialWarning(null, NOW, null)).toBeNull();
  });
});

describe('trialWarnWords (RELAY step 96h2)', () => {
  it('says the days left, what the end does and what stays, with Buy and Later, in en and ar', () => {
    const en = appI18n('en-US', { isolate: false });
    expect(trialWarnWords(en, 6)).toEqual({
      title: 'Your free trial ends in 6 days',
      message: 'When it ends, Lablo locks until this TV has a licence. Your sources and favourites stay.',
      labels: ['Buy', 'Later'],
    });
    expect(trialWarnWords(en, 1).title).toBe('Your free trial ends within a day');
    const ar = appI18n('ar-SA', { isolate: false });
    expect(trialWarnWords(ar, 3).title).toBe('تنتهي تجربتك المجانية خلال 3 أيام');
    expect(trialWarnWords(ar, 2).title).toBe('تنتهي تجربتك المجانية خلال يومين');
    expect(trialWarnWords(ar, 1).title).toBe('تنتهي تجربتك المجانية خلال يوم واحد');
    expect(trialWarnWords(ar, 1).labels).toEqual(['شراء', 'لاحقًا']);
  });
});

/** The trigger with fakes: the alerts it showed, the marks it wrote, the Buy screens it opened. */
function harness(warned: TrialWarned | null | 'fails' | 'held' = null) {
  const licence = signal<LicenceView | null>(null);
  let reads = 0;
  let release: () => void = () => {};
  const playing = signal(false);
  let listener: ((event: LifecycleEvent) => void) | null = null;
  const shown: { spec: AlertSpec; answer: (answer: string) => void; closed: boolean }[] = [];
  const marks: TrialWarned[] = [];
  let stored = warned;
  let buys = 0;
  let claims = 0;
  /** The claims and the first look's end, in order (step 96i5). */
  const events: string[] = [];
  let clock = NOW;
  const stop = startTrialWarn({
    view: licence,
    playing,
    lifecycle: (on) => {
      listener = on;
      return () => {
        listener = null;
      };
    },
    alerts: {
      show(spec) {
        let resolve: (answer: string) => void = () => {};
        const answer = new Promise<string>((done) => {
          resolve = done;
        });
        const entry = { spec, answer: (a: string) => resolve(a), closed: false };
        shown.push(entry);
        return {
          answer,
          close: () => {
            entry.closed = true;
            resolve('closed');
          },
        };
      },
    },
    warned: () => {
      reads += 1;
      if (stored === 'fails') return Promise.reject(new Error('no profile'));
      // A read that answers (none) only when the test says so.
      if (stored === 'held') return new Promise<TrialWarned | null>((done) => (release = () => done(null)));
      return Promise.resolve(stored);
    },
    mark: (next) => {
      marks.push(next);
      stored = next;
    },
    buy: () => {
      buys += 1;
    },
    notice: () => {
      events.push('notice');
    },
    claim: () => {
      claims += 1;
      events.push('claim');
    },
    settled: () => {
      events.push('settled');
    },
    clock: () => clock,
  });
  return {
    licence,
    playing,
    shown,
    marks,
    stop,
    buys: () => buys,
    claims: () => claims,
    events,
    reads: () => reads,
    release: () => release(),
    at: (ms: number) => {
      clock = ms;
    },
    lifecycle: (event: LifecycleEvent) => listener?.(event),
  };
}

/** Lets the profile read and the answers settle. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe('a notice (legal Task 13: a licence from a stopped code, terms 9.3)', () => {
  const stopping = (days: number): LicenceView => view('licensed', { kind: 'home', notice: { kind: 'stopping', until: endsIn(days) } });

  it('is due once a day until its date, its days left the bucket, before any trial warning', () => {
    expect(trialWarning(stopping(30), NOW, null)).toEqual({ days: 30, bucket: 30, page: true });
    expect(trialWarning(stopping(30), NOW, { ends: endsIn(30), bucket: 30 })).toBeNull();
    // The next day, the next one.
    expect(trialWarning(stopping(30), NOW + DAY, { ends: endsIn(30), bucket: 30 })).toEqual({ days: 29, bucket: 29, page: true });
    // Past its date, nothing; a trial's mark (another end) doesn't hold it back.
    expect(trialWarning(stopping(30), NOW + 30 * DAY, null)).toBeNull();
    expect(trialWarning(view('trial', { ends: endsIn(3), notice: { kind: 'stopping', until: endsIn(9) } }), NOW, { ends: endsIn(3), bucket: 3 })).toEqual({ days: 9, bucket: 9, page: true });
  });

  it('a warning (terms 20.3) is due the same way, in any state', () => {
    const warned = (state: 'licensed' | 'trial' | 'locked' | 'exempt'): LicenceView => view(state, { ...(state === 'licensed' ? { kind: 'home' } : {}), notice: { kind: 'warn', why: 'misuse', until: endsIn(14) } });
    for (const state of ['licensed', 'trial', 'locked', 'exempt'] as const) expect(trialWarning(warned(state), NOW, null), state).toEqual({ days: 14, bucket: 14, page: true });
    expect(trialWarning(warned('locked'), NOW, { ends: endsIn(14), bucket: 14 })).toBeNull();
    expect(trialWarning(warned('locked'), NOW + DAY, { ends: endsIn(14), bucket: 14 })).toEqual({ days: 13, bucket: 13, page: true });
  });

  it('opens the Licence page in place of a card, marks the day, and takes the start’s tip', async () => {
    const t = harness();
    t.licence.value = stopping(12);
    await settle();
    expect(t.shown).toHaveLength(0);
    expect(t.events).toEqual(['claim', 'notice', 'settled']);
    expect(t.marks).toEqual([{ ends: endsIn(12), bucket: 12 }]);
    // Shown again the same day: nothing more.
    t.lifecycle('visible');
    await settle();
    expect(t.events.filter((event) => event === 'notice')).toHaveLength(1);
    // The next day, once more.
    t.at(NOW + DAY);
    t.lifecycle('visible');
    await settle();
    expect(t.events.filter((event) => event === 'notice')).toHaveLength(2);
    expect(t.marks[t.marks.length - 1]).toEqual({ ends: endsIn(12), bucket: 11 });
  });

  it('comes with a later check too, not only the first view; a trial view after the first asks nothing', async () => {
    const t = harness();
    t.licence.value = trial(20);
    await settle();
    t.licence.value = trial(6);
    await settle();
    expect(t.shown).toHaveLength(0);
    t.licence.value = stopping(12);
    await settle();
    expect(t.events.filter((event) => event === 'notice')).toHaveLength(1);
    // The next check the same day: no second opening.
    t.licence.value = stopping(12);
    await settle();
    expect(t.events.filter((event) => event === 'notice')).toHaveLength(1);
  });
});

describe('startTrialWarn (RELAY step 96h2)', () => {
  it("shows nothing before the start's first view; then one low card with the days, and Later marks it", async () => {
    const t = harness();
    await settle();
    expect(t.shown).toHaveLength(0);
    t.licence.value = trial(6);
    await settle();
    expect(t.shown).toHaveLength(1);
    expect(t.shown[0]!.spec).toMatchObject({ id: TRIAL_WARN_ID, priority: ALERT_PRIORITY.low, actions: ['buy', 'later'] });
    expect(t.shown[0]!.spec.text(appI18n('en-US', { isolate: false })).title).toBe('Your free trial ends in 6 days');
    expect(t.marks).toEqual([]);
    t.shown[0]!.answer('later');
    await settle();
    expect(t.marks).toEqual([{ ends: endsIn(6), bucket: 7 }]);
    expect(t.buys()).toBe(0);
  });

  it("takes the start's one tip with each card it asks for, and only then (step 96i1)", async () => {
    const t = harness();
    t.licence.value = trial(20);
    await settle();
    expect(t.claims()).toBe(0);
    t.lifecycle('visible');
    t.licence.value = trial(6);
    await settle();
    expect(t.shown).toHaveLength(1);
    expect(t.claims()).toBe(1);
    t.shown[0]!.answer('later');
    await settle();
    t.lifecycle('visible');
    await settle();
    expect(t.shown).toHaveLength(1);
    expect(t.claims()).toBe(1);
  });

  it("tells the start's first look's end once (step 96i5): after its card's claim, with no warning or a failed read; not while the player holds the look", async () => {
    const card = harness();
    await settle();
    expect(card.events).toEqual([]);
    card.licence.value = trial(6);
    await settle();
    expect(card.events).toEqual(['claim', 'settled']);
    card.shown[0]!.answer('later');
    await settle();
    card.lifecycle('visible');
    await settle();
    expect(card.events).toEqual(['claim', 'settled']);
    const licensed = harness();
    licensed.licence.value = view('licensed');
    await settle();
    expect(licensed.events).toEqual(['settled']);
    const failed = harness('fails');
    failed.licence.value = trial(6);
    await settle();
    expect(failed.events).toEqual(['settled']);
    // The read answers once the player opened: the look waits for it to close, and so does its end.
    const held = harness('held');
    held.licence.value = trial(6);
    await settle();
    held.playing.value = true;
    held.release();
    await settle();
    expect(held.events).toEqual([]);
    held.playing.value = false;
    await settle();
    held.release();
    await settle();
    expect(held.events).toEqual(['claim', 'settled']);
  });

  it('opens the Buy screen on Buy, and marks it too', async () => {
    const t = harness();
    t.licence.value = trial(2);
    await settle();
    t.shown[0]!.answer('buy');
    await settle();
    expect(t.marks).toEqual([{ ends: endsIn(2), bucket: 3 }]);
    expect(t.buys()).toBe(1);
  });

  it('looks only at the first view: later views (the 12-hour checks) show nothing until the app shows again', async () => {
    const t = harness();
    t.licence.value = trial(9);
    await settle();
    expect(t.shown).toHaveLength(0);
    t.at(NOW + 3 * DAY);
    t.licence.value = trial(9);
    await settle();
    expect(t.shown).toHaveLength(0);
    // Hidden and shown again: a look, now at 6 days.
    t.lifecycle('hidden');
    await settle();
    expect(t.shown).toHaveLength(0);
    t.lifecycle('visible');
    await settle();
    expect(t.shown).toHaveLength(1);
    expect(t.shown[0]!.spec.text(appI18n('en-US', { isolate: false })).title).toBe('Your free trial ends in 6 days');
  });

  it('shows the same bucket once: shown again after Later, nothing; at 3 days, the next card', async () => {
    const t = harness();
    t.licence.value = trial(6);
    await settle();
    t.shown[0]!.answer('later');
    await settle();
    t.lifecycle('visible');
    await settle();
    expect(t.shown).toHaveLength(1);
    t.at(NOW + 3 * DAY);
    t.lifecycle('visible');
    await settle();
    expect(t.shown).toHaveLength(2);
    expect(t.shown[1]!.spec.text(appI18n('en-US', { isolate: false })).title).toBe('Your free trial ends in 3 days');
  });

  it('never shows over the player: the first view while it plays waits until it closes, reading nothing meanwhile', async () => {
    const t = harness();
    t.playing.value = true;
    t.licence.value = trial(5);
    await settle();
    t.lifecycle('visible');
    await settle();
    expect(t.shown).toHaveLength(0);
    expect(t.reads()).toBe(0);
    t.playing.value = false;
    await settle();
    expect(t.shown).toHaveLength(1);
    expect(t.reads()).toBe(1);
  });

  it('shows nothing when the player opens while the profile is read; once it closes, the card', async () => {
    const t = harness('held');
    t.licence.value = trial(5);
    await settle();
    expect(t.reads()).toBe(1);
    t.playing.value = true;
    t.release();
    await settle();
    expect(t.shown).toHaveLength(0);
    t.playing.value = false;
    await settle();
    expect(t.reads()).toBe(2);
    t.release();
    await settle();
    expect(t.shown).toHaveLength(1);
  });

  it('closes a card still waiting when the player opens, marks nothing, and asks again once it closes', async () => {
    const t = harness();
    t.licence.value = trial(5);
    await settle();
    expect(t.shown).toHaveLength(1);
    t.playing.value = true;
    await settle();
    expect(t.shown[0]!.closed).toBe(true);
    expect(t.marks).toEqual([]);
    t.playing.value = false;
    await settle();
    expect(t.shown).toHaveLength(2);
    t.shown[1]!.answer('later');
    await settle();
    expect(t.marks).toEqual([{ ends: endsIn(5), bucket: 7 }]);
  });

  it('starts no second card while one waits: shown again meanwhile, nothing more', async () => {
    const t = harness();
    t.licence.value = trial(5);
    await settle();
    t.lifecycle('visible');
    t.lifecycle('visible');
    await settle();
    expect(t.shown).toHaveLength(1);
  });

  it('keeps a mark from before: nothing for its bucket', async () => {
    const t = harness({ ends: endsIn(5), bucket: 7 });
    t.licence.value = trial(5);
    await settle();
    expect(t.shown).toHaveLength(0);
  });

  it('shows nothing when the profile cannot be read', async () => {
    const t = harness('fails');
    t.licence.value = trial(5);
    await settle();
    expect(t.shown).toHaveLength(0);
  });

  it('stops: a card on show closes unmarked, and nothing shows after', async () => {
    const t = harness();
    t.licence.value = trial(5);
    await settle();
    t.stop();
    await settle();
    expect(t.shown[0]!.closed).toBe(true);
    expect(t.marks).toEqual([]);
    t.lifecycle('visible');
    t.playing.value = true;
    t.playing.value = false;
    await settle();
    expect(t.shown).toHaveLength(1);
  });
});
