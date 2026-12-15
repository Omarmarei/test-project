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
 *   TV refused last, a key or a text, until it takes one. Three tabs: the pad and the box, the
 *   search (step 78d; `search`: what is typed, the rows the TV sent for it, a page on its way, the
 *   last note) and the lineup (step 78e2; `lineup`: the view on show, a shelf of rows per scope it
 *   reads, the last note). A new take starts on the pad with the search empty and the lineup unread.
 *   The lineup's edit controls (step 78f2a; `lineup.edit`): the row whose actions show, its form,
 *   one edit on its way, the TV's note; after an edit went through, its view's shelves are read
 *   again in place (`redo`). Step 78f2b adds the favourites lists: a list's rename, moves and
 *   delete (its question), home's "New list", a list's channels' moves and remove, and a group's
 *   channel's "Add to a list" (the picker, with the lists read when it opens: `edit.lists`).
 *   "Keep this phone as a helper" (step 79a3; `helper`) shows in place of the tabs, which keep
 *   their state: its form, the ask on its way (the six digits to compare), then the TV's answer.
 * - `ended`: the client's reason. A join starts again.
 * - `tvs` (step 79c1, the helper's page `/h`): the TVs this phone helps (`HelperTvRow`, no keys),
 *   with one form at a time (a rename's field, a forget's question; `busy` while the store writes)
 *   and a note (`storage`, `failed`). "Connect" keeps the TV in `helping` and goes through the
 *   client's views as a QR's session; its end is `helperEnded` with the helper's own reason
 *   (`HelperEnd`); the list again clears `helping`. Neither view follows the client's events.
 */
import type { RemoteTargetResponse } from '@lablo/protocol/relay';
import type { RelayAddStatus, RelayEdit, RelayPhoneBody, RelayPrefs, RelayPrefsSet, RelayRow, RelaySoundOp, RelayTvPlatform } from '@lablo/protocol/relay-frames';
import { RELAY_CHANNEL_NUMBER_MAX, RELAY_HELPER_NAME_MAX, RELAY_LISTS_MAX, RELAY_SEARCH_ROWS_MAX } from '@lablo/protocol/relay-frames';
import type { ApiResult } from '../phone/api';
import { normalizeCode } from '../phone/code';
import type { FieldKey, FormProblems, FormValues } from '../phone/form';
import { EMPTY_VALUES } from '../phone/form';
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

/** What the TV refused last: a pad key, a sound button (step 96x) or the box's text. */
export type RemoteRefusal = 'key' | 'sound' | 'text';

/** The connected card's tabs: the pad and the box, the search (step 78d), the lineup (step 78e2); a helper's settings (step 79d2) and its add (79d3), the helper's page only. */
export type RemoteTab = 'pad' | 'search' | 'lineup' | 'settings' | 'add';

/**
 * A helper's settings tab (step 79d2): the TV's six as its last `prefs` answer gave them (null
 * before the first), a read or a change on its way (`busy`) and what that change asks (`asked`,
 * shown until its answer), and why the last one didn't go: the TV refused it, or no answer came.
 */
export interface RemotePrefs {
  readonly values: RelayPrefs | null;
  readonly busy: boolean;
  readonly note: RemotePrefsNote | null;
  readonly asked: RelayPrefsSet | null;
}
export type RemotePrefsNote = 'refused' | 'failed';
export const EMPTY_PREFS: RemotePrefs = { values: null, busy: false, note: null, asked: null };

/** The add form's two kinds: the pairing page's, without its file (step 79d3). */
export type RemoteAddType = 'xtream' | 'm3u';
/** The add form's fields a helper types in: the pairing page's, with one guide link (`epg`, the list's first). */
export type RemoteAddField = 'server' | 'username' | 'password' | 'playlist' | 'name' | 'epg';
/**
 * How a helper's add ended: the TV's status (`pin`: in, with locked groups and no PIN set on the
 * TV); the TV's refusal (`busy`: another add runs; `bad`: its checks refused the source; `refused`:
 * anything else); no answer (`failed`), or none within `PHONE_ADD_TIMEOUT_MS` (`long`: still adding).
 */
export type RemoteAddEnd = RelayAddStatus | 'pin' | 'refused' | 'busy' | 'bad' | 'failed' | 'long';
/**
 * A helper's "Add a source" tab (step 79d3): the form (the pairing page's fields and checks), the
 * problems its last check found, an add on its way (`busy`: the form waits), and how the last ended.
 */
export interface RemoteAdd {
  readonly type: RemoteAddType;
  readonly values: FormValues;
  readonly problems: FormProblems;
  readonly busy: boolean;
  readonly end: RemoteAddEnd | null;
}
export const EMPTY_ADD: RemoteAdd = { type: 'xtream', values: EMPTY_VALUES, problems: {}, busy: false, end: null };

/** The panel a pick (`play`) came from: the search's hits or the lineup's channels. */
export type RemotePanel = 'search' | 'lineup';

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

/** What a lineup read asks the TV for (step 78e2): the wire's scope. */
export type LineupScope = Extract<RelayPhoneBody, { k: 'lineup' }>['of'];

/**
 * The lineup's views (step 78e2): home (the favourites lists, then the sources), a source's groups,
 * a group's channels, a list's channels. `source` is the source's name, for its groups' heading (a
 * group's Back goes there); a list's `name` is null for the TV's default list ("Favourites").
 */
export type LineupView =
  | { readonly t: 'home' }
  | { readonly t: 'groups'; readonly src: string; readonly source: string }
  | { readonly t: 'group'; readonly src: string; readonly name: string; readonly source: string }
  | { readonly t: 'list'; readonly id: string; readonly name: string | null };

/** A shelf read again after an edit (step 78f2a): up to `upto` rows, its next page from `at`. */
export interface LineupRedo {
  readonly upto: number;
  readonly at: number;
}

/**
 * One scope's rows, as the TV sent them: `total` its count (more than the rows when the TV left
 * some out), `loading` a page on its way, `answered` its first page came, `end` the last page was
 * empty, `redo` read again after an edit (null: not).
 */
export interface LineupShelf {
  readonly of: LineupScope;
  readonly rows: readonly RelayRow[];
  readonly total: number;
  readonly loading: boolean;
  readonly answered: boolean;
  readonly end: boolean;
  readonly redo: LineupRedo | null;
}

/**
 * A row the edit controls act on: a group by its source and name, a channel by its key (step
 * 78f2a); a favourites list by its id, and home's "New list" (step 78f2b).
 */
export type LineupTarget =
  | { readonly t: 'group'; readonly src: string; readonly name: string }
  | { readonly t: 'item'; readonly key: string }
  | { readonly t: 'list'; readonly id: string }
  | { readonly t: 'new' };

/**
 * What a row's action does: a group's hide, show and moves; a channel's rename, number, hide, show
 * and undo (step 78f2a); a list's rename, moves and delete, a list's channel's moves and remove, a
 * group's channel's "Add to a list" (`pick`, step 78f2b). Sent only: `add`, a list picked, and
 * `new`, a new list's form.
 */
export type LineupAct = 'hide' | 'show' | 'up' | 'down' | 'rename' | 'number' | 'reset' | 'pick' | 'remove' | 'delete' | 'add' | 'new';

/**
 * A form in place of a row's actions: a channel's name or number (step 78f2a), a list's name, a new
 * list's name, as typed (`bad`: the number typed isn't one); the picker of lists and Delete's
 * question (step 78f2b), with no text.
 */
export interface LineupForm {
  readonly t: 'rename' | 'number' | 'name' | 'new' | 'pick' | 'delete';
  readonly text: string;
  readonly bad: boolean;
}

/** A favourites list's row. */
export type ListRow = Extract<RelayRow, { t: 'list' }>;

/**
 * The lineup's edit controls (step 78f2a): the row whose actions show (null: none), the form in
 * their place, an edit on its way, the last action sent (a move keeps the actions open, and the
 * focus goes back to it), and why the TV didn't make the last edit (or read the picker's lists);
 * the lists "Add to a list" picks from, as the TV sent them when the picker opened (null: not yet;
 * step 78f2b).
 */
export interface LineupEdit {
  readonly row: LineupTarget | null;
  readonly form: LineupForm | null;
  readonly saving: boolean;
  readonly act: LineupAct | null;
  readonly note: RemoteSearchNote | null;
  readonly lists: readonly ListRow[] | null;
}

/** A shelf to read again after an edit: its scope, up to the rows it showed. */
export interface LineupReread {
  readonly of: LineupScope;
  readonly upto: number;
}

/**
 * The lineup tab (step 78e2): its view, a shelf per scope the view reads (none before its first
 * read), the last note, the edit controls (step 78f2a), and whether the last edit went through
 * (step 78h1: the screen reader's "Saved on your TV.", until the next edit is sent or a view opens).
 */
export interface RemoteLineup {
  readonly view: LineupView;
  readonly shelves: readonly LineupShelf[];
  readonly note: RemoteSearchNote | null;
  readonly edit: LineupEdit;
  readonly saved: boolean;
}

export const HOME: LineupView = { t: 'home' };
export const NO_EDIT: LineupEdit = { row: null, form: null, saving: false, act: null, note: null, lists: null };
export const EMPTY_LINEUP: RemoteLineup = { view: HOME, shelves: [], note: null, edit: NO_EDIT, saved: false };

/** The scopes a view reads, in the order it shows them. */
export function scopesOf(view: LineupView): LineupScope[] {
  switch (view.t) {
    case 'home':
      return [{ t: 'lists' }, { t: 'sources' }];
    case 'groups':
      return [{ t: 'groups', src: view.src }];
    case 'group':
      return [{ t: 'group', src: view.src, name: view.name }];
    case 'list':
      return [{ t: 'list', id: view.id }];
  }
}

/** Where Back goes: a group to its source's groups, the groups and a list home; none from home. */
export function backOf(view: LineupView): LineupView | null {
  if (view.t === 'home') return null;
  return view.t === 'group' ? { t: 'groups', src: view.src, source: view.source } : HOME;
}

/** Whether two scopes ask for the same rows. */
export function sameScope(a: LineupScope, b: LineupScope): boolean {
  switch (a.t) {
    case 'lists':
    case 'sources':
      return a.t === b.t;
    case 'groups':
      return b.t === 'groups' && a.src === b.src;
    case 'group':
      return b.t === 'group' && a.src === b.src && a.name === b.name;
    case 'list':
      return b.t === 'list' && a.id === b.id;
  }
}

/** Whether "Show more" asks for a shelf's next rows: its first page came, nothing is on its way, and the TV may have more. */
export function shelfHasMore(shelf: LineupShelf): boolean {
  return shelf.answered && !shelf.loading && !shelf.end && shelf.rows.length < shelf.total;
}

/** Whether "Try again" shows: a shelf whose first page never came, nothing on its way, and not because its scope is gone. */
export function lineupStuck(lineup: RemoteLineup): boolean {
  return lineup.note !== 'missing' && lineup.shelves.some((shelf) => !shelf.answered && !shelf.loading);
}

/** The row an Edit acts on: a group, a channel or a list (null: a source). */
export function targetOf(row: RelayRow): LineupTarget | null {
  if (row.t === 'group') return { t: 'group', src: row.src, name: row.name };
  if (row.t === 'list') return { t: 'list', id: row.id };
  return row.t === 'item' ? { t: 'item', key: row.key } : null;
}

/** Whether two targets are the same row. */
export function sameTarget(a: LineupTarget, b: LineupTarget): boolean {
  switch (a.t) {
    case 'group':
      return b.t === 'group' && a.src === b.src && a.name === b.name;
    case 'item':
      return b.t === 'item' && a.key === b.key;
    case 'list':
      return b.t === 'list' && a.id === b.id;
    case 'new':
      return b.t === 'new';
  }
}

/**
 * Row `index`'s actions in `view`, of its shelf's `rows` and `total`:
 * - a group's in its source's groups (step 78f2a): hide or show, up but on the first, down but on
 *   the last;
 * - a group's channel's: "Add to a list" (step 78f2b), rename, number, hide or show, and undo when
 *   renamed, renumbered or hidden, but not locked (the PIN stays on the TV);
 * - a list's at home (step 78f2b): rename, up but on the first, down but on the last, delete;
 * - a list's channel's: up but on the first, down while the next row is on show (its place is
 *   where it goes), remove.
 * None elsewhere.
 */
export function actionsOf(view: LineupView, rows: readonly RelayRow[], index: number, total: number): LineupAct[] {
  const row = rows[index];
  if (row === undefined) return [];
  if (view.t === 'groups' && row.t === 'group') {
    const acts: LineupAct[] = [row.hidden === true ? 'show' : 'hide'];
    if (index > 0) acts.push('up');
    if (index + 1 < total) acts.push('down');
    return acts;
  }
  if (view.t === 'home' && row.t === 'list') {
    const acts: LineupAct[] = ['rename'];
    if (index > 0) acts.push('up');
    if (index + 1 < total) acts.push('down');
    acts.push('delete');
    return acts;
  }
  if (view.t === 'list' && row.t === 'item') {
    const acts: LineupAct[] = [];
    if (index > 0) acts.push('up');
    if (rows[index + 1] !== undefined) acts.push('down');
    acts.push('remove');
    return acts;
  }
  if (view.t !== 'group' || row.t !== 'item') return [];
  const acts: LineupAct[] = ['pick', 'rename', 'number', row.hidden === true ? 'show' : 'hide'];
  if ((row.edited === true || row.hidden === true) && row.locked !== true) acts.push('reset');
  return acts;
}

/**
 * Row `index`'s edit for an action without a form, in `view` of its shelf's `rows`: a group's hide,
 * show, or move to its neighbour's place; a channel's hide, show or undo (step 78f2a); a list's move
 * to its neighbour's place or delete; a list's channel's remove, or move to its neighbour's place in
 * the list's keys (its `num` - 1: the rows keep the places of keys no source has now; step 78f2b).
 * Null for the rest.
 */
export function actEdit(view: LineupView, rows: readonly RelayRow[], index: number, act: LineupAct): RelayEdit | null {
  const row = rows[index];
  if (row === undefined) return null;
  if (row.t === 'group') {
    const group = { src: row.src, name: row.name };
    if (act === 'hide' || act === 'show') return { kind: 'group', change: { op: act, group } };
    if (act === 'up' || act === 'down') return { kind: 'group', change: { op: 'move', group, to: act === 'up' ? index - 1 : index + 1 } };
    return null;
  }
  if (row.t === 'list') {
    if (act === 'up' || act === 'down') return { kind: 'favourite', change: { op: 'moveList', list: row.id, to: act === 'up' ? index - 1 : index + 1 } };
    return act === 'delete' ? { kind: 'favourite', change: { op: 'removeList', list: row.id } } : null;
  }
  if (row.t !== 'item') return null;
  if (view.t === 'list') {
    if (act === 'remove') return { kind: 'favourite', change: { op: 'remove', list: view.id, key: row.key } };
    const near = act === 'up' ? rows[index - 1] : act === 'down' ? rows[index + 1] : undefined;
    if (near === undefined || near.t !== 'item' || near.num === undefined) return null;
    return { kind: 'favourite', change: { op: 'move', list: view.id, key: row.key, to: near.num - 1 } };
  }
  if (act !== 'hide' && act !== 'show' && act !== 'reset') return null;
  return { kind: 'channel', change: { op: act, key: row.key } };
}

/** A group's channel added to list `list` from the picker (step 78f2b); null for any other row. */
export function pickEdit(row: RelayRow, list: string): RelayEdit | null {
  return row.t === 'item' ? { kind: 'favourite', change: { op: 'add', list, key: row.key } } : null;
}

/** Whether there is room for a new list: fewer than the TV's 20. */
export function listsRoom(count: number): boolean {
  return count < RELAY_LISTS_MAX;
}

/** A list id none of `lists` has, as the TV's `newListId` makes one: `l` and the clock in base 36, then a count if taken. */
export function newListId(lists: readonly RelayRow[], now: number): string {
  const base = `l${now.toString(36)}`;
  let id = base;
  for (let n = 1; lists.some((row) => row.t === 'list' && row.id === id); n += 1) id = `${base}-${n}`;
  return id;
}

/** A new list's edit (step 78f2b): its name trimmed (empty: `null`, "Favourites"), a new id, and the channel `key` it starts with (null: none). */
export function newListEdit(lists: readonly RelayRow[], text: string, key: string | null, now: number): RelayEdit {
  const typed = text.trim();
  const name = typed === '' ? null : typed;
  const id = newListId(lists, now);
  return { kind: 'favourite', change: key === null ? { op: 'newList', id, name } : { op: 'newList', id, name, key } };
}

/** The digits an Arabic keyboard types: Arabic-Indic (from U+0660) and Eastern Arabic-Indic (from U+06F0). */
const ARABIC_ZERO = 0x0660;
const EASTERN_ZERO = 0x06f0;

/** `text` with Arabic digits as ASCII ones. */
function asciiDigits(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code >= ARABIC_ZERO && code <= ARABIC_ZERO + 9) out += String(code - ARABIC_ZERO);
    else if (code >= EASTERN_ZERO && code <= EASTERN_ZERO + 9) out += String(code - EASTERN_ZERO);
    else out += char;
  }
  return out;
}

