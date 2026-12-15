import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { QrMatrix } from '@lablo/core';
import { encodeQr } from '@lablo/core';
import type { RelayAnswer, RelayCodeResult, RelayFailure, RelayRequest } from '@lablo/data/client';
import type { RelayAckReason, RelayTvPlatform } from '@lablo/protocol/relay-frames';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import type { AlertHandle, AlertSpec } from '../alerts/alert-host';
import type { RelaySession, RelaySessionEnd } from '../data/engine';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import { remoteLang } from '../lazy/helper-link';
import type { PhoneEditSources } from './phone-edits';
import { createPhoneEdits } from './phone-edits';
import type { PhoneKeysOptions } from './phone-keys';
import { createPhoneKeys } from './phone-keys';
import type { PhoneLineupSources } from './phone-lineup';
import { createPhoneLineup } from './phone-lineup';
import type { PhoneSearchSources } from './phone-search';
import { createPhoneSearch } from './phone-search';
import type { PhoneSoundOptions } from './phone-sound';
import { createPhoneSound } from './phone-sound';
import type { FieldDocument, TvKeyboard } from './phone-text';
import { createPhoneText } from './phone-text';

/**
 * The phone remote's companion (RELAY step 78a1, ADR-017 "The TV's screen"): one per app, made when
 * remote.js loads. It opens a room on the relay in a companion worker of its own
 * (`DataEngine.relay()`), shows the QR of the phone page's link (`<API base>/r#r=<room>&k=<T>`,
 * step 77d2), takes the phone that comes with it, and keeps that phone after its screen closes:
 * the remote's keys (step 78b) work over any screen.
 *
 * - **Opening the screen** pushes `REMOTE_SCREEN`; with no room it opens one (`opening`, then the
 *   QR in `code`, or `unavailable`). With a room it shows where the room is.
 * - **The typed code** (step 78a2b): while the QR shows, the worker registers the room's second key
 *   T2 with our API for a short code, shown under the QR with the page's address. A code lives 10
 *   minutes on our server, so a new one is asked for 9 minutes after each (`REMOTE_CODE_RENEW_MS`;
 *   the one before keeps its last minute for someone typing it). A failed code hides the line and
 *   is asked for again after the wait it came with, or a minute. Leaving `code` stops the asking.
 * - **A QR's phone is taken at once** (holding T proves it saw this screen). **A typed code's
 *   phone is asked about** (`allow`: the six digits, "Allow" / "Don't allow"): our server gave it
 *   T2 and could have given a key of its own. "Don't allow" refuses it and opens a new room (the
 *   refused phone holds the old room's phone seat); Back refuses it and closes the room. On a room
 *   already paired (the typed phone's page reloaded) it asks again; with the screen closed the
 *   question waits for the next opening rather than covering what is on show.
 * - **Requests of a taken session** (step 78b1): a key goes where the TV's own remote key would
 *   (`phone-keys.ts`) and is acked, or `refused` when nothing may take it now. A text goes into the
 *   field the TV's focus is on (step 78c, `phone-text.ts`), which the taken phone hears about from
 *   its take on. A search runs in the TV's own search and its rows go back a page at a time, and a
 *   pick (`play`) opens as OK on the TV's search would (step 78d, `phone-search.ts`). The lineup's
 *   sources, lists, groups and channels go back a page at a time as the TV's screens list them, and
 *   a channel's `play` plays it from its group (step 78e1, `phone-lineup.ts`): a `play` goes to the
 *   search first, then to the lineup (each says `missing` for a key it doesn't hold). An edit of
 *   the favourites, the groups or a channel goes through the same `ProfileEdit` the TV's screens
 *   make, one after another (step 78f1, `phone-edits.ts`); once one went through, the lineup forgets
 *   its held scope, so a later page reads afresh.
 * - **"Keep this phone as a helper"** (step 79a2, ADR-017 "The family helper"): a taken phone's
 *   `trust` (its name; the worker keeps its key) is a question on main's alert host, over any
 *   screen and the player: "Keep ‹name› as a helper?", what a helper can do, and the session's six
 *   digits to compare with the phone's. "Allow" asks the parental PIN first on a TV with one (the
 *   pad's Back or Cancel is "Don't allow"), then the worker keeps the phone and answers it
 *   (`RelaySession.trust`); "Don't allow", Back and the question's end after `REMOTE_TRUST_MS`
 *   answer `refused`. While it waits (the pad too), the phone's own requests are `refused`: only the
 *   TV's remote answers it. A second question, one while something is in the phone's way
 *   (`keys.free()`), or one for a session whose digits the TV didn't hear is `busy`. The phone
 *   leaving (its bye, a new hello, the room's end) takes the question away unanswered.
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
/** A new typed code this long after each (a code lives `REMOTE_CODE_TTL_MS`, 10 minutes, on our server). */
export const REMOTE_CODE_RENEW_MS = 540000;
/** A failed code is asked for again after this, unless the failure came with its own wait. */
export const REMOTE_CODE_RETRY_MS = 60000;
/**
 * The TV's question about a helper (step 79a2): its alert's id, its buttons' answers, and how long
 * it waits for one (protocol's `RELAY_TRUST_ASK_MS`, pinned by the test: the phone waits on it).
 */
