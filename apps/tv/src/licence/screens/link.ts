import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { PairCode, PairFailure, PairPollResult } from '@lablo/data/client';
import { PAIR_POLL_MS } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { PairStatus } from '@lablo/protocol';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import type { PairSession } from '../../data/engine';
import type { PairNote, PairTimers } from '../../pairing/pair-state';
import { PAIR_CODES, STATUS_TRIES } from '../../pairing/pair-state';
import type { HouseholdHost } from './household';
import { seatLabel } from './household';
import type { LicenceSource } from './licence-page';
import type { JoinNotice } from './seats';
import { joinNotice } from './seats';

/**
 * "Add this TV to your Lablo code" (RELAY step 73b2a, ADR-016 §B; PLAN-2 §6.2), licence.js's
 * screen for a TV with no code of its own: a short code and its QR code, as the pairing screen
 * draws them, for a phone (73b2b: a TV already on the code) to send the Lablo code sealed to this
 * TV's key (pairing's purpose `link`). Opened by the lock card's "I already have a licence" and the
 * Licence page's "I have a Lablo code".
 *
 * - **A session per opening:** a pair worker of its own (`HouseholdHost.pairing`), which holds the
 *   key and opens the payload with `openHouseholdLink`: what comes here is the code's text, never
 *   JSON (`PairPollResult`'s `code`). The worker ends when the screen leaves the stack, or after the
 *   status when a join was running then.
 * - **The poll** as the pairing screen's (`pair-state.ts`): every `PAIR_POLL_MS` while a code
 *   shows, `Retry-After` on `wait`, "still trying" after a failed poll, a code renewed when it
 *   ends until `PAIR_CODES` ended unused ("Show a new code"), a payload that isn't a code gives a
 *   new code with a note; stopped while the app is hidden, asked at once when it shows.
 * - **The join:** the code that came joins with 73b1's run (`checkNow({label, code})`): "Adding
 *   this TV…". It works: the status `joined`, the screen closes, then `joined()` (the page's line)
 *   (from the lock card, the card then closes too, the TV being unlocked). It doesn't: the join
 *   screen's notice (`joinNotice`) with "Show a new code" and "Type the Lablo code instead", or "See
 *   the TVs" (the code's TVs, to free one) and "Show a new code" for a full code. Its status
 *   (`linkStatus`) once per payload, tried up to `STATUS_TRIES` times.
 * - **"Type the Lablo code instead"** closes this screen and opens 73b1's (`type`).
 *
 * The code that came stays here only while a failed view may need it ("See the TVs"). licence.js
 * code (a lazy file): main-safe.
 */

export const LICENCE_LINK_SCREEN = 'licence-link';

export type LinkView =
  /** Asking the server for a code. */
  | { readonly kind: 'opening'; readonly note: PairNote }
  /** A code on show, polled. `trouble`: the last poll failed. */
  | { readonly kind: 'code'; readonly code: PairCode; readonly trouble: boolean; readonly note: PairNote }
  /** No code was given (`rate`: too many asked for). "Try again". */
  | { readonly kind: 'unavailable'; readonly failure: PairFailure }
  /** `PAIR_CODES` codes ended unused. "Show a new code". */
  | { readonly kind: 'ended' }
  /** The Lablo code came: this TV joins it. */
  | { readonly kind: 'joining' }
  /** The join didn't work. */
  | { readonly kind: 'failed'; readonly notice: JoinNotice };

export type LinkViewKind = LinkView['kind'];

/** The buttons of the views, in screen order. */
export type LinkAction = 'type' | 'close' | 'retry' | 'new-code' | 'see';

/** A view's buttons, a plain "Close" last on each (T11). */
export function linkActions(view: LinkView): LinkAction[] {
  if (view.kind === 'unavailable') return ['retry', 'type', 'close'];
  if (view.kind === 'ended') return ['new-code', 'type', 'close'];
  if (view.kind === 'joining') return ['close'];
  if (view.kind === 'failed') return view.notice === 'full' ? ['see', 'new-code', 'close'] : ['new-code', 'type', 'close'];
  return ['type', 'close'];
}

/**
 * The view's main button, drawn primary (`null`: none). On the code, "Type the Lablo code instead"
 * is the last resort (step 96l2, T6): the other TV and the phone come first, so no button is.
 */
export function linkPrimary(view: LinkView): LinkAction | null {
  const first = linkActions(view)[0];
  return view.kind === 'code' || first === undefined || first === 'close' ? null : first;
}

