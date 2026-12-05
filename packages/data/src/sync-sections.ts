/**
 * Sync across TVs: the sections out of the profile and back (ADR-018 §A, §E and §F; RELAY step
 * 80d). Pure: no I/O, no clock, no crypto (the id map's HMACs are the caller's, step 80d2).
 *
 * - A section's **values** are what the merge compares: its items' fields and its registers'
 *   values, in the household's ids, without `t`. The sync state (step 80d3) diffs them against
 *   the document it last pulled or pushed and stamps what differs.
 * - **Ids are the household's** (§F): a content key's source is the source's `sid`, a list is its
 *   `lid`. The profile keeps this TV's own (`s1`, `l1`), so no content key changes (ADR-009).
 * - **Pending:** a household item whose source or list this TV doesn't map stays out of the
 *   profile, and in the sync state's base: absent here counts as unchanged, so the household keeps
 *   it, and this TV never tombstones it (`representable`). It is applied once a source with that
 *   `sid` arrives. A local item whose source has no `sid` yet stays in the profile as it is.
 * - **What a TV keeps to itself** stays out of the values, and an apply keeps this TV's copy: a
 *   favourite's `missingSince` (this TV's catalog), its `src` (the key has it), a recent
 *   channel's catalog `item` (its link may hold a login; `applySection`'s `itemOf` finds it).
 * - **Recent never tombstones** (80d3): channels leave only by the cap.
 * - **The pool after an apply is what the lists hold** (the profile's rule), so a favourite whose
 *   last list went on another TV goes here too. Apply `fav` first: it adds the household's new
 *   lists to the ids, which `recent` reads.
 *
 * The documents' ids (`<kind>:<rest>`, `@lablo/core/sync-merge`):
 * - `fav`: `f:<key>` a favourite of the pool; `l:<lid>` a list, named by the register `ln:<lid>`
 *   (`null`: the catalog's "Favourites") and ordered by `lo:<lid>` (its keys); `m:<lid>:<key>` a
 *   list's member; the register `lists` orders the lists (their lids).
 * - `watch`: `p:<key>` a movie's or episode's place; `s:<key>` a show's last episode.
 * - `recent`: `c:<key>` a channel played last.
 *
 * Worker code: no `split`, `Map` or `Set`; ids that are Object.prototype's names are own
 * properties.
 */

import type { CatalogItem, ContentKind } from '@lablo/core';
import type { SyncDoc, SyncItem, SyncLayout, SyncMember } from '@lablo/core/sync-merge';
import { orderedIds } from '@lablo/core/sync-merge';
import type { FavouriteList } from './favourite-lists';
import { MAX_FAVOURITES, MAX_FAVOURITE_LISTS, MAX_LIST_ITEMS, favouriteListsOf, isListId, isListName } from './favourite-lists';
import type { FavouriteRef, LastChannel, ProfileDoc, ShowProgress, WatchProgress } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, MAX_SHOWS, isShowProgress, isWatchProgress } from './profile';

/** The sections this module builds so far (step 80d1; 80d2 adds the other four). */
export type SectionName = 'fav' | 'watch' | 'recent';

/**
 * This TV's ids to the household's (ADR-018 §F). A household id maps back to the first local id
 * that claims it (80d2's map never gives one twice).
 */
export interface SyncIds {
  /** Source ids to their `sid`. */
  readonly sources: Readonly<Record<string, string>>;
  /** Favourites lists' ids to their `lid`. */
  readonly lists: Readonly<Record<string, string>>;
  /** User guides' ids to their guide `sid` (step 80d2). */
  readonly guides: Readonly<Record<string, string>>;
}

/** A section's items' fields and registers' values, in household ids, without `t`. */
export interface SectionValues {
  readonly items: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly registers: Readonly<Record<string, unknown>>;
}

export interface ApplyOptions {
  /**
   * The catalog item of a recent channel this TV doesn't have yet, by its local key (`null`: not
   * found, the channel is left out until it is). Without it, only channels already here apply.
   */
  readonly itemOf?: (key: string) => CatalogItem | null;
}

/** The profile with a section applied, and the ids with the lists it added. */
export interface Applied {
  readonly profile: ProfileDoc;
  readonly ids: SyncIds;
}