export const REMOTE_TRUST_ALERT = 'phone-trust';
export const TRUST_ALLOW = 'allow';
export const TRUST_REFUSE = 'refuse';
export const REMOTE_TRUST_MS = 120000;

/** The six digits as the phone page shows them: two groups of three. */
export function groupedSas(sas: string): string {
  return sas.slice(0, 3) + ' ' + sas.slice(3);
}

/** Why the room couldn't be opened: the relay client's reasons, or `link` (the phone page's link didn't fit a QR code). */
export type RemoteFailure = RelayFailure | 'link';

/** Where a taken phone is: in its seat, away from it (its session kept), or gone with a bye. */
export type RemotePhone = 'here' | 'away' | 'left';

/** The typed code on show (step 78a2b): the code and the phone page's address without its scheme. */
export interface RemoteTyped {
  readonly code: string;
  readonly address: string;
}

export type RemoteView =
  /** Asking the relay for a room. */
  | { readonly kind: 'opening' }
  /** No room: "Try again". `retryMs`: the relay's wait after too many rooms (`rate`). */
  | { readonly kind: 'unavailable'; readonly failure: RemoteFailure; readonly retryMs: number | null }
  /** The QR on show. `up`: the TV holds its seat; `phone`: a phone is in the room, not taken yet; `typed`: the typed code, while there is one. */
  | { readonly kind: 'code'; readonly link: string; readonly qr: QrMatrix; readonly up: boolean; readonly phone: boolean; readonly typed: RemoteTyped | null }
  /** A phone that came with the typed code waits for "Allow": `sas`, the six digits it shows too. */
  | { readonly kind: 'allow'; readonly sas: string }
  /** A phone was taken in this room. */
  | { readonly kind: 'paired'; readonly up: boolean; readonly phone: RemotePhone }
  /** The room ended (or its worker died): "New code". */
  | { readonly kind: 'ended'; readonly why: RelaySessionEnd };

export type RemoteViewKind = RemoteView['kind'];

/** The buttons of each view, in screen order. */
export type RemoteAction = 'done' | 'retry' | 'new-code' | 'disconnect' | 'allow' | 'refuse';

export function remoteActions(kind: RemoteViewKind): readonly RemoteAction[] {
  if (kind === 'unavailable') return ['retry', 'done'];
  if (kind === 'allow') return ['allow', 'refuse'];
  if (kind === 'paired') return ['done', 'new-code', 'disconnect'];
  if (kind === 'ended') return ['new-code', 'done'];
  return ['done'];
}

