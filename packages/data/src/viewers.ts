/**
 * Viewer profiles (RELAY step 81a, PLAN-2 §6.9; profile version 10): up to `MAX_VIEWERS` people
 * on one TV, each with a name, a colour and a kind, and with their own favourites, lists, channels
 * played last, movies' places, shows' episodes and what was watched (`VIEWER_FIELDS`).
 *
 * - **The main viewer** is `viewers[0]` (id `MAIN_VIEWER`). Its data are the profile's own fields,
 *   as before version 10, and its player choices `player`'s (`ViewerPrefs`, step 81f), so it keeps
 *   no `data`. It is always an adult, and is never removed:
 *   Settings, and leaving a kids viewer, need an adult.
 * - **Viewers 2 to 5** keep the same fields in their `data`.
 * - **The rest is shared** (sources, guides, channel edits, groups, parental, prayer…) or each
 *   TV's own (the onboarding answers, reminders, what the player keeps), at the top level.
 *
 * Code that reads the top-level fields serves any viewer through `asViewer`, which swaps that
 * viewer's data to the top and keeps the main viewer's in `viewers[0].data`; `fromViewer` swaps
 * them back. A projection saved by mistake loses nothing: every viewer's data is still in it.
 *
 * Imports nothing at run time but parental.ts (which imports nothing), and uses no `Map`, `Set`,
 * regular expression or array spread: the query and sync workers read it.
 */

import type { FavouriteList } from './favourite-lists';
import type { LockRef } from './parental';
import { isLockRef, parentalOf } from './parental';
import type { FavouriteRef, LastChannel, PlayerMemoryDoc, ProfileDoc, ShowProgress, WatchProgress } from './profile';
import type { WatchedEntry } from './watched';

/** Through this file for startup.js, which carries its own copy of it and of parental.ts: Settings › "Viewers" reads whether a PIN is set (step 81d2a). */
export { parentalOf };

/** The most viewers a TV keeps, the main one among them. */
export const MAX_VIEWERS = 5;
/** The colours a viewer can take (indexes into the UI's palette). */
export const VIEWER_COLOURS = 8;
/** The pictures a viewer can take in place of its letter (step 96w; indexes into the UI's drawings). */
export const VIEWER_AVATARS = 32;
/** The longest name a viewer keeps, in UTF-16 code units. */
export const VIEWER_NAME_MAX = 20;
/** The main viewer's id (`viewers[0]`). */
export const MAIN_VIEWER = 'main';
/** A viewer's id: 1 to 16 lower-case letters or digits (sync keys a viewer's items by `<id>/`). */
export const VIEWER_ID_MAX = 16;
/**
 * The `kv` record of who's watching on this TV (step 81b1): a viewer's id, kept and read by the
 * query worker (`setViewer`, `viewer`). This TV's own: never synced or backed up. No record, or an
 * id that is no viewer any more, is the main viewer.
 */
export const VIEWER_KEY = 'viewer';

/**
 * What viewers 2 to 5 keep at most (step 81a; step 81b holds edits to them): half the main
 * viewer's favourites, lists, places and shows, as many channels played last (`MAX_CHANNELS`), the
 * same list size (`MAX_LIST_ITEMS`). So five viewers, each at every cap, and a large household's
 * shared parts back up in one plaintext with room to spare (viewers.test.ts' large household:
 * about 294 KB of the ciphertext's 383 KB; at the main viewer's caps, five were 452 KB). Step 92b
 * raised the channels played last to 50 for every viewer (the Live screen's "Recently watched"):
 * about 297 KB. Step 92c added what was watched, half the main viewer's too: about 307 KB, under
 * the test's 85 % of the room (326 KB).
 */
export const VIEWER_CAPS: ViewerCaps = { favourites: 500, lists: 10, listItems: 300, progress: 250, shows: 100, channels: 50, watched: 100 };

/** What a viewer keeps at most of its own (profile.ts' `viewerCaps`: the main viewer's `PROFILE_CAPS`, the others' `VIEWER_CAPS`). */
export type ViewerCaps = { favourites: number; lists: number; listItems: number; progress: number; shows: number; channels: number; watched: number };

