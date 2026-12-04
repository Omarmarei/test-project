/**
 * The remote page's controller (RELAY step 77d2): the link's fragment (or, with none, the typed
 * code's field: step 78a2a, `code-entry.ts`), the room's seat key, and the phone's client
 * (`PhoneRelay`, step 77d1) joined over the page's socket. The client's events reach the page as
 * `state.ts`'s; the seat key is dropped at the ends that leave it useless (the room's time, a room
 * gone, a seat another phone holds, a refusal). The page closes it on `pagehide` and rejoins on
 * `pageshow` from the back-forward cache. The pad's keys go through it (step 78b1), and the TV's
 * answer to each comes back as `keyAnswer`.
 *
 * The box (step 78c): the TV's `field` comes as `field`; each change of the box sends its whole
 * text for that field, one `text` in flight (changes meanwhile wait, and the newest goes when the
 * answer comes); a new field drops what hadn't gone. Enter sends `done`, with the text, or `null`
 * when nothing was typed since the field came (a password's box starts empty). A `missing` answer
 * (the field changed under it) says nothing: the new field is on its way.
 *
 * The search (step 78d): each change of the search's text asks the TV for its first page (changes
 * meanwhile wait, and the newest goes in its turn; a blank one drops what waits); "Show more" asks
 * for the next. The rows come back as `searchAnswer`, a refusal or a missing answer as `searchNote`.
 * A hit's or a channel's tap sends `play`, and its answer comes as `played` for its panel.
 *
 * The lineup (step 78e2): a view opened reads its scopes from 0 in turn (a new view drops the reads
 * still waiting); "Show more" asks for a scope's next rows. The rows come back as `lineupAnswer`,
 * a refusal or a missing answer as `lineupNote`. The search's and the lineup's page requests share
 * one queue, one in flight (the phone's client answers a second `busy`), taken in the order asked;
 * a scope or the search already waiting or in flight isn't asked twice by "Show more".
 *
 * The lineup's edits (step 78f2a): outside the page queue, one in flight, the next waiting for its
 * answer, which comes back as `edited`. One that went through reads its view again: the shelves
 * the page plans (`rereads`, each up to the rows it showed), from 0, a page at a time in the page
 * queue, until a page is empty, reaches those rows or the TV's total (`rereadLast`). A new view
 * drops the re-read's later pages, so the TV's held scope stays the view on show.
 *
 * "Add to a list" (step 78f2b): its picker reads the lists in the page queue (once while one is
 * waiting or on its way; a new view leaves it), outside the view's shelves; the TV reads the lists
 * whole and keeps the view's rows held. The rows come back as `editLists`, a refusal or a missing
 * answer as `editLists` with none.
 *
 * "Keep this phone as a helper" (step 79a3, ADR-017 "The family helper"): one ask at a time. It
 * opens the phone's helper store first (`helper-store.ts`); a browser that won't keep it sends
 * nothing (`storage`). Then a `trust` with this page's key pair for the TV (made at the first ask
 * and kept for the next, so a TV that kept the key while its answer was lost keeps one row for it)
 * and the name. A `trusted` answer is kept as the TV's record; the rest come back as
 * `helperAnswer`'s note.
 */
import type { BoxKeyPair } from '@lablo/crypto';
import { newBoxKeyPair, randomBytes, toBase64Url } from '@lablo/crypto';
import type { RelayEdit, RelayKey } from '@lablo/protocol/relay-frames';
import type { HelperStore, HelperTv } from './helper-store';
import type { PhoneAnswer, PhoneEndReason, PhoneField, PhoneOutcome, PhoneRelayEmit, PhoneSocket, PhoneTimers } from './phone-relay';
import { PhoneRelay } from './phone-relay';
import { readRemoteFragment } from './fragment';
import type { Seats } from './seats';
import type { HelperNote, LineupReread, LineupScope, RemoteEvent, RemoteHit, RemotePanel, RemoteSearchNote } from './state';
import { blankQuery, rereadLast, sameScope } from './state';

/** The ends after which this seat key can't be used again: the room is over, or the seat is another's. */
const DROPS_SEAT: readonly PhoneEndReason[] = ['time', 'gone', 'taken', 'refused'];

export interface RemoteDeps {
  /** The relay's http(s) origin (the build's `LABLO_RELAY_ORIGIN`). */
  readonly base: string;
  /** The page's language when it joins. */
  readonly lang: () => string;
  readonly seats: Seats;
  readonly socket: (url: string) => PhoneSocket;
  readonly dispatch: (event: RemoteEvent) => void;
  /** What an edit that went through reads again (step 78f2a): the page's `rereadOf` its lineup now; none without. */
  readonly rereads?: () => readonly LineupReread[];
  readonly timers?: PhoneTimers;
  /** The phone's helper store (step 79a3), opened for each ask; without, a helper can't be kept (`storage`). */
  readonly helpers?: () => Promise<HelperStore | null>;
  /** This page's key pair for the TV (default `newBoxKeyPair`), made at the first ask. */
  readonly keyPair?: () => BoxKeyPair;
  /** The phone's clock for a record's `added` (default `Date.now`). */
  readonly now?: () => number;
}

