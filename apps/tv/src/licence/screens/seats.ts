import type { ReadonlySignal } from '@preact/signals';
import { batch, computed, signal } from '@preact/signals';
import { readBackupCode } from '@lablo/crypto/backup-code';
import type { LicenceResult, LicenceSeat, LicenceSeatsResult, SyncRunResult } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import type { CodeProblem } from '../../onboarding/code-text';
import type { PairTimers } from '../../pairing/pair-state';
import { codeProblem, codeTyped } from '../../onboarding/code-text';
import type { AddTvScreen } from './add-tv';
import { addedCover, createAddTv } from './add-tv';
import type { HouseholdHost } from './household';
import { seatLabel } from './household';
import type { LicenceSource } from './licence-page';

/**
 * The household's TVs (RELAY step 73b1, ADR-016 §B; PLAN-2 §6.2), licence.js's screens over the
 * Licence page:
 *
 * - **"Type a Lablo code"** (`LICENCE_JOIN_SCREEN`): the own keyboard's field (onboarding's
 *   `codeTyped` and `codeProblem`: upper case, groups of four), then "Add this TV". OK there checks
 *   the field first; a code that reads is a join, a licence run on main's schedule
 *   (`checkNow({label, code})`: the licence worker derives the key and asks for a seat). While it
 *   runs: "Adding this TV…" (scrypt takes seconds on a TV) and "Close"; Back or Close leaves, and
 *   the run goes on (its answer sets the view and the page's line). It works: back to the page, whose line says so (`joined`). It doesn't:
 *   a line under the field, the focus on the field (`unknown`: no TVs use the code), on "See the
 *   TVs" (`full`: the code has 5 TVs, and this TV has no seat: their list for the typed code, to
 *   free a dead TV's seat) or on the button (`elsewhere`: this TV is on another code; `failed`).
 * - **"Your TVs"** (`LICENCE_TVS_SCREEN`): the kept code's TVs, or a typed code's, from the licence
 *   worker (labels opened there), loading first and "Try again" after a failure. The kept code's
 *   list opens after the parental PIN when one is set (step 78y1: as "Show the Lablo code", the PIN
 *   guards what the kept code can do); a typed code's at once (it brings its own right: anyone
 *   holding it can do the same from any TV). OK on a TV asks
 *   "Remove …?" (`LICENCE_REMOVE_SCREEN`: Cancel, Remove); a removal answers the new list, and runs
 *   the licence (`checkNow()`) so the page's count and this TV's own licence follow. A seat gone
 *   meanwhile (`unknown`) loads the list again. A removal past the household's cap (step 78x4:
 *   `conflict`) says when one is allowed again, with "Close" alone.
 * - **"Add a TV"** (step 73b2b2: add-tv.ts) before "Close", only on the kept code's list (not a
 *   typed code's) with a host that links. Sending the code to a TV gives that TV the code, so it
 *   sits behind the parental PIN: the list's own (step 78y1), not a second one. A TV added loads
 *   the list again and runs the licence.
 * - **"Keep this TV in sync"** (step 80f3, ADR-018 §G) under the TVs, only on the kept code's list
 *   with a host that syncs (main's schedule): On or Off, and a line from the schedule's last answer
 *   ("Synced just now", "Synced N minutes ago", drawn again every `SYNC_TICK_MS` while the list is
 *   open; "Update Lablo to keep this TV in sync" for a newer format). Before the first answer the
 *   switch reads On, the default ("Not synced yet"). OK turns it over at once (the schedule's
 *   `keep`): the switch shows the new value until that run's answer, the one after the run in
 *   progress when there is one (the schedule runs `keep` right after it).
 *
 * The typed code stays in licence.js only while its screen needs it; the kept code never comes
 * here (the licence worker names the household). licence.js code (a lazy file): main-safe.
 */

export const LICENCE_JOIN_SCREEN = 'licence-join';
export const LICENCE_TVS_SCREEN = 'licence-tvs';
export const LICENCE_REMOVE_SCREEN = 'licence-remove';
/** The join's input (the text editor finds it by this DOM id). */
export const JOIN_FIELD = 'licence-join-code';

