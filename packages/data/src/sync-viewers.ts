/**
 * Sync across TVs: the `viewers` section (ADR-018 §A; RELAY step 81g4), viewers 2 to 5
 * themselves, so a viewer made on one TV appears on the others, with what fav, watch and recent
 * carry of its own (`sync-sections.ts`' scopes). Pure, and worker code: no `split`, `Map` or
 * `Set`; ids that are Object.prototype's names are own properties.
 *
 * - **Items** `v:<vid>`: `{name, colour, kind}`, its picture `avatar` when it has one (step 96w), and a kids viewer's allow-list `kids`: its lists
 *   by household `lid` (the id map keys a viewer's list `<vid>/<local id>`) and its groups as
 *   `{sid, kind, name}`, each sorted (an allow-list is a set). At most `MAX_VIEWERS - 1`.
 * - **Registers:** `main`, the main viewer's `{name, colour}` and its `avatar`; `order`, the vids in order.
 * - **The data stay the other sections'**: a viewer new to this TV comes with none, and fav,
 *   watch and recent, applied after this section, fill it. Player choices never sync.
 * - **Pending:** an allow-list's list or group this TV can't map (a list fav hasn't brought yet, a
 *   group of a source without its `sid` here) stays in the values from the base, so an apply that
 *   couldn't place it never reads as an edit; one this TV has and can't send yet (a list made
 *   during the run) stays in the profile. `settle` applies this section again after fav, so the
 *   lists fav brings join the allow-list.
 * - **The household's viewers are this TV's:** one it removed, or that its document lacks (past
 *   the cap), goes from this TV with its data. The one watching here is then the main viewer (the
 *   query worker's `viewer()` and `profile()` fall back to it at once; the session's locks stay).
 * - **A removed viewer's items go** (`sync-state.ts`' `stampSections`): fav's, watch's and
 *   recent's live entries in the scope of a viewer this section holds as removed become
 *   tombstones, on the TV that removed it and on one that added to it meanwhile.
 */

import type { SyncDoc, SyncMember } from '@lablo/core/sync-merge';
import { orderedIds } from '@lablo/core/sync-merge';
import type { ProfileDoc } from './profile';
import type { SectionValues, SyncIds } from './sync-refs';
import { invert, liveItems, own, put, table } from './sync-refs';
import type { KidsAllow, Viewer } from './viewers';
import { MAX_VIEWERS, colourOf, isViewerId, kidsOf, mainViewer, nameOf, setAvatar, viewerEntries, viewersOf } from './viewers';