export type ViewerKind = 'adult' | 'kids';

/** What each viewer has of its own: the main viewer's at the profile's top level, the others' in `data`. */
export type ViewerData = {
  favourites: FavouriteRef[];
  /** Absent: no lists of its own (as the profile's own field). */
  favouriteLists?: FavouriteList[];
  progress: Record<string, WatchProgress>;
  shows: Record<string, ShowProgress>;
  channels: LastChannel[];
  /** What it watched (step 92c, watched.ts). Absent: nothing yet (as the profile's own field). */
  watched?: WatchedEntry[];
  /** Its player choices (step 81f). Absent: none set. */
  prefs?: ViewerPrefs;
  /** What it searched for (step 96p3, searches.ts). Absent: nothing yet (as the profile's own field). This TV's only. */
  searches?: string[];
};

/**
 * A viewer's own player choices (step 81f): the subtitles' size and language, the audio language,
 * and the captions' background and colour, each absent when never set (main checks each value on
 * read). The main viewer's are the profile's `player.subtitleSize`, `audioLang`, `subtitleLang`,
 * `options.captionBg` and `options.captionColor`; the rest of `player` (the buffer, the clock, the
 * picture, Larger text, the last channel, the containers and track choices…) stays each TV's.
 */
export type ViewerPrefs = { subtitleSize?: string; audioLang?: string; subtitleLang?: string; captionBg?: string; captionColor?: string };

/** `ViewerPrefs`' fields, each with whether the main viewer's is in `player.options` (else in `player`). */
const PREFS: readonly (readonly [keyof ViewerPrefs, boolean])[] = [
  ['subtitleSize', false],
  ['audioLang', false],
  ['subtitleLang', false],
  ['captionBg', true],
  ['captionColor', true],
];

/** A kids viewer's allow-list: its own lists by id, and the groups it may open (step 81b). */
export type KidsAllow = { lists: string[]; groups: LockRef[] };

export type Viewer = {
  id: string;
  /** `null`: the UI's default name, in its language. */
  name: string | null;
  colour: number;
  /** Its picture (step 96w), one of `VIEWER_AVATARS`. Absent: its name's first letter. */
  avatar?: number;
  kind: ViewerKind;
  /** Viewers 2 to 5 only (absent: nothing of its own yet). */
  data?: ViewerData;
  /** Kids viewers only. */
  kids?: KidsAllow;
};

/** The profile's fields that are each viewer's own, in a stored document's order. */
export const VIEWER_FIELDS: readonly (keyof ViewerData)[] = ['favourites', 'favouriteLists', 'progress', 'shows', 'channels', 'watched', 'searches'];

/**
 * The fields of `VIEWER_FIELDS` that are lists a viewer may lack (no field until the first), in a
 * stored document's order: read, copied and written in one loop each (the query worker's budget).
 */
const OPTIONAL_LISTS = ['favouriteLists', 'watched', 'searches'] as const;

/** The main viewer as version 10's migration adds it: no name yet, the first colour. */
export function mainViewer(): Viewer {
  return { id: MAIN_VIEWER, name: null, colour: 0, kind: 'adult' };
}

/** Whether `value` is a viewer's id: 1 to `VIEWER_ID_MAX` ASCII lower-case letters or digits. */
export function isViewerId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > VIEWER_ID_MAX) return false;
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57))) return false;
  }
  return true;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A viewer's name as kept: trimmed, cut to `VIEWER_NAME_MAX`, `null` for none or blank. */
export function nameOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name === '' ? null : name.length > VIEWER_NAME_MAX ? name.slice(0, VIEWER_NAME_MAX) : name;
}

/** Whether `value` is an index into a list of `count` (the colours, the pictures). */
function isIndex(value: unknown, count: number): value is number {
  return typeof value === 'number' && value % 1 === 0 && value >= 0 && value < count;
}

/** A viewer's colour as kept: the first for one that isn't. */
export function colourOf(value: unknown): number {
  return isIndex(value, VIEWER_COLOURS) ? value : 0;
}

