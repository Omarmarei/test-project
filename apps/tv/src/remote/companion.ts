import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { QrMatrix } from '@lablo/core';
import { encodeQr } from '@lablo/core';
import type { RelayFailure, RelayRequest } from '@lablo/data/client';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import type { RelaySession, RelaySessionEnd } from '../data/engine';

/**
 * The phone remote's companion (RELAY step 78a1, ADR-017 "The TV's screen"): one per app, made when
 * remote.js loads. It opens a room on the relay in a companion worker of its own
 * (`DataEngine.relay()`), shows the QR of the phone page's link (`<API base>/r#r=<room>&k=<T>`,
 * step 77d2), takes the phone that comes with it, and keeps that phone after its screen closes:
 * the remote's keys (step 78b) work over any screen.
 *
 * - **Opening the screen** pushes `REMOTE_SCREEN`; with no room it opens one (`opening`, then the
 *   QR in `code`, or `unavailable`). With a room it shows where the room is.
 * - **A phone's hello is taken at once:** the QR's key is the only key there is until step 78a2
 *   (whose typed code gets a key of its own, and asks). A request of a taken session is answered
 *   `refused` until step 78b answers it, so the phone never waits for an answer that won't come.
 * - **`paired`** once a phone was taken in this room: here, away (its seat empty, its session
 *   kept for its return) or left (it said bye). The TV's own link down shows in both views.
 * - **Ending:** "Done" or Back on a room no phone took closes the room (a QR off the screen
 *   shouldn't stay usable); on `paired` it only closes the screen. "Disconnect the phone" and
 *   "New code" close the room (a taken phone gets the bye); the room's own end (`ended`) closes
 *   its worker, and the next opening makes a new room.
 */

export const REMOTE_SCREEN = 'phone-remote';
/** The screen's one zone: its buttons. */
export const REMOTE_ACTIONS = 'actions';

/** Why the room couldn't be opened: the relay client's reasons, or `link` (the phone page's link didn't fit a QR code). */
export type RemoteFailure = RelayFailure | 'link';

/** Where a taken phone is: in its seat, away from it (its session kept), or gone with a bye. */
export type RemotePhone = 'here' | 'away' | 'left';

export type RemoteView =
  /** Asking the relay for a room. */
  | { readonly kind: 'opening' }
  /** No room: "Try again". `retryMs`: the relay's wait after too many rooms (`rate`). */
  | { readonly kind: 'unavailable'; readonly failure: RemoteFailure; readonly retryMs: number | null }
  /** The QR on show. `up`: the TV holds its seat; `phone`: a phone is in the room, not taken yet. */
  | { readonly kind: 'code'; readonly link: string; readonly qr: QrMatrix; readonly up: boolean; readonly phone: boolean }
  /** A phone was taken in this room. */
  | { readonly kind: 'paired'; readonly up: boolean; readonly phone: RemotePhone }
  /** The room ended (or its worker died): "New code". */
  | { readonly kind: 'ended'; readonly why: RelaySessionEnd };

export type RemoteViewKind = RemoteView['kind'];

/** The buttons of each view, in screen order. */
export type RemoteAction = 'done' | 'retry' | 'new-code' | 'disconnect';

export function remoteActions(kind: RemoteViewKind): readonly RemoteAction[] {
  if (kind === 'unavailable') return ['retry', 'done'];
  if (kind === 'paired') return ['done', 'new-code', 'disconnect'];
  if (kind === 'ended') return ['new-code', 'done'];
  return ['done'];
}

/** Two lower-case letters (`[a-z]{2}`, `exec`: `test` brings a core-js module). */
const LETTERS = /^[a-z]{2}$/;

/** The room's language from the TV's (`ar-SA`, `en-XA`): its first two letters, else English. */
export function remoteLang(tag: string): string {
  const lang = tag.slice(0, 2).toLowerCase();
  return LETTERS.exec(lang) === null ? 'en' : lang;
}

/** The phone page's link to a room: `page` is `<API base>/r`, `room` and `key` base64url. */
export function remoteLink(page: string, room: string, key: string): string {
  return page + '#r=' + room + '&k=' + key;
}

export interface CompanionOptions {
  readonly nav: Navigator;
  /** A new relay session in its own companion worker (`DataEngine.relay`). */
  readonly session: () => RelaySession;
  /** The relay's origin (`__RELAY_BASE__`). */
  readonly relay: string;
  /** The phone page: `<API base>/r`. */
  readonly page: string;
  /** The TV's language now, as `<html lang>` has it (the room's hello says its two letters to the phone). */
  readonly lang: () => string;
}

export interface Companion {
  readonly view: ReadonlySignal<RemoteView>;
  /** Pushes the screen; opens a room when there is none. */
  open(): void;
  /** Closes the room (a taken phone gets the bye) and the screen. */
  dispose(): void;
}

function actionsZone(kind: RemoteViewKind): ZoneSpec {
  return { kind: 'list', id: REMOTE_ACTIONS, axis: 'horizontal', count: remoteActions(kind).length };
}