export interface Remote {
  /** Joins the room again with the same seat key (an end's "Use it here" or "Try again", or the page back from the cache). */
  rejoin(): void;
  /** Ends the session: a bye once the phone's hello went. */
  close(): void;
  /**
   * A pad key (step 78b1): the TV takes it (`keyAnswer` taken) or refuses it. A key with no answer
   * (`busy`, `offline`, `lost`, `timeout`, `ended`) says nothing more: the status line says the link,
   * and a key is never sent again (it could press twice). Settles on its answer, or its loss (step
   * 78h2: a held key's next waits for it).
   */
  key(key: RelayKey): Promise<void>;
  /** The box's whole text, typed for the TV's field (step 78c). */
  type(text: string): void;
  /** Enter in the box: the field is done (the TV moves on). */
  submit(): void;
  /** The search's text (step 78d): its first page, unless it is blank. */
  search(query: string): void;
  /** "Show more": `query`'s rows from `from` (the rows on show), unless a page is on its way. */
  more(query: string, from: number): void;
  /** A hit's or a channel's tap: the TV opens it; its answer goes to `panel`. */
  play(key: string, panel: RemotePanel): void;
  /** A lineup view's scopes (step 78e2): each one's first page, in turn, in place of the reads waiting. */
  lineup(scopes: readonly LineupScope[]): void;
  /** "Show more" on a shelf: `of`'s rows from `from` (the rows on show), unless they are already asked. */
  lineupMore(of: LineupScope, from: number): void;
  /** A lineup edit (step 78f2a): the TV's answer comes as `edited`; one that went through reads its view again. */
  edit(edit: RelayEdit): void;
  /** The favourites lists for "Add to a list" (step 78f2b): they come as `editLists`. */
  lists(): void;
  /** "Keep this phone as a helper" with `name` (step 79a3): the TV's answer comes as `helperAnswer`. */
  trust(name: string): void;
}

const NOTHING: Remote = {
  rejoin: () => undefined,
  close: () => undefined,
  key: () => Promise.resolve(),
  type: () => undefined,
  submit: () => undefined,
  search: () => undefined,
  more: () => undefined,
  play: () => undefined,
  lineup: () => undefined,
  lineupMore: () => undefined,
  edit: () => undefined,
  lists: () => undefined,
  trust: () => undefined,
};

/** The TV's answers to a `trust` that pass to the page as they are; any other is `refused` (step 79a3). */
const HELPER_ACKS: readonly HelperNote[] = ['refused', 'full', 'busy', 'locked'];

/** What a `trust`'s answer other than `trusted` says: the TV's reason, the client's own `busy`, or no answer. */
function helperNoteOf(outcome: PhoneOutcome): HelperNote {
  if (!outcome.ok) return outcome.why === 'busy' ? 'busy' : 'failed';
  const why: unknown = outcome.answer.k === 'ack' ? outcome.answer.why : undefined;
  return (HELPER_ACKS as readonly unknown[]).includes(why) ? (why as HelperNote) : 'refused';
}

/**
 * A page request waiting its turn: the search's, or a lineup scope's. A re-read's (step 78f2a)
 * carries the rows it reads up to and the view it was asked in (`opened`, the count of views). The
 * picker's lists (step 78f2b).
 */
type PageAsk =
  | { readonly k: 'search'; readonly query: string; readonly from: number }
  | { readonly k: 'lineup'; readonly of: LineupScope; readonly from: number; readonly redo?: { readonly upto: number; readonly opened: number } }
  | { readonly k: 'lists' };

/** The TV's item rows as the page keeps them. */
function hitsOf(rows: Extract<PhoneAnswer, { k: 'results' }>['rows']): RemoteHit[] {
  const out: RemoteHit[] = [];
  for (const row of rows) if (row.t === 'item') out.push({ key: row.key, kind: row.kind, name: row.name, group: row.group ?? null });
  return out;
}

/** What a search's or a pick's answer says when it isn't rows or a plain ack: the TV's reason, or no answer at all. */
function noteOf(outcome: PhoneOutcome): RemoteSearchNote | null {
  if (!outcome.ok) return 'failed';
  const why = outcome.answer.k === 'ack' ? outcome.answer.why : undefined;
  return why === undefined ? null : why === 'locked' || why === 'missing' ? why : 'refused';
}

/**
 * Reads the link from `hash` and joins its room. No link at all shows the typed code's field
 * (`code`, step 78a2a); a link that doesn't work says so (`bad`). Neither opens anything.
 */
