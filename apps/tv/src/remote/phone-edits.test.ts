import type { CatalogItem } from '@lablo/core';
import type { CategoryInfo, LoadedProfile, ProfileEdit } from '@lablo/data';
import type { KeyItemsRequest } from '@lablo/data/client';
import type { RelayEdit } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { PhoneEditSources } from './phone-edits';
import { createPhoneEdits } from './phone-edits';

/**
 * A phone's lineup edits on the TV (RELAY step 78f1): each wire edit becomes the `ProfileEdit` the
 * TV's own screens make, with the catalog's item for a key and a group's move made into the order
 * the Groups screen would store; `missing` for what isn't there now, `locked` for undoing a locked
 * channel's changes, `refused` where a key would be, for a write that changes nothing and for a
 * failure.
 */

interface Held<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
}

function held<T>(): Held<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Every promise settled: a macrotask comes after them all. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const NOW = 1764000000000;

/** A channel's key in the fake catalog: its source, category and slot. */
const keyOf = (src: string, catIdx: number, slot: number): string => `x:${src}:live:${catIdx}-${slot}`;

interface FakeCategory {
  readonly catIdx: number;
  readonly name: string;
  readonly size: number;
  /** Adult, or locked by the user (step 38): served only to an unlocked session. */
  readonly locked?: true;
}

/**
 * Source s1: "News" twice (an Xtream panel's two of one name), "Sports" (locked), "Kids" (the user
 * hid the group), an empty one, "Movies Live", "Gone" (its one channel hidden). Source s2: "Docs"
 * and "Music". The user's order: Movies Live (s1), Music (s2), Kids (s1).
 */
const CATS: Record<string, FakeCategory[]> = {
  s1: [
    { catIdx: 0, name: 'News', size: 2 },
    { catIdx: 1, name: 'Sports', size: 2, locked: true },
    { catIdx: 2, name: 'Kids', size: 2 },
    { catIdx: 3, name: 'News', size: 1 },
    { catIdx: 4, name: 'Empty', size: 0 },
    { catIdx: 5, name: 'Movies Live', size: 2 },
    { catIdx: 6, name: 'Gone', size: 1 },
  ],
  s2: [
    { catIdx: 0, name: 'Docs', size: 2 },
    { catIdx: 1, name: 'Music', size: 2 },
  ],
};

const NEWS_1 = keyOf('s1', 0, 0);
const NEWS_2 = keyOf('s1', 0, 1);
const KIDS_1 = keyOf('s1', 2, 0);
const DOCS_1 = keyOf('s2', 0, 0);
/** Gone's one channel: the user hid it. */
const HIDDEN = keyOf('s1', 6, 0);
/** The second "News"'s one channel: the user locked it. */
const LOCKED = keyOf('s1', 3, 0);
const SPORTS_1 = keyOf('s1', 1, 0);
/** A key no catalog has, and one of a source not stored. */
const UNKNOWN = keyOf('s1', 9, 9);
const ELSEWHERE = keyOf('s9', 0, 0);

/** A channel edit as the profile stores it (data's `channelEditsOf` reads it back). */
function editOf(key: string, change: Record<string, unknown>): Record<string, unknown> {
  const src = key.split(':')[1]!;
  return { key, src, kind: 'live', normName: 'x', added: 1, missingSince: null, ...change };
}

/** The item the query worker serves for `key`. */
function itemOf(key: string): CatalogItem {
  const [, src, , rest] = key.split(':') as [string, string, string, string];
  const catIdx = Number(rest.split('-')[0]);
  const group = CATS[src]!.find((c) => c.catIdx === catIdx)!.name;
  return { key, src, kind: 'live', name: `Ch ${rest}`, normName: `ch ${rest}`, group, epgId: `e.${rest}`, chno: null } as unknown as CatalogItem;
}

/** The favourite the TV's menus make of `key`'s item, added now. */
const fav = (key: string): Record<string, unknown> => {
  const item = itemOf(key) as unknown as Record<string, unknown>;
  return { key, src: item.src, kind: 'live', normName: item.normName, group: item.group, epgId: item.epgId, added: NOW };
};

