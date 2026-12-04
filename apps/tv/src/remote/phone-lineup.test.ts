import type { CatalogItem } from '@lablo/core';
import type { CategoryInfo, ItemRef, LoadedProfile } from '@lablo/data';
import type { KeyItemsRequest, LocatedChannel } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import type { LineupScope, PhoneLineupSources } from './phone-lineup';
import { PHONE_LINEUP_PAGE, createPhoneLineup } from './phone-lineup';

/**
 * A phone's lineup on the TV (RELAY step 78e1): the TV's sources, favourites lists, a source's
 * groups and a group's or a list's channels, as its own screens list them, a page at a time; a
 * channel's `play` plays it from its group, as a reminder's Watch does.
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

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

/** A channel's key in the fake catalog: its source, category, chunk and slot. */
const keyOf = (src: string, catIdx: number, chunk: number, slot: number): string => `x:${src}:live:${catIdx}-${chunk}-${slot}`;

interface FakeCategory {
  readonly catIdx: number;
  readonly name: string;
  readonly chunks: number[];
  /** Adult, or locked by the user (step 38): served only to an unlocked session. */
  readonly locked?: true;
}

/**
 * Source s1's live categories: "Movies Live" (the user ordered it first and hid it), "News" twice
 * (catIdx 0 and 3: an Xtream panel's two of one name), "Sports" (locked), "Kids" (every channel
 * hidden), an empty one. Source s2: "Docs", sized by the test.
 */
function catalog(docs: number): Record<string, FakeCategory[]> {
  const chunks: number[] = [];
  for (let left = docs; left > 0; left -= 100) chunks.push(Math.min(100, left));
  return {
    s1: [
      { catIdx: 0, name: 'News', chunks: [2, 1] },
      { catIdx: 1, name: 'Sports', chunks: [2], locked: true },
      { catIdx: 2, name: 'Kids', chunks: [2] },
      { catIdx: 3, name: 'News', chunks: [1] },
      { catIdx: 4, name: 'Empty', chunks: [] },
      { catIdx: 5, name: 'Movies Live', chunks: [2] },
    ],
    s2: [{ catIdx: 0, name: 'Docs', chunks }],
  };
}

/** A channel edit as the profile stores it (data's `channelEditsOf` reads it back). */
function editOf(key: string, change: Record<string, unknown>): Record<string, unknown> {
  const src = key.split(':')[1]!;
  return { key, src, kind: 'live', normName: 'x', added: 1, missingSince: null, ...change };
}

const RENAMED = keyOf('s1', 0, 0, 0);
const NUMBERED = keyOf('s1', 0, 0, 1);
const HIDDEN = keyOf('s1', 0, 1, 0);
const LOCKED = keyOf('s1', 3, 0, 0);
const KIDS = [keyOf('s1', 2, 0, 0), keyOf('s1', 2, 0, 1)];

