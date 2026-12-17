import type { SyncRunRequest, SyncRunResult } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import { SYNC_PULL_MS as PROTOCOL_PULL_MS } from '@lablo/protocol/sync-limits';
import { describe, expect, it } from 'vitest';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { SyncScheduleEngine } from './sync-schedule';
import { SYNC_EDIT_MS, SYNC_GAP_MS, SYNC_HIDDEN_RUNS, SYNC_PULL_MS, SYNC_START_MS, createSyncSchedule } from './sync-schedule';

// RELAY step 80e2: when the app asks the sync worker for a run. Step 80f1: "Keep this TV in sync".

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);
const REQUEST: SyncRunRequest = { base: 'http://127.0.0.1:3100' };
const NOTHING = { sections: [], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } };
const SYNCED: SyncRunResult = { state: 'synced', failure: null, changed: NOTHING, newer: [] };
const FAILED: SyncRunResult = { state: 'failed', failure: 'network', changed: NOTHING, newer: [] };
const TOO_LARGE: SyncRunResult = { state: 'too-large', failure: null, changed: NOTHING, newer: [] };
const OFF: SyncRunResult = { state: 'off' };

interface Held {
  readonly request: SyncRunRequest;
  resolve(r: SyncRunResult): void;
  reject(error: unknown): void;
}

/** A data engine whose runs are held until the test settles them. */
class FakeEngine implements SyncScheduleEngine {
  readonly runs: Held[] = [];
  syncNow(request: SyncRunRequest): Promise<SyncRunResult> {
    return new Promise<SyncRunResult>((resolve, reject) => {
      this.runs.push({ request, resolve, reject });
    });
  }
  get last(): Held {
    const held = this.runs[this.runs.length - 1];
    if (held === undefined) throw new Error('no run');
    return held;
  }
}