function setup(options: { asLocked?: boolean } = {}) {
  const state = {
    free: true,
    unlocked: true,
    /** What `editProfile` answers: saved, changed nothing, or a failure. */
    write: true as boolean | 'throw',
    failProfile: false,
    failCategories: false,
    failKeys: false,
    /** The next `editProfile` waits for the test. */
    holdWrite: null as Held<void> | null,
  };
  const doc = {
    sources: [
      { id: 's1', name: 'One TV' },
      { id: 's2', name: 'Two TV' },
    ],
    favouriteLists: [
      { id: 'fav', name: null, keys: [NEWS_1, NEWS_2, 'x:s9:live:gone'] },
      { id: 'sport', name: 'Sport', keys: [] as string[] },
    ],
    hiddenGroups: [{ src: 's1', name: 'Kids' }],
    groupOrder: [
      { src: 's1', name: 'Movies Live' },
      { src: 's2', name: 'Music' },
      { src: 's1', name: 'Kids' },
    ],
    channelEdits: [editOf(HIDDEN, { hidden: true }), editOf(LOCKED, { locked: true }), editOf(NEWS_2, { name: 'My News' })],
  };
  /** Served while the session is locked: nothing of a locked category or channel. */
  const servable = (src: string, catIdx: number, key: string): boolean => {
    if (state.unlocked) return true;
    return CATS[src]!.find((c) => c.catIdx === catIdx)!.locked !== true && key !== LOCKED;
  };
  const calls = { profile: 0, categories: [] as string[], keys: [] as KeyItemsRequest[], edits: [] as ProfileEdit[], changed: [] as string[] };
  const sources: PhoneEditSources = {
    engine: {
      profile: () => {
        calls.profile += 1;
        if (state.failProfile) return Promise.reject(new Error('no worker'));
        return Promise.resolve({ doc } as unknown as LoadedProfile);
      },
      categories: (src) => {
        calls.categories.push(src);
        if (state.failCategories) return Promise.reject(new Error('no worker'));
        return Promise.resolve(
          (CATS[src] ?? []).map((c): CategoryInfo => {
            // The query worker's hidden places: the hidden channels, and while locked the locked ones.
            const hidden: number[] = [];
            for (let slot = 0; slot < c.size; slot += 1) {
              const key = keyOf(src, c.catIdx, slot);
              const edit = doc.channelEdits.find((e) => e.key === key);
              if (edit !== undefined && (edit.hidden === true || (!state.unlocked && edit.locked === true))) hidden.push(slot);
            }
            const info: CategoryInfo = { catIdx: c.catIdx, name: c.name, count: c.size, chunks: c.size > 0 ? [c.size] : [] };
            if (hidden.length > 0) info.hidden = hidden;
            if (c.locked === true) info.locked = true;
            return info;
          }),
        );
      },
      itemsByKey: (req) => {
        calls.keys.push(req);
        if (state.failKeys) return Promise.reject(new Error('no chunk'));
        const found: CatalogItem[] = [];
        for (const key of req.keys) {
          const m = /^x:(s\d):live:(\d+)-(\d+)$/.exec(key);
          if (m === null || req.sources.indexOf(m[1]!) === -1) continue;
          const cat = CATS[m[1]!]?.find((c) => c.catIdx === Number(m[2]));
          if (cat === undefined || Number(m[3]) >= cat.size || !servable(m[1]!, cat.catIdx, key)) continue;
          found.push(itemOf(key));
        }
        return Promise.resolve(found.slice(0, req.limit));
      },
      lockState: () => Promise.resolve({ pin: true, unlocked: state.unlocked, kinds: ['live'] }),
      editProfile: async (edit) => {
        calls.edits.push(edit);
        if (state.holdWrite !== null) await state.holdWrite.promise;
        if (state.write === 'throw') throw new Error('no worker');
        return state.write;
      },
    },
    changed: (lists) => {
      calls.changed.push(lists ? 'lists' : 'channels');
    },
  };
  const edits = createPhoneEdits({ sources, free: () => state.free, now: () => NOW, asLocked: options.asLocked });
  const run = (edit: RelayEdit) => edits.edit(edit);
  return { run, state, calls, doc };
}

const favourite = (change: Extract<RelayEdit, { kind: 'favourite' }>['change']): RelayEdit => ({ kind: 'favourite', change });
const group = (change: Extract<RelayEdit, { kind: 'group' }>['change']): RelayEdit => ({ kind: 'group', change });
const channel = (change: Extract<RelayEdit, { kind: 'channel' }>['change']): RelayEdit => ({ kind: 'channel', change });

