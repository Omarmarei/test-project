/**
 * The remote page's state (RELAY step 77d2): which view shows, from the phone's client's events
 * (`remote.ts` turns them into these). The page renders the view; every text is `catalog.ts`'s.
 *
 * - `starting`: before the page read its link. `bad`: no link, a malformed one, or a key the client
 *   refuses; nothing else moves it.
 * - `connecting`: joined, no word from the relay yet, or a handshake started again after the link
 *   or the TV went.
 * - `waiting`: this seat is held and the TV's is empty.
 * - `pairing`: the TV's hello came: the six digits, until the TV takes the session (at once on the
 *   QR's path; after its user's OK on the typed code's, step 78a).
 * - `connected`: taken. A taken session goes on across reconnects, so the link only changes what
 *   it says: `up`, `down` (reconnecting) or `away` (the TV's seat is empty).
 * - `ended`: the client's reason. A join starts again.
 */
import type { Lang } from '../phone/lang';
import type { PhoneEndReason } from './phone-relay';

export type RemoteLink = 'up' | 'down' | 'away';

export type RemoteView =
  | { readonly kind: 'starting' }
  | { readonly kind: 'bad' }
  | { readonly kind: 'connecting' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'pairing'; readonly sas: string }
  | { readonly kind: 'connected'; readonly sas: string; readonly link: RemoteLink }
  | { readonly kind: 'ended'; readonly why: PhoneEndReason };

export interface RemoteState {
  readonly lang: Lang;
  readonly view: RemoteView;
}

export type RemoteEvent =
  | { readonly type: 'bad' }
  | { readonly type: 'join' }
  | { readonly type: 'lang'; readonly lang: Lang }
  | { readonly type: 'link'; readonly connected: boolean; readonly tv: boolean }
  | { readonly type: 'hello'; readonly sas: string }
  | { readonly type: 'taken'; readonly sas: string }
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

/** Whether the client's events move this view: not before the join, after an end, or on a bad link. */
function following(view: RemoteView): boolean {
  return view.kind !== 'starting' && view.kind !== 'ended' && view.kind !== 'bad';
}

export function reduceRemote(state: RemoteState, event: RemoteEvent): RemoteState {
  const view = state.view;
  switch (event.type) {
    case 'lang':
      return { ...state, lang: event.lang };
    case 'bad':
      return { ...state, view: { kind: 'bad' } };
    case 'join':
      return view.kind === 'bad' ? state : { ...state, view: { kind: 'connecting' } };
    case 'ended':
      return view.kind === 'bad' ? state : { ...state, view: { kind: 'ended', why: event.why } };
    case 'link': {
      if (!following(view)) return state;
      if (view.kind === 'connected') return { ...state, view: { ...view, link: !event.connected ? 'down' : event.tv ? 'up' : 'away' } };
      // Before the take, any change of the link starts the handshake again.
      return { ...state, view: event.connected && !event.tv ? { kind: 'waiting' } : { kind: 'connecting' } };
    }
    case 'hello':
      return following(view) ? { ...state, view: { kind: 'pairing', sas: event.sas } } : state;
    case 'taken':
      return following(view) ? { ...state, view: { kind: 'connected', sas: event.sas, link: 'up' } } : state;
  }
}