function setup(options: { docs?: number; asLocked?: boolean } = {}) {
  const cats = catalog(options.docs ?? 2);
  const gens: Record<string, number> = { s1: 4, s2: 2 };
  const state = {
    free: true,
    licence: false,
    unlocked: true,
    /** Keys that read `null` now (gone since). */
    gone: new Set<string>(),
    failRead: false,
    /** The next `categories` (and `items`) answers wait for the test. */
    holdCategories: null as Held<void> | null,
    holdItems: null as Held<void> | null,
    /** `located`'s answer: found (the default), not found, or a failure. */
    locate: 'found' as 'found' | 'none' | 'fail',
  };
  const doc = {
    sources: [
      { id: 's1', name: 'One TV' },
      { id: 's2', name: 'Two TV' },
    ],
    favouriteLists: [
      { id: 'fav', name: null, keys: [NUMBERED, keyOf('s2', 0, 0, 0), 'x:s9:live:gone', LOCKED] },
      { id: 'sport', name: 'Sport', keys: [] as string[] },
      { id: 'more', name: 'More', keys: [HIDDEN] },
    ],
    hiddenGroups: [{ src: 's1', name: 'Movies Live' }],
    groupOrder: [{ src: 's1', name: 'Movies Live' }],
    channelEdits: [editOf(RENAMED, { name: 'My News' }), editOf(NUMBERED, { number: 101 }), editOf(HIDDEN, { hidden: true }), editOf(LOCKED, { locked: true }), ...KIDS.map((key) => editOf(key, { hidden: true }))],
  };
  /** The item the query worker serves at a place: the user's names and numbers on it. */
  const itemAt = (src: string, catIdx: number, chunk: number, slot: number): CatalogItem => {
    const key = keyOf(src, catIdx, chunk, slot);
    const name = key === RENAMED ? 'My News' : `Ch ${src} ${catIdx}.${chunk}.${slot}`;
    const chno = key === NUMBERED ? 101 : key === keyOf('s1', 5, 0, 0) ? 0 : key === keyOf('s1', 5, 0, 1) ? 2.5 : null;
    return { key, src, kind: 'live', name, group: cats[src]!.find((c) => c.catIdx === catIdx)!.name, chno } as CatalogItem;
  };
  /** Served while the session is locked: nothing of a locked category or channel. */
  const servable = (src: string, catIdx: number, key: string): boolean => {
    if (state.gone.has(key)) return false;
    if (state.unlocked) return true;
    return cats[src]!.find((c) => c.catIdx === catIdx)!.locked !== true && key !== LOCKED;
  };
  const calls = { categories: [] as string[], refs: [] as ItemRef[][], keys: [] as KeyItemsRequest[], located: [] as string[], played: [] as string[] };
  const order: string[] = [];
  const sources: PhoneLineupSources = {
    engine: {
      profile: () => Promise.resolve({ doc } as unknown as LoadedProfile),
      categories: async (src) => {
        calls.categories.push(src);
        if (state.holdCategories !== null) await state.holdCategories.promise;
        if (state.failRead) throw new Error('no worker');
        return (cats[src] ?? []).map((c): CategoryInfo => {
          const count = c.chunks.reduce((a, b) => a + b, 0);
          // The query worker's hidden places: the hidden channels, and while locked the locked ones.
          const hidden: number[] = [];
          let place = 0;
          c.chunks.forEach((size, chunk) => {
            for (let slot = 0; slot < size; slot += 1, place += 1) {
              const key = keyOf(src, c.catIdx, chunk, slot);
              const edit = doc.channelEdits.find((e) => e.key === key);
              if (edit !== undefined && (edit.hidden === true || (!state.unlocked && edit.locked === true))) hidden.push(place);
            }
          });
          const info: CategoryInfo = { catIdx: c.catIdx, name: c.name, count, chunks: c.chunks.slice() };
          if (hidden.length > 0) info.hidden = hidden;
          if (c.locked === true) info.locked = true;
          return info;
        });
      },
      sourceStatus: () => Promise.resolve(Object.keys(gens).map((src) => ({ src, gen: gens[src]! }))),
      items: async (refs) => {
        calls.refs.push(refs);
        if (state.holdItems !== null) await state.holdItems.promise;
        if (state.failRead) throw new Error('no chunk');
        return Promise.resolve(
          refs.map((r) => {
            const key = keyOf(r.src, r.catIdx, r.chunk, r.slot);
            return r.gen !== gens[r.src] || !servable(r.src, r.catIdx, key) ? null : itemAt(r.src, r.catIdx, r.chunk, r.slot);
          }),
        );
      },
      itemsByKey: (req) => {
        calls.keys.push(req);
        if (state.failRead) return Promise.reject(new Error('no chunk'));
        const found: CatalogItem[] = [];
        for (const key of req.keys) {
          const m = /^x:(s\d):live:(\d+)-(\d+)-(\d+)$/.exec(key);
          if (m === null || req.sources.indexOf(m[1]!) === -1) continue;
          const [src, catIdx, chunk, slot] = [m[1]!, Number(m[2]), Number(m[3]), Number(m[4])];
          if (servable(src, catIdx, key)) found.push(itemAt(src, catIdx, chunk, slot));
        }
        return Promise.resolve(found);
      },
      lockState: () => Promise.resolve({ pin: true, unlocked: state.unlocked, kinds: ['live'] }),
    },
    locked: () => state.licence,
    locate: (key) => {
      calls.located.push(key);
      if (state.locate === 'fail') return Promise.reject(new Error('no worker'));
      if (state.locate === 'none') return Promise.resolve(null);
      const m = /^x:(s\d):live:(\d+)-(\d+)-(\d+)$/.exec(key)!;
      const [src, catIdx, chunk, slot] = [m[1]!, Number(m[2]), Number(m[3]), Number(m[4])];
      return Promise.resolve({ src, kind: 'live', gen: gens[src]!, catIdx, chunk, slot, item: itemAt(src, catIdx, chunk, slot) } as LocatedChannel);
    },
    open: (channel) => {
      order.push('open');
      calls.played.push(channel.item.key);
    },
  };
  const lineup = createPhoneLineup({
    sources,
    free: () => state.free,
    closeKeyboard: () => order.push('keyboard'),
    activity: () => order.push('activity'),
    asLocked: options.asLocked,
  });
  const page = (of: LineupScope, from = 0, n = 4) => lineup.page(n, of, from);
  return { lineup, page, state, calls, order, doc };
}

