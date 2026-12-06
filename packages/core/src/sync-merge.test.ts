/**
 * Sync's merge (RELAY step 80c, ADR-018 §G): the rules by example, then fast-check properties over
 * a model household (a server slot with a revision check and two or three TVs pulling, editing and
 * pushing in any order). Mutation list: artifacts/mut-80c.md.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  canonicalJson,
  clampStamps,
  mergeSection,
  orderedIds,
  pruneTombstones,
  stampAfter,
  type SyncDoc,
  type SyncItem,
  type SyncLayout,
  type SyncRegister,
} from './sync-merge';

type Items = Record<string, SyncItem>;
type Registers = Record<string, SyncRegister>;

function doc(items: Items = {}, registers: Registers = {}, extra: Partial<SyncDoc> = {}): SyncDoc {
  return { v: 1, section: 'fav', rev: 1, pruned: 0, items, registers, ...extra };
}

function merge(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc | null, layout?: SyncLayout): SyncDoc {
  return mergeSection(base, local, remote, layout).doc;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
    Object.freeze(value);
  }
  return value;
}

/** Fav's lists for the tests: lists `l:<gid>` named by `ln:<gid>`, members `m:<gid>:<key>`, a list's order `lo:<gid>`, the lists' order `lists`. */
const GROUPS = { kind: 'l', name: 'ln', members: ['m'], registers: ['lo'], orders: ['lists'] } as const;
const LISTS: SyncLayout = { groups: GROUPS };

describe('mergeSection: items', () => {
  it("takes the household's version of an item this TV hasn't changed", () => {
    const base = doc({ a: { t: 1, v: 1 } });
    expect(merge(base, base, doc({ a: { t: 2, v: 2 } })).items).toEqual({ a: { t: 2, v: 2 } });
  });

  it('drops an unchanged item the household lacks (removed or past a cap elsewhere)', () => {
    const base = doc({ a: { t: 1, v: 1 }, b: { t: 1, v: 1 } });
    expect(merge(base, base, doc({ b: { t: 1, v: 1 } })).items).toEqual({ b: { t: 1, v: 1 } });
  });

  it('counts an item missing here as unchanged: the household keeps it (a removal is a tombstone)', () => {
    const base = doc({ a: { t: 1, v: 1 } });
    expect(merge(base, doc(), doc({ a: { t: 2, v: 2 } })).items).toEqual({ a: { t: 2, v: 2 } });
  });

  it('keeps a new item the household lacks', () => {
    expect(merge(doc(), doc({ n: { t: 5, v: 1 } }), doc()).items).toEqual({ n: { t: 5, v: 1 } });
  });

  it("meets a change with the household's by t: the later wins, whichever side has it", () => {
    const base = doc({ a: { t: 1, v: 1 } });
    expect(merge(base, doc({ a: { t: 3, v: 3 } }), doc({ a: { t: 2, v: 2 } })).items.a).toEqual({ t: 3, v: 3 });
    expect(merge(base, doc({ a: { t: 2, v: 2 } }), doc({ a: { t: 3, v: 3 } })).items.a).toEqual({ t: 3, v: 3 });
  });

  it('at an equal t, a tombstone wins, then the greater canonical JSON, whichever side has it', () => {
    const base = doc({ a: { t: 1, v: 1 } });
    const gone: SyncItem = { t: 3, gone: true };
    expect(merge(base, doc({ a: gone }), doc({ a: { t: 3, v: 9 } })).items.a).toEqual(gone);
    expect(merge(base, doc({ a: { t: 3, v: 9 } }), doc({ a: gone })).items.a).toEqual(gone);
    expect(merge(base, doc({ a: { t: 3, v: 1 } }), doc({ a: { t: 3, v: 2 } })).items.a).toEqual({ t: 3, v: 2 });
    expect(merge(base, doc({ a: { t: 3, v: 2 } }), doc({ a: { t: 3, v: 1 } })).items.a).toEqual({ t: 3, v: 2 });
  });

  it('drops a change no later than the household\'s pruned to an item the base had live (its removal\'s tombstone was dropped)', () => {
    const base = doc({ a: { t: 1, v: 1 } });
    const local = doc({ a: { t: 4, v: 2 } });
    expect(merge(base, local, doc({}, {}, { pruned: 5 })).items).toEqual({});
    expect(merge(base, local, doc({}, {}, { pruned: 4 })).items).toEqual({});
    expect(merge(base, local, doc({}, {}, { pruned: 3 })).items).toEqual({ a: { t: 4, v: 2 } });
  });

  it("keeps a re-add over a tombstone of the base, and an item the base never had, whatever pruned says (nobody else need have touched them)", () => {
    const base = doc({ a: { t: 1, gone: true } });
    expect(merge(base, doc({ a: { t: 2, v: 1 } }), doc({}, {}, { pruned: 5 })).items).toEqual({ a: { t: 2, v: 1 } });
    expect(merge(doc(), doc({ a: { t: 2, v: 1 } }), doc({}, {}, { pruned: 5 })).items).toEqual({ a: { t: 2, v: 1 } });
  });

  it('compares entries by content, not by key order', () => {
    const base = doc({ a: { t: 1, x: 1, y: { p: 1, q: 2 } } });
    const local = doc({ a: { y: { q: 2, p: 1 }, x: 1, t: 1 } });
    expect(merge(base, local, doc()).items).toEqual({});
  });

  it("reads and writes ids named like Object.prototype's as plain ids", () => {
    const local = doc(JSON.parse('{"constructor":{"t":1,"v":1},"toString":{"t":1,"v":2}}') as Items);
    const remote = doc(JSON.parse('{"__proto__":{"t":2,"v":3}}') as Items);
    const out = merge(doc(), local, remote);
    expect(Object.keys(out.items).sort()).toEqual(['__proto__', 'constructor', 'toString']);
    expect(Object.getPrototypeOf(out.items)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(out.items, '__proto__')?.value).toEqual({ t: 2, v: 3 });
    // Unchanged against a base that has them.
    const both = doc(JSON.parse('{"__proto__":{"t":1,"v":1},"constructor":{"t":1,"v":1}}') as Items);
    expect(Object.keys(merge(both, both, doc()).items)).toEqual([]);
  });
});

describe('mergeSection: registers', () => {
  it("takes the household's register where this TV hasn't changed it, and drops one it lacks", () => {
    const base = doc({}, { a: { t: 1, value: 'x' }, b: { t: 1, value: 'y' } });
    expect(merge(base, base, doc({}, { a: { t: 2, value: 'z' } })).registers).toEqual({ a: { t: 2, value: 'z' } });
  });

  it("meets a changed register with the household's by t, and keeps one the household lacks", () => {
    const base = doc({}, { a: { t: 1, value: 'x' } });
    expect(merge(base, doc({}, { a: { t: 2, value: 'mine' } }), doc({}, { a: { t: 3, value: 'theirs' } })).registers.a).toEqual({ t: 3, value: 'theirs' });
    expect(merge(base, doc({}, { a: { t: 4, value: 'mine' } }), doc({}, { a: { t: 3, value: 'theirs' } })).registers.a).toEqual({ t: 4, value: 'mine' });
    expect(merge(base, doc({}, { n: { t: 2, value: 1 } }), doc()).registers).toEqual({ n: { t: 2, value: 1 } });
  });
});