/** The status a join's notice sends to the phone (`null`: it worked). */
export function linkStatus(notice: JoinNotice | null): PairStatus {
  if (notice === null) return 'joined';
  // (A replaced code seats no TV: to the phone, none has it.)
  if (notice === 'unknown' || notice === 'replaced') return 'unknown_code';
  if (notice === 'full') return 'full';
  if (notice === 'elsewhere') return 'elsewhere';
  return 'join_failed';
}

const REAL_TIMERS: PairTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface LinkOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly licence: LicenceSource;
  readonly host: Pick<HouseholdHost, 'info'> & { pairing(): PairSession; readonly base: string };
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  readonly timers?: PairTimers;
  /** "Type the Lablo code instead": 73b1's screen. */
  readonly type: () => void;
  /** "See the TVs" for a full code: Your TVs for that code. */
  readonly see: (code: string) => void;
  /** A join that worked: the page's line says so. */
  readonly joined: () => void;
}

export interface LinkScreen {
  readonly view: ReadonlySignal<LinkView>;
  /** The status sent for the last payload (tests and the e2e read it), `null` before one. */
  readonly sent: ReadonlySignal<PairStatus | null>;
  /** Pushes the screen and asks for a code. */
  open(): void;
}

function actionsZone(view: LinkView): ZoneSpec {
  return { kind: 'list', id: 'actions', axis: 'horizontal', count: linkActions(view).length };
}

