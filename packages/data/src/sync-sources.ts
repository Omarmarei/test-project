/**
 * Sync's `sources` section and the id map (ADR-018 §A, §B and §F; RELAY step 80d2b). Pure: the
 * HMACs that make a source's and a guide's household id, and a list's random one, are the
 * caller's (`@lablo/crypto/sync` with the id key), so data stays free of crypto.
 *
 * - **Items:** `s:<sid>` a source: its `type`, `name` and `server` (an Xtream source's `base`, an
 *   M3U link's origin), and its login (`user`, `password`) or link (`url`); a file sent from the
 *   phone, its type and name. `u:<guide sid>` a guide: its link's `origin`, its `url`, and its
 *   `offsetMinutes`. `z:<guide ref>` a guide's time offset (`minutes`), the ref in household ids.
 *   No registers and no caps. When a source was added (`added`) stays on each TV.
 * - **Logins and links travel only from a TV whose "Include logins and links" is on**
 *   (`backupLogins`). A TV with it off sends a source or guide it has the login of as the base has
 *   it (or with its server alone, when the base lacks it), so no login of its leaves it and it
 *   never takes the household's away. An apply keeps its own, and gives it the household's only
 *   where it has none.
 * - **A TV with it on** takes the household's login (a password changed on another TV), and fills
 *   in its own where the household's entry has none: the one apply that reads as an edit, and it
 *   only adds.
 * - **Apply:** a source or guide this TV maps that the household no longer has (removed on another
 *   TV) is removed as Settings removes one (`removeSourceFromProfile`, the guide list's `remove`);
 *   its catalog is the caller's (step 80f). Adding the household's other sources and guides is the
 *   caller's too (80f). The ids an apply returns name only the sources and guides the profile has.
 *
 * Worker code: no `split`, `Map` or `Set`; ids that are Object.prototype's names are own properties.
 */

import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';
import type { StoredGuide } from './epg-sources';
import { epgOffsetsOf, isEpgOffset } from './epg-sources';
import { favouriteListsOf } from './favourite-lists';
import { linkOrigin } from './logins';
import type { ProfileDoc, StoredSource } from './profile';
import { applyProfileEdit } from './profile';
import { removeSourceFromProfile } from './source-removal';
import type { SectionValues, SyncIds } from './sync-refs';
import { after, householdGuide, invert, liveItems, localGuide, own, put, table } from './sync-refs';
import { asViewer, viewerIds } from './viewers';

/** What makes the household's ids (ADR-018 §B): the caller's HMACs with the id key, and fresh list ids. */
export interface SyncIdMakers {
  /** A source's household id from its identity (`sourceSid`). */
  readonly sourceSid: (identity: string) => string;
  /** A guide's household id from its link (`guideSid`). */
  readonly guideSid: (link: string) => string;
  /** A new list's household id (`newListId`). */
  readonly listId: () => string;
}

export interface SyncIdsOptions {
  /** The household's `sources` document: a source or guide without its login or link takes the id of the one entry that matches it. */
  readonly household?: SyncDoc | null;
  /** The merge's `joined` for `fav`: a list's household id to the household's list it joined. */
  readonly joined?: Readonly<Record<string, string>>;
}

/** An Xtream server with its scheme and host in lower case, its port and path as given. */
function lowerHost(base: string): string {
  const start = base.indexOf('://');
  if (start === -1) return base;
  let end = base.indexOf('/', start + 3);
  if (end === -1) end = base.length;
  return base.slice(0, end).toLowerCase() + base.slice(end);
}

/**
 * A source's identity (ADR-018 §B), which its household id is made from: an Xtream source's server
 * (scheme and host in lower case), a newline and its user name; an M3U link's whole link; a file
 * from the phone, `file`, a newline and its name. `null` for a source without its login.
 */
export function sourceIdentity(source: StoredSource): string | null {
  if (source.type === 'm3u-file') return 'file\n' + source.name;
  if (source.type === 'xtream') return source.account === null ? null : lowerHost(source.account.base) + '\n' + source.account.username;
  return source.url === null || source.url === '' ? null : source.url;
}