describe("mergeSection: the document's own fields", () => {
  it("carries the household's rev, the later pruned, and this TV's format and section", () => {
    const out = merge(doc(), doc({}, {}, { rev: 3, pruned: 7 }), doc({}, {}, { rev: 9, pruned: 3 }));
    expect(out).toEqual({ v: 1, section: 'fav', rev: 9, pruned: 7, items: {}, registers: {} });
    expect(merge(doc(), doc({}, {}, { pruned: 2 }), doc({}, {}, { pruned: 6 })).pruned).toBe(6);
  });

  it("keeps this TV's whole when the household has nothing (an empty or swept slot), at rev 0 and within the caps", () => {
    const local = doc({ a: { t: 1, v: 1 }, b: { t: 2, v: 1 } }, { r: { t: 1, value: 1 } }, { rev: 4 });
    expect(merge(doc(), local, null)).toEqual({ ...local, rev: 0 });
    expect(merge(null, local, null, { caps: [{ kind: 'a', max: 0 }] }).items).toEqual({ b: { t: 2, v: 1 } });
  });

  it('refuses documents of another section or format', () => {
    const local = doc();
    expect(() => mergeSection(null, local, doc({}, {}, { section: 'watch' }))).toThrow(RangeError);
    expect(() => mergeSection(null, local, doc({}, {}, { v: 2 }))).toThrow(RangeError);
    expect(() => mergeSection(doc({}, {}, { section: 'watch' }), local, doc())).toThrow(RangeError);
    expect(() => mergeSection(doc({}, {}, { v: 2 }), local, null)).toThrow(RangeError);
  });

  it('never changes its inputs', () => {
    const base = deepFreeze(doc({ a: { t: 1, v: 1 }, 'l:G': { t: 1 } }, { 'ln:G': { t: 1, value: 'S' } }));
    const local = deepFreeze(doc({ a: { t: 3, v: 2 }, 'l:G': { t: 1 } }, { 'ln:G': { t: 1, value: 'S' } }));
    const remote = deepFreeze(doc({ a: { t: 2, v: 3 }, 'l:R': { t: 1 } }, { 'ln:R': { t: 1, value: 's' } }));
    expect(() => mergeSection(base, local, remote, { ...LISTS, caps: [{ kind: 'a', max: 0 }] })).not.toThrow();
    expect(() => mergeSection(null, local, remote, LISTS)).not.toThrow();
    expect(() => clampStamps(base, local, 0)).not.toThrow();
    expect(() => pruneTombstones(local, 100, 1)).not.toThrow();
  });
});

describe('mergeSection: a first sync (no base)', () => {
  it("is a union of items by t: the household's later edits and tombstones win, this TV's later ones too", () => {
    const local = doc({ a: { t: 0, v: 1 }, b: { t: 5, v: 1 }, c: { t: 5, v: 1 }, d: { t: 7, v: 1 } });
    const remote = doc({ a: { t: 3, v: 2 }, c: { t: 6, gone: true }, d: { t: 6, gone: true }, e: { t: 1, v: 1 } });
    expect(merge(null, local, remote).items).toEqual({
      a: { t: 3, v: 2 },
      b: { t: 5, v: 1 },
      c: { t: 6, gone: true },
      d: { t: 7, v: 1 },
      e: { t: 1, v: 1 },
    });
  });

  it("keeps the household's registers, whatever this TV's stamps, and fills only what it lacks", () => {
    const local = doc({}, { pin: { t: 9, value: 'mine' }, city: { t: 0, value: 'x' } });
    const remote = doc({}, { pin: { t: 0, value: 'home' } });
    expect(merge(null, local, remote).registers).toEqual({ pin: { t: 0, value: 'home' }, city: { t: 0, value: 'x' } });
  });
});