/** The join screen's state: the field and its button, or a join running. */
export type JoinPhase = 'typing' | 'joining';
/** Why a join didn't work. */
export type JoinNotice = 'unknown' | 'replaced' | 'full' | 'elsewhere' | 'failed';
/** The join's buttons: "Add this TV", "See the TVs" when the code is full, a plain "Close" (T11). */
export type JoinAction = 'join' | 'see' | 'close';
/** Your TVs: loading, the list, or a failure. */
export type TvsState = 'loading' | 'ready' | 'failed';
/** Your TVs' buttons. */
export type TvsAction = 'retry' | 'add' | 'close';
/**
 * The sync row's line (step 80f3): `off` (the switch off), `syncing` (just turned on: its run's
 * answer isn't in yet), `waiting` (no answer since the app started, or nothing to sync yet:
 * `none`), `gone` (the server no longer knows this TV in the household), `newer` (sections of a
 * newer format: "Update Lablo…"), or the last run's own state.
 */
export type SyncLine = 'off' | 'not-offered' | 'syncing' | 'waiting' | 'gone' | 'newer' | 'synced' | 'too-large' | 'failed';
/** The sync row as drawn: its line and, for `synced`, the whole minutes since that answer came. */
export interface SyncRow {
  readonly line: SyncLine;
  readonly minutes: number;
}
/** The sync row's minutes are drawn again this often while the list is open. */
export const SYNC_TICK_MS = 30_000;

const REAL_TIMERS: PairTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};
/**
 * The removal's dialog: asking, removing, it failed (it stays to try again), or `capped`: the
 * household removed as many TVs as the server allows (step 78x4), with "Close" alone.
 */
export type RemoveState = 'asking' | 'removing' | 'failed' | 'capped';

export interface SeatsOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly licence: LicenceSource;
  readonly host: HouseholdHost;
  /** Opens the field's edit (OK on the field). */
  readonly editor: Pick<TextEditor, 'open'>;
  /** A join that worked: the page's line says so. */
  readonly joined: () => void;
  /** The app's hidden and shown ("Add a TV"'s poll stops while hidden). */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  /** The sync row's clock (step 80f3; default `Date.now`): the schedule's `at` is on the same one. */
  readonly now?: () => number;
  /** The sync row's redraws (default `setTimeout`). */
  readonly timers?: PairTimers;
}

export interface JoinScreen {
  /** The field's text as drawn: upper case, in groups of four. */
  readonly text: ReadonlySignal<string>;
  readonly problem: ReadonlySignal<CodeProblem | null>;
  readonly notice: ReadonlySignal<JoinNotice | null>;
  readonly phase: ReadonlySignal<JoinPhase>;
  /** Each change of the field: drawn again, its problem and the last answer cleared. */
  setText(value: string): void;
  /** Pushes the screen with an empty field (a join still running shows as such). */
  open(): void;
}

export interface TvsScreen {
  readonly state: ReadonlySignal<TvsState>;
  readonly seats: ReadonlySignal<readonly LicenceSeat[]>;
  /** The TV the dialog asks about (`null`: no dialog). */
  readonly removing: ReadonlySignal<LicenceSeat | null>;
  readonly remove: ReadonlySignal<RemoveState>;
  /** While `capped`: when one more removal is allowed (the server's time). */
  readonly until: ReadonlySignal<number | null>;
  /** The list's screen once opened: its rows draw from it under the dialog too. */
  readonly screen: Screen | null;
  /** The list offers "Add a TV" (step 73b2b2): the kept code's, with a host that links. */
  readonly adds: ReadonlySignal<boolean>;
  /** "Keep this TV in sync" (step 80f3): on the kept code's list with a host that syncs; `null` otherwise. */
  readonly sync: ReadonlySignal<SyncRow | null>;
  /**
   * Pushes the list: `code`'s TVs (a typed one, or one sent from a phone) at once; the kept code's
   * (`null`) after the parental PIN when one is set (step 78y1), over the screen it was asked from.
   */
  open(code: string | null): void;
}

export interface Seats {
  readonly join: JoinScreen;
  readonly tvs: TvsScreen;
  /** "Add a TV" (step 73b2b2; `null` without a host that links). */
  readonly add: AddTvScreen | null;
  /** Keeps this TV's answer to the sync, as the sync row's switch does: the row follows it (nothing without a host that syncs). */
  turnSync(on: boolean): void;
}

/** The join's buttons for `notice`. */
export function joinActions(notice: JoinNotice | null): JoinAction[] {
  return notice === 'full' ? ['join', 'see', 'close'] : ['join', 'close'];
}

/** Your TVs' buttons for `state`; `adds`: "Add a TV" before "Close" (step 73b2b2). */
export function tvsActions(state: TvsState, adds = false): TvsAction[] {
  const actions: TvsAction[] = state === 'failed' ? ['retry'] : [];
  if (adds) actions.push('add');
  actions.push('close');
  return actions;
}