/**
 * A form's edit of a channel (step 78f2a), as the TV's own forms make it: the name trimmed, or the
 * number (digits only, Arabic ones too, 1 to 9999); empty is the provider's (`null`). Null when it
 * changes nothing: the name or the number on show, or empty with no change of the user's. `'bad'`:
 * the number typed isn't one. A list's name (step 78f2b): trimmed, empty is "Favourites" (`null`);
 * null when it is the name on show.
 */
export function formEdit(row: RelayRow, form: LineupForm): RelayEdit | 'bad' | null {
  if (row.t === 'list') {
    if (form.t !== 'name') return null;
    const typed = form.text.trim();
    const name = typed === '' ? null : typed;
    return name === row.name ? null : { kind: 'favourite', change: { op: 'rename', list: row.id, name } };
  }
  if (row.t !== 'item' || (form.t !== 'rename' && form.t !== 'number')) return null;
  const key = row.key;
  const text = (form.t === 'rename' ? form.text : asciiDigits(form.text)).trim();
  if (text === '') {
    if (row.edited !== true) return null;
    return form.t === 'rename' ? { kind: 'channel', change: { op: 'rename', key, name: null } } : { kind: 'channel', change: { op: 'number', key, number: null } };
  }
  if (form.t === 'rename') return text === row.name ? null : { kind: 'channel', change: { op: 'rename', key, name: text } };
  if (!/^[0-9]+$/.test(text)) return 'bad';
  const number = Number(text);
  if (number < 1 || number > RELAY_CHANNEL_NUMBER_MAX) return 'bad';
  return number === row.num ? null : { kind: 'channel', change: { op: 'number', key, number } };
}