describe('mergeSection: lists of one name, joined at a first sync', () => {
  const household = doc(
    { 'l:R': { t: 1 }, 'm:R:x': { t: 1 } },
    { 'ln:R': { t: 1, value: 'Sports' }, 'lo:R': { t: 1, value: ['x'] } },
  );

  it("joins a list to the household's of the same name, ignoring case, with its members", () => {
    const local = doc({ 'l:G': { t: 0 }, 'm:G:y': { t: 2 } }, { 'ln:G': { t: 0, value: 'sports' }, 'lo:G': { t: 0, value: ['y'] } });
    const out = mergeSection(null, local, household, LISTS);
    expect(out.joined).toEqual({ G: 'R' });
    expect(out.doc.items).toEqual({ 'l:R': { t: 1 }, 'm:R:x': { t: 1 }, 'm:R:y': { t: 2 } });
    expect(out.doc.registers).toEqual({ 'ln:R': { t: 1, value: 'Sports' }, 'lo:R': { t: 1, value: ['x'] } });
    expect(orderedIds(out.doc.registers['lo:R']?.value, [{ id: 'y', t: 2 }, { id: 'x', t: 1 }])).toEqual(['x', 'y']);
  });

  it('joins the unnamed default lists', () => {
    const remote = doc({ 'l:R': { t: 1 } }, { 'ln:R': { t: 1, value: null } });
    const local = doc({ 'l:G': { t: 0 } }, { 'ln:G': { t: 0, value: null } });
    expect(mergeSection(null, local, remote, LISTS).joined).toEqual({ G: 'R' });
  });

  it('keeps the id of a list the household knows, live or removed, and joins nothing to a removed list', () => {
    const remote = doc({ 'l:G': { t: 1 }, 'l:R': { t: 1 } }, { 'ln:G': { t: 1, value: 'Football' }, 'ln:R': { t: 1, value: 'Sports' } });
    const out = mergeSection(null, doc({ 'l:G': { t: 0 } }, { 'ln:G': { t: 0, value: 'Sports' } }), remote, LISTS);
    expect(out.joined).toEqual({});
    expect(out.doc.registers['ln:G']).toEqual({ t: 1, value: 'Football' });

    const removed = doc({ 'l:K': { t: 5, gone: true }, 'l:R': { t: 5, gone: true } }, { 'ln:R': { t: 1, value: 'Sports' } });
    const known = mergeSection(null, doc({ 'l:K': { t: 9 } }, { 'ln:K': { t: 0, value: 'News' } }), removed, LISTS);
    expect(known.doc.items['l:K']).toEqual({ t: 9 });
    const mine = doc({ 'l:G': { t: 0 } }, { 'ln:G': { t: 0, value: 'Sports' } });
    const kept = mergeSection(null, mine, removed, LISTS);
    expect(kept.joined).toEqual({});
    expect(kept.doc.items).toEqual({ 'l:G': { t: 0 }, 'l:K': { t: 5, gone: true }, 'l:R': { t: 5, gone: true } });
  });

  it('picks the least household id when several lists share the name, in either order', () => {
    for (const ids of [['A', 'B'], ['B', 'A']]) {
      const items: Items = {};
      const registers: Registers = {};
      for (const id of ids) {
        items['l:' + id] = { t: 1 };
        registers['ln:' + id] = { t: 1, value: 'Sports' };
      }
      const out = mergeSection(null, doc({ 'l:G': { t: 0 } }, { 'ln:G': { t: 0, value: 'SPORTS' } }), doc(items, registers), LISTS);
      expect(out.joined).toEqual({ G: 'A' });
    }
  });

  it("doesn't join a list this TV removed, though its name is still there", () => {
    const local = doc({ 'l:G': { t: 9, gone: true } }, { 'ln:G': { t: 0, value: 'Sports' } });
    const out = mergeSection(null, local, household, LISTS);
    expect(out.joined).toEqual({});
    expect(out.doc.items['l:R']).toEqual({ t: 1 });
  });

  it('keeps the later entry where two lists of this TV join one, and renames the lists\' order once each', () => {
    const local = doc(
      { 'l:G2': { t: 0 }, 'm:G2:y': { t: 4, v: 'b' }, 'l:G1': { t: 0 }, 'm:G1:y': { t: 2, v: 'a' } },
      {
        'ln:G1': { t: 0, value: 'sports' },
        'ln:G2': { t: 0, value: 'SPORTS' },
        lists: { t: 0, value: ['G1', 'X', 'G2'] },
      },
    );
    const remote = doc({ 'l:R': { t: 1 }, 'l:X': { t: 1 } }, { 'ln:R': { t: 1, value: 'Sports' }, 'ln:X': { t: 1, value: 'News' } });
    const reversed = doc(
      { 'l:G1': { t: 0 }, 'm:G1:y': { t: 2, v: 'a' }, 'l:G2': { t: 0 }, 'm:G2:y': { t: 4, v: 'b' } },
      local.registers,
    );
    for (const mine of [local, reversed]) {
      const out = mergeSection(null, mine, remote, LISTS);
      expect(out.joined).toEqual({ G1: 'R', G2: 'R' });
      expect(out.doc.items['m:R:y']).toEqual({ t: 4, v: 'b' });
      expect(out.doc.registers.lists).toEqual({ t: 0, value: ['R', 'X'] });
    }
  });

  it('joins nothing after the first sync: two lists of one name made on two TVs stay two', () => {
    const local = doc({ 'l:G': { t: 2 } }, { 'ln:G': { t: 2, value: 'Sports' } });
    const out = mergeSection(doc(), local, household, LISTS);
    expect(out.joined).toEqual({});
    expect(Object.keys(out.doc.items).sort()).toEqual(['l:G', 'l:R', 'm:R:x']);
  });
});

describe('mergeSection: a default list made apart joins at any sync (step 80h4)', () => {
  // B's base: the household before A's first star (two named lists, or nothing). A then made its
  // "Favourites" (R) and pushed; B starred before any run brought A's, so it made its own (G).
  const named = doc(
    { 'l:S': { t: 1 }, 'l:N': { t: 1 } },
    { 'ln:S': { t: 1, value: 'Sports' }, 'ln:N': { t: 1, value: 'News' }, lists: { t: 1, value: ['S', 'N'] } },
  );
  const withR = (before: SyncDoc): SyncDoc =>
    doc(
      { ...before.items, 'l:R': { t: 3 }, 'm:R:x': { t: 3 } },
      { ...before.registers, 'ln:R': { t: 3, value: null }, 'lo:R': { t: 3, value: ['x'] }, lists: { t: 3, value: [...lists(before), 'R'] } },
      { rev: 2 },
    );
  const withG = (before: SyncDoc, order?: string[]): SyncDoc =>
    doc(
      { ...before.items, 'l:G': { t: 5 }, 'm:G:y': { t: 5 } },
      { ...before.registers, 'ln:G': { t: 5, value: null }, 'lo:G': { t: 5, value: ['y'] }, lists: { t: 5, value: order ?? [...lists(before), 'G'] } },
    );
  function lists(d: SyncDoc): string[] {
    return (d.registers.lists?.value as string[] | undefined) ?? [];
  }
  /** The live lists named `null`: the "Favourites" chips. */
  function defaults(d: SyncDoc): string[] {
    return Object.keys(d.items).filter((id) => id.startsWith('l:') && d.items[id]?.gone !== true && d.registers['ln:' + id.slice(2)]?.value === null);
  }

  it("joins this TV's default list to the household's when its base held none: one Favourites with both stars", () => {
    for (const base of [named, doc()]) {
      const remote = withR(base);
      const out = mergeSection(base, withG(base), remote, LISTS);
      expect(defaults(out.doc)).toEqual(['l:R']);
      expect(out.joined).toEqual({ G: 'R' });
      expect(out.doc.items).toEqual({ ...base.items, 'l:R': { t: 5 }, 'm:R:x': { t: 3 }, 'm:R:y': { t: 5 } });
      // As at a first sync, the household's registers of the list stand, and so does the lists'
      // order while this TV's only change to it is the list that joined.
      expect(out.doc.registers).toEqual(remote.registers);
      expect(orderedIds(out.doc.registers['lo:R']?.value, [{ id: 'y', t: 5 }, { id: 'x', t: 3 }])).toEqual(['x', 'y']);
    }
  });

  it("keeps this TV's other change to the lists' order, by t", () => {
    const out = mergeSection(named, withG(named, ['N', 'S', 'G']), withR(named), LISTS);
    expect(out.joined).toEqual({ G: 'R' });
    expect(out.doc.registers.lists).toEqual({ t: 5, value: ['N', 'S', 'R'] });
  });

  it("doesn't join when its base held a live default list: this TV removed it and made a new one", () => {
    const held = withR(doc());
    const mine = doc({ 'l:R': { t: 6, gone: true }, 'l:G': { t: 7 }, 'm:G:y': { t: 7 } }, { 'ln:G': { t: 7, value: null }, 'lo:G': { t: 7, value: ['y'] } });
    const out = mergeSection(held, mine, held, LISTS);
    expect(out.joined).toEqual({});
    expect(out.doc.items).toEqual({ 'l:R': { t: 6, gone: true }, 'l:G': { t: 7 }, 'm:G:y': { t: 7 } });
  });

  it('counts only a live default list in its base: one removed there still lets the new one join', () => {
    const base = doc({ 'l:P': { t: 2, gone: true } }, { 'ln:P': { t: 2, value: null } });
    const out = mergeSection(base, withG(doc()), withR(doc()), LISTS);
    expect(out.joined).toEqual({ G: 'R' });
  });
});

