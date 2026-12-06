/**
 * Sync across TVs: the merge (ADR-018 §E and §G; RELAY step 80c). Pure: no I/O, no clock, no
 * platform globals. The sync state (step 80d) builds the documents from the profile and back; the
 * sync worker (step 80e) opens them, merges, prunes and seals.
 *
 * A document is `{v, section, rev, pruned, items: {id: {t, gone?, …fields}}, registers: {name: {t, value}}}`:
 * - `t` is household time in ms (ADR-018 §G): when the item or register last changed;
 * - a removal is a tombstone `{t, gone: true}`, which the TV writing the section drops after
 *   180 days (`pruneTombstones`); `pruned` is the latest time a dropped tombstone had;
 * - ids are `<kind>:<rest>`. A group's members are `<kind>:<gid>:<rest>` and its own registers
 *   `<kind>:<gid>` (fav's lists; the layout names the kinds). A gid has no `:`.
 *
 * The merge of this TV's document (`local`: its base with its changes, a removal as a tombstone)
 * with the household's (`remote`), against the document it last pulled or pushed (`base`):
 * - what this TV hasn't changed (equal to the base, or absent here) is the remote's, so an item
 *   the remote lacks is gone (removed elsewhere, or past a cap elsewhere);
 * - a change meets the remote's by `t`: the later wins; at an equal `t` a tombstone, then the
 *   greater canonical JSON, so every TV picks the same;
 * - a change the remote lacks stays, unless the base had the item live and the change is no later
 *   than the remote's `pruned` (removed elsewhere, its tombstone since dropped: the removal may be
 *   the later);
 * - then the caps, newest first (an item past one takes the remote's tombstone, if it has one), and
 *   a removed group's members and registers go with it.
 * A first sync (no base: a TV that joined, was restored or rejoined) is a union: every local item
 * is a change, a register is the household's wherever it has one, and lists of one name (ignoring
 * case) are joined first. After a first sync, only a default list this TV made before a run brought
 * the household's joins it (step 80h4: two TVs' first stars each made one). No remote document (an
 * empty or swept slot) keeps this TV's whole.
 *
 * For 80d: stamp an edit with `stampAfter(now, the item it replaces)`, so it always wins over the
 * version it was made on; record a removal as a tombstone (an item merely missing here counts as
 * unchanged); at a first sync stamp items with the profile's own time (else 0) and leave out
 * registers at their default.
 *
 * No Map or Set (the sync worker's polyfills). Ids that are also Object.prototype's names
 * (`constructor`, `__proto__`) are read and written as own properties.
 */

export type SyncItem = { readonly t: number; readonly gone?: true; readonly [field: string]: unknown };
export type SyncRegister = { readonly t: number; readonly value: unknown };

type Entries<T> = Readonly<Record<string, T>>;

export type SyncDoc = {
  /** The section's format (`SYNC_DOC_VERSION`). */
  readonly v: number;
  readonly section: string;
  /** The slot's revision this document was pulled at or pushed as. */
  readonly rev: number;
  /** The latest `t` of a tombstone dropped from it (0: none). */
  readonly pruned: number;
  readonly items: Entries<SyncItem>;
  readonly registers: Entries<SyncRegister>;
};

/** A cap after the merge (ADR-018 §G): the newest `max` live items of a kind stay. */
export type SyncCap = {
  /** The items `<kind>:…` it counts; tombstones don't count. */
  readonly kind: string;
  readonly max: number;
  /** Counted per group (`<kind>:<gid>:…`): a list's members. */
  readonly perGroup?: boolean;
};

/**
 * Groups with a name (fav's lists): joined by name at a first sync, the default list after one too
 * (`joinGroups`); their members go with them.
 */
export type SyncGroups = {
  /** A group is the item `<kind>:<gid>`. */
  readonly kind: string;
  /** Its name is the register `<name>:<gid>`: a string, or `null` for the unnamed default list. */
  readonly name: string;
  /** The items `<kind>:<gid>:…` that belong to a group (a list's members). */
  readonly members: readonly string[];
  /** The group's other registers `<kind>:<gid>` (a list's order). */
  readonly registers: readonly string[];
  /** Registers whose value is an array of gids (the lists' own order). */
  readonly orders: readonly string[];
};