describe("a phone's favourites edits (step 78f1)", () => {
  it("adds a channel to a list as the TV's menus do: its item from the catalog, added now", async () => {
    const t = setup();
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: KIDS_1 }))).toBeNull();
    expect(t.calls.edits).toEqual([{ kind: 'favourite', change: { op: 'add', list: 'sport', item: fav(KIDS_1) } }]);
    // One key, live, in the stored sources.
    expect(t.calls.keys).toEqual([{ keys: [KIDS_1], kind: 'live', sources: ['s1', 's2'], limit: 1 }]);
    expect(t.calls.changed).toEqual(['lists']);
  });

  it('makes a new list, holding the channel when one is given', async () => {
    const t = setup();
    expect(await t.run(favourite({ op: 'newList', id: 'p1', name: 'Kids', key: DOCS_1 }))).toBeNull();
    expect(await t.run(favourite({ op: 'newList', id: 'p2', name: null }))).toBeNull();
    expect(t.calls.edits).toEqual([
      { kind: 'favourite', change: { op: 'newList', id: 'p1', name: 'Kids', item: fav(DOCS_1) } },
      { kind: 'favourite', change: { op: 'newList', id: 'p2', name: null } },
    ]);
    expect(Object.keys(t.calls.edits[1]!.kind === 'favourite' ? t.calls.edits[1]!.change : {})).toEqual(['op', 'id', 'name']);
    expect(t.calls.keys).toHaveLength(1);
    expect(t.calls.changed).toEqual(['lists', 'lists']);
  });

  it("removes and moves a list's channel, renames, deletes and moves a list, as they come: no catalog lookup", async () => {
    const t = setup();
    const wire: Array<Extract<RelayEdit, { kind: 'favourite' }>['change']> = [
      { op: 'remove', list: 'fav', key: NEWS_1 },
      // A key no source has now is still the list's to remove, as on the TV's list screen.
      { op: 'remove', list: 'fav', key: 'x:s9:live:gone' },
      { op: 'move', list: 'fav', key: NEWS_2, to: 0 },
      { op: 'rename', list: 'fav', name: 'Mine' },
      { op: 'rename', list: 'sport', name: null },
      { op: 'removeList', list: 'sport' },
      { op: 'moveList', list: 'sport', to: 0 },
    ];
    for (const change of wire) expect([change.op, await t.run(favourite(change))]).toEqual([change.op, null]);
    expect(t.calls.edits).toEqual(wire.map((change) => ({ kind: 'favourite', change })));
    expect(t.calls.keys).toEqual([]);
    expect(t.calls.changed).toEqual(wire.map(() => 'lists'));
  });

  it("answers missing for a list that isn't there, a key not in the list, and a key the catalog doesn't have (or one locked while the session is)", async () => {
    const t = setup();
    const wire: Array<Extract<RelayEdit, { kind: 'favourite' }>['change']> = [
      { op: 'add', list: 'nope', key: KIDS_1 },
      { op: 'remove', list: 'nope', key: NEWS_1 },
      { op: 'move', list: 'nope', key: NEWS_1, to: 1 },
      { op: 'rename', list: 'nope', name: 'X' },
      { op: 'removeList', list: 'nope' },
      { op: 'moveList', list: 'nope', to: 0 },
      { op: 'remove', list: 'fav', key: KIDS_1 },
      { op: 'move', list: 'sport', key: NEWS_1, to: 0 },
      { op: 'add', list: 'sport', key: UNKNOWN },
      { op: 'add', list: 'sport', key: ELSEWHERE },
      { op: 'newList', id: 'p1', name: 'X', key: UNKNOWN },
    ];
    for (const change of wire) expect([JSON.stringify(change), await t.run(favourite(change))]).toEqual([JSON.stringify(change), 'missing']);
    t.state.unlocked = false;
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: LOCKED }))).toBe('missing');
    expect(await t.run(favourite({ op: 'newList', id: 'p2', name: 'X', key: SPORTS_1 }))).toBe('missing');
    expect([t.calls.edits, t.calls.changed]).toEqual([[], []]);
    t.state.unlocked = true;
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: LOCKED }))).toBeNull();
    expect(t.calls.edits).toEqual([{ kind: 'favourite', change: { op: 'add', list: 'sport', item: fav(LOCKED) } }]);
  });
});