describe('mergeSection: a removed list takes its members and registers', () => {
  it('drops the members and registers of a list that is gone, and keeps a live list\'s member tombstones', () => {
    const base = doc(
      { 'l:G': { t: 1 }, 'm:G:x': { t: 1 }, 'l:H': { t: 1 }, 'm:H:y': { t: 1 } },
      { 'ln:G': { t: 1, value: 'S' }, 'lo:G': { t: 1, value: ['x'] }, 'ln:H': { t: 1, value: 'N' } },
    );
    const remote = doc(
      { 'l:G': { t: 5, gone: true }, 'm:G:x': { t: 1 }, 'l:H': { t: 1 }, 'm:H:y': { t: 4, gone: true } },
      base.registers,
    );
    const out = merge(base, base, remote, LISTS);
    expect(out.items).toEqual({ 'l:G': { t: 5, gone: true }, 'l:H': { t: 1 }, 'm:H:y': { t: 4, gone: true } });
    expect(out.registers).toEqual({ 'ln:H': { t: 1, value: 'N' } });
  });
});

describe('mergeSection: the caps, after the merge', () => {
  it('keeps the newest live items of a kind (the lesser id at an equal t); tombstones neither count nor go', () => {
    const local = doc({ 'f:a': { t: 5 }, 'f:c': { t: 3 }, 'f:b': { t: 3 }, 'f:d': { t: 9, gone: true }, 'x:z': { t: 0 } });
    const out = merge(doc(), local, doc(), { caps: [{ kind: 'f', max: 2 }] });
    expect(out.items).toEqual({ 'f:a': { t: 5 }, 'f:b': { t: 3 }, 'f:d': { t: 9, gone: true }, 'x:z': { t: 0 } });
  });

  it("leaves the household's tombstone where a cap drops this TV's later version of the item (merged again, nothing changes)", () => {
    const layout: SyncLayout = { caps: [{ kind: 'l', max: 2 }] };
    const remote = doc({ 'l:C': { t: 2 }, 'l:B': { t: 0, gone: true } });
    const once = merge(null, doc({ 'l:A': { t: 1 }, 'l:B': { t: 1 } }), remote, layout);
    expect(once.items).toEqual({ 'l:A': { t: 1 }, 'l:B': { t: 0, gone: true }, 'l:C': { t: 2 } });
    expect(merge(remote, once, remote, layout)).toEqual(once);
  });

  it("counts a list's members per list", () => {
    const local = doc({ 'l:A': { t: 1 }, 'l:B': { t: 1 }, 'm:A:x': { t: 1 }, 'm:A:y': { t: 3 }, 'm:A:z': { t: 2 }, 'm:B:w': { t: 0 } });
    const out = merge(doc(), local, doc(), { ...LISTS, caps: [{ kind: 'm', max: 2, perGroup: true }] });
    expect(Object.keys(out.items).sort()).toEqual(['l:A', 'l:B', 'm:A:y', 'm:A:z', 'm:B:w']);
  });

  it("drops the members of a list past the lists' cap", () => {
    const local = doc({ 'l:A': { t: 1 }, 'l:B': { t: 2 }, 'm:A:x': { t: 1 }, 'm:B:y': { t: 1 } }, { 'ln:A': { t: 1, value: 'a' } });
    const out = merge(doc(), local, doc(), { ...LISTS, caps: [{ kind: 'l', max: 1 }] });
    expect(out.items).toEqual({ 'l:B': { t: 2 }, 'm:B:y': { t: 1 } });
    expect(out.registers).toEqual({});
  });
});

