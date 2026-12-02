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
 *   here (step 78b1), and the box's text into the TV's focused field (step 78c: `field`, null while
 *   the TV has none; `typed`, the box's text, the field's when it comes). `refused` says which the
 *   TV refused last, a key or a text, until it takes one. Two tabs (step 78d): the pad and the box,
 *   or the search (`search`: what is typed, the rows the TV sent for it, a page on its way, the
 *   last note). A new take starts on the pad with the search empty.
 * - `ended`: the client's reason. A join starts again.
 */
import type { RemoteTargetResponse } from '@lablo/protocol/relay';
import { RELAY_SEARCH_ROWS_MAX } from '@lablo/protocol/relay-frames';
import type { ApiResult } from '../phone/api';
import { normalizeCode } from '../phone/code';
import type { Lang } from '../phone/lang';
import type { PhoneEndReason, PhoneField } from './phone-relay';

export type RemoteLink = 'up' | 'down' | 'away';

/** The TV's focused field (step 78c): its number, kind, label and most characters. */
export interface RemoteField {
  readonly f: number;
  readonly input: Exclude<PhoneField['input'], 'none'>;
  readonly label: string;
  readonly max: number;
}

/** What the TV refused last: a pad key or the box's text. */
export type RemoteRefusal = 'key' | 'text';

/** The connected card's tabs (step 78d): the pad and the box, or the search. */
export type RemoteTab = 'pad' | 'search';

/** A search's hit as the TV sent it (an item row): its key, kind, name and group (null: none). */
export interface RemoteHit {
  readonly key: string;
  readonly kind: 'live' | 'movie' | 'series';
  readonly name: string;
  readonly group: string | null;
}

/** Why the TV didn't search or open a hit: its lock, the hit gone since, it can't now, or no answer came. */
export type RemoteSearchNote = 'locked' | 'missing' | 'refused' | 'failed';

/**
 * The search tab (step 78d): `query` as typed; `answered`, the query the rows are for (`''`: none);
 * `total`, every match; `loading`, a page for `query` on its way; `end`, the TV had no more rows.
 */
export interface RemoteSearch {
  readonly query: string;
  readonly answered: string;
  readonly total: number;
  readonly rows: readonly RemoteHit[];
  readonly loading: boolean;
  readonly end: boolean;
  readonly note: RemoteSearchNote | null;
}

export const EMPTY_SEARCH: RemoteSearch = { query: '', answered: '', total: 0, rows: [], loading: false, end: false, note: null };

/** Nothing searchable typed: only spaces (the TV searches no blank query). */
export function blankQuery(query: string): boolean {
  return query.trim() === '';
}

/** Whether "Show more" asks the TV for its next rows: the rows on show are this query's, and the TV listed more (at most 200). */
export function searchHasMore(search: RemoteSearch): boolean {
  return !search.loading && !search.end && search.answered !== '' && search.answered === search.query && search.rows.length < Math.min(search.total, RELAY_SEARCH_ROWS_MAX);
}

/** Why a typed code didn't open a room: what was typed can't be a code, no TV shows it (or it ended), too many tries, no answer. */
export type RemoteCodeError = 'format' | 'unknown' | 'limited' | 'network';

export type RemoteView =
  | { readonly kind: 'starting' }
  | { readonly kind: 'bad' }
  | { readonly kind: 'code'; readonly input: string; readonly busy: boolean; readonly error: RemoteCodeError | null; readonly retryAfterS: number }
  | { readonly kind: 'connecting' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'pairing'; readonly sas: string }
  | {
      readonly kind: 'connected';
      readonly sas: string;
      readonly link: RemoteLink;
      readonly refused: RemoteRefusal | null;
      readonly field: RemoteField | null;
      readonly typed: string;
      readonly tab: RemoteTab;
      readonly search: RemoteSearch;
    }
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
  /** The TV's focused field, as it said (step 78c). */
  | { readonly type: 'field'; readonly field: PhoneField }
  /** The box's text as typed. */
  | { readonly type: 'typeInput'; readonly text: string }
  /** The TV's answer to the box's text: taken, or refused. */
  | { readonly type: 'textAnswer'; readonly taken: boolean }
  /** A tab chosen (step 78d). */
  | { readonly type: 'tab'; readonly tab: RemoteTab }
  /** The search's text as typed: the page searches it (none while blank). */
  | { readonly type: 'searchInput'; readonly query: string }
  /** "Show more": the next rows of the query on show. */
  | { readonly type: 'searchMore' }
  /** The TV's rows for `query` from `from`; `total`, every match. */
  | { readonly type: 'searchAnswer'; readonly query: string; readonly from: number; readonly total: number; readonly rows: readonly RemoteHit[] }
  /** No rows for `query`: the TV said why (`refused`, `locked`), or no answer came (`failed`). */
  | { readonly type: 'searchNote'; readonly query: string; readonly note: RemoteSearchNote }
  /** The TV's answer to a hit's tap: opened (null), or why not. */
  | { readonly type: 'played'; readonly note: RemoteSearchNote | null }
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
      return following(view) ? { ...state, view: { kind: 'connected', sas: event.sas, link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH } } : state;
    case 'keyAnswer':
    case 'textAnswer': {
      if (view.kind !== 'connected') return state;
      const refused: RemoteRefusal | null = event.taken ? null : event.type === 'keyAnswer' ? 'key' : 'text';
      return view.refused === refused ? state : { ...state, view: { ...view, refused } };
    }
    case 'field': {
      if (view.kind !== 'connected') return state;
      const { f, input, label, max, value } = event.field;
      return { ...state, view: { ...view, field: input === 'none' ? null : { f, input, label, max }, typed: input === 'none' ? '' : value } };
    }
    case 'typeInput':
      return view.kind === 'connected' && view.field !== null ? { ...state, view: { ...view, typed: event.text } } : state;
    case 'tab':
      return view.kind === 'connected' && view.tab !== event.tab ? { ...state, view: { ...view, tab: event.tab } } : state;
    default:
      return view.kind === 'connected' ? searched(state, view, event) : state;
  }
}

type Connected = Extract<RemoteView, { kind: 'connected' }>;
type SearchEvent = Extract<RemoteEvent, { type: 'searchInput' | 'searchMore' | 'searchAnswer' | 'searchNote' | 'played' }>;

/** The search tab's events on the connected view (step 78d). */
function searched(state: RemoteState, view: Connected, event: SearchEvent): RemoteState {
  const search = view.search;
  const next = (changed: RemoteSearch): RemoteState => ({ ...state, view: { ...view, search: changed } });
  switch (event.type) {
    case 'searchInput':
      // Blank: no rows; else the rows on show stay until the new ones come, as on the TV.
      return blankQuery(event.query) ? next({ ...EMPTY_SEARCH, query: event.query }) : next({ ...search, query: event.query, loading: true, note: null });
    case 'searchMore':
      return searchHasMore(search) ? next({ ...search, loading: true }) : state;
    case 'searchAnswer': {
      // Rows for an older query, or a page that doesn't follow the rows on show, are dropped.
      if (event.query !== search.query) return state;
      const end = event.rows.length === 0;
      if (event.from === 0) return next({ ...search, answered: event.query, total: event.total, rows: event.rows, loading: false, end, note: null });
      if (search.answered !== event.query || event.from !== search.rows.length) return state;
      return next({ ...search, total: event.total, rows: [...search.rows, ...event.rows], loading: false, end, note: null });
    }
    case 'searchNote':
      return event.query === search.query ? next({ ...search, loading: false, note: event.note }) : state;
    case 'played':
      return search.note === event.note ? state : next({ ...search, note: event.note });
  }
}