/** Whether the edit controls wait: an edit on its way, or its view read again. */
export function editBusy(lineup: RemoteLineup): boolean {
  return lineup.edit.saving || lineup.shelves.some((shelf) => shelf.redo !== null);
}

/** What an edit that went through reads again: each answered shelf of the view on show, up to its rows. */
export function rereadOf(lineup: RemoteLineup): LineupReread[] {
  return lineup.shelves.filter((shelf) => shelf.answered).map((shelf) => ({ of: shelf.of, upto: shelf.rows.length }));
}

/** Whether a re-read's page from `from` with `count` rows is its last: an empty page, the rows it showed, or the TV's total. */
export function rereadLast(from: number, count: number, upto: number, total: number): boolean {
  return count === 0 || from + count >= upto || from + count >= total;
}

/**
 * Why the TV didn't keep this phone as a helper (step 79a3): its user didn't allow it, it has as
 * many helpers as it may, it can't ask now, its lock; no answer came (`failed`); or this browser
 * can't keep the key (`storage`), and nothing went.
 */
export type HelperNote = 'refused' | 'full' | 'busy' | 'locked' | 'failed' | 'storage';

/**
 * "Keep this phone as a helper" on the connected view (step 79a3): the form (`name` as typed, `bad`
 * after a blank one), the ask on its way (`name` as sent), the TV's yes (`done`), or a note.
 */