describe("mergeSection: a scope's items, viewers 2 to 5's (step 81g2)", () => {
  /** Fav's layout with scopes: the section's own caps 2 favourites, a scope's 1, each apart. */
  const SCOPED: SyncLayout = {
    ...LISTS,
    caps: [
      { kind: 'f', max: 2 },
      { kind: 'm', max: 2, perGroup: true },
    ],
    scoped: [
      { kind: 'f', max: 1 },
      { kind: 'm', max: 1, perGroup: true },
    ],
  };

  it("counts a scope's items against its own caps, apart from the section's and from another scope's", () => {
    const local = doc({
      'f:a': { t: 1 },
      'f:b': { t: 2 },
      'f:c': { t: 3 },
      'f:v2/a': { t: 1 },
      'f:v2/b': { t: 2 },
      'f:k9/a': { t: 0 },
      'f:k9/z': { t: 4, gone: true },
    });
    expect(Object.keys(merge(doc(), local, doc(), SCOPED).items).sort()).toEqual(['f:b', 'f:c', 'f:k9/a', 'f:k9/z', 'f:v2/b']);
    // A scope's kind with no cap of its own isn't capped; the section's caps don't apply to it.
    const only = doc({ 'p:v2/a': { t: 1 }, 'p:v2/b': { t: 2 }, 'f:v2/a': { t: 1 }, 'f:v2/b': { t: 2 } });
    expect(Object.keys(merge(doc(), only, doc(), { caps: [{ kind: 'p', max: 1 }], scoped: [{ kind: 'f', max: 1 }] }).items).sort()).toEqual([
      'f:v2/b',
      'p:v2/a',
      'p:v2/b',
    ]);
  });

  it("counts a scope's list members per list, and drops the members and registers of its list that is gone", () => {
    const local = doc(
      { 'l:v2/A': { t: 1 }, 'm:v2/A:x': { t: 1 }, 'm:v2/A:y': { t: 2 }, 'l:A': { t: 1 }, 'm:A:x': { t: 1 }, 'm:A:y': { t: 2 } },
      { 'ln:v2/A': { t: 1, value: 'S' }, 'lo:v2/A': { t: 1, value: ['x', 'y'] } },
    );
    expect(Object.keys(merge(doc(), local, doc(), SCOPED).items).sort()).toEqual(['l:A', 'l:v2/A', 'm:A:x', 'm:A:y', 'm:v2/A:y']);
    const gone = doc({ ...local.items, 'l:v2/A': { t: 5, gone: true } }, local.registers);
    const out = merge(doc(), gone, doc(), SCOPED);
    expect(Object.keys(out.items).sort()).toEqual(['l:A', 'l:v2/A', 'm:A:x', 'm:A:y']);
    expect(out.registers).toEqual({});
  });

  it("reads a scope only as 1 to 16 lower-case letters or digits before a `/`, with no `:` before it, and only in a layout with scopes", () => {
    const local = doc({
      'f:x:s1:a/b': { t: 1 },
      'f:V2/a': { t: 2 },
      'f:/a': { t: 3 },
      'f:abcdefghijklmnopq/a': { t: 4 },
      'f:abcdefghijklmnop/a': { t: 5 },
      'f:v-2/a': { t: 6 },
    });
    // The section's own, but for the 16-letter scope: the newest 2 of the other five stay.
    expect(Object.keys(merge(doc(), local, doc(), SCOPED).items).sort()).toEqual(['f:abcdefghijklmnop/a', 'f:abcdefghijklmnopq/a', 'f:v-2/a']);
    // Without scopes, every id is the section's own: a followed text with a `/` in settings.
    const settings = doc({ 'w:ac/dc': { t: 1 }, 'w:news': { t: 2 } });
    expect(Object.keys(merge(doc(), settings, doc(), { caps: [{ kind: 'w', max: 1 }] }).items)).toEqual(['w:news']);
  });

  it("joins a scope's lists by name only to its own scope's at a first sync", () => {
    const remote = doc(
      { 'l:R': { t: 1 }, 'l:v2/S': { t: 1 }, 'l:k9/T': { t: 1 } },
      { 'ln:R': { t: 1, value: null }, 'ln:v2/S': { t: 1, value: 'Sports' }, 'ln:k9/T': { t: 1, value: null } },
    );
    const local = doc(
      { 'l:v2/G': { t: 0 }, 'm:v2/G:y': { t: 2 }, 'l:v2/H': { t: 0 }, 'l:k9/K': { t: 0 }, 'l:N': { t: 0 } },
      { 'ln:v2/G': { t: 0, value: null }, 'ln:v2/H': { t: 0, value: 'SPORTS' }, 'ln:k9/K': { t: 0, value: null }, 'ln:N': { t: 0, value: 'Sports' }, 'lists:v2/': { t: 0, value: ['v2/G', 'v2/H'] } },
    );
    const out = mergeSection(null, local, remote, SCOPED);
    // v2's default list has no household match in v2 (main's R and k9's T are other scopes'); its
    // Sports joins v2's; k9's default joins k9's; main's Sports has none in main.
    expect(out.joined).toEqual({ 'v2/H': 'v2/S', 'k9/K': 'k9/T' });
    expect(Object.keys(out.doc.items).sort()).toEqual(['l:N', 'l:R', 'l:k9/T', 'l:v2/G', 'l:v2/S', 'm:v2/G:y']);
    expect(out.doc.registers['lists:v2/']).toEqual({ t: 0, value: ['v2/G', 'v2/S'] });
    // Without scopes the same documents would join v2's default list to the least default (R).
    expect(mergeSection(null, local, remote, LISTS).joined).toEqual({ 'v2/G': 'R', 'v2/H': 'v2/S', 'k9/K': 'R', N: 'v2/S' });
  });

  it("joins a scope's default list made apart after a first sync when its base held none in that scope, whatever the others held", () => {
    // The base holds main's default list (P), not v2's: v2's default made here joins v2's.
    const base = doc({ 'l:P': { t: 1 } }, { 'ln:P': { t: 1, value: null } });
    const remote = doc({ ...base.items, 'l:v2/R': { t: 3 } }, { ...base.registers, 'ln:v2/R': { t: 3, value: null } }, { rev: 2 });
    const mine = doc({ ...base.items, 'l:v2/G': { t: 5 }, 'm:v2/G:y': { t: 5 }, 'l:Q': { t: 5 } }, { ...base.registers, 'ln:v2/G': { t: 5, value: null }, 'ln:Q': { t: 5, value: null } });
    const out = mergeSection(base, mine, remote, SCOPED);
    // Main's new default (Q) doesn't join: its base held main's (P).
    expect(out.joined).toEqual({ 'v2/G': 'v2/R' });
    expect(out.doc.items['m:v2/R:y']).toEqual({ t: 5 });
    // A base that held v2's default list: v2's new one stays apart.
    const held = doc({ 'l:v2/R': { t: 3 } }, { 'ln:v2/R': { t: 3, value: null } });
    expect(mergeSection(held, doc({ ...held.items, 'l:v2/G': { t: 5 } }, { ...held.registers, 'ln:v2/G': { t: 5, value: null } }), remote, SCOPED).joined).toEqual({});
  });
});

describe('clampStamps', () => {
  it('sets a change stamped ahead of household time to it, never to the base\'s t or below, registers too', () => {
    const base = doc({ a: { t: 10, v: 1 }, b: { t: 30, v: 1 }, c: { t: 50, v: 1 } });
    const local = doc(
      { a: { t: 50, v: 2 }, b: { t: 50, v: 2 }, c: { t: 50, v: 1 }, n: { t: 60, v: 1 }, s: { t: 5, v: 1 } },
      { r: { t: 99, value: 1 } },
    );
    const out = clampStamps(base, local, 20);
    expect(out.items).toEqual({ a: { t: 20, v: 2 }, b: { t: 31, v: 2 }, c: { t: 50, v: 1 }, n: { t: 20, v: 1 }, s: { t: 5, v: 1 } });
    expect(out.registers).toEqual({ r: { t: 20, value: 1 } });
    expect(clampStamps(null, local, 100)).toBe(local);
  });
});

describe('pruneTombstones', () => {
  it('drops tombstones keepMs old or older and says the latest t it dropped', () => {
    const d = doc({ x: { t: 90, gone: true }, y: { t: 85, gone: true }, z: { t: 95, gone: true }, w: { t: 50 } });
    const out = pruneTombstones(d, 100, 10);
    expect(out.items).toEqual({ z: { t: 95, gone: true }, w: { t: 50 } });
    expect(out.pruned).toBe(90);
    expect(pruneTombstones(doc({ y: { t: 85, gone: true } }, {}, { pruned: 120 }), 100, 10).pruned).toBe(120);
    expect(pruneTombstones(out, 100, 10)).toBe(out);
  });
});

describe('stampAfter', () => {
  it('stamps now, or just after the entry it replaces when that one is as late or later', () => {
    expect(stampAfter(100)).toBe(100);
    expect(stampAfter(100, { t: 50 })).toBe(100);
    expect(stampAfter(100, { t: 100 })).toBe(101);
    expect(stampAfter(100, { t: 140 })).toBe(141);
  });
});

describe('orderedIds', () => {
  it('names the members in the order, each once, then the rest oldest first (the lesser id at an equal t)', () => {
    const members = [
      { id: 'a', t: 5 },
      { id: 'b', t: 1 },
      { id: 'd', t: 3 },
      { id: 'c', t: 3 },
      { id: 'e', t: 1 },
      { id: 'e', t: 1 },
    ];
    expect(orderedIds(['b', 'zz', 'a', 'b', 7], members)).toEqual(['b', 'a', 'e', 'c', 'd']);
    expect(orderedIds('not an order', members)).toEqual(['b', 'e', 'c', 'd', 'a']);
  });
});

describe('canonicalJson', () => {
  it('sorts keys at every depth and leaves out undefined fields, as JSON would', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }, undefined], c: undefined } })).toBe('{"a":{"d":[1,{"x":1,"y":2},null]},"b":1}');
    expect(canonicalJson(undefined)).toBe('null');
    expect(canonicalJson('x')).toBe('"x"');
  });
});