const rowsOf = (answer: unknown): Array<Record<string, unknown>> => (answer as { rows: Array<Record<string, unknown>> }).rows;
const keysOf = (answer: unknown): string[] => rowsOf(answer).map((row) => row.key as string);
const NEWS: LineupScope = { t: 'group', src: 's1', name: 'News' };

describe('a phone lineup page (step 78e1)', () => {
  it("lists the profile's sources in its order", async () => {
    const t = setup();
    expect(await t.page({ t: 'sources' })).toEqual({
      k: 'lineup',
      re: 4,
      total: 2,
      from: 0,
      rows: [
        { t: 'source', src: 's1', name: 'One TV' },
        { t: 'source', src: 's2', name: 'Two TV' },
      ],
    });
  });

  it('lists the favourites lists in their order, each with its count of keys ("Favourites" stays null)', async () => {
    const t = setup();
    expect(await t.page({ t: 'lists' })).toEqual({
      k: 'lineup',
      re: 4,
      total: 3,
      from: 0,
      rows: [
        { t: 'list', id: 'fav', name: null, count: 4 },
        { t: 'list', id: 'sport', name: 'Sport', count: 0 },
        { t: 'list', id: 'more', name: 'More', count: 1 },
      ],
    });
  });

  it("lists a source's groups in the rail's order: hidden ones marked, the locked one marked while unlocked, same-named ones as one row", async () => {
    const t = setup();
    const answer = await t.page({ t: 'groups', src: 's1' });
    expect(answer).toMatchObject({ k: 'lineup', re: 4, total: 3, from: 0 });
    // "Kids" (every channel hidden) and "Empty" are left out; "News" counts its shown channels (catIdx 0's two and 3's one).
    expect(rowsOf(answer)).toEqual([
      { t: 'group', src: 's1', name: 'Movies Live', count: 2, hidden: true },
      { t: 'group', src: 's1', name: 'News', count: 3 },
      { t: 'group', src: 's1', name: 'Sports', count: 2, locked: true },
    ]);
    expect(t.calls.categories).toEqual(['s1']);
  });

  it('leaves the locked group out while the session is locked, and a locked channel out of its count', async () => {
    const t = setup();
    t.state.unlocked = false;
    const answer = await t.page({ t: 'groups', src: 's1' });
    expect(rowsOf(answer)).toEqual([
      { t: 'group', src: 's1', name: 'Movies Live', count: 2, hidden: true },
      { t: 'group', src: 's1', name: 'News', count: 2 },
    ]);
  });

  it("lists another source's groups alone", async () => {
    const t = setup();
    expect(rowsOf(await t.page({ t: 'groups', src: 's2' }))).toEqual([{ t: 'group', src: 's2', name: 'Docs', count: 2 }]);
  });

  it("lists a group's channels where each is stored: numbers as the TV shows them, every mark", async () => {
    const t = setup();
    const answer = await t.page(NEWS);
    // Its places: catIdx 0's three and 3's one (the hidden and the locked counted).
    expect(answer).toMatchObject({ k: 'lineup', re: 4, total: 4, from: 0 });
    expect(rowsOf(answer)).toEqual([
      // The user's name; its place in the provider's whole list (s1's catIdx 0 starts it).
      { t: 'item', key: RENAMED, kind: 'live', name: 'My News', num: 1, edited: true },
      // The user's number, and in a favourites list.
      { t: 'item', key: NUMBERED, kind: 'live', name: 'Ch s1 0.0.1', num: 101, fav: true, edited: true },
      // Hidden: still listed, its place kept (chunk 1 starts after chunk 0's two); in the second list.
      { t: 'item', key: HIDDEN, kind: 'live', name: 'Ch s1 0.1.0', num: 3, hidden: true, fav: true },
      // catIdx 3 starts after catIdx 0, 1 and 2's seven places (the empty catIdx 4 has none); locked by the user, in a list.
      { t: 'item', key: LOCKED, kind: 'live', name: 'Ch s1 3.0.0', num: 8, locked: true, fav: true },
    ]);
    // Every source's categories (a channel's place counts the sources before it), then its places at s1's generation.
    expect(t.calls.categories).toEqual(['s1', 's2']);
    expect(t.calls.refs).toEqual([
      [
        { src: 's1', kind: 'live', gen: 4, catIdx: 0, chunk: 0, slot: 0 },
        { src: 's1', kind: 'live', gen: 4, catIdx: 0, chunk: 0, slot: 1 },
        { src: 's1', kind: 'live', gen: 4, catIdx: 0, chunk: 1, slot: 0 },
        { src: 's1', kind: 'live', gen: 4, catIdx: 3, chunk: 0, slot: 0 },
      ],
    ]);
  });

  it("leaves a locked channel out of its group's rows while the session is locked (the worker reads it null)", async () => {
    const t = setup();
    t.state.unlocked = false;
    const answer = await t.page(NEWS);
    expect(keysOf(answer)).toEqual([RENAMED, NUMBERED, HIDDEN]);
    expect(answer).toMatchObject({ total: 4 });
  });

  it("numbers a channel of a later source after every channel of the ones before it", async () => {
    const t = setup();
    const answer = await t.page({ t: 'group', src: 's2', name: 'Docs' });
    // s1's ten places (2+1, 2, 2, 1, 2; the empty category has none), then Docs' own.
    expect(rowsOf(answer).map((row) => row.num)).toEqual([11, 12]);
    expect(rowsOf(answer)[1]).toEqual({ t: 'item', key: keyOf('s2', 0, 0, 1), kind: 'live', name: 'Ch s2 0.0.1', num: 12 });
  });

  it('reads a locked group only while the session is unlocked', async () => {
    const t = setup();
    const sports: LineupScope = { t: 'group', src: 's1', name: 'Sports' };
    expect(keysOf(await t.page(sports))).toEqual([keyOf('s1', 1, 0, 0), keyOf('s1', 1, 0, 1)]);
    t.state.unlocked = false;
    expect(await t.page(sports, 0, 5)).toEqual({ k: 'ack', re: 5, why: 'missing' });
  });

  it("lists a list's channels in its order, numbered by their place, read by key from the stored sources", async () => {
    const t = setup();
    const answer = await t.page({ t: 'list', id: 'fav' });
    expect(answer).toMatchObject({ k: 'lineup', re: 4, total: 4, from: 0 });
    // A key no source has now is left out, its place kept; no `fav` mark in a list.
    expect(rowsOf(answer)).toEqual([
      { t: 'item', key: NUMBERED, kind: 'live', name: 'Ch s1 0.0.1', num: 1, edited: true },
      { t: 'item', key: keyOf('s2', 0, 0, 0), kind: 'live', name: 'Ch s2 0.0.0', num: 2 },
      { t: 'item', key: LOCKED, kind: 'live', name: 'Ch s1 3.0.0', num: 4, locked: true },
    ]);
    expect(t.calls.keys).toEqual([{ keys: [NUMBERED, keyOf('s2', 0, 0, 0), 'x:s9:live:gone', LOCKED], kind: 'live', sources: ['s1', 's2'], limit: 4 }]);
  });

  it('leaves a locked channel out of a list while the session is locked', async () => {
    const t = setup();
    t.state.unlocked = false;
    expect(keysOf(await t.page({ t: 'list', id: 'fav' }))).toEqual([NUMBERED, keyOf('s2', 0, 0, 0)]);
  });

  it("sends no number the wire can't carry: a provider's 0 or a fraction", async () => {
    const t = setup();
    const answer = await t.page({ t: 'group', src: 's1', name: 'Movies Live' });
    expect(rowsOf(answer)).toEqual([
      { t: 'item', key: keyOf('s1', 5, 0, 0), kind: 'live', name: 'Ch s1 5.0.0' },
      { t: 'item', key: keyOf('s1', 5, 0, 1), kind: 'live', name: 'Ch s1 5.0.1' },
    ]);
  });

  it("cuts a source's name to the wire's 256 characters", async () => {
    const t = setup();
    t.doc.sources[0]!.name = 'n'.repeat(300);
    expect(rowsOf(await t.page({ t: 'sources' }))[0]).toEqual({ t: 'source', src: 's1', name: 'n'.repeat(256) });
  });

  it('answers an empty list with no rows', async () => {
    const t = setup();
    expect(await t.page({ t: 'list', id: 'sport' })).toEqual({ k: 'lineup', re: 4, total: 0, from: 0, rows: [] });
  });

  it('says missing for a source, a group or a list that is not there', async () => {
    const t = setup();
    for (const of of [
      { t: 'groups', src: 's9' },
      { t: 'group', src: 's9', name: 'News' },
      { t: 'group', src: 's1', name: 'Weather' },
      { t: 'group', src: 's1', name: 'Empty' },
      { t: 'list', id: 'gone' },
    ] as LineupScope[]) {
      expect(await t.page(of), JSON.stringify(of)).toEqual({ k: 'ack', re: 4, why: 'missing' });
    }
  });
});

