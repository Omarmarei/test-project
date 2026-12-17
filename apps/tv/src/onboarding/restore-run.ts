import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';
import type { BackupRestoreResult, CancelToken } from '@lablo/data/client';
import { CancelSource } from '@lablo/data/client';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import { storedSources } from './engine-loader';

/**
 * One restore at a time during setup: a typed backup code's (./restore-code.ts, RELAY step 32d3c)
 * and the one found by the TV's ID (./look-back.ts). Each is prepared first (the request, the data
 * engine's free slot), then the backup worker runs under a time limit with scrypt's progress.
 *
 * - **What can be trusted:** the worker's answers say what it wrote (`none`, `newer`,
 *   `unreadable` and `failed` wrote nothing: onboarding stays where it was). A rejection (a cancel,
 *   the time limit, a worker that died) may come just after the restore committed, so the
 *   profile is read again then: a source there is a restore.
 * - **Once:** an answer from a restore that was cancelled is dropped, unless it says the profile
 *   has a source (`restored`, `kept`): the app starts again whatever the screen shows.
 */

/** A restore gives up after this long (CI: 4.2 s on Chromium 56; an old TV is slower). */
export const RESTORE_LIMIT_MS = 30_000;

/** What an end that wasn't a restore says: the worker's answer, or `network` for the time limit too, `other` for a worker that died. */
export type RestoreNotice = 'none' | 'newer' | 'unreadable' | 'network' | 'rate' | 'status' | 'other';
export type RunPhase = 'idle' | 'restoring' | 'restarting';

/** What an answer that isn't a restore says (`null` for `restored` and `kept`, which start the app again). */
export function restoreNotice(result: BackupRestoreResult): RestoreNotice | null {
  if (result.state === 'failed') {
    if (result.failure === 'rate') return 'rate';
    return result.failure === 'status' ? 'status' : 'network';
  }
  if (result.state === 'none' || result.state === 'newer' || result.state === 'unreadable') return result.state;
  return null;
}

/** The worker's call, given the progress and the cancel of its run. */
export type RestoreCall = (options: { readonly onProgress: (fraction: number) => void; readonly cancel: CancelToken }) => Promise<BackupRestoreResult>;

/** What a run needs from the app around it. */
export interface RestoreRunHost {
  readonly engine: { profile(): Promise<LoadedProfile | null> };
  /** The app starts again on the profile: `true` after a restore ("Welcome back"), `false` plainly. */
  restart(restored: boolean): void;
  readonly limitMs?: number;
  readonly timers?: SchedulerTimers;
  /** Where a worker that died is told (default `console.warn`). */
  readonly warn?: (message: string, detail: unknown) => void;
}

export interface RestoreRun {
  readonly phase: ReadonlySignal<RunPhase>;
  /** scrypt's progress, 0 to 1 (`null` before the first report). */
  readonly progress: ReadonlySignal<number | null>;
  /**
   * Starts one: `prepare` answers the worker's call, or why there is none to make (the time limit
   * starts with the call). `ended` gets why it wasn't a restore (`null`: the worker was cancelled
   * from elsewhere), never after `cancel`.
   */
  start<Reason = never>(prepare: () => Promise<RestoreCall | { readonly none: Reason }>, ended: (notice: RestoreNotice | Reason | null) => void): void;
  /** Cancels the one running, at once; its worker's end is still read (a restore that had committed starts the app again). */
  cancel(): void;
  /** Cancels too, and nothing settles after it. */
  dispose(): void;
}

const REAL_TIMERS: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** One restore: its cancel, its time limit, and whether the limit ended it. */
interface Run {
  readonly cancel: CancelSource;
  limit: unknown;
  limited: boolean;
}

export function createRestoreRun(host: RestoreRunHost, died: string): RestoreRun {
  const timers = host.timers ?? REAL_TIMERS;
  const warn = host.warn ?? ((message: string, detail: unknown) => console.warn(message, detail));
  const phase = signal<RunPhase>('idle');
  const progress = signal<number | null>(null);
  /** The restore whose answers count (`null`: none, or it was cancelled, or the app is starting again). */
  let current: Run | null = null;
  let disposed = false;

  const stopLimit = (run: Run): void => {
    if (run.limit !== null) timers.clear(run.limit);
    run.limit = null;
  };

  /** The profile has a source now: the app starts again, once; a restore still running answers to nobody. */
  const restart = (restored: boolean): void => {
    if (disposed || phase.peek() === 'restarting') return;
    current = null;
    phase.value = 'restarting';
    host.restart(restored);
  };

  /** Drops the run and ends its worker; false with none running. */
  const drop = (): boolean => {
    const run = current;
    if (run === null) return false;
    current = null;
    stopLimit(run);
    run.cancel.cancel();
    return true;
  };

  return {
    phase,
    progress,
    start(prepare, ended) {
      if (disposed || phase.peek() !== 'idle') return;
      const mine: Run = { cancel: new CancelSource(), limit: null, limited: false };
      current = mine;
      phase.value = 'restoring';
      progress.value = null;

      const settle = (notice: Parameters<typeof ended>[0]): void => {
        if (current !== mine) return;
        current = null;
        phase.value = 'idle';
        ended(notice);
      };

      const answered = (result: BackupRestoreResult): void => {
        stopLimit(mine);
        if (result.state === 'restored' || result.state === 'kept') restart(result.state === 'restored');
        else settle(restoreNotice(result));
      };

      /** A rejection: a cancel, the time limit or a worker that died, maybe after the restore committed. */
      const broke = (error: unknown): void => {
        stopLimit(mine);
        const cancelled = (error as { code?: unknown } | null)?.code === 'cancelled';
        if (!cancelled) warn(died, error);
        host.engine
          .profile()
          .catch((): LoadedProfile | null => null)
          .then((profile) => {
            if (storedSources(profile).length > 0) restart(true);
            else settle(mine.limited ? 'network' : cancelled ? null : 'other');
          });
      };

      prepare().then((call) => {
        // Cancelled or disposed while waiting (both drop it).
        if (current !== mine) return;
        if (typeof call !== 'function') {
          settle(call.none);
          return;
        }
        mine.limit = timers.set(
          () => {
            mine.limited = true;
            mine.cancel.cancel();
          },
          host.limitMs ?? RESTORE_LIMIT_MS,
        );
        let answer: Promise<BackupRestoreResult>;
        try {
          answer = call({
            onProgress: (fraction) => {
              if (current === mine) progress.value = fraction;
            },
            cancel: mine.cancel.token,
          });
        } catch (error) {
          answer = Promise.reject(error);
        }
        answer.then(answered, broke);
      }, broke);
    },
    cancel() {
      if (drop()) phase.value = 'idle';
    },
    dispose() {
      disposed = true;
      drop();
    },
  };
}
