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
 * - **An order register keeps what this TV can't place** (step 80d2a): given the base, the
 *   household's entries this TV can't map stay in the value, each after the entry it followed, so
 *   an apply that couldn't place them never reads as an edit.
 * - **Recent never tombstones** (80d3): channels leave only by the cap.
 * - **The pool after an apply is what the lists hold** (the profile's rule), so a favourite whose
 *   last list went on another TV goes here too.
 * - **Apply `sources` first, then `viewers`, then `fav`:** `sources` removes the sources and guides
 *   the household removed, and its ids name only what the profile has; `viewers` brings the
 *   viewers fav, watch and recent fill; `fav` adds the household's new lists to the ids, which
 *   `recent` reads (and `viewers` again, for a kids viewer's allow-list: `settle`).
 *
 * The documents' ids (`<kind>:<rest>`, `@lablo/core/sync-merge`; a source's `sid` and a guide's
 * never hold `:` or `~`):
 * - `sources` (`sync-sources.ts`): `s:<sid>` a source; `u:<guide sid>` a guide; `z:<guide ref>` a
 *   guide's time offset.
 * - `fav`: `f:<key>` a favourite of the pool; `l:<lid>` a list, named by the register `ln:<lid>`
 *   (`null`: the catalog's "Favourites") and ordered by `lo:<lid>` (its keys); `m:<lid>:<key>` a
 *   list's member; the register `lists` orders the lists (their lids).
 * - `lineup`: `e:<key>` a changed channel; `h:<sid>:<name>` a hidden group; `o:<key>` a channel's
 *   EPG pin (its guide `u~<guide sid>`, `<sid>:xmltv`, `<sid>:tvg<n>`, or `''` for none); the
 *   registers `groupOrder` (`<sid>:<name>` in order) and `cleanNames`.
 * - `watch`: `p:<key>` a movie's or episode's place; `s:<key>` a show's last episode; `w:<key>` a
 *   movie or show watched (step 92c), its kind and time (the list is newest first by that time).
 * - `recent`: `c:<key>` a channel played last.
 * - `settings`: `w:<text in lower case>` a followed text; the registers `prayer`, `hijri` and
 *   `prayerOff`.
 * - `parental`: `g:<sid>:<kind>:<name>` a group locked or opened; the registers `pin`, `adult` and
 *   `adults` (step 96u).
 * - `viewers` (`sync-viewers.ts`, step 81g4): `v:<vid>` viewer 2 to 5; the registers `main` and
 *   `order`.
 *
 * **Viewers 2 to 5** (step 81g3): in `fav`, `watch` and `recent`, each viewer's items and
 * registers are its own view's (`asViewer`) with its id after the kind (`f:<vid>/<key>`,
 * `m:<vid>/<lid>:<key>`, `ln:<vid>/<lid>`; the lists' order `lists:<vid>/`, its value's lids
 * `<vid>/<lid>`): the merge's scopes. The main viewer's ids are as above. The id map keys a
 * viewer's list `<vid>/<local id>` (its local ids may be the main viewer's). An apply splits the
 * household's document by scope and applies each viewer's part to its view (`fromViewer`), within
 * `VIEWER_CAPS`. A viewer this TV lacks: its items are pending. Player choices (`data.prefs`)
 * never sync, as the main viewer's don't.
 *
 * Worker code: no `split`, `Map` or `Set`; ids that are Object.prototype's names are own
 * properties.
 */

import type { CatalogItem, ContentKind } from '@lablo/core';
import type { SyncDoc, SyncItem, SyncLayout, SyncMember, SyncRegister } from '@lablo/core/sync-merge';
import { canonicalJson, orderedIds, scopeOf } from '@lablo/core/sync-merge';
import type { ChannelEdit } from './channel-edits';
import { MAX_CHANNEL_EDITS, channelEditsOf, cleanNamesOn, isChannelName, isChannelNumber } from './channel-edits';
import type { EpgPin } from './epg-overrides';
import { epgOverridesOf, isEpgPin } from './epg-overrides';
import type { FavouriteList, GroupRef } from './favourite-lists';
import { MAX_FAVOURITES, MAX_FAVOURITE_LISTS, MAX_GROUP_REFS, MAX_LIST_ITEMS, favouriteListsOf, groupId, groupOrderOf, hiddenGroupsOf, isListId, isListName } from './favourite-lists';
import type { Follow } from './follows';
import { MAX_FOLLOWS, followText, followsOf } from './follows';
import { hijriOf } from './hijri';
import type { GroupLock, ParentalDoc } from './parental';
import { MAX_GROUP_LOCKS, lockId, parentalOf } from './parental';
import { prayerOf, prayerOffOf } from './prayer';
import type { FavouriteRef, LastChannel, ProfileDoc, ShowProgress, WatchProgress } from './profile';
import { PROFILE_CAPS, isShowProgress, isWatchProgress } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, MAX_SHOWS, MAX_WATCHED } from './profile-caps';
import type { WatchedEntry } from './watched';
import { isWatchedEntry, watchedOf } from './watched';
import type { SectionValues, SyncIds } from './sync-refs';
import { after, householdGuide, householdKey, invert, liveItems, localGuide, own, put, swapSource, table } from './sync-refs';
import { applySources, sourcesRepresentable, sourcesValues } from './sync-sources';
import { applyViewers, viewersValues } from './sync-viewers';
import type { ViewerCaps } from './viewers';
import { MAX_VIEWERS, VIEWER_CAPS, asViewer, fromViewer, viewerIds } from './viewers';