/** The merge's layout per section: the caps (data's `MAX_*`) and fav's lists. */
export const SECTION_LAYOUTS: Readonly<Record<SectionName, SyncLayout>> = {
  fav: {
    caps: [
      { kind: 'f', max: MAX_FAVOURITES },
      { kind: 'l', max: MAX_FAVOURITE_LISTS },
      { kind: 'm', max: MAX_LIST_ITEMS, perGroup: true },
    ],
    groups: { kind: 'l', name: 'ln', members: ['m'], registers: ['lo'], orders: ['lists'] },
  },
  watch: {
    caps: [
      { kind: 'p', max: MAX_PROGRESS },
      { kind: 's', max: MAX_SHOWS },
    ],
  },
  recent: { caps: [{ kind: 'c', max: MAX_CHANNELS }] },
};

const hasOwn = Object.prototype.hasOwnProperty;

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return hasOwn.call(record, key) ? record[key] : undefined;
}

/** `record[key] = value` as an own property, whatever the key. */
function put<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
}

function table<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** `map` the other way round: each value to the first key that has it. */
function invert(map: Readonly<Record<string, string>>): Record<string, string> {
  const out = table<string>();
  for (const key of Object.keys(map)) {
    const value = map[key] as string;
    if (out[value] === undefined) out[value] = key;
  }
  return out;
}

/**
 * A content key (`x:<src>:…`, `m:<src>:…`) with its source mapped by `map`, or `null` when it isn't
 * one or its source isn't in `map`.
 */
function swapSource(key: string, map: Readonly<Record<string, string>>): string | null {
  if (key.indexOf('x:') !== 0 && key.indexOf('m:') !== 0) return null;
  const end = key.indexOf(':', 2);
  if (end < 3) return null;
  const to = own(map, key.slice(2, end));
  return to === undefined ? null : key.slice(0, 2) + to + key.slice(end);
}

/** A local content key in household ids (`null`: its source has no `sid` here). */
export function householdKey(key: string, ids: SyncIds): string | null {
  return swapSource(key, ids.sources);
}

/** A household content key in this TV's ids (`null`: no source here has its `sid`). */
export function localKey(key: string, ids: SyncIds): string | null {
  return swapSource(key, invert(ids.sources));
}

/** An id's text after its kind (`f:<key>` gives the key), or `null` for another kind. */
function after(id: string, kind: string): string | null {
  return id.indexOf(kind + ':') === 0 ? id.slice(kind.length + 1) : null;
}

/** A member id's gid and the rest (`m:<lid>:<key>`), or `null`. */
function member(id: string, kind: string): { gid: string; rest: string } | null {
  const rest = after(id, kind);
  if (rest === null) return null;
  const at = rest.indexOf(':');
  return at < 1 ? null : { gid: rest.slice(0, at), rest: rest.slice(at + 1) };
}

/**
 * Whether this TV can hold the household's item `id` of `section`: its source and list map to
 * this TV's. The sync state never tombstones an item it can't hold (it is pending here).
 */
export function representable(section: SectionName, id: string, ids: SyncIds): boolean {
  const sources = invert(ids.sources);
  const key = (k: string | null): boolean => k !== null && swapSource(k, sources) !== null;
  const kind = id.slice(0, id.indexOf(':'));
  if (section === 'fav') {
    if (kind === 'f') return key(after(id, 'f'));
    if (kind === 'l') return own(invert(ids.lists), after(id, 'l') as string) !== undefined;
    if (kind === 'm') {
      const m = member(id, 'm');
      return m !== null && own(invert(ids.lists), m.gid) !== undefined && key(m.rest);
    }
    return false;
  }
  if (section === 'watch') return (kind === 'p' || kind === 's') && key(after(id, kind));
  return kind === 'c' && key(after(id, 'c'));
}

/** A section's values from the profile (see the header). */
export function sectionValues(profile: ProfileDoc, section: SectionName, ids: SyncIds): SectionValues {
  if (section === 'fav') return favValues(profile, ids);
  if (section === 'watch') return watchValues(profile, ids);
  return recentValues(profile, ids);
}

/**
 * The profile with `doc`'s live entries in place of the section's mapped ones (see the header).
 * What this TV can't map back stays as it is in the profile; what it keeps to itself is kept.
 * Fields that aren't what this version keeps are left out, as a malformed profile is read.
 */
export function applySection(profile: ProfileDoc, section: SectionName, doc: SyncDoc, ids: SyncIds, options: ApplyOptions = {}): Applied {
  if (section === 'fav') return applyFav(profile, doc, ids);
  if (section === 'watch') return { profile: applyWatch(profile, doc, ids), ids };
  return { profile: applyRecent(profile, doc, ids, options), ids };
}

// ---- fav ----