describe("a helper's lineup reads the TV as locked (step 79d1)", () => {
  // The TV's own session is unlocked (someone at the TV typed the PIN): the worker serves the locked group and channel.
  it("leaves the locked group out of a source's groups, with no locked mark (the locked channel's place may stay in a count)", async () => {
    const t = setup({ asLocked: true });
    expect(t.state.unlocked).toBe(true);
    expect(rowsOf(await t.page({ t: 'groups', src: 's1' }))).toEqual([
      { t: 'group', src: 's1', name: 'Movies Live', count: 2, hidden: true },
      { t: 'group', src: 's1', name: 'News', count: 3 },
    ]);
  });

  it('says missing for a locked group, and leaves a locked channel out of its group', async () => {
    const t = setup({ asLocked: true });
    expect(await t.page({ t: 'group', src: 's1', name: 'Sports' }, 0, 5)).toEqual({ k: 'ack', re: 5, why: 'missing' });
    const answer = await t.page(NEWS);
    expect(keysOf(answer)).toEqual([RENAMED, NUMBERED, HIDDEN]);
    expect(answer).toMatchObject({ total: 4 });
  });

  it("leaves a locked channel, and a channel of a locked group, out of a list (their places kept)", async () => {
    const t = setup({ asLocked: true });
    t.doc.favouriteLists[0]!.keys.push(keyOf('s1', 1, 0, 1));
    const answer = await t.page({ t: 'list', id: 'fav' });
    expect(answer).toMatchObject({ total: 5 });
    expect(rowsOf(answer)).toEqual([
      { t: 'item', key: NUMBERED, kind: 'live', name: 'Ch s1 0.0.1', num: 1, edited: true },
      { t: 'item', key: keyOf('s2', 0, 0, 0), kind: 'live', name: 'Ch s2 0.0.0', num: 2 },
    ]);
  });

  it('reads as the locked session does when the TV is locked too', async () => {
    const t = setup({ asLocked: true });
    t.state.unlocked = false;
    expect(rowsOf(await t.page({ t: 'groups', src: 's1' }))).toEqual([
      { t: 'group', src: 's1', name: 'Movies Live', count: 2, hidden: true },
      { t: 'group', src: 's1', name: 'News', count: 2 },
    ]);
    expect(keysOf(await t.page({ t: 'list', id: 'fav' }))).toEqual([NUMBERED, keyOf('s2', 0, 0, 0)]);
  });
});