/** The phone page's link to a room: `page` is `<API base>/r`, `room` and `key` base64url. */
export function remoteLink(page: string, room: string, key: string): string {
  return page + '#r=' + room + '&k=' + key;
}

/** The phone page's address as the TV shows it beside the typed code: the API's host and `/r`, no scheme (as pairing's). */
export function remoteAddress(api: string): string {
  return api.slice(api.indexOf('//') + 2) + '/r';
}

export interface CompanionOptions {
  readonly nav: Navigator;
  /** A new relay session in its own companion worker (`DataEngine.relay`). */
  readonly session: () => RelaySession;
  /** The relay's origin (`__RELAY_BASE__`). */
  readonly relay: string;
  /** Our API's origin (`configRequest.base`): the phone page is its `/r`, and the typed code is registered there. */
  readonly api: string;
  /** The TV's language now, as `<html lang>` has it (the room's hello says its two letters to the phone). */
  readonly lang: () => string;
  /** Where a phone's keys may go (step 78b1): main's gate, alerts, keyboard, activity and lifecycle; the TV's keyboard for its text (step 78c). */
  readonly keys: Omit<PhoneKeysOptions, 'nav'> & { readonly keyboard: () => TvKeyboard };
  /** What a phone's sound buttons turn (step 96x): main's player and the platform's volume. */
  readonly sound: PhoneSoundOptions;
  /** The TV's search for a phone's (step 78d): main's `remoteSearch`. */
  readonly search: PhoneSearchSources;
  /** The TV's lineup for a phone's (step 78e1): main's `remoteLineup`. */
  readonly lineup: PhoneLineupSources;
  /** The TV's profile edits for a phone's (step 78f1): main's data engine, and its live screen's reads after an edit. */
  readonly edits: PhoneEditSources;
  /** Where the TV asks about a helper (step 79a2): main's alert host. */
  readonly alerts: { show(spec: AlertSpec): AlertHandle };
  /** The parental PIN (step 79a2): whether the TV has one, and its pad (`done` only after the right PIN). */
  readonly pin: { has(): Promise<boolean>; ask(done: () => void): void };
  /** The TV's platform, as `trusted` tells the phone. */
  readonly tv: RelayTvPlatform;
  /** A phone kept as a helper after "Allow" (step 79b3a): main's helper link listens for it. */
  readonly trusted?: () => void;
  /** A phone taken, by its QR or its typed code (RELAY step 96i3): main's `remote-used` mark and the trusted phones' tip. */
  readonly connected?: () => void;
  /** The wall clock (ms): the question's end. Default `Date.now`. */
  readonly now?: () => number;
  /** The page's document, where the TV's focused field is found (default `document`). */
  readonly doc?: () => FieldDocument;
  /** The typed code's renewal (default `setTimeout`). */
  readonly timers?: SchedulerTimers;
}

const REAL_TIMERS: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** How long the mark says "Type on your phone" while nothing is typed (step 96x). */
export const PHONE_TYPE_MS = 8000;

export interface Companion {
  readonly view: ReadonlySignal<RemoteView>;
  /** "Type on your phone" (step 96x): from the keyboard's "Phone" key, with a phone here, until it types or `PHONE_TYPE_MS` pass. */
  readonly typing: ReadonlySignal<boolean>;
  /** The player's own sound is off by the phone (step 96x): the mark says so. */
  readonly muted: ReadonlySignal<boolean>;
  /** Pushes the screen; opens a room when there is none. */
  open(): void;
  /**
   * The keyboard's "Phone" key (step 96x): with a phone here, the mark says to type on it; else the
   * screen, which closes by itself once a phone is, back on the field that phone types into.
   */
  type(): void;
  /** Closes the room (a taken phone gets the bye) and the screen. */
  dispose(): void;
}

function actionsZone(kind: RemoteViewKind): ZoneSpec {
  return { kind: 'list', id: REMOTE_ACTIONS, axis: 'horizontal', count: remoteActions(kind).length };
}

const ignore = (): void => undefined;

