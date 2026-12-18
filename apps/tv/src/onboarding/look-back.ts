import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';
import type { BackupCallRequest, BackupRestoreResult, CancelToken } from '@lablo/data/client';
import type { Navigator, Screen, ScreenSpec } from '@lablo/ui';
import type { RestoreCall, RestoreNotice, RestoreRunHost, RunPhase } from './restore-run';
import { createRestoreRun } from './restore-run';

/**
 * "Is Lablo new on this TV?", setup's second screen: "New here", or "I used Lablo on this TV
 * before". The second looks for this TV's backup, and pressing it is the yes to that one look-up:
 * the TV's ID is read then (`request`), never before and never for "New here".
 *
 *   used       the two rows, "New here" first and focused. A look-up that brought nothing back puts
 *              its answer under them and the focus on "New here".
 *   looking    "Looking for your backup", scrypt's progress, "Skip" (Back too): the rows again.
 *   restarting the backup is back: the app starts again ("Welcome back", what this TV still has to
 *              answer, then the live screen).
 *
 * The run itself, its time limit and which answers count: ./restore-run.ts.
 */

export const USED_SCREEN = 'used';
export const LOOKING_SCREEN = 'looking';
/** The first screen's rows, in order. */
export const USED_NEW = 0;
export const USED_BEFORE = 1;

/** What the look-up needs from the app around it (main.tsx). */
export interface LookBackHost extends RestoreRunHost {
  readonly engine: {
    restoreBackup(request: BackupCallRequest, options: { readonly onProgress?: (fraction: number) => void; readonly cancel?: CancelToken }): Promise<BackupRestoreResult>;
    profile(): Promise<LoadedProfile | null>;
  };
  /** The request with the TV's ID, read now; `null`: the platform gives none, so there is nothing to look under. */
  request(): Promise<BackupCallRequest | null>;
  /** Resolves once no catalog or guide refresh holds the data engine's slot. */
  slotFree(): Promise<void>;
}

/** Why no backup came back: the run's reasons, or `no-id` (nothing was asked of the server). */
export type LookNotice = RestoreNotice | 'no-id';

export interface LookBack {
  /** The first screen, for the navigator. */
  readonly spec: ScreenSpec;
  readonly notice: ReadonlySignal<LookNotice | null>;
  readonly phase: ReadonlySignal<RunPhase>;
  readonly progress: ReadonlySignal<number | null>;
  dispose(): void;
}

/** `next`: "New here" was pressed. */
export function createLookBack(nav: () => Navigator, host: LookBackHost, next: () => void): LookBack {
  const run = createRestoreRun(host, 'The backup look-up failed');
  const notice = signal<LookNotice | null>(null);

  const look = (): void => {
    const rows = nav().top;
    notice.value = null;
    const looking: Screen = nav().push({
      id: LOOKING_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }],
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        // (Starting again: nothing to go back to.)
        if (run.phase.peek() === 'restarting') return true;
        run.cancel();
        return false;
      },
      onSelect: () => {
        if (run.phase.peek() === 'restarting') return;
        run.cancel();
        nav().pop();
      },
    });
    run.start<'no-id'>(
      () =>
        Promise.all([host.request(), host.slotFree()]).then(([request]) => {
          if (request === null) return { none: 'no-id' };
          const call: RestoreCall = (options) => host.engine.restoreBackup(request, options);
          return call;
        }),
      (why) => {
        notice.value = why;
        if (nav().top === looking) nav().pop();
        rows.focus('rows', USED_NEW);
      },
    );
  };

  return {
    spec: {
      id: USED_SCREEN,
      zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 2 }],
      onSelect: (focus) => {
        if (focus.index === USED_BEFORE) look();
        else next();
      },
    },
    notice,
    phase: run.phase,
    progress: run.progress,
    dispose: () => run.dispose(),
  };
}