describe('a phone lineup page, paged (step 78e1)', () => {
  it('reads a big group 100 places at a time, only what each page needs', async () => {
    const t = setup({ docs: 250 });
    const docs: LineupScope = { t: 'group', src: 's2', name: 'Docs' };
    const first = await t.page(docs);
    expect(first).toMatchObject({ total: 250, from: 0 });
    expect(rowsOf(first)).toHaveLength(PHONE_LINEUP_PAGE);
    expect(PHONE_LINEUP_PAGE).toBe(100);
    expect(t.calls.refs.map((refs) => refs.length)).toEqual([100]);
    const second = await t.page(docs, 100, 5);
    expect(second).toMatchObject({ re: 5, total: 250, from: 100 });
    expect(rowsOf(second)[0]!.key).toBe(keyOf('s2', 0, 1, 0));
    // Docs starts after s1's ten places: its 101st channel is 111.
    expect(rowsOf(second)[0]!.num).toBe(111);
    const third = await t.page(docs, 200, 6);
    expect(rowsOf(third).map((row) => row.key)).toEqual(Array.from({ length: 50 }, (_, i) => keyOf('s2', 0, 2, i)));
    // Past the end: no rows, nothing read.
    expect(await t.page(docs, 250, 7)).toEqual({ k: 'lineup', re: 7, total: 250, from: 250, rows: [] });
    expect(t.calls.refs.map((refs) => refs.length)).toEqual([100, 100, 50]);
    // The held group: its categories were read once.
    expect(t.calls.categories).toEqual(['s1', 's2']);
  });

  it('counts `from` in the rows built: items that read null since are left out and the page fills from the next', async () => {
    const t = setup({ docs: 250 });
    for (let slot = 0; slot < 10; slot += 1) t.state.gone.add(keyOf('s2', 0, 0, slot));
    const docs: LineupScope = { t: 'group', src: 's2', name: 'Docs' };
    const first = await t.page(docs);
    expect(rowsOf(first)).toHaveLength(100);
    expect(rowsOf(first)[0]!.key).toBe(keyOf('s2', 0, 0, 10));
    expect(rowsOf(first)[99]!.key).toBe(keyOf('s2', 0, 1, 9));
    expect(t.calls.refs.map((refs) => refs.length)).toEqual([100, 100]);
    expect(rowsOf(await t.page(docs, 100, 5))[0]!.key).toBe(keyOf('s2', 0, 1, 10));
  });

  it('reads again from 0, and for another scope; a later `from` of another scope reads that one from its start', async () => {
    const t = setup();
    await t.page({ t: 'groups', src: 's1' });
    await t.page({ t: 'groups', src: 's1' }, 1, 5);
    expect(t.calls.categories).toEqual(['s1']);
    await t.page({ t: 'groups', src: 's1' });
    expect(t.calls.categories).toEqual(['s1', 's1']);
    const answer = await t.page({ t: 'groups', src: 's2' }, 0, 6);
    expect(rowsOf(answer)[0]).toMatchObject({ name: 'Docs' });
    const later = await t.page(NEWS, 2, 7);
    expect(later).toMatchObject({ re: 7, total: 4, from: 2 });
    expect(keysOf(later)).toEqual([HIDDEN, LOCKED]);
    // Back to the source's groups: another scope than the one held, read again.
    expect(rowsOf(await t.page({ t: 'groups', src: 's1' }, 1, 8))).toHaveLength(2);
  });

  it('tells each scope from another at a later `from`: a source, a group and a list by their names', async () => {
    const t = setup();
    await t.page({ t: 'groups', src: 's1' });
    // s2 has one group: nothing from 1.
    expect(rowsOf(await t.page({ t: 'groups', src: 's2' }, 1, 5))).toEqual([]);
    await t.page(NEWS);
    expect(keysOf(await t.page({ t: 'group', src: 's1', name: 'Sports' }, 1, 6))).toEqual([keyOf('s1', 1, 0, 1)]);
    await t.page({ t: 'list', id: 'fav' });
    expect(keysOf(await t.page({ t: 'list', id: 'more' }, 0, 7))).toEqual([HIDDEN]);
    await t.page({ t: 'list', id: 'fav' });
    expect(await t.page({ t: 'list', id: 'sport' }, 1, 8)).toEqual({ k: 'lineup', re: 8, total: 0, from: 1, rows: [] });
  });

  it("pages the sources, the lists and a source's groups from the rows read", async () => {
    const t = setup();
    expect(await t.page({ t: 'sources' }, 1)).toEqual({ k: 'lineup', re: 4, total: 2, from: 1, rows: [{ t: 'source', src: 's2', name: 'Two TV' }] });
    expect(rowsOf(await t.page({ t: 'lists' }, 1))).toEqual([
      { t: 'list', id: 'sport', name: 'Sport', count: 0 },
      { t: 'list', id: 'more', name: 'More', count: 1 },
    ]);
    expect(rowsOf(await t.page({ t: 'groups', src: 's1' }, 2))).toEqual([{ t: 'group', src: 's1', name: 'Sports', count: 2, locked: true }]);
  });

  it("reads a long list 100 keys at a time", async () => {
    const t = setup({ docs: 250 });
    const keys: string[] = [];
    for (let i = 0; i < 150; i += 1) keys.push(keyOf('s2', 0, Math.floor(i / 100), i % 100));
    t.doc.favouriteLists[1]!.keys = keys;
    const first = await t.page({ t: 'list', id: 'sport' });
    expect(first).toMatchObject({ total: 150 });
    expect(rowsOf(first)).toHaveLength(100);
    expect(t.calls.keys.map((req) => [req.keys.length, req.limit])).toEqual([[100, 100]]);
    const second = await t.page({ t: 'list', id: 'sport' }, 100, 5);
    expect(rowsOf(second).map((row) => row.num)).toEqual(Array.from({ length: 50 }, (_, i) => 101 + i));
    expect(t.calls.keys.map((req) => [req.keys.length, req.limit])).toEqual([
      [100, 100],
      [50, 50],
    ]);
  });
});