/**
 * The sync row's line for the schedule's last answer (`null`: none since the app started) and the
 * switch just turned over (`wanted`, `null`: no run of the switch's waiting for its answer).
 * `notOffered`: Lablo isn't offered in this TV's country, so a sync that is on sends nothing.
 */
export function syncLine(last: SyncRunResult | null, wanted: boolean | null, notOffered = false): SyncLine {
  if (wanted === false || (wanted === null && last !== null && last.state === 'off')) return 'off';
  if (notOffered) return 'not-offered';
  if (wanted === true) return 'syncing';
  if (last === null || last.state === 'none') return 'waiting';
  if (last.state === 'off' || last.state === 'gone') return last.state;
  return last.newer.length > 0 ? 'newer' : last.state;
}

/** Whole minutes from `at` to `now`; none for a clock that went back. */
export function syncMinutes(at: number, now: number): number {
  return Math.max(0, Math.floor((now - at) / 60_000));
}

/** What a join's answer says (`null`: it worked). `seated`: the view says this TV has a seat (on another code, for a 409). */
export function joinNotice(result: LicenceResult | null, seated: boolean): JoinNotice | null {
  if (result === null) return 'failed';
  if (result.failure === null) return null;
  if (result.failure === 'unknown' || result.failure === 'replaced') return result.failure;
  if (result.failure === 'conflict') return seated ? 'elsewhere' : 'full';
  return 'failed';
}

function joinZones(phase: JoinPhase, notice: JoinNotice | null): ZoneSpec[] {
  return [
    { kind: 'list', id: 'field', axis: 'vertical', count: phase === 'typing' ? 1 : 0, neighbours: { down: 'actions' } },
    // While joining, one button: "Close" (the run goes on).
    { kind: 'list', id: 'actions', axis: 'horizontal', count: phase === 'typing' ? joinActions(notice).length : 1, neighbours: { up: 'field' } },
  ];
}

/** Your TVs' zones: the TVs, the sync row (`syncs`, step 80f3), the buttons; an empty one is passed over. */
function tvsZones(state: TvsState, count: number, adds: boolean, syncs: boolean): ZoneSpec[] {
  return [
    { kind: 'list', id: 'rows', axis: 'vertical', count, neighbours: { down: 'sync' } },
    { kind: 'list', id: 'sync', axis: 'vertical', count: syncs ? 1 : 0, neighbours: { up: 'rows', down: 'actions' } },
    { kind: 'list', id: 'actions', axis: 'horizontal', count: tvsActions(state, adds).length, neighbours: { up: 'sync' } },
  ];
}

/** The removal dialog's buttons: Cancel and Remove, or "Close" alone once `capped`. */
function removeZone(state: RemoveState): ZoneSpec {
  return { kind: 'list', id: 'buttons', axis: 'horizontal', count: state === 'capped' ? 1 : 2 };
}

