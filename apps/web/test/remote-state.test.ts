import { describe, expect, it } from 'vitest';
import type { PhoneEndReason } from '../src/remote/phone-relay';
import { readRemoteFragment } from '../src/remote/fragment';
import type { RelayRow } from '@lablo/protocol/relay-frames';
import type { LineupScope, LineupShelf, LineupView, RemoteEvent, RemoteHit, RemoteLineup, RemoteSearch, RemoteState, RemoteView } from '../src/remote/state';
import { EMPTY_LINEUP, EMPTY_SEARCH, END_ACTIONS, HOME, backOf, blankQuery, initialRemoteState, lineupStuck, reduceRemote, sameScope, scopesOf, searchHasMore, shelfHasMore } from '../src/remote/state';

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
    expect(connected.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    expect(run(waiting, { type: 'taken', sas: '222333' }).view).toEqual({ kind: 'connected', sas: '222333', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
  });

  it('keep a taken session across the link: down while reconnecting, away while the TV’s seat is empty', () => {
    const down = run(connected, { type: 'link', connected: false, tv: false });
    expect(down.view).toEqual({ kind: 'connected', sas: '123456', link: 'down', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    const away = run(down, { type: 'link', connected: true, tv: false });
    expect(away.view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    expect(run(away, { type: 'link', connected: true, tv: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    // A link that is down says down, whatever it said of the TV.
    expect(run(connected, { type: 'link', connected: false, tv: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'down', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
  });

  it("note a key the TV refused until it takes one, across the link's changes (step 78b1)", () => {
    const refused = run(connected, { type: 'keyAnswer', taken: false });
    expect(refused.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: 'key', field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    // A second refusal, or a taken key with no note, changes nothing.
    expect(reduceRemote(refused, { type: 'keyAnswer', taken: false })).toBe(refused);
    expect(reduceRemote(connected, { type: 'keyAnswer', taken: true })).toBe(connected);
    const away = run(refused, { type: 'link', connected: true, tv: false });
    expect(away.view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: 'key', field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    expect(run(away, { type: 'keyAnswer', taken: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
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
    expect(search.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: { f: 3, input: 'text', label: 'Search', max: 40 }, typed: 'ne', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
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
    expect(connected.view).toMatchObject({ tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
    const onSearch = run(connected, { type: 'tab', tab: 'search' });
    expect(onSearch.view).toMatchObject({ tab: 'search' });
    expect(reduceRemote(onSearch, { type: 'tab', tab: 'search' })).toBe(onSearch);
    expect(run(onSearch, { type: 'tab', tab: 'pad' }).view).toMatchObject({ tab: 'pad' });
    const typed = run(onSearch, { type: 'searchInput', query: 'ne' });
    // The link going keeps the tab and what was typed.
    expect(run(typed, { type: 'link', connected: false, tv: false }).view).toMatchObject({ tab: 'search', search: { query: 'ne' } });
    expect(run(typed, { type: 'taken', sas: '654321' }).view).toMatchObject({ tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP });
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
    const missing = run(first, { type: 'played', panel: 'search', note: 'missing' });
    expect(searchOf(missing)).toMatchObject({ note: 'missing', rows: hits(0, 3) });
    expect(reduceRemote(missing, { type: 'played', panel: 'search', note: 'missing' })).toBe(missing);
    expect(searchOf(run(missing, { type: 'played', panel: 'search', note: null })).note).toBeNull();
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
      { type: 'played', panel: 'search', note: 'refused' },
    ];
    for (const state of [start, connecting, waiting, pairing, ended('bye')]) for (const event of events) expect(reduceRemote(state, event)).toBe(state);
  });
});

/** The lineup tab's state (step 78e2) in the connected view. */
const lineupOf = (state: RemoteState): RemoteLineup => (state.view.kind === 'connected' ? state.view.lineup : EMPTY_LINEUP);
const SRC = 'src1';
const GROUPS: LineupView = { t: 'groups', src: SRC, source: 'My TV' };
const NEWS: LineupView = { t: 'group', src: SRC, name: 'News', source: 'My TV' };
const NEWS_SCOPE: LineupScope = { t: 'group', src: SRC, name: 'News' };
const sourceRow = (src: string, name: string): RelayRow => ({ t: 'source', src, name });
const channels = (from: number, count: number): RelayRow[] =>
  Array.from({ length: count }, (_, i) => ({ t: 'item', key: `x:${SRC}:live:${from + i}`, kind: 'live', name: `C ${from + i}`, num: from + i + 1 }));
/** A shelf as a view's open leaves it, with `rest` over it. */
const shelf = (of: LineupScope, rest: Partial<LineupShelf> = {}): LineupShelf => ({ of, rows: [], total: 0, loading: true, answered: false, end: false, ...rest });

describe('the lineup tab (step 78e2)', () => {
  it('is a third tab that starts unread at home; switching tabs keeps it, and a new take starts it again', () => {
    expect(EMPTY_LINEUP).toEqual({ view: { t: 'home' }, shelves: [], note: null });
    expect(HOME).toEqual({ t: 'home' });
    const onLineup = run(connected, { type: 'tab', tab: 'lineup' });
    expect(onLineup.view).toMatchObject({ tab: 'lineup', lineup: EMPTY_LINEUP });
    const opened = run(onLineup, { type: 'lineupOpen', view: GROUPS }, { type: 'lineupAnswer', of: { t: 'groups', src: SRC }, from: 0, total: 1, rows: [{ t: 'group', src: SRC, name: 'News', count: 3 }] });
    expect(run(opened, { type: 'tab', tab: 'search' }, { type: 'tab', tab: 'lineup' }).view).toMatchObject({ tab: 'lineup', lineup: lineupOf(opened) });
    expect(run(opened, { type: 'link', connected: false, tv: false }).view).toMatchObject({ lineup: lineupOf(opened) });
    expect(run(opened, { type: 'taken', sas: '654321' }).view).toMatchObject({ tab: 'pad', lineup: EMPTY_LINEUP });
  });

  it("names each view's scopes: home the lists then the sources, a source's groups, a group's or a list's channels", () => {
    expect(scopesOf(HOME)).toEqual([{ t: 'lists' }, { t: 'sources' }]);
    expect(scopesOf(GROUPS)).toEqual([{ t: 'groups', src: SRC }]);
    expect(scopesOf(NEWS)).toEqual([NEWS_SCOPE]);
    expect(scopesOf({ t: 'list', id: 'l1', name: null })).toEqual([{ t: 'list', id: 'l1' }]);
  });

  it("goes back from a group to its source's groups, and from the groups or a list home", () => {
    expect(backOf(HOME)).toBeNull();
    expect(backOf(GROUPS)).toEqual(HOME);
    expect(backOf({ t: 'list', id: 'l1', name: 'Mine' })).toEqual(HOME);
    expect(backOf(NEWS)).toEqual(GROUPS);
    expect(backOf({ t: 'group', src: 'src2', name: 'Kids', source: 'Other' })).toEqual({ t: 'groups', src: 'src2', source: 'Other' });
  });

  it('tells scopes apart by every field', () => {
    expect(sameScope({ t: 'lists' }, { t: 'lists' })).toBe(true);
    expect(sameScope({ t: 'sources' }, { t: 'sources' })).toBe(true);
    expect(sameScope({ t: 'lists' }, { t: 'sources' })).toBe(false);
    expect(sameScope({ t: 'groups', src: SRC }, { t: 'groups', src: SRC })).toBe(true);
    expect(sameScope({ t: 'groups', src: SRC }, { t: 'groups', src: 'src2' })).toBe(false);
    expect(sameScope(NEWS_SCOPE, { t: 'group', src: SRC, name: 'News' })).toBe(true);
    expect(sameScope(NEWS_SCOPE, { t: 'group', src: SRC, name: 'Kids' })).toBe(false);
    expect(sameScope(NEWS_SCOPE, { t: 'group', src: 'src2', name: 'News' })).toBe(false);
    expect(sameScope(NEWS_SCOPE, { t: 'groups', src: SRC })).toBe(false);
    expect(sameScope({ t: 'list', id: 'l1' }, { t: 'list', id: 'l1' })).toBe(true);
    expect(sameScope({ t: 'list', id: 'l1' }, { t: 'list', id: 'l2' })).toBe(false);
    expect(sameScope({ t: 'list', id: 'l1' }, { t: 'lists' })).toBe(false);
  });

  it('opens a view reading each of its scopes, puts each answer on its own shelf, and drops a scope not on show', () => {
    const home = run(connected, { type: 'lineupOpen', view: HOME });
    expect(lineupOf(home)).toEqual({ view: HOME, shelves: [shelf({ t: 'lists' }), shelf({ t: 'sources' })], note: null });
    const listed = run(home, { type: 'lineupAnswer', of: { t: 'sources' }, from: 0, total: 1, rows: [sourceRow(SRC, 'My TV')] });
    expect(lineupOf(listed).shelves).toEqual([shelf({ t: 'lists' }), shelf({ t: 'sources' }, { rows: [sourceRow(SRC, 'My TV')], total: 1, loading: false, answered: true })]);
    const both = run(listed, { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 0, rows: [] });
    expect(lineupOf(both).shelves[0]).toEqual(shelf({ t: 'lists' }, { loading: false, answered: true, end: true }));
    expect(reduceRemote(both, { type: 'lineupAnswer', of: { t: 'groups', src: SRC }, from: 0, total: 1, rows: [{ t: 'group', src: SRC, name: 'News', count: 3 }] })).toBe(both);
    // A new view replaces the shelves and the note; the old view's answers are dropped.
    const noted = run(both, { type: 'played', panel: 'lineup', note: 'missing' });
    const groups = run(noted, { type: 'lineupOpen', view: GROUPS });
    expect(lineupOf(groups)).toEqual({ view: GROUPS, shelves: [shelf({ t: 'groups', src: SRC })], note: null });
    expect(reduceRemote(groups, { type: 'lineupAnswer', of: { t: 'sources' }, from: 0, total: 1, rows: [sourceRow(SRC, 'My TV')] })).toBe(groups);
    // The same view opened again reads it again.
    expect(lineupOf(run(both, { type: 'lineupOpen', view: HOME }))).toEqual(lineupOf(home));
  });

  it('pages a shelf: the next page after the rows on show, more while they are fewer than its total, the end at an empty page', () => {
    const first = run(connected, { type: 'lineupOpen', view: NEWS }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 250, rows: channels(0, 100) });
    expect(lineupOf(first).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: channels(0, 100), total: 250, loading: false, answered: true }));
    const asked = run(first, { type: 'lineupMore', of: NEWS_SCOPE });
    expect(lineupOf(asked).shelves[0]).toMatchObject({ loading: true, rows: channels(0, 100) });
    expect(reduceRemote(asked, { type: 'lineupMore', of: NEWS_SCOPE })).toBe(asked);
    // A page that doesn't follow the rows on show is dropped.
    expect(reduceRemote(asked, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 50, total: 250, rows: channels(50, 100) })).toBe(asked);
    const second = run(asked, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 100, total: 250, rows: channels(100, 100) });
    expect(lineupOf(second).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: channels(0, 200), total: 250, loading: false, answered: true }));
    // Rows left out (locked ones while the session is): fewer than the total, so more until a page is empty.
    const third = run(second, { type: 'lineupMore', of: NEWS_SCOPE }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 200, total: 250, rows: channels(200, 30) });
    expect(shelfHasMore(lineupOf(third).shelves[0]!)).toBe(true);
    const last = run(third, { type: 'lineupMore', of: NEWS_SCOPE }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 230, total: 250, rows: [] });
    expect(lineupOf(last).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: channels(0, 230), total: 250, loading: false, answered: true, end: true }));
    expect(reduceRemote(last, { type: 'lineupMore', of: NEWS_SCOPE })).toBe(last);
    // More of a scope not on show changes nothing.
    expect(reduceRemote(first, { type: 'lineupMore', of: { t: 'groups', src: SRC } })).toBe(first);
    // A later page's total is the TV's list now (it changed between pages).
    const grown = run(first, { type: 'lineupMore', of: NEWS_SCOPE }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 100, total: 260, rows: channels(100, 100) });
    expect(lineupOf(grown).shelves[0]).toMatchObject({ total: 260 });
  });

  it('takes a first page again in place of the rows (a group opened again while its first read was on its way)', () => {
    const first = run(connected, { type: 'lineupOpen', view: NEWS }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 3, rows: channels(0, 3) });
    const again = run(first, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 2, rows: channels(5, 2) });
    expect(lineupOf(again).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: channels(5, 2), total: 2, loading: false, answered: true }));
  });

  it('offers more only on an answered shelf, nothing on its way, not ended, fewer rows than its total', () => {
    const base = shelf(NEWS_SCOPE, { rows: channels(0, 100), total: 150, loading: false, answered: true });
    expect(shelfHasMore(base)).toBe(true);
    expect(shelfHasMore({ ...base, loading: true })).toBe(false);
    expect(shelfHasMore({ ...base, answered: false })).toBe(false);
    expect(shelfHasMore({ ...base, end: true })).toBe(false);
    expect(shelfHasMore({ ...base, total: 100 })).toBe(false);
    expect(shelfHasMore({ ...base, total: 101 })).toBe(true);
  });

  it("notes a read the TV refused or didn't answer, and offers Try again until it is read; a missing scope has Back only", () => {
    const home = run(connected, { type: 'lineupOpen', view: HOME });
    expect(lineupStuck(lineupOf(home))).toBe(false);
    const failed = run(home, { type: 'lineupNote', of: { t: 'lists' }, note: 'failed' });
    expect(lineupOf(failed)).toEqual({ view: HOME, shelves: [shelf({ t: 'lists' }, { loading: false }), shelf({ t: 'sources' })], note: 'failed' });
    expect(lineupStuck(lineupOf(failed))).toBe(true);
    // The other shelf's answer keeps the note: the lists are still unread.
    const sources = run(failed, { type: 'lineupAnswer', of: { t: 'sources' }, from: 0, total: 1, rows: [sourceRow(SRC, 'My TV')] });
    expect(lineupOf(sources).note).toBe('failed');
    expect(lineupStuck(lineupOf(sources))).toBe(true);
    expect(reduceRemote(home, { type: 'lineupNote', of: { t: 'groups', src: SRC }, note: 'refused' })).toBe(home);
    // "Try again" opens the view again.
    expect(lineupOf(run(sources, { type: 'lineupOpen', view: HOME }))).toEqual(lineupOf(home));
    const missing = run(connected, { type: 'lineupOpen', view: GROUPS }, { type: 'lineupNote', of: { t: 'groups', src: SRC }, note: 'missing' });
    expect(lineupOf(missing)).toMatchObject({ note: 'missing', shelves: [{ loading: false, answered: false }] });
    expect(lineupStuck(lineupOf(missing))).toBe(false);
    expect(lineupStuck(lineupOf(run(connected, { type: 'lineupOpen', view: GROUPS }, { type: 'lineupNote', of: { t: 'groups', src: SRC }, note: 'refused' })))).toBe(true);
    // A "Show more" that failed keeps the rows and offers more again, which clears the note.
    const paged = run(connected, { type: 'lineupOpen', view: NEWS }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 150, rows: channels(0, 100) }, { type: 'lineupMore', of: NEWS_SCOPE });
    const lost = run(paged, { type: 'lineupNote', of: NEWS_SCOPE, note: 'failed' });
    expect(lineupOf(lost)).toMatchObject({ note: 'failed', shelves: [{ rows: channels(0, 100), loading: false, answered: true }] });
    expect(lineupStuck(lineupOf(lost))).toBe(false);
    expect(shelfHasMore(lineupOf(lost).shelves[0]!)).toBe(true);
    expect(lineupOf(run(lost, { type: 'lineupMore', of: NEWS_SCOPE }))).toMatchObject({ note: null, shelves: [{ loading: true }] });
  });

  it("puts a tap's answer on the panel it came from, until the next", () => {
    const home = run(connected, { type: 'lineupOpen', view: HOME });
    const locked = run(home, { type: 'played', panel: 'lineup', note: 'locked' });
    expect(lineupOf(locked).note).toBe('locked');
    expect(searchOf(locked).note).toBeNull();
    expect(reduceRemote(locked, { type: 'played', panel: 'lineup', note: 'locked' })).toBe(locked);
    expect(lineupOf(run(locked, { type: 'played', panel: 'lineup', note: null })).note).toBeNull();
    const searched = run(home, { type: 'played', panel: 'search', note: 'missing' });
    expect(searchOf(searched).note).toBe('missing');
    expect(lineupOf(searched).note).toBeNull();
  });

  it('takes no lineup event outside the connected view', () => {
    const events: RemoteEvent[] = [
      { type: 'tab', tab: 'lineup' },
      { type: 'lineupOpen', view: HOME },
      { type: 'lineupMore', of: { t: 'lists' } },
      { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 0, rows: [] },
      { type: 'lineupNote', of: { t: 'lists' }, note: 'failed' },
      { type: 'played', panel: 'lineup', note: 'refused' },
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