describe('a phone lineup page, refused (step 78e1)', () => {
  it('is refused where a key would be, with nothing read', async () => {
    const t = setup();
    t.state.free = false;
    expect(await t.page({ t: 'groups', src: 's1' })).toEqual({ k: 'ack', re: 4, why: 'refused' });
    expect(t.calls.categories).toEqual([]);
  });

  it('is refused when a read fails', async () => {
    const t = setup();
    t.state.failRead = true;
    expect(await t.page({ t: 'groups', src: 's1' })).toEqual({ k: 'ack', re: 4, why: 'refused' });
    expect(await t.page(NEWS, 0, 5)).toEqual({ k: 'ack', re: 5, why: 'refused' });
    expect(await t.page({ t: 'list', id: 'fav' }, 0, 6)).toEqual({ k: 'ack', re: 6, why: 'refused' });
  });

  it("reads under the licence's lock (Settings' groups stay open under it)", async () => {
    const t = setup();
    t.state.licence = true;
    expect(rowsOf(await t.page({ t: 'sources' }))).toHaveLength(2);
    expect(rowsOf(await t.page(NEWS))).toHaveLength(4);
  });

  it("drops a page whose items answer after a stop", async () => {
    const t = setup();
    const wait = held<void>();
    t.state.holdItems = wait;
    const answer = t.page(NEWS);
    await flush();
    t.lineup.stop();
    t.state.holdItems = null;
    wait.resolve();
    expect(await answer).toEqual({ k: 'ack', re: 4, why: 'refused' });
  });

  it('drops the held scope when another fails to read: a channel of the one before is missing', async () => {
    const t = setup();
    await t.page(NEWS);
    t.state.failRead = true;
    expect(await t.page({ t: 'groups', src: 's1' }, 0, 5)).toEqual({ k: 'ack', re: 5, why: 'refused' });
    t.state.failRead = false;
    expect(await t.lineup.play(RENAMED)).toBe('missing');
    expect(t.calls.located).toEqual([]);
  });

  it('drops a read that answers after a stop: refused, and nothing held for the next phone', async () => {
    const t = setup();
    const wait = held<void>();
    t.state.holdCategories = wait;
    const answer = t.page(NEWS);
    await flush();
    t.lineup.stop();
    t.state.holdCategories = null;
    wait.resolve();
    expect(await answer).toEqual({ k: 'ack', re: 4, why: 'refused' });
    expect(await t.lineup.play(RENAMED)).toBe('missing');
    expect(t.calls.located).toEqual([]);
  });
});