export interface RemoteHelper {
  readonly step: 'form' | 'asking' | 'done' | 'note';
  readonly name: string;
  readonly bad: boolean;
  readonly note: HelperNote | null;
}

/** A helper's name as the TV gets it: trimmed, 1 to `RELAY_HELPER_NAME_MAX` characters, else null. */
export function helperName(text: string): string | null {
  const name = text.trim();
  return name.length === 0 || name.length > RELAY_HELPER_NAME_MAX ? null : name;
}

/** The kind of phone the browser says it is, for the name the form starts with. */
export function phoneKind(userAgent: string): 'iphone' | 'android' | 'phone' {
  if (/iPhone/.test(userAgent)) return 'iphone';
  return /Android/.test(userAgent) ? 'android' : 'phone';
}

/** Why a typed code didn't open a room: what was typed can't be a code, no TV shows it (or it ended), too many tries, no answer. */
export type RemoteCodeError = 'format' | 'unknown' | 'limited' | 'network';

/** A TV this phone helps, as the helper's page shows it (step 79c1): its record's id, the helper's name for it (null: the platform's), its platform, when it was kept. No keys. */
export interface HelperTvRow {
  readonly id: string;
  readonly name: string | null;
  readonly tv: RelayTvPlatform;
  readonly added: number;
}

/** The list's open form (step 79c1): a rename's field (`text`, `bad` after a blank one), or a forget's question; `busy` while its write goes. */
export interface HelperTvsForm {
  readonly t: 'rename' | 'forget';
  readonly id: string;
  readonly text: string;
  readonly bad: boolean;
  readonly busy: boolean;
}

/** The list's note (step 79c1): this browser won't keep the store, or a rename or a forget wasn't written. */
export type HelperTvsNote = 'storage' | 'failed';

/**
 * Why a helper's connect ended (step 79c1): no TV at the door (Lablo isn't open there), too many
 * rooms or knocks from this network, no relay that answers (or an end this connect's own room
 * can't have), the TV never sat in the room (it may have 3 helpers already), the TV refused the
 * hello (it no longer has this phone), the TV said bye or the room's time ran out, a newer TV.
 */