/** Gives `viewer` the picture `value` as kept (step 96w), or takes its own off for one that isn't. */
export function setAvatar(viewer: object, value: unknown): void {
  const entry = viewer as { avatar?: number };
  if (isIndex(value, VIEWER_AVATARS)) entry.avatar = value;
  else delete entry.avatar;
}

/** A viewer's data as stored, each field of the wrong type read as empty. Copies the containers only. */
function dataOf(value: unknown): ViewerData {
  const stored = isObject(value) ? value : {};
  const data: ViewerData = {
    favourites: Array.isArray(stored['favourites']) ? (stored['favourites'].slice() as FavouriteRef[]) : [],
    progress: isObject(stored['progress']) ? ({ ...stored['progress'] } as Record<string, WatchProgress>) : {},
    shows: isObject(stored['shows']) ? ({ ...stored['shows'] } as Record<string, ShowProgress>) : {},
    channels: Array.isArray(stored['channels']) ? (stored['channels'].slice() as LastChannel[]) : [],
  };
  for (const key of OPTIONAL_LISTS) {
    const list = stored[key];
    if (Array.isArray(list)) (data as Record<string, unknown>)[key] = list.slice();
  }
  const prefs = prefsIn(stored['prefs'], false);
  if (prefs !== null) data.prefs = prefs;
  return data;
}

const own = (o: Record<string, unknown>, key: string): unknown => (Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined);

/**
 * The player choices in `value`: a viewer's stored `prefs` (`player` false), or the main viewer's
 * in a profile's `player` (true: those in `options` read from there). Strings only; `null` for none.
 */
function prefsIn(value: unknown, player: boolean): ViewerPrefs | null {
  if (!isObject(value)) return null;
  const options: unknown = player ? value['options'] : value;
  let prefs: ViewerPrefs | null = null;
  for (let i = 0; i < PREFS.length; i += 1) {
    const key = PREFS[i]![0];
    const from = PREFS[i]![1] ? options : value;
    const pref = isObject(from) ? own(from, key) : undefined;
    if (typeof pref !== 'string') continue;
    if (prefs === null) prefs = {};
    prefs[key] = pref;
  }
  return prefs;
}

/**
 * `player` with `prefs` as the viewer's choices (step 81f), the rest of it as it was: a new
 * object, or `player` itself when neither it nor `prefs` has any. A choice `prefs` lacks is taken
 * away (`subtitleSize` back to `null`). `options` left with nothing is taken away too, unless it
 * was stored empty: so a swap there and back gives `player` as it was. (Except one case, which
 * reads the same: an empty `options` comes back absent once another viewer's caption was in it.)
 */
function withPrefs(player: PlayerMemoryDoc, prefs: ViewerPrefs | undefined): PlayerMemoryDoc {
  if (prefs === undefined && prefsIn(player, true) === null) return player;
  const next: PlayerMemoryDoc = { ...player, subtitleSize: null };
  const stored: unknown = player.options;
  const options: Record<string, string> = isObject(stored) ? ({ ...stored } as Record<string, string>) : {};
  for (let i = 0; i < PREFS.length; i += 1) {
    const key = PREFS[i]![0];
    const into = (PREFS[i]![1] ? options : next) as Record<string, unknown>;
    const pref = prefs === undefined ? undefined : prefs[key];
    if (pref !== undefined) into[key] = pref;
    else if (key !== 'subtitleSize') delete into[key];
  }
  if (Object.keys(options).length > 0 || (isObject(stored) && Object.keys(stored).length === 0)) next.options = options;
  else delete next.options;
  return next;
}

/** A kids viewer's allow-list as kept: list ids once each, valid groups; anything else read as empty. */
export function kidsOf(value: unknown): KidsAllow {
  const stored = isObject(value) ? value : {};
  const lists: string[] = [];
  const groups: LockRef[] = [];
  const storedLists = Array.isArray(stored['lists']) ? stored['lists'] : [];
  for (let i = 0; i < storedLists.length; i += 1) {
    const id: unknown = storedLists[i];
    if (typeof id === 'string' && id !== '' && lists.indexOf(id) === -1) lists.push(id);
  }
  const storedGroups = Array.isArray(stored['groups']) ? stored['groups'] : [];
  for (let i = 0; i < storedGroups.length; i += 1) {
    const group: unknown = storedGroups[i];
    if (isLockRef(group)) groups.push({ src: group.src, kind: group.kind, name: group.name });
  }
  return { lists, groups };
}