describe("a phone lineup's play (step 78e1)", () => {
  it("plays a channel of the rows built from its group, after the TV's keyboard closed and the activity", async () => {
    const t = setup();
    await t.page(NEWS);
    expect(await t.lineup.play(HIDDEN)).toBeNull();
    expect(t.calls.located).toEqual([HIDDEN]);
    expect(t.calls.played).toEqual([HIDDEN]);
    expect(t.order).toEqual(['keyboard', 'activity', 'open']);
  });

  it("plays a list's channel", async () => {
    const t = setup();
    await t.page({ t: 'list', id: 'fav' });
    expect(await t.lineup.play(keyOf('s2', 0, 0, 0))).toBeNull();
    expect(t.calls.played).toEqual([keyOf('s2', 0, 0, 0)]);
  });

  it('says missing for a key not among the rows built, with nothing looked up', async () => {
    const t = setup();
    expect(await t.lineup.play(RENAMED)).toBe('missing');
    await t.page(NEWS, 0);
    // Built only as far as the page read: the next page's are not held yet.
    expect(await t.lineup.play(keyOf('s2', 0, 0, 0))).toBe('missing');
    // A scope of no channels holds none.
    await t.page({ t: 'groups', src: 's1' });
    expect(await t.lineup.play(RENAMED)).toBe('missing');
    expect(t.calls.located).toEqual([]);
  });

  it("keeps a group's rows held across a read of the lists or the sources (step 78f2b): a tap plays, the next page reads on", async () => {
    const t = setup({ docs: 250 });
    const docs: LineupScope = { t: 'group', src: 's2', name: 'Docs' };
    await t.page(docs);
    expect(rowsOf(await t.page({ t: 'lists' }, 0, 5))).toHaveLength(3);
    expect(rowsOf(await t.page({ t: 'sources' }, 0, 6))).toHaveLength(2);
    expect(await t.lineup.play(keyOf('s2', 0, 0, 7))).toBeNull();
    // The group's next page goes on from the rows held: its first 100 places are not read again.
    const refs = t.calls.refs.length;
    expect(rowsOf(await t.page(docs, 100, 7))).toHaveLength(100);
    expect(t.calls.refs.slice(refs).map((r) => r[0]!.chunk)).toEqual([1]);
    // Read whole each time: the lists as they are now.
    t.doc.favouriteLists.pop();
    expect(rowsOf(await t.page({ t: 'lists' }, 0, 8))).toHaveLength(2);
    expect(await t.lineup.play(keyOf('s2', 0, 1, 7))).toBeNull();
  });

  it('holds only the rows built so far for a play', async () => {
    const t = setup({ docs: 250 });
    const docs: LineupScope = { t: 'group', src: 's2', name: 'Docs' };
    await t.page(docs);
    expect(await t.lineup.play(keyOf('s2', 0, 1, 0))).toBe('missing');
    await t.page(docs, 100, 5);
    expect(await t.lineup.play(keyOf('s2', 0, 1, 0))).toBeNull();
  });

  it('says missing when the channel is not found now, or the lookup fails', async () => {
    const t = setup();
    await t.page(NEWS);
    t.state.locate = 'none';
    expect(await t.lineup.play(RENAMED)).toBe('missing');
    t.state.locate = 'fail';
    expect(await t.lineup.play(RENAMED)).toBe('missing');
    expect(t.order).toEqual([]);
  });

  it("is locked under the licence's lock and refused where a key would be, with nothing looked up", async () => {
    const t = setup();
    await t.page(NEWS);
    t.state.licence = true;
    expect(await t.lineup.play(RENAMED)).toBe('locked');
    t.state.licence = false;
    t.state.free = false;
    expect(await t.lineup.play(RENAMED)).toBe('refused');
    expect(t.calls.located).toEqual([]);
  });

  it('drops a play whose lookup answers after a stop', async () => {
    const t = setup();
    await t.page(NEWS);
    const playing = t.lineup.play(RENAMED);
    t.lineup.stop();
    expect(await playing).toBe('refused');
    expect(t.order).toEqual([]);
  });
});