export function createSeats(options: SeatsOptions): Seats {
  const { nav, licence, host, editor } = options;

  // Your TVs.
  const state = signal<TvsState>('loading');
  const seats = signal<readonly LicenceSeat[]>([]);
  const removing = signal<LicenceSeat | null>(null);
  const remove = signal<RemoveState>('asking');
  const until = signal<number | null>(null);
  const adds = signal(false);
  let list: Screen | null = null;
  /** The household the list names (`null`: the kept code's). */
  let named: string | null = null;
  /** Bumps with each opening and load: an earlier one's answer is dropped. */
  let loads = 0;

  // "Keep this TV in sync" (step 80f3): main's schedule.
  const sync = host.sync ?? null;
  const now = options.now ?? Date.now;
  const timers = options.timers ?? REAL_TIMERS;
  const syncs = signal(false);
  const notOffered = (): boolean => host.notOffered?.value === true;
  /** The switch as last turned over, until its run's answer (`null`: the answer's own). */
  const wanted = signal<boolean | null>(null);
  /** Answers still to come before the switch's run's: the run in progress when it was turned. */
  let skip = 0;
  /** The time the row's minutes are drawn at: each opening, then every `SYNC_TICK_MS`. */
  const clock = signal(0);
  sync?.last.subscribe(() => {
    if (skip > 0) skip -= 1;
    else wanted.value = null;
  });
  const syncRow = computed<SyncRow | null>(() =>
    sync === null || !syncs.value ? null : { line: syncLine(sync.last.value, wanted.value, notOffered()), minutes: syncMinutes(sync.at.value, clock.value) },
  );
  const turnSync = (on: boolean): void => {
    if (sync === null) return;
    // `keep` runs at once when no run is in progress, else right after it: that one answers first.
    skip = sync.idle() ? 0 : 1;
    wanted.value = on;
    sync.keep(on);
  };
  /** Draws the row's minutes again while `shown` is open (one list at a time: a closed one's tick ends). */
  const tick = (shown: Screen): void => {
    if (!shown.open) return;
    clock.value = now();
    timers.set(() => tick(shown), SYNC_TICK_MS);
  };

  const showList = (result: LicenceSeatsResult): void => {
    batch(() => {
      if (result.ok) seats.value = result.seats;
      state.value = result.ok ? 'ready' : 'failed';
    });
    if (list === null || !list.open) return;
    for (const zone of tvsZones(state.peek(), seats.peek().length, adds.peek(), syncs.peek())) list.update(zone);
    // No TV to focus (a failure, or none left): the buttons ("Try again" first).
    if (seats.peek().length === 0 || !result.ok) list.focus('actions', 0);
  };

  /** Reads the list again; its answer (`null`: a failure, or a later load's turn). */
  const load = (): Promise<LicenceSeatsResult | null> => {
    const mine = ++loads;
    batch(() => {
      state.value = 'loading';
      seats.value = [];
    });
    if (list !== null && list.open) for (const zone of tvsZones('loading', 0, adds.peek(), syncs.peek())) list.update(zone);
    return host.seats(named).then(
      (result) => {
        if (mine !== loads) return null;
        showList(result);
        return result;
      },
      (error: unknown) => {
        console.warn('The TVs could not be read', error);
        if (mine === loads) showList({ ok: false, failure: 'status' });
        return null;
      },
    );
  };

  const askRemove = (seat: LicenceSeat): void => {
    batch(() => {
      removing.value = seat;
      remove.value = 'asking';
    });
    const dialog = nav.push({
      id: LICENCE_REMOVE_SCREEN,
      zones: [removeZone('asking')],
      onIntent: (intent) => {
        if (intent === 'BACK') removing.value = null;
        return false;
      },
      onSelect: (focus) => {
        // Cancel, or "Close" once capped.
        if (focus.index === 0) {
          removing.value = null;
          nav.pop();
          return;
        }
        if (remove.peek() === 'removing') return;
        remove.value = 'removing';
        const mine = loads;
        const closeDialog = (): void => {
          if (nav.top === dialog) {
            removing.value = null;
            nav.pop();
          }
        };
        host.remove(seat.seat, named).then(
          (result) => {
            if (result.ok || result.failure === 'unknown') {
              closeDialog();
              // The list and the page's count (and this TV's licence, when it removed itself) follow.
              if (mine === loads) {
                if (result.ok) showList(result);
                else load();
              }
              void licence.checkNow();
              return;
            }
            if (result.failure === 'conflict') {
              // Past the household's cap (step 78x4): "Close" alone. The zone's update moves the
              // focus onto it (a position past a zone's end is clamped) and does nothing once closed.
              batch(() => {
                until.value = result.until;
                remove.value = 'capped';
              });
              dialog.update(removeZone('capped'));
              return;
            }
            remove.value = 'failed';
          },
          (error: unknown) => {
            console.warn('The TV could not be removed', error);
            remove.value = 'failed';
          },
        );
      },
    });
  };

  // "Add a TV" (step 73b2b2): with a host that sends the code.
  const sender = host.link !== undefined && host.linkProgress !== undefined ? { link: host.link.bind(host), linkProgress: host.linkProgress.bind(host) } : null;
  const add =
    sender === null
      ? null
      : createAddTv({
          nav,
          host: sender,
          editor,
          lifecycle: options.lifecycle,
          // (The add screen sits over the list: the list is open.) The new seat in the reload says
          // what covers it (step 96m3, T7), against the list as it was drawn.
          added: () => {
            const before = state.peek() === 'ready' ? seats.peek() : null;
            const listed = load();
            void licence.checkNow();
            return listed.then((after) => addedCover(before, after, licence.view.peek()?.code));
          },
        });

  /** Pushes the list: the kept code's TVs (`null`), or a typed code's. */
  const push = (code: string | null): void => {
    named = code;
    batch(() => {
      removing.value = null;
      adds.value = code === null && add !== null;
      // The sync row is this TV's: only on the kept code's list.
      syncs.value = code === null && sync !== null;
    });
    list = nav.push({
      id: LICENCE_TVS_SCREEN,
      zones: tvsZones('loading', 0, adds.peek(), syncs.peek()),
      onSelect: (focus) => {
        if (focus.zone === 'rows') {
          const seat = seats.peek()[focus.index];
          if (seat !== undefined) askRemove(seat);
          return;
        }
        if (focus.zone === 'sync') {
          turnSync(syncLine(sync!.last.peek(), wanted.peek()) === 'off');
          return;
        }
        const action = tvsActions(state.peek(), adds.peek())[focus.index];
        if (action === 'retry') load();
        // "Add a TV" asks no PIN of its own: it is only on the kept code's list, which came after it.
        else if (action === 'add') add?.open();
        else nav.pop();
      },
    });
    if (syncs.peek()) tick(list);
    load();
  };

  const tvs: TvsScreen = {
    state,
    seats,
    removing,
    remove,
    until,
    adds,
    sync: syncRow,
    get screen() {
      return list;
    },
    open(code) {
      if (code !== null) {
        push(code);
        return;
      }
      // The kept code's TVs (step 78y1): after the parental PIN when one is set, and only over the
      // screen they were asked from (a PIN given after it closed opens nothing).
      const from = nav.top;
      const go = (): void => {
        if (nav.top === from) push(null);
      };
      host.hasPin().then(
        (pin) => {
          if (pin) host.ask(go);
          else go();
        },
        (error: unknown) => console.warn('The PIN could not be read', error),
      );
    },
  };

  // Type a Lablo code.
  const text = signal('');
  const problem = signal<CodeProblem | null>(null);
  const notice = signal<JoinNotice | null>(null);
  const phase = signal<JoinPhase>('typing');
  let form: Screen | null = null;

  const refresh = (): void => {
    if (form !== null && form.open) for (const zone of joinZones(phase.peek(), notice.peek())) form.update(zone);
  };

  /** A join's answer (one runs at a time: "Add this TV" needs the field, which a join hides). */
  const answered = (result: LicenceResult | null): void => {
    const found = joinNotice(result, (licence.view.peek()?.seats ?? 0) > 0);
    if (found === null) {
      batch(() => {
        text.value = '';
        phase.value = 'typing';
      });
      if (form !== null && nav.top === form) nav.pop();
      // (After the screen left: what joins next may ask over what was under it.)
      options.joined();
      return;
    }
    batch(() => {
      notice.value = found;
      phase.value = 'typing';
    });
    refresh();
    if (form === null || nav.top !== form) return;
    if (found === 'unknown' || found === 'replaced') form.focus('field', 0);
    else form.focus('actions', found === 'full' ? 1 : 0);
  };

  const submit = (): void => {
    const typed = text.peek();
    const found = codeProblem(typed);
    problem.value = found;
    if (found !== null) {
      form?.focus('field', 0);
      return;
    }
    const code = readBackupCode(typed)!;
    batch(() => {
      phase.value = 'joining';
      notice.value = null;
    });
    refresh();
    host
      .info()
      .then((info) => licence.checkNow({ label: seatLabel(info), code }))
      .then(
        (result) => answered(result),
        (error: unknown) => {
          console.warn('The join failed', error);
          answered(null);
        },
      );
  };

  const join: JoinScreen = {
    text,
    problem,
    notice,
    phase,
    setText(value) {
      batch(() => {
        text.value = codeTyped(value);
        problem.value = null;
        notice.value = null;
      });
      refresh();
    },
    open() {
      batch(() => {
        if (phase.peek() === 'typing') text.value = '';
        problem.value = null;
        notice.value = null;
      });
      form = nav.push({
        id: LICENCE_JOIN_SCREEN,
        zones: joinZones(phase.peek(), null),
        onSelect: (focus) => {
          if (phase.peek() === 'joining') {
            nav.pop();
            return;
          }
          if (focus.zone === 'field') {
            // The editor's Done moves Down: onto "Add this TV", whichever button was last.
            form?.remember('actions', 0);
            editor.open(JOIN_FIELD);
            return;
          }
          const action = joinActions(notice.peek())[focus.index];
          if (action === 'see') tvs.open(readBackupCode(text.peek()));
          else if (action === 'close') nav.pop();
          else submit();
        },
      });
    },
  };

  return { join, tvs, add, turnSync };
}