/**
 * A section's layout. With `scoped` (step 81g2: viewers 2 to 5's items in fav, watch and recent),
 * an id `<kind>:<scope>/<rest>` is that scope's: a scope is 1 to 16 lower-case letters or digits
 * (a viewer's id), so no `:` comes before its `/`. A scope's items count against `scoped`, each
 * scope apart, and the rest against `caps`; its lists join by name only to its own scope's
 * (`joinGroups`). A group's gid is then `<scope>/<gid>`, so a member's (`<kind>:<scope>/<gid>:<rest>`)
 * and a group register's carry the scope, and an order register of a scope is `<kind>:<scope>/`.
 * Never in a section whose ids may hold such text otherwise (settings' followed texts).
 */
export type SyncLayout = { readonly caps?: readonly SyncCap[]; readonly groups?: SyncGroups; readonly scoped?: readonly SyncCap[] };

export type SyncMerge = {
  readonly doc: SyncDoc;
  /**
   * This TV's groups joined to the household's, `{local gid: household gid}`: at a first sync by
   * name, after one its new default list (`joinGroups`).
   */
  readonly joined: Readonly<Record<string, string>>;
};

/** A group's member for `orderedIds`: its id and its `t`. */
export type SyncMember = { readonly id: string; readonly t: number };

type Entry = { readonly t: number; readonly gone?: true };

const hasOwn = Object.prototype.hasOwnProperty;

function own<T>(record: Entries<T>, key: string): T | undefined {
  return hasOwn.call(record, key) ? record[key] : undefined;
}

/** `record[key] = value` as an own property, whatever the key (`__proto__` included). */
function put<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
}

/** A lookup table with no prototype: `table[key]` is only ever what was put there. */
function table<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** Each own entry of a record, in its order. */
function entriesOf<T>(record: Entries<T>): [string, T][] {
  const out: [string, T][] = [];
  for (const key of Object.keys(record)) out.push([key, record[key] as T]);
  return out;
}

/** The keys of both records, each once: `a`'s first. */
function keysOf(a: object, b: object): string[] {
  const seen = table<true>();
  const out: string[] = [];
  for (const key of Object.keys(a).concat(Object.keys(b))) {
    if (seen[key] !== true) {
      seen[key] = true;
      out.push(key);
    }
  }
  return out;
}

/**
 * JSON with every object's keys sorted and `undefined` fields left out: the same text for the
 * same value on every TV, for comparing entries and breaking ties.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const element of value as unknown[]) parts.push(canonicalJson(element));
    return '[' + parts.join(',') + ']';
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const field = (value as Record<string, unknown>)[key];
      if (field !== undefined) parts.push(JSON.stringify(key) + ':' + canonicalJson(field));
    }
    return '{' + parts.join(',') + '}';
  }
  const text = JSON.stringify(value);
  return text === undefined ? 'null' : text;
}

function same(a: object | undefined, b: object | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a === b || canonicalJson(a) === canonicalJson(b);
}

/** The entry every TV keeps of two: the later `t`; at an equal `t` a tombstone, then the greater canonical JSON. */
function later<T extends Entry>(a: T, b: T): T {
  if (a.t !== b.t) return a.t > b.t ? a : b;
  const aGone = a.gone === true;
  if (aGone !== (b.gone === true)) return aGone ? a : b;
  return canonicalJson(a) >= canonicalJson(b) ? a : b;
}

function kindOf(id: string): string {
  const at = id.indexOf(':');
  return at < 0 ? id : id.slice(0, at);
}

/** The gid of a group `<kind>:<gid>`, a member `<kind>:<gid>:<rest>` or a group's register. */
function gidOf(id: string): string {
  const at = id.indexOf(':');
  if (at < 0) return '';
  const end = id.indexOf(':', at + 1);
  return end < 0 ? id.slice(at + 1) : id.slice(at + 1, end);
}

/** The scope of an id `<kind>:<scope>/<rest>` (see `SyncLayout`), or `''`. */
export function scopeOf(id: string): string {
  const at = id.indexOf(':');
  const slash = at < 0 ? -1 : id.indexOf('/', at + 1);
  if (slash < 0 || slash === at + 1 || slash > at + 17) return '';
  for (let i = at + 1; i < slash; i++) {
    const c = id.charCodeAt(i);
    if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57))) return '';
  }
  return id.slice(at + 1, slash);
}