/**
 * The viewers of a profile document of any version, the main one first: before version 10, or
 * with no readable list, the main viewer alone.
 *
 * - The main viewer's name, colour and picture are read; it is always `MAIN_VIEWER`, an adult, with no
 *   `data` or `kids`.
 * - Another entry is left out (it stays in the document) when it isn't an object, its id isn't a
 *   viewer's id or is one already read (`MAIN_VIEWER` among them), or its kind is neither: a kind
 *   read wrong would let a child into Settings, or an adult into a kids viewer.
 * - A name that isn't a string, or is blank, is `null`; a longer one is cut to `VIEWER_NAME_MAX`. A
 *   colour that isn't one is the first, a picture that isn't one is none.
 * - At most `MAX_VIEWERS`.
 */
export function viewersOf(doc: unknown): Viewer[] {
  const stored = isObject(doc) ? doc['viewers'] : undefined;
  const main = mainViewer();
  if (!Array.isArray(stored) || stored.length === 0) return [main];
  const first: unknown = stored[0];
  if (isObject(first)) {
    main.name = nameOf(first['name']);
    main.colour = colourOf(first['colour']);
    setAvatar(main, first['avatar']);
  }
  const out: Viewer[] = [main];
  const at = readable(stored);
  for (let r = 0; r < at.length; r += 1) out.push(readViewer(stored[at[r]!] as Record<string, unknown>));
  return out;
}

/**
 * Whether a start as an adult asks the PIN (step 96u): one is set, "Ask the PIN for adult profiles"
 * is on, and the household has a kids viewer. The one rule of the query worker (`setViewer`) and
 * of the start's picker ("Who's watching?").
 */
export function asksAtStart(doc: unknown): boolean {
  const state = parentalOf(doc);
  return state.pin !== null && state.adults && viewersOf(doc).some((v) => v.kind === 'kids');
}

/** An entry `readable` keeps, read (its data and allow-list copied). */
function readViewer(entry: Record<string, unknown>): Viewer {
  const kind = entry['kind'] as ViewerKind;
  const viewer: Viewer = { id: entry['id'] as string, name: nameOf(entry['name']), colour: colourOf(entry['colour']), kind, data: dataOf(entry['data']) };
  if (kind === 'kids') viewer.kids = kidsOf(entry['kids']);
  setAvatar(viewer, entry['avatar']);
  return viewer;
}

/**
 * `doc`'s stored viewers with `change` applied to each of viewers 2 to 5 that `viewersOf` reads,
 * for the code that changes every viewer's data at once (step 81b1: a refresh's re-match, a
 * source's removal). `change` gets the viewer as read and answers it changed, or `null` for no
 * change; only its `data` and `kids` are written back, over the entry as stored. `null` when it
 * changes none. `doc` is a document as stored, never a viewer's view (its main viewer's data
 * would be left out).
 */
export function eachViewer(doc: ProfileDoc, change: (viewer: Viewer) => Viewer | null): Viewer[] | null {
  const stored: unknown = (doc as { viewers?: unknown }).viewers;
  if (!Array.isArray(stored)) return null;
  const at = readable(stored);
  let next: unknown[] | null = null;
  for (let r = 0; r < at.length; r += 1) {
    const entry = stored[at[r]!] as Record<string, unknown>;
    const changed = change(readViewer(entry));
    if (changed === null) continue;
    const out: Record<string, unknown> = { ...entry };
    if (changed.data !== undefined) out['data'] = changed.data;
    if (changed.kids !== undefined) out['kids'] = changed.kids;
    if (next === null) next = stored.slice();
    next[at[r]!] = out;
  }
  return next as Viewer[] | null;
}

