import { describe, expect, it } from 'vitest';
import type { PhoneEndReason } from '../src/remote/phone-relay';
import { readRemoteFragment } from '../src/remote/fragment';
import type { RelayRow } from '@lablo/protocol/relay-frames';
import { RELAY_HELPER_NAME_MAX } from '@lablo/protocol/relay-frames';
import type { HelperTvRow, LineupScope, LineupShelf, LineupView, RemoteAdd, RemoteEvent, RemoteHelper, RemoteHit, RemoteLineup, RemotePrefs, RemoteSearch, RemoteState, RemoteView } from '../src/remote/state';
import {
  helperName,
  phoneKind,
  EMPTY_ADD,
  EMPTY_LINEUP,
  EMPTY_PREFS,
  EMPTY_SEARCH,
  END_ACTIONS,
  HOME,
  NO_EDIT,
  actEdit,
  actionsOf,
  backOf,
  blankQuery,
  editBusy,
  formEdit,
  initialRemoteState,
  lineupStuck,
  listsRoom,
  newListEdit,
  newListId,
  pickEdit,
  reduceRemote,
  rereadLast,
  rereadOf,
  sameScope,
  sameTarget,
  scopesOf,
  searchHasMore,
  shelfHasMore,
  targetOf,
} from '../src/remote/state';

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
    expect(start).toEqual({ lang: 'en', tvLang: null, sound: [], helping: null, view: { kind: 'starting' } });
    expect(initialRemoteState('ar')).toEqual({ lang: 'ar', tvLang: null, sound: [], helping: null, view: { kind: 'starting' } });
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
    expect(connected.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    expect(run(waiting, { type: 'taken', sas: '222333' }).view).toEqual({ kind: 'connected', sas: '222333', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
  });

  it('keep a taken session across the link: down while reconnecting, away while the TV’s seat is empty', () => {
    const down = run(connected, { type: 'link', connected: false, tv: false });
    expect(down.view).toEqual({ kind: 'connected', sas: '123456', link: 'down', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    const away = run(down, { type: 'link', connected: true, tv: false });
    expect(away.view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    expect(run(away, { type: 'link', connected: true, tv: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    // A link that is down says down, whatever it said of the TV.
    expect(run(connected, { type: 'link', connected: false, tv: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'down', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
  });

  it("note a key the TV refused until it takes one, across the link's changes (step 78b1)", () => {
    const refused = run(connected, { type: 'keyAnswer', taken: false });
    expect(refused.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: 'key', field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    // A second refusal, or a taken key with no note, changes nothing.
    expect(reduceRemote(refused, { type: 'keyAnswer', taken: false })).toBe(refused);
    expect(reduceRemote(connected, { type: 'keyAnswer', taken: true })).toBe(connected);
    const away = run(refused, { type: 'link', connected: true, tv: false });
    expect(away.view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: 'key', field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    expect(run(away, { type: 'keyAnswer', taken: true }).view).toEqual({ kind: 'connected', sas: '123456', link: 'away', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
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
    expect(search.view).toEqual({ kind: 'connected', sas: '123456', link: 'up', refused: null, field: { f: 3, input: 'text', label: 'Search', max: 40 }, typed: 'ne', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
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
    // A sound button's refusal has its own words (step 96x), and one it takes clears any.
    expect(run(refused, { type: 'soundAnswer', taken: false }).view).toMatchObject({ refused: 'sound' });
    expect(run(refused, { type: 'soundAnswer', taken: true }).view).toMatchObject({ refused: null });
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
      expect(reduceRemote(state, { type: 'lang', lang: 'ar' })).toEqual({ ...state, lang: 'ar' });
    }
  });

  it("keep the TV's language from its hello, two lower-case letters only, across the views and the page's switch (step 78h1)", () => {
    const hello = (lang: string | undefined): RemoteState => run(connecting, { type: 'hello', sas: '123456', lang });
    expect(hello('ar').tvLang).toBe('ar');
    expect(hello('en').tvLang).toBe('en');
    for (const bad of [undefined, '', 'a', 'ara', 'AR', 'a1', 'ar-SA']) expect(hello(bad).tvLang).toBeNull();
    const arabic = run(hello('ar'), { type: 'taken', sas: '123456' });
    expect(arabic.tvLang).toBe('ar');
    expect(run(arabic, { type: 'link', connected: false, tv: false }, { type: 'lang', lang: 'ar' }, { type: 'ended', why: 'bye' }).tvLang).toBe('ar');
    // A later hello's speaks for the TV now; one with none drops it.
    expect(run(arabic, { type: 'hello', sas: '000111', lang: 'en' }).tvLang).toBe('en');
    expect(run(arabic, { type: 'hello', sas: '000111' }).tvLang).toBeNull();
  });

  it("keeps the sound buttons the TV's hello lists, through a lost link, until the next hello (step 96x)", () => {
    const mute = run(connecting, { type: 'hello', sas: '123456', lang: 'en', sound: ['mute'] });
    expect(mute.sound).toEqual(['mute']);
    expect(run(mute, { type: 'taken', sas: '123456' }, { type: 'link', connected: false, tv: false }, { type: 'link', connected: true, tv: true }).sound).toEqual(['mute']);
    // Another TV app on the same room: its own, or none (an older one).
    expect(run(mute, { type: 'hello', sas: '000111', lang: 'en', sound: ['up', 'down', 'mute'] }).sound).toEqual(['up', 'down', 'mute']);
    expect(run(mute, { type: 'hello', sas: '000111', lang: 'en' }).sound).toEqual([]);
    // Outside a join, no hello moves anything.
    expect(reduceRemote(start, { type: 'hello', sas: '123456', lang: 'ar' })).toBe(start);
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
    expect(connected.view).toMatchObject({ tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
    const onSearch = run(connected, { type: 'tab', tab: 'search' });
    expect(onSearch.view).toMatchObject({ tab: 'search' });
    expect(reduceRemote(onSearch, { type: 'tab', tab: 'search' })).toBe(onSearch);
    expect(run(onSearch, { type: 'tab', tab: 'pad' }).view).toMatchObject({ tab: 'pad' });
    const typed = run(onSearch, { type: 'searchInput', query: 'ne' });
    // The link going keeps the tab and what was typed.
    expect(run(typed, { type: 'link', connected: false, tv: false }).view).toMatchObject({ tab: 'search', search: { query: 'ne' } });
    expect(run(typed, { type: 'taken', sas: '654321' }).view).toMatchObject({ tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD });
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
const shelf = (of: LineupScope, rest: Partial<LineupShelf> = {}): LineupShelf => ({ of, rows: [], total: 0, loading: true, answered: false, end: false, redo: null, ...rest });

describe('the lineup tab (step 78e2)', () => {
  it('is a third tab that starts unread at home; switching tabs keeps it, and a new take starts it again', () => {
    expect(EMPTY_LINEUP).toEqual({ view: { t: 'home' }, shelves: [], note: null, edit: NO_EDIT, saved: false });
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
    expect(lineupOf(home)).toEqual({ view: HOME, shelves: [shelf({ t: 'lists' }), shelf({ t: 'sources' })], note: null, edit: NO_EDIT, saved: false });
    const listed = run(home, { type: 'lineupAnswer', of: { t: 'sources' }, from: 0, total: 1, rows: [sourceRow(SRC, 'My TV')] });
    expect(lineupOf(listed).shelves).toEqual([shelf({ t: 'lists' }), shelf({ t: 'sources' }, { rows: [sourceRow(SRC, 'My TV')], total: 1, loading: false, answered: true })]);
    const both = run(listed, { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 0, rows: [] });
    expect(lineupOf(both).shelves[0]).toEqual(shelf({ t: 'lists' }, { loading: false, answered: true, end: true }));
    expect(reduceRemote(both, { type: 'lineupAnswer', of: { t: 'groups', src: SRC }, from: 0, total: 1, rows: [{ t: 'group', src: SRC, name: 'News', count: 3 }] })).toBe(both);
    // A new view replaces the shelves and the note; the old view's answers are dropped.
    const noted = run(both, { type: 'played', panel: 'lineup', note: 'missing' });
    const groups = run(noted, { type: 'lineupOpen', view: GROUPS });
    expect(lineupOf(groups)).toEqual({ view: GROUPS, shelves: [shelf({ t: 'groups', src: SRC })], note: null, edit: NO_EDIT, saved: false });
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
    expect(lineupOf(failed)).toEqual({ view: HOME, shelves: [shelf({ t: 'lists' }, { loading: false }), shelf({ t: 'sources' })], note: 'failed', edit: NO_EDIT, saved: false });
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

type ItemRow = Extract<RelayRow, { t: 'item' }>;
type GroupRow = Extract<RelayRow, { t: 'group' }>;
const GROUPS_SCOPE: LineupScope = { t: 'groups', src: SRC };
const group = (name: string, rest: Partial<GroupRow> = {}): GroupRow => ({ t: 'group', src: SRC, name, count: 3, ...rest });
const item = (rest: Partial<ItemRow> = {}): ItemRow => ({ t: 'item', key: `x:${SRC}:live:7`, kind: 'live', name: 'Lablo One', num: 7, ...rest });
const NEWS_TARGET = { t: 'group', src: SRC, name: 'News' } as const;
/** `row` at `index` of a shelf of rows like it: a group's and a group's channel's actions look at the index and the total alone. */
const at = (row: RelayRow, index: number): RelayRow[] => Array.from({ length: index + 1 }, () => row);
/** A source's three groups on show, answered. */
const groupsShown = run(connected, { type: 'lineupOpen', view: GROUPS }, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 3, rows: [group('News'), group('Kids'), group('Late')] });
/** News's 150 channels of 250 on show, in two pages. */
const newsShown = run(
  connected,
  { type: 'lineupOpen', view: NEWS },
  { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 250, rows: channels(0, 100) },
  { type: 'lineupMore', of: NEWS_SCOPE },
  { type: 'lineupAnswer', of: NEWS_SCOPE, from: 100, total: 250, rows: channels(100, 50) },
);
/** The same channels with new names (a re-read after an edit). */
const renamed = (from: number, count: number): RelayRow[] => channels(from, count).map((row) => ({ ...row, name: `${row.name} new` }));

describe("the lineup's edit controls (step 78f2a)", () => {
  it("opens one row's actions at a time; Edit again or Cancel closes them, and a new view starts with none", () => {
    expect(NO_EDIT).toEqual({ row: null, form: null, saving: false, act: null, note: null, lists: null });
    expect(lineupOf(groupsShown).edit).toBe(NO_EDIT);
    const open = run(groupsShown, { type: 'editRow', row: NEWS_TARGET });
    expect(lineupOf(open).edit).toEqual({ ...NO_EDIT, row: NEWS_TARGET });
    const kids = { t: 'group', src: SRC, name: 'Kids' } as const;
    expect(lineupOf(run(open, { type: 'editRow', row: kids })).edit).toEqual({ ...NO_EDIT, row: kids });
    // Another row's Edit leaves the last row's form, its note and the action used behind.
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const formed = run(newsShown, { type: 'editRow', row: target }, { type: 'editForm', form: { t: 'rename', text: 'X' } }, { type: 'editSent', act: 'rename' }, { type: 'edited', note: 'refused', reread: [] });
    expect(lineupOf(formed).edit).toMatchObject({ form: { t: 'rename', text: 'X' }, act: 'rename', note: 'refused' });
    const other = { t: 'item', key: `x:${SRC}:live:8` } as const;
    expect(lineupOf(run(formed, { type: 'editRow', row: other })).edit).toEqual({ ...NO_EDIT, row: other });
    expect(lineupOf(run(open, { type: 'editRow', row: null })).edit).toEqual(NO_EDIT);
    expect(lineupOf(run(open, { type: 'lineupOpen', view: HOME })).edit).toBe(NO_EDIT);
    // The tab and the link leave them open; a new take starts again.
    expect(lineupOf(run(open, { type: 'tab', tab: 'pad' }, { type: 'tab', tab: 'lineup' })).edit.row).toEqual(NEWS_TARGET);
    expect(lineupOf(run(open, { type: 'taken', sas: '654321' })).edit).toBe(NO_EDIT);
  });

  it('names the row an Edit acts on, and tells rows apart by every field', () => {
    expect(targetOf(group('News'))).toEqual(NEWS_TARGET);
    expect(targetOf(item())).toEqual({ t: 'item', key: `x:${SRC}:live:7` });
    expect(targetOf(sourceRow(SRC, 'My TV'))).toBeNull();
    expect(sameTarget(NEWS_TARGET, { t: 'group', src: SRC, name: 'News' })).toBe(true);
    expect(sameTarget(NEWS_TARGET, { t: 'group', src: SRC, name: 'Kids' })).toBe(false);
    expect(sameTarget(NEWS_TARGET, { t: 'group', src: 'src2', name: 'News' })).toBe(false);
    expect(sameTarget(NEWS_TARGET, { t: 'item', key: 'x:src1:live:1' })).toBe(false);
    expect(sameTarget({ t: 'item', key: 'x:src1:live:1' }, { t: 'item', key: 'x:src1:live:1' })).toBe(true);
    expect(sameTarget({ t: 'item', key: 'x:src1:live:1' }, { t: 'item', key: 'x:src1:live:2' })).toBe(false);
    expect(sameTarget({ t: 'item', key: 'x:src1:live:1' }, NEWS_TARGET)).toBe(false);
  });

  it("offers a group's actions in its source's groups: hide or show, up but on the first, down but on the last of the total", () => {
    expect(actionsOf(GROUPS, at(group('News'), 0), 0, 3)).toEqual(['hide', 'down']);
    expect(actionsOf(GROUPS, at(group('Kids'), 1), 1, 3)).toEqual(['hide', 'up', 'down']);
    expect(actionsOf(GROUPS, at(group('Late'), 2), 2, 3)).toEqual(['hide', 'up']);
    expect(actionsOf(GROUPS, at(group('Late', { hidden: true, locked: true }), 2), 2, 4)).toEqual(['show', 'up', 'down']);
    expect(actionsOf(GROUPS, at(group('Only'), 0), 0, 1)).toEqual(['hide']);
  });

  it("offers a group's channel's actions: add to a list (78f2b), rename, number, hide or show, and undo when edited or hidden but not locked", () => {
    expect(actionsOf(NEWS, at(item(), 0), 0, 1)).toEqual(['pick', 'rename', 'number', 'hide']);
    expect(actionsOf(NEWS, at(item({ hidden: true }), 0), 0, 1)).toEqual(['pick', 'rename', 'number', 'show', 'reset']);
    expect(actionsOf(NEWS, at(item({ edited: true }), 0), 0, 1)).toEqual(['pick', 'rename', 'number', 'hide', 'reset']);
    expect(actionsOf(NEWS, at(item({ edited: true, locked: true }), 0), 0, 1)).toEqual(['pick', 'rename', 'number', 'hide']);
    expect(actionsOf(NEWS, at(item({ hidden: true, locked: true }), 0), 0, 1)).toEqual(['pick', 'rename', 'number', 'show']);
    // A favourite isn't a change of the channel's.
    expect(actionsOf(NEWS, at(item({ fav: true }), 0), 0, 1)).toEqual(['pick', 'rename', 'number', 'hide']);
  });

  it('offers nothing on a source, nor a row in a view it isn’t in, nor past the rows', () => {
    expect(actionsOf(HOME, [sourceRow(SRC, 'My TV')], 0, 1)).toEqual([]);
    expect(actionsOf(NEWS, at(group('News'), 0), 0, 1)).toEqual([]);
    expect(actionsOf(GROUPS, at(item(), 0), 0, 1)).toEqual([]);
    expect(actionsOf(GROUPS, [{ t: 'list', id: 'l1', name: null, count: 2 }], 0, 1)).toEqual([]);
    expect(actionsOf(GROUPS, at(group('News'), 0), 1, 2)).toEqual([]);
    expect(actEdit(GROUPS, at(group('News'), 0), 1, 'hide')).toBeNull();
    expect(actEdit(HOME, [sourceRow(SRC, 'My TV')], 0, 'hide')).toBeNull();
  });

  it("makes each action's edit: a group's hide, show and moves to the neighbour's place, a channel's hide, show and undo", () => {
    const news = group('News');
    expect(actEdit(GROUPS, at(news, 1), 1, 'hide')).toEqual({ kind: 'group', change: { op: 'hide', group: { src: SRC, name: 'News' } } });
    expect(actEdit(GROUPS, at(news, 1), 1, 'show')).toEqual({ kind: 'group', change: { op: 'show', group: { src: SRC, name: 'News' } } });
    expect(actEdit(GROUPS, at(news, 1), 1, 'up')).toEqual({ kind: 'group', change: { op: 'move', group: { src: SRC, name: 'News' }, to: 0 } });
    expect(actEdit(GROUPS, at(news, 1), 1, 'down')).toEqual({ kind: 'group', change: { op: 'move', group: { src: SRC, name: 'News' }, to: 2 } });
    const key = `x:${SRC}:live:7`;
    expect(actEdit(NEWS, at(item(), 0), 0, 'hide')).toEqual({ kind: 'channel', change: { op: 'hide', key } });
    expect(actEdit(NEWS, at(item(), 0), 0, 'show')).toEqual({ kind: 'channel', change: { op: 'show', key } });
    expect(actEdit(NEWS, at(item(), 0), 0, 'reset')).toEqual({ kind: 'channel', change: { op: 'reset', key } });
    // A form's action, or one a row doesn't have, makes none here.
    expect(actEdit(NEWS, at(item(), 0), 0, 'rename')).toBeNull();
    expect(actEdit(NEWS, at(item(), 0), 0, 'up')).toBeNull();
    expect(actEdit(GROUPS, at(news, 0), 0, 'reset')).toBeNull();
  });

  it("makes a rename's edit: the name trimmed, empty as the provider's; nothing for the name on show, or empty with no change of the user's", () => {
    const key = `x:${SRC}:live:7`;
    const rename = (text: string, row = item()) => formEdit(row, { t: 'rename', text, bad: false });
    expect(rename('  Lablo Two ')).toEqual({ kind: 'channel', change: { op: 'rename', key, name: 'Lablo Two' } });
    expect(rename('لابلو ٢')).toEqual({ kind: 'channel', change: { op: 'rename', key, name: 'لابلو ٢' } });
    expect(rename('Lablo One')).toBeNull();
    expect(rename(' Lablo One ')).toBeNull();
    expect(rename('')).toBeNull();
    expect(rename('   ')).toBeNull();
    expect(rename('', item({ edited: true }))).toEqual({ kind: 'channel', change: { op: 'rename', key, name: null } });
    expect(rename(' ', item({ edited: true, hidden: true }))).toEqual({ kind: 'channel', change: { op: 'rename', key, name: null } });
    // Hidden alone isn't a name of the user's.
    expect(rename('', item({ hidden: true }))).toBeNull();
  });

  it("makes a number's edit: digits (Arabic ones too), 1 to 9999; empty as its own; nothing for the number on show; else not a number", () => {
    const key = `x:${SRC}:live:7`;
    const number = (text: string, row = item()) => formEdit(row, { t: 'number', text, bad: false });
    expect(number('12')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 12 } });
    expect(number(' 0042 ')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 42 } });
    expect(number('9999')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 9999 } });
    expect(number('1')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 1 } });
    // Arabic-Indic and Eastern Arabic-Indic digits, as an Arabic phone keyboard types them.
    expect(number('١٢٣')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 123 } });
    expect(number('۴۵')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 45 } });
    expect(number('٩٩٩٩')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 9999 } });
    expect(number('۰۹')).toEqual({ kind: 'channel', change: { op: 'number', key, number: 9 } });
    for (const bad of ['0', '00', '10000', '1.5', '-3', '+3', '1 2', 'abc', '7a', '٠', '١٠٠٠٠']) expect(number(bad), bad).toBe('bad');
    expect(number('7')).toBeNull();
    expect(number('007')).toBeNull();
    expect(number('')).toBeNull();
    expect(number('', item({ edited: true }))).toEqual({ kind: 'channel', change: { op: 'number', key, number: null } });
    expect(number('7', item({ num: undefined }))).toEqual({ kind: 'channel', change: { op: 'number', key, number: 7 } });
    // A form on a group makes nothing.
    expect(formEdit(group('News'), { t: 'number', text: '3', bad: false })).toBeNull();
  });

  it("keeps a form's text and says when its number isn't one; Cancel goes back to the actions", () => {
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const open = run(newsShown, { type: 'editRow', row: target });
    const form = run(open, { type: 'editForm', form: { t: 'number', text: '7' } });
    expect(lineupOf(form).edit).toEqual({ ...NO_EDIT, row: target, form: { t: 'number', text: '7', bad: false }, act: 'number' });
    const typed = run(form, { type: 'editInput', text: '7x' });
    expect(lineupOf(typed).edit.form).toEqual({ t: 'number', text: '7x', bad: false });
    const bad = run(typed, { type: 'editBad' });
    expect(lineupOf(bad).edit.form).toEqual({ t: 'number', text: '7x', bad: true });
    expect(lineupOf(run(bad, { type: 'editInput', text: '7' })).edit.form).toEqual({ t: 'number', text: '7', bad: false });
    expect(lineupOf(run(bad, { type: 'editForm', form: null })).edit).toEqual({ ...NO_EDIT, row: target, act: 'number' });
    // No form without a row's actions, no typing or error without a form.
    expect(reduceRemote(newsShown, { type: 'editForm', form: { t: 'rename', text: 'C 0' } })).toBe(newsShown);
    expect(reduceRemote(open, { type: 'editInput', text: 'x' })).toBe(open);
    expect(reduceRemote(open, { type: 'editBad' })).toBe(open);
  });

  it("records the action a form opened from, and keeps it when Cancel goes back to the actions, for the focus (step 78h1)", () => {
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const open = run(newsShown, { type: 'editRow', row: target });
    const acts = { rename: 'rename', number: 'number', pick: 'pick', name: 'rename', delete: 'delete' } as const;
    for (const [form, act] of Object.entries(acts) as [keyof typeof acts, (typeof acts)[keyof typeof acts]][]) {
      const formed = run(open, { type: 'editForm', form: { t: form, text: '' } });
      expect(lineupOf(formed).edit.act).toBe(act);
      expect(lineupOf(run(formed, { type: 'editForm', form: null })).edit).toEqual({ ...NO_EDIT, row: target, act });
    }
    // The picker's "New list" keeps the picker's action: its Cancel goes back to "Add to a list".
    const naming = run(open, { type: 'editForm', form: { t: 'pick', text: '' } }, { type: 'editForm', form: { t: 'new', text: '' } });
    expect(lineupOf(naming).edit.act).toBe('pick');
    expect(lineupOf(run(naming, { type: 'editForm', form: null })).edit).toEqual({ ...NO_EDIT, row: target, act: 'pick' });
    // A new list's form opened first keeps none.
    expect(lineupOf(run(open, { type: 'editForm', form: { t: 'new', text: '' } })).edit.act).toBeNull();
    // A row's actions opened again start with none.
    expect(lineupOf(run(open, { type: 'editForm', form: { t: 'number', text: '' } }, { type: 'editRow', row: target })).edit).toEqual({ ...NO_EDIT, row: target });
  });

  it('says an edit went through until the next is sent or another view opens (step 78h1)', () => {
    expect(lineupOf(groupsShown).saved).toBe(false);
    const sent = run(groupsShown, { type: 'editRow', row: NEWS_TARGET }, { type: 'editSent', act: 'hide' });
    expect(lineupOf(sent).saved).toBe(false);
    const done = run(sent, { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] });
    expect(lineupOf(done).saved).toBe(true);
    // The re-read and the actions opened again keep it; the next edit sent clears it, and its own answer says it again.
    const read = run(done, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 3, rows: [group('News', { hidden: true }), group('Kids'), group('Late')] });
    expect(lineupOf(read).saved).toBe(true);
    const again = run(read, { type: 'editRow', row: NEWS_TARGET });
    expect(lineupOf(again).saved).toBe(true);
    const next = run(again, { type: 'editSent', act: 'show' });
    expect(lineupOf(next).saved).toBe(false);
    expect(lineupOf(run(next, { type: 'edited', note: null, reread: [] })).saved).toBe(true);
    // A move says it too; a refusal doesn't, nor an answer with nothing on its way.
    expect(lineupOf(run(read, { type: 'editRow', row: NEWS_TARGET }, { type: 'editSent', act: 'down' }, { type: 'edited', note: null, reread: [] })).saved).toBe(true);
    for (const note of ['refused', 'missing', 'locked', 'failed'] as const) expect(lineupOf(run(next, { type: 'edited', note, reread: [] })).saved).toBe(false);
    expect(lineupOf(run(groupsShown, { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] })).saved).toBe(false);
    // Another view starts without it.
    expect(lineupOf(run(done, { type: 'lineupOpen', view: HOME })).saved).toBe(false);
  });

  it('sends one edit at a time: busy from the send until the answer, nothing else moves the actions meanwhile', () => {
    const open = run(groupsShown, { type: 'editRow', row: NEWS_TARGET });
    expect(editBusy(lineupOf(open))).toBe(false);
    expect(reduceRemote(groupsShown, { type: 'editSent', act: 'hide' })).toBe(groupsShown);
    const sent = run(open, { type: 'editSent', act: 'hide' });
    expect(lineupOf(sent).edit).toEqual({ ...NO_EDIT, row: NEWS_TARGET, saving: true, act: 'hide' });
    expect(editBusy(lineupOf(sent))).toBe(true);
    for (const event of [
      { type: 'editRow', row: null },
      { type: 'editRow', row: { t: 'group', src: SRC, name: 'Kids' } },
      { type: 'editForm', form: { t: 'rename', text: '' } },
      { type: 'editSent', act: 'down' },
    ] as RemoteEvent[]) {
      expect(reduceRemote(sent, event)).toBe(sent);
    }
    // An answer with nothing on its way changes nothing.
    expect(reduceRemote(open, { type: 'edited', note: 'refused', reread: [] })).toBe(open);
  });

  it('reads the view on show again for an edit answered after the person opened it, its actions left closed and a note dropped', () => {
    // Sent from News's channels; Back to the source's groups (a new view: nothing on its way there) before the TV answered.
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const away = run(newsShown, { type: 'editRow', row: target }, { type: 'editSent', act: 'hide' }, { type: 'lineupOpen', view: GROUPS });
    const back = run(away, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 3, rows: [group('News'), group('Kids'), group('Late')] });
    expect(lineupOf(back).edit).toBe(NO_EDIT);
    const done = run(back, { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] });
    expect(lineupOf(done).edit).toBe(NO_EDIT);
    expect(lineupOf(done).shelves).toEqual([shelf(GROUPS_SCOPE, { rows: lineupOf(back).shelves[0]!.rows, total: 3, loading: true, answered: true, redo: { upto: 3, at: 0 } })]);
    expect(editBusy(lineupOf(done))).toBe(true);
    const rows = [group('Kids'), group('News'), group('Late')];
    expect(lineupOf(run(done, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 3, rows })).shelves).toEqual([shelf(GROUPS_SCOPE, { rows, total: 3, loading: false, answered: true })]);
    // Not made: no actions are open to take the note.
    expect(reduceRemote(back, { type: 'edited', note: 'refused', reread: [] })).toBe(back);
  });

  it('closes the actions once an edit went through, and reads the view again, busy until the re-read ends', () => {
    const sent = run(groupsShown, { type: 'editRow', row: NEWS_TARGET }, { type: 'editSent', act: 'hide' });
    const done = run(sent, { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] });
    expect(lineupOf(done).edit).toEqual(NO_EDIT);
    expect(lineupOf(done).shelves).toEqual([shelf(GROUPS_SCOPE, { rows: lineupOf(groupsShown).shelves[0]!.rows, total: 3, loading: true, answered: true, redo: { upto: 3, at: 0 } })]);
    expect(editBusy(lineupOf(done))).toBe(true);
    expect(reduceRemote(done, { type: 'editRow', row: NEWS_TARGET })).toBe(done);
    expect(reduceRemote(done, { type: 'lineupMore', of: GROUPS_SCOPE })).toBe(done);
    const rows = [group('News', { hidden: true }), group('Kids'), group('Late')];
    const read = run(done, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 3, rows });
    expect(lineupOf(read).shelves).toEqual([shelf(GROUPS_SCOPE, { rows, total: 3, loading: false, answered: true })]);
    expect(editBusy(lineupOf(read))).toBe(false);
  });

  it("keeps a move's actions open on the moved row once it went through", () => {
    const sent = run(groupsShown, { type: 'editRow', row: NEWS_TARGET }, { type: 'editSent', act: 'down' });
    expect(lineupOf(run(sent, { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] })).edit).toEqual({ ...NO_EDIT, row: NEWS_TARGET, act: 'down' });
    const up = run(groupsShown, { type: 'editRow', row: NEWS_TARGET }, { type: 'editSent', act: 'up' });
    expect(lineupOf(run(up, { type: 'edited', note: null, reread: [] })).edit).toEqual({ ...NO_EDIT, row: NEWS_TARGET, act: 'up' });
    // A form's edit closes them.
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const renamedOne = run(newsShown, { type: 'editRow', row: target }, { type: 'editForm', form: { t: 'rename', text: 'X' } }, { type: 'editSent', act: 'rename' });
    expect(lineupOf(run(renamedOne, { type: 'edited', note: null, reread: [] })).edit).toEqual(NO_EDIT);
  });

  it("notes an edit the TV didn't make, keeping the actions and the form, until the actions close or another form opens", () => {
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const sent = run(newsShown, { type: 'editRow', row: target }, { type: 'editForm', form: { t: 'rename', text: 'X' } }, { type: 'editSent', act: 'rename' });
    for (const note of ['refused', 'missing', 'locked', 'failed'] as const) {
      const noted = run(sent, { type: 'edited', note, reread: [] });
      expect(lineupOf(noted).edit).toEqual({ row: target, form: { t: 'rename', text: 'X', bad: false }, saving: false, act: 'rename', note, lists: null });
      expect(lineupOf(noted).shelves).toEqual(lineupOf(newsShown).shelves);
      expect(lineupOf(noted).note).toBeNull();
    }
    const noted = run(sent, { type: 'edited', note: 'refused', reread: [] });
    expect(lineupOf(run(noted, { type: 'editForm', form: null })).edit.note).toBeNull();
    expect(lineupOf(run(noted, { type: 'editForm', form: { t: 'number', text: '7' } })).edit.note).toBeNull();
    expect(lineupOf(run(noted, { type: 'editRow', row: null })).edit).toEqual(NO_EDIT);
    // Typing keeps it until the next send.
    expect(lineupOf(run(noted, { type: 'editInput', text: 'Y' })).edit.note).toBe('refused');
    expect(lineupOf(run(noted, { type: 'editSent', act: 'rename' })).edit).toMatchObject({ saving: true, note: null });
  });

  it('reads a shelf again in place, a page at a time, up to the rows it showed: each page replaces its own rows and keeps the rest', () => {
    const target = { t: 'item', key: `x:${SRC}:live:120` } as const;
    const sent = run(newsShown, { type: 'editRow', row: target }, { type: 'editSent', act: 'hide' });
    const asked = run(sent, { type: 'edited', note: null, reread: [{ of: NEWS_SCOPE, upto: 150 }] });
    expect(lineupOf(asked).shelves[0]).toMatchObject({ rows: channels(0, 150), loading: true, redo: { upto: 150, at: 0 } });
    const first = run(asked, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 250, rows: renamed(0, 100) });
    expect(lineupOf(first).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: [...renamed(0, 100), ...channels(100, 50)], total: 250, loading: true, answered: true, redo: { upto: 150, at: 100 } }));
    expect(editBusy(lineupOf(first))).toBe(true);
    // A page out of turn is dropped.
    expect(reduceRemote(first, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 250, rows: renamed(0, 100) })).toBe(first);
    expect(reduceRemote(first, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 150, total: 250, rows: renamed(150, 100) })).toBe(first);
    // The page past the rows shown is the last: the shelf holds what it gives, and more is offered again.
    const last = run(first, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 100, total: 250, rows: renamed(100, 100) });
    expect(lineupOf(last).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: renamed(0, 200), total: 250, loading: false, answered: true }));
    expect(shelfHasMore(lineupOf(last).shelves[0]!)).toBe(true);
    expect(editBusy(lineupOf(last))).toBe(false);
  });

  it('ends a re-read at the TV’s total (the shelf shorter now) and at an empty page', () => {
    const asked = run(newsShown, { type: 'editRow', row: { t: 'item', key: `x:${SRC}:live:1` } }, { type: 'editSent', act: 'hide' }, { type: 'edited', note: null, reread: [{ of: NEWS_SCOPE, upto: 150 }] });
    const shorter = run(asked, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 120, rows: renamed(0, 100) }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 100, total: 120, rows: renamed(100, 20) });
    expect(lineupOf(shorter).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: renamed(0, 120), total: 120, loading: false, answered: true }));
    const empty = run(asked, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 250, rows: renamed(0, 100) }, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 100, total: 250, rows: [] });
    expect(lineupOf(empty).shelves[0]).toEqual(shelf(NEWS_SCOPE, { rows: renamed(0, 100), total: 250, loading: false, answered: true, end: true }));
    // One page at the total: done at once.
    const one = run(groupsShown, { type: 'editRow', row: NEWS_TARGET }, { type: 'editSent', act: 'hide' }, { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] });
    const two = [group('News'), group('Kids')];
    expect(lineupOf(run(one, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 2, rows: two })).shelves[0]).toEqual(shelf(GROUPS_SCOPE, { rows: two, total: 2, loading: false, answered: true }));
  });

  it('ends a re-read whose page failed, keeping the rows as they are, with the note above them', () => {
    const asked = run(newsShown, { type: 'editRow', row: { t: 'item', key: `x:${SRC}:live:1` } }, { type: 'editSent', act: 'hide' }, { type: 'edited', note: null, reread: [{ of: NEWS_SCOPE, upto: 150 }] });
    const first = run(asked, { type: 'lineupAnswer', of: NEWS_SCOPE, from: 0, total: 250, rows: renamed(0, 100) });
    const failed = run(first, { type: 'lineupNote', of: NEWS_SCOPE, note: 'failed' });
    expect(lineupOf(failed)).toMatchObject({ note: 'failed', shelves: [shelf(NEWS_SCOPE, { rows: [...renamed(0, 100), ...channels(100, 50)], total: 250, loading: false, answered: true })] });
    expect(editBusy(lineupOf(failed))).toBe(false);
  });

  it('reads again only the shelves of the plan that are on show and answered; a new view drops the re-read', () => {
    const home = run(
      connected,
      { type: 'lineupOpen', view: HOME },
      { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 1, rows: [{ t: 'list', id: 'l1', name: null, count: 2 }] },
    );
    const target = { t: 'list', id: 'l1' } as const;
    const sent = run(home, { type: 'editRow', row: target }, { type: 'editSent', act: 'delete' });
    const done = run(sent, {
      type: 'edited',
      note: null,
      reread: [
        { of: { t: 'lists' }, upto: 1 },
        { of: { t: 'sources' }, upto: 0 },
        { of: GROUPS_SCOPE, upto: 4 },
      ],
    });
    expect(lineupOf(done).shelves.map((s) => s.redo)).toEqual([{ upto: 1, at: 0 }, null]);
    expect(lineupOf(run(done, { type: 'lineupOpen', view: GROUPS })).shelves).toEqual([shelf(GROUPS_SCOPE)]);
    // A shelf not in the plan isn't read again, and an answer for it is an ordinary one.
    const planned = run(sent, { type: 'edited', note: null, reread: [{ of: { t: 'sources' }, upto: 0 }] });
    expect(lineupOf(planned).shelves.map((s) => s.redo)).toEqual([null, null]);
    expect(editBusy(lineupOf(planned))).toBe(false);
  });

  it('plans a re-read of each answered shelf of the view, up to its rows', () => {
    const home = run(
      connected,
      { type: 'lineupOpen', view: HOME },
      { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 1, rows: [{ t: 'list', id: 'l1', name: null, count: 2 }] },
    );
    expect(rereadOf(lineupOf(home))).toEqual([{ of: { t: 'lists' }, upto: 1 }]);
    expect(rereadOf(lineupOf(newsShown))).toEqual([{ of: NEWS_SCOPE, upto: 150 }]);
    const empty = run(connected, { type: 'lineupOpen', view: GROUPS }, { type: 'lineupAnswer', of: GROUPS_SCOPE, from: 0, total: 0, rows: [] });
    expect(rereadOf(lineupOf(empty))).toEqual([{ of: GROUPS_SCOPE, upto: 0 }]);
    expect(rereadOf(EMPTY_LINEUP)).toEqual([]);
  });

  it("ends a re-read's pages at an empty page, at the rows it showed, or at the TV's total", () => {
    expect(rereadLast(0, 100, 150, 250)).toBe(false);
    expect(rereadLast(100, 100, 150, 250)).toBe(true);
    expect(rereadLast(100, 49, 150, 250)).toBe(false);
    expect(rereadLast(100, 50, 150, 250)).toBe(true);
    expect(rereadLast(100, 0, 150, 250)).toBe(true);
    expect(rereadLast(0, 100, 150, 100)).toBe(true);
    expect(rereadLast(0, 99, 150, 100)).toBe(false);
    expect(rereadLast(0, 3, 0, 3)).toBe(true);
  });

  it('takes no edit event outside the connected view', () => {
    const events: RemoteEvent[] = [
      { type: 'editRow', row: NEWS_TARGET },
      { type: 'editForm', form: { t: 'rename', text: '' } },
      { type: 'editInput', text: 'x' },
      { type: 'editBad' },
      { type: 'editSent', act: 'hide' },
      { type: 'edited', note: null, reread: [{ of: GROUPS_SCOPE, upto: 3 }] },
      { type: 'editLists', rows: [], note: null },
    ];
    for (const state of [start, connecting, waiting, pairing, ended('bye')]) for (const event of events) expect(reduceRemote(state, event)).toBe(state);
  });
});