/** A kids viewer's group in household ids. */
type GroupFields = { sid: string; kind: string; name: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function groupKey(group: GroupFields): string {
  return group.sid + ':' + group.kind + ':' + group.name;
}

function byKey(a: GroupFields, b: GroupFields): number {
  const x = groupKey(a);
  const y = groupKey(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Viewer `vid`'s lists: their household ids to their local ids (the first local id that claims one). */
function listsOf(ids: SyncIds, vid: string): Record<string, string> {
  const out = table<string>();
  const scope = vid + '/';
  for (const key of Object.keys(ids.lists)) {
    const lid = ids.lists[key] as string;
    if (key.indexOf(scope) === 0 && own(out, lid) === undefined) put(out, lid, key.slice(scope.length));
  }
  return out;
}

/** The section's values from the profile (see the header). */
export function viewersValues(profile: ProfileDoc, ids: SyncIds, base?: SyncDoc | null): SectionValues {
  const viewers = viewersOf(profile);
  const items: Record<string, Record<string, unknown>> = {};
  const order: string[] = [];
  for (let v = 1; v < viewers.length; v += 1) {
    const viewer = viewers[v] as Viewer;
    const fields: Record<string, unknown> = { name: viewer.name, colour: viewer.colour, kind: viewer.kind };
    setAvatar(fields, viewer.avatar);
    if (viewer.kids !== undefined) fields.kids = kidsFields(viewer.id, viewer.kids, ids, base);
    put(items, 'v:' + viewer.id, fields);
    order.push(viewer.id);
  }
  const { name, colour, avatar } = viewers[0] as Viewer;
  const main = { name, colour };
  setAvatar(main, avatar);
  return { items, registers: { main, order } };
}

/** A kids viewer's allow-list in household ids, with the base's entries this TV can't map. */
function kidsFields(vid: string, kids: KidsAllow, ids: SyncIds, base: SyncDoc | null | undefined): { lists: string[]; groups: GroupFields[] } {
  const lists: string[] = [];
  for (const id of kids.lists) {
    const lid = own(ids.lists, vid + '/' + id);
    if (lid !== undefined && lists.indexOf(lid) === -1) lists.push(lid);
  }
  const groups: GroupFields[] = [];
  for (const group of kids.groups) {
    const sid = own(ids.sources, group.src);
    if (sid !== undefined) groups.push({ sid, kind: group.kind, name: group.name });
  }
  const was = base === null || base === undefined ? undefined : own(base.items, 'v:' + vid);
  const theirs = was === undefined || was.gone === true || !isObject(was.kids) ? null : was.kids;
  if (theirs !== null) {
    const mine = listsOf(ids, vid);
    if (Array.isArray(theirs.lists)) {
      for (const lid of theirs.lists as unknown[]) if (typeof lid === 'string' && own(mine, lid) === undefined && lists.indexOf(lid) === -1) lists.push(lid);
    }
    const sources = invert(ids.sources);
    if (Array.isArray(theirs.groups)) {
      for (const group of theirs.groups as unknown[]) {
        if (isObject(group) && typeof group.sid === 'string' && typeof group.kind === 'string' && typeof group.name === 'string' && own(sources, group.sid) === undefined) {
          groups.push({ sid: group.sid, kind: group.kind, name: group.name });
        }
      }
    }
  }
  lists.sort();
  groups.sort(byKey);
  return { lists, groups };
}

/**
 * The profile with the household's viewers (see the header): `doc`'s live ones in its order, each
 * keeping this TV's data; the main viewer's name, colour and picture from `main`.
 */
export function applyViewers(profile: ProfileDoc, doc: SyncDoc, ids: SyncIds): ProfileDoc {
  const theirs = table<Record<string, unknown>>();
  const members: SyncMember[] = [];
  for (const { rest, item } of liveItems(doc, 'v')) {
    if (!isViewerId(rest) || (item.kind !== 'adult' && item.kind !== 'kids')) continue;
    theirs[rest] = item;
    members.push({ id: rest, t: item.t });
  }
  const local = table<Record<string, unknown>>();
  for (const entry of viewerEntries(profile)) local[entry.id as string] = entry;
  const stored: unknown = (profile as { viewers?: unknown }).viewers;
  const first: unknown = Array.isArray(stored) ? stored[0] : undefined;
  const main: unknown = own(doc.registers, 'main')?.value;
  const named = isObject(main) ? main : {};
  const mainEntry = { ...(isObject(first) ? first : mainViewer()), name: nameOf(named.name), colour: colourOf(named.colour) };
  setAvatar(mainEntry, named.avatar);
  const viewers: unknown[] = [mainEntry];
  for (const vid of orderedIds(own(doc.registers, 'order')?.value, members).slice(0, MAX_VIEWERS - 1)) {
    const item = theirs[vid] as Record<string, unknown>;
    const mine = local[vid];
    const entry: Record<string, unknown> = mine === undefined ? { id: vid } : { ...mine };
    entry.name = nameOf(item.name);
    entry.colour = colourOf(item.colour);
    setAvatar(entry, item.avatar);
    entry.kind = item.kind;
    if (item.kind === 'kids') entry.kids = localKids(vid, item.kids, ids, mine === undefined || mine.kind !== 'kids' ? null : kidsOf(mine.kids));
    else delete entry.kids;
    viewers.push(entry);
  }
  return { ...profile, viewers: viewers as Viewer[] };
}

/** The household's allow-list `value` in this TV's ids, with this TV's entries it can't send yet (`was`). */
function localKids(vid: string, value: unknown, ids: SyncIds, was: KidsAllow | null): KidsAllow {
  const kids = isObject(value) ? value : {};
  const mine = listsOf(ids, vid);
  const lists: string[] = [];
  if (Array.isArray(kids.lists)) {
    for (const lid of kids.lists as unknown[]) {
      const id = typeof lid === 'string' ? own(mine, lid) : undefined;
      if (id !== undefined) lists.push(id);
    }
  }
  const sources = invert(ids.sources);
  const groups: unknown[] = [];
  if (Array.isArray(kids.groups)) {
    for (const group of kids.groups as unknown[]) {
      const src = isObject(group) && typeof group.sid === 'string' ? own(sources, group.sid) : undefined;
      if (src !== undefined) groups.push({ src, kind: (group as Record<string, unknown>).kind, name: (group as Record<string, unknown>).name });
    }
  }
  if (was !== null) {
    for (const id of was.lists) if (own(ids.lists, vid + '/' + id) === undefined) lists.push(id);
    for (const group of was.groups) if (own(ids.sources, group.src) === undefined) groups.push(group);
  }
  return kidsOf({ lists, groups });
}