export type { SectionValues, SyncIds } from './sync-refs';
export { householdGuide, householdKey, localGuide, localKey } from './sync-refs';
export type { SyncIdMakers, SyncIdsOptions } from './sync-sources';
export { sourceIdentity, syncIds } from './sync-sources';

/** ADR-018 §A's seven sections, and step 81g4's `viewers` (`sync-viewers.ts`). */
export type SectionName = 'sources' | 'viewers' | 'fav' | 'lineup' | 'watch' | 'recent' | 'settings' | 'parental';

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

/**
 * The merge's layout per section: the caps (data's `MAX_*`) and fav's lists. In fav, watch and
 * recent, viewers 2 to 5's items (`<kind>:<viewer id>/…`, step 81g) count against `VIEWER_CAPS`,
 * each viewer apart (`SyncLayout`'s scopes).
 */
export const SECTION_LAYOUTS: Readonly<Record<SectionName, SyncLayout>> = {
  sources: { caps: [] },
  viewers: { caps: [{ kind: 'v', max: MAX_VIEWERS - 1 }] },
  fav: {
    caps: [
      { kind: 'f', max: MAX_FAVOURITES },
      { kind: 'l', max: MAX_FAVOURITE_LISTS },
      { kind: 'm', max: MAX_LIST_ITEMS, perGroup: true },
    ],
    groups: { kind: 'l', name: 'ln', members: ['m'], registers: ['lo'], orders: ['lists'] },
    scoped: [
      { kind: 'f', max: VIEWER_CAPS.favourites },
      { kind: 'l', max: VIEWER_CAPS.lists },
      { kind: 'm', max: VIEWER_CAPS.listItems, perGroup: true },
    ],
  },
  watch: {
    caps: [
      { kind: 'p', max: MAX_PROGRESS },
      { kind: 's', max: MAX_SHOWS },
      { kind: 'w', max: MAX_WATCHED },
    ],
    scoped: [
      { kind: 'p', max: VIEWER_CAPS.progress },
      { kind: 's', max: VIEWER_CAPS.shows },
      { kind: 'w', max: VIEWER_CAPS.watched },
    ],
  },
  recent: { caps: [{ kind: 'c', max: MAX_CHANNELS }], scoped: [{ kind: 'c', max: VIEWER_CAPS.channels }] },
  lineup: {
    caps: [
      { kind: 'e', max: MAX_CHANNEL_EDITS },
      { kind: 'h', max: MAX_GROUP_REFS },
    ],
  },
  settings: { caps: [{ kind: 'w', max: MAX_FOLLOWS }] },
  parental: { caps: [{ kind: 'g', max: MAX_GROUP_LOCKS }] },
};

/** A member id's gid and the rest (`m:<lid>:<key>`), or `null`. */
function member(id: string, kind: string): { gid: string; rest: string } | null {
  const rest = after(id, kind);
  if (rest === null) return null;
  const at = rest.indexOf(':');
  return at < 1 ? null : { gid: rest.slice(0, at), rest: rest.slice(at + 1) };
}

/** `<src>:<rest>` (a group's household id after its kind) with its source mapped by `map`, or `null`. */
function swapGroup(text: string, map: Readonly<Record<string, string>>): { src: string; rest: string } | null {
  const at = text.indexOf(':');
  if (at === -1) return null;
  const src = own(map, text.slice(0, at));
  return src === undefined ? null : { src, rest: text.slice(at + 1) };
}

/** Whether `section` carries viewers 2 to 5's items (see the header). */
export function hasViewers(section: SectionName): boolean {
  return section === 'fav' || section === 'watch' || section === 'recent';
}