function favFields(fav: FavouriteRef): Record<string, unknown> {
  const out: Record<string, unknown> = { kind: fav.kind, normName: fav.normName, added: fav.added };
  if (fav.group !== undefined) out.group = fav.group;
  if (fav.epgId !== undefined) out.epgId = fav.epgId;
  return out;
}

function favValues(profile: ProfileDoc, ids: SyncIds): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  const registers: Record<string, unknown> = {};
  for (const fav of profile.favourites) {
    const key = householdKey(fav.key, ids);
    if (key !== null) put(items, 'f:' + key, favFields(fav));
  }
  const order: string[] = [];
  for (const list of favouriteListsOf(profile)) {
    const lid = own(ids.lists, list.id);
    if (lid === undefined || own(items, 'l:' + lid) !== undefined) continue;
    order.push(lid);
    put(items, 'l:' + lid, {});
    put(registers, 'ln:' + lid, list.name);
    const keys: string[] = [];
    for (const k of list.keys) {
      const key = householdKey(k, ids);
      if (key === null) continue;
      keys.push(key);
      put(items, 'm:' + lid + ':' + key, {});
    }
    put(registers, 'lo:' + lid, keys);
  }
  put(registers, 'lists', order);
  return { items, registers };
}

const KINDS: readonly string[] = ['live', 'movie', 'series'];

function isTime(value: unknown): value is number {
  return typeof value === 'number' && isFinite(value);
}

/** A household favourite as this TV's `FavouriteRef`, or `null` when its fields aren't one. */
function favouriteOf(item: SyncItem, key: string, src: string, missingSince: number | null): FavouriteRef | null {
  const { kind, normName, added, group, epgId } = item;
  if (typeof kind !== 'string' || KINDS.indexOf(kind) === -1 || typeof normName !== 'string' || !isTime(added)) return null;
  if (group !== undefined && typeof group !== 'string') return null;
  if (epgId !== undefined && epgId !== null && typeof epgId !== 'string') return null;
  const fav: FavouriteRef = { key, src, kind: kind as ContentKind, normName, added, missingSince };
  if (group !== undefined) fav.group = group as string;
  if (epgId !== undefined) fav.epgId = epgId as string | null;
  return fav;
}

function same(key: string): string {
  return key;
}

function listId(list: FavouriteList): string {
  return list.id;
}

/**
 * `ordered` (the household's, in this TV's ids) with this TV's entries that `kept` says it can't
 * send, each after the entry it followed in `local`: first when it led, last when that one went.
 * So an apply of the profile's own values changes nothing.
 */
function withKept<T>(ordered: readonly T[], local: readonly T[], kept: (entry: T) => boolean, idOf: (entry: T) => string): T[] {
  const out: T[] = [];
  const behind = table<T[]>();
  let anchor: string | null = null;
  for (const entry of local) {
    if (!kept(entry)) anchor = idOf(entry);
    else if (anchor === null) out.push(entry);
    else (behind[anchor] ?? (behind[anchor] = [])).push(entry);
  }
  for (const entry of ordered) {
    out.push(entry);
    const id = idOf(entry);
    for (const k of behind[id] ?? []) out.push(k);
    delete behind[id];
  }
  for (const id of Object.keys(behind)) for (const k of behind[id] as T[]) out.push(k);
  return out;
}

/** The source id of a content key (`x:<src>:…`). */
function sourceOf(key: string): string {
  return key.slice(2, key.indexOf(':', 2));
}