/** A layout without scopes: every id is the section's own. */
function noScope(): string {
  return '';
}

function checkDoc(doc: SyncDoc | null, local: SyncDoc): void {
  if (doc !== null && (doc.section !== local.section || doc.v !== local.v)) {
    throw new RangeError(`sync: can't merge ${doc.section} v${doc.v} with ${local.section} v${local.v}`);
  }
}

/**
 * Merges this TV's section with the household's (see the header). `base` is the document this TV
 * last pulled or pushed, `null` at a first sync; `remote` is the household's, `null` when its slot
 * is empty or was swept. The result carries the remote's `rev` (0 without one): the base of the
 * next push. Throws a RangeError for documents of different sections or formats (the caller
 * checks `v` first: a higher one is neither applied nor pushed).
 */
export function mergeSection(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc | null, layout: SyncLayout = {}): SyncMerge {
  checkDoc(base, local);
  checkDoc(remote, local);
  if (remote === null) return { doc: tidy({ ...local, rev: 0 }, layout, {}), joined: {} };

  let mine = local;
  let joined: Record<string, string> = {};
  let theirs = table<true>();
  if (layout.groups !== undefined) {
    const join = joinGroups(base, local, remote, layout.groups, layout.scoped === undefined ? noScope : scopeOf);
    mine = join.doc;
    joined = join.joined;
    theirs = join.theirs;
  }
  const baseItems = base === null ? {} : base.items;
  const baseRegisters = base === null ? {} : base.registers;

  const items: Record<string, SyncItem> = {};
  for (const id of keysOf(mine.items, remote.items)) {
    const l = own(mine.items, id);
    const r = own(remote.items, id);
    const b = own(baseItems, id);
    let kept: SyncItem | undefined;
    if (l === undefined || same(l, b)) kept = r;
    else if (r !== undefined) kept = later(l, r);
    else if (b !== undefined && b.gone !== true && l.t <= remote.pruned) kept = undefined;
    else kept = l;
    if (kept !== undefined) put(items, id, kept);
  }

  const registers: Record<string, SyncRegister> = {};
  for (const name of keysOf(mine.registers, remote.registers)) {
    const l = own(mine.registers, name);
    const r = own(remote.registers, name);
    let kept: SyncRegister | undefined;
    if (base === null || theirs[name] === true) kept = r !== undefined ? r : l;
    else if (l === undefined || same(l, own(baseRegisters, name))) kept = r;
    else kept = r === undefined ? l : later(l, r);
    if (kept !== undefined) put(registers, name, kept);
  }

  const doc: SyncDoc = {
    v: local.v,
    section: local.section,
    rev: remote.rev,
    pruned: Math.max(local.pruned, remote.pruned),
    items,
    registers,
  };
  return { doc: tidy(doc, layout, remote.items), joined };
}

/**
 * The caps, then a removed group's members and registers out. An item past a cap whose id the
 * household holds as a tombstone takes that tombstone (merged again, the household's tombstone
 * would come back: tombstones don't count).
 */
function tidy(doc: SyncDoc, layout: SyncLayout, remoteItems: Entries<SyncItem>): SyncDoc {
  let items = doc.items;
  let registers = doc.registers;
  if (layout.caps !== undefined || layout.scoped !== undefined) items = capped(items, layout.caps ?? [], layout.scoped, remoteItems);
  if (layout.groups !== undefined) {
    const kept = withoutOrphans(items, registers, layout.groups);
    items = kept.items;
    registers = kept.registers;
  }
  return items === doc.items && registers === doc.registers ? doc : { ...doc, items, registers };
}

