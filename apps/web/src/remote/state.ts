/**
 * The remote page's state (RELAY step 77d2): which view shows, from the phone's client's events
 * (`remote.ts` turns them into these). The page renders the view; every text is `catalog.ts`'s.
 *
 * - `starting`: before the page read its link. `bad`: a malformed link, or a key the client
 *   refuses; nothing moves it but "Type a code instead".
 * - `code` (step 78a2a): no link, so the typed code's field. A code found opens its room as a QR's
 *   link would (`code-entry.ts` sets the fragment and the page loads it); a failure says why.
 * - `connecting`: joined, no word from the relay yet, or a handshake started again after the link
 *   or the TV went.
 * - `waiting`: this seat is held and the TV's is empty.
 * - `pairing`: the TV's hello came: the six digits, until the TV takes the session (at once on the
 *   QR's path; after its user's OK on the typed code's, step 78a).
 * - `connected`: taken. A taken session goes on across reconnects, so the link only changes what
 *   it says: `up`, `down` (reconnecting) or `away` (the TV's seat is empty). The pad's keys go from
 *   here (step 78b1): `refused` while the TV's last answer to a key was a refusal, until it takes one.
 * - `ended`: the client's reason. A join starts again.
 */
import type { RemoteTargetResponse } from '@lablo/protocol/relay';
import type { ApiResult } from '../phone/api';
import { normalizeCode } from '../phone/code';
import type { Lang } from '../phone/lang';
import type { PhoneEndReason } from './phone-relay';

export type RemoteLink = 'up' | 'down' | 'away';

/** Why a typed code didn't open a room: what was typed can't be a code, no TV shows it (or it ended), too many tries, no answer. */
export type RemoteCodeError = 'format' | 'unknown' | 'limited' | 'network';

export type RemoteView =
  | { readonly kind: 'starting' }
  | { readonly kind: 'bad' }
  | { readonly kind: 'code'; readonly input: string; readonly busy: boolean; readonly error: RemoteCodeError | null; readonly retryAfterS: number }
  | { readonly kind: 'connecting' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'pairing'; readonly sas: string }
  | { readonly kind: 'connected'; readonly sas: string; readonly link: RemoteLink; readonly refused: boolean }
  | { readonly kind: 'ended'; readonly why: PhoneEndReason };

export interface RemoteState {
  readonly lang: Lang;
  readonly view: RemoteView;
}

export type RemoteEvent =
  | { readonly type: 'bad' }
  | { readonly type: 'code' }
  | { readonly type: 'codeInput'; readonly input: string }
  | { readonly type: 'codeSubmit' }
  | { readonly type: 'codeAnswer'; readonly code: string; readonly result: ApiResult<RemoteTargetResponse> }
  | { readonly type: 'join' }
  | { readonly type: 'lang'; readonly lang: Lang }
  | { readonly type: 'link'; readonly connected: boolean; readonly tv: boolean }
  | { readonly type: 'hello'; readonly sas: string }
  | { readonly type: 'taken'; readonly sas: string }
  /** The TV's answer to a pad key: taken (acked) or refused (step 78b1). */
  | { readonly type: 'keyAnswer'; readonly taken: boolean }
  | { readonly type: 'ended'; readonly why: PhoneEndReason };

/** What an end offers: join again with the same seat key, reload the page, or nothing (a new QR). */
export const END_ACTIONS: Readonly<Record<PhoneEndReason, 'rejoin' | 'reload' | null>> = {
  time: null,
  gone: null,
  taken: null,
  // "Use it here": the same seat key replaces the other tab.
  replaced: 'rejoin',
  refused: null,
  // "Try again": a new open, which the TV asks about again.
  declined: 'rejoin',
  bye: null,
  // A page older than the TV: a reload loads the new one.
  version: 'reload',
};

export function initialRemoteState(lang: Lang): RemoteState {
  return { lang, view: { kind: 'starting' } };
}

/** The typed code's field, empty. */
export const CODE_VIEW: RemoteView = { kind: 'code', input: '', busy: false, error: null, retryAfterS: 0 };

/** Whether the client's events move this view: not before the join, after an end, on a bad link or on the code's field. */
function following(view: RemoteView): boolean {
  return view.kind !== 'starting' && view.kind !== 'ended' && view.kind !== 'bad' && view.kind !== 'code';
}

export function reduceRemote(state: RemoteState, event: RemoteEvent): RemoteState {
  const view = state.view;
  switch (event.type) {
    case 'lang':
      return { ...state, lang: event.lang };
    case 'bad':
      return { ...state, view: { kind: 'bad' } };
    case 'code':
      return view.kind === 'starting' || view.kind === 'bad' ? { ...state, view: CODE_VIEW } : state;
    case 'codeInput':
      return view.kind === 'code' && !view.busy ? { ...state, view: { ...view, input: event.input, error: null } } : state;
    case 'codeSubmit': {
      if (view.kind !== 'code' || view.busy) return state;
      return { ...state, view: normalizeCode(view.input) === null ? { ...view, error: 'format' } : { ...view, busy: true, error: null } };
    }
    case 'codeAnswer': {
      if (view.kind !== 'code' || !view.busy || normalizeCode(view.input) !== event.code) return state;
      const result = event.result;
      // A code found: the page loads its room next, and the field stays busy until then.
      if (result.ok) return state;
      if (result.error === 'gone') return { ...state, view: { ...view, busy: false, error: 'unknown' } };
      if (result.error === 'limited') return { ...state, view: { ...view, busy: false, error: 'limited', retryAfterS: result.retryAfterS } };
      return { ...state, view: { ...view, busy: false, error: 'network' } };
    }
    case 'join':
      return view.kind === 'bad' || view.kind === 'code' ? state : { ...state, view: { kind: 'connecting' } };
    case 'ended':
      return view.kind === 'bad' || view.kind === 'code' ? state : { ...state, view: { kind: 'ended', why: event.why } };
    case 'link': {
      if (!following(view)) return state;
      if (view.kind === 'connected') return { ...state, view: { ...view, link: !event.connected ? 'down' : event.tv ? 'up' : 'away' } };
      // Before the take, any change of the link starts the handshake again.
      return { ...state, view: event.connected && !event.tv ? { kind: 'waiting' } : { kind: 'connecting' } };
    }
    case 'hello':
      return following(view) ? { ...state, view: { kind: 'pairing', sas: event.sas } } : state;
    case 'taken':
      return following(view) ? { ...state, view: { kind: 'connected', sas: event.sas, link: 'up', refused: false } } : state;
    case 'keyAnswer':
      return view.kind === 'connected' && view.refused === event.taken ? { ...state, view: { ...view, refused: !event.taken } } : state;
  }
}
