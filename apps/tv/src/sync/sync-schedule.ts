import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { SyncRunRequest, SyncRunResult } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { SchedulerTimers } from '../data/refresh-scheduler';

/**
 * The sync with the household while the app runs (RELAY step 80e2, ADR-018 §G "The loop"). The
 * sync worker decides what a run takes and sends (`DataEngine.syncNow`: a pull, the merge, a push
 * of what changed, the commit); this schedule decides when one runs:
 *
 * - **Pulls:** the first `SYNC_START_MS` after `start` (main starts the schedule with the live
 *   screen, after a start's restore: a run never comes where a restore may still write), then
 *   `SYNC_PULL_MS` after the last run began, while the app is visible.
 * - **Pushes:** `changed()` (the data engine's `onProfileChanged`) asks for a run `SYNC_EDIT_MS`
 *   after the last change, never sooner than `SYNC_GAP_MS` after the last run began. Changes that
 *   never pause (a movie's place kept every 10 s) go with the pulls.
 * - **Hidden:** nothing is timed. A pending change runs at once, and so does one that comes while
 *   hidden (a TV may end a hidden app without warning): at most `SYNC_HIDDEN_RUNS` runs each time
 *   the app is hidden, none again after a failure. Visible again, a pull that is due runs at once.
 * - **One at a time:** a change during a run is pending for the next.
 * - **Answers:** `failed` (and a worker that died) keeps the change pending for the next pull, so
 *   an offline TV starts no worker a minute; any other answer settles it. `failed`, `too-large`,
 *   `gone` and a dead worker are logged. `last` holds the last answer (step 80f applies it), `at`
 *   when it came (Your TVs' line, step 80f3).
 * - **Stop:** the config's `disable-app` stops the schedule (`stop`), and `start` arms it again. The
 *   licence's lock doesn't: a locked TV keeps its data in step with the household.
 * - **"Keep this TV in sync"** (step 80f1): `keep(on)` runs now (or right after the run in
 *   progress) with `on`, which the worker keeps. After an `off` answer nothing is timed and changes
 *   start no run, until `keep(true)`; the edits wait in the sync state. The app's first pull finds
 *   the switch off the same way.
 */

/** The first pull comes this long after `start`, behind the start's own work. */
export const SYNC_START_MS = 10_000;
/**
 * A pull at least this often while the app is visible: 30 minutes (Omar, 2026-12-13, RELAY step 97:
 * the backend's cost is mostly per call). A film's place reaches the other TVs with the next pull,
 * or at once when the app hides (its push); `@lablo/protocol/sync-limits` keeps the same number.
 */
export const SYNC_PULL_MS = 30 * 60_000;
/** A push this long after the last change. */
export const SYNC_EDIT_MS = 30_000;
/** At least this long between the starts of two runs for changes (the hidden app's aside). */
export const SYNC_GAP_MS = 60_000;
/** At most this many runs each time the app is hidden. */
export const SYNC_HIDDEN_RUNS = 2;

/** What the schedule needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface SyncScheduleEngine {
  syncNow(request: SyncRunRequest): Promise<SyncRunResult>;
}

export interface SyncScheduleOptions {
  readonly engine: SyncScheduleEngine;
  /** Every run's request: the API's origin. */
  readonly request: SyncRunRequest;
  /** The app's language now, kept with "Keep this TV in sync"'s answer. */
  readonly lang: () => string;
  /** Subscribes to the app's visibility (`Platform.onLifecycle`). */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  readonly now?: () => number;
  readonly timers?: SchedulerTimers;
  /** Where a run that didn't finish is told (default: `console.warn`). */
  readonly warn?: (message: string, detail: unknown) => void;
}

export interface SyncSchedule {
  /** The last run's answer (`null` before the first, or when its worker died). */
  readonly last: ReadonlySignal<SyncRunResult | null>;
  /** When `last` came (`now()`; 0 before the first answer): Your TVs' "Synced N minutes ago" (step 80f3). Set before `last`. */
  readonly at: ReadonlySignal<number>;
  /** Arms the schedule: the first pull `SYNC_START_MS` from now. Again after `stop`. */
  start(): void;
  /** The profile changed. */
  changed(): void;
  /** No run in progress: no sync worker is in the database. */
  idle(): boolean;
  /** No more runs until `start` (a run in progress finishes); changes stay pending. */
  stop(): void;
  /** "Keep this TV in sync" turned on or off: a run carries it now, or right after the one in progress. */
  keep(on: boolean): void;
  /**
   * This TV joined a household, or made one (step 80g): a pull now, or right after the run in
   * progress, which makes its first sync. Nothing while stopped or switched off (an `off` answer);
   * while hidden, once the app is visible again.
   */
  pull(): void;
}