export function createCompanion(options: CompanionOptions): Companion {
  const { nav } = options;
  const timers = options.timers ?? REAL_TIMERS;
  const page = options.api + '/r';
  const address = remoteAddress(options.api);
  const now = options.now ?? Date.now;
  const view = signal<RemoteView>({ kind: 'opening' });
  const keys = createPhoneKeys({ ...options.keys, nav });
  const sound = createPhoneSound(options.sound);
  /** The `trust` the TV asks about (step 79a2): its session and number, and its alert's close. */
  let asked: { readonly session: number; readonly n: number; close(): void } | null = null;
  /** The last hello's session and six digits (step 79a2: the question shows them). */
  let heard: { readonly id: number; readonly sas: string } | null = null;
  /** The phone's requests may go: no question waits (step 79a2), and nothing is in the way. */
  const free = (): boolean => asked === null && keys.free();
  const text = createPhoneText({
    nav,
    free,
    keyboard: options.keys.keyboard,
    activity: options.keys.activity,
    doc: options.doc ?? (() => document),
    timers,
  });
  const search = createPhoneSearch({ sources: options.search, free, closeKeyboard: () => text.closeKeyboard(), activity: options.keys.activity });
  const lineup = createPhoneLineup({ sources: options.lineup, free, closeKeyboard: () => text.closeKeyboard(), activity: options.keys.activity });
  const edits = createPhoneEdits({ sources: options.edits, free });
  let screen: Screen | null = null;
  let session: RelaySession | null = null;
  /** The session's listeners, taken off when it closes. */
  let offs: Array<() => void> = [];
  /** Bumps on each room asked for, and on each stop: an older session's answers and events are dropped. */
  let seq = 0;
  /** The room's QR, to show again after a question. */
  let qrShown: { readonly link: string; readonly qr: QrMatrix } | null = null;
  /** The TV's seat and the phone's, as the worker last said. */
  let up = false;
  let peer = false;
  /** The typed code's session waiting for "Allow", and whether this room had a taken phone before it. */
  let asking: number | null = null;
  let hadPhone = false;
  /** Bumps on each typed code asked for and whenever the QR goes: an older answer is dropped. */
  let codeSeq = 0;
  let renewal: unknown = null;
  /** A taken phone is in its seat (step 78c: it hears the field again when it comes back). */
  let phoneHere = false;

  /** The "Phone" key waits for a phone (step 96x): the screen on show is its. */
  let wanted = false;
  const typing = signal(false);
  let typingOff: unknown = null;
  const typed = (): void => {
    if (typingOff !== null) timers.clear(typingOff);
    typingOff = null;
    typing.value = false;
  };
  /** The phone the key waits for is here: back to the field, and the mark says so. */
  const toField = (): void => {
    if (!wanted) return;
    wanted = false;
    close();
    typed();
    typing.value = true;
    typingOff = timers.set(typed, PHONE_TYPE_MS);
  };

  /** No more typed codes for the QR on show: its timer off, an answer on its way dropped. */
  const stopCodes = (): void => {
    codeSeq += 1;
    if (renewal !== null) timers.clear(renewal);
    renewal = null;
  };

  const show = (next: RemoteView): void => {
    const before = view.peek().kind;
    if (next.kind !== 'code') stopCodes();
    view.value = next;
    if (screen !== null && screen.open && before !== next.kind) {
      screen.update(actionsZone(next.kind));
      screen.focus(REMOTE_ACTIONS, 0);
    }
  };

  /** No taken phone any more: its field unheard, its search and lineup forgotten. */
  const forget = (): void => {
    typed();
    sound.stop();
    text.stop();
    search.stop();
    lineup.stop();
  };

  /** The question goes unanswered (step 79a2): its phone left or was replaced, or the session ended (the worker's trust goes with it). */
  const drop = (): void => {
    const question = asked;
    asked = null;
    question?.close();
  };

  /** Runs `go` on a TV with no parental PIN, else once its pad took the right one; `no` when the pad closed without it, couldn't open, or the PIN couldn't be read. */
  const withPin = (go: () => void, no: () => void): void => {
    options.pin.has().then(
      (has) => {
        if (!has) {
          go();
          return;
        }
        let went = false;
        const before = nav.top;
        options.pin.ask(() => {
          went = true;
          go();
        });
        const pad = nav.top;
        // No pad came (one was already open): the phone is refused, and may ask again.
        if (pad === before) {
          no();
          return;
        }
        const off = nav.subscribe(() => {
          if (pad.open) return;
          off();
          // The pad closes just before its `done` runs: a Back or Cancel is a close with no `done` after it.
          void Promise.resolve().then(() => {
            if (!went) no();
          });
        });
      },
      (error: unknown) => {
        console.warn('The parental PIN could not be read', error);
        no();
      },
    );
  };

  /**
   * A taken phone's `trust` (step 79a2): the TV's question on the alert host, with the session's
   * six digits. "Allow" (after the PIN) has the worker keep the phone and answer it; any other end
   * but a close refuses it.
   */
  const ask = (opened: RelaySession, id: number, n: number, name: string): void => {
    const sas = heard !== null && heard.id === id ? heard.sas : null;
    if (asked !== null || sas === null || !keys.free()) {
      opened.answer({ k: 'ack', re: n, why: 'busy' }).catch(ignore);
      return;
    }
    const alert = options.alerts.show({
      id: REMOTE_TRUST_ALERT,
      actions: [TRUST_ALLOW, TRUST_REFUSE],
      until: now() + REMOTE_TRUST_MS,
      text: (i18n) => ({
        title: i18n.t('remote.trustTitle', { name }),
        message: i18n.t('remote.trustBody', { sas: groupedSas(sas) }),
        labels: [i18n.t('remote.allow'), i18n.t('remote.refuse')],
      }),
    });
    const question = { session: id, n, close: () => alert.close() };
    asked = question;
    const answered = (): boolean => {
      if (asked !== question) return false;
      asked = null;
      return true;
    };
    const refuse = (): void => {
      if (answered()) opened.answer({ k: 'ack', re: n, why: 'refused' }).catch(ignore);
    };
    alert.answer.then((answer) => {
      if (answer === TRUST_ALLOW)
        withPin(() => {
          // The worker answers the phone itself: `trusted`, `full`, or `refused` when its write failed.
          // A phone kept: main's helper link listens for it (step 79b3a).
          if (answered())
            opened.trust(n, options.tv).then((result) => {
              if (result === 'trusted') options.trusted?.();
            }, ignore);
        }, refuse);
      else if (answer !== 'closed') refuse();
    }, ignore);
  };

  /** Ends the session: its worker says bye to a taken phone and closes the socket. Nothing it says after this is heard. */
  const stop = (): void => {
    seq += 1;
    stopCodes();
    forget();
    drop();
    phoneHere = false;
    asking = null;
    for (const off of offs) off();
    offs = [];
    const ending = session;
    session = null;
    ending?.close();
  };

  /** Asks the worker for a typed code for the QR on show, then again before it ends, or after a failure's wait. */
  const askCode = (opened: RelaySession): void => {
    stopCodes();
    const mine = codeSeq;
    const again = (ms: number): void => {
      renewal = timers.set(() => {
        renewal = null;
        askCode(opened);
      }, ms);
    };
    opened.code(options.api).then(
      (made: RelayCodeResult) => {
        const shown = view.peek();
        if (mine !== codeSeq || shown.kind !== 'code') return;
        if (made.ok) {
          show({ kind: 'code', link: shown.link, qr: shown.qr, up: shown.up, phone: shown.phone, typed: { code: made.code, address } });
          again(REMOTE_CODE_RENEW_MS);
          return;
        }
        if (made.failure === 'closed') return;
        show({ kind: 'code', link: shown.link, qr: shown.qr, up: shown.up, phone: shown.phone, typed: null });
        again(made.retryMs ?? REMOTE_CODE_RETRY_MS);
      },
      // A worker that died says so with `ended`.
      ignore,
    );
  };

  /** The QR again, with a new typed code (after a question that went nowhere). */
  const backToCode = (opened: RelaySession): void => {
    if (qrShown === null) return;
    show({ kind: 'code', link: qrShown.link, qr: qrShown.qr, up, phone: up && peer, typed: null });
    askCode(opened);
  };

  /** The phone the question was about is refused (its page says the TV didn't accept it). */
  const refuseAsked = (): void => {
    const id = asking;
    asking = null;
    if (id !== null && session !== null) session.refuse(id).catch(ignore);
  };

  /** The TV's link (`up`) and whether a phone is in the room, into the view on show. */
  const linked = (connected: boolean, inRoom: boolean): void => {
    up = connected;
    if (connected) peer = inRoom;
    const shown = view.peek();
    // A taken phone back in its seat hears the field again: the relay dropped what went while it was away.
    const here = connected && inRoom && shown.kind === 'paired' && shown.phone !== 'left';
    const back = here && !phoneHere;
    if (back) text.again();
    phoneHere = here;
    if (shown.kind === 'code') show({ kind: 'code', link: shown.link, qr: shown.qr, up: connected, phone: connected ? inRoom : shown.phone, typed: shown.typed });
    else if (shown.kind === 'paired') {
      // While the TV's own link is down nobody knows where the phone is: it stays as it was.
      const phone: RemotePhone = !connected ? shown.phone : inRoom ? (shown.phone === 'left' ? 'left' : 'here') : shown.phone === 'left' ? 'left' : 'away';
      show({ kind: 'paired', up: connected, phone });
      if (back) toField();
    }
  };

  const listen = (mine: number, opened: RelaySession): void => {
    const current = (): boolean => mine === seq;
    offs.push(
      opened.on('link', ({ connected, peer }) => {
        if (current()) linked(connected, peer);
      }),
      opened.on('hello', ({ session: id, sas, via }) => {
        if (!current()) return;
        // A new phone's hello: a question about the one before goes (step 79a2).
        heard = { id, sas };
        drop();
        if (via === 'code') {
          // Our server gave this phone T2: its user says whether it is theirs, by the six digits.
          // Its open replaced the taken session, if any.
          forget();
          const shown = view.peek();
          hadPhone = shown.kind === 'paired';
          asking = id;
          show({ kind: 'allow', sas });
          return;
        }
        opened.take(id).then((took) => {
          if (!took || !current()) return;
          const shown = view.peek();
          show({ kind: 'paired', up: shown.kind === 'code' || shown.kind === 'paired' ? shown.up : true, phone: 'here' });
          taken(opened);
        }, ignore);
      }),
      opened.on('request', ({ session: id, body }: { session: number; body: RelayRequest }) => {
        if (!current()) return;
        const n = body.n;
        const send = (answer: RelayAnswer): void => {
          opened.answer(answer).catch(ignore);
        };
        const acked = (why: RelayAckReason | null): void => send(why === null ? { k: 'ack', re: n } : { k: 'ack', re: n, why });
        // A search's or the lineup's page and a pick (steps 78d, 78e1) answer once the TV has read them; one that throws is refused, so the phone never waits.
        if (body.k === 'search') void search.page(n, body.query, body.kinds, body.from).then(send, () => acked('refused'));
        else if (body.k === 'lineup') void lineup.page(n, body.of, body.from).then(send, () => acked('refused'));
        else if (body.k === 'play') void search.play(body.key).then((why) => (why === 'missing' ? lineup.play(body.key) : why)).then(acked, () => acked('refused'));
        // An edit (step 78f1) answers once written; one that went through leaves the lineup's held rows behind.
        else if (body.k === 'edit')
          void edits.edit(body.edit).then(
            (why) => {
              if (why === null) lineup.drop();
              acked(why);
            },
            () => acked('refused'),
          );
        // "Keep this phone as a helper" (step 79a2): the TV's question.
        else if (body.k === 'trust') ask(opened, id, n, body.name);
        // A helper's settings (step 79d2) and its add (79d3) are a helper's only.
        else if (body.k === 'prefs' || body.k === 'add') acked('refused');
        // A key goes where the remote's would (step 78b1), a text into the focused field (78c), neither while a question waits (79a2). Each gets its one answer.
        else if (body.k === 'key') acked(asked === null && keys.press(body.key) ? null : 'refused');
        // The sound (step 96x) as the TV's own keys: under an alert or a question too.
        else if (body.k === 'sound') acked(!keys.stopped() && sound.press(body.op) ? null : 'refused');
        else {
          const why = text.type(body.f, body.text, body.done);
          if (why === null) typed();
          acked(why);
        }
      }),
      opened.on('left', ({ session: id }) => {
        if (!current()) return;
        // The phone asking went (step 79a2).
        drop();
        const shown = view.peek();
        if (shown.kind === 'paired') {
          forget();
          phoneHere = false;
          show({ kind: 'paired', up: shown.up, phone: 'left' });
        } else if (shown.kind === 'allow' && id === asking) {
          // The phone asked about went (its bye, or a new open): back to where the room was.
          asking = null;
          if (hadPhone) show({ kind: 'paired', up, phone: 'left' });
          else backToCode(opened);
        }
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
    qrShown = null;
    up = false;
    peer = false;
    hadPhone = false;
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
    opened.open(options.relay, remoteLang(options.lang()), sound.ops).then(
      (result) => {
        if (mine !== seq) return;
        if (!result.ok) {
          stop();
          show({ kind: 'unavailable', failure: result.failure, retryMs: result.retryMs });
          return;
        }
        const link = remoteLink(page, result.room, result.key);
        const qr = encodeQr(link);
        if (qr === null) {
          stop();
          show({ kind: 'unavailable', failure: 'link', retryMs: null });
          return;
        }
        qrShown = { link, qr };
        show({ kind: 'code', link, qr, up: false, phone: false, typed: null });
        askCode(opened);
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

  /** A phone was taken: it hears the TV's focused field from now on (step 78c). */
  const taken = (opened: RelaySession): void => {
    phoneHere = up && peer;
    text.start((field) => {
      opened.field(field).catch(ignore);
    });
    // Before main's word: its tip waits for the screen then on top to close, the field's own here.
    if (phoneHere) toField();
    options.connected?.();
  };

  /** "Allow": the phone asked about is taken. */
  const allow = (): void => {
    const id = asking;
    const opened = session;
    if (id === null || opened === null) return;
    const mine = seq;
    opened.take(id).then((took) => {
      if (!took || mine !== seq || asking !== id) return;
      asking = null;
      show({ kind: 'paired', up, phone: 'here' });
      taken(opened);
    }, ignore);
  };

  const select = (index: number): void => {
    const action = remoteActions(view.peek().kind)[index];
    if (action === 'done') close();
    else if (action === 'retry' || action === 'new-code') start();
    else if (action === 'disconnect') {
      stop();
      close();
    } else if (action === 'allow') allow();
    else if (action === 'refuse') {
      // The refused phone holds this room's phone seat: a new room, so the right phone can join.
      refuseAsked();
      start();
    }
  };

  const open = (): void => {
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
      wanted = false;
      // Off the screen, only a taken phone keeps its room; Back on the question refuses the phone first.
      if (view.peek().kind !== 'paired') {
        refuseAsked();
        stop();
      }
    });
    if (session === null) start();
  };

  return {
    view,
    typing,
    muted: sound.off,
    open,
    type(): void {
      wanted = true;
      if (phoneHere) toField();
      else open();
    },
    dispose(): void {
      stop();
      close();
    },
  };
}