/** `to` for `id` in `out`, unless `to` is missing or another local id has it. */
function claim(out: Record<string, string>, taken: Record<string, true>, id: string, to: string | null | undefined): void {
  if (to === null || to === undefined || taken[to] === true) return;
  taken[to] = true;
  put(out, id, to);
}

/** The server a source's entry names (`null`: a file has none). */
function serverOf(source: StoredSource): string | null {
  if (source.type === 'xtream') return source.account === null ? source.base : source.account.base;
  if (source.type === 'm3u') return source.url === null ? source.origin : linkOrigin(source.url);
  return null;
}

/** A guide's link's origin. */
function originOf(guide: StoredGuide): string {
  return guide.url === null ? guide.origin : linkOrigin(guide.url);
}

/** The one live household entry no local id has yet that `same` accepts (`null`: none, or two). */
function onlyMatch(entries: readonly { rest: string; item: SyncItem }[], taken: Record<string, true>, same: (item: SyncItem) => boolean): string | null {
  let found: string | null = null;
  for (const { rest, item } of entries) {
    if (taken[rest] === true || !same(item)) continue;
    if (found !== null) return null;
    found = rest;
  }
  return found;
}

/**
 * This TV's ids to the household's (ADR-018 §F), never one household id twice:
 * - a source or guide keeps the id it had (`previous`; a changed link or login keeps it too);
 *   a new one gets its identity's (`sourceIdentity`; a guide's link's), and one without its login
 *   or link the id of the one household entry of the same type, server and name (a guide: the
 *   same origin) that no other has;
 * - a list keeps its `lid`, or takes the one the merge joined it to (`joined`) unless another list
 *   here has that; a new list gets a new one (`listId`). Viewers 2 to 5's lists too, each keyed
 *   `<vid>/<local id>`, joined within their scope (`<vid>/<lid>` in `joined`; step 81g3).
 * Sources, guides and lists the profile no longer has leave the map. 80d3 stamps a removal with
 * the ids from before it, so a removed source's tombstone is sent before its id goes.
 */
export function syncIds(profile: ProfileDoc, previous: SyncIds | null, make: SyncIdMakers, options: SyncIdsOptions = {}): SyncIds {
  const household = options.household ?? null;

  const sources: Record<string, string> = {};
  const sids = table<true>();
  for (const source of profile.sources) claim(sources, sids, source.id, previous === null ? undefined : own(previous.sources, source.id));
  const bare: StoredSource[] = [];
  for (const source of profile.sources) {
    if (own(sources, source.id) !== undefined) continue;
    const identity = sourceIdentity(source);
    if (identity === null) bare.push(source);
    else claim(sources, sids, source.id, make.sourceSid(identity));
  }
  const theirSources = household === null ? [] : liveItems(household, 's');
  for (const source of bare) {
    const server = serverOf(source);
    if (server === null || server === '') continue;
    claim(sources, sids, source.id, onlyMatch(theirSources, sids, (item) => item.type === source.type && item.server === server && item.name === source.name));
  }

  const guides: Record<string, string> = {};
  const gsids = table<true>();
  for (const guide of profile.guides) claim(guides, gsids, guide.id, previous === null ? undefined : own(previous.guides, guide.id));
  const unlinked: StoredGuide[] = [];
  for (const guide of profile.guides) {
    if (own(guides, guide.id) !== undefined) continue;
    if (guide.url === null || guide.url === '') unlinked.push(guide);
    else claim(guides, gsids, guide.id, make.guideSid(guide.url));
  }
  const theirGuides = household === null ? [] : liveItems(household, 'u');
  for (const guide of unlinked) {
    const origin = originOf(guide);
    if (origin !== '') claim(guides, gsids, guide.id, onlyMatch(theirGuides, gsids, (item) => item.origin === origin));
  }

  const lists: Record<string, string> = {};
  const lids = table<true>();
  const joined = options.joined ?? {};
  const had = (id: string): string | undefined => (previous === null ? undefined : own(previous.lists, id));
  // Each list's key in the map (a viewer's `<vid>/<local id>`) and its scope's prefix in `joined`.
  const keys: string[] = [];
  const scopes: string[] = [];
  for (const list of favouriteListsOf(profile)) {
    keys.push(list.id);
    scopes.push('');
  }
  for (const vid of viewerIds(profile)) {
    for (const list of favouriteListsOf(asViewer(profile, vid))) {
      keys.push(vid + '/' + list.id);
      scopes.push(vid + '/');
    }
  }
  // Where the merge joined the list `key` had (its scope's prefix off), else `undefined`.
  const joinedTo = (key: string, at: number): string | undefined => {
    const lid = had(key);
    const to = lid === undefined ? undefined : own(joined, scopes[at] + lid);
    return to === undefined || to.indexOf(scopes[at] as string) !== 0 ? undefined : to.slice((scopes[at] as string).length);
  };
  keys.forEach((key, at) => {
    const lid = had(key);
    if (lid !== undefined && joinedTo(key, at) === undefined) claim(lists, lids, key, lid);
  });
  keys.forEach((key, at) => {
    const to = joinedTo(key, at);
    if (to !== undefined) claim(lists, lids, key, lids[to] === true ? had(key) : to);
  });
  for (const key of keys) if (own(lists, key) === undefined && had(key) === undefined) claim(lists, lids, key, make.listId());

  return { sources, lists, guides };
}

