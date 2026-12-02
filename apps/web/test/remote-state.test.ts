import { describe, expect, it } from 'vitest';
import type { PhoneEndReason } from '../src/remote/phone-relay';
import { readRemoteFragment } from '../src/remote/fragment';
import type { RemoteEvent, RemoteHit, RemoteSearch, RemoteState, RemoteView } from '../src/remote/state';
import { EMPTY_SEARCH, END_ACTIONS, blankQuery, initialRemoteState, reduceRemote, searchHasMore } from '../src/remote/state';

/** The remote page's link and views (RELAY step 77d2): what the QR's fragment gives, and what moves each view. */

const ROOM = 'R'.repeat(21) + 'A';
const KEY = 'K'.repeat(42) + 'E';

describe("the QR link's fragment", () => {
  it('gives the room and the key', () => {
    expect(readRemoteFragment(`#r=${ROOM}&k=${KEY}`)).toEqual({ room: ROOM, key: KEY });
    // Without the #, in either order, with parameters it doesn't know.
    expect(readRemoteFragment(`k=${KEY}&r=${ROOM}&x=1`)).toEqual({ room: ROOM, key: KEY });
  });

  it.each([
    ['nothing', ''],
    ['a bare #', '#'],
    ['no key', `#r=${ROOM}`],
    ['no room', `#k=${KEY}`],
    ['a short room', `#r=${ROOM.slice(1)}&k=${KEY}`],
    ['a long room', `#r=${ROOM}A&k=${KEY}`],
    ['a short key', `#r=${ROOM}&k=${KEY.slice(1)}`],
    ['a long key', `#r=${ROOM}&k=${KEY}A`],
    ['a padded key', `#r=${ROOM}&k=${KEY}=`],
    ['a key in base64, not base64url', `#r=${ROOM}&k=${'+'.repeat(42)}E`],
    ['a pairing link', `#c=7K3MQ9XD&k=${KEY}`],
  ])('refuses %s', (_, hash) => {
    expect(readRemoteFragment(hash)).toBeNull();
  });
});

function run(state: RemoteState, ...events: RemoteEvent[]): RemoteState {
  return events.reduce(reduceRemote, state);
}

const start = initialRemoteState('en');
const connecting = run(start, { type: 'join' });
const waiting = run(connecting, { type: 'link', connected: true, tv: false });
const pairing = run(waiting, { type: 'link', connected: true, tv: true }, { type: 'hello', sas: '123456' });
const connected = run(pairing, { type: 'taken', sas: '123456' });
const ended = (why: PhoneEndReason): RemoteState => run(connected, { type: 'ended', why });