/**
 * Viewer `id`'s allow-list in `doc`, a document as stored (step 81e1): `null` for an adult, the
 * main viewer, or an id `viewersOf` doesn't read.
 */
export function kidsAllowOf(doc: unknown, id: string): KidsAllow | null {
  const viewers = viewersOf(doc);
  for (let v = 0; v < viewers.length; v += 1) if (viewers[v]!.id === id) return viewers[v]!.kids ?? null;
  return null;
}

/**
 * `doc`'s stored viewers with the lists that kids viewer `id` made by its own edit added to its
 * allow-list (step 81e1): the ids in `after`, its lists after the edit, that `before` didn't
 * have. Such a list holds only what the viewer already sees (its reads keep to its allow-list),
 * and one left out would leave its rail at once. `null` when it adds none, or `id` isn't a kids
 * viewer. Only `kids` is written back: the viewer's data stays as stored.
 */
export function allowNewLists(doc: ProfileDoc, id: string, before: readonly FavouriteList[], after: readonly FavouriteList[]): Viewer[] | null {
  return eachViewer(doc, (viewer) => {
    if (viewer.id !== id || viewer.kids === undefined) return null;
    const lists = viewer.kids.lists.slice();
    for (let a = 0; a < after.length; a += 1) {
      const list = after[a]!.id;
      if (lists.indexOf(list) !== -1) continue;
      let had = false;
      for (let b = 0; b < before.length; b += 1) if (before[b]!.id === list) had = true;
      if (!had) lists.push(list);
    }
    if (lists.length === viewer.kids.lists.length) return null;
    return { id: viewer.id, name: viewer.name, colour: viewer.colour, kind: viewer.kind, kids: { lists, groups: viewer.kids.groups } };
  });
}

/** A change to the viewers themselves (step 81d1: Settings › "Viewers"), the query worker's `viewer` edit. */
export type ViewerChange =
  /** A new viewer, last, with nothing of its own yet: an adult, or a kids one (step 96v) with nothing allowed. The page makes its id. */
  | { op: 'add'; id: string; name: string | null; colour: number; kind?: ViewerKind }
  /** A new name (`null` or blank: the UI's default name). */
  | { op: 'name'; id: string; name: string | null }
  | { op: 'colour'; id: string; colour: number }
  /** A picture in place of its letter (step 96w), or `null`: the letter again. */
  | { op: 'avatar'; id: string; avatar: number | null }
  /** Kids or adult (viewers 2 to 5): a new kids viewer's allow-list is empty, an adult keeps none. */
  | { op: 'kind'; id: string; kind: ViewerKind }
  /** A kids viewer's allow-list, whole (read as `viewersOf` reads one). */
  | { op: 'kids'; id: string; kids: KidsAllow }
  /** Viewer 2 to 5 goes, with everything of its own. */
  | { op: 'remove'; id: string };

/**
 * `doc`'s stored viewers with `change` applied (step 81d1), or `null` when it changes nothing or
 * is refused. `doc` is a document as stored, never a viewer's view; `watching` is the id of the
 * viewer watching on this TV.
 *
 * - **Add:** refused when the TV has `MAX_VIEWERS`, for an id that isn't a viewer's or that a
 *   stored entry has (the main viewer's among them), for a colour or a kind that isn't one, and
 *   for a kids viewer while no PIN is set (step 96v).
 * - **Name, colour and picture:** any viewer `viewersOf` reads, the main one and the one watching among
 *   them. The name is kept as `viewersOf` reads it (trimmed, cut, blank as `null`).
 * - **Kind, allow-list and removal:** never the main viewer, never the one watching (a kids viewer
 *   can't free itself, and the app's viewer never goes from under it). A kids viewer is refused
 *   while no PIN is set (leaving kids asks for it); an allow-list only on a kids viewer.
 *
 * Copies the list and the entry it changes, never the others.
 */