const ignore = (): void => undefined;

export function createCompanion(options: CompanionOptions): Companion {
  const { nav } = options;
  const view = signal<RemoteView>({ kind: 'opening' });
  let screen: Screen | null = null;
  let session: RelaySession | null = null;
  /** The session's listeners, taken off when it closes. */
  let offs: Array<() => void> = [];
  /** Bumps on each room asked for, and on each stop: an older session's answers and events are dropped. */
  let seq = 0;

  const show = (next: RemoteView): void => {
    const before = view.peek().kind;
    view.value = next;
    if (screen !== null && screen.open && before !== next.kind) {
      screen.update(actionsZone(next.kind));
      screen.focus(REMOTE_ACTIONS, 0);
    }
  };

  /** Ends the session: its worker says bye to a taken phone and closes the socket. Nothing it says after this is heard. */
  const stop = (): void => {
    seq += 1;
    for (const off of offs) off();
    offs = [];
    const ending = session;
    session = null;
    ending?.close();
  };

  /** The TV's link (`up`) and whether a phone is in the room, into the view on show. */
  const linked = (up: boolean, peer: boolean): void => {
    const shown = view.peek();
    if (shown.kind === 'code') show({ kind: 'code', link: shown.link, qr: shown.qr, up, phone: up ? peer : shown.phone });
    else if (shown.kind === 'paired') {
      // While the TV's own link is down nobody knows where the phone is: it stays as it was.
      const phone: RemotePhone = !up ? shown.phone : peer ? (shown.phone === 'left' ? 'left' : 'here') : shown.phone === 'left' ? 'left' : 'away';
      show({ kind: 'paired', up, phone });
    }
  };

  const listen = (mine: number, opened: RelaySession): void => {
    const current = (): boolean => mine === seq;
    offs.push(
      opened.on('link', ({ connected, peer }) => {
        if (current()) linked(connected, peer);
      }),
      opened.on('hello', ({ session: id }) => {
        if (!current()) return;
        opened.take(id).then((took) => {
          if (!took || !current()) return;
          const shown = view.peek();
          show({ kind: 'paired', up: shown.kind === 'code' || shown.kind === 'paired' ? shown.up : true, phone: 'here' });
        }, ignore);
      }),
      opened.on('request', ({ body }: { body: RelayRequest }) => {
        // Until step 78b: no request is acted on, and each gets its one answer.
        if (current()) opened.answer({ k: 'ack', re: body.n, why: 'refused' }).catch(ignore);
      }),
      opened.on('left', () => {
        if (!current()) return;
        const shown = view.peek();
        if (shown.kind === 'paired') show({ kind: 'paired', up: shown.up, phone: 'left' });
      }),
      opened.on('ended', ({ why }) => {
        if (!current()) return;
        stop();
        show({ kind: 'ended', why });
      }),
    );
  };

  /** A new room in a new worker, the one before it closed. */
  const start = (): void => {
    stop();
    const mine = seq;
    show({ kind: 'opening' });
    let opened: RelaySession;
    try {
      opened = options.session();
    } catch (error) {
      console.warn('The companion worker did not start', error);
      show({ kind: 'unavailable', failure: 'network', retryMs: null });
      return;
    }
    session = opened;
    listen(mine, opened);
    opened.open(options.relay, remoteLang(options.lang())).then(
      (result) => {
        if (mine !== seq) return;
        if (!result.ok) {
          stop();
          show({ kind: 'unavailable', failure: result.failure, retryMs: result.retryMs });
          return;
        }
        const link = remoteLink(options.page, result.room, result.key);
        const qr = encodeQr(link);
        if (qr === null) {
          stop();
          show({ kind: 'unavailable', failure: 'link', retryMs: null });
          return;
        }
        show({ kind: 'code', link, qr, up: false, phone: false });
      },
      (error: unknown) => {
        if (mine !== seq) return;
        console.warn('The companion worker did not open a room', error);
        stop();
        show({ kind: 'ended', why: 'failed' });
      },
    );
  };

  const close = (): void => {
    if (screen !== null && nav.top === screen) nav.pop();
  };

  const select = (index: number): void => {
    const action = remoteActions(view.peek().kind)[index];
    if (action === 'done') close();
    else if (action === 'retry' || action === 'new-code') start();
    else if (action === 'disconnect') {
      stop();
      close();
    }
  };

  return {
    view,
    open(): void {
      if (screen !== null && screen.open) return;
      const shown = view.peek();
      const pushed = nav.push({ id: REMOTE_SCREEN, zones: [actionsZone(shown.kind)], onSelect: (focus) => select(focus.index) });
      screen = pushed;
      const stopNav = nav.subscribe(() => {
        if (pushed.open) return;
        stopNav();
        // Opened again in the same batch (a newer screen on the same room): that screen keeps the room.
        if (screen !== pushed) return;
        screen = null;
        // Off the screen, only a taken phone keeps its room.
        if (view.peek().kind !== 'paired') stop();
      });
      if (session === null) start();
    },
    dispose(): void {
      stop();
      close();
    },
  };
}