/** `map` with only the local ids `same` accepts, or `null` when it accepts them all. */
function keepIds(map: Readonly<Record<string, string>>, same: (id: string) => boolean): Record<string, string> | null {
  let dropped = false;
  const out: Record<string, string> = {};
  for (const id of Object.keys(map)) {
    if (same(id)) put(out, id, map[id] as string);
    else dropped = true;
  }
  return dropped ? out : null;
}

function sourceById(profile: ProfileDoc, id: string): StoredSource | null {
  for (const source of profile.sources) if (source.id === id) return source;
  return null;
}

function guideById(profile: ProfileDoc, id: string): StoredGuide | null {
  for (const guide of profile.guides) if (guide.id === id) return guide;
  return null;
}

/** A list's name by its local id (`undefined`: no such list; `null` is the catalog's "Favourites"). */
function listNameById(profile: ProfileDoc, id: string): string | null | undefined {
  for (const list of favouriteListsOf(profile)) if (list.id === id) return list.name;
  return undefined;
}

/**
 * The ids a restore keeps (ADR-018 §G, step 80d3b2). A restored document can hold another source,
 * guide or list under a local id the map has (ids start again at `s1` after a wipe), and stamping
 * with the map would write it over the household's entry of the one it replaced. So a local id
 * stays only where `before` and `after` hold the same thing under it: a source of the same identity
 * (`sourceIdentity`), a guide of the same link, a list of the same name. One without its login or
 * link on either side goes too: the next sync's `syncIds` matches it against the household's
 * entries, as it does a new one. `ids` itself when it keeps them all.
 */
export function restoredIds(ids: SyncIds, before: ProfileDoc, after: ProfileDoc): SyncIds {
  const sources = keepIds(ids.sources, (id) => {
    const was = sourceById(before, id);
    const now = sourceById(after, id);
    const identity = was === null ? null : sourceIdentity(was);
    return identity !== null && now !== null && sourceIdentity(now) === identity;
  });
  const guides = keepIds(ids.guides, (id) => {
    const was = guideById(before, id);
    const now = guideById(after, id);
    return was !== null && now !== null && was.url !== null && was.url !== '' && now.url === was.url;
  });
  const lists = keepIds(ids.lists, (id) => {
    const was = listNameById(before, id);
    return was !== undefined && listNameById(after, id) === was;
  });
  if (sources === null && guides === null && lists === null) return ids;
  return { sources: sources ?? ids.sources, lists: lists ?? ids.lists, guides: guides ?? ids.guides };
}

// ---- the section ----

/** The household id `map` gives `id`, when `id` is the first local id that has it (`back`). */
function mapped(map: Readonly<Record<string, string>>, back: Record<string, string>, id: string): string | null {
  const to = own(map, id);
  return to !== undefined && back[to] === id ? to : null;
}

const SOURCE_LOGIN: readonly string[] = ['server', 'user', 'password', 'url'];
const GUIDE_LOGIN: readonly string[] = ['origin', 'url'];

/** `out` with `from`'s `fields` that it has. */
function copyFields(out: Record<string, unknown>, from: Readonly<Record<string, unknown>>, fields: readonly string[]): void {
  for (const field of fields) {
    const value = own(from, field);
    if (value !== undefined) put(out, field, value);
  }
}