export type HelperEnd = 'closed' | 'limited' | 'unreachable' | 'silent' | 'removed' | 'over' | 'version';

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
      readonly lineup: RemoteLineup;
      /** "Keep this phone as a helper" in place of the tabs (step 79a3), or null. */
      readonly helper: RemoteHelper | null;
      /** A helper's settings (step 79d2). */
      readonly prefs: RemotePrefs;
      /** A helper's add (step 79d3). */
      readonly add: RemoteAdd;
    }
  | { readonly kind: 'ended'; readonly why: PhoneEndReason }
  /** The helper's page (step 79c1): the TVs this phone helps, a form, a note. */
  | { readonly kind: 'tvs'; readonly rows: readonly HelperTvRow[]; readonly form: HelperTvsForm | null; readonly note: HelperTvsNote | null }
  /** A helper's connect ended (step 79c1); a `removed` TV's "Forget this TV" (step 79c2) waits while the store writes (`busy`), or wasn't written (`failed`). */
  | { readonly kind: 'helperEnded'; readonly why: HelperEnd; readonly forget?: 'busy' | 'failed' };

export interface RemoteState {
  readonly lang: Lang;
  /**
   * The TV's UI language from its hello (step 78h1): two lower-case letters, or null. The page keeps
   * its own language; this marks the TV's own words (the box's label) for a screen reader's voice.
   */
  readonly tvLang: string | null;
  /** The sound buttons the TV takes, from its hello (step 96x); none from an older TV. */
  readonly sound: readonly RelaySoundOp[];
  /** The TV a helper's connect is with (step 79c1), from "Connect" until the list again; null on a QR's or a typed code's session. */
  readonly helping: HelperTvRow | null;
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
  /** The TV's accept: the six digits, the TV's UI language as its hello says it (step 78h1), and its sound buttons (step 96x). */
  | { readonly type: 'hello'; readonly sas: string; readonly lang?: string; readonly sound?: readonly RelaySoundOp[] }
  | { readonly type: 'taken'; readonly sas: string }
  /** The TV's answer to a pad key: taken (acked) or refused (step 78b1). */
  | { readonly type: 'keyAnswer'; readonly taken: boolean }
  /** Its answer to a sound button (step 96x). */
  | { readonly type: 'soundAnswer'; readonly taken: boolean }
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
  /** The TV's answer to a hit's or a channel's tap: opened (null), or why not; shown on the panel it came from. */
  | { readonly type: 'played'; readonly panel: RemotePanel; readonly note: RemoteSearchNote | null }
  /** A lineup view opened (step 78e2): a row's tap, Back, "Try again", or the tab's first read. */
  | { readonly type: 'lineupOpen'; readonly view: LineupView }
  /** "Show more" on a shelf of the view on show. */
  | { readonly type: 'lineupMore'; readonly of: LineupScope }
  /** The TV's rows of `of` from `from`; `total`, the scope's count. */
  | { readonly type: 'lineupAnswer'; readonly of: LineupScope; readonly from: number; readonly total: number; readonly rows: readonly RelayRow[] }
  /** No rows of `of`: the TV said why (`refused`, `missing`), or no answer came (`failed`). */
  | { readonly type: 'lineupNote'; readonly of: LineupScope; readonly note: RemoteSearchNote }
  /** A row's actions opened by its Edit, or closed (null) (step 78f2a). */
  | { readonly type: 'editRow'; readonly row: LineupTarget | null }
  /** A form in place of the row's actions, with its starting text, or back to the actions (null). */
  | { readonly type: 'editForm'; readonly form: { readonly t: LineupForm['t']; readonly text: string } | null }
  /** The form's text as typed. */
  | { readonly type: 'editInput'; readonly text: string }
  /** The form's number isn't one: nothing went. */
  | { readonly type: 'editBad' }
  /** An action's or a form's edit went to the TV. */
  | { readonly type: 'editSent'; readonly act: LineupAct }
  /** The TV's answer to the edit: made (null), or why not; once made, the shelves the controller reads again. */
  | { readonly type: 'edited'; readonly note: RemoteSearchNote | null; readonly reread: readonly LineupReread[] }
  /** The picker's lists as the TV sent them (step 78f2b), or none, and why (`refused`, `failed`). */
  | { readonly type: 'editLists'; readonly rows: readonly RelayRow[] | null; readonly note: RemoteSearchNote | null }
  /** "Keep this phone as a helper" (step 79a3): its form, with the name it starts with. */
  | { readonly type: 'helperOpen'; readonly name: string }
  /** The form's name as typed. */
  | { readonly type: 'helperInput'; readonly name: string }
  /** The form's name is blank: nothing went. */
  | { readonly type: 'helperBad' }
  /** The ask went to the TV with `name` (the form's "Ask the TV", or a note's "Try again"). */
  | { readonly type: 'helperAsked'; readonly name: string }
  /** The TV kept this phone (null), or why not. */
  | { readonly type: 'helperAnswer'; readonly note: HelperNote | null }
  /** Cancel, Back or Done: the tabs again. */
  | { readonly type: 'helperClose' }
  /** A helper's settings read or changed (step 79d2): the `prefs` went to the TV, with what it changes. */
  | { readonly type: 'prefsAsked'; readonly set?: RelayPrefsSet }
  /** The TV's six after it. */
  | { readonly type: 'prefsAnswer'; readonly values: RelayPrefs }
  /** It didn't go: the TV refused it, or no answer came. */
  | { readonly type: 'prefsNote'; readonly note: RemotePrefsNote }
  /** A helper's add form (step 79d3): its kind, a field typed in, the problems a check found. */
  | { readonly type: 'addType'; readonly addType: RemoteAddType }
  | { readonly type: 'addInput'; readonly key: RemoteAddField; readonly value: string }
  | { readonly type: 'addProblems'; readonly problems: FormProblems }
  /** The `add` went to the TV; how it ended. */
  | { readonly type: 'addSent' }
  | { readonly type: 'addEnd'; readonly end: RemoteAddEnd }
  | { readonly type: 'ended'; readonly why: PhoneEndReason }
  /** The helper's page (step 79c1): the TVs as the store gave them, the last kept first (null: the store won't open). */
  | { readonly type: 'tvs'; readonly rows: readonly HelperTvRow[] | null }
  /** A row's Rename (with the name it starts with) or Forget, or Cancel (null). */
  | { readonly type: 'tvsForm'; readonly form: { readonly t: HelperTvsForm['t']; readonly id: string; readonly text: string } | null }
  /** The rename's text as typed. */
  | { readonly type: 'tvsInput'; readonly text: string }
  /** The rename's name is blank: nothing was written. */
  | { readonly type: 'tvsBad' }
  /** The form's write went to the store. */
  | { readonly type: 'tvsSaving' }
  /** The store didn't write it. */
  | { readonly type: 'tvsFailed' }
  /** "Connect" (or "Try again" after an end) with this TV. */
  | { readonly type: 'helperConnect'; readonly tv: HelperTvRow }
  /** The helper's connect ended. */
  | { readonly type: 'helperEnded'; readonly why: HelperEnd };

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

/** What each refused answer was about. */
const REFUSALS = { keyAnswer: 'key', soundAnswer: 'sound', textAnswer: 'text' } as const;

export function initialRemoteState(lang: Lang): RemoteState {
  return { lang, tvLang: null, sound: [], helping: null, view: { kind: 'starting' } };
}

/** A language from the TV's hello as the page marks the TV's words with it: two lower-case letters, else null. */
function tvLangOf(lang: string | undefined): string | null {
  return lang !== undefined && /^[a-z]{2}$/.test(lang) ? lang : null;
}

/** The typed code's field, empty. */
export const CODE_VIEW: RemoteView = { kind: 'code', input: '', busy: false, error: null, retryAfterS: 0 };

/** Whether the client's events move this view: not before the join, after an end, on a bad link, on the code's field or on the helper's list. */
function following(view: RemoteView): boolean {
  return view.kind === 'connecting' || view.kind === 'waiting' || view.kind === 'pairing' || view.kind === 'connected';
}

type TvsView = Extract<RemoteView, { kind: 'tvs' }>;
type TvsEvent = Extract<RemoteEvent, { type: 'tvsForm' | 'tvsInput' | 'tvsBad' | 'tvsSaving' | 'tvsFailed' }>;

/** The helper's list's forms (step 79c1): one at a time, for a TV it shows; nothing moves one whose write is on its way but its answer. */
function listed(state: RemoteState, view: TvsView, event: TvsEvent): RemoteState {
  const form = view.form;
  const put = (changed: Partial<TvsView>): RemoteState => ({ ...state, view: { ...view, ...changed } });
  switch (event.type) {
    case 'tvsForm': {
      const next = event.form;
      if (next === null) return form === null || form.busy ? state : put({ form: null });
      if (form !== null || !view.rows.some((row) => row.id === next.id)) return state;
      return put({ form: { t: next.t, id: next.id, text: next.text, bad: false, busy: false }, note: null });
    }
    case 'tvsInput':
      return form?.t === 'rename' && !form.busy ? put({ form: { ...form, text: event.text, bad: false } }) : state;
    case 'tvsBad':
      return form?.t === 'rename' && !form.busy ? put({ form: { ...form, bad: true } }) : state;
    case 'tvsSaving':
      return form !== null && !form.busy ? put({ form: { ...form, busy: true } }) : state;
    case 'tvsFailed':
      return form?.busy === true ? put({ form: { ...form, busy: false }, note: 'failed' }) : state;
  }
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
      return view.kind === 'bad' || view.kind === 'code' || view.kind === 'tvs' || view.kind === 'helperEnded' ? state : { ...state, view: { kind: 'connecting' } };
    case 'ended':
      return view.kind === 'bad' || view.kind === 'code' || view.kind === 'tvs' || view.kind === 'helperEnded' ? state : { ...state, view: { kind: 'ended', why: event.why } };
    case 'tvs':
      return { ...state, helping: null, view: { kind: 'tvs', rows: event.rows ?? [], form: null, note: event.rows === null ? 'storage' : null } };
    case 'tvsSaving':
      // "Forget this TV" on a removed TV's end (step 79c2): the same write as the list's Forget.
      if (view.kind === 'helperEnded') return view.why === 'removed' && view.forget !== 'busy' ? { ...state, view: { ...view, forget: 'busy' } } : state;
      return view.kind === 'tvs' ? listed(state, view, event) : state;
    case 'tvsFailed':
      if (view.kind === 'helperEnded') return view.forget === 'busy' ? { ...state, view: { ...view, forget: 'failed' } } : state;
      return view.kind === 'tvs' ? listed(state, view, event) : state;
    case 'tvsForm':
    case 'tvsInput':
    case 'tvsBad':
      return view.kind === 'tvs' ? listed(state, view, event) : state;
    case 'helperConnect': {
      const from = (view.kind === 'tvs' && view.form?.busy !== true) || (view.kind === 'helperEnded' && view.forget !== 'busy');
      return from ? { ...state, helping: event.tv, view: { kind: 'connecting' } } : state;
    }
    case 'helperEnded':
      return state.helping !== null && following(view) ? { ...state, view: { kind: 'helperEnded', why: event.why } } : state;
    case 'link': {
      if (!following(view)) return state;
      if (view.kind === 'connected') return { ...state, view: { ...view, link: !event.connected ? 'down' : event.tv ? 'up' : 'away' } };
      // Before the take, any change of the link starts the handshake again.
      return { ...state, view: event.connected && !event.tv ? { kind: 'waiting' } : { kind: 'connecting' } };
    }
    case 'hello':
      return following(view) ? { ...state, tvLang: tvLangOf(event.lang), sound: event.sound ?? [], view: { kind: 'pairing', sas: event.sas } } : state;
    case 'taken':
      return following(view)
        ? { ...state, view: { kind: 'connected', sas: event.sas, link: 'up', refused: null, field: null, typed: '', tab: 'pad', search: EMPTY_SEARCH, lineup: EMPTY_LINEUP, helper: null, prefs: EMPTY_PREFS, add: EMPTY_ADD } }
        : state;
    case 'helperOpen':
    case 'helperInput':
    case 'helperBad':
    case 'helperAsked':
    case 'helperAnswer':
    case 'helperClose':
      return view.kind === 'connected' ? helped(state, view, event) : state;
    case 'keyAnswer':
    case 'soundAnswer':
    case 'textAnswer': {
      if (view.kind !== 'connected') return state;
      const refused: RemoteRefusal | null = event.taken ? null : REFUSALS[event.type];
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
    case 'lineupOpen':
    case 'lineupMore':
    case 'lineupAnswer':
    case 'lineupNote':
      return view.kind === 'connected' ? lined(state, view, event) : state;
    case 'editRow':
    case 'editForm':
    case 'editInput':
    case 'editBad':
    case 'editSent':
    case 'edited':
    case 'editLists':
      return view.kind === 'connected' ? edits(state, view, event) : state;
    case 'played':
      if (view.kind !== 'connected') return state;
      return event.panel === 'search' ? searched(state, view, event) : lined(state, view, event);
    case 'prefsAsked':
    case 'prefsAnswer':
    case 'prefsNote':
      return view.kind === 'connected' ? { ...state, view: { ...view, prefs: prefsAfter(view.prefs, event) } } : state;
    case 'addType':
    case 'addInput':
    case 'addProblems':
    case 'addSent':
    case 'addEnd': {
      if (view.kind !== 'connected') return state;
      const add = addAfter(view.add, event);
      return add === view.add ? state : { ...state, view: { ...view, add } };
    }
    default:
      return view.kind === 'connected' ? searched(state, view, event) : state;
  }
}

type Connected = Extract<RemoteView, { kind: 'connected' }>;

/**
 * A helper's settings after `event` (step 79d2): an ask clears the note and keeps the values on show,
 * with what it changes, until its answer; a note drops what was asked.
 */
function prefsAfter(prefs: RemotePrefs, event: Extract<RemoteEvent, { type: 'prefsAsked' | 'prefsAnswer' | 'prefsNote' }>): RemotePrefs {
  if (event.type === 'prefsAsked') return { values: prefs.values, busy: true, note: null, asked: event.set ?? null };
  if (event.type === 'prefsAnswer') return { values: event.values, busy: false, note: null, asked: null };
  return { values: prefs.values, busy: false, note: event.note, asked: null };
}

/**
 * A helper's add after `event` (step 79d3): nothing moves while one is on its way but its end; an
 * `ok` empties the form for the next source, any other end keeps it to change and send again.
 */
function addAfter(add: RemoteAdd, event: Extract<RemoteEvent, { type: 'addType' | 'addInput' | 'addProblems' | 'addSent' | 'addEnd' }>): RemoteAdd {
  if (event.type === 'addEnd') return add.busy ? { ...(event.end === 'ok' || event.end === 'pin' ? EMPTY_ADD : add), busy: false, end: event.end } : add;
  if (add.busy) return add;
  if (event.type === 'addSent') return { ...add, problems: {}, busy: true, end: null };
  if (event.type === 'addProblems') return { ...add, problems: event.problems };
  if (event.type === 'addType') return { ...add, type: event.addType, problems: {}, end: null };
  const values: FormValues = event.key === 'epg' ? { ...add.values, epg: [event.value] } : { ...add.values, [event.key]: event.value };
  const problems: FormProblems = { ...add.problems };
  delete problems[(event.key === 'epg' ? 'epg0' : event.key) as FieldKey];
  return { ...add, values, problems, end: null };
}
type SearchEvent = Extract<RemoteEvent, { type: 'searchInput' | 'searchMore' | 'searchAnswer' | 'searchNote' | 'played' }>;
type LineupEvent = Extract<RemoteEvent, { type: 'lineupOpen' | 'lineupMore' | 'lineupAnswer' | 'lineupNote' | 'played' }>;
type EditEvent = Extract<RemoteEvent, { type: 'editRow' | 'editForm' | 'editInput' | 'editBad' | 'editSent' | 'edited' | 'editLists' }>;
type HelperEvent = Extract<RemoteEvent, { type: 'helperOpen' | 'helperInput' | 'helperBad' | 'helperAsked' | 'helperAnswer' | 'helperClose' }>;

/** "Keep this phone as a helper" on the connected view (step 79a3): nothing moves it while the ask waits but the TV's answer. */
function helped(state: RemoteState, view: Connected, event: HelperEvent): RemoteState {
  const helper = view.helper;
  const put = (changed: RemoteHelper | null): RemoteState => ({ ...state, view: { ...view, helper: changed } });
  switch (event.type) {
    case 'helperOpen':
      return helper === null ? put({ step: 'form', name: event.name, bad: false, note: null }) : state;
    case 'helperInput':
      return helper?.step === 'form' ? put({ ...helper, name: event.name, bad: false }) : state;
    case 'helperBad':
      return helper?.step === 'form' ? put({ ...helper, bad: true }) : state;
    case 'helperAsked':
      return helper?.step === 'form' || helper?.step === 'note' ? put({ step: 'asking', name: event.name, bad: false, note: null }) : state;
    case 'helperAnswer':
      return helper?.step === 'asking' ? put({ ...helper, step: event.note === null ? 'done' : 'note', note: event.note }) : state;
    case 'helperClose':
      return helper === null || helper.step === 'asking' ? state : put(null);
  }
}

/**
 * The action a form opens from (step 78h1): a list's name is Rename's; a new list's keeps the one
 * before (the picker's, or none at home).
 */
const FORM_ACT: Readonly<Record<LineupForm['t'], LineupAct | null>> = { rename: 'rename', name: 'rename', number: 'number', pick: 'pick', delete: 'delete', new: null };

/** The lineup's edit controls on the connected view (step 78f2a). */
function edits(state: RemoteState, view: Connected, event: EditEvent): RemoteState {
  const lineup = view.lineup;
  const edit = lineup.edit;
  const next = (changed: RemoteLineup): RemoteState => ({ ...state, view: { ...view, lineup: changed } });
  const put = (changed: LineupEdit): RemoteState => next({ ...lineup, edit: changed });
  if (event.type === 'edited') {
    // The shelves the controller reads again: those of its plan on show and already answered.
    let planned = false;
    const shelves = lineup.shelves.map((shelf): LineupShelf => {
      const plan = event.reread.find((r) => sameScope(r.of, shelf.of));
      if (plan === undefined || !shelf.answered) return shelf;
      planned = true;
      return { ...shelf, loading: true, redo: { upto: plan.upto, at: 0 } };
    });
    if (!edit.saving) return planned ? next({ ...lineup, shelves }) : state;
    if (event.note !== null) return next({ ...lineup, shelves, edit: { ...edit, saving: false, note: event.note } });
    // Made: the actions close, but a move's stay on the moved row; the screen reader hears it went.
    const moved = edit.act === 'up' || edit.act === 'down';
    return next({ ...lineup, shelves, edit: moved ? { ...NO_EDIT, row: edit.row, act: edit.act } : NO_EDIT, saved: true });
  }
  if (event.type === 'editLists') {
    // The picker's lists (step 78f2b): kept only while it is open.
    if (edit.form === null || edit.form.t !== 'pick') return state;
    if (event.rows === null) return put({ ...edit, note: event.note });
    const lists: ListRow[] = [];
    for (const row of event.rows) if (row.t === 'list') lists.push(row);
    return put({ ...edit, lists, note: null });
  }
  if (editBusy(lineup)) return state;
  switch (event.type) {
    case 'editRow':
      return put(event.row === null ? NO_EDIT : { ...NO_EDIT, row: event.row });
    case 'editForm':
      if (edit.row === null) return state;
      // Home's "New list" has no actions to go back to: its Cancel closes it (step 78f2b).
      if (event.form === null && edit.row.t === 'new') return put(NO_EDIT);
      // The picker reads the lists afresh each time it opens. A form records the action it opened
      // from, kept when Cancel goes back to the actions, where the focus returns to it (step 78h1).
      return put({
        ...edit,
        form: event.form === null ? null : { t: event.form.t, text: event.form.text, bad: false },
        act: event.form === null ? edit.act : FORM_ACT[event.form.t] ?? edit.act,
        note: null,
        lists: event.form !== null && event.form.t === 'pick' ? null : edit.lists,
      });
    case 'editInput':
      return edit.form === null ? state : put({ ...edit, form: { ...edit.form, text: event.text, bad: false } });
    case 'editBad':
      return edit.form === null ? state : put({ ...edit, form: { ...edit.form, bad: true } });
    case 'editSent':
      return edit.row === null ? state : next({ ...lineup, edit: { ...edit, saving: true, act: event.act, note: null }, saved: false });
  }
}

/** The lineup tab's events on the connected view (step 78e2). */
function lined(state: RemoteState, view: Connected, event: LineupEvent): RemoteState {
  const lineup = view.lineup;
  const next = (changed: RemoteLineup): RemoteState => ({ ...state, view: { ...view, lineup: changed } });
  if (event.type === 'lineupOpen') {
    const shelves = scopesOf(event.view).map((of): LineupShelf => ({ of, rows: [], total: 0, loading: true, answered: false, end: false, redo: null }));
    return next({ view: event.view, shelves, note: null, edit: NO_EDIT, saved: false });
  }
  if (event.type === 'played') return lineup.note === event.note ? state : next({ ...lineup, note: event.note });
  // The rest act on a shelf of the view on show: another view's are dropped.
  const at = lineup.shelves.findIndex((shelf) => sameScope(shelf.of, event.of));
  const shelf = lineup.shelves[at];
  if (shelf === undefined) return state;
  const put = (changed: LineupShelf, note: RemoteSearchNote | null): RemoteState => next({ ...lineup, shelves: lineup.shelves.map((s, i) => (i === at ? changed : s)), note });
  switch (event.type) {
    case 'lineupMore':
      return shelfHasMore(shelf) ? put({ ...shelf, loading: true }, null) : state;
    case 'lineupNote':
      return put({ ...shelf, loading: false, redo: null }, event.note);
    case 'lineupAnswer': {
      const end = event.rows.length === 0;
      const redo = shelf.redo;
      if (redo !== null) {
        // Read again after an edit (step 78f2a): each page replaces its own rows and keeps the rest,
        // until the last, which ends the shelf there. A page out of turn is dropped.
        if (event.from !== redo.at) return state;
        const after = event.from + event.rows.length;
        const last = rereadLast(event.from, event.rows.length, redo.upto, event.total);
        const rows = [...shelf.rows.slice(0, event.from), ...event.rows, ...(last ? [] : shelf.rows.slice(after))];
        return put({ ...shelf, rows, total: event.total, loading: !last, answered: true, end, redo: last ? null : { upto: redo.upto, at: after } }, lineup.note);
      }
      if (event.from === 0) return put({ ...shelf, rows: event.rows, total: event.total, loading: false, answered: true, end }, lineup.note);
      // A page that doesn't follow the rows on show is dropped.
      if (!shelf.answered || event.from !== shelf.rows.length) return state;
      return put({ ...shelf, rows: [...shelf.rows, ...event.rows], total: event.total, loading: false, end }, lineup.note);
    }
  }
}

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
