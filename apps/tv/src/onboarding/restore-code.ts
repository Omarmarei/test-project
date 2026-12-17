import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';
import type { BackupCodeRequest, BackupRestoreResult, CancelToken } from '@lablo/data/client';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import type { CodeProblem } from './code-text';
import { codeProblem, codeTyped } from './code-text';
import type { RestoreCall, RestoreNotice, RestoreRunHost } from './restore-run';
import { createRestoreRun } from './restore-run';

/**
 * "Restore with a backup code" at the first start (RELAY step 32d3c, architecture.md §3.3 B): the
 * source screen's last row opens this screen on onboarding's navigator. A TV that backed up
 * under its backup code (no device ID: "Not now", or a platform that gives none) gets its
 * profile back after a wipe by typing the code that Settings › Backup showed.
 *
 *   typing     the field (its letters drawn in upper case, in groups of four as typed) and
 *              "Restore". OK on "Restore" checks the field first (`codeProblem`): text that can't
 *              be a code puts its problem under the field and the focus back on it, and no
 *              worker starts. An answer that wasn't a restore shows over the button.
 *   restoring  "Opening your backup", scrypt's progress, "Cancel" (Back too). It first waits for
 *              the data engine's refresh slot (`slotFree`): a load cancelled just before may still
 *              be committing a catalog, which the restore's clear must come after.
 *   restarting the profile has a source now: the app starts again (`restart`). `restored`: as after
 *              Settings' "Restore it" ("Welcome back", then the live screen); `kept` (a source got
 *              there meanwhile): a plain start on that profile.
 *
 * The run itself, its time limit and which answers count: ./restore-run.ts.
 */

export const RESTORE_CODE_SCREEN = 'restore-code';
/** The field's input (the text editor finds it by this DOM id). */
export const CODE_FIELD = 'onboarding-code';
/** The screen's zones: the field (not while restoring), and the button. */
export const CODE_ZONE = 'field';
export const CODE_ACTIONS = 'actions';

// The field's helpers live in ./code-text (licence.js reads them too); this file is onboarding.js's.
export type { CodeProblem } from './code-text';
export { codeProblem, codeTyped } from './code-text';
export type { RestoreNotice } from './restore-run';
export { restoreNotice } from './restore-run';
export type RestorePhase = 'typing' | 'restoring' | 'restarting';

/** What the screen needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface RestoreCodeEngine {
  restoreBackupCode(request: BackupCodeRequest, options: { readonly onProgress?: (fraction: number) => void; readonly cancel?: CancelToken }): Promise<BackupRestoreResult>;
  profile(): Promise<LoadedProfile | null>;
}

/** What the screen needs from the app around it (main.tsx): onboarding stays free of `location`. */
export interface RestoreCodeHost extends RestoreRunHost {
  readonly engine: RestoreCodeEngine;
  /** The request's half from the build: the scrypt salt's platform and app id, and the API's origin. */
  readonly build: { readonly platform: string; readonly appId: string; readonly base: string };
  /** Whether this TV keeps its backup under its own ID: it said yes to the backup, and the platform gives the ID. A typed code then stays the other TV's. */
  underId(): Promise<boolean>;
  /** Resolves once no catalog or guide refresh holds the data engine's slot. */
  slotFree(): Promise<void>;
}

export interface RestoreCodeOptions {
  readonly nav: Navigator;
  /** Opens the field's edit (OK on the field). */
  readonly editor: Pick<TextEditor, 'open'>;
  readonly host: RestoreCodeHost;
}

export interface RestoreCode {
  /** The field's text as drawn: upper case, in groups of four. */
  readonly text: ReadonlySignal<string>;
  readonly problem: ReadonlySignal<CodeProblem | null>;
  readonly notice: ReadonlySignal<RestoreNotice | null>;
  readonly phase: ReadonlySignal<RestorePhase>;
  /** scrypt's progress, 0 to 1 (`null` before the first report of a restore). */
  readonly progress: ReadonlySignal<number | null>;
  /** Each change of the field: drawn again, and its problem and the last answer cleared. */
  setText(value: string): void;
  /** Pushes the screen (the text typed before is kept). */
  open(): void;
  /** Cancels a restore running; nothing settles after it. */
  dispose(): void;
}

function zones(field: number): readonly ZoneSpec[] {
  return [
    { kind: 'list', id: CODE_ZONE, axis: 'vertical', count: field, neighbours: { down: CODE_ACTIONS } },
    { kind: 'list', id: CODE_ACTIONS, axis: 'horizontal', count: 1, neighbours: { up: CODE_ZONE } },
  ];
}

export function createRestoreCode(options: RestoreCodeOptions): RestoreCode {
  const { nav, editor, host } = options;
  const restoring = createRestoreRun(host, 'The backup code restore failed');
  const text = signal('');
  const problem = signal<CodeProblem | null>(null);
  const notice = signal<RestoreNotice | null>(null);
  const phase = computed<RestorePhase>(() => (restoring.phase.value === 'idle' ? 'typing' : restoring.phase.value));
  let screen: Screen | null = null;
  let disposed = false;

  /** The field and "Restore" again, the focus on `zone` (the screen can't be left while restoring). */
  const typing = (zone: string): void => {
    screen?.update(zones(1)[0]!);
    screen?.focus(zone, 0);
  };

  /** Cancel or Back while restoring: the field again at once; the worker's end is still read. */
  const cancelRun = (): void => {
    restoring.cancel();
    typing(CODE_ACTIONS);
  };

  const run = (typed: string): void => {
    notice.value = null;
    // "Restore" was pressed: the focus is on the button, which stays as "Cancel".
    screen?.update(zones(0)[0]!);
    restoring.start(
      () =>
        // (An answer that can't be read: the code stays the other TV's, so its backup is never touched.)
        Promise.all([host.underId().catch(() => true), host.slotFree()]).then(([underId]): RestoreCall => {
          const request: BackupCodeRequest = { platform: host.build.platform, appId: host.build.appId, base: host.build.base, code: typed, underId };
          return (options) => host.engine.restoreBackupCode(request, options);
        }),
      (why) => {
        notice.value = why;
        typing(why === 'none' ? CODE_ZONE : CODE_ACTIONS);
      },
    );
  };

  const submit = (): void => {
    const typed = text.peek();
    const found = codeProblem(typed);
    problem.value = found;
    if (found !== null) {
      screen?.focus(CODE_ZONE, 0);
      return;
    }
    run(typed);
  };

  return {
    text,
    problem,
    notice,
    phase,
    progress: restoring.progress,
    setText(value: string): void {
      text.value = codeTyped(value);
      problem.value = null;
      notice.value = null;
    },
    open(): void {
      if (disposed) return;
      problem.value = null;
      notice.value = null;
      screen = nav.push({
        id: RESTORE_CODE_SCREEN,
        zones: zones(1),
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          const now = phase.peek();
          if (now === 'restoring') cancelRun();
          // Typing: the navigator's own Back (the source screen again).
          return now !== 'typing';
        },
        onSelect: (focus) => {
          const now = phase.peek();
          if (now === 'restoring') cancelRun();
          else if (now === 'typing') {
            if (focus.zone === CODE_ZONE) editor.open(CODE_FIELD);
            else submit();
          }
        },
      });
    },
    dispose(): void {
      disposed = true;
      restoring.dispose();
    },
  };
}
