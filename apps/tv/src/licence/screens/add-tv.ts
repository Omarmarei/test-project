import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { LicenceLinkFailure, LicenceLinkProgress, LicenceLinkResult, LicenceSeat, LicenceSeatsResult } from '@lablo/data/client';
import { PAIR_POLL_MS } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { PairStatus } from '@lablo/protocol';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import type { CodeProblem } from '../../onboarding/code-text';
import { codeTyped } from '../../onboarding/code-text';
import type { PairTimers } from '../../pairing/pair-state';
import type { LicenceView } from '../licence-schedule';

/**
 * Your TVs › "Add a TV" (RELAY step 73b2b2, ADR-016 §B; PLAN-2 §6.2), licence.js's screen on a TV
 * that keeps the Lablo code: the new TV shows a short code on its link screen (73b2a), this TV
 * sends it the kept code sealed to the new TV's key, and waits for the new TV's join.
 *
 * - **typing:** the steps, the own keyboard's field for the new TV's code (drawn as typed: upper
 *   case, groups of four, left to right in both languages), "Send", "Close" (T11, as Back). OK on "Send" reads the field
 *   as the phone does (`readLinkCode`: separators dropped, I and L as 1, O as 0); text that can't
 *   be a code puts its problem under the field, and nothing is sent.
 * - **sending:** the licence worker's `link` (main's `HouseholdHost.link`): it reads the kept code,
 *   asks the new TV's key from `GET /v1/link/:code`, seals the code to it and posts it. "Close".
 * - **waiting:** `linkProgress` every `PAIR_POLL_MS` (one at a time): "Waiting for the new TV…",
 *   "The new TV has it" once received, "still trying" while a read fails (it keeps polling).
 *   Stopped while the app is hidden, asked at once when it shows. "Close".
 * - **added:** the new TV joined: "TV added", "Done"; `added()` (Your TVs loads again, and the
 *   licence runs for the page's count). Once the list answers, the line says what covers the new
 *   TV (`cover`, step 96m3, T7: `addedCover`), else that it is on the code.
 * - **A failure** goes back to typing with a notice: no TV shows the code (`unknown`), the code
 *   was used or ended (`new-code`), too many tries (`rate`), the rest (`failed`), or the new TV's
 *   own status: `full`, `elsewhere`, anything else `join-failed`. The focus goes to the field,
 *   or to "Send" where sending again may work (`rate`, `failed`).
 *
 * Back or "Close" leaves at any time: a send already made stays made; nothing waits on it. The
 * Lablo code never comes here (the licence worker reads it). licence.js code (a lazy file).
 */

export const LICENCE_ADD_TV_SCREEN = 'licence-add-tv';
/** The field's input (the text editor finds it by this DOM id). */
export const ADD_TV_FIELD = 'licence-add-tv-code';
/** A link code's characters (`pairCode` in `@lablo/protocol/pairing`, which licence.js doesn't load: a test pins them equal). */
export const LINK_CODE_LENGTH = 8;

/** Crockford base32 (no I, L, O, U), the pairing codes' alphabet. */
const LINK_CODE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export type AddTvPhase = 'typing' | 'sending' | 'waiting' | 'added';
/** Why the code didn't get the new TV on: what a failed send or the new TV's status says. */
export type AddTvNotice = 'unknown' | 'new-code' | 'rate' | 'failed' | 'full' | 'elsewhere' | 'join-failed';
export type AddTvAction = 'send' | 'close' | 'done';
/**
 * What covers the TV just added (step 96m3, T7): the code's Home, one of its Ones, or none while
 * the code holds a One (`upgrade`: "Upgrade to Home to watch on the new TV too").
 */
export type AddTvCover = 'home' | 'one' | 'upgrade';

/** What the screen needs from main (the licence worker's calls, on the API's base). */
export interface AddTvHost {
  link(pairCode: string): Promise<LicenceLinkResult>;
  linkProgress(pairCode: string): Promise<LicenceLinkProgress>;
}

export interface AddTvOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly host: AddTvHost;
  /** Opens the field's edit (OK on the field). */
  readonly editor: Pick<TextEditor, 'open'>;
  /** The app's hidden and shown: no poll while hidden. */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  readonly timers?: PairTimers;
  /**
   * The new TV joined: Your TVs loads again and the licence runs. Its answer (`addedCover`), when
   * the screen still shows "TV added", picks the line; `null` keeps "The new TV is on your Lablo code".
   */
  readonly added: () => Promise<AddTvCover | null>;
}