/** `id` (`<kind>:<rest>`, or a register's name without `:`) in viewer `vid`'s scope. */
function scoped(id: string, vid: string): string {
  const at = id.indexOf(':');
  return at < 0 ? id + ':' + vid + '/' : id.slice(0, at + 1) + vid + '/' + id.slice(at + 1);
}

/** A scoped id (`scoped`) as viewer `vid`'s own. */
function unscoped(id: string, vid: string): string {
  const at = id.indexOf(':');
  const rest = id.slice(at + 2 + vid.length);
  return rest === '' ? id.slice(0, at) : id.slice(0, at + 1) + rest;
}

/** Viewer `vid`'s ids: its lists' (`<vid>/<local id>`) as its own, the sources and guides as they are. */
function idsFor(ids: SyncIds, vid: string): SyncIds {
  const lists: Record<string, string> = {};
  const scope = vid + '/';
  for (const key of Object.keys(ids.lists)) if (key.indexOf(scope) === 0) put(lists, key.slice(scope.length), ids.lists[key] as string);
  return { sources: ids.sources, lists, guides: ids.guides };
}

/** `doc`'s entries of one scope (`''`: the main viewer's) in that viewer's own ids; `doc` itself when they are all the main viewer's. */
function partOf(doc: SyncDoc, vid: string): SyncDoc {
  let all = vid === '';
  const items: Record<string, SyncItem> = {};
  for (const id of Object.keys(doc.items)) {
    if (scopeOf(id) !== vid) all = false;
    else put(items, vid === '' ? id : unscoped(id, vid), doc.items[id] as SyncItem);
  }
  const registers: Record<string, SyncRegister> = {};
  for (const name of Object.keys(doc.registers)) {
    const register = doc.registers[name] as SyncRegister;
    if (scopeOf(name) !== vid) all = false;
    else if (vid === '') put(registers, name, register);
    else if (unscoped(name, vid) !== 'lists') put(registers, unscoped(name, vid), register);
    else {
      // The lists' order holds the viewer's lids as `<vid>/<lid>`.
      const order: string[] = [];
      if (Array.isArray(register.value)) for (const gid of register.value as unknown[]) if (typeof gid === 'string' && gid.indexOf(vid + '/') === 0) order.push(gid.slice(vid.length + 1));
      put(registers, 'lists', { t: register.t, value: order });
    }
  }
  return all ? doc : { ...doc, items, registers };
}

/**
 * Whether this TV can hold the household's item `id` of `section`: its source, list and guide
 * map to this TV's. With the item's fields, a pin's guide and a show's episode count too. The
 * sync state never tombstones an item it can't hold (it is pending here). A viewer's item
 * (`<kind>:<vid>/…`) needs that viewer among `viewers` (`viewerIds`: those this TV has).
 */
export function representable(section: SectionName, id: string, ids: SyncIds, item?: Readonly<Record<string, unknown>>, viewers: readonly string[] = []): boolean {
  const vid = hasViewers(section) ? scopeOf(id) : '';
  if (vid !== '') return viewers.indexOf(vid) >= 0 && representable(section, unscoped(id, vid), idsFor(ids, vid), item);
  const sources = invert(ids.sources);
  const key = (k: unknown): boolean => typeof k === 'string' && swapSource(k, sources) !== null;
  const group = (rest: string | null): boolean => rest !== null && swapGroup(rest, sources) !== null;
  const kind = id.slice(0, id.indexOf(':'));
  if (section === 'sources') return sourcesRepresentable(id, ids);
  if (section === 'viewers') return kind === 'v';
  if (section === 'fav') {
    if (kind === 'f') return key(after(id, 'f'));
    if (kind === 'l') return own(invert(ids.lists), after(id, 'l') as string) !== undefined;
    if (kind === 'm') {
      const m = member(id, 'm');
      return m !== null && own(invert(ids.lists), m.gid) !== undefined && key(m.rest);
    }
    return false;
  }
  if (section === 'lineup') {
    if (kind === 'e') return key(after(id, 'e'));
    if (kind === 'h') return group(after(id, 'h'));
    const epgSrc = item === undefined ? '' : item.epgSrc;
    return kind === 'o' && key(after(id, 'o')) && typeof epgSrc === 'string' && localGuide(epgSrc, ids) !== null;
  }
  if (section === 'watch') {
    if (kind === 'p') return key(after(id, 'p'));
    if (kind === 'w') return key(after(id, 'w'));
    return kind === 's' && key(after(id, 's')) && (item === undefined || key(item.episode));
  }
  if (section === 'settings') return kind === 'w';
  if (section === 'parental') return kind === 'g' && group(after(id, 'g'));
  return kind === 'c' && key(after(id, 'c'));
}