// ---------------------------------------------------------------------------------------------
// The model household: a slot with a revision check, and TVs that edit, pull and push.

type Op =
  | { kind: 'edit'; tv: number; id: string; value: number }
  | { kind: 'remove'; tv: number; id: string }
  | { kind: 'set'; tv: number; name: string; value: number | string }
  | { kind: 'pull'; tv: number }
  | { kind: 'push'; tv: number };

type Tv = { base: SyncDoc | null; local: SyncDoc; skew: number };

type World = {
  tvs: Tv[];
  server: SyncDoc | null;
  now: number;
  layout: SyncLayout;
  keepMs: number;
  /** Every item and register each op wrote, by id or name. */
  written: { items: Map<string, { tv: number; item: SyncItem }[]>; registers: Map<string, { tv: number; register: SyncRegister }[]> };
  /** Called with a first sync's merge (no base, a household document). */
  onFirstSync?: (remote: SyncDoc, merged: SyncDoc) => void;
};

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function sameDoc(a: SyncDoc, b: SyncDoc): boolean {
  return canonicalJson(a.items) === canonicalJson(b.items) && canonicalJson(a.registers) === canonicalJson(b.registers);
}

function note<T>(map: Map<string, T[]>, key: string, entry: T): void {
  const list = map.get(key) ?? [];
  list.push(entry);
  map.set(key, list);
}

function pull(world: World, i: number): void {
  const tv = world.tvs[i]!;
  if (world.server === null) return;
  const merged = mergeSection(tv.base, tv.local, world.server, world.layout).doc;
  if (tv.base === null) world.onFirstSync?.(world.server, merged);
  tv.local = merged;
  tv.base = world.server;
}

function push(world: World, i: number): void {
  const tv = world.tvs[i]!;
  const empty = Object.keys(tv.local.items).length === 0 && Object.keys(tv.local.registers).length === 0;
  if (tv.base === null ? empty : sameDoc(tv.local, tv.base)) return;
  // A push on a stale base is a conflict: the TV pulls, merges and pushes again.
  const merged = mergeSection(tv.base, tv.local, world.server, world.layout).doc;
  if (tv.base === null && world.server !== null) world.onFirstSync?.(world.server, merged);
  const pruned = pruneTombstones(merged, world.now + tv.skew, world.keepMs);
  const pushed: SyncDoc = { ...pruned, rev: (world.server === null ? 0 : world.server.rev) + 1 };
  world.server = pushed;
  tv.base = pushed;
  tv.local = pushed;
}

function apply(world: World, op: Op): void {
  world.now += 1;
  const tv = world.tvs[op.tv]!;
  const clock = world.now + tv.skew;
  if (op.kind === 'pull') pull(world, op.tv);
  else if (op.kind === 'push') push(world, op.tv);
  else if (op.kind === 'set') {
    const register: SyncRegister = { t: stampAfter(clock, own(tv.local.registers, op.name)), value: op.value };
    tv.local = { ...tv.local, registers: { ...tv.local.registers, [op.name]: register } };
    note(world.written.registers, op.name, { tv: op.tv, register });
  } else {
    const t = stampAfter(clock, own(tv.local.items, op.id));
    const item: SyncItem = op.kind === 'edit' ? { t, v: op.value } : { t, gone: true };
    tv.local = { ...tv.local, items: { ...tv.local.items, [op.id]: item } };
    note(world.written.items, op.id, { tv: op.tv, item });
  }
}

/** The ops, then every TV pushes what it has and every TV pulls. */
function play(world: World, ops: readonly Op[], finalOrder: readonly number[]): void {
  for (const op of ops) apply(world, op);
  for (const i of finalOrder) push(world, i);
  for (const i of finalOrder) pull(world, i);
}

function newWorld(seed: SyncDoc | null, locals: SyncDoc[], skews: number[], layout: SyncLayout, keepMs: number): World {
  return {
    tvs: locals.map((local, i) => ({ base: seed, local, skew: skews[i] ?? 0 })),
    server: seed,
    now: 10,
    layout,
    keepMs,
    written: { items: new Map(), registers: new Map() },
  };
}

/** The entry every TV must end with: the latest t, a tombstone at an equal t, then the greater JSON. */
function lastWriter<T extends { t: number; gone?: true }>(entries: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const e of entries) {
    if (best === undefined) best = e;
    else if (e.t !== best.t) best = e.t > best.t ? e : best;
    else if ((e.gone === true) !== (best.gone === true)) best = e.gone === true ? e : best;
    else if (canonicalJson(e) > canonicalJson(best)) best = e;
  }
  return best;
}

function expectAllEqual(world: World): void {
  // Nobody pushed (every TV empty, from no household): each is as it began (leg 343: 1 case in
  // ~100,000 of the joining property, a 1% flake at 1,000 runs).
  if (world.server === null) {
    for (const tv of world.tvs) {
      expect(tv.base).toBeNull();
      expect({ items: tv.local.items, registers: tv.local.registers }).toEqual({ items: {}, registers: {} });
    }
    return;
  }
  for (const tv of world.tvs) {
    expect(tv.local).toEqual(world.server);
    expect(tv.base).toEqual(world.server);
  }
}

const ITEM_IDS = ['f:a', 'f:b', 'f:c', 'f:d', 'p:x'];
const REGISTER_NAMES = ['pin', 'city'];
const SEED = doc({ 'f:a': { t: 0, v: 0 }, 'f:b': { t: 0, v: 1 } }, { pin: { t: 0, value: 'seed' } }, { rev: 1 });

function opsArb(tvs: number, ids: readonly string[], names: readonly string[], maxLength = 40): fc.Arbitrary<Op[]> {
  const tv = fc.nat(tvs - 1);
  const kinds: { weight: number; arbitrary: fc.Arbitrary<Op> }[] = [
    { weight: 4, arbitrary: fc.record({ kind: fc.constant('edit' as const), tv, id: fc.constantFrom(...ids), value: fc.nat(3) }) },
    { weight: 2, arbitrary: fc.record({ kind: fc.constant('remove' as const), tv, id: fc.constantFrom(...ids) }) },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant('pull' as const), tv }) },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant('push' as const), tv }) },
  ];
  if (names.length > 0) {
    kinds.push({ weight: 2, arbitrary: fc.record({ kind: fc.constant('set' as const), tv, name: fc.constantFrom(...names), value: fc.nat(3) }) });
  }
  return fc.array(fc.oneof(...kinds), { maxLength });
}

function householdArb(ids: readonly string[], names: readonly string[], maxLength?: number) {
  return fc.integer({ min: 2, max: 3 }).chain((n) =>
    fc.record({
      skews: fc.array(fc.integer({ min: -3, max: 3 }), { minLength: n, maxLength: n }),
      ops: opsArb(n, ids, names, maxLength),
      finalOrder: fc.shuffledSubarray([...Array(n).keys()], { minLength: n, maxLength: n }),
    }),
  );
}