function applyFav(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds): Applied {
  const sources = invert(ids.sources);
  const lids = invert(ids.lists);
  const localFavs = table<FavouriteRef>();
  for (const fav of profile.favourites) if (localFavs[fav.key] === undefined) localFavs[fav.key] = fav;

  // The household's live favourites, by local key.
  const pool = table<FavouriteRef>();
  const groups: SyncMember[] = [];
  const members = table<SyncMember[]>();
  for (const id of Object.keys(doc.items)) {
    const item = doc.items[id] as SyncItem;
    if (item.gone === true) continue;
    const fKey = after(id, 'f');
    if (fKey !== null) {
      const key = swapSource(fKey, sources);
      if (key === null) continue;
      const was = localFavs[key];
      const fav = favouriteOf(item, key, sourceOf(key), was === undefined ? null : was.missingSince);
      if (fav !== null) pool[key] = fav;
      continue;
    }
    const lid = after(id, 'l');
    if (lid !== null) {
      if (isListId(lid)) groups.push({ id: lid, t: item.t });
      continue;
    }
    const m = member(id, 'm');
    if (m === null) continue;
    const of = members[m.gid];
    if (of === undefined) members[m.gid] = [{ id: m.rest, t: item.t }];
    else of.push({ id: m.rest, t: item.t });
  }

  const added = table<string>();
  const lists: FavouriteList[] = [];
  const held = table<true>();
  const localLists = favouriteListsOf(profile);
  const localById = table<FavouriteList>();
  for (const list of localLists) localById[list.id] = list;
  for (const lid of orderedIds(own(doc.registers, 'lists')?.value, groups)) {
    let local = own(lids, lid);
    // A list from another TV comes in under its lid (a valid list id no local list has).
    if (local === undefined) {
      if (localById[lid] !== undefined) continue;
      local = lid;
      added[lid] = lid;
    }
    const name = own(doc.registers, 'ln:' + lid)?.value;
    const theirs: string[] = [];
    for (const hKey of orderedIds(own(doc.registers, 'lo:' + lid)?.value, members[lid] ?? [])) {
      const key = swapSource(hKey, sources);
      if (key !== null && pool[key] !== undefined && theirs.indexOf(key) === -1) theirs.push(key);
    }
    // This TV's members it can't send stay.
    const mine = localById[local];
    const keys = mine === undefined ? theirs : withKept(theirs, mine.keys, (key) => householdKey(key, ids) === null, same);
    // A name that isn't one this version keeps reads as the default list's.
    lists.push({ id: local, name: isListName(name) ? name : null, keys: keys.slice(0, MAX_LIST_ITEMS) });
  }
  // This TV's lists without a lid stay as they are.
  const kept = withKept(lists, localLists, (list) => own(ids.lists, list.id) === undefined, listId).slice(0, MAX_FAVOURITE_LISTS);
  for (const list of kept) for (const key of list.keys) held[key] = true;

  // The pool: what a list holds (the profile's rule), in this TV's order, then the new ones by when added.
  const favourites: FavouriteRef[] = [];
  const placed = table<true>();
  for (const fav of profile.favourites) {
    if (held[fav.key] !== true || placed[fav.key] === true) continue;
    const next = householdKey(fav.key, ids) === null ? fav : pool[fav.key];
    if (next === undefined) continue;
    placed[fav.key] = true;
    favourites.push(next);
  }
  const fresh: FavouriteRef[] = [];
  for (const key of Object.keys(pool)) if (held[key] === true && placed[key] !== true) fresh.push(pool[key] as FavouriteRef);
  fresh.sort((a, b) => (a.added !== b.added ? a.added - b.added : a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  for (const fav of fresh) favourites.push(fav);

  const next: ProfileDoc = { ...profile, favourites: favourites.slice(0, MAX_FAVOURITES) };
  if (kept.length > 0) next.favouriteLists = kept;
  else delete next.favouriteLists;
  const newLists = Object.keys(added);
  if (newLists.length === 0) return { profile: next, ids };
  const listIds: Record<string, string> = {};
  for (const key of Object.keys(ids.lists)) put(listIds, key, ids.lists[key] as string);
  for (const lid of newLists) put(listIds, lid, lid);
  return { profile: next, ids: { sources: ids.sources, lists: listIds, guides: ids.guides } };
}

// ---- watch ----

function watchValues(profile: ProfileDoc, ids: SyncIds): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  for (const k of Object.keys(profile.progress)) {
    const p = profile.progress[k] as WatchProgress;
    const key = householdKey(k, ids);
    if (key !== null) put(items, 'p:' + key, { positionMs: p.positionMs, lengthMs: p.lengthMs, updated: p.updated });
  }
  for (const k of Object.keys(profile.shows)) {
    const s = profile.shows[k] as ShowProgress;
    const key = householdKey(k, ids);
    const episode = householdKey(s.episode, ids);
    if (key === null || episode === null) continue;
    const fields: Record<string, unknown> = { episode, watched: s.watched, updated: s.updated };
    if (s.more !== undefined) fields.more = s.more;
    put(items, 's:' + key, fields);
  }
  return { items, registers: {} };
}

/** Keeps the `cap` entries saved last (in place). */
function keepNewest(record: Record<string, { updated: number }>, cap: number): void {
  const keys = Object.keys(record);
  if (keys.length <= cap) return;
  keys.sort((a, b) => (record[b] as { updated: number }).updated - (record[a] as { updated: number }).updated || (a < b ? -1 : a > b ? 1 : 0));
  for (const key of keys.slice(cap)) delete record[key];
}

function applyWatch(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds): ProfileDoc {
  const sources = invert(ids.sources);
  const progress: Record<string, WatchProgress> = {};
  const shows: Record<string, ShowProgress> = {};
  // This TV's own entries it can't send stay.
  for (const k of Object.keys(profile.progress)) if (householdKey(k, ids) === null) put(progress, k, profile.progress[k] as WatchProgress);
  for (const k of Object.keys(profile.shows)) {
    const s = profile.shows[k] as ShowProgress;
    if (householdKey(k, ids) === null || householdKey(s.episode, ids) === null) put(shows, k, s);
  }
  for (const id of Object.keys(doc.items)) {
    const item = doc.items[id] as SyncItem;
    if (item.gone === true) continue;
    const pKey = after(id, 'p');
    if (pKey !== null) {
      const key = swapSource(pKey, sources);
      if (key !== null && isWatchProgress(item)) put(progress, key, { positionMs: item.positionMs, lengthMs: item.lengthMs, updated: item.updated });
      continue;
    }
    const sKey = after(id, 's');
    if (sKey === null || !isShowProgress(item)) continue;
    const key = swapSource(sKey, sources);
    const episode = swapSource(item.episode, sources);
    if (key === null || episode === null) continue;
    const show: ShowProgress = { episode, watched: item.watched, updated: item.updated };
    if (item.more !== undefined) show.more = item.more;
    put(shows, key, show);
  }
  keepNewest(progress, MAX_PROGRESS);
  keepNewest(shows, MAX_SHOWS);
  return { ...profile, progress, shows };
}

// ---- recent ----

function recentValues(profile: ProfileDoc, ids: SyncIds): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  for (const channel of profile.channels) {
    const key = householdKey(channel.item.key, ids);
    if (key === null || own(items, 'c:' + key) !== undefined) continue;
    const category = channel.category;
    const src = category === null ? undefined : own(ids.sources, category.src);
    const fields: Record<string, unknown> = {
      number: channel.number,
      category: category === null || src === undefined ? null : { src, name: category.name },
      index: channel.index,
      started: channel.started,
    };
    const list = channel.list === undefined ? undefined : own(ids.lists, channel.list);
    if (list !== undefined) fields.list = list;
    put(items, 'c:' + key, fields);
  }
  return { items, registers: {} };
}