type ListRow = Extract<RelayRow, { t: 'list' }>;
const list = (id: string, name: string | null, count = 2): ListRow => ({ t: 'list', id, name, count });
const LISTS: RelayRow[] = [list('l1', null), list('l2', 'Weekend', 1), list('l3', 'Empty', 0)];
const WEEKEND: LineupView = { t: 'list', id: 'l2', name: 'Weekend' };
const L2 = { t: 'list', id: 'l2' } as const;
/** A list's channels as the TV sends them: `num` is the place in the list's keys + 1 (a key no source has now leaves a gap), the last a channel with none. */
const listed = (): RelayRow[] => [item({ key: 'k1', num: 1 }), item({ key: 'k2', num: 3 }), item({ key: 'k3', num: 4 }), item({ key: 'k4', num: undefined })];
/** Home with its lists answered (and the sources not yet). */
const homeShown = run(connected, { type: 'lineupOpen', view: HOME }, { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 3, rows: LISTS });
const NOW = 1_764_720_000_000;

describe("the favourites lists' edit controls (step 78f2b)", () => {
  it("names a list by its id and home's New list as itself", () => {
    expect(targetOf(list('l1', null, 0))).toEqual({ t: 'list', id: 'l1' });
    expect(targetOf(list('l2', 'Weekend'))).toEqual(L2);
    expect(sameTarget(L2, { t: 'list', id: 'l2' })).toBe(true);
    expect(sameTarget(L2, { t: 'list', id: 'l1' })).toBe(false);
    expect(sameTarget(L2, { t: 'new' })).toBe(false);
    expect(sameTarget(L2, { t: 'item', key: 'l2' })).toBe(false);
    expect(sameTarget({ t: 'new' }, { t: 'new' })).toBe(true);
    expect(sameTarget({ t: 'new' }, L2)).toBe(false);
    expect(sameTarget({ t: 'item', key: 'l2' }, L2)).toBe(false);
    expect(sameTarget(NEWS_TARGET, L2)).toBe(false);
  });

  it("offers a list's actions at home: rename, up but on the first, down but on the last of the total, delete", () => {
    expect(actionsOf(HOME, LISTS, 0, 3)).toEqual(['rename', 'down', 'delete']);
    expect(actionsOf(HOME, LISTS, 1, 3)).toEqual(['rename', 'up', 'down', 'delete']);
    expect(actionsOf(HOME, LISTS, 2, 3)).toEqual(['rename', 'up', 'delete']);
    expect(actionsOf(HOME, LISTS, 2, 4)).toEqual(['rename', 'up', 'down', 'delete']);
    expect(actionsOf(HOME, [list('l1', null)], 0, 1)).toEqual(['rename', 'delete']);
    // A list's channel isn't a list.
    expect(actionsOf(HOME, listed(), 0, 4)).toEqual([]);
  });

  it("offers a list's channel's actions: up but on the first, down while the next row is on show, remove", () => {
    const rows = listed();
    expect(actionsOf(WEEKEND, rows, 0, 4)).toEqual(['down', 'remove']);
    expect(actionsOf(WEEKEND, rows, 1, 4)).toEqual(['up', 'down', 'remove']);
    expect(actionsOf(WEEKEND, rows, 3, 4)).toEqual(['up', 'remove']);
    // The next page not read yet: its first row's place is unknown.
    expect(actionsOf(WEEKEND, rows, 3, 9)).toEqual(['up', 'remove']);
    expect(actionsOf(WEEKEND, [item()], 0, 1)).toEqual(['remove']);
    // A list in a list's view, a group's channel's actions.
    expect(actionsOf(WEEKEND, LISTS, 0, 3)).toEqual([]);
    expect(actionsOf(NEWS, rows, 1, 4)).toEqual(['pick', 'rename', 'number', 'hide']);
  });

  it("makes a list's edits: a move to its neighbour's place, delete; none for the rest", () => {
    expect(actEdit(HOME, LISTS, 1, 'up')).toEqual({ kind: 'favourite', change: { op: 'moveList', list: 'l2', to: 0 } });
    expect(actEdit(HOME, LISTS, 1, 'down')).toEqual({ kind: 'favourite', change: { op: 'moveList', list: 'l2', to: 2 } });
    expect(actEdit(HOME, LISTS, 0, 'down')).toEqual({ kind: 'favourite', change: { op: 'moveList', list: 'l1', to: 1 } });
    expect(actEdit(HOME, LISTS, 2, 'delete')).toEqual({ kind: 'favourite', change: { op: 'removeList', list: 'l3' } });
    for (const act of ['rename', 'remove', 'hide', 'show', 'reset', 'pick', 'add', 'new'] as const) expect(actEdit(HOME, LISTS, 1, act), act).toBeNull();
  });

  it("makes a list's channel's edits: remove from the view's list, a move to its neighbour's place in the list's keys", () => {
    const rows = listed();
    expect(actEdit(WEEKEND, rows, 1, 'remove')).toEqual({ kind: 'favourite', change: { op: 'remove', list: 'l2', key: 'k2' } });
    expect(actEdit(WEEKEND, rows, 1, 'up')).toEqual({ kind: 'favourite', change: { op: 'move', list: 'l2', key: 'k2', to: 0 } });
    expect(actEdit(WEEKEND, rows, 1, 'down')).toEqual({ kind: 'favourite', change: { op: 'move', list: 'l2', key: 'k2', to: 3 } });
    expect(actEdit(WEEKEND, rows, 2, 'up')).toEqual({ kind: 'favourite', change: { op: 'move', list: 'l2', key: 'k3', to: 2 } });
    // No neighbour, or one without a place: none.
    expect(actEdit(WEEKEND, rows, 0, 'up')).toBeNull();
    expect(actEdit(WEEKEND, rows, 3, 'down')).toBeNull();
    expect(actEdit(WEEKEND, rows, 2, 'down')).toBeNull();
    expect(actEdit(WEEKEND, [item({ key: 'k1', num: 1 }), sourceRow(SRC, 'My TV')], 0, 'down')).toBeNull();
    // A list's channel isn't hidden, renamed or reset from its list; a group's channel isn't removed from one.
    for (const act of ['hide', 'show', 'reset', 'rename', 'number', 'pick', 'delete'] as const) expect(actEdit(WEEKEND, rows, 1, act), act).toBeNull();
    expect(actEdit(NEWS, rows, 1, 'remove')).toBeNull();
    expect(actEdit(NEWS, rows, 1, 'up')).toBeNull();
  });

  it("makes the picker's add for a channel alone; a new list only while there are fewer than 20", () => {
    expect(pickEdit(item(), 'l2')).toEqual({ kind: 'favourite', change: { op: 'add', list: 'l2', key: `x:${SRC}:live:7` } });
    expect(pickEdit(group('News'), 'l2')).toBeNull();
    expect(pickEdit(list('l1', null), 'l2')).toBeNull();
    expect(listsRoom(0)).toBe(true);
    expect(listsRoom(19)).toBe(true);
    expect(listsRoom(20)).toBe(false);
    expect(listsRoom(21)).toBe(false);
  });

  it('makes a new list’s id as the TV does: l and the clock in base 36, a count while a list on show has it', () => {
    const id = `l${NOW.toString(36)}`;
    expect(newListId([], NOW)).toBe(id);
    expect(newListId(LISTS, NOW)).toBe(id);
    expect(newListId([...LISTS, list(id, null)], NOW)).toBe(`${id}-1`);
    expect(newListId([list(id, null), list(`${id}-1`, 'A'), list(`${id}-2`, 'B')], NOW)).toBe(`${id}-3`);
    // Another kind of row with the id isn't a list.
    expect(newListId([{ t: 'source', src: id, name: 'X' }, item({ key: id })], NOW)).toBe(id);
    expect(id.length).toBeLessThanOrEqual(32);
  });

  it("makes a new list's edit: the name trimmed, empty as Favourites, with the channel it starts with or none", () => {
    const id = `l${NOW.toString(36)}`;
    expect(newListEdit(LISTS, '  Sport ', null, NOW)).toStrictEqual({ kind: 'favourite', change: { op: 'newList', id, name: 'Sport' } });
    expect(newListEdit(LISTS, '', null, NOW)).toStrictEqual({ kind: 'favourite', change: { op: 'newList', id, name: null } });
    expect(newListEdit(LISTS, '   ', 'k1', NOW)).toStrictEqual({ kind: 'favourite', change: { op: 'newList', id, name: null, key: 'k1' } });
    expect(newListEdit([list(id, null)], 'رياضة', 'k1', NOW)).toStrictEqual({ kind: 'favourite', change: { op: 'newList', id: `${id}-1`, name: 'رياضة', key: 'k1' } });
  });

  it("makes a list's rename: the name trimmed, empty as Favourites; nothing for the name on show", () => {
    const name = (text: string, row: RelayRow = list('l2', 'Weekend')) => formEdit(row, { t: 'name', text, bad: false });
    expect(name(' Sport ')).toEqual({ kind: 'favourite', change: { op: 'rename', list: 'l2', name: 'Sport' } });
    expect(name('')).toEqual({ kind: 'favourite', change: { op: 'rename', list: 'l2', name: null } });
    expect(name('  ')).toEqual({ kind: 'favourite', change: { op: 'rename', list: 'l2', name: null } });
    expect(name('Weekend')).toBeNull();
    expect(name(' Weekend ')).toBeNull();
    // The default list: empty is its name; a typed one is the user's, even "Favourites".
    expect(name('', list('l1', null))).toBeNull();
    expect(name('Favourites', list('l1', null))).toEqual({ kind: 'favourite', change: { op: 'rename', list: 'l1', name: 'Favourites' } });
    // A channel's forms on a list, a list's on a channel: nothing.
    expect(formEdit(list('l2', 'Weekend'), { t: 'rename', text: 'Sport', bad: false })).toBeNull();
    expect(formEdit(list('l2', 'Weekend'), { t: 'new', text: 'Sport', bad: false })).toBeNull();
    expect(formEdit(item(), { t: 'name', text: 'Sport', bad: false })).toBeNull();
    expect(formEdit(item(), { t: 'pick', text: '', bad: false })).toBeNull();
  });

  it("keeps the picker's lists while it is open, read afresh each time it opens; a note when they don't come", () => {
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const picking = run(newsShown, { type: 'editRow', row: target }, { type: 'editForm', form: { t: 'pick', text: '' } });
    expect(lineupOf(picking).edit).toEqual({ ...NO_EDIT, row: target, form: { t: 'pick', text: '', bad: false }, act: 'pick' });
    // Only the lists of the rows are kept.
    const read = run(picking, { type: 'editLists', rows: [...LISTS, sourceRow(SRC, 'My TV')], note: null });
    expect(lineupOf(read).edit).toEqual({ ...NO_EDIT, row: target, form: { t: 'pick', text: '', bad: false }, act: 'pick', lists: LISTS });
    expect(lineupOf(read).shelves).toBe(lineupOf(newsShown).shelves);
    expect(lineupOf(run(picking, { type: 'editLists', rows: [], note: null })).edit.lists).toEqual([]);
    for (const note of ['refused', 'failed', 'missing'] as const) {
      expect(lineupOf(run(picking, { type: 'editLists', rows: null, note })).edit).toEqual({ ...NO_EDIT, row: target, form: { t: 'pick', text: '', bad: false }, act: 'pick', note });
    }
    // The picker's New list keeps the lists, for its id; Cancel goes back to the actions; opened again, it reads them again.
    const naming = run(read, { type: 'editForm', form: { t: 'new', text: '' } });
    expect(lineupOf(naming).edit).toEqual({ ...NO_EDIT, row: target, form: { t: 'new', text: '', bad: false }, act: 'pick', lists: LISTS });
    expect(lineupOf(run(read, { type: 'editForm', form: null })).edit.form).toBeNull();
    expect(lineupOf(run(read, { type: 'editForm', form: null }, { type: 'editForm', form: { t: 'pick', text: '' } })).edit.lists).toBeNull();
    // An answer with no picker open is dropped: closed, another form, another row.
    for (const state of [run(read, { type: 'editForm', form: null }), naming, run(read, { type: 'editRow', row: null }), newsShown]) {
      expect(reduceRemote(state, { type: 'editLists', rows: LISTS, note: null })).toBe(state);
      expect(reduceRemote(state, { type: 'editLists', rows: null, note: 'failed' })).toBe(state);
    }
  });

  it("sends the picker's add and closes, or notes the TV's refusal over the lists", () => {
    const target = { t: 'item', key: `x:${SRC}:live:7` } as const;
    const read = run(newsShown, { type: 'editRow', row: target }, { type: 'editForm', form: { t: 'pick', text: '' } }, { type: 'editLists', rows: LISTS, note: null });
    const sent = run(read, { type: 'editSent', act: 'add' });
    expect(lineupOf(sent).edit).toMatchObject({ saving: true, act: 'add', lists: LISTS });
    expect(lineupOf(run(sent, { type: 'edited', note: null, reread: [{ of: NEWS_SCOPE, upto: 150 }] })).edit).toBe(NO_EDIT);
    const refused = run(sent, { type: 'edited', note: 'refused', reread: [] });
    expect(lineupOf(refused).edit).toEqual({ ...NO_EDIT, row: target, form: { t: 'pick', text: '', bad: false }, act: 'add', note: 'refused', lists: LISTS });
  });

  it("opens home's New list as a form of its own, its Cancel closing it; a made list closes it, a refused one notes it", () => {
    const fresh = run(homeShown, { type: 'editRow', row: { t: 'new' } }, { type: 'editForm', form: { t: 'new', text: '' } });
    expect(lineupOf(fresh).edit).toEqual({ ...NO_EDIT, row: { t: 'new' }, form: { t: 'new', text: '', bad: false } });
    expect(lineupOf(run(fresh, { type: 'editForm', form: null })).edit).toBe(NO_EDIT);
    expect(lineupOf(run(fresh, { type: 'editRow', row: null })).edit).toBe(NO_EDIT);
    const typed = run(fresh, { type: 'editInput', text: 'Sport' }, { type: 'editSent', act: 'new' });
    expect(lineupOf(typed).edit).toMatchObject({ row: { t: 'new' }, saving: true, act: 'new' });
    expect(lineupOf(run(typed, { type: 'edited', note: null, reread: [{ of: { t: 'lists' }, upto: 3 }] })).edit).toBe(NO_EDIT);
    expect(lineupOf(run(typed, { type: 'edited', note: 'refused', reread: [] })).edit).toEqual({ ...NO_EDIT, row: { t: 'new' }, form: { t: 'new', text: 'Sport', bad: false }, act: 'new', note: 'refused' });
  });

  it("asks before Delete: its question in place of the actions, Cancel back to them; a list's move keeps its actions on it", () => {
    const open = run(homeShown, { type: 'editRow', row: L2 });
    const asked = run(open, { type: 'editForm', form: { t: 'delete', text: '' } });
    expect(lineupOf(asked).edit).toEqual({ ...NO_EDIT, row: L2, form: { t: 'delete', text: '', bad: false }, act: 'delete' });
    expect(lineupOf(run(asked, { type: 'editForm', form: null })).edit).toEqual({ ...NO_EDIT, row: L2, act: 'delete' });
    const deleted = run(asked, { type: 'editSent', act: 'delete' }, { type: 'edited', note: null, reread: [{ of: { t: 'lists' }, upto: 3 }] });
    expect(lineupOf(deleted).edit).toBe(NO_EDIT);
    expect(lineupOf(deleted).shelves[0]).toMatchObject({ redo: { upto: 3, at: 0 }, loading: true });
    const moved = run(open, { type: 'editSent', act: 'down' }, { type: 'edited', note: null, reread: [{ of: { t: 'lists' }, upto: 3 }] });
    expect(lineupOf(moved).edit).toEqual({ ...NO_EDIT, row: L2, act: 'down' });
    // A list's channel moved in its list: the same.
    const weekend = run(connected, { type: 'lineupOpen', view: WEEKEND }, { type: 'lineupAnswer', of: { t: 'list', id: 'l2' }, from: 0, total: 4, rows: listed() });
    const k2 = { t: 'item', key: 'k2' } as const;
    expect(lineupOf(run(weekend, { type: 'editRow', row: k2 }, { type: 'editSent', act: 'up' }, { type: 'edited', note: null, reread: [] })).edit).toEqual({ ...NO_EDIT, row: k2, act: 'up' });
    expect(lineupOf(run(weekend, { type: 'editRow', row: k2 }, { type: 'editSent', act: 'remove' }, { type: 'edited', note: null, reread: [] })).edit).toBe(NO_EDIT);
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
  tvs: run(start, { type: 'tvs', rows: [] }),
  helperEnded: run(start, { type: 'tvs', rows: [{ id: 'den', name: null, tv: 'tizen', added: 1 }] }, { type: 'helperConnect', tv: { id: 'den', name: null, tv: 'tizen', added: 1 } }, { type: 'helperEnded', why: 'closed' }),
};
describe('every view', () => {
  it.each(Object.entries(VIEWS))('%s', (kind, state) => {
    expect(state.view.kind).toBe(kind);
  });
});

const helperOf = (state: RemoteState): RemoteHelper | null => (state.view.kind === 'connected' ? state.view.helper : null);

describe('"Keep this phone as a helper" (step 79a3)', () => {
  const form = run(connected, { type: 'helperOpen', name: 'iPhone' });
  const asking = run(form, { type: 'helperAsked', name: 'iPhone' });

  it('opens the form with its name, keeps what is typed, and closes it; once open, it stays as it is', () => {
    expect(helperOf(form)).toEqual({ step: 'form', name: 'iPhone', bad: false, note: null });
    const typed = run(form, { type: 'helperInput', name: 'Noor' });
    expect(helperOf(typed)).toEqual({ step: 'form', name: 'Noor', bad: false, note: null });
    expect(reduceRemote(typed, { type: 'helperOpen', name: 'iPhone' })).toBe(typed);
    expect(helperOf(run(typed, { type: 'helperClose' }))).toBeNull();
    // The tabs keep their state for the way back.
    const searched = run(connected, { type: 'tab', tab: 'search' }, { type: 'searchInput', query: 'ne' });
    const back = run(searched, { type: 'helperOpen', name: 'iPhone' }, { type: 'helperClose' });
    expect(back.view).toMatchObject({ tab: 'search', search: { query: 'ne' }, helper: null });
  });

  it('marks a blank name until it changes; asks with the name, then the TV says: kept, or a note', () => {
    const bad = run(form, { type: 'helperBad' });
    expect(helperOf(bad)).toEqual({ step: 'form', name: 'iPhone', bad: true, note: null });
    expect(helperOf(run(bad, { type: 'helperInput', name: 'N' }))).toEqual({ step: 'form', name: 'N', bad: false, note: null });
    expect(helperOf(run(bad, { type: 'helperAsked', name: 'Noor' }))).toEqual({ step: 'asking', name: 'Noor', bad: false, note: null });
    expect(helperOf(asking)).toEqual({ step: 'asking', name: 'iPhone', bad: false, note: null });
    expect(helperOf(run(asking, { type: 'helperAnswer', note: null }))).toEqual({ step: 'done', name: 'iPhone', bad: false, note: null });
    for (const note of ['refused', 'full', 'busy', 'locked', 'failed', 'storage'] as const) {
      expect(helperOf(run(asking, { type: 'helperAnswer', note }))).toEqual({ step: 'note', name: 'iPhone', bad: false, note });
    }
  });

  it('asks again from a note ("Try again"), and closes from a note or when done', () => {
    const refused = run(asking, { type: 'helperAnswer', note: 'refused' });
    expect(helperOf(run(refused, { type: 'helperAsked', name: 'iPhone' }))).toEqual({ step: 'asking', name: 'iPhone', bad: false, note: null });
    expect(helperOf(run(refused, { type: 'helperClose' }))).toBeNull();
    expect(helperOf(run(asking, { type: 'helperAnswer', note: null }, { type: 'helperClose' }))).toBeNull();
  });

  it('waits for the answer: no close, no second ask, no typing, no blank mark meanwhile', () => {
    for (const event of [{ type: 'helperClose' }, { type: 'helperAsked', name: 'Other' }, { type: 'helperInput', name: 'x' }, { type: 'helperBad' }, { type: 'helperOpen', name: 'x' }] as const) {
      expect(reduceRemote(asking, event)).toBe(asking);
    }
  });

  it('takes an answer only while asking, typing and the blank mark only on the form', () => {
    const done = run(asking, { type: 'helperAnswer', note: null });
    for (const state of [connected, form, done]) {
      expect(reduceRemote(state, { type: 'helperAnswer', note: 'refused' })).toBe(state);
    }
    for (const state of [connected, done, run(asking, { type: 'helperAnswer', note: 'full' })]) {
      expect(reduceRemote(state, { type: 'helperInput', name: 'x' })).toBe(state);
      expect(reduceRemote(state, { type: 'helperBad' })).toBe(state);
    }
    expect(reduceRemote(done, { type: 'helperAsked', name: 'x' })).toBe(done);
    expect(reduceRemote(connected, { type: 'helperAsked', name: 'x' })).toBe(connected);
    expect(reduceRemote(connected, { type: 'helperClose' })).toBe(connected);
  });

  it('takes no helper event outside the connected view; a new take starts without one', () => {
    for (const state of [start, connecting, waiting, pairing, ended('bye')]) {
      for (const event of [{ type: 'helperOpen', name: 'x' }, { type: 'helperAsked', name: 'x' }, { type: 'helperAnswer', note: null }, { type: 'helperClose' }] as const) {
        expect(reduceRemote(state, event)).toBe(state);
      }
    }
    expect(helperOf(run(asking, { type: 'taken', sas: '654321' }))).toBeNull();
    // The link going keeps the question's wait.
    expect(helperOf(run(asking, { type: 'link', connected: false, tv: false }))).toEqual({ step: 'asking', name: 'iPhone', bad: false, note: null });
  });

  it('reads a name: trimmed, 1 to 30 characters', () => {
    expect(RELAY_HELPER_NAME_MAX).toBe(30);
    expect(helperName('  Noor’s phone  ')).toBe('Noor’s phone');
    expect(helperName('x'.repeat(30))).toBe('x'.repeat(30));
    expect(helperName(` ${'x'.repeat(30)} `)).toBe('x'.repeat(30));
    expect(helperName('x'.repeat(31))).toBeNull();
    expect(helperName('')).toBeNull();
    expect(helperName(' \t\n ')).toBeNull();
  });

  it('names the phone from its browser: iPhone, Android phone, or Phone', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
    const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
    const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
    expect([iphone, android, desktop, ''].map(phoneKind)).toEqual(['iphone', 'android', 'phone', 'phone']);
  });
});

describe("the helper's page (step 79c1)", () => {
  const DEN: HelperTvRow = { id: 'den', name: 'Den', tv: 'tizen', added: 2000 };
  const LG: HelperTvRow = { id: 'lg', name: null, tv: 'webos', added: 1000 };
  const listed = run(start, { type: 'tvs', rows: [DEN, LG] });
  const tvsOf = (state: RemoteState) => {
    if (state.view.kind !== 'tvs') throw new Error(`not the list: ${state.view.kind}`);
    return state.view;
  };
  const renaming = run(listed, { type: 'tvsForm', form: { t: 'rename', id: 'den', text: 'Den' } });
  const forgetting = run(listed, { type: 'tvsForm', form: { t: 'forget', id: 'lg', text: '' } });
  const helping = run(listed, { type: 'helperConnect', tv: DEN });
  const helperWaiting = run(helping, { type: 'join' }, { type: 'link', connected: true, tv: false });
  const helperPairing = run(helperWaiting, { type: 'link', connected: true, tv: true }, { type: 'hello', sas: '654321', lang: 'ar' });
  const helperConnected = run(helperPairing, { type: 'taken', sas: '654321' });

  it('lists the TVs as the controller read them, or says the browser won’t keep them', () => {
    expect(listed).toEqual({ lang: 'en', tvLang: null, sound: [], helping: null, view: { kind: 'tvs', rows: [DEN, LG], form: null, note: null } });
    expect(run(start, { type: 'tvs', rows: [] }).view).toEqual({ kind: 'tvs', rows: [], form: null, note: null });
    expect(run(start, { type: 'tvs', rows: null }).view).toEqual({ kind: 'tvs', rows: [], form: null, note: 'storage' });
  });

  it('renames: the form with its text, the text as typed, a blank one marked, the write on its way, then the list read again', () => {
    expect(tvsOf(renaming).form).toEqual({ t: 'rename', id: 'den', text: 'Den', bad: false, busy: false });
    const typed = run(renaming, { type: 'tvsInput', text: 'Living room' });
    expect(tvsOf(typed).form).toEqual({ t: 'rename', id: 'den', text: 'Living room', bad: false, busy: false });
    const bad = run(typed, { type: 'tvsInput', text: '  ' }, { type: 'tvsBad' });
    expect(tvsOf(bad).form).toMatchObject({ text: '  ', bad: true });
    expect(tvsOf(run(bad, { type: 'tvsInput', text: 'L' })).form).toMatchObject({ text: 'L', bad: false });
    const saving = run(typed, { type: 'tvsSaving' });
    expect(tvsOf(saving).form).toMatchObject({ text: 'Living room', busy: true });
    // Nothing moves a form whose write is on its way but its answer.
    for (const event of [
      { type: 'tvsInput', text: 'Other' },
      { type: 'tvsBad' },
      { type: 'tvsSaving' },
      { type: 'tvsForm', form: null },
      { type: 'tvsForm', form: { t: 'forget', id: 'lg', text: '' } },
      { type: 'helperConnect', tv: LG },
    ] as RemoteEvent[]) {
      expect(run(saving, event), JSON.stringify(event)).toBe(saving);
    }
    const renamed = { ...DEN, name: 'Living room' };
    expect(run(saving, { type: 'tvs', rows: [renamed, LG] }).view).toEqual({ kind: 'tvs', rows: [renamed, LG], form: null, note: null });
  });

  it("says a write that failed under the list, keeping the form's text to try again; a new form clears it", () => {
    const failed = run(renaming, { type: 'tvsInput', text: 'Lounge' }, { type: 'tvsSaving' }, { type: 'tvsFailed' });
    expect(tvsOf(failed)).toMatchObject({ form: { t: 'rename', text: 'Lounge', busy: false }, note: 'failed' });
    expect(tvsOf(run(failed, { type: 'tvsForm', form: null }))).toMatchObject({ form: null, note: 'failed' });
    expect(tvsOf(run(failed, { type: 'tvsForm', form: null }, { type: 'tvsForm', form: { t: 'forget', id: 'den', text: '' } }))).toMatchObject({ form: { t: 'forget', id: 'den' }, note: null });
    // Only a write on its way fails.
    expect(run(renaming, { type: 'tvsFailed' })).toBe(renaming);
    expect(run(listed, { type: 'tvsFailed' })).toBe(listed);
    // A fresh list clears it.
    expect(tvsOf(run(failed, { type: 'tvs', rows: [DEN] }))).toMatchObject({ form: null, note: null });
  });

  it("asks before forgetting, and the list read again shows the TV gone; Cancel closes either form", () => {
    expect(tvsOf(forgetting).form).toEqual({ t: 'forget', id: 'lg', text: '', bad: false, busy: false });
    // A forget's question has no field.
    expect(run(forgetting, { type: 'tvsInput', text: 'x' })).toBe(forgetting);
    expect(run(forgetting, { type: 'tvsBad' })).toBe(forgetting);
    expect(tvsOf(run(forgetting, { type: 'tvsSaving' }, { type: 'tvs', rows: [DEN] }))).toEqual({ kind: 'tvs', rows: [DEN], form: null, note: null });
    expect(tvsOf(run(forgetting, { type: 'tvsForm', form: null })).form).toBeNull();
    expect(tvsOf(run(renaming, { type: 'tvsForm', form: null })).form).toBeNull();
  });

  it('opens a form only on the list, for a TV it shows, one at a time', () => {
    expect(run(listed, { type: 'tvsForm', form: { t: 'rename', id: 'gone', text: '' } })).toBe(listed);
    expect(run(renaming, { type: 'tvsForm', form: { t: 'forget', id: 'lg', text: '' } })).toBe(renaming);
    for (const state of [start, connecting, connected, helperConnected]) {
      expect(run(state, { type: 'tvsForm', form: { t: 'rename', id: 'den', text: '' } })).toBe(state);
      expect(run(state, { type: 'tvsSaving' })).toBe(state);
    }
  });

  it("connects from the list: the TV it helps kept, then the client's views as a QR's session", () => {
    expect(helping).toEqual({ lang: 'en', tvLang: null, sound: [], helping: DEN, view: { kind: 'connecting' } });
    expect(helperWaiting.view).toEqual({ kind: 'waiting' });
    expect(helperPairing).toMatchObject({ tvLang: 'ar', helping: DEN, view: { kind: 'pairing', sas: '654321' } });
    expect(helperConnected).toMatchObject({ helping: DEN, view: { kind: 'connected', link: 'up', helper: null } });
    expect(run(helperConnected, { type: 'link', connected: true, tv: false }).view).toMatchObject({ kind: 'connected', link: 'away' });
    // With a form open (not on its way), Connect still goes; never from another view.
    expect(run(renaming, { type: 'helperConnect', tv: LG })).toMatchObject({ helping: LG, view: { kind: 'connecting' } });
    expect(run(connected, { type: 'helperConnect', tv: DEN })).toBe(connected);
  });

  it("ends a helper's connect with its own reason, from any of its views, keeping the TV for Try again", () => {
    for (const state of [helping, helperWaiting, helperPairing, helperConnected]) {
      for (const why of ['closed', 'limited', 'unreachable', 'silent', 'removed', 'over', 'version'] as const) {
        expect(run(state, { type: 'helperEnded', why }), why).toEqual({ ...state, view: { kind: 'helperEnded', why } });
      }
    }
    const silent = run(helperWaiting, { type: 'helperEnded', why: 'silent' });
    expect(run(silent, { type: 'helperConnect', tv: DEN })).toMatchObject({ helping: DEN, view: { kind: 'connecting' } });
    // Not a QR's session, nor the list; and the first end's reason stands.
    expect(run(connected, { type: 'helperEnded', why: 'closed' })).toBe(connected);
    expect(run(listed, { type: 'helperEnded', why: 'closed' })).toBe(listed);
    expect(run(silent, { type: 'helperEnded', why: 'over' })).toBe(silent);
  });

  it('forgets the TV from its "removed" end (step 79c2): waiting while the store writes, then a note if it did not', () => {
    const removed = run(helperConnected, { type: 'helperEnded', why: 'removed' });
    const forgetting = run(removed, { type: 'tvsSaving' });
    expect(forgetting.view).toEqual({ kind: 'helperEnded', why: 'removed', forget: 'busy' });
    // One write at a time; no connect while it goes.
    expect(run(forgetting, { type: 'tvsSaving' })).toBe(forgetting);
    expect(run(forgetting, { type: 'helperConnect', tv: DEN })).toBe(forgetting);
    const failed = run(forgetting, { type: 'tvsFailed' });
    expect(failed.view).toEqual({ kind: 'helperEnded', why: 'removed', forget: 'failed' });
    expect(run(failed, { type: 'tvsFailed' })).toBe(failed);
    // Forget again from the note, and the list once it is written.
    expect(run(failed, { type: 'tvsSaving' }).view).toEqual({ kind: 'helperEnded', why: 'removed', forget: 'busy' });
    expect(run(forgetting, { type: 'tvs', rows: [LG] }).view).toEqual({ kind: 'tvs', rows: [LG], form: null, note: null });
    // Only a removed TV is forgotten from its end; a failed write with none on its way says nothing.
    for (const why of ['closed', 'limited', 'unreachable', 'silent', 'over', 'version'] as const) {
      const ended = run(helperConnected, { type: 'helperEnded', why });
      expect(run(ended, { type: 'tvsSaving' }), why).toBe(ended);
    }
    expect(run(removed, { type: 'tvsFailed' })).toBe(removed);
  });

  it("goes back to the list (Disconnect, Back), forgetting the TV it helped", () => {
    for (const state of [helping, helperConnected, run(helperConnected, { type: 'helperEnded', why: 'over' })]) {
      expect(run(state, { type: 'tvs', rows: [LG] })).toEqual({ lang: 'en', tvLang: state.tvLang, sound: [], helping: null, view: { kind: 'tvs', rows: [LG], form: null, note: null } });
    }
  });

  it("lets no late word of the client move the list or a helper's end", () => {
    const silent = run(helperWaiting, { type: 'helperEnded', why: 'silent' });
    for (const state of [listed, renaming, silent]) {
      for (const event of [
        { type: 'join' },
        { type: 'link', connected: true, tv: true },
        { type: 'hello', sas: '111111', lang: 'en' },
        { type: 'taken', sas: '111111' },
        { type: 'ended', why: 'bye' },
        { type: 'keyAnswer', taken: true },
        { type: 'searchInput', query: 'news' },
      ] as RemoteEvent[]) {
        expect(run(state, event), `${state.view.kind} ${JSON.stringify(event)}`).toBe(state);
      }
    }
  });
});

const prefsOf = (state: RemoteState): RemotePrefs | null => (state.view.kind === 'connected' ? state.view.prefs : null);

describe("the helper's settings (step 79d2)", () => {
  const PREFS = { lang: 'en', large: false, subs: null, size: 'm', bg: 'dark', color: 'white' } as const;

  it('is a tab unread until its first answer: a change keeps the values, and what it asks, on show until its answer, and a new take starts it again', () => {
    expect(EMPTY_PREFS).toEqual({ values: null, busy: false, note: null, asked: null });
    expect(connected.view).toMatchObject({ prefs: EMPTY_PREFS, add: EMPTY_ADD });
    const onSettings = run(connected, { type: 'tab', tab: 'settings' });
    expect(onSettings.view).toMatchObject({ tab: 'settings', prefs: EMPTY_PREFS, add: EMPTY_ADD });
    const asked = run(onSettings, { type: 'prefsAsked' });
    expect(prefsOf(asked)).toEqual({ values: null, busy: true, note: null, asked: null });
    const answered = run(asked, { type: 'prefsAnswer', values: PREFS });
    expect(prefsOf(answered)).toEqual({ values: PREFS, busy: false, note: null, asked: null });
    const changing = run(answered, { type: 'prefsAsked', set: { color: 'yellow', large: true } });
    expect(prefsOf(changing)).toEqual({ values: PREFS, busy: true, note: null, asked: { color: 'yellow', large: true } });
    // A refusal keeps the TV's values: what was asked goes from the page.
    const refused = run(changing, { type: 'prefsNote', note: 'refused' });
    expect(prefsOf(refused)).toEqual({ values: PREFS, busy: false, note: 'refused', asked: null });
    // The next ask clears the note; an answer replaces every value and what was asked.
    expect(prefsOf(run(refused, { type: 'prefsAsked' }))).toEqual({ values: PREFS, busy: true, note: null, asked: null });
    expect(prefsOf(run(changing, { type: 'prefsAnswer', values: { ...PREFS, large: true, lang: 'ar' } }))).toEqual({ values: { ...PREFS, large: true, lang: 'ar' }, busy: false, note: null, asked: null });
    expect(prefsOf(run(asked, { type: 'prefsNote', note: 'failed' }))).toEqual({ values: null, busy: false, note: 'failed', asked: null });
    expect(prefsOf(run(changing, { type: 'prefsNote', note: 'failed' }))).toEqual({ values: PREFS, busy: false, note: 'failed', asked: null });
    // Tabs and the link keep it; a new take starts it again.
    expect(prefsOf(run(answered, { type: 'tab', tab: 'lineup' }, { type: 'link', connected: false, tv: false }))).toEqual(prefsOf(answered));
    expect(run(answered, { type: 'taken', sas: '654321' }).view).toMatchObject({ tab: 'pad', prefs: EMPTY_PREFS, add: EMPTY_ADD });
  });

  it('moves no view but the connected one', () => {
    for (const state of [start, connecting, waiting, pairing, run(connected, { type: 'ended', why: 'bye' })]) {
      for (const event of [{ type: 'prefsAsked' }, { type: 'prefsAnswer', values: PREFS }, { type: 'prefsNote', note: 'failed' }] as RemoteEvent[]) {
        expect(run(state, event), `${state.view.kind} ${event.type}`).toBe(state);
      }
    }
  });
});

describe("the helper's add (step 79d3)", () => {
  const addOf = (state: RemoteState): RemoteAdd | null => (state.view.kind === 'connected' ? state.view.add : null);
  const typed = run(connected, { type: 'tab', tab: 'add' }, { type: 'addInput', key: 'server', value: 'http://panel.example' }, { type: 'addInput', key: 'username', value: 'ali' });

  it('is a tab with an empty Xtream form; typing fills a field and drops its problem and the last end', () => {
    expect(EMPTY_ADD).toEqual({ type: 'xtream', values: { server: '', username: '', password: '', playlist: '', epg: [''], name: '', lablo: '' }, problems: {}, busy: false, end: null });
    expect(connected.view).toMatchObject({ add: EMPTY_ADD });
    expect(typed.view).toMatchObject({ tab: 'add' });
    expect(addOf(typed)!.values).toMatchObject({ server: 'http://panel.example', username: 'ali' });
    // One guide link: its field is the list's first.
    expect(addOf(run(typed, { type: 'addInput', key: 'epg', value: 'http://guide.example' }))!.values.epg).toEqual(['http://guide.example']);
    const checked = run(typed, { type: 'addProblems', problems: { password: 'required', name: 'long' } });
    expect(addOf(checked)!.problems).toEqual({ password: 'required', name: 'long' });
    expect(addOf(run(checked, { type: 'addInput', key: 'password', value: 'p' }))!.problems).toEqual({ name: 'long' });
    const ended = run(typed, { type: 'addSent' }, { type: 'addEnd', end: 'auth_failed' });
    expect(addOf(run(ended, { type: 'addInput', key: 'password', value: 'p2' }))).toMatchObject({ end: null, busy: false });
  });

  it('switches the kind keeping what was typed, dropping the problems and the last end', () => {
    const checked = run(typed, { type: 'addSent' }, { type: 'addEnd', end: 'auth_failed' }, { type: 'addProblems', problems: { password: 'required' } });
    expect(addOf(checked)).toMatchObject({ problems: { password: 'required' }, end: 'auth_failed' });
    const m3u = run(checked, { type: 'addType', addType: 'm3u' });
    expect(addOf(m3u)).toEqual({ ...addOf(checked)!, type: 'm3u', problems: {}, end: null });
    expect(addOf(m3u)!.values).toEqual(addOf(checked)!.values);
    expect(addOf(run(m3u, { type: 'addType', addType: 'xtream' }))!.type).toBe('xtream');
  });

  it("waits while an add is on its way, the form unchanged; the TV's status ends it, an `ok` emptying the form", () => {
    const sent = run(typed, { type: 'addProblems', problems: { password: 'required' } }, { type: 'addSent' });
    expect(addOf(sent)).toMatchObject({ busy: true, problems: {}, end: null });
    for (const event of [{ type: 'addInput', key: 'name', value: 'x' }, { type: 'addType', addType: 'm3u' }, { type: 'addProblems', problems: { server: 'url' } }, { type: 'addSent' }] as RemoteEvent[]) {
      expect(run(sent, event), event.type).toBe(sent);
    }
    for (const end of ['ok', 'pin'] as const) expect(addOf(run(sent, { type: 'addEnd', end }))).toEqual({ ...EMPTY_ADD, end });
    for (const end of ['auth_failed', 'expired', 'unreachable', 'blocked', 'refused', 'busy', 'bad', 'failed', 'long'] as const) {
      expect(addOf(run(sent, { type: 'addEnd', end }))).toEqual({ ...addOf(typed)!, end });
    }
    // An end with nothing on its way moves nothing; a new send drops the last end.
    expect(run(typed, { type: 'addEnd', end: 'ok' })).toBe(typed);
    const again = run(sent, { type: 'addEnd', end: 'auth_failed' }, { type: 'addSent' });
    expect(addOf(again)).toEqual({ ...addOf(typed)!, busy: true, end: null });
  });

  it('keeps the form across the tabs and the link; a new take starts it again', () => {
    expect(addOf(run(typed, { type: 'tab', tab: 'lineup' }, { type: 'link', connected: false, tv: false }))).toEqual(addOf(typed));
    expect(run(typed, { type: 'taken', sas: '654321' }).view).toMatchObject({ tab: 'pad', add: EMPTY_ADD });
  });

  it('moves no view but the connected one', () => {
    for (const state of [start, connecting, waiting, pairing, run(connected, { type: 'ended', why: 'bye' })]) {
      for (const event of [{ type: 'addType', addType: 'm3u' }, { type: 'addInput', key: 'name', value: 'x' }, { type: 'addProblems', problems: {} }, { type: 'addSent' }, { type: 'addEnd', end: 'ok' }] as RemoteEvent[]) {
        expect(run(state, event), `${state.view.kind} ${event.type}`).toBe(state);
      }
    }
  });
});