export interface AddTvScreen {
  /** The field's text as drawn. */
  readonly text: ReadonlySignal<string>;
  readonly problem: ReadonlySignal<CodeProblem | null>;
  readonly notice: ReadonlySignal<AddTvNotice | null>;
  readonly phase: ReadonlySignal<AddTvPhase>;
  /** While waiting: the new TV has read the code. */
  readonly received: ReadonlySignal<boolean>;
  /** While waiting: the last read of the progress failed ("still trying"). */
  readonly trouble: ReadonlySignal<boolean>;
  /** Once added: what covers the new TV (`null`: not known, or nothing to say). */
  readonly cover: ReadonlySignal<AddTvCover | null>;
  /** Each change of the field: drawn again, its problem and the last notice cleared. */
  setText(value: string): void;
  /** Pushes the screen with an empty field. */
  open(): void;
}

/** The typed text without spaces, dashes, tabs and new lines, upper case, I and L read as 1, O as 0. */
function plain(typed: string): string {
  let out = '';
  for (let i = 0; i < typed.length; i++) {
    const char = typed.charAt(i).toUpperCase();
    if (char === ' ' || char === '-' || char === '\t' || char === '\n') continue;
    out += char === 'I' || char === 'L' ? '1' : char === 'O' ? '0' : char;
  }
  return out;
}

/** The new TV's code in `typed` as the phone reads one (`normalizeCode`), or `null`. */
export function readLinkCode(typed: string): string | null {
  const code = plain(typed);
  return LINK_CODE.test(code) ? code : null;
}

/** Why `typed` can't be a code (`null`: it can). */
export function linkCodeProblem(typed: string): CodeProblem | null {
  const code = plain(typed);
  if (LINK_CODE.test(code)) return null;
  if (code.length === 0) return 'required';
  return code.length === LINK_CODE_LENGTH ? 'invalid' : 'length';
}

/** What a send that failed says. */
export function sendNotice(failure: LicenceLinkFailure): AddTvNotice {
  if (failure === 'unknown') return 'unknown';
  if (failure === 'used') return 'new-code';
  return failure === 'rate' ? 'rate' : 'failed';
}

/** What the new TV's status says (`null`: it joined). */
export function doneNotice(status: PairStatus): AddTvNotice | null {
  if (status === 'joined') return null;
  if (status === 'full') return 'full';
  return status === 'elsewhere' ? 'elsewhere' : 'join-failed';
}

/**
 * What covers the TV just added (step 96m3, T7), from Your TVs before the add (`before`, `null`
 * when it wasn't drawn) and its reload (`after`), whose one new seat says `covered` (step 96m1),
 * and what the code holds (`code`, this TV's view: an add changes no licence). `null` when that
 * can't be told: no list before, a failed reload, no new seat or more than one, a code holding
 * nothing known or a pass.
 */
export function addedCover(before: readonly LicenceSeat[] | null, after: LicenceSeatsResult | null, code: LicenceView['code']): AddTvCover | null {
  if (before === null || after === null || !after.ok || code === undefined || code.kind === 'pass') return null;
  const known = before.map((seat) => seat.seat);
  const fresh = after.seats.filter((seat) => known.indexOf(seat.seat) < 0);
  if (fresh.length !== 1) return null;
  if (fresh[0]!.covered) return code.kind;
  return code.kind === 'one' ? 'upgrade' : null;
}

/** The phase's buttons: while typing, "Send" then a plain "Close" (T11); otherwise one. */
export function addTvActions(phase: AddTvPhase): AddTvAction[] {
  if (phase === 'typing') return ['send', 'close'];
  return phase === 'added' ? ['done'] : ['close'];
}

function zones(phase: AddTvPhase): ZoneSpec[] {
  return [
    { kind: 'list', id: 'field', axis: 'vertical', count: phase === 'typing' ? 1 : 0, neighbours: { down: 'actions' } },
    { kind: 'list', id: 'actions', axis: 'horizontal', count: addTvActions(phase).length, neighbours: { up: 'field' } },
  ];
}

