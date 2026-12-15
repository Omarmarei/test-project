/**
 * Removing a source from the profile (RELAY step 40f, architecture.md §3.3): everything that names
 * the source's id goes with it, so a source added later starts fresh (Omar's decision, 2026-11-25:
 * its channels leave the favourites lists and the locks; the confirm says how many favourites go).
 *
 * Where a source's id is stored in the profile document:
 *   - `sources` (the record), `guides` (the guide a source's onboarding typed has the source's id)
 *   - `favourites` (`src`), `favouriteLists[].keys` (ContentKeys), `hiddenGroups` / `groupOrder` (`src`)
 *   - `channelEdits` (`src`), `parental.groups` (`src`)
 *   - `player`: `last` and `channels` (the item's key), `containers` / `redirects` (by id), `tracks` (keys)
 *   - `progress` and `shows` (keys; a show's last episode's key too), `watched` (keys, step 92c),
 *     `reminders` (the channel's key, step 68a)
 *     and `reminderSkips` (the same, step 68e1)
 *   - `epgOffsets` (`<src>:xmltv`, `<src>:tvg<n>` and the typed guide's `u~<src>`), `epgOverrides` (the
 *     channel's key, and a pin into one of the source's guides)
 *   - `viewers` (step 81b1): viewers 2 to 5's `data` (their favourites, lists, places, shows,
 *     channels played last and what they watched, as the main viewer's above; their player choices
 *     stay) and a kids viewer's groups (`kids.groups`)
 *
 * The catalog (items, categories, matches) is the ingest worker's `removeSource`
 * (`deleteSource`); the source's own guides are deleted by the next EPG refresh, which lists none
 * of them. Pure; it runs in the ingest worker and, for the count, in Settings
 * (`@lablo/data/client`): so it imports nothing but viewers.ts (the count needs none of it) and
 * keeps to the TV's subset (no `for…of`, no regex, no `split`).
 */

import type { ParentalDoc } from './parental';
import type { ProfileDoc } from './profile';
import type { Viewer, ViewerData } from './viewers';
import { eachViewer } from './viewers';

/** The source id a ContentKey names (`x:<src>:…`, `m:<src>:…`); `null` for a key that isn't one. */
export function keySource(key: string): string | null {
  if (key.charAt(1) !== ':' || (key.charAt(0) !== 'x' && key.charAt(0) !== 'm')) return null;
  const end = key.indexOf(':', 2);
  return end === -1 ? null : key.slice(2, end);
}

/** Whether `key` belongs to source `src`. */
function ofSource(key: string, src: string): boolean {
  return keySource(key) === src;
}

/** `record` without the entries whose key `drop` names, or `null` when none is (nothing is copied then). */
function withoutKeys<T>(record: Record<string, T> | undefined, drop: (key: string) => boolean): Record<string, T> | null {
  if (record === undefined) return null;
  let next: Record<string, T> | null = null;
  const keys = Object.keys(record);
  for (let i = 0; i < keys.length; i += 1) {
    if (!drop(keys[i]!)) continue;
    if (next === null) {
      next = {};
      for (let k = 0; k < keys.length; k += 1) next[keys[k]!] = record[keys[k]!]!;
    }
    delete next[keys[i]!];
  }
  return next;
}

/** `list` without the entries `drop` names, or `null` when none is. */
function without<T>(list: readonly T[] | undefined, drop: (entry: T) => boolean): T[] | null {
  if (list === undefined) return null;
  let next: T[] | null = null;
  for (let i = 0; i < list.length; i += 1) {
    if (!drop(list[i]!)) {
      if (next !== null) next.push(list[i]!);
    } else if (next === null) next = list.slice(0, i);
  }
  return next;
}

/** How many of `favourites` are source `src`'s. */
function countOf(favourites: readonly { src: string }[], src: string): number {
  let count = 0;
  for (let i = 0; i < favourites.length; i += 1) if (favourites[i]!.src === src) count += 1;
  return count;
}

/**
 * How many favourite items of source `src` the profile holds: each viewer's pool (each item once,
 * whatever lists hold it), summed (step 81b1). The main viewer's are at the top, viewers 2 to 5's
 * in their `data`; in a viewer's view (`asViewer`, as Settings has it) that viewer's are at the
 * top and the main viewer's in `viewers[0].data`, so the sum is the same.
 */
export function sourceFavouriteCount(doc: (Pick<ProfileDoc, 'favourites'> & { viewers?: unknown }) | null, src: string): number {
  if (doc === null) return 0;
  let count = countOf(doc.favourites, src);
  const viewers = doc.viewers;
  if (!Array.isArray(viewers)) return count;
  for (let i = 0; i < viewers.length; i += 1) {
    const data = (viewers[i] as { data?: { favourites?: unknown } } | null)?.data;
    if (data !== undefined && data !== null && Array.isArray(data.favourites)) count += countOf(data.favourites as { src: string }[], src);
  }
  return count;
}

