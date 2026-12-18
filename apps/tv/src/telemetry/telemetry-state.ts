import type { TelemetrySendRequest, TelemetrySendResult } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { TelemetryEvent } from '@lablo/protocol';
import { DIAG_EVENTS_MAX } from '@lablo/protocol/telemetry-buckets';
import type { SchedulerTimers } from '../data/refresh-scheduler';

/**
 * Telemetry while the app runs (RELAY step 33b1, architecture.md §3.4). Main only records: plain
 * event objects in memory, handed to the telemetry worker at each send (`DataEngine.sendTelemetry`),
 * which samples them, keeps them in `kv` and posts them. This module decides when:
 *
 * - **The switch:** `load` gives this TV's answer (`tv.answers`: off without a "yes"). Events recorded
 *   before it are held; off drops them, and records nothing more. `setOn(false)` (Settings, step 33b3) drops
 *   what is held and sends at once (or right after a send in progress), so the worker, which reads
 *   the answer itself, clears the queue and the install ID; it resolves once that send
 *   has answered (at once while the sends are stopped). An app ended between the
 *   answer and that send keeps them on the TV, never sent while off; only an "on" later
 *   would send them with the old ID.
 * - **From the live screen:** `start` arms the sends; in onboarding only on a TV that said yes
 *   before (`onboarding-sends.ts`). What was recorded before is sent after.
 * - **After an event:** a send `TELEMETRY_FIRST_MS` after the first event not yet sent, never
 *   sooner than `TELEMETRY_GAP_MS` after the last send began.
 * - **After a send that left a queue** (a failure, or a body that couldn't take it all): once more,
 *   `TELEMETRY_GAP_MS` after it began.
 * - **Hidden:** one send at once, if anything is pending (a TV may end a hidden app without
 *   warning). Nothing is timed while hidden.
 * - **One at a time;** an event recorded during a send waits for the next. A worker that died puts
 *   its events back.
 * - **Stop:** the config's `disable-app` stops the sends (`stop`), and `start` arms them again.
 * - **Where Lablo isn't offered** (`closed`): a send's events are dropped and nothing is posted.
 * - At most `TELEMETRY_MEMORY_MAX` events are held; a new one past it drops the oldest.
 * - **The diagnostics report's events** (step 33d2): `recent()` gives the last `DIAG_EVENTS_MAX`
 *   plays, stalls and crashes, kept whatever the switch (memory only, this session). Only a report
 *   the user sends from Settings reads them.
 */

/** A send comes this long after the first event not yet sent. */
export const TELEMETRY_FIRST_MS = 60_000;
/** At least this long between the starts of two sends (the hidden app's send aside). */
export const TELEMETRY_GAP_MS = 15 * 60_000;
/** Events held in memory between sends. */
export const TELEMETRY_MEMORY_MAX = 200;

/** What the schedule needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface TelemetryEngine {
  sendTelemetry(request: TelemetrySendRequest): Promise<TelemetrySendResult>;
}

/** A send's request but its events: the API's base, the build, the config's sampling. */
export type TelemetryCall = Omit<TelemetrySendRequest, 'events'>;

export interface TelemetryOptions {
  readonly engine: TelemetryEngine;
  /** Asked afresh at each send (the config's sampling may have changed). */
  readonly request: () => TelemetryCall;
  /** Whether nothing may go out now (Lablo isn't offered in this TV's country): a send drops its events and asks no worker. Off's clearing send, which posts nothing, still runs. */
  readonly closed?: (() => boolean) | undefined;
  /** Subscribes to the app's visibility (`Platform.onLifecycle`). */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  readonly now?: () => number;
  readonly timers?: SchedulerTimers;
  /** Where a send that left its events is told (default: `console.warn`). */
  readonly warn?: (message: string, detail: unknown) => void;
}

export interface Telemetry {
  /** Records an event: held until a send, dropped while the switch is off or a kids profile is in use. */
  record(event: TelemetryEvent): void;
  /** The session's last plays, stalls and crashes, oldest first, whatever the switch (step 33d2: the diagnostics report). */
  recent(): TelemetryEvent[];
  /** This TV's answer, read at the start, and whether the viewer watching is a kids one: nothing is recorded or sent then, until the next start. */
  load(on: boolean, kids?: boolean): void;
  /**
   * Settings' switch (step 33b3): off drops what is held and sends once, so the worker clears the
   * queue, resolving when that send has answered (at once when the sends are stopped); on resolves at once.
   */
  setOn(on: boolean): Promise<void>;
  /** Arms the sends (onboarding on a TV that said yes, or the live screen); again after `stop`. */
  start(): void;
  /** No more sends until `start` (a send in progress finishes); events stay held. */
  stop(): void;
  /** A send now, or right after the one running, resolving with its answer (`null`: its worker died, or not started). For the test hook. */
  sendNow(): Promise<TelemetrySendResult | null>;
  /** No send in progress: no telemetry worker is in the database. */
  idle(): boolean;
  dispose(): void;
}