/** Every group of the stored sources as the Groups screen lists them now, unlocked: the user's order first. */
const ML = { src: 's1', name: 'Movies Live' };
const MUSIC = { src: 's2', name: 'Music' };
const KIDS = { src: 's1', name: 'Kids' };
const NEWS = { src: 's1', name: 'News' };
const SPORTS = { src: 's1', name: 'Sports' };
const DOCS = { src: 's2', name: 'Docs' };

describe("a phone's group edits (step 78f1)", () => {
  it('hides and shows a group by its source and name', async () => {
    const t = setup();
    expect(await t.run(group({ op: 'hide', group: NEWS }))).toBeNull();
    expect(await t.run(group({ op: 'show', group: KIDS }))).toBeNull();
    expect(t.calls.edits).toEqual([
      { kind: 'group', change: { op: 'hide', group: NEWS } },
      { kind: 'group', change: { op: 'show', group: KIDS } },
    ]);
    expect(t.calls.changed).toEqual(['lists', 'lists']);
  });

  it("moves a group among its source's groups into the order the Groups screen would store: every stored source's groups once, the others where they were", async () => {
    const t = setup();
    // s1's groups as the phone lists them: Movies Live, Kids, News (both categories), Sports.
    expect(await t.run(group({ op: 'move', group: NEWS, to: 0 }))).toBeNull();
    // s2's: Music, Docs.
    expect(await t.run(group({ op: 'move', group: DOCS, to: 0 }))).toBeNull();
    expect(t.calls.edits).toEqual([
      { kind: 'group', change: { op: 'order', groups: [NEWS, MUSIC, ML, KIDS, SPORTS, DOCS] } },
      { kind: 'group', change: { op: 'order', groups: [ML, DOCS, KIDS, NEWS, SPORTS, MUSIC] } },
    ]);
    expect(t.calls.categories).toEqual(['s1', 's2', 's1', 's2']);
    expect(t.calls.changed).toEqual(['lists', 'lists']);
  });

  it('counts a place past the end as the last, and writes nothing for a move to its own place', async () => {
    const t = setup();
    expect(await t.run(group({ op: 'move', group: ML, to: 99 }))).toBeNull();
    expect(await t.run(group({ op: 'move', group: KIDS, to: 1 }))).toBe('refused');
    expect(await t.run(group({ op: 'move', group: SPORTS, to: 3 }))).toBe('refused');
    // The last one past the end is in its own place too.
    expect(await t.run(group({ op: 'move', group: SPORTS, to: 99 }))).toBe('refused');
    expect(t.calls.edits).toEqual([{ kind: 'group', change: { op: 'order', groups: [KIDS, MUSIC, NEWS, SPORTS, ML, DOCS] } }]);
    expect(t.calls.changed).toEqual(['lists']);
  });

  it('leaves locked groups out while the session is locked, as the screen does: a move stores the order without them, and a locked group is missing', async () => {
    const t = setup();
    t.state.unlocked = false;
    expect(await t.run(group({ op: 'move', group: NEWS, to: 0 }))).toBeNull();
    expect(await t.run(group({ op: 'hide', group: SPORTS }))).toBe('missing');
    expect(await t.run(group({ op: 'move', group: SPORTS, to: 0 }))).toBe('missing');
    t.state.unlocked = true;
    expect(await t.run(group({ op: 'hide', group: SPORTS }))).toBeNull();
    expect(t.calls.edits).toEqual([
      { kind: 'group', change: { op: 'order', groups: [NEWS, MUSIC, ML, KIDS, DOCS] } },
      { kind: 'group', change: { op: 'hide', group: SPORTS } },
    ]);
  });

  it("answers missing for a group that isn't among its source's groups: none of that name, empty, every channel hidden, of another source, or of a source not stored", async () => {
    const t = setup();
    const wire: Array<Extract<RelayEdit, { kind: 'group' }>['change']> = [
      { op: 'hide', group: { src: 's1', name: 'Nope' } },
      { op: 'move', group: { src: 's1', name: 'Empty' }, to: 0 },
      { op: 'hide', group: { src: 's1', name: 'Gone' } },
      { op: 'show', group: { src: 's2', name: 'News' } },
      { op: 'move', group: { src: 's9', name: 'News' }, to: 0 },
    ];
    for (const change of wire) expect([change.group, await t.run(group(change))]).toEqual([change.group, 'missing']);
    expect([t.calls.edits, t.calls.changed]).toEqual([[], []]);
  });
});