export function applyViewerChange(doc: ProfileDoc, change: ViewerChange, watching: string): Viewer[] | null {
  const raw: unknown = (doc as { viewers?: unknown }).viewers;
  const stored: unknown[] = Array.isArray(raw) ? raw.slice() : [mainViewer()];
  // (An empty list too: its first entry is `undefined`.)
  if (!isObject(stored[0])) stored[0] = mainViewer();
  const id = change.id;
  if (change.op === 'add') {
    if (readable(stored).length >= MAX_VIEWERS - 1 || !isViewerId(id) || id === MAIN_VIEWER || !isIndex(change.colour, VIEWER_COLOURS)) return null;
    for (let i = 0; i < stored.length; i += 1) {
      const entry: unknown = stored[i];
      if (isObject(entry) && entry['id'] === id) return null;
    }
    const added: Record<string, unknown> = { id, name: nameOf(change.name), colour: change.colour, kind: 'adult' };
    if (change.kind !== undefined && !asKind(doc, added, change.kind)) return null;
    stored.push(added);
    return stored as Viewer[];
  }
  const at = id === MAIN_VIEWER ? 0 : storedIndex(stored, id);
  if (at === -1) return null;
  const entry: Record<string, unknown> = { ...(stored[at] as Record<string, unknown>) };
  if (change.op === 'name') {
    const name = nameOf(change.name);
    if (name === nameOf(entry['name'])) return null;
    entry['name'] = name;
  } else if (change.op === 'colour') {
    if (!isIndex(change.colour, VIEWER_COLOURS) || change.colour === colourOf(entry['colour'])) return null;
    entry['colour'] = change.colour;
  } else if (change.op === 'avatar') {
    const was = entry['avatar'];
    setAvatar(entry, change.avatar);
    // (One that isn't a picture is refused, never read as "none".)
    if (entry['avatar'] === was || (change.avatar !== null && entry['avatar'] === undefined)) return null;
  } else if (at === 0 || id === watching) {
    return null;
  } else if (change.op === 'remove') {
    stored.splice(at, 1);
    return stored as Viewer[];
  } else if (change.op === 'kind') {
    if (change.kind === entry['kind'] || !asKind(doc, entry, change.kind)) return null;
  } else {
    if (entry['kind'] !== 'kids') return null;
    entry['kids'] = kidsOf(change.kids);
  }
  stored[at] = entry;
  return stored as Viewer[];
}

/** Makes `entry` a viewer of `kind`: a kids one with nothing allowed, an adult with no allow-list. `false`: no such kind, or kids while no PIN is set. */
function asKind(doc: ProfileDoc, entry: Record<string, unknown>, kind: ViewerKind): boolean {
  if ((kind !== 'adult' && kind !== 'kids') || (kind === 'kids' && parentalOf(doc).pin === null)) return false;
  entry['kind'] = kind;
  if (kind === 'kids') entry['kids'] = { lists: [], groups: [] };
  else delete entry['kids'];
  return true;
}

/** The indexes in `stored` of the entries after the first that `viewersOf` reads, in order (at most `MAX_VIEWERS - 1`). */
function readable(stored: readonly unknown[]): number[] {
  const at: number[] = [];
  const seen: Record<string, true> = Object.create(null) as Record<string, true>;
  seen[MAIN_VIEWER] = true;
  for (let i = 1; i < stored.length && at.length < MAX_VIEWERS - 1; i += 1) {
    const entry: unknown = stored[i];
    if (!isObject(entry)) continue;
    const id = entry['id'];
    const kind = entry['kind'];
    if (!isViewerId(id) || seen[id] === true || (kind !== 'adult' && kind !== 'kids')) continue;
    seen[id] = true;
    at.push(i);
  }
  return at;
}

/** The index in `stored` of the entry `viewersOf` reads as viewer `id`, or -1. */
function storedIndex(stored: readonly unknown[], id: string): number {
  const at = readable(stored);
  for (let r = 0; r < at.length; r += 1) if ((stored[at[r]!] as Record<string, unknown>)['id'] === id) return at[r]!;
  return -1;
}