/** A source's login as its entry carries it (`null`: none here, or a file). */
function loginOf(source: StoredSource): Record<string, unknown> | null {
  if (source.type === 'xtream') return source.account === null ? null : { server: source.account.base, user: source.account.username, password: source.account.password };
  if (source.type === 'm3u') return source.url === null ? null : { server: linkOrigin(source.url), url: source.url };
  return null;
}

function sourceFields(source: StoredSource, sends: boolean, base: SyncItem | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = { type: source.type, name: source.name };
  const login = loginOf(source);
  if (login !== null && sends) copyFields(out, login, SOURCE_LOGIN);
  else if (login !== null && base !== undefined) copyFields(out, base, SOURCE_LOGIN);
  else {
    const server = serverOf(source);
    if (server !== null) out.server = server;
  }
  return out;
}

function guideFields(guide: StoredGuide, sends: boolean, base: SyncItem | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (guide.url !== null && sends) copyFields(out, { origin: originOf(guide), url: guide.url }, GUIDE_LOGIN);
  else if (guide.url !== null && base !== undefined) copyFields(out, base, GUIDE_LOGIN);
  else out.origin = originOf(guide);
  if (guide.offsetMinutes !== undefined) out.offsetMinutes = guide.offsetMinutes;
  return out;
}

/** The `sources` section's values (see the header). With the base, a TV that keeps its logins sends the base's. */
export function sourcesValues(profile: ProfileDoc, ids: SyncIds, base?: SyncDoc | null): SectionValues {
  const items: Record<string, Record<string, unknown>> = {};
  const sends = profile.backupLogins !== false;
  const was = (id: string): SyncItem | undefined => {
    const item = base === null || base === undefined ? undefined : own(base.items, id);
    return item === undefined || item.gone === true ? undefined : item;
  };
  const backSources = invert(ids.sources);
  for (const source of profile.sources) {
    const sid = mapped(ids.sources, backSources, source.id);
    if (sid !== null) put(items, 's:' + sid, sourceFields(source, sends, was('s:' + sid)));
  }
  const backGuides = invert(ids.guides);
  for (const guide of profile.guides) {
    const gsid = mapped(ids.guides, backGuides, guide.id);
    if (gsid !== null) put(items, 'u:' + gsid, guideFields(guide, sends, was('u:' + gsid)));
  }
  const offsets = epgOffsetsOf(profile);
  for (const ref of Object.keys(offsets)) {
    const theirs = householdGuide(ref, ids);
    if (theirs !== null && theirs !== '') put(items, 'z:' + theirs, { minutes: offsets[ref] });
  }
  return { items, registers: {} };
}

/** Whether this TV holds the household's `sources` item `id`: a source or guide it maps, an offset of one. */
export function sourcesRepresentable(id: string, ids: SyncIds): boolean {
  const sid = after(id, 's');
  if (sid !== null) return own(invert(ids.sources), sid) !== undefined;
  const gsid = after(id, 'u');
  if (gsid !== null) return own(invert(ids.guides), gsid) !== undefined;
  const ref = after(id, 'z');
  return ref !== null && ref !== '' && localGuide(ref, ids) !== null;
}

/** A source with the household's entry: its name, and its login where the header says. */
function updatedSource(source: StoredSource, entry: SyncItem, sends: boolean): StoredSource {
  const { id, added } = source;
  const { name, server, user, password, url } = entry;
  if (entry.type !== source.type || typeof name !== 'string') return source;
  if (source.type === 'xtream') {
    const login = typeof server === 'string' && typeof user === 'string' && typeof password === 'string';
    if (login && (source.account === null || sends)) return { id, type: 'xtream', name, account: { base: server, username: user, password }, added };
    if (source.account !== null) return { id, type: 'xtream', name, account: source.account, added };
    return { id, type: 'xtream', name, account: null, base: typeof server === 'string' ? server : source.base, added };
  }
  if (source.type === 'm3u') {
    if (typeof url === 'string' && url !== '' && (source.url === null || sends)) return { id, type: 'm3u', name, url, added };
    if (source.url !== null) return { id, type: 'm3u', name, url: source.url, added };
    return { id, type: 'm3u', name, url: null, origin: typeof server === 'string' ? server : source.origin, added };
  }
  return { id, type: 'm3u-file', name, added };
}