const REAL_TIMERS: PairTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createAddTv(options: AddTvOptions): AddTvScreen {
  const { nav, host, editor } = options;
  const timers = options.timers ?? REAL_TIMERS;
  const text = signal('');
  const problem = signal<CodeProblem | null>(null);
  const notice = signal<AddTvNotice | null>(null);
  const phase = signal<AddTvPhase>('typing');
  const received = signal(false);
  const trouble = signal(false);
  const cover = signal<AddTvCover | null>(null);

  let screen: Screen | null = null;
  /** Bumps with each send and when the screen leaves: an older call's answer is dropped. */
  let seq = 0;
  /** The code sent, while waiting. */
  let sent = '';
  let pollTimer: unknown = null;
  let polling = false;
  let hidden = false;
  let stopLifecycle: (() => void) | null = null;
  let stopNav: (() => void) | null = null;

  const shown = (): boolean => screen !== null && screen.open;

  /** The zones for the phase, and the focus: the field, or the one button. */
  const show = (next: AddTvPhase, focusField: boolean): void => {
    phase.value = next;
    if (!shown()) return;
    for (const zone of zones(next)) screen!.update(zone);
    if (focusField) screen!.focus('field', 0);
    else screen!.focus('actions', 0);
  };

  const clearPoll = (): void => {
    if (pollTimer !== null) timers.clear(pollTimer);
    pollTimer = null;
  };

  /**
   * The next read in `PAIR_POLL_MS`, unless the app is hidden (shown, it reads at once). Every
   * caller is an answer for this opening while waiting, with no timer set.
   */
  const schedule = (): void => {
    if (!hidden) pollTimer = timers.set(poll, PAIR_POLL_MS);
  };

  /** Back to the field with why (an answer: no timer is set). */
  const fail = (found: AddTvNotice): void => {
    notice.value = found;
    show('typing', found !== 'rate' && found !== 'failed');
  };

  const answered = (progress: LicenceLinkProgress): void => {
    if (progress.state === 'done') {
      const found = doneNotice(progress.status);
      if (found !== null) {
        fail(found);
        return;
      }
      show('added', false);
      const mine = seq;
      options.added().then(
        (found) => {
          if (mine === seq) cover.value = found;
        },
        (error: unknown) => {
          console.warn('The TVs could not be read after the add', error);
        },
      );
      return;
    }
    if (progress.state === 'ended') {
      fail('new-code');
      return;
    }
    batch(() => {
      trouble.value = progress.state === 'failed';
      if (progress.state !== 'failed') received.value = progress.state === 'received';
    });
    schedule();
  };

  function poll(): void {
    pollTimer = null;
    const mine = seq;
    polling = true;
    host.linkProgress(sent).then(
      (progress) => {
        polling = false;
        if (mine === seq) answered(progress);
      },
      (error: unknown) => {
        polling = false;
        if (mine !== seq) return;
        console.warn('The new TV’s progress could not be read', error);
        trouble.value = true;
        schedule();
      },
    );
  }

  const submit = (): void => {
    const typed = text.peek();
    const found = linkCodeProblem(typed);
    problem.value = found;
    if (found !== null) {
      screen?.focus('field', 0);
      return;
    }
    const code = readLinkCode(typed)!;
    seq += 1;
    const mine = seq;
    batch(() => {
      notice.value = null;
      received.value = false;
      trouble.value = false;
      cover.value = null;
    });
    show('sending', false);
    host.link(code).then(
      (result) => {
        if (mine !== seq) return;
        if (!result.ok) {
          fail(sendNotice(result.failure));
          return;
        }
        sent = code;
        show('waiting', false);
        schedule();
      },
      (error: unknown) => {
        if (mine !== seq) return;
        console.warn('The Lablo code could not be sent', error);
        fail('failed');
      },
    );
  };

  /** The screen left: the answers from here on are dropped, the poll stops. */
  const close = (): void => {
    seq += 1;
    clearPoll();
    stopLifecycle?.();
    stopLifecycle = null;
    stopNav?.();
    stopNav = null;
    screen = null;
  };

  return {
    text,
    problem,
    notice,
    phase,
    received,
    trouble,
    cover,
    setText(value) {
      batch(() => {
        text.value = codeTyped(value);
        problem.value = null;
        notice.value = null;
      });
    },
    open() {
      if (screen !== null) close();
      hidden = false;
      batch(() => {
        text.value = '';
        problem.value = null;
        notice.value = null;
        phase.value = 'typing';
        received.value = false;
        trouble.value = false;
        cover.value = null;
      });
      const pushed = nav.push({
        id: LICENCE_ADD_TV_SCREEN,
        zones: zones('typing'),
        onSelect: (focus) => {
          const now = phase.peek();
          if (focus.zone === 'field' && now === 'typing') {
            // The editor's Done moves Down: onto "Send", whichever button was last.
            pushed.remember('actions', 0);
            editor.open(ADD_TV_FIELD);
          } else if (now === 'typing' && addTvActions(now)[focus.index] === 'send') submit();
          else nav.pop();
        },
      });
      screen = pushed;
      stopNav = nav.subscribe(() => {
        if (!pushed.open && screen === pushed) close();
      });
      if (options.lifecycle !== undefined) {
        stopLifecycle = options.lifecycle((event) => {
          if (event === 'hidden') {
            hidden = true;
            clearPoll();
          } else if (event === 'visible') {
            hidden = false;
            if (phase.peek() === 'waiting' && !polling && pollTimer === null) poll();
          }
        });
      }
    },
  };
}