describe("a phone's channel edits (step 78f1)", () => {
  it('hides, renames and numbers a channel with its item from the catalog; shows one and undoes its changes by its key', async () => {
    const t = setup();
    const wire: Array<Extract<RelayEdit, { kind: 'channel' }>['change']> = [
      { op: 'hide', key: NEWS_1 },
      { op: 'rename', key: NEWS_1, name: 'News 24' },
      { op: 'rename', key: NEWS_1, name: null },
      { op: 'number', key: DOCS_1, number: 7 },
      { op: 'number', key: DOCS_1, number: null },
      // A hidden channel is still the catalog's.
      { op: 'show', key: HIDDEN },
      { op: 'reset', key: NEWS_2 },
    ];
    for (const change of wire) expect([change.op, await t.run(channel(change))]).toEqual([change.op, null]);
    expect(t.calls.edits).toEqual([
      { kind: 'channel', change: { op: 'hide', item: fav(NEWS_1) } },
      { kind: 'channel', change: { op: 'rename', item: fav(NEWS_1), name: 'News 24' } },
      { kind: 'channel', change: { op: 'rename', item: fav(NEWS_1), name: null } },
      { kind: 'channel', change: { op: 'number', item: fav(DOCS_1), number: 7 } },
      { kind: 'channel', change: { op: 'number', item: fav(DOCS_1), number: null } },
      { kind: 'channel', change: { op: 'show', key: HIDDEN } },
      { kind: 'channel', change: { op: 'reset', key: NEWS_2 } },
    ]);
    expect(t.calls.keys.map((req) => req.keys)).toEqual(wire.map((change) => [change.key]));
    expect(t.calls.changed).toEqual(wire.map(() => 'channels'));
  });

  it("answers locked for undoing a locked channel's changes (its lock would go with them), and missing for it while the session is locked", async () => {
    const t = setup();
    expect(await t.run(channel({ op: 'reset', key: LOCKED }))).toBe('locked');
    // Hiding a locked channel only restricts it more.
    expect(await t.run(channel({ op: 'hide', key: LOCKED }))).toBeNull();
    t.state.unlocked = false;
    expect(await t.run(channel({ op: 'reset', key: LOCKED }))).toBe('missing');
    expect(await t.run(channel({ op: 'rename', key: LOCKED, name: 'X' }))).toBe('missing');
    expect(await t.run(channel({ op: 'show', key: SPORTS_1 }))).toBe('missing');
    expect(t.calls.edits).toEqual([{ kind: 'channel', change: { op: 'hide', item: fav(LOCKED) } }]);
    expect(t.calls.changed).toEqual(['channels']);
  });

  it("answers missing for a key the catalog doesn't have, or one of a source not stored", async () => {
    const t = setup();
    expect(await t.run(channel({ op: 'hide', key: UNKNOWN }))).toBe('missing');
    expect(await t.run(channel({ op: 'show', key: ELSEWHERE }))).toBe('missing');
    expect(await t.run(channel({ op: 'reset', key: UNKNOWN }))).toBe('missing');
    expect(await t.run(channel({ op: 'number', key: ELSEWHERE, number: 3 }))).toBe('missing');
    expect([t.calls.edits, t.calls.changed]).toEqual([[], []]);
  });
});