function isZoneMinutes(value: unknown): value is number {
  return typeof value === 'number' && Math.floor(value) === value && Math.abs(value) <= 24 * 60;
}

/** A guide with the household's entry: its zone, and its link where the header says. */
function updatedGuide(guide: StoredGuide, entry: SyncItem, sends: boolean): StoredGuide {
  const { url, origin, offsetMinutes } = entry;
  let out: StoredGuide;
  if (typeof url === 'string' && url !== '' && (guide.url === null || sends)) out = { id: guide.id, url };
  else if (guide.url !== null) out = { id: guide.id, url: guide.url };
  else out = { id: guide.id, url: null, origin: typeof origin === 'string' ? origin : guide.origin };
  if (isZoneMinutes(offsetMinutes)) out.offsetMinutes = offsetMinutes;
  return out;
}

/** `map`'s entries whose local id `present` has. */
function onlyPresent(map: Readonly<Record<string, string>>, present: Record<string, true>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of Object.keys(map)) if (present[id] === true) put(out, id, map[id] as string);
  return out;
}

/** The household's `sources` section on the profile (see the header), and the ids with what it removed taken out. */
export function applySources(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds): { profile: ProfileDoc; ids: SyncIds } {
  const sends = profile.backupLogins !== false;
  const entries = (kind: string): Record<string, SyncItem> => {
    const out = table<SyncItem>();
    for (const { rest, item } of liveItems(doc, kind)) out[rest] = item;
    return out;
  };

  // Sources: the household's fields on the ones this TV maps; those the household removed go.
  const theirSources = entries('s');
  const backSources = invert(ids.sources);
  const sources: StoredSource[] = [];
  const goneSources: string[] = [];
  for (const source of profile.sources) {
    const sid = mapped(ids.sources, backSources, source.id);
    const entry = sid === null ? undefined : theirSources[sid];
    if (sid !== null && entry === undefined) goneSources.push(source.id);
    sources.push(entry === undefined ? source : updatedSource(source, entry, sends));
  }
  let next: ProfileDoc = { ...profile, sources };
  for (const src of goneSources) next = removeSourceFromProfile(next, src) ?? next;

  // Guides: the same.
  const theirGuides = entries('u');
  const backGuides = invert(ids.guides);
  const guides: StoredGuide[] = [];
  const goneGuides: string[] = [];
  for (const guide of next.guides) {
    const gsid = mapped(ids.guides, backGuides, guide.id);
    const entry = gsid === null ? undefined : theirGuides[gsid];
    if (gsid !== null && entry === undefined) goneGuides.push(guide.id);
    guides.push(entry === undefined ? guide : updatedGuide(guide, entry, sends));
  }
  next = { ...next, guides };
  for (const id of goneGuides) next = applyProfileEdit(next, { kind: 'guide', change: { op: 'remove', id } }) ?? next;

  const hasSource = table<true>();
  for (const source of next.sources) hasSource[source.id] = true;
  const hasGuide = table<true>();
  for (const guide of next.guides) hasGuide[guide.id] = true;
  const kept: SyncIds = { sources: onlyPresent(ids.sources, hasSource), lists: ids.lists, guides: onlyPresent(ids.guides, hasGuide) };

  // Offsets: the household's this TV can place, then its own it can't send.
  const offsets: Record<string, number> = {};
  for (const { rest, item } of liveItems(doc, 'z')) {
    const ref = rest === '' ? null : localGuide(rest, kept);
    if (ref !== null && isEpgOffset(item.minutes) && item.minutes !== 0) put(offsets, ref, item.minutes);
  }
  const mine = epgOffsetsOf(next);
  for (const ref of Object.keys(mine)) if (householdGuide(ref, kept) === null) put(offsets, ref, mine[ref] as number);
  // An empty record stays where the profile had one, so nothing changes.
  if (Object.keys(offsets).length > 0 || next.epgOffsets !== undefined) next = { ...next, epgOffsets: offsets };
  return { profile: next, ids: kept };
}