/**
 * A section's values from the profile (see the header). With the base (the document the sync
 * state last pulled or pushed), an order register keeps the household's entries this TV can't map.
 */
export function sectionValues(profile: ProfileDoc, section: SectionName, ids: SyncIds, base?: SyncDoc | null): SectionValues {
  if (section === 'sources') return sourcesValues(profile, ids, base);
  if (section === 'viewers') return viewersValues(profile, ids, base);
  if (section === 'lineup') return lineupValues(profile, ids, base);
  if (section === 'settings') return settingsValues(profile);
  if (section === 'parental') return parentalValues(profile, ids);
  const main = viewerValues(profile, section, ids, base);
  const vids = viewerIds(profile);
  if (vids.length === 0) return main;
  const items = { ...main.items };
  const registers = { ...main.registers };
  for (const vid of vids) {
    const values = viewerValues(asViewer(profile, vid) as ProfileDoc, section, idsFor(ids, vid), base === null || base === undefined ? base : partOf(base, vid));
    for (const id of Object.keys(values.items)) put(items, scoped(id, vid), values.items[id] as Readonly<Record<string, unknown>>);
    for (const name of Object.keys(values.registers)) {
      const value = values.registers[name];
      put(registers, scoped(name, vid), name === 'lists' ? (value as string[]).map((lid) => vid + '/' + lid) : value);
    }
  }
  return { items, registers };
}

/** One viewer's values of fav, watch or recent, in its own ids. */
function viewerValues(profile: ProfileDoc, section: SectionName, ids: SyncIds, base: SyncDoc | null | undefined): SectionValues {
  if (section === 'fav') return favValues(profile, ids, base);
  return section === 'watch' ? watchValues(profile, ids) : recentValues(profile, ids);
}

/**
 * The profile with `doc`'s live entries in place of the section's mapped ones (see the header).
 * What this TV can't map back stays as it is in the profile; what it keeps to itself is kept.
 * Fields that aren't what this version keeps are left out, as a malformed profile is read.
 */
export function applySection(profile: ProfileDoc, section: SectionName, doc: SyncDoc, ids: SyncIds, options: ApplyOptions = {}): Applied {
  if (section === 'sources') return applySources(profile, doc, ids);
  if (section === 'viewers') return { profile: applyViewers(profile, doc, ids), ids };
  if (section === 'lineup') return { profile: applyLineup(profile, doc, ids), ids };
  if (section === 'settings') return { profile: applySettings(profile, doc), ids };
  if (section === 'parental') return { profile: applyParental(profile, doc, ids), ids };
  const main = applyViewer(profile, section, partOf(doc, ''), ids, options, PROFILE_CAPS);
  let out = main.profile;
  let lists: Record<string, string> | null = null;
  for (const vid of viewerIds(out)) {
    const its = idsFor(ids, vid);
    const view = asViewer(out, vid) as ProfileDoc;
    const applied = applyViewer(view, section, partOf(doc, vid), its, options, VIEWER_CAPS);
    // A viewer the apply didn't change stays as stored (`fromViewer` would give it a `data`).
    if (dataText(applied.profile) !== dataText(view)) out = fromViewer(applied.profile, vid);
    if (applied.ids === its) continue;
    // The lists that came in to this viewer join the map as its own.
    if (lists === null) lists = { ...main.ids.lists };
    for (const key of Object.keys(applied.ids.lists)) put(lists, vid + '/' + key, applied.ids.lists[key] as string);
  }
  return { profile: out, ids: lists === null ? main.ids : { sources: ids.sources, lists, guides: ids.guides } };
}

/** A view's own fields (a viewer's data) as one text. */
function dataText(view: ProfileDoc): string {
  return canonicalJson([view.favourites, view.favouriteLists, view.progress, view.shows, view.channels, view.watched]);
}

/** One viewer's apply of fav, watch or recent, in its own ids, within its caps. */
function applyViewer(profile: ProfileDoc, section: SectionName, doc: SyncDoc, ids: SyncIds, options: ApplyOptions, caps: ViewerCaps): Applied {
  if (section === 'fav') return applyFav(profile, doc, ids, caps);
  if (section === 'watch') return { profile: applyWatch(profile, doc, ids, caps), ids };
  return { profile: applyRecent(profile, doc, ids, options, caps), ids };
}

/**
 * An order register's value from this TV (`mine`, in household ids) with the base's entries this
 * TV can't map (`mapped` false), each after the entry it followed there (`withKept`): an apply
 * that couldn't place them doesn't read as an edit.
 */