describe('properties: two and three TVs, any order of edits, pulls and pushes', () => {
  it('end equal, every item and register being its last writer by t (so an edit nobody else touched is never lost, and a removal stays removed until a later edit)', () => {
    fc.assert(
      fc.property(householdArb(ITEM_IDS, REGISTER_NAMES), ({ skews, ops, finalOrder }) => {
        const world = newWorld(SEED, skews.map(() => SEED), skews, {}, Infinity);
        play(world, ops, finalOrder);
        expectAllEqual(world);
        const server = world.server!;
        for (const id of new Set([...Object.keys(SEED.items), ...world.written.items.keys()])) {
          const seeded = own(SEED.items, id);
          const all = [...(seeded ? [seeded] : []), ...(world.written.items.get(id) ?? []).map((w) => w.item)];
          expect(own(server.items, id)).toEqual(lastWriter(all));
        }
        for (const name of new Set([...Object.keys(SEED.registers), ...world.written.registers.keys()])) {
          const seeded = own(SEED.registers, name);
          const all = [...(seeded ? [seeded] : []), ...(world.written.registers.get(name) ?? []).map((w) => w.register)];
          expect(own(server.registers, name)).toEqual(lastWriter(all));
        }
      }),
      { numRuns: 1000 },
    );
  });

  // Past the prune horizon a removal's tombstone is gone, so the last writer by t no longer holds
  // whole: an add of an item a TV never had, older than a pruned removal elsewhere, comes back
  // (the item-the-base-never-had example above). What still holds is below.
  it('with tombstones pruned at each push: end equal, and an item only one TV wrote ends as that TV last wrote it', () => {
    fc.assert(
      fc.property(householdArb(ITEM_IDS, []), fc.integer({ min: 1, max: 8 }), ({ skews, ops, finalOrder }, keepMs) => {
        const world = newWorld(SEED, skews.map(() => SEED), skews, {}, keepMs);
        play(world, ops, finalOrder);
        expectAllEqual(world);
        const server = world.server!;
        for (const [id, writes] of world.written.items) {
          if (new Set(writes.map((w) => w.tv)).size !== 1) continue;
          const final = own(server.items, id);
          const last = writes[writes.length - 1]!.item;
          if (last.gone === true) expect(final === undefined || final.gone === true).toBe(true);
          else expect(final).toEqual(last);
        }
      }),
      { numRuns: 1000 },
    );
  });

  const FAV: SyncLayout = {
    caps: [
      { kind: 'f', max: 2 },
      { kind: 'l', max: 2 },
      { kind: 'm', max: 2, perGroup: true },
    ],
    groups: GROUPS,
  };
  const FAV_IDS = ['f:a', 'f:b', 'f:c', 'l:A', 'l:B', 'l:C', 'm:A:x', 'm:A:y', 'm:A:z', 'm:B:x', 'm:C:y'];
  const FAV_NAMES = ['ln:A', 'ln:B', 'lo:A', 'lists', 'pin'];

  it('with caps and lists: end equal, within every cap, with no member or register of a list that is gone', () => {
    fc.assert(
      fc.property(householdArb(FAV_IDS, FAV_NAMES, 60), ({ skews, ops, finalOrder }) => {
        const world = newWorld(SEED, skews.map(() => SEED), skews, FAV, Infinity);
        play(world, ops, finalOrder);
        expectAllEqual(world);
        const server = world.server!;
        const live = Object.keys(server.items).filter((id) => server.items[id]?.gone !== true);
        expect(live.filter((id) => id.startsWith('f:')).length).toBeLessThanOrEqual(2);
        expect(live.filter((id) => id.startsWith('l:')).length).toBeLessThanOrEqual(2);
        for (const g of ['A', 'B', 'C']) {
          expect(live.filter((id) => id.startsWith(`m:${g}:`)).length).toBeLessThanOrEqual(2);
          if (!live.includes(`l:${g}`)) {
            expect(Object.keys(server.items).filter((id) => id.startsWith(`m:${g}:`))).toEqual([]);
            expect(Object.keys(server.registers).filter((n) => n === `ln:${g}` || n === `lo:${g}`)).toEqual([]);
          }
        }
        expect(merge(server, server, server, FAV)).toEqual(server);
      }),
      { numRuns: 1000 },
    );
  });

  // Step 81g2: viewers' items in the same section, each viewer's (scope's) within its own caps.
  const FAV_SCOPED: SyncLayout = {
    ...FAV,
    scoped: [
      { kind: 'f', max: 1 },
      { kind: 'l', max: 1 },
      { kind: 'm', max: 1, perGroup: true },
    ],
  };
  const SCOPED_IDS = ['f:a', 'f:b', 'l:A', 'm:A:x', 'm:A:y', 'f:v2/a', 'f:v2/b', 'l:v2/A', 'l:v2/B', 'm:v2/A:x', 'm:v2/A:y', 'm:v2/B:x', 'f:k9/a', 'l:k9/A', 'm:k9/A:x'];
  const SCOPED_NAMES = ['ln:A', 'ln:v2/A', 'lo:v2/A', 'lists', 'lists:v2/'];

  it('with scopes: end equal, the section and each scope within its own caps, with no member or register of a list that is gone', () => {
    fc.assert(
      fc.property(householdArb(SCOPED_IDS, SCOPED_NAMES, 60), ({ skews, ops, finalOrder }) => {
        const world = newWorld(SEED, skews.map(() => SEED), skews, FAV_SCOPED, Infinity);
        play(world, ops, finalOrder);
        expectAllEqual(world);
        const server = world.server!;
        const live = Object.keys(server.items).filter((id) => server.items[id]?.gone !== true);
        expect(live.filter((id) => /^f:[a-z]$/.test(id)).length).toBeLessThanOrEqual(2);
        for (const scope of ['v2', 'k9']) {
          expect(live.filter((id) => id.startsWith(`f:${scope}/`)).length).toBeLessThanOrEqual(1);
          expect(live.filter((id) => id.startsWith(`l:${scope}/`)).length).toBeLessThanOrEqual(1);
          for (const g of ['A', 'B']) {
            const gid = `${scope}/${g}`;
            expect(live.filter((id) => id.startsWith(`m:${gid}:`)).length).toBeLessThanOrEqual(1);
            if (!live.includes(`l:${gid}`)) {
              expect(Object.keys(server.items).filter((id) => id.startsWith(`m:${gid}:`))).toEqual([]);
              expect(Object.keys(server.registers).filter((n) => n === `ln:${gid}` || n === `lo:${gid}`)).toEqual([]);
            }
          }
        }
        expect(merge(server, server, server, FAV_SCOPED)).toEqual(server);
      }),
      { numRuns: 1000 },
    );
  });

  it('TVs each making default lists apart in two scopes end with one per scope, each holding its own stars only (step 81g2)', () => {
    const seed = doc({}, {}, { rev: 1 });
    const runArb = fc.integer({ min: 2, max: 3 }).chain((n) =>
      fc.record({
        n: fc.constant(n),
        ops: fc.array(fc.record({ kind: fc.constantFrom('pull' as const, 'push' as const), tv: fc.nat(n - 1) }), { maxLength: 12 }),
        finalOrder: fc.shuffledSubarray([...Array(n).keys()], { minLength: n, maxLength: n }),
      }),
    );
    fc.assert(
      fc.property(runArb, ({ n, ops, finalOrder }) => {
        const locals = [...Array(n).keys()].map((i) => {
          const items: Items = {};
          const registers: Registers = {};
          for (const scope of ['', 'v2/']) {
            items[`l:${scope}G${i}`] = { t: 2 + i };
            items[`m:${scope}G${i}:${scope === '' ? 'k' : 'w'}${i}`] = { t: 2 + i };
            registers[`ln:${scope}G${i}`] = { t: 2 + i, value: null };
          }
          return doc(items, registers);
        });
        // Scopes with no caps: every star stays.
        const world = newWorld(seed, locals, locals.map(() => 0), { ...LISTS, scoped: [] }, Infinity);
        play(world, ops, finalOrder);
        expectAllEqual(world);
        const server = world.server!;
        const lists = Object.keys(server.items).filter((id) => id.startsWith('l:') && server.items[id]?.gone !== true);
        const main = lists.filter((id) => !id.includes('/'));
        const v2 = lists.filter((id) => id.startsWith('l:v2/'));
        expect([main.length, v2.length, lists.length]).toEqual([1, 1, 2]);
        const members = Object.keys(server.items).filter((id) => id.startsWith('m:'));
        for (let i = 0; i < n; i++) {
          expect(members).toContain(`m:${main[0]!.slice(2)}:k${i}`);
          expect(members).toContain(`m:${v2[0]!.slice(2)}:w${i}`);
        }
        expect(members).toHaveLength(2 * n);
      }),
      { numRuns: 500 },
    );
  });

  const localDocArb = fc
    .record({
      items: fc.dictionary(fc.constantFrom(...FAV_IDS), fc.record({ t: fc.nat(3), v: fc.nat(2) }), { maxKeys: 6 }),
      names: fc.dictionary(fc.constantFrom('A', 'B', 'C'), fc.constantFrom('Sports', 'sports', 'News', null), { maxKeys: 3 }),
      pin: fc.option(fc.constantFrom('1111', '2222'), { nil: undefined }),
    })
    .map(({ items, names, pin }) => {
      const registers: Registers = {};
      for (const [g, name] of Object.entries(names)) registers[`ln:${g}`] = { t: 0, value: name };
      if (pin !== undefined) registers.pin = { t: 0, value: pin };
      return doc(items, registers, { rev: 0 });
    });

  it("TVs joining one by one end equal, each taking the household's settings at its first sync", () => {
    fc.assert(
      fc.property(
        householdArb(FAV_IDS, [], 30).chain((h) =>
          fc.record({ h: fc.constant(h), locals: fc.array(localDocArb, { minLength: h.skews.length, maxLength: h.skews.length }) }),
        ),
        ({ h, locals }) => {
          const world = newWorld(null, locals, h.skews, FAV, Infinity);
          world.onFirstSync = (remote, merged) => {
            for (const name of Object.keys(remote.registers)) {
              if (!name.startsWith('ln:') && !name.startsWith('lo:')) expect(merged.registers[name]).toEqual(remote.registers[name]);
            }
          };
          play(world, h.ops, h.finalOrder);
          expectAllEqual(world);
        },
      ),
      { numRuns: 1000 },
    );
  });

  it('TVs each making a default list apart, in any order of pulls and pushes, end with one holding every star (step 80h4)', () => {
    const seed = doc({}, {}, { rev: 1 });
    const runArb = fc.integer({ min: 2, max: 3 }).chain((n) =>
      fc.record({
        n: fc.constant(n),
        ops: fc.array(fc.record({ kind: fc.constantFrom('pull' as const, 'push' as const), tv: fc.nat(n - 1) }), { maxLength: 12 }),
        finalOrder: fc.shuffledSubarray([...Array(n).keys()], { minLength: n, maxLength: n }),
      }),
    );
    fc.assert(
      fc.property(runArb, ({ n, ops, finalOrder }) => {
        const locals = [...Array(n).keys()].map((i) =>
          doc({ [`l:G${i}`]: { t: 2 + i }, [`m:G${i}:k${i}`]: { t: 2 + i } }, { [`ln:G${i}`]: { t: 2 + i, value: null }, [`lo:G${i}`]: { t: 2 + i, value: [`k${i}`] } }),
        );
        const world = newWorld(seed, locals, locals.map(() => 0), LISTS, Infinity);
        play(world, ops, finalOrder);
        expectAllEqual(world);
        const server = world.server!;
        const live = Object.keys(server.items).filter((id) => id.startsWith('l:') && server.items[id]?.gone !== true);
        expect(live).toHaveLength(1);
        const gid = live[0]!.slice(2);
        expect(server.registers[`ln:${gid}`]?.value).toBe(null);
        for (let i = 0; i < n; i++) expect(server.items[`m:${gid}:k${i}`]).toBeDefined();
      }),
      { numRuns: 500 },
    );
  });

  const entryArb = fc.oneof(
    fc.record({ t: fc.nat(5), v: fc.nat(2) }),
    fc.record({ t: fc.nat(5), gone: fc.constant(true as const) }),
  );
  const docArb = fc
    .record({
      items: fc.dictionary(fc.constantFrom(...FAV_IDS, ...SCOPED_IDS, 'constructor'), entryArb, { maxKeys: 8 }),
      registers: fc.dictionary(
        fc.constantFrom(...FAV_NAMES, ...SCOPED_NAMES),
        fc.record({ t: fc.nat(5), value: fc.constantFrom<unknown>('Sports', 'sports', null, ['A', 'B'], ['B', 'C', 'B'], ['v2/A', 'v2/B'], 1) }),
        { maxKeys: 4 },
      ),
      pruned: fc.nat(5),
      rev: fc.nat(9),
    })
    .map(({ items, registers, pruned, rev }) => deepFreeze(doc(items, registers, { pruned, rev })));

  it('is idempotent: merging the household document again into the result changes nothing', () => {
    fc.assert(
      fc.property(fc.option(docArb, { nil: null }), docArb, fc.option(docArb, { nil: null }), fc.constantFrom<SyncLayout>({}, LISTS, FAV, FAV_SCOPED), (base, local, remote, layout) => {
        const once = merge(base, local, remote, layout);
        expect(merge(remote, once, remote, layout)).toEqual(once);
      }),
      // Many runs: at 1,000, a cap over a household tombstone turned up only by chance (leg 321).
      { numRuns: 5000 },
    );
  });
});