export function startRemote(hash: string, deps: RemoteDeps): Remote {
  const target = readRemoteFragment(hash);
  if (target === null) {
    deps.dispatch(hash === '' || hash === '#' ? { type: 'code' } : { type: 'bad' });
    return NOTHING;
  }
  const emit: PhoneRelayEmit = (name, value) => {
    if (name === 'link') {
      const link = value as { connected: boolean; tv: boolean };
      deps.dispatch({ type: 'link', connected: link.connected, tv: link.tv });
    } else if (name === 'hello') {
      // The TV's language too (step 78h1): the page marks the TV's own words with it.
      const hello = value as { sas: string; lang: string };
      deps.dispatch({ type: 'hello', sas: hello.sas, lang: hello.lang });
    } else if (name === 'taken') deps.dispatch({ type: 'taken', sas: (value as { sas: string }).sas });
    else if (name === 'ended') {
      const why = (value as { why: PhoneEndReason }).why;
      if (DROPS_SEAT.includes(why)) deps.seats.drop(target.room);
      deps.dispatch({ type: 'ended', why });
    }
    else if (name === 'field') {
      const field = value as PhoneField;
      typing.field = field.input === 'none' ? null : field.f;
      typing.text = null;
      typing.waiting = null;
      deps.dispatch({ type: 'field', field });
    }
  };
  /** The box (step 78c): the field's number, the text typed since it came (null: none), a send waiting, one in flight. */
  const typing: { field: number | null; text: string | null; waiting: { done: boolean } | null; flying: boolean } = { field: null, text: null, waiting: null, flying: false };
  const relay = new PhoneRelay({ socket: deps.socket, emit, timers: deps.timers });
  let usable = true;
  const join = (): void => {
    if (!usable) return;
    try {
      relay.join({ base: deps.base, room: target.room, key: target.key, seat: deps.seats.seatFor(target.room), lang: deps.lang() });
    } catch {
      // A key of low order, or a relay origin the build got wrong: the link can't work here, nor its seat key.
      usable = false;
      deps.seats.drop(target.room);
      deps.dispatch({ type: 'bad' });
      return;
    }
    deps.dispatch({ type: 'join' });
  };
  join();
  const key = (name: RelayKey): Promise<void> =>
    relay.request({ k: 'key', key: name }).then((outcome) => {
      if (outcome.ok && outcome.answer.k === 'ack') deps.dispatch({ type: 'keyAnswer', taken: outcome.answer.why === undefined });
    });
  const send = (): void => {
    const f = typing.field;
    const waiting = typing.waiting;
    if (typing.flying || waiting === null || f === null) return;
    typing.waiting = null;
    typing.flying = true;
    void relay.request({ k: 'text', f, text: typing.text, done: waiting.done }).then((outcome) => {
      typing.flying = false;
      if (outcome.ok && outcome.answer.k === 'ack' && outcome.answer.why !== 'missing') deps.dispatch({ type: 'textAnswer', taken: outcome.answer.why === undefined });
      send();
    });
  };
  // With no field nothing goes (send's own check); the next field drops what waits.
  const type = (text: string): void => {
    typing.text = text;
    typing.waiting = { done: typing.waiting !== null && typing.waiting.done };
    send();
  };
  const submit = (): void => {
    typing.waiting = { done: true };
    send();
  };
  /** The search's and the lineup's page requests (steps 78d, 78e2): those waiting, in the order asked, and the one on its way. */
  const paging: { waiting: PageAsk[]; flying: PageAsk | null; opened: number } = { waiting: [], flying: null, opened: 0 };
  /** Whether a request like `like` waits or is on its way. */
  const asked = (like: (ask: PageAsk) => boolean): boolean => (paging.flying !== null && like(paging.flying)) || paging.waiting.some(like);
  const turn = (): void => {
    const ask = paging.waiting[0];
    if (paging.flying !== null || ask === undefined) return;
    paging.waiting.shift();
    paging.flying = ask;
    const sent =
      ask.k === 'search'
        ? relay.request({ k: 'search', query: ask.query, from: ask.from })
        : relay.request({ k: 'lineup', of: ask.k === 'lists' ? { t: 'lists' } : ask.of, from: ask.k === 'lists' ? 0 : ask.from });
    void sent.then((outcome) => {
      paging.flying = null;
      const answer = outcome.ok ? outcome.answer : null;
      if (ask.k === 'lists') {
        if (answer?.k === 'lineup') deps.dispatch({ type: 'editLists', rows: answer.rows, note: null });
        else deps.dispatch({ type: 'editLists', rows: null, note: noteOf(outcome) ?? 'refused' });
      } else if (ask.k === 'search') {
        if (answer?.k === 'results') deps.dispatch({ type: 'searchAnswer', query: ask.query, from: answer.from, total: answer.total, rows: hitsOf(answer.rows) });
        else deps.dispatch({ type: 'searchNote', query: ask.query, note: noteOf(outcome) ?? 'refused' });
      } else if (answer?.k === 'lineup') {
        deps.dispatch({ type: 'lineupAnswer', of: ask.of, from: answer.from, total: answer.total, rows: answer.rows });
        // A re-read's next page, unless it was the last or a view opened since.
        const redo = ask.redo;
        if (redo !== undefined && redo.opened === paging.opened && !rereadLast(answer.from, answer.rows.length, redo.upto, answer.total)) {
          paging.waiting.push({ k: 'lineup', of: ask.of, from: answer.from + answer.rows.length, redo });
        }
      } else deps.dispatch({ type: 'lineupNote', of: ask.of, note: noteOf(outcome) ?? 'refused' });
      turn();
    });
  };
  const search = (query: string): void => {
    paging.waiting = paging.waiting.filter((ask) => ask.k !== 'search');
    if (!blankQuery(query)) paging.waiting.push({ k: 'search', query, from: 0 });
    turn();
  };
  const more = (query: string, from: number): void => {
    if (asked((ask) => ask.k === 'search')) return;
    paging.waiting.push({ k: 'search', query, from });
    turn();
  };
  const lineup = (scopes: readonly LineupScope[]): void => {
    paging.opened += 1;
    paging.waiting = paging.waiting.filter((ask) => ask.k !== 'lineup');
    for (const of of scopes) paging.waiting.push({ k: 'lineup', of, from: 0 });
    turn();
  };
  const lineupMore = (of: LineupScope, from: number): void => {
    if (asked((ask) => ask.k === 'lineup' && sameScope(ask.of, of))) return;
    paging.waiting.push({ k: 'lineup', of, from });
    turn();
  };
  const play = (key: string, panel: RemotePanel): void => {
    void relay.request({ k: 'play', key }).then((outcome) => deps.dispatch({ type: 'played', panel, note: noteOf(outcome) }));
  };
  /** The lineup's edits (step 78f2a): those waiting, and whether one is on its way. */
  const editing: { waiting: RelayEdit[]; flying: boolean } = { waiting: [], flying: false };
  const sendEdit = (): void => {
    const next = editing.waiting[0];
    if (editing.flying || next === undefined) return;
    editing.waiting.shift();
    editing.flying = true;
    void relay.request({ k: 'edit', edit: next }).then((outcome) => {
      editing.flying = false;
      const note = noteOf(outcome);
      const reread = note === null && deps.rereads !== undefined ? deps.rereads() : [];
      deps.dispatch({ type: 'edited', note, reread });
      for (const { of, upto } of reread) paging.waiting.push({ k: 'lineup', of, from: 0, redo: { upto, opened: paging.opened } });
      turn();
      sendEdit();
    });
  };
  const edit = (change: RelayEdit): void => {
    editing.waiting.push(change);
    sendEdit();
  };
  const lists = (): void => {
    if (asked((ask) => ask.k === 'lists')) return;
    paging.waiting.push({ k: 'lists' });
    turn();
  };
  /** The helper's ask (step 79a3): one at a time, and this page's one key pair for the TV, kept for the next ask. */
  const helping: { pair: BoxKeyPair | null; flying: boolean } = { pair: null, flying: false };
  const ask = async (name: string): Promise<HelperNote | null> => {
    let store: HelperStore | null = null;
    try {
      store = (await deps.helpers?.()) ?? null;
    } catch {
      store = null;
    }
    // Refused storage: nothing goes, or the TV would keep a key this phone can't.
    if (store === null) return 'storage';
    try {
      const pair = (helping.pair ??= (deps.keyPair ?? newBoxKeyPair)());
      const outcome = await relay.request({ k: 'trust', key: toBase64Url(pair.publicKey), name });
      if (!outcome.ok || outcome.answer.k !== 'trusted') return helperNoteOf(outcome);
      const tv: HelperTv = {
        id: toBase64Url(randomBytes(16)),
        sk: toBase64Url(pair.secretKey),
        pk: toBase64Url(pair.publicKey),
        tvKey: outcome.answer.key,
        tv: outcome.answer.tv,
        door: outcome.answer.door,
        added: (deps.now ?? Date.now)(),
      };
      return (await store.keep(tv)) ? null : 'storage';
    } finally {
      store.close();
    }
  };
  const trust = (name: string): void => {
    if (helping.flying) return;
    helping.flying = true;
    void ask(name).then((note) => {
      helping.flying = false;
      deps.dispatch({ type: 'helperAnswer', note });
    });
  };
  return { rejoin: join, close: () => relay.close(), key, type, submit, search, more, play, lineup, lineupMore, edit, lists, trust };
}