function withPending(mine: string[], base: SyncDoc | null | undefined, name: string, mapped: (id: string) => boolean): string[] {
  const register = base === null || base === undefined ? undefined : own(base.registers, name);
  if (register === undefined || !Array.isArray(register.value)) return mine;
  const theirs: string[] = [];
  for (const id of register.value as unknown[]) if (typeof id === 'string') theirs.push(id);
  return withKept(mine, theirs, (id) => !mapped(id), same);
}

// ---- fav ----

function favFields(fav: FavouriteRef): Record<string, unknown> {
  const out: Record<string, unknown> = { kind: fav.kind, normName: fav.normName, added: fav.added };
  if (fav.group !== undefined) out.group = fav.group;
  if (fav.epgId !== undefined) out.epgId = fav.epgId;
  return out;
}

function favValues(profile: ProfileDoc, ids: SyncIds, base: SyncDoc | null | undefined): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  const registers: Record<string, unknown> = {};
  const sources = invert(ids.sources);
  const lids = invert(ids.lists);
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
    put(registers, 'lo:' + lid, withPending(keys, base, 'lo:' + lid, (key) => swapSource(key, sources) !== null));
  }
  put(registers, 'lists', withPending(order, base, 'lists', (lid) => own(lids, lid) !== undefined));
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

function applyFav(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds, caps: ViewerCaps): Applied {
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
    lists.push({ id: local, name: isListName(name) ? name : null, keys: keys.slice(0, caps.listItems) });
  }
  // This TV's lists without a lid stay as they are.
  const kept = withKept(lists, localLists, (list) => own(ids.lists, list.id) === undefined, listId).slice(0, caps.lists);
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

  const next: ProfileDoc = { ...profile, favourites: favourites.slice(0, caps.favourites) };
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
  for (const entry of watchedOf(profile.watched)) {
    const key = householdKey(entry.key, ids);
    if (key !== null) put(items, 'w:' + key, { kind: entry.kind, updated: entry.updated });
  }
  return { items, registers: {} };
}