describe("a helper's edits read the TV as locked (step 79d1)", () => {
  // The TV's own session is unlocked (someone at the TV typed the PIN): the worker serves the locked group and channel.
  it('answers missing for a locked channel or one of a locked group in a favourites edit, writing nothing', async () => {
    const t = setup({ asLocked: true });
    expect(t.state.unlocked).toBe(true);
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: LOCKED }))).toBe('missing');
    expect(await t.run(favourite({ op: 'newList', id: 'p2', name: 'X', key: SPORTS_1 }))).toBe('missing');
    expect([t.calls.edits, t.calls.changed]).toEqual([[], []]);
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: NEWS_1 }))).toBeNull();
    expect(t.calls.edits).toEqual([{ kind: 'favourite', change: { op: 'add', list: 'sport', item: fav(NEWS_1) } }]);
  });

  it('leaves locked groups out: a move stores the order without them, and a locked group is missing', async () => {
    const t = setup({ asLocked: true });
    expect(await t.run(group({ op: 'hide', group: SPORTS }))).toBe('missing');
    expect(await t.run(group({ op: 'move', group: SPORTS, to: 0 }))).toBe('missing');
    expect(await t.run(group({ op: 'move', group: NEWS, to: 0 }))).toBeNull();
    expect(t.calls.edits).toEqual([{ kind: 'group', change: { op: 'order', groups: [NEWS, MUSIC, ML, KIDS, DOCS] } }]);
  });

  it('answers missing for any change of a locked channel or one of a locked group (not even its reset says it is there)', async () => {
    const t = setup({ asLocked: true });
    expect(await t.run(channel({ op: 'reset', key: LOCKED }))).toBe('missing');
    expect(await t.run(channel({ op: 'hide', key: LOCKED }))).toBe('missing');
    expect(await t.run(channel({ op: 'rename', key: SPORTS_1, name: 'X' }))).toBe('missing');
    expect(await t.run(channel({ op: 'show', key: SPORTS_1 }))).toBe('missing');
    expect([t.calls.edits, t.calls.changed]).toEqual([[], []]);
    expect(await t.run(channel({ op: 'rename', key: NEWS_1, name: 'Mine' }))).toBeNull();
    // A channel with an edit that is no lock (a name of its own) isn't a locked one.
    expect(await t.run(channel({ op: 'rename', key: NEWS_2, name: 'Ours' }))).toBeNull();
    expect(t.calls.edits).toEqual([
      { kind: 'channel', change: { op: 'rename', item: fav(NEWS_1), name: 'Mine' } },
      { kind: 'channel', change: { op: 'rename', item: fav(NEWS_2), name: 'Ours' } },
    ]);
  });
});

describe("a phone's edit, answered (step 78f1)", () => {
  it("refuses an edit that changes nothing or goes past a cap (the worker's false), and one whose read or write fails; tells main only of edits that went through", async () => {
    const t = setup();
    t.state.write = false;
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: KIDS_1 }))).toBe('refused');
    expect(await t.run(group({ op: 'hide', group: NEWS }))).toBe('refused');
    expect(await t.run(channel({ op: 'hide', key: NEWS_1 }))).toBe('refused');
    t.state.write = 'throw';
    expect(await t.run(channel({ op: 'hide', key: NEWS_1 }))).toBe('refused');
    expect(t.calls.edits).toHaveLength(4);
    t.state.write = true;
    t.state.failProfile = true;
    expect(await t.run(favourite({ op: 'removeList', list: 'sport' }))).toBe('refused');
    t.state.failProfile = false;
    t.state.failCategories = true;
    expect(await t.run(group({ op: 'hide', group: NEWS }))).toBe('refused');
    t.state.failCategories = false;
    t.state.failKeys = true;
    expect(await t.run(channel({ op: 'hide', key: NEWS_1 }))).toBe('refused');
    expect(t.calls.edits).toHaveLength(4);
    expect(t.calls.changed).toEqual([]);
    // And one that goes through after them.
    t.state.failKeys = false;
    expect(await t.run(channel({ op: 'hide', key: NEWS_1 }))).toBeNull();
    expect(t.calls.changed).toEqual(['channels']);
  });

  it('refuses every edit where a key would be refused, reading nothing', async () => {
    const t = setup();
    t.state.free = false;
    expect(await t.run(favourite({ op: 'add', list: 'sport', key: KIDS_1 }))).toBe('refused');
    expect(await t.run(group({ op: 'hide', group: NEWS }))).toBe('refused');
    expect(await t.run(channel({ op: 'show', key: HIDDEN }))).toBe('refused');
    expect([t.calls.profile, t.calls.categories, t.calls.keys, t.calls.edits, t.calls.changed]).toEqual([0, [], [], [], []]);
  });

  it('runs edits one after another, each answered in turn', async () => {
    const t = setup();
    const gate = held<void>();
    t.state.holdWrite = gate;
    const answers: string[] = [];
    void t.run(group({ op: 'move', group: NEWS, to: 0 })).then((why) => answers.push(`move ${why}`));
    void t.run(channel({ op: 'hide', key: NEWS_1 })).then((why) => answers.push(`hide ${why}`));
    void t.run(favourite({ op: 'removeList', list: 'nope' })).then((why) => answers.push(`remove ${why}`));
    await flush();
    // The second hasn't read anything while the first is being written.
    expect([t.calls.edits.length, t.calls.keys, answers]).toEqual([1, [], []]);
    t.state.holdWrite = null;
    gate.resolve();
    await flush();
    expect(answers).toEqual(['move null', 'hide null', 'remove missing']);
    expect(t.calls.edits.map((e) => e.kind)).toEqual(['group', 'channel']);
  });
});