describe('the views', () => {
  it('start with nothing shown, in the page’s language', () => {
    expect(start).toEqual({ lang: 'en', view: { kind: 'starting' } });
    expect(initialRemoteState('ar')).toEqual({ lang: 'ar', view: { kind: 'starting' } });
  });

  it('say a link that doesn’t work, whatever showed', () => {
    for (const state of [start, connecting, waiting, pairing, connected, ended('bye')]) {
      expect(reduceRemote(state, { type: 'bad' }).view).toEqual({ kind: 'bad' });
    }
  });

  it('connect on a join, from the start or an end', () => {
    expect(connecting.view).toEqual({ kind: 'connecting' });
    expect(run(ended('declined'), { type: 'join' }).view).toEqual({ kind: 'connecting' });
    expect(run(ended('replaced'), { type: 'join' }).view).toEqual({ kind: 'connecting' });
  });

  it('wait for the TV while the seat is held and the TV’s is empty', () => {
    expect(waiting.view).toEqual({ kind: 'waiting' });
    // The TV comes: the handshake runs (connecting) until its hello.
    expect(run(waiting, { type: 'link', connected: true, tv: true }).view).toEqual({ kind: 'connecting' });
    // The link goes: connecting again.
    expect(run(waiting, { type: 'link', connected: false, tv: false }).view).toEqual({ kind: 'connecting' });
  });

  it('show the six digits from the TV’s hello until the TV takes the session', () => {
    expect(pairing.view).toEqual({ kind: 'pairing', sas: '123456' });
    expect(run(connecting, { type: 'hello', sas: '654321' }).view).toEqual({ kind: 'pairing', sas: '654321' });
    // A new handshake (the TV came back before taking it): new digits.
    expect(run(pairing, { type: 'hello', sas: '000111' }).view).toEqual({ kind: 'pairing', sas: '000111' });
  });

  it('leave the digits when the handshake starts again: the link went, or the TV left or came back', () => {
    expect(run(pairing, { type: 'link', connected: false, tv: false }).view).toEqual({ kind: 'connecting' });
    expect(run(pairing, { type: 'link', connected: true, tv: false }).view).toEqual({ kind: 'waiting' });
    expect(run(pairing, { type: 'link', connected: true, tv: true }).view).toEqual({ kind: 'connecting' });
  });

  it('connect when the TV takes the session', () => {
    expect(connected.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
    expect(run(waiting, { type: 'taken', sas: '222333' }).view).toEqual({ kind: 'connected', sas: '222333', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
  });

  it('keep a taken session across the link: down while reconnecting, away while the TV’s seat is empty', () => {
    const down = run(connected, { type: 'link', connected: false, tv: false });
    expect(down.view).toEqual({ kind: 'connected', sas: '123456', link: 'down', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
    const away = run(down, { type: 'link', connected: true, tv: false });
    expect(away.view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
    expect(run(away, { type: 'link', connected: true, tv: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
    // A link that is down says down, whatever it said of the TV.
    expect(run(connected, { type: 'link', connected: false, tv: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'down', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
  });

  it("note a key the TV refused until it takes one, across the link's changes (step 78b1)", () => {
    const refused = run(connected, { type: 'keyAnswer', taken: false });
    expect(refused.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: 'key', field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
    // A second refusal, or a taken key with no note, changes nothing.
    expect(reduceRemote(refused, { type: 'keyAnswer', taken: false })).toBe(refused);
    expect(reduceRemote(connected, { type: 'keyAnswer', taken: true })).toBe(connected);
    const away = run(refused, { type: 'link', connected: true, tv: false });
    expect(away.view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: 'key', field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
    expect(run(away, { type: 'keyAnswer', taken: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH });
  });

  it('take no key answer, field, typing or text answer outside the connected view', () => {
    for (const state of [start, connecting, waiting, pairing, ended('bye')]) {
      expect(reduceRemote(state, { type: 'keyAnswer', taken: false })).toBe(state);
      expect(reduceRemote(state, { type: 'keyAnswer', taken: true })).toBe(state);
      expect(reduceRemote(state, { type: 'field', field: { f: 1, input: 'text', label: 'Search', value: 'a', max: 40 } })).toBe(state);
      expect(reduceRemote(state, { type: 'typeInput', text: 'a' })).toBe(state);
      expect(reduceRemote(state, { type: 'textAnswer', taken: false })).toBe(state);
    }
  });

  it("show the TV's field in the box, with its text; none empties it (step 78c)", () => {
    const search = run(connected, { type: 'field', field: { f: 3, input: 'text', label: 'Search', value: 'ne', max: 40 } });
    expect(search.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: { f: 3, input: 'text', label: 'Search', max: 40 }, typed: 'ne', tab: 'pad', search: EMPTY_SEARCH });
    const typed = run(search, { type: 'typeInput', text: 'news' });
    expect(typed.view).toMatchObject({ field: { f: 3 }, typed: 'news' });
    // A new field's text replaces what was typed.
    expect(run(typed, { type: 'field', field: { f: 4, input: 'password', label: 'Password', value: '', max: 64 } }).view).toMatchObject({ field: { f: 4, input: 'password', label: 'Password', max: 64 }, typed: '' });
    const none = run(typed, { type: 'field', field: { f: 5, input: 'none', label: '', value: 'stale', max: 0 } });
    expect(none.view).toMatchObject({ field: null, typed: '' });
    // Nothing is typed with no field.
    expect(reduceRemote(none, { type: 'typeInput', text: 'x' })).toBe(none);
    expect(reduceRemote(connected, { type: 'typeInput', text: 'x' })).toBe(connected);
    // The link changes what it says, not the box.
    expect(run(typed, { type: 'link', connected: false, tv: false }).view).toMatchObject({ link: 'down', field: { f: 3 }, typed: 'news' });
  });

  it('note a text the TV refused until it takes a text or a key, and a key refused after it', () => {
    const refused = run(connected, { type: 'textAnswer', taken: false });
    expect(refused.view).toMatchObject({ refused: 'text' });
    expect(reduceRemote(refused, { type: 'textAnswer', taken: false })).toBe(refused);
    expect(run(refused, { type: 'keyAnswer', taken: false }).view).toMatchObject({ refused: 'key' });
    expect(run(refused, { type: 'keyAnswer', taken: true }).view).toMatchObject({ refused: null });
    expect(run(refused, { type: 'textAnswer', taken: true }).view).toMatchObject({ refused: null });
    expect(run(run(connected, { type: 'keyAnswer', taken: false }), { type: 'textAnswer', taken: false }).view).toMatchObject({ refused: 'text' });
    expect(reduceRemote(connected, { type: 'textAnswer', taken: true })).toBe(connected);
  });

  it.each<PhoneEndReason>(['time', 'gone', 'taken', 'replaced', 'refused', 'declined', 'bye', 'version'])('end with the client’s reason: %s', (why) => {
    for (const state of [connecting, waiting, pairing, connected]) {
      expect(reduceRemote(state, { type: 'ended', why }).view).toEqual({ kind: 'ended', why });
    }
  });

  it('ignore the client after an end, before a join and on a bad link', () => {
    const events: RemoteEvent[] = [
      { type: 'link', connected: true, tv: true },
      { type: 'link', connected: false, tv: false },
      { type: 'hello', sas: '123456' },
      { type: 'taken', sas: '123456' },
    ];
    const bad = run(start, { type: 'bad' });
    for (const state of [start, ended('time'), bad]) {
      for (const event of events) expect(reduceRemote(state, event)).toBe(state);
    }
    // An end after the bad link changes nothing either.
    expect(reduceRemote(bad, { type: 'ended', why: 'gone' })).toBe(bad);
    expect(reduceRemote(bad, { type: 'join' })).toBe(bad);
  });

  it('switch the language and keep the view', () => {
    for (const state of [start, waiting, pairing, connected, ended('declined')]) {
      expect(reduceRemote(state, { type: 'lang', lang: 'ar' })).toEqual({ lang: 'ar', view: state.view });
    }
  });

  it('offer an action on the ends a person can act on', () => {
    expect(END_ACTIONS).toEqual({ time: null, gone: null, taken: null, replaced: 'rejoin', refused: null, declined: 'rejoin', bye: null, version: 'reload' });
  });
});

/** Every view is reached above (the type keeps this list honest). */
/** The search tab's state (step 78d) in the connected view. */
const searchOf = (state: RemoteState): RemoteSearch => (state.view.kind === 'connected' ? state.view.search : EMPTY_SEARCH);
const hits = (from: number, count: number): RemoteHit[] => Array.from({ length: count }, (_, i) => ({ key: `x:s:live:${from + i}`, kind: 'live', name: `C ${from + i}`, group: null }));

describe('the search tab (step 78d)', () => {
  it('starts on the pad with the search empty, and switches tabs; a new take starts it again', () => {
    expect(connected.view).toMatchObject({ tab: 'pad', search: EMPTY_SEARCH });
    const onSearch = run(connected, { type: 'tab', tab: 'search' });
    expect(onSearch.view).toMatchObject({ tab: 'search' });
    expect(reduceRemote(onSearch, { type: 'tab', tab: 'search' })).toBe(onSearch);
    expect(run(onSearch, { type: 'tab', tab: 'pad' }).view).toMatchObject({ tab: 'pad' });
    const typed = run(onSearch, { type: 'searchInput', query: 'ne' });
    // The link going keeps the tab and what was typed.
    expect(run(typed, { type: 'link', connected: false, tv: false }).view).toMatchObject({ tab: 'search', search: { query: 'ne' } });
    expect(run(typed, { type: 'taken', sas: '654321' }).view).toMatchObject({ tab: 'pad', search: EMPTY_SEARCH });
  });

  it('searches what is typed: loading, its first page in place of the rows before, then the next', () => {
    const typed = run(connected, { type: 'searchInput', query: 'ne' });
    expect(searchOf(typed)).toEqual({ ...EMPTY_SEARCH, query: 'ne', loading: true });
    const first = run(typed, { type: 'searchAnswer', query: 'ne', from: 0, total: 120, rows: hits(0, 50) });
    expect(searchOf(first)).toEqual({ query: 'ne', answered: 'ne', total: 120, rows: hits(0, 50), loading: false, end: false, note: null });
    // More typed: the rows stay until its own come.
    const more = run(first, { type: 'searchInput', query: 'new' });
    expect(searchOf(more)).toMatchObject({ query: 'new', answered: 'ne', rows: hits(0, 50), loading: true });
    const answered = run(more, { type: 'searchAnswer', query: 'new', from: 0, total: 2, rows: hits(7, 2) });
    expect(searchOf(answered)).toMatchObject({ answered: 'new', total: 2, rows: hits(7, 2), loading: false });
    const paged = run(first, { type: 'searchMore' }, { type: 'searchAnswer', query: 'ne', from: 50, total: 120, rows: hits(50, 50) });
    expect(searchOf(paged)).toMatchObject({ rows: [...hits(0, 50), ...hits(50, 50)], loading: false, end: false });
  });

  it('drops rows for an older query, and a page that does not follow the rows on show', () => {
    const first = run(connected, { type: 'searchInput', query: 'ne' }, { type: 'searchAnswer', query: 'ne', from: 0, total: 120, rows: hits(0, 50) });
    const typed = run(first, { type: 'searchInput', query: 'new' });
    expect(reduceRemote(typed, { type: 'searchAnswer', query: 'ne', from: 0, total: 1, rows: hits(9, 1) })).toBe(typed);
    expect(reduceRemote(first, { type: 'searchAnswer', query: 'ne', from: 40, total: 120, rows: hits(40, 10) })).toBe(first);
    // A next page for the text typed, whose rows aren't on show yet.
    expect(reduceRemote(typed, { type: 'searchAnswer', query: 'new', from: 50, total: 120, rows: hits(50, 5) })).toBe(typed);
  });

  it('ends at an empty page, and empties the rows for a blank text', () => {
    const first = run(connected, { type: 'searchInput', query: 'ne' }, { type: 'searchAnswer', query: 'ne', from: 0, total: 120, rows: hits(0, 50) });
    const empty = run(first, { type: 'searchMore' }, { type: 'searchAnswer', query: 'ne', from: 50, total: 120, rows: [] });
    expect(searchOf(empty)).toMatchObject({ rows: hits(0, 50), end: true, loading: false });
    expect(searchHasMore(searchOf(empty))).toBe(false);
    const none = run(connected, { type: 'searchInput', query: 'zz' }, { type: 'searchAnswer', query: 'zz', from: 0, total: 0, rows: [] });
    expect(searchOf(none)).toMatchObject({ answered: 'zz', rows: [], end: true });
    expect(searchOf(run(first, { type: 'searchInput', query: '  ' }))).toEqual({ ...EMPTY_SEARCH, query: '  ' });
    expect(blankQuery(' \t ')).toBe(true);
    expect(blankQuery(' a ')).toBe(false);
  });

  it('offers more while the rows are fewer than the matches, at most 200, nothing on its way', () => {
    const base: RemoteSearch = { query: 'ne', answered: 'ne', total: 120, rows: hits(0, 50), loading: false, end: false, note: null };
    expect(searchHasMore(base)).toBe(true);
    expect(searchHasMore({ ...base, rows: hits(0, 120) })).toBe(false);
    expect(searchHasMore({ ...base, total: 1234, rows: hits(0, 199) })).toBe(true);
    expect(searchHasMore({ ...base, total: 1234, rows: hits(0, 200) })).toBe(false);
    expect(searchHasMore({ ...base, loading: true })).toBe(false);
    expect(searchHasMore({ ...base, end: true })).toBe(false);
    expect(searchHasMore({ ...base, query: 'new' })).toBe(false);
    expect(searchHasMore({ ...base, query: '', answered: '' })).toBe(false);
    // "Show more" with nothing more changes nothing.
    const done = run(connected, { type: 'searchInput', query: 'ne' }, { type: 'searchAnswer', query: 'ne', from: 0, total: 3, rows: hits(0, 3) });
    expect(reduceRemote(done, { type: 'searchMore' })).toBe(done);
  });

  it("notes a refused or unanswered search for the text typed, and a tap's answer until the next", () => {
    const typed = run(connected, { type: 'searchInput', query: 'ne' });
    expect(searchOf(run(typed, { type: 'searchNote', query: 'ne', note: 'locked' }))).toMatchObject({ loading: false, note: 'locked' });
    expect(reduceRemote(typed, { type: 'searchNote', query: 'n', note: 'failed' })).toBe(typed);
    const first = run(typed, { type: 'searchAnswer', query: 'ne', from: 0, total: 3, rows: hits(0, 3) });
    const missing = run(first, { type: 'played', note: 'missing' });
    expect(searchOf(missing)).toMatchObject({ note: 'missing', rows: hits(0, 3) });
    expect(reduceRemote(missing, { type: 'played', note: 'missing' })).toBe(missing);
    expect(searchOf(run(missing, { type: 'played', note: null })).note).toBeNull();
    // Typing again, or a new page, clears it.
    expect(searchOf(run(missing, { type: 'searchInput', query: 'new' })).note).toBeNull();
    expect(searchOf(run(missing, { type: 'searchInput', query: 'ne' }, { type: 'searchAnswer', query: 'ne', from: 0, total: 3, rows: hits(0, 3) })).note).toBeNull();
  });

  it('takes no search event outside the connected view', () => {
    const events: RemoteEvent[] = [
      { type: 'tab', tab: 'search' },
      { type: 'searchInput', query: 'ne' },
      { type: 'searchMore' },
      { type: 'searchAnswer', query: '', from: 0, total: 0, rows: [] },
      { type: 'searchNote', query: '', note: 'failed' },
      { type: 'played', note: 'refused' },
    ];
    for (const state of [start, connecting, waiting, pairing, ended('bye')]) for (const event of events) expect(reduceRemote(state, event)).toBe(state);
  });
});

const VIEWS: Record<RemoteView['kind'], RemoteState> = {
  starting: start,
  bad: run(start, { type: 'bad' }),
  code: run(start, { type: 'code' }),
  connecting,
  waiting,
  pairing,
  connected,
  ended: ended('time'),
};
describe('every view', () => {
  it.each(Object.entries(VIEWS))('%s', (kind, state) => {
    expect(state.view.kind).toBe(kind);
  });
});