export function createLink(options: LinkOptions): LinkScreen {
  const { nav, licence, host } = options;
  const timers = options.timers ?? REAL_TIMERS;
  const view = signal<LinkView>({ kind: 'opening', note: null });
  const sent = signal<PairStatus | null>(null);

  let screen: Screen | null = null;
  let session: PairSession | null = null;
  /** Bumps on each code asked for, and on close: an older request's answer is dropped. */
  let seq = 0;
  /** Codes that ended unused since the last press (or payload). */
  let codes = 0;
  let pollTimer: unknown = null;
  let polling = false;
  let hidden = false;
  /** The session whose join runs: its worker waits for the join's status, even after the screen closed. */
  let joinsOn: PairSession | null = null;
  /** The code that came, while a failed view may need it ("See the TVs"). */
  let held: string | null = null;
  let statusRunning: Promise<unknown> | null = null;
  let stopLifecycle: (() => void) | null = null;
  let stopNav: (() => void) | null = null;

  const show = (next: LinkView): void => {
    const before = view.peek();
    view.value = next;
    if (screen === null || !screen.open) return;
    // (Each kind has one count of buttons: a full code's failure has two, as the others'.)
    if (before.kind !== next.kind) {
      screen.update(actionsZone(next));
      screen.focus('actions', 0);
    }
  };

  const clearPoll = (): void => {
    if (pollTimer !== null) timers.clear(pollTimer);
    pollTimer = null;
  };

  /** Ends the worker: at once, or after the status being sent. */
  const endSession = (): void => {
    const ending = session;
    session = null;
    if (ending === null) return;
    if (statusRunning === null) ending.close();
    else void statusRunning.then(() => ending.close());
  };

  /** A worker whose calls reject is done: the next code starts another. */
  const broken = (): void => {
    const ending = session;
    session = null;
    ending?.close();
  };

  /** The payload's one status, tried up to `STATUS_TRIES` times (2 s, then 4 s apart): its worker ends after the last try. */
  const sendStatus = (to: PairSession, status: PairStatus): Promise<void> => {
    sent.value = status;
    const attempt = (n: number): Promise<void> =>
      to.status(status).then(
        (result) => (result.ok || n >= STATUS_TRIES ? undefined : new Promise<void>((wake) => timers.set(wake, PAIR_POLL_MS * n)).then(() => attempt(n + 1))),
        () => undefined,
      );
    const running = attempt(1);
    statusRunning = running;
    void running.then(() => {
      if (statusRunning === running) statusRunning = null;
    });
    return running;
  };

  const schedulePoll = (ms: number): void => {
    clearPoll();
    if (hidden || screen === null || !screen.open) return;
    pollTimer = timers.set(poll, ms);
  };

  /** A new code: the session before it is forgotten in the worker. */
  const openCode = (note: PairNote): void => {
    clearPoll();
    seq += 1;
    const mine = seq;
    held = null;
    show({ kind: 'opening', note });
    if (session === null) {
      try {
        session = host.pairing();
      } catch (error) {
        console.warn('The pairing worker did not start', error);
        show({ kind: 'unavailable', failure: 'network' });
        return;
      }
    }
    session.open(host.base, 'link').then(
      (result) => {
        if (mine !== seq) return;
        if (!result.ok) {
          show({ kind: 'unavailable', failure: result.failure });
          return;
        }
        show({ kind: 'code', code: result.code, trouble: false, note });
        schedulePoll(PAIR_POLL_MS);
      },
      (error: unknown) => {
        if (mine !== seq) return;
        console.warn('The link code was not made', error);
        broken();
        show({ kind: 'unavailable', failure: 'network' });
      },
    );
  };

  /** The join's answer: its status, then the screen closes or says why not. */
  const joinAnswered = (to: PairSession, code: string, notice: JoinNotice | null): void => {
    if (joinsOn === to) joinsOn = null;
    const status = sendStatus(to, linkStatus(notice));
    const shown = session === to && screen !== null && screen.open;
    // The screen closed (or opened again, with a worker of its own) while joining: this worker ends after its status.
    if (!shown) void status.then(() => to.close());
    if (notice === null) {
      if (shown && nav.top === screen) nav.pop();
      // (After the screen left: what joins next may ask over what was under it.)
      options.joined();
      return;
    }
    if (!shown) return;
    held = code;
    show({ kind: 'failed', notice });
  };

  const join = (to: PairSession, code: string): void => {
    joinsOn = to;
    show({ kind: 'joining' });
    host
      .info()
      .then((info) => licence.checkNow({ label: seatLabel(info), code }))
      .then(
        (result) => joinAnswered(to, code, joinNotice(result, (licence.view.peek()?.seats ?? 0) > 0)),
        (error: unknown) => {
          console.warn('The link join failed', error);
          joinAnswered(to, code, 'failed');
        },
      );
  };

  const answered = (result: PairPollResult, from: PairSession): void => {
    const shown = view.peek();
    if (result.state === 'waiting') {
      if (shown.kind === 'code' && shown.trouble) show({ kind: 'code', code: shown.code, trouble: false, note: shown.note });
      schedulePoll(PAIR_POLL_MS);
    } else if (result.state === 'wait') {
      schedulePoll(result.retryMs);
    } else if (result.state === 'failed') {
      if (shown.kind === 'code' && !shown.trouble) show({ kind: 'code', code: shown.code, trouble: true, note: shown.note });
      schedulePoll(PAIR_POLL_MS);
    } else if (result.state === 'ended') {
      codes += 1;
      if (codes < PAIR_CODES) openCode(null);
      else show({ kind: 'ended' });
    } else if (result.state === 'code') {
      // (No count reset: a join ends with the screen closed or a press that resets it.)
      join(from, result.code);
    } else {
      // `unreadable`, or a source (only an add's session answers one).
      codes = 0;
      openCode('unreadable');
    }
  };

  function poll(): void {
    pollTimer = null;
    const asked = session;
    if (asked === null || view.peek().kind !== 'code') return;
    const mine = seq;
    polling = true;
    asked.poll().then(
      (result) => {
        polling = false;
        if (mine === seq) answered(result, asked);
      },
      (error: unknown) => {
        polling = false;
        if (mine !== seq) return;
        console.warn('The link poll failed', error);
        broken();
        show({ kind: 'unavailable', failure: 'network' });
      },
    );
  }

  /** The screen left: the poll stops; the worker ends now, or after a join's status. */
  const close = (): void => {
    seq += 1;
    clearPoll();
    held = null;
    // A join running keeps its worker: its answer ends it after the status.
    if (session !== null && session === joinsOn) session = null;
    else endSession();
    stopLifecycle?.();
    stopLifecycle = null;
    stopNav?.();
    stopNav = null;
    screen = null;
  };

  const select = (index: number): void => {
    const action = linkActions(view.peek())[index];
    if (action === 'close') {
      nav.pop();
    } else if (action === 'type') {
      nav.pop();
      options.type();
    } else if (action === 'retry') {
      openCode(null);
    } else if (action === 'new-code') {
      codes = 0;
      openCode(null);
    } else if (action === 'see' && held !== null) {
      options.see(held);
    }
  };

  return {
    view,
    sent,
    open() {
      // A screen still open (a second opening) starts over; a join still running keeps its worker.
      if (screen !== null) close();
      codes = 0;
      hidden = false;
      sent.value = null;
      view.value = { kind: 'opening', note: null };
      const pushed = nav.push({
        id: LICENCE_LINK_SCREEN,
        zones: [actionsZone(view.peek())],
        onSelect: (focus) => select(focus.index),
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
            if (view.peek().kind === 'code' && !polling && pollTimer === null) poll();
          }
        });
      }
      openCode(null);
    },
  };
}