/** The items within their caps: `caps` for the section's own, `scoped` for each scope's apart (`SyncLayout`). */
function capped(items: Entries<SyncItem>, plain: readonly SyncCap[], scoped: readonly SyncCap[] | undefined, remoteItems: Entries<SyncItem>): Entries<SyncItem> {
  const buckets = table<{ max: number; members: SyncMember[] }>();
  const keys: string[] = [];
  const all = entriesOf(items);
  for (const [id, item] of all) {
    if (item.gone === true) continue;
    const kind = kindOf(id);
    const scope = scoped === undefined ? '' : scopeOf(id);
    const caps = scope === '' ? plain : (scoped as readonly SyncCap[]);
    let c = 0;
    while (c < caps.length && caps[c]?.kind !== kind) c++;
    const cap = caps[c];
    if (cap === undefined) continue;
    // A scope's buckets start with `/`, which the section's own (a number first) never do.
    const key = (scope === '' ? '' : '/' + scope + '/') + (cap.perGroup === true ? c + ':' + gidOf(id) : String(c));
    let bucket = buckets[key];
    if (bucket === undefined) {
      bucket = { max: cap.max, members: [] };
      buckets[key] = bucket;
      keys.push(key);
    }
    bucket.members.push({ id, t: item.t });
  }
  const drop = table<true>();
  let dropped = false;
  for (const key of keys) {
    const bucket = buckets[key] as { max: number; members: SyncMember[] };
    if (bucket.members.length <= bucket.max) continue;
    bucket.members.sort(newestFirst);
    for (const member of bucket.members.slice(bucket.max)) drop[member.id] = true;
    dropped = true;
  }
  if (!dropped) return items;
  const out: Record<string, SyncItem> = {};
  for (const [id, item] of all) {
    if (drop[id] !== true) {
      put(out, id, item);
    } else {
      const theirs = own(remoteItems, id);
      if (theirs !== undefined && theirs.gone === true) put(out, id, theirs);
    }
  }
  return out;
}