/** `doc`'s own fields of `VIEWER_FIELDS` as a viewer's data (no `favouriteLists`, `watched` or `searches` when it has none). */
function topData(doc: ProfileDoc): ViewerData {
  const data: ViewerData = { favourites: doc.favourites, progress: doc.progress, shows: doc.shows, channels: doc.channels };
  for (const key of OPTIONAL_LISTS) if (doc[key] !== undefined) (data as Record<string, unknown>)[key] = doc[key];
  const prefs = prefsIn(doc.player, true);
  if (prefs !== null) data.prefs = prefs;
  return data;
}

/** `doc` with `data` as its own fields of `VIEWER_FIELDS`, its player choices among them. */
function withTop(doc: ProfileDoc, data: ViewerData): ProfileDoc {
  const next: ProfileDoc = { ...doc, favourites: data.favourites, progress: data.progress, shows: data.shows, channels: data.channels };
  for (const key of OPTIONAL_LISTS) {
    if (data[key] === undefined) delete next[key];
    else (next as Record<string, unknown>)[key] = data[key];
  }
  next.player = withPrefs(doc.player, data.prefs);
  return next;
}

/** `entry` (an object) with `data` in place, or without it when `data` is `undefined`. */
function withData(entry: unknown, data: ViewerData | undefined): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(entry as Record<string, unknown>) };
  if (data === undefined) delete next['data'];
  else next['data'] = data;
  return next;
}

/**
 * The profile as viewer `id` sees it: its data as the profile's own fields, the main viewer's kept
 * in `viewers[0].data`, the shared and per-TV fields as they are. The main viewer's is `doc`
 * itself; a viewer `viewersOf` doesn't read, `null`. Copies nothing it doesn't change.
 */
export function asViewer(doc: ProfileDoc, id: string): ProfileDoc | null {
  if (id === MAIN_VIEWER) return doc;
  const stored: unknown = (doc as { viewers?: unknown }).viewers;
  if (!Array.isArray(stored) || !isObject(stored[0])) return null;
  const at = storedIndex(stored, id);
  if (at === -1) return null;
  const viewers = stored.slice();
  viewers[0] = withData(stored[0], topData(doc));
  viewers[at] = withData(stored[at], undefined);
  const next = withTop(doc, dataOf((stored[at] as Record<string, unknown>)['data']));
  next.viewers = viewers as ProfileDoc['viewers'];
  return next;
}

/** `doc`'s stored entries that `viewersOf` reads as viewers 2 to 5, in order, as stored (step 81g4: sync's apply keeps each one's data). */
export function viewerEntries(doc: ProfileDoc): Record<string, unknown>[] {
  const stored: unknown = (doc as { viewers?: unknown }).viewers;
  if (!Array.isArray(stored)) return [];
  return readable(stored).map((at) => stored[at] as Record<string, unknown>);
}

/** The ids of viewers 2 to 5 that `asViewer` serves, in order (step 81g3: the ones sync carries). */
export function viewerIds(doc: ProfileDoc): string[] {
  const stored: unknown = (doc as { viewers?: unknown }).viewers;
  if (!Array.isArray(stored) || !isObject(stored[0])) return [];
  return readable(stored).map((at) => (stored[at] as Record<string, unknown>)['id'] as string);
}

/**
 * `asViewer`'s inverse: the profile as stored from viewer `id`'s view of it, with what that
 * viewer changed of its own in its `data` and any change to the shared fields kept. Throws when
 * `projected` isn't such a view (the main viewer's data isn't in `viewers[0].data`).
 */
export function fromViewer(projected: ProfileDoc, id: string): ProfileDoc {
  if (id === MAIN_VIEWER) return projected;
  const stored: unknown = (projected as { viewers?: unknown }).viewers;
  const first: unknown = Array.isArray(stored) ? stored[0] : undefined;
  if (!Array.isArray(stored) || !isObject(first) || !isObject(first['data'])) throw new Error('fromViewer: not a view of the profile');
  const at = storedIndex(stored, id);
  if (at === -1) throw new Error('fromViewer: no such viewer');
  const viewers = stored.slice();
  viewers[0] = withData(first, undefined);
  viewers[at] = withData(stored[at], topData(projected));
  const next = withTop(projected, dataOf(first['data']));
  next.viewers = viewers as ProfileDoc['viewers'];
  return next;
}