const defaultTimers: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createTelemetry(options: TelemetryOptions): Telemetry {
  const now = options.now ?? (() => Date.now());
  const timers = options.timers ?? defaultTimers;
  const warn = options.warn ?? ((message: string, detail: unknown) => console.warn(message, detail));
  /** This TV's answer (`null`: not read yet). */
  let on: boolean | null = null;
  /** A kids profile is in use (a switch of viewer starts the app again). */
  let kids = false;
  let held: TelemetryEvent[] = [];
  /** The last plays, stalls and crashes, for a report (kept while off too). */
  const latest: TelemetryEvent[] = [];
  /** When the first held event came (`null`: none held). */
  let pendingSince: number | null = null;
  /** The last send left events in the queue: one more after the gap. */
  let retry = false;
  let started = false;
  let disposed = false;
  let running = false;
  let hidden = false;
  /** When the last send began. */
  let lastStart = -Infinity;
  let timer: unknown = null;
  let unsubscribe: (() => void) | null = null;
  /** `sendNow` calls waiting for the next send. */
  let waiters: ((result: TelemetrySendResult | null) => void)[] = [];

  const clearTimer = (): void => {
    // (Clearing a timer that fired, or none, does nothing.)
    timers.clear(timer);
    timer = null;
  };

  /** Times the next send, when one may come. */
  const arm = (): void => {
    clearTimer();
    // (`dispose` ends `started` too.)
    if (!started || running || hidden || on !== true || kids) return;
    let due = Infinity;
    if (pendingSince !== null) due = Math.max(pendingSince + TELEMETRY_FIRST_MS, lastStart + TELEMETRY_GAP_MS);
    else if (retry) due = lastStart + TELEMETRY_GAP_MS;
    if (due === Infinity) return;
    timer = timers.set(() => void run(), Math.max(0, due - now()));
  };

  /** A kids profile: what was recorded goes, the plays and crashes kept for a report too. */
  const quiet = (): void => {
    kids = true;
    held = [];
    latest.length = 0;
    pendingSince = null;
  };

  /** Puts a dead worker's events back before the ones recorded since, the newest kept. */
  const putBack = (events: TelemetryEvent[], since: number | null): void => {
    if (on === false || kids || events.length === 0) return;
    const merged = events;
    for (let i = 0; i < held.length; i++) merged.push(held[i]!);
    held = merged.length > TELEMETRY_MEMORY_MAX ? merged.slice(merged.length - TELEMETRY_MEMORY_MAX) : merged;
    pendingSince = since;
  };

  async function run(): Promise<void> {
    if (running) return;
    clearTimer();
    running = true;
    lastStart = now();
    const events = held;
    held = [];
    const since = pendingSince;
    pendingSince = null;
    const answered = waiters;
    waiters = [];
    let answer: TelemetrySendResult | null = null;
    try {
      const call = options.request();
      answer = on !== false && options.closed?.() === true ? { state: 'empty' } : await options.engine.sendTelemetry({ events, base: call.base, platform: call.platform, appVersion: call.appVersion, sampling: call.sampling });
    } catch (error) {
      warn('Telemetry was not sent', error);
      putBack(events, since);
    }
    running = false;
    // (The sync can make the viewer watching a kids one with no new start.)
    if (answer !== null && answer.state === 'kids') quiet();
    retry = answer !== null && (answer.state === 'failed' || ((answer.state === 'sent' || answer.state === 'refused') && answer.queued > 0));
    if (answer !== null && answer.state === 'failed') warn('Telemetry was not sent', answer.failure === 'status' ? answer.status : answer.failure);
    else if (answer !== null && answer.state === 'refused') warn('Telemetry was refused', answer.status);
    for (let i = 0; i < answered.length; i++) answered[i]!(answer);
    // (Once disposed, no call waits and nothing is armed: `started` is over.)
    if (waiters.length > 0) {
      void run();
      return;
    }
    // While hidden: one send for each time the app is hidden.
    arm();
  }

  const onLifecycle = (event: LifecycleEvent): void => {
    if (event === 'hidden') {
      if (hidden) return;
      hidden = true;
      // A timer is armed only for what is pending, so this send clears it; one in progress counts.
      if (on === true && !kids && (pendingSince !== null || retry)) void run();
      return;
    }
    hidden = false;
    arm();
  };

  return {
    record(event) {
      if (kids) return;
      if (event.kind === 'play_result' || event.kind === 'stall' || event.kind === 'crash') {
        latest.push(event);
        if (latest.length > DIAG_EVENTS_MAX) latest.shift();
      }
      if (on === false) return;
      held.push(event);
      if (held.length > TELEMETRY_MEMORY_MAX) held.shift();
      if (pendingSince === null) {
        pendingSince = now();
        arm();
      }
    },
    recent() {
      return latest.slice();
    },
    load(value, child = false) {
      on = value;
      if (child) quiet();
      if (!value) {
        held = [];
        pendingSince = null;
      }
      arm();
    },
    setOn(value) {
      if (on === value) return Promise.resolve();
      on = value;
      // On: nothing is pending (off held none), and the next event arms a send.
      if (value) return Promise.resolve();
      held = [];
      pendingSince = null;
      // The worker reads the answer and clears the queue and the ID: now, or right after
      // the send in progress (which read the switch before it changed). That send's answer ends a
      // retry, and its start clears a timer.
      if (!started) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiters.push(() => resolve());
        void run();
      });
    },
    start() {
      if (disposed || started) return;
      started = true;
      if (options.lifecycle) unsubscribe = options.lifecycle(onLifecycle);
      arm();
    },
    stop() {
      started = false;
      clearTimer();
      unsubscribe?.();
      unsubscribe = null;
      hidden = false;
    },
    sendNow() {
      if (!started) return Promise.resolve(null);
      return new Promise<TelemetrySendResult | null>((resolve) => {
        waiters.push(resolve);
        void run();
      });
    },
    idle() {
      return !running;
    },
    dispose() {
      disposed = true;
      started = false;
      clearTimer();
      unsubscribe?.();
      unsubscribe = null;
      const left = waiters;
      waiters = [];
      for (let i = 0; i < left.length; i++) left[i]!(null);
    },
  };
}