const defaultTimers: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createSyncSchedule(options: SyncScheduleOptions): SyncSchedule {
  const now = options.now ?? (() => Date.now());
  const timers = options.timers ?? defaultTimers;
  const warn = options.warn ?? ((message: string, detail: unknown) => console.warn(message, detail));
  const last = signal<SyncRunResult | null>(null);
  const at = signal(0);
  let started = false;
  let running = false;
  let hidden = false;
  /** Runs since the app was last hidden. */
  let hiddenRuns = 0;
  /** The last run's answer was `failed`, or its worker died: changes wait for the next pull. */
  let failed = false;
  /** When the last change not yet sent came (`null`: none pending). */
  let changedAt: number | null = null;
  /** When the last run began. */
  let lastStart = -Infinity;
  /** When the next pull is due. */
  let pullAt = 0;
  /** The last answer was `off`: nothing is timed. */
  let off = false;
  /** The switch for the next run to carry (`null`: unchanged). */
  let turn: boolean | null = null;
  let timer: unknown = null;
  let unsubscribe: (() => void) | null = null;

  const clearTimer = (): void => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  /** Times the next run: the pull, or the pending change's push when it comes first. */
  const arm = (): void => {
    clearTimer();
    // (Never called while hidden: `stop` ends `hidden` with `started`.)
    if (!started || running || off) return;
    let due = pullAt;
    if (changedAt !== null && !failed) due = Math.min(due, Math.max(changedAt + SYNC_EDIT_MS, lastStart + SYNC_GAP_MS));
    timer = timers.set(
      () => {
        timer = null;
        void run();
      },
      Math.max(0, due - now()),
    );
  };

  /** While hidden: a run now for a pending change, unless the cap or a failure says no. */
  const runHidden = (): void => {
    if (changedAt === null || failed || off || hiddenRuns >= SYNC_HIDDEN_RUNS) return;
    void run();
  };

  async function run(): Promise<void> {
    if (running) return;
    clearTimer();
    running = true;
    lastStart = now();
    pullAt = lastStart + SYNC_PULL_MS;
    if (hidden) hiddenRuns += 1;
    // This run sends the changes so far; one made during it is pending for the next.
    const since = changedAt;
    changedAt = null;
    const request = turn === null ? options.request : { base: options.request.base, on: turn, lang: options.lang() };
    turn = null;
    let answer: SyncRunResult | null = null;
    try {
      answer = await options.engine.syncNow(request);
    } catch (error) {
      warn('The sync failed', error);
    }
    running = false;
    at.value = now();
    last.value = answer;
    off = answer !== null && answer.state === 'off';
    failed = answer === null || answer.state === 'failed';
    if (answer === null || answer.state === 'failed') {
      // Kept for the next pull (a change made during the run came later).
      if (changedAt === null) changedAt = since;
      if (answer !== null) warn('The sync did not finish', answer.failure);
    } else if (answer.state === 'too-large' || answer.state === 'gone') {
      warn('The sync did not finish', answer.state);
    }
    if (turn !== null) void run();
    else if (hidden) runHidden();
    else arm();
  }

  const onLifecycle = (event: LifecycleEvent): void => {
    if (event === 'hidden') {
      if (hidden) return;
      hidden = true;
      hiddenRuns = 0;
      failed = false;
      // No pull while hidden; a pending change runs now.
      clearTimer();
      runHidden();
      return;
    }
    hidden = false;
    arm();
  };

  return {
    last,
    at,
    start() {
      if (started) return;
      started = true;
      if (unsubscribe === null && options.lifecycle) unsubscribe = options.lifecycle(onLifecycle);
      if (lastStart === -Infinity) pullAt = now() + SYNC_START_MS;
      arm();
    },
    changed() {
      changedAt = now();
      if (hidden) runHidden();
      else arm();
    },
    idle() {
      return !running;
    },
    stop() {
      started = false;
      clearTimer();
      unsubscribe?.();
      unsubscribe = null;
      hidden = false;
    },
    keep(on) {
      turn = on;
      if (!running) void run();
    },
    pull() {
      if (!started) return;
      // Due now: `arm` times it at once, or the run in progress (whose start set `pullAt`) does as it ends.
      pullAt = now();
      if (!hidden) arm();
    },
  };
}