/** `watched` newest first by its time, by key on an equal one (in place). */
function newestWatched(watched: WatchedEntry[]): void {
  watched.sort((a, b) => b.updated - a.updated || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Keeps the `cap` entries saved last (in place). */
function keepNewest(record: Record<string, { updated: number }>, cap: number): void {
  const keys = Object.keys(record);
  if (keys.length <= cap) return;
  keys.sort((a, b) => (record[b] as { updated: number }).updated - (record[a] as { updated: number }).updated || (a < b ? -1 : a > b ? 1 : 0));
  for (const key of keys.slice(cap)) delete record[key];
}

function applyWatch(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds, caps: ViewerCaps): ProfileDoc {
  const sources = invert(ids.sources);
  const progress: Record<string, WatchProgress> = {};
  const shows: Record<string, ShowProgress> = {};
  // This TV's own entries it can't send stay.
  for (const k of Object.keys(profile.progress)) if (householdKey(k, ids) === null) put(progress, k, profile.progress[k] as WatchProgress);
  for (const k of Object.keys(profile.shows)) {
    const s = profile.shows[k] as ShowProgress;
    if (householdKey(k, ids) === null || householdKey(s.episode, ids) === null) put(shows, k, s);
  }
  const watched: WatchedEntry[] = [];
  for (const entry of watchedOf(profile.watched)) if (householdKey(entry.key, ids) === null) watched.push(entry);
  for (const id of Object.keys(doc.items)) {
    const item = doc.items[id] as SyncItem;
    if (item.gone === true) continue;
    const wKey = after(id, 'w');
    if (wKey !== null) {
      const key = swapSource(wKey, sources);
      const entry: unknown = { key, kind: item.kind, updated: item.updated };
      if (key !== null && isWatchedEntry(entry)) watched.push(entry);
      continue;
    }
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
  keepNewest(progress, caps.progress);
  keepNewest(shows, caps.shows);
  const next: ProfileDoc = { ...profile, progress, shows };
  // (Each key once: the household's item and a local entry it can't send never share one.)
  newestWatched(watched);
  if (watched.length > 0) next.watched = watched.slice(0, caps.watched);
  else delete next.watched;
  return next;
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

function applyRecent(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds, options: ApplyOptions, caps: ViewerCaps): ProfileDoc {
  const sources = invert(ids.sources);
  const here = table<CatalogItem>();
  const mine = table<LastChannel>();
  const channels: LastChannel[] = [];
  const seen = table<true>();
  for (const channel of profile.channels) {
    if (here[channel.item.key] === undefined) {
      here[channel.item.key] = channel.item;
      mine[channel.item.key] = channel;
    }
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
    // A list without a household id was never sent, so the household's entry can't name it: the
    // same play (same start) keeps this TV's list. A channel played from a list made during a run.
    const was = mine[key];
    if (fields.list === undefined && was !== undefined && was.list !== undefined && was.started === fields.started && own(ids.lists, was.list) === undefined) channel.list = was.list;
    channels.push(channel);
  }
  channels.sort((a, b) => b.started - a.started || (a.item.key < b.item.key ? -1 : a.item.key > b.item.key ? 1 : 0));
  return { ...profile, channels: channels.slice(0, caps.channels) };
}

// ---- lineup ----

function editFields(edit: ChannelEdit): Record<string, unknown> {
  const out: Record<string, unknown> = { normName: edit.normName, added: edit.added };
  if (edit.group !== undefined) out.group = edit.group;
  if (edit.epgId !== undefined) out.epgId = edit.epgId;
  if (edit.hidden === true) out.hidden = true;
  if (edit.name !== undefined) out.name = edit.name;
  if (edit.number !== undefined) out.number = edit.number;
  if (edit.locked === true) out.locked = true;
  return out;
}

/** A group (`{src, name}`) as `<sid>:<name>`, or `null` when its source has no `sid` here. */
function householdGroup(group: GroupRef, ids: SyncIds): string | null {
  const sid = own(ids.sources, group.src);
  return sid === undefined ? null : sid + ':' + group.name;
}

function lineupValues(profile: ProfileDoc, ids: SyncIds, base: SyncDoc | null | undefined): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  const registers: Record<string, unknown> = {};
  for (const edit of channelEditsOf(profile)) {
    const key = householdKey(edit.key, ids);
    if (key !== null) put(items, 'e:' + key, editFields(edit));
  }
  for (const group of hiddenGroupsOf(profile)) {
    const id = householdGroup(group, ids);
    if (id !== null) put(items, 'h:' + id, {});
  }
  for (const pin of epgOverridesOf(profile)) {
    const key = householdKey(pin.key, ids);
    const epgSrc = householdGuide(pin.epgSrc, ids);
    if (key !== null && epgSrc !== null) put(items, 'o:' + key, { epgSrc, channel: pin.channel });
  }
  const order: string[] = [];
  for (const group of groupOrderOf(profile)) {
    const id = householdGroup(group, ids);
    if (id !== null) order.push(id);
  }
  const sources = invert(ids.sources);
  put(registers, 'groupOrder', withPending(order, base, 'groupOrder', (id) => swapGroup(id, sources) !== null));
  put(registers, 'cleanNames', cleanNamesOn(profile));
  return { items, registers };
}

/** A household channel edit as this TV's, or `null` when its fields aren't one (or change nothing). */
function editOf(item: SyncItem, key: string, missingSince: number | null): ChannelEdit | null {
  const { normName, added, group, epgId, hidden, name, number, locked } = item;
  if (typeof normName !== 'string' || !isTime(added)) return null;
  if (group !== undefined && typeof group !== 'string') return null;
  if (epgId !== undefined && epgId !== null && typeof epgId !== 'string') return null;
  const edit: ChannelEdit = { key, src: sourceOf(key), kind: 'live', normName, added, missingSince };
  if (group !== undefined) edit.group = group as string;
  if (epgId !== undefined) edit.epgId = epgId as string | null;
  if (hidden === true) edit.hidden = true;
  if (isChannelName(name)) edit.name = name;
  if (isChannelNumber(number)) edit.number = number;
  if (locked === true) edit.locked = true;
  return changes(edit) ? edit : null;
}

function changes(edit: ChannelEdit): boolean {
  return edit.hidden !== undefined || edit.name !== undefined || edit.number !== undefined || edit.locked !== undefined;
}

/** `edit` without its number when another channel holds it (`null`: nothing left to change). */
function yieldNumber(edit: ChannelEdit, taken: Record<string, true>): ChannelEdit | null {
  if (edit.number === undefined || taken[edit.number] !== true) return edit;
  const out: ChannelEdit = { ...edit };
  delete out.number;
  return changes(out) ? out : null;
}

function editKey(edit: ChannelEdit): string {
  return edit.key;
}

/**
 * The household's channel edits, hidden groups and pins in place of this TV's mapped ones, and its
 * group order and `cleanNames`. A number two edits hold stays with the one changed last (at an
 * equal `t`, the lesser id), the same on every TV; this TV's edits it can't send yield theirs.
 * A household pin this TV can apply wins over its own it can't send.
 */
function applyLineup(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds): ProfileDoc {
  const sources = invert(ids.sources);
  const local = channelEditsOf(profile);
  const before = table<ChannelEdit>();
  for (const edit of local) before[edit.key] = edit;

  // Channel edits: the household's, a number to the edit changed last.
  const found: { edit: ChannelEdit; id: string; t: number }[] = [];
  for (const { rest, item } of liveItems(doc, 'e')) {
    const key = swapSource(rest, sources);
    if (key === null) continue;
    const was = before[key];
    const edit = editOf(item, key, was === undefined ? null : was.missingSince);
    if (edit !== null) found.push({ edit, id: rest, t: item.t });
  }
  found.sort((a, b) => b.t - a.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const taken = table<true>();
  const edits = table<ChannelEdit>();
  const members: SyncMember[] = [];
  for (const { edit, t } of found) {
    const next = yieldNumber(edit, taken);
    if (next === null) continue;
    if (next.number !== undefined) taken[next.number] = true;
    edits[next.key] = next;
    members.push({ id: next.key, t });
  }
  const ordered: ChannelEdit[] = [];
  for (const key of orderedIds(local.map(editKey), members)) ordered.push(edits[key] as ChannelEdit);
  // This TV's edits it can't send stay, yielding a number the household's hold.
  const mine: ChannelEdit[] = [];
  for (const edit of local) {
    const next = householdKey(edit.key, ids) === null ? yieldNumber(edit, taken) : edit;
    if (next !== null) mine.push(next);
  }
  const channelEdits = withKept(ordered, mine, (edit) => householdKey(edit.key, ids) === null, editKey).slice(0, MAX_CHANNEL_EDITS);

  // Hidden groups.
  const hiddenHere = hiddenGroupsOf(profile);
  const refs = table<GroupRef>();
  const hiddenMembers: SyncMember[] = [];
  for (const { rest, item } of liveItems(doc, 'h')) {
    const group = swapGroup(rest, sources);
    if (group === null) continue;
    const ref: GroupRef = { src: group.src, name: group.rest };
    refs[groupId(ref)] = ref;
    hiddenMembers.push({ id: groupId(ref), t: item.t });
  }
  const hidden: GroupRef[] = [];
  for (const id of orderedIds(hiddenHere.map(groupId), hiddenMembers)) hidden.push(refs[id] as GroupRef);
  const unsent = (group: GroupRef): boolean => own(ids.sources, group.src) === undefined;
  const hiddenGroups = withKept(hidden, hiddenHere, unsent, groupId).slice(0, MAX_GROUP_REFS);

  // The group order.
  const orderValue = own(doc.registers, 'groupOrder')?.value;
  const theirs: GroupRef[] = [];
  const placed = table<true>();
  if (Array.isArray(orderValue)) {
    for (const text of orderValue as unknown[]) {
      const group = typeof text === 'string' ? swapGroup(text, sources) : null;
      if (group === null) continue;
      const ref: GroupRef = { src: group.src, name: group.rest };
      if (placed[groupId(ref)] === true) continue;
      placed[groupId(ref)] = true;
      theirs.push(ref);
    }
  }
  const groupOrder = withKept(theirs, groupOrderOf(profile), unsent, groupId).slice(0, MAX_GROUP_REFS);

  // EPG pins: the household's this TV can apply, then its own it can't send.
  const pins: Record<string, EpgPin> = {};
  for (const { rest, item } of liveItems(doc, 'o')) {
    const key = swapSource(rest, sources);
    const epgSrc = typeof item.epgSrc === 'string' ? localGuide(item.epgSrc, ids) : null;
    const pin = { epgSrc, channel: item.channel };
    if (key !== null && isEpgPin(pin)) put(pins, key, { epgSrc: pin.epgSrc, channel: pin.channel });
  }
  for (const pin of epgOverridesOf(profile)) {
    if (own(pins, pin.key) !== undefined) continue;
    if (householdKey(pin.key, ids) === null || householdGuide(pin.epgSrc, ids) === null) put(pins, pin.key, { epgSrc: pin.epgSrc, channel: pin.channel });
  }

  const next: ProfileDoc = { ...profile };
  if (channelEdits.length > 0) next.channelEdits = channelEdits;
  else delete next.channelEdits;
  if (hiddenGroups.length > 0) next.hiddenGroups = hiddenGroups;
  else delete next.hiddenGroups;
  if (groupOrder.length > 0) next.groupOrder = groupOrder;
  else delete next.groupOrder;
  if (own(doc.registers, 'cleanNames')?.value === true) next.cleanNames = true;
  else delete next.cleanNames;
  // An empty record stays where the profile had one (an edit leaves `{}`), so nothing changes.
  if (Object.keys(pins).length > 0 || profile.epgOverrides !== undefined) next.epgOverrides = pins;
  return next;
}

// ---- settings ----

function settingsValues(profile: ProfileDoc): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  for (const follow of followsOf(profile)) put(items, 'w:' + follow.text.toLowerCase(), { text: follow.text });
  return { items, registers: { prayer: prayerOf(profile), hijri: hijriOf(profile), prayerOff: prayerOffOf(profile) } };
}

function followId(follow: Follow): string {
  return follow.text.toLowerCase();
}

/**
 * The household's followed texts (this TV's order, then new ones oldest first), each with this
 * TV's "Remind me of all" (an alert belongs to the TV it was asked on), and its prayer settings.
 */
function applySettings(profile: ProfileDoc, doc: SyncDoc): ProfileDoc {
  const local = followsOf(profile);
  const remind = table<true>();
  for (const follow of local) if (follow.remind === true) remind[followId(follow)] = true;
  const texts = table<string>();
  const members: SyncMember[] = [];
  for (const { rest, item } of liveItems(doc, 'w')) {
    const text = item.text;
    // A text as a follow keeps it, under its own id.
    if (typeof text !== 'string' || text === '' || followText(text) !== text || text.toLowerCase() !== rest) continue;
    texts[rest] = text;
    members.push({ id: rest, t: item.t });
  }
  const follows: Follow[] = [];
  for (const id of orderedIds(local.map(followId), members).slice(0, MAX_FOLLOWS)) {
    follows.push(remind[id] === true ? { text: texts[id] as string, remind: true } : { text: texts[id] as string });
  }
  const next: ProfileDoc = { ...profile };
  if (follows.length > 0) next.follows = follows;
  else delete next.follows;
  const prayer = prayerOf({ prayer: own(doc.registers, 'prayer')?.value });
  if (prayer !== null) next.prayer = prayer;
  else delete next.prayer;
  const hijri = hijriOf({ hijri: own(doc.registers, 'hijri')?.value });
  if (hijri.show !== undefined || hijri.adjust !== undefined) next.hijri = hijri;
  else delete next.hijri;
  if (own(doc.registers, 'prayerOff')?.value === true) next.prayerOff = true;
  else delete next.prayerOff;
  return next;
}

// ---- parental ----

function parentalValues(profile: ProfileDoc, ids: SyncIds): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  const state = parentalOf(profile);
  for (const group of state.groups) {
    const sid = own(ids.sources, group.src);
    if (sid !== undefined) put(items, 'g:' + sid + ':' + group.kind + ':' + group.name, { locked: group.locked });
  }
  return { items, registers: { pin: state.pin, adult: state.adult, adults: state.adults } };
}

/**
 * The household's PIN, its two switches and group choices (this TV's order, then new ones
 * oldest first), with this TV's choices it can't send kept in their places.
 */
function applyParental(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds): ProfileDoc {
  const sources = invert(ids.sources);
  const local = parentalOf(profile).groups;
  const locks = table<GroupLock>();
  const members: SyncMember[] = [];
  for (const { rest, item } of liveItems(doc, 'g')) {
    const group = swapGroup(rest, sources);
    if (group === null || typeof item.locked !== 'boolean') continue;
    const at = group.rest.indexOf(':');
    const kind = group.rest.slice(0, at);
    if (at === -1 || KINDS.indexOf(kind) === -1) continue;
    const lock: GroupLock = { src: group.src, kind: kind as ContentKind, name: group.rest.slice(at + 1), locked: item.locked };
    locks[lockId(lock)] = lock;
    members.push({ id: lockId(lock), t: item.t });
  }
  const theirs: GroupLock[] = [];
  for (const id of orderedIds(local.map(lockId), members)) theirs.push(locks[id] as GroupLock);
  const groups = withKept(theirs, local, (group) => own(ids.sources, group.src) === undefined, lockId).slice(0, MAX_GROUP_LOCKS);

  const out: ParentalDoc = {};
  const pin = own(doc.registers, 'pin')?.value as { salt?: unknown; hash?: unknown } | null | undefined;
  if (typeof pin === 'object' && pin !== null && typeof pin.salt === 'string' && typeof pin.hash === 'string') {
    out.salt = pin.salt;
    out.hash = pin.hash;
  }
  if (own(doc.registers, 'adult')?.value === false) out.adult = false;
  if (own(doc.registers, 'adults')?.value === false) out.adults = false;
  if (groups.length > 0) out.groups = groups;
  const next: ProfileDoc = { ...profile };
  if (Object.keys(out).length > 0) next.parental = out;
  else delete next.parental;
  return next;
}