/** Newest first; at an equal `t`, the lesser id first (the same on every TV). */
function newestFirst(a: SyncMember, b: SyncMember): number {
  if (a.t !== b.t) return a.t > b.t ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function withoutOrphans(
  items: Entries<SyncItem>,
  registers: Entries<SyncRegister>,
  groups: SyncGroups,
): { items: Entries<SyncItem>; registers: Entries<SyncRegister> } {
  const live = table<true>();
  const allItems = entriesOf(items);
  for (const [id, item] of allItems) {
    if (kindOf(id) === groups.kind && item.gone !== true) live[gidOf(id)] = true;
  }
  const isOrphanItem = (id: string): boolean => groups.members.indexOf(kindOf(id)) >= 0 && live[gidOf(id)] !== true;
  const isOrphanRegister = (name: string): boolean => {
    const kind = kindOf(name);
    return (kind === groups.name || groups.registers.indexOf(kind) >= 0) && live[gidOf(name)] !== true;
  };
  return { items: without(allItems, items, isOrphanItem), registers: without(entriesOf(registers), registers, isOrphanRegister) };
}

/** The record less the entries `gone` names; the record itself when it names none. */
function without<T>(all: [string, T][], record: Entries<T>, gone: (key: string) => boolean): Entries<T> {
  let any = false;
  const out: Record<string, T> = {};
  for (const [key, value] of all) {
    if (gone(key)) any = true;
    else put(out, key, value);
  }
  return any ? out : record;
}

/** The name key of the unnamed default list (its name register `null`). */
const DEFAULT_KEY = 'default';

/** A group's name for joining: `null` for none (a group without its name register never joins). */
function nameKey(register: SyncRegister | undefined): string | null {
  if (register === undefined) return null;
  if (register.value === null) return DEFAULT_KEY;
  return typeof register.value === 'string' ? 'name:' + register.value.toLowerCase() : null;
}

/** The scopes (`''`: the section's own) in which a document holds a live default list: a live group whose name register is `null`. */
function defaultsIn(doc: SyncDoc, groups: SyncGroups, scope: (id: string) => string): Record<string, true> {
  const held = table<true>();
  for (const [id, item] of entriesOf(doc.items)) {
    if (kindOf(id) !== groups.kind || item.gone === true) continue;
    if (nameKey(own(doc.registers, groups.name + ':' + gidOf(id))) === DEFAULT_KEY) held[scope(id)] = true;
  }
  return held;
}

/**
 * Whether an order of gids, its joined ones renamed, is the base's (`was`; none: empty) once the
 * gids they joined are taken out: this TV changed it only by making the lists that joined.
 */
function onlyJoined(order: readonly unknown[], was: SyncRegister | undefined, joined: Readonly<Record<string, string>>): boolean {
  const target = table<true>();
  for (const gid of Object.keys(joined)) target[joined[gid] as string] = true;
  const rest: unknown[] = [];
  for (const element of order) if (typeof element !== 'string' || target[element] !== true) rest.push(element);
  return canonicalJson(rest) === canonicalJson(was === undefined ? [] : was.value);
}

type Joined = {
  readonly doc: SyncDoc;
  readonly joined: Record<string, string>;
  /** After a first sync, the registers that take the household's where it has one, as at a first sync. */
  readonly theirs: Record<string, true>;
};

/**
 * Lists of one name joined (ADR-018 §G): each live local group the household doesn't know by its
 * gid, whose name (ignoring case) a live household group has, takes that group's gid (the least,
 * when several have it), with its members and its other registers. Entries that meet keep the
 * later.
 * - At a first sync (no base), every name joins.
 * - After one, only the default list, and only on a TV whose base held no live default list
 *   (step 80h4): its first star made it before a run brought the household's, which another TV
 *   made the same way. Named lists made apart stay two (step 80c), and a TV that removed the
 *   household's default list and made a new one keeps it. The joined list's registers take the
 *   household's (`theirs`), and so does the lists' order where this TV changed it only by making
 *   the list that joined.
 * - A list joins only within its scope (`SyncLayout`; `scope` gives an id's), and the base's
 *   default list counts per scope.
 */
function joinGroups(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc, groups: SyncGroups, scope: (id: string) => string): Joined {
  const none: Joined = { doc: local, joined: {}, theirs: table<true>() };
  const held = base === null ? table<true>() : defaultsIn(base, groups, scope);
  const known = table<true>();
  const named = table<string>();
  for (const [id, item] of entriesOf(remote.items)) {
    if (kindOf(id) !== groups.kind) continue;
    const gid = gidOf(id);
    known[gid] = true;
    if (item.gone === true) continue;
    const key = nameKey(own(remote.registers, groups.name + ':' + gid));
    if (key === null) continue;
    // A scope has no `|` (nor a name key's start), so one scope's names never meet another's.
    const scoped = scope(id) + '|' + key;
    const least = named[scoped];
    if (least === undefined || gid < least) named[scoped] = gid;
  }

  const joined: Record<string, string> = {};
  let any = false;
  const localItems = entriesOf(local.items);
  for (const [id, item] of localItems) {
    if (kindOf(id) !== groups.kind) continue;
    const gid = gidOf(id);
    if (gid === '' || known[gid] === true || item.gone === true) continue;
    const key = nameKey(own(local.registers, groups.name + ':' + gid));
    if (key === null || (base !== null && (key !== DEFAULT_KEY || held[scope(id)] === true))) continue;
    const target = named[scope(id) + '|' + key];
    if (target !== undefined) {
      put(joined, gid, target);
      any = true;
    }
  }
  if (!any) return none;

  // The name register stays as it is: the household's, of the same name, stands (a first sync's
  // registers), and the local one goes as an orphan.
  const isGroupId = (kind: string): boolean =>
    kind === groups.kind || groups.members.indexOf(kind) >= 0 || groups.registers.indexOf(kind) >= 0;
  const rename = (id: string): string => {
    const kind = kindOf(id);
    if (!isGroupId(kind)) return id;
    const gid = gidOf(id);
    const target = own(joined, gid);
    return target === undefined ? id : kind + ':' + target + id.slice(kind.length + 1 + gid.length);
  };

  const items: Record<string, SyncItem> = {};
  for (const [id, item] of localItems) {
    const to = rename(id);
    const met = own(items, to);
    put(items, to, met === undefined ? item : later(met, item));
  }
  const registers: Record<string, SyncRegister> = {};
  const theirs = table<true>();
  for (const [name, entry] of entriesOf(local.registers)) {
    let register = entry;
    if (groups.orders.indexOf(kindOf(name)) >= 0 && Array.isArray(register.value)) {
      const order = renamedOrder(register.value as unknown[], joined);
      register = { t: register.t, value: order };
      if (base !== null && onlyJoined(order, own(base.registers, name), joined)) theirs[name] = true;
    }
    const to = rename(name);
    if (to !== name) theirs[to] = true;
    const met = own(registers, to);
    put(registers, to, met === undefined ? register : later(met, register));
  }
  return { doc: { ...local, items, registers }, joined, theirs };
}

/** An order of gids with the joined ones renamed, each gid once (its first place). */
function renamedOrder(order: readonly unknown[], joined: Readonly<Record<string, string>>): unknown[] {
  const seen = table<true>();
  const out: unknown[] = [];
  for (const element of order) {
    let gid = element;
    if (typeof gid === 'string') {
      const target = own(joined, gid);
      if (target !== undefined) gid = target;
      if (seen[gid as string] === true) continue;
      seen[gid as string] = true;
    }
    out.push(gid);
  }
  return out;
}

/**
 * The household time to stamp an edit with: `now`, but always after the entry it replaces, so the
 * edit wins over the version it was made on even when that one's stamp is ahead of this TV.
 */
export function stampAfter(now: number, previous?: { readonly t: number }): number {
  return previous === undefined || previous.t < now ? now : previous.t + 1;
}

/**
 * Before a merge and push (ADR-018 §G): a change stamped ahead of household time is set to it, so a
 * TV with its clock a year ahead can't win every merge; never to the base's own `t` or below, so
 * the change still wins over the version it replaced. Unchanged entries keep theirs.
 */
export function clampStamps(base: SyncDoc | null, local: SyncDoc, now: number): SyncDoc {
  const items = clampAll(local.items, base === null ? {} : base.items, now);
  const registers = clampAll(local.registers, base === null ? {} : base.registers, now);
  return items === local.items && registers === local.registers ? local : { ...local, items, registers };
}

function clampAll<T extends Entry>(entries: Entries<T>, base: Entries<T>, now: number): Entries<T> {
  let any = false;
  const out: Record<string, T> = {};
  for (const [id, entry] of entriesOf(entries)) {
    const was = own(base, id);
    // An unchanged entry is never past its limit: the base's `t` + 1 is.
    const limit = was === undefined ? now : Math.max(now, was.t + 1);
    if (entry.t > limit) {
      any = true;
      put(out, id, { ...entry, t: limit });
    } else {
      put(out, id, entry);
    }
  }
  return any ? out : entries;
}

/**
 * Before a push: tombstones from `keepMs` or longer before `now` go (ADR-018 §E: 180 days,
 * `SYNC_KEEP_DAYS`), and `pruned` becomes the latest `t` among them.
 */
export function pruneTombstones(doc: SyncDoc, now: number, keepMs: number): SyncDoc {
  const cutoff = now - keepMs;
  const items: Record<string, SyncItem> = {};
  let pruned = doc.pruned;
  let dropped = false;
  for (const [id, item] of entriesOf(doc.items)) {
    if (item.gone === true && item.t <= cutoff) {
      dropped = true;
      pruned = Math.max(pruned, item.t);
    } else {
      put(items, id, item);
    }
  }
  return dropped ? { ...doc, pruned, items } : doc;
}

/**
 * An order register's ids for display (ADR-018 §G): the members it names, in its order and each
 * once, then the members it doesn't name, oldest first (at an equal `t`, the lesser id first).
 */
export function orderedIds(order: unknown, members: readonly SyncMember[]): string[] {
  const member = table<true>();
  for (const m of members) member[m.id] = true;
  const placed = table<true>();
  const out: string[] = [];
  if (Array.isArray(order)) {
    for (const id of order as unknown[]) {
      if (typeof id === 'string' && member[id] === true && placed[id] !== true) {
        placed[id] = true;
        out.push(id);
      }
    }
  }
  const rest: SyncMember[] = [];
  for (const m of members) {
    if (placed[m.id] !== true) {
      placed[m.id] = true;
      rest.push(m);
    }
  }
  rest.sort(oldestFirst);
  for (const m of rest) out.push(m.id);
  return out;
}

function oldestFirst(a: SyncMember, b: SyncMember): number {
  if (a.t !== b.t) return a.t < b.t ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