/** Timers run by hand, with a clock that `advance` moves (as in backup-schedule.test.ts). */
function manualTimers(start: number) {
  let now = start;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: SchedulerTimers = {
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
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = next.at;
        next.run();
      }
      now = end;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup() {
  const engine = new FakeEngine();
  const clock = manualTimers(T0);
  let listener: ((event: LifecycleEvent) => void) | null = null;
  let unsubscribed = 0;
  const warnings: [string, unknown][] = [];
  const schedule = createSyncSchedule({
    engine,
    lang: () => 'ar',
    request: REQUEST,
    lifecycle: (l) => {
      listener = l;
      return () => {
        unsubscribed += 1;
        listener = null;
      };
    },
    now: clock.now,
    timers: clock.timers,
    warn: (message, detail) => warnings.push([message, detail]),
  });
  /** Settles the run in progress with `answer` and lets the schedule see it. */
  const answer = async (result: SyncRunResult): Promise<void> => {
    engine.last.resolve(result);
    await flush();
  };
  return {
    engine,
    clock,
    schedule,
    warnings,
    answer,
    unsubscribed: () => unsubscribed,
    subscribed: () => listener !== null,
    lifecycle: (event: LifecycleEvent) => listener?.(event),
  };
}

describe('the sync schedule (step 80e2)', () => {
  it("keeps ADR-018 §G's numbers: a push 30 s after the last edit, at most once a minute, a pull every 30 minutes (step 97)", () => {
    expect([SYNC_START_MS, SYNC_EDIT_MS, SYNC_GAP_MS, SYNC_PULL_MS, SYNC_HIDDEN_RUNS]).toEqual([10_000, 30_000, 60_000, 1_800_000, 2]);
    // The protocol's copy of the number says the same.
    expect(SYNC_PULL_MS).toBe(PROTOCOL_PULL_MS);
  });

  it('pulls SYNC_START_MS after the start, then every SYNC_PULL_MS while visible, with the request', async () => {
    const t = setup();
    t.clock.advance(60 * 60_000);
    expect(t.engine.runs).toHaveLength(0);
    t.schedule.start();
    expect(t.subscribed()).toBe(true);
    t.clock.advance(SYNC_START_MS - 1);
    expect(t.engine.runs).toHaveLength(0);
    t.clock.advance(1);
    expect(t.engine.runs).toHaveLength(1);
    expect(t.engine.last.request).toBe(REQUEST);
    // Nothing is timed while the run is on.
    expect(t.clock.due()).toEqual([]);
    t.clock.advance(2_000);
    await t.answer(SYNCED);
    // The next pull counts from when the run began.
    expect(t.clock.due()).toEqual([SYNC_PULL_MS - 2_000]);
    t.clock.advance(SYNC_PULL_MS - 2_001);
    expect(t.engine.runs).toHaveLength(1);
    t.clock.advance(1);
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(SYNCED);
    t.clock.advance(SYNC_PULL_MS);
    expect(t.engine.runs).toHaveLength(3);
    expect(t.schedule.last.value).toBe(SYNCED);
    expect(t.warnings).toEqual([]);
  });

  it('pushes SYNC_EDIT_MS after the last change, never sooner than SYNC_GAP_MS after the last run began', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    await t.answer(SYNCED);
    // A change 5 s after the run began: its push waits for the gap (60 s from the run's start), not 30 s.
    t.clock.advance(5_000);
    t.schedule.changed();
    expect(t.clock.due()).toEqual([SYNC_GAP_MS - 5_000]);
    t.clock.advance(SYNC_GAP_MS - 5_001);
    expect(t.engine.runs).toHaveLength(1);
    t.clock.advance(1);
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(SYNCED);
    // Two minutes later: a change, and another 20 s after it, moves the push to 30 s after the second.
    t.clock.advance(120_000);
    t.schedule.changed();
    expect(t.clock.due()).toEqual([SYNC_EDIT_MS]);
    t.clock.advance(20_000);
    t.schedule.changed();
    expect(t.clock.due()).toEqual([SYNC_EDIT_MS]);
    t.clock.advance(SYNC_EDIT_MS - 1);
    expect(t.engine.runs).toHaveLength(2);
    t.clock.advance(1);
    expect(t.engine.runs).toHaveLength(3);
    await t.answer(SYNCED);
    // Settled: the next run is the pull.
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
  });

  it('keeps a change made during a run pending for the next, and lets changes that never pause go with the pulls', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    t.clock.advance(1_000);
    t.schedule.changed();
    // One run at a time.
    expect(t.clock.due()).toEqual([]);
    await t.answer(SYNCED);
    // (The gap from the run's start comes after the change's 30 s.)
    expect(t.clock.due()).toEqual([SYNC_GAP_MS - 1_000]);
    t.clock.advance(SYNC_GAP_MS - 1_000);
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(SYNCED);
    // A movie's place kept every 10 s: no push for the changes, the pull still comes.
    const before = t.engine.runs.length;
    for (let s = 10_000; s < SYNC_PULL_MS; s += 10_000) {
      t.clock.advance(10_000);
      t.schedule.changed();
    }
    expect(t.engine.runs).toHaveLength(before);
    t.clock.advance(10_000);
    expect(t.engine.runs).toHaveLength(before + 1);
  });

  it('after `failed` or a worker that died, keeps the change pending for the next pull (no run a minute), and tells', async () => {
    const t = setup();
    t.schedule.start();
    t.schedule.changed();
    t.clock.advance(SYNC_START_MS);
    await t.answer(FAILED);
    expect(t.warnings).toEqual([['The sync did not finish', 'network']]);
    expect(t.schedule.last.value).toBe(FAILED);
    // A change now still waits for the pull.
    t.clock.advance(1_000);
    t.schedule.changed();
    expect(t.clock.due()).toEqual([SYNC_PULL_MS - 1_000]);
    t.clock.advance(SYNC_PULL_MS - 1_000);
    expect(t.engine.runs).toHaveLength(2);
    const died = new Error('Sync worker failed: out of memory');
    t.engine.last.reject(died);
    await flush();
    expect(t.warnings[1]).toEqual(['The sync failed', died]);
    expect(t.schedule.last.value).toBeNull();
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
    t.clock.advance(SYNC_PULL_MS);
    expect(t.engine.runs).toHaveLength(3);
    await t.answer(SYNCED);
    // The pending change went with that run: settled, and changes push again.
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
    t.schedule.changed();
    expect(t.clock.due()).toEqual([SYNC_GAP_MS]);
  });

  it("tells of `too-large` and `gone` and settles the change; `none` and `synced` aren't told", async () => {
    const t = setup();
    t.schedule.start();
    t.schedule.changed();
    t.clock.advance(SYNC_START_MS);
    await t.answer(TOO_LARGE);
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
    t.clock.advance(SYNC_PULL_MS);
    await t.answer({ state: 'gone' });
    t.clock.advance(SYNC_PULL_MS);
    await t.answer({ state: 'none' });
    t.clock.advance(SYNC_PULL_MS);
    await t.answer(SYNCED);
    expect(t.warnings).toEqual([
      ['The sync did not finish', 'too-large'],
      ['The sync did not finish', 'gone'],
    ]);
    expect(t.engine.runs).toHaveLength(4);
  });

  it('times nothing while hidden; a pending change runs at once, so does one while hidden, at most SYNC_HIDDEN_RUNS, none after a failure', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    await t.answer(SYNCED);
    // Hidden with nothing pending: no run, no pull timed.
    t.lifecycle('hidden');
    expect(t.clock.due()).toEqual([]);
    t.clock.advance(SYNC_PULL_MS * 2);
    expect(t.engine.runs).toHaveLength(1);
    // A change while hidden runs at once (no gap), then another.
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(SYNCED);
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(3);
    await t.answer(SYNCED);
    // The cap: the third waits until the app is visible again, where its pull is due at once.
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(3);
    expect(t.clock.due()).toEqual([]);
    t.clock.advance(SYNC_PULL_MS);
    t.lifecycle('visible');
    expect(t.clock.due()).toEqual([0]);
    t.clock.advance(0);
    expect(t.engine.runs).toHaveLength(4);
    await t.answer(SYNCED);
    // Hidden again with a change pending: it runs at once; it fails, so the next waits.
    t.clock.advance(1_000);
    t.schedule.changed();
    t.lifecycle('hidden');
    expect(t.engine.runs).toHaveLength(5);
    await t.answer(FAILED);
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(5);
    // A second 'hidden' changes nothing; visible and hidden again tries once more.
    t.lifecycle('hidden');
    expect(t.engine.runs).toHaveLength(5);
    t.lifecycle('visible');
    t.lifecycle('hidden');
    expect(t.engine.runs).toHaveLength(6);
    expect(SYNC_HIDDEN_RUNS).toBe(2);
  });

  it('stops: no runs until `start`, a run in progress finishes, changes stay pending; `start` again keeps the pull where it was', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    t.schedule.stop();
    expect(t.unsubscribed()).toBe(1);
    t.schedule.changed();
    await t.answer(SYNCED);
    expect(t.clock.due()).toEqual([]);
    t.clock.advance(SYNC_PULL_MS * 3);
    expect(t.engine.runs).toHaveLength(1);
    // Armed again: the pull is overdue, and the pending change goes with it.
    t.schedule.start();
    expect(t.subscribed()).toBe(true);
    expect(t.clock.due()).toEqual([0]);
    t.clock.advance(0);
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(SYNCED);
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
    // `start` twice subscribes once.
    t.schedule.start();
    expect(t.unsubscribed()).toBe(1);
  });

  it('a stop before the first pull: `start` again times it SYNC_START_MS on', () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS - 1);
    t.schedule.stop();
    t.clock.advance(60_000);
    expect(t.engine.runs).toHaveLength(0);
    t.schedule.start();
    expect(t.clock.due()).toEqual([SYNC_START_MS]);
  });

  it('`start` twice keeps the first pull where it was', () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(5_000);
    t.schedule.start();
    expect(t.clock.due()).toEqual([SYNC_START_MS - 5_000]);
  });

  it('a change whose hidden run failed stays pending: hidden again, it runs with no new change', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    await t.answer(SYNCED);
    t.schedule.changed();
    t.lifecycle('hidden');
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(FAILED);
    t.lifecycle('visible');
    t.lifecycle('hidden');
    expect(t.engine.runs).toHaveLength(3);
  });

  it('a stop while hidden forgets it: after `start`, a change waits for its push', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    await t.answer(SYNCED);
    t.lifecycle('hidden');
    t.schedule.stop();
    t.schedule.start();
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(1);
    expect(t.clock.due()).toEqual([SYNC_GAP_MS]);
  });

  it('one run at a time while hidden: a change during a run waits for it, then runs', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    await t.answer(SYNCED);
    t.lifecycle('hidden');
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(1 + 1);
    t.schedule.changed();
    expect(t.engine.runs).toHaveLength(2);
    await t.answer(SYNCED);
    expect(t.engine.runs).toHaveLength(3);
  });

  it('after an `off` answer times nothing and runs nothing for a change, hidden or not, until `keep(true)` (step 80f1)', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    await t.answer(OFF);
    expect(t.schedule.last.value).toEqual(OFF);
    expect(t.clock.due()).toEqual([]);
    t.schedule.changed();
    expect(t.clock.due()).toEqual([]);
    t.clock.advance(SYNC_PULL_MS * 2);
    t.lifecycle('hidden');
    t.schedule.changed();
    t.lifecycle('visible');
    expect(t.engine.runs).toHaveLength(1);
    expect(t.clock.due()).toEqual([]);
    expect(t.warnings).toEqual([]);
    // On again: a run now with the switch; then the pulls are timed again, without it.
    t.schedule.keep(true);
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual({ ...REQUEST, on: true, lang: 'ar' });
    await t.answer(SYNCED);
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
    t.clock.advance(SYNC_PULL_MS);
    expect(t.engine.runs).toHaveLength(3);
    expect(t.engine.last.request).toEqual(REQUEST);
  });

  it('a `keep` during a run goes in the run right after it; `keep(false)` answered `off` times nothing (step 80f1)', async () => {
    const t = setup();
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    t.schedule.keep(false);
    expect(t.engine.runs).toHaveLength(1);
    await t.answer(SYNCED);
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual({ ...REQUEST, on: false, lang: 'ar' });
    await t.answer(OFF);
    expect(t.clock.due()).toEqual([]);
    expect(t.engine.runs).toHaveLength(2);
  });

  it('is idle while no run is on, a worker that died included; nothing runs before `start`', async () => {
    const t = setup();
    t.schedule.changed();
    t.clock.advance(SYNC_PULL_MS);
    expect(t.engine.runs).toHaveLength(0);
    expect(t.schedule.idle()).toBe(true);
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    expect(t.schedule.idle()).toBe(false);
    await t.answer(SYNCED);
    expect(t.schedule.idle()).toBe(true);
    t.clock.advance(SYNC_PULL_MS);
    expect(t.schedule.idle()).toBe(false);
    t.engine.last.reject(new Error('Sync worker failed: unknown error'));
    await flush();
    expect(t.schedule.idle()).toBe(true);
  });

  it('pulls at once when this TV joins or makes a household (step 80g), or right after the run in progress; then every SYNC_PULL_MS', async () => {
    const t = setup();
    // Before `start`: nothing (the first pull comes SYNC_START_MS after it).
    t.schedule.pull();
    t.clock.advance(SYNC_PULL_MS);
    expect([t.engine.runs.length, t.clock.due()]).toEqual([0, []]);
    t.schedule.start();
    t.clock.advance(1_000);
    t.schedule.pull();
    expect(t.clock.due()).toEqual([0]);
    t.clock.advance(0);
    expect(t.engine.runs).toHaveLength(1);
    expect(t.engine.last.request).toEqual(REQUEST);
    // During a run: the next right after its answer, with the switch as it is.
    t.clock.advance(4_000);
    t.schedule.pull();
    expect(t.engine.runs).toHaveLength(1);
    await t.answer(SYNCED);
    expect(t.clock.due()).toEqual([0]);
    t.clock.advance(0);
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual(REQUEST);
    await t.answer(SYNCED);
    expect(t.clock.due()).toEqual([SYNC_PULL_MS]);
    // While hidden nothing is timed; visible again, it runs at once.
    t.lifecycle('hidden');
    t.schedule.pull();
    expect([t.engine.runs.length, t.clock.due()]).toEqual([2, []]);
    t.lifecycle('visible');
    expect(t.clock.due()).toEqual([0]);
    t.clock.advance(0);
    expect(t.engine.runs).toHaveLength(3);
    // Switched off: nothing.
    await t.answer(OFF);
    t.schedule.pull();
    t.clock.advance(SYNC_PULL_MS);
    expect([t.engine.runs.length, t.clock.due()]).toEqual([3, []]);
    // Stopped: nothing; started again, the pull asked meanwhile is gone (the next is the last run's SYNC_PULL_MS on).
    t.schedule.keep(true);
    await t.answer(SYNCED);
    t.schedule.stop();
    t.schedule.pull();
    t.clock.advance(1_000);
    expect([t.engine.runs.length, t.clock.due()]).toEqual([4, []]);
    t.schedule.start();
    expect(t.clock.due()).toEqual([SYNC_PULL_MS - 1_000]);
    t.schedule.stop();
    t.clock.advance(SYNC_PULL_MS);
    expect([t.engine.runs.length, t.clock.due()]).toEqual([4, []]);
  });

  it('keeps when each answer came, a worker that died included, set before `last` (step 80f3: Your TVs’ minutes)', async () => {
    const t = setup();
    expect([t.schedule.at.value, t.schedule.last.value]).toEqual([0, null]);
    const seen: Array<[number, SyncRunResult | null]> = [];
    t.schedule.last.subscribe((last) => void seen.push([t.schedule.at.peek(), last]));
    t.schedule.start();
    t.clock.advance(SYNC_START_MS);
    // The answer's time, not the run's start.
    t.clock.advance(7_000);
    await t.answer(SYNCED);
    t.clock.advance(SYNC_PULL_MS);
    t.engine.last.reject(new Error('Sync worker failed: unknown error'));
    await flush();
    expect(seen).toEqual([
      [0, null],
      [T0 + SYNC_START_MS + 7_000, SYNCED],
      [T0 + SYNC_START_MS + 7_000 + SYNC_PULL_MS, null],
    ]);
  });
});