/** A viewer's data without source `src`'s items, or `null` when it holds none (nothing is copied then). */
function dataWithout(data: ViewerData, src: string): ViewerData | null {
  const favourites = without(data.favourites, (f) => f.src === src);
  const progress = withoutKeys(data.progress, (k) => ofSource(k, src));
  const shows = withoutKeys(data.shows, (k) => ofSource(k, src));
  const channels = without(data.channels, (c) => ofSource(c.item.key, src));
  const watched = without(data.watched, (w) => ofSource(w.key, src));
  let lists = false;
  const kept = data.favouriteLists;
  if (kept !== undefined) for (let i = 0; i < kept.length && !lists; i += 1) for (let k = 0; k < kept[i]!.keys.length; k += 1) if (ofSource(kept[i]!.keys[k]!, src)) lists = true;
  if (favourites === null && progress === null && shows === null && channels === null && watched === null && !lists) return null;
  const next: ViewerData = { favourites: favourites ?? data.favourites, progress: progress ?? data.progress, shows: shows ?? data.shows, channels: channels ?? data.channels };
  if (kept !== undefined) next.favouriteLists = lists ? kept.map((list) => ({ id: list.id, name: list.name, keys: list.keys.filter((k) => !ofSource(k, src)) })) : kept;
  // What was watched (step 92c): no field once none is left.
  const left = watched ?? data.watched;
  if (left !== undefined && left.length > 0) next.watched = left;
  if (data.prefs !== undefined) next.prefs = data.prefs;
  // Recent searches (step 96p3) name no source: kept.
  if (data.searches !== undefined) next.searches = data.searches;
  return next;
}

/**
 * `doc` without source `src` and everything that names it (a new object), or `null` when the
 * profile has no record of it: a source never in the profile changes nothing.
 */
export function removeSourceFromProfile(doc: ProfileDoc, src: string): ProfileDoc | null {
  const at = doc.sources.findIndex((s) => s.id === src);
  if (at === -1) return null;
  const next: ProfileDoc = { ...doc, sources: doc.sources.filter((s) => s.id !== src) };
  const guideSrc = 'u~' + src;
  const ownGuide = (epgSrc: string): boolean => epgSrc === guideSrc || epgSrc.indexOf(src + ':') === 0;

  // The guide the source's onboarding typed has the source's id; the guides the user added have their own.
  const guides = without(doc.guides, (g) => g.id === src);
  if (guides !== null) next.guides = guides;
  // The main viewer's own fields, then each other viewer's (step 81b1).
  const mainData: ViewerData = { favourites: doc.favourites, progress: doc.progress, shows: doc.shows, channels: doc.channels };
  if (doc.favouriteLists !== undefined) mainData.favouriteLists = doc.favouriteLists;
  if (doc.watched !== undefined) mainData.watched = doc.watched;
  const main = dataWithout(mainData, src);
  if (main !== null) {
    next.favourites = main.favourites;
    next.progress = main.progress;
    next.shows = main.shows;
    next.channels = main.channels;
    if (main.favouriteLists !== undefined) next.favouriteLists = main.favouriteLists;
    if (main.watched !== undefined) next.watched = main.watched;
    else delete next.watched;
  }
  const viewers = eachViewer(doc, (viewer) => {
    const data = viewer.data === undefined ? null : dataWithout(viewer.data, src);
    const groups = viewer.kids === undefined ? null : without(viewer.kids.groups, (g) => g.src === src);
    if (data === null && groups === null) return null;
    const changed: Viewer = { ...viewer };
    if (data !== null) changed.data = data;
    if (groups !== null) changed.kids = { lists: viewer.kids!.lists, groups };
    return changed;
  });
  if (viewers !== null) next.viewers = viewers;

  const player = { ...doc.player };
  if (player.last !== null && ofSource(player.last.item.key, src)) player.last = null;
  const containers = withoutKeys(doc.player.containers, (k) => k === src);
  if (containers !== null) player.containers = containers;
  const redirects = withoutKeys(doc.player.redirects, (k) => k === src);
  if (redirects !== null) player.redirects = redirects;
  const tracks = withoutKeys(doc.player.tracks, (k) => ofSource(k, src));
  if (tracks !== null) player.tracks = tracks;
  next.player = player;

  const offsets = withoutKeys(doc.epgOffsets, ownGuide);
  if (offsets !== null) {
    if (Object.keys(offsets).length > 0) next.epgOffsets = offsets;
    else delete next.epgOffsets;
  }
  const overrides = withoutKeys(doc.epgOverrides, (k) => ofSource(k, src) || ownGuide(doc.epgOverrides![k]!.epgSrc));
  if (overrides !== null) {
    if (Object.keys(overrides).length > 0) next.epgOverrides = overrides;
    else delete next.epgOverrides;
  }

  const hidden = without(doc.hiddenGroups, (g) => g.src === src);
  if (hidden !== null) {
    if (hidden.length > 0) next.hiddenGroups = hidden;
    else delete next.hiddenGroups;
  }
  const order = without(doc.groupOrder, (g) => g.src === src);
  if (order !== null) {
    if (order.length > 0) next.groupOrder = order;
    else delete next.groupOrder;
  }
  const reminders = without(doc.reminders, (r) => ofSource(r.key, src));
  if (reminders !== null) {
    if (reminders.length > 0) next.reminders = reminders;
    else delete next.reminders;
  }
  const skips = without(doc.reminderSkips, (s) => ofSource(s.key, src));
  if (skips !== null) {
    if (skips.length > 0) next.reminderSkips = skips;
    else delete next.reminderSkips;
  }
  const edits = without(doc.channelEdits, (e) => e.src === src);
  if (edits !== null) {
    if (edits.length > 0) next.channelEdits = edits;
    else delete next.channelEdits;
  }
  const parental = doc.parental;
  if (parental !== undefined && parental.groups !== undefined) {
    const groups = without(parental.groups, (g) => g.src === src);
    if (groups !== null) {
      const kept: ParentalDoc = { ...parental, groups };
      if (groups.length === 0) delete kept.groups;
      // (A document of nothing but its empty field is no document: the field goes.)
      if (Object.keys(kept).length > 0) next.parental = kept;
      else delete next.parental;
    }
  }
  return next;
}