/** A household channel's fields as this TV's (without its item), or `null` when they aren't. */
function channelOf(item: SyncItem, ids: SyncIds, sources: Record<string, string>): Omit<LastChannel, 'item'> | null {
  const { number, category, list, index, started } = item;
  if (!isTime(number) || !isTime(index) || !isTime(started)) return null;
  let place: LastChannel['category'] = null;
  if (category !== null) {
    if (typeof category !== 'object' || category === undefined) return null;
    const { src, name } = category as Record<string, unknown>;
    if (typeof src !== 'string' || typeof name !== 'string') return null;
    const local = own(sources, src);
    // A category of a source this TV lacks starts on "All channels".
    place = local === undefined ? null : { src: local, name };
  }
  const out: Omit<LastChannel, 'item'> = { number, category: place, index, started };
  const local = typeof list === 'string' ? own(invert(ids.lists), list) : undefined;
  if (local !== undefined) out.list = local;
  return out;
}

function applyRecent(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds, options: ApplyOptions): ProfileDoc {
  const sources = invert(ids.sources);
  const here = table<CatalogItem>();
  const channels: LastChannel[] = [];
  const seen = table<true>();
  for (const channel of profile.channels) {
    if (here[channel.item.key] === undefined) here[channel.item.key] = channel.item;
    // This TV's channels it can't send stay.
    if (householdKey(channel.item.key, ids) === null && seen[channel.item.key] !== true) {
      seen[channel.item.key] = true;
      channels.push(channel);
    }
  }
  for (const id of Object.keys(doc.items)) {
    const entry = doc.items[id] as SyncItem;
    const hKey = after(id, 'c');
    if (entry.gone === true || hKey === null) continue;
    const key = swapSource(hKey, sources);
    if (key === null || seen[key] === true) continue;
    const fields = channelOf(entry, ids, sources);
    const item = here[key] !== undefined ? here[key] : options.itemOf !== undefined ? options.itemOf(key) : null;
    if (fields === null || item === null || item === undefined) continue;
    seen[key] = true;
    const channel: LastChannel = { item, number: fields.number, category: fields.category, index: fields.index, started: fields.started };
    if (fields.list !== undefined) channel.list = fields.list;
    channels.push(channel);
  }
  channels.sort((a, b) => b.started - a.started || (a.item.key < b.item.key ? -1 : a.item.key > b.item.key ? 1 : 0));
  return { ...profile, channels: channels.slice(0, MAX_CHANNELS) };
}
