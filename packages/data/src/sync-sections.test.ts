// Sync's sections out of the profile and back (RELAY step 80d1, ADR-018 §A, §E and §F):
// `fav`, `watch` and `recent` in household ids, pending items both ways, what a TV keeps to
// itself, and the merge (`@lablo/core/sync-merge`) run on real section values.

import type { CatalogItem } from '@lablo/core';
import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';
import { mergeSection } from '@lablo/core/sync-merge';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_LIST_ITEMS } from './favourite-lists';
import type { FavouriteRef, LastChannel, ProfileDoc } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, emptyProfile } from './profile';
import type { SectionName, SectionValues, SyncIds } from './sync-sections';
import { SECTION_LAYOUTS, applySection, householdKey, localKey, representable, sectionValues } from './sync-sections';

const SA = 'SourceA_______________';
const SB = 'SourceB_______________';
const LA = 'ListA_________________';
const LB = 'ListB_________________';

/** s1 and s2 have household ids; s3 (a source without its login, say) has none yet. */
const IDS: SyncIds = { sources: { s1: SA, s2: SB }, lists: { l1: LA, l2: LB }, guides: {} };

function fav(key: string, more: Partial<FavouriteRef> = {}): FavouriteRef {
  const src = key.slice(2, key.indexOf(':', 2));
  return { key, src, kind: 'live', normName: 'name ' + key, added: 100, missingSince: null, ...more };
}

function profile(more: Partial<ProfileDoc> = {}): ProfileDoc {
  return { ...emptyProfile(), ...more };
}

/** Values as a document: every entry stamped `t`. */
function docOf(section: SectionName, values: SectionValues, t = 1, rev = 1): SyncDoc {
  const items: Record<string, { t: number; [field: string]: unknown }> = {};
  for (const id of Object.keys(values.items)) items[id] = { t, ...values.items[id] };
  const registers: Record<string, { t: number; value: unknown }> = {};
  for (const name of Object.keys(values.registers)) registers[name] = { t, value: values.registers[name] };
  return { v: 1, section, rev, pruned: 0, items, registers };
}

function item(key: string): CatalogItem {
  const src = key.slice(2, key.indexOf(':', 2));
  return { key, src, kind: 'live', name: 'Ch ' + key, normName: 'ch', group: 'News', url: 'http://198.51.100.7/' + key, logo: null, epgId: null, tvgName: null, matchName: null, chno: null, tvgShift: 0, catchup: null, radio: false, hints: null };
}

function channel(key: string, started: number, more: Partial<LastChannel> = {}): LastChannel {
  return { item: item(key), number: 7, category: { src: key.slice(2, key.indexOf(':', 2)), name: 'News' }, index: 3, started, ...more };
}

describe('household and local keys', () => {
  it("maps a content key's source both ways, and nothing else", () => {
    expect(householdKey('x:s1:live:7', IDS)).toBe(`x:${SA}:live:7`);
    expect(householdKey('m:s2:abc:0', IDS)).toBe(`m:${SB}:abc:0`);
    expect(localKey(`x:${SA}:episode:9`, IDS)).toBe('x:s1:episode:9');
    expect(localKey(`m:${SB}:abc:1`, IDS)).toBe('m:s2:abc:1');
  });

  it('gives null for a source without a household id, or a text that is no content key', () => {
    expect(householdKey('x:s3:live:7', IDS)).toBeNull();
    expect(localKey('x:SourceC:live:7', IDS)).toBeNull();
    expect(householdKey('z:s1:live:7', IDS)).toBeNull();
    expect(householdKey('x::live:7', IDS)).toBeNull();
    expect(householdKey('x:s1', IDS)).toBeNull();
    expect(localKey('x:s1:live:7', IDS)).toBeNull();
    // Not even through a map that holds an empty or cut-short source id.
    const odd: SyncIds = { sources: { '': SA, s: SB }, lists: {}, guides: {} };
    expect(householdKey('x::live:7', odd)).toBeNull();
    expect(householdKey('x:s1', odd)).toBeNull();
  });

  it('maps a household id back to the first local id that claims it', () => {
    const ids: SyncIds = { sources: { s4: SA, s1: SA }, lists: {}, guides: {} };
    expect(localKey(`x:${SA}:live:1`, ids)).toBe('x:s4:live:1');
  });

  it('reads ids that are Object.prototype names as own entries only', () => {
    expect(householdKey('x:constructor:live:1', IDS)).toBeNull();
    expect(localKey('x:toString:live:1', IDS)).toBeNull();
    const ids: SyncIds = { sources: { __proto__x: SA, constructor: SB }, lists: {}, guides: {} };
    expect(householdKey('x:constructor:live:1', ids)).toBe(`x:${SB}:live:1`);
    expect(localKey(`x:${SB}:live:1`, ids)).toBe('x:constructor:live:1');
  });
});

describe('representable', () => {
  it('holds the items whose source and list map here', () => {
    expect(representable('fav', `f:x:${SA}:live:1`, IDS)).toBe(true);
    expect(representable('fav', 'f:x:SourceC:live:1', IDS)).toBe(false);
    expect(representable('fav', `l:${LA}`, IDS)).toBe(true);
    expect(representable('fav', 'l:ListC', IDS)).toBe(false);
    expect(representable('fav', `m:${LA}:x:${SA}:live:1`, IDS)).toBe(true);
    expect(representable('fav', `m:ListC:x:${SA}:live:1`, IDS)).toBe(false);
    expect(representable('fav', `m:${LA}:x:SourceC:live:1`, IDS)).toBe(false);
    expect(representable('fav', `p:x:${SA}:movie:1`, IDS)).toBe(false);
    expect(representable('watch', `p:x:${SA}:movie:1`, IDS)).toBe(true);
    expect(representable('watch', `s:x:${SA}:series:1`, IDS)).toBe(true);
    expect(representable('watch', 's:x:SourceC:series:1', IDS)).toBe(false);
    expect(representable('watch', `c:x:${SA}:live:1`, IDS)).toBe(false);
    expect(representable('recent', `c:x:${SA}:live:1`, IDS)).toBe(true);
    expect(representable('recent', 'c:x:SourceC:live:1', IDS)).toBe(false);
    expect(representable('recent', `p:x:${SA}:live:1`, IDS)).toBe(false);
  });
});

describe('fav: values', () => {
  it("sends each favourite's facts in household ids, never its src or missingSince", () => {
    const values = sectionValues(
      profile({
        favourites: [fav('x:s1:live:1', { group: 'News', epgId: 'news.ae', missingSince: 500 }), fav('m:s2:abc:0', { epgId: null, kind: 'movie' }), fav('x:s3:live:9')],
        favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s3:live:9', 'm:s2:abc:0'] }],
      }),
      'fav',
      IDS,
    );
    expect(values.items).toEqual({
      [`f:x:${SA}:live:1`]: { kind: 'live', normName: 'name x:s1:live:1', added: 100, group: 'News', epgId: 'news.ae' },
      [`f:m:${SB}:abc:0`]: { kind: 'movie', normName: 'name m:s2:abc:0', added: 100, epgId: null },
      [`l:${LA}`]: {},
      [`m:${LA}:x:${SA}:live:1`]: {},
      [`m:${LA}:m:${SB}:abc:0`]: {},
    });
    expect(values.registers).toEqual({ [`ln:${LA}`]: null, [`lo:${LA}`]: [`x:${SA}:live:1`, `m:${SB}:abc:0`], lists: [LA] });
  });

  it('sends the lists in their order, with their names, and leaves out a list without a lid', () => {
    const values = sectionValues(
      profile({
        favourites: [fav('x:s1:live:1'), fav('x:s1:live:2')],
        favouriteLists: [
          { id: 'l2', name: 'Sport', keys: ['x:s1:live:2'] },
          { id: 'l9', name: 'Mine', keys: ['x:s1:live:1'] },
          { id: 'l1', name: 'Kids', keys: ['x:s1:live:1'] },
        ],
      }),
      'fav',
      IDS,
    );
    expect(values.registers).toEqual({ [`ln:${LB}`]: 'Sport', [`lo:${LB}`]: [`x:${SA}:live:2`], [`ln:${LA}`]: 'Kids', [`lo:${LA}`]: [`x:${SA}:live:1`], lists: [LB, LA] });
    expect(Object.keys(values.items).filter((id) => id.indexOf('l:') === 0)).toEqual([`l:${LB}`, `l:${LA}`]);
  });

  it('has an empty order and no items for a profile without favourites', () => {
    expect(sectionValues(profile(), 'fav', IDS)).toEqual({ items: {}, registers: { lists: [] } });
  });
});

describe('fav: apply', () => {
  const base = profile({
    favourites: [fav('x:s1:live:1', { missingSince: 500 }), fav('x:s1:live:2'), fav('x:s3:live:9')],
    favouriteLists: [
      { id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s3:live:9', 'x:s1:live:2'] },
      { id: 'l9', name: 'Mine', keys: ['x:s3:live:9'] },
    ],
  });

  it('gives back the same profile from its own values', () => {
    const out = applySection(base, 'fav', docOf('fav', sectionValues(base, 'fav', IDS)), IDS);
    expect(out.profile).toEqual(base);
    expect(out.ids).toBe(IDS);
  });

  it("takes the household's facts and keeps this TV's missingSince", () => {
    const values = sectionValues(base, 'fav', IDS);
    const doc = docOf('fav', values);
    const changed = { ...doc, items: { ...doc.items, [`f:x:${SA}:live:1`]: { t: 2, kind: 'live', normName: 'renamed', added: 100, group: 'Sport' } } };
    const out = applySection(base, 'fav', changed, IDS).profile;
    expect(out.favourites[0]).toEqual({ key: 'x:s1:live:1', src: 's1', kind: 'live', normName: 'renamed', added: 100, group: 'Sport', missingSince: 500 });
  });

  it('adds a list from another TV under its lid, with new favourites (missingSince null, oldest first), and maps it', () => {
    const values = sectionValues(base, 'fav', IDS);
    const doc = docOf('fav', values);
    const LC = 'ListC_________________';
    const next: SyncDoc = {
      ...doc,
      items: {
        ...doc.items,
        [`l:${LC}`]: { t: 3 },
        [`f:x:${SB}:live:5`]: { t: 3, kind: 'live', normName: 'five', added: 300 },
        [`f:x:${SB}:live:4`]: { t: 3, kind: 'live', normName: 'four', added: 200 },
        [`m:${LC}:x:${SB}:live:5`]: { t: 3 },
        [`m:${LC}:x:${SB}:live:4`]: { t: 3 },
      },
      registers: { ...doc.registers, [`ln:${LC}`]: { t: 3, value: 'Films' }, [`lo:${LC}`]: { t: 3, value: [`x:${SB}:live:5`, `x:${SB}:live:4`] }, lists: { t: 3, value: [LC, LA] } },
    };
    const out = applySection(base, 'fav', next, IDS);
    expect(out.ids).toEqual({ sources: IDS.sources, lists: { l1: LA, l2: LB, [LC]: LC }, guides: {} });
    expect(IDS.lists).toEqual({ l1: LA, l2: LB });
    expect(out.profile.favouriteLists).toEqual([
      { id: LC, name: 'Films', keys: ['x:s2:live:5', 'x:s2:live:4'] },
      { id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s3:live:9', 'x:s1:live:2'] },
      { id: 'l9', name: 'Mine', keys: ['x:s3:live:9'] },
    ]);
    expect(out.profile.favourites.map((f) => f.key)).toEqual(['x:s1:live:1', 'x:s1:live:2', 'x:s3:live:9', 'x:s2:live:4', 'x:s2:live:5']);
    expect(out.profile.favourites[4]).toEqual({ key: 'x:s2:live:5', src: 's2', kind: 'live', normName: 'five', added: 300, missingSince: null });
  });

  it("keeps this TV's members and lists it can't send, after the household's", () => {
    const out = applySection(base, 'fav', docOf('fav', { items: {}, registers: { lists: [] } }), IDS).profile;
    // Its list l1 went on another TV: the pending member goes with it; l9 has no lid, so it stays.
    expect(out.favouriteLists).toEqual([{ id: 'l9', name: 'Mine', keys: ['x:s3:live:9'] }]);
    expect(out.favourites.map((f) => f.key)).toEqual(['x:s3:live:9']);
  });

  it("keeps each member it can't send after the member it followed, first when it led, last when that one went", () => {
    const mixed = profile({
      favourites: [fav('x:s3:live:8'), fav('x:s1:live:1'), fav('x:s3:live:9'), fav('x:s1:live:2'), fav('x:s3:live:7')],
      favouriteLists: [{ id: 'l1', name: null, keys: ['x:s3:live:8', 'x:s1:live:1', 'x:s3:live:9', 'x:s1:live:2', 'x:s3:live:7'] }],
    });
    const doc = docOf('fav', sectionValues(mixed, 'fav', IDS));
    expect(applySection(mixed, 'fav', doc, IDS).profile).toEqual(mixed);
    const moved: SyncDoc = { ...doc, registers: { ...doc.registers, [`lo:${LA}`]: { t: 2, value: [`x:${SA}:live:2`, `x:${SA}:live:1`] } } };
    expect(applySection(mixed, 'fav', moved, IDS).profile.favouriteLists?.[0]?.keys).toEqual(['x:s3:live:8', 'x:s1:live:2', 'x:s3:live:7', 'x:s1:live:1', 'x:s3:live:9']);
    const gone: SyncDoc = { ...doc, items: { ...doc.items, [`m:${LA}:x:${SA}:live:1`]: { t: 2, gone: true } } };
    expect(applySection(mixed, 'fav', gone, IDS).profile.favouriteLists?.[0]?.keys).toEqual(['x:s3:live:8', 'x:s1:live:2', 'x:s3:live:7', 'x:s3:live:9']);
  });

  it('drops a favourite no list holds any more (the profile rule), and ignores tombstones', () => {
    const doc = docOf('fav', sectionValues(base, 'fav', IDS));
    const next: SyncDoc = {
      ...doc,
      items: { ...doc.items, [`m:${LA}:x:${SA}:live:2`]: { t: 2, gone: true }, [`f:x:${SB}:live:8`]: { t: 2, gone: true, kind: 'live', normName: 'x', added: 1 } },
    };
    const out = applySection(base, 'fav', next, IDS).profile;
    expect(out.favouriteLists?.[0]?.keys).toEqual(['x:s1:live:1', 'x:s3:live:9']);
    expect(out.favourites.map((f) => f.key)).toEqual(['x:s1:live:1', 'x:s3:live:9']);
  });

  it('drops a member whose favourite is gone, and a favourite whose fields this version doesn\'t keep', () => {
    const doc = docOf('fav', sectionValues(base, 'fav', IDS));
    const next: SyncDoc = { ...doc, items: { ...doc.items, [`f:x:${SA}:live:2`]: { t: 2, kind: 'radio', normName: 'x', added: 1 } } };
    const out = applySection(base, 'fav', next, IDS).profile;
    expect(out.favouriteLists?.[0]?.keys).toEqual(['x:s1:live:1', 'x:s3:live:9']);
    for (const bad of [{ kind: 'live', normName: 1, added: 1 }, { kind: 'live', normName: 'x', added: 'now' }, { kind: 'live', normName: 'x', added: 1, group: 5 }, { kind: 'live', normName: 'x', added: 1, epgId: 5 }]) {
      const out2 = applySection(base, 'fav', { ...doc, items: { ...doc.items, [`f:x:${SA}:live:2`]: { t: 2, ...bad } } }, IDS).profile;
      expect(out2.favourites.map((f) => f.key)).toEqual(['x:s1:live:1', 'x:s3:live:9']);
    }
  });

  it("reads a name this version doesn't keep as the default list's", () => {
    const doc = docOf('fav', sectionValues(base, 'fav', IDS));
    for (const value of ['', 'x'.repeat(41), 7, undefined]) {
      const out = applySection(base, 'fav', { ...doc, registers: { ...doc.registers, [`ln:${LA}`]: { t: 2, value } } }, IDS).profile;
      expect(out.favouriteLists?.[0]?.name).toBeNull();
    }
    const named = applySection(base, 'fav', { ...doc, registers: { ...doc.registers, [`ln:${LA}`]: { t: 2, value: 'Kids' } } }, IDS).profile;
    expect(named.favouriteLists?.[0]?.name).toBe('Kids');
  });

  it("skips a household lid that is this TV's own list id, and leaves no field when no list is left", () => {
    const local = profile({ favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l9', name: 'Mine', keys: ['x:s1:live:1'] }] });
    const doc = docOf('fav', { items: { 'l:l9': {}, [`f:x:${SA}:live:2`]: { kind: 'live', normName: 'two', added: 1 }, [`m:l9:x:${SA}:live:2`]: {} }, registers: { 'ln:l9': 'Theirs', lists: ['l9'] } });
    const out = applySection(local, 'fav', doc, IDS);
    expect(out.profile.favouriteLists).toEqual([{ id: 'l9', name: 'Mine', keys: ['x:s1:live:1'] }]);
    expect(out.ids).toBe(IDS);
    const none = applySection(profile({ favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1'] }] }), 'fav', docOf('fav', { items: {}, registers: {} }), IDS).profile;
    expect(none).toEqual(profile());
    expect('favouriteLists' in none).toBe(false);
  });

  it('keeps at most MAX_LIST_ITEMS in a list', () => {
    const items: Record<string, Record<string, unknown>> = { [`l:${LA}`]: {} };
    for (let i = 0; i < MAX_LIST_ITEMS + 5; i += 1) {
      items[`f:x:${SA}:live:${i}`] = { kind: 'live', normName: 'n', added: i };
      items[`m:${LA}:x:${SA}:live:${i}`] = {};
    }
    const out = applySection(profile(), 'fav', docOf('fav', { items, registers: { [`ln:${LA}`]: null } }), IDS).profile;
    expect(out.favouriteLists?.[0]?.keys.length).toBe(MAX_LIST_ITEMS);
    expect(out.favourites.length).toBe(MAX_LIST_ITEMS);
  });
});

describe('fav: two TVs through the merge', () => {
  it("keeps both TVs' additions to one list, each TV ending with the same lists", () => {
    const start = profile({ favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1'] }] });
    const baseDoc = docOf('fav', sectionValues(start, 'fav', IDS));
    // TV A adds live:2; TV B (the same household ids) adds live:3 and pushes first.
    const a = { ...start, favourites: [...start.favourites, fav('x:s1:live:2', { added: 200 })], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s1:live:2'] }] };
    const b = { ...start, favourites: [...start.favourites, fav('x:s1:live:3', { added: 300 })], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s1:live:3'] }] };
    const stamp = (from: SyncDoc, p: ProfileDoc, t: number): SyncDoc => {
      const values = sectionValues(p, 'fav', IDS);
      const items: Record<string, { t: number; [field: string]: unknown }> = {};
      for (const id of Object.keys(values.items)) items[id] = from.items[id] ?? { t, ...values.items[id] };
      const registers: Record<string, { t: number; value: unknown }> = {};
      for (const name of Object.keys(values.registers)) {
        const was = from.registers[name];
        registers[name] = was !== undefined && JSON.stringify(was.value) === JSON.stringify(values.registers[name]) ? was : { t, value: values.registers[name] };
      }
      return { ...from, items, registers };
    };
    const server = { ...mergeSection(baseDoc, stamp(baseDoc, b, 3), baseDoc, SECTION_LAYOUTS.fav).doc, rev: 2 };
    const merged = mergeSection(baseDoc, stamp(baseDoc, a, 2), server, SECTION_LAYOUTS.fav).doc;
    const onA = applySection(a, 'fav', merged, IDS).profile;
    const onB = applySection(b, 'fav', merged, IDS).profile;
    expect(onA.favouriteLists).toEqual([{ id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s1:live:3', 'x:s1:live:2'] }]);
    expect(onB.favouriteLists).toEqual(onA.favouriteLists);
    expect(onA.favourites.map((f) => f.key).sort()).toEqual(['x:s1:live:1', 'x:s1:live:2', 'x:s1:live:3']);
    expect(onB.favourites.map((f) => f.key).sort()).toEqual(['x:s1:live:1', 'x:s1:live:2', 'x:s1:live:3']);
  });

  it("joins a joining TV's default list into the household's, under this TV's id once `joined` is mapped", () => {
    const household = profile({ favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1'] }] });
    const remote = docOf('fav', sectionValues(household, 'fav', IDS), 5, 3);
    const LJ = 'ListJoin______________';
    const joiningIds: SyncIds = { sources: IDS.sources, lists: { l7: LJ }, guides: {} };
    const joining = profile({ favourites: [fav('x:s2:live:4')], favouriteLists: [{ id: 'l7', name: null, keys: ['x:s2:live:4'] }] });
    const result = mergeSection(null, docOf('fav', sectionValues(joining, 'fav', joiningIds), 0, 0), remote, SECTION_LAYOUTS.fav);
    expect(result.joined).toEqual({ [LJ]: LA });
    const mapped: SyncIds = { ...joiningIds, lists: { l7: LA } };
    const out = applySection(joining, 'fav', result.doc, mapped);
    expect(out.ids).toBe(mapped);
    expect(out.profile.favouriteLists).toEqual([{ id: 'l7', name: null, keys: ['x:s1:live:1', 'x:s2:live:4'] }]);
  });
});

describe('watch', () => {
  const start = profile({
    progress: { 'x:s1:movie:1': { positionMs: 5000, lengthMs: 90000, updated: 10 }, 'x:s3:movie:2': { positionMs: 1, lengthMs: null, updated: 11 } },
    shows: {
      'x:s1:series:4': { episode: 'x:s1:episode:40', watched: false, more: true, updated: 12 },
      'x:s2:series:5': { episode: 'x:s2:episode:50', watched: true, updated: 13 },
      'x:s3:series:6': { episode: 'x:s3:episode:60', watched: false, updated: 14 },
    },
  });

  it('sends places and shows in household ids, the episode too', () => {
    expect(sectionValues(start, 'watch', IDS)).toEqual({
      items: {
        [`p:x:${SA}:movie:1`]: { positionMs: 5000, lengthMs: 90000, updated: 10 },
        [`s:x:${SA}:series:4`]: { episode: `x:${SA}:episode:40`, watched: false, more: true, updated: 12 },
        [`s:x:${SB}:series:5`]: { episode: `x:${SB}:episode:50`, watched: true, updated: 13 },
      },
      registers: {},
    });
  });

  it("leaves out a show whose episode can't be mapped, and keeps it here at an apply", () => {
    const odd = profile({ shows: { 'x:s1:series:4': { episode: 'x:s3:episode:40', watched: false, updated: 12 } } });
    expect(sectionValues(odd, 'watch', IDS).items).toEqual({});
    expect(applySection(odd, 'watch', docOf('watch', { items: {}, registers: {} }), IDS).profile.shows).toEqual(odd.shows);
  });

  it("gives back the same profile from its own values, keeping what this TV can't send", () => {
    expect(applySection(start, 'watch', docOf('watch', sectionValues(start, 'watch', IDS)), IDS).profile).toEqual(start);
    const emptied = applySection(start, 'watch', docOf('watch', { items: {}, registers: {} }), IDS).profile;
    expect(emptied.progress).toEqual({ 'x:s3:movie:2': start.progress['x:s3:movie:2'] });
    expect(emptied.shows).toEqual({ 'x:s3:series:6': start.shows['x:s3:series:6'] });
  });

  it("takes the household's entries, skipping tombstones and fields this version doesn't keep", () => {
    const doc = docOf('watch', {
      items: {
        [`p:x:${SB}:movie:7`]: { positionMs: 70, lengthMs: null, updated: 20 },
        [`p:x:${SB}:movie:8`]: { positionMs: -1, lengthMs: null, updated: 20 },
        [`s:x:${SB}:series:9`]: { episode: `x:${SB}:episode:90`, watched: false, updated: 21 },
        [`s:x:${SB}:series:10`]: { episode: 'x:SourceC:episode:1', watched: false, updated: 21 },
        [`s:x:${SB}:series:11`]: { episode: `x:${SB}:episode:1`, watched: 'no', updated: 21 },
        'p:x:SourceC:movie:1': { positionMs: 1, lengthMs: null, updated: 1 },
      },
      registers: {},
    });
    const withGone: SyncDoc = { ...doc, items: { ...doc.items, [`p:x:${SA}:movie:1`]: { t: 2, gone: true } } };
    const out = applySection(start, 'watch', withGone, IDS).profile;
    expect(out.progress).toEqual({ 'x:s3:movie:2': start.progress['x:s3:movie:2'], 'x:s2:movie:7': { positionMs: 70, lengthMs: null, updated: 20 } });
    expect(out.shows).toEqual({ 'x:s3:series:6': start.shows['x:s3:series:6'], 'x:s2:series:9': { episode: 'x:s2:episode:90', watched: false, updated: 21 } });
  });

  it('keeps the MAX_PROGRESS places saved last', () => {
    const items: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < MAX_PROGRESS + 3; i += 1) items[`p:x:${SA}:movie:${i}`] = { positionMs: 1, lengthMs: null, updated: i };
    const out = applySection(profile(), 'watch', docOf('watch', { items, registers: {} }), IDS).profile;
    expect(Object.keys(out.progress).length).toBe(MAX_PROGRESS);
    expect(out.progress['x:s1:movie:0']).toBeUndefined();
    expect(out.progress[`x:s1:movie:${MAX_PROGRESS + 2}`]).toBeDefined();
  });
});

describe('recent', () => {
  const start = profile({
    channels: [channel('x:s1:live:1', 30, { list: 'l1', category: null }), channel('x:s3:live:2', 20), channel('x:s2:live:3', 10, { list: 'l9' })],
  });

  it("sends the channel's place, never its catalog item; a list or category without a household id is left out", () => {
    const values = sectionValues(start, 'recent', IDS);
    expect(values).toEqual({
      items: {
        [`c:x:${SA}:live:1`]: { number: 7, category: null, index: 3, started: 30, list: LA },
        [`c:x:${SB}:live:3`]: { number: 7, category: { src: SB, name: 'News' }, index: 3, started: 10 },
      },
      registers: {},
    });
    const odd = profile({ channels: [channel('x:s1:live:1', 5, { category: { src: 's3', name: 'News' } })] });
    expect(sectionValues(odd, 'recent', IDS).items[`c:x:${SA}:live:1`]?.category).toBeNull();
  });

  it('sends the first of a repeated channel (the newest)', () => {
    const twice = profile({ channels: [channel('x:s1:live:1', 30), channel('x:s1:live:1', 10, { number: 9 })] });
    expect(sectionValues(twice, 'recent', IDS).items[`c:x:${SA}:live:1`]?.started).toBe(30);
  });

  it("gives back the same profile from its own values, minus a list that isn't mapped", () => {
    const out = applySection(start, 'recent', docOf('recent', sectionValues(start, 'recent', IDS)), IDS).profile;
    const { list: _dropped, ...third } = start.channels[2] as LastChannel;
    expect(out.channels).toEqual([start.channels[0], start.channels[1], third]);
  });

  it("finds a new channel's item through itemOf, keeps this TV's own item, and leaves out one it can't find", () => {
    const doc = docOf('recent', {
      items: {
        [`c:x:${SA}:live:1`]: { number: 1, category: null, index: 0, started: 50 },
        [`c:x:${SB}:live:8`]: { number: 8, category: { src: SB, name: 'Films' }, index: 2, started: 40, list: LB },
        [`c:x:${SB}:live:9`]: { number: 9, category: { src: 'SourceC', name: 'X' }, index: 0, started: 35 },
        [`c:x:${SB}:live:10`]: { number: 10, category: null, index: 0, started: 45 },
      },
      registers: {},
    });
    const asked: string[] = [];
    const itemOf = (key: string): CatalogItem | null => {
      asked.push(key);
      return key === 'x:s2:live:10' ? null : item(key);
    };
    const out = applySection(start, 'recent', doc, IDS, { itemOf }).profile;
    expect(asked.sort()).toEqual(['x:s2:live:10', 'x:s2:live:8', 'x:s2:live:9']);
    expect(out.channels).toEqual([
      { item: start.channels[0]?.item, number: 1, category: null, index: 0, started: 50 },
      { item: item('x:s2:live:8'), number: 8, category: { src: 's2', name: 'Films' }, list: 'l2', index: 2, started: 40 },
      { item: item('x:s2:live:9'), number: 9, category: null, index: 0, started: 35 },
      start.channels[1],
    ]);
    const without = applySection(start, 'recent', doc, IDS).profile;
    expect(without.channels.map((c) => c.item.key)).toEqual(['x:s1:live:1', 'x:s3:live:2']);
  });

  it("skips tombstones and fields this version doesn't keep, and keeps the newest MAX_CHANNELS", () => {
    const items: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < MAX_CHANNELS + 4; i += 1) items[`c:x:${SA}:live:${i}`] = { number: i, category: null, index: 0, started: i };
    items[`c:x:${SA}:live:100`] = { number: 'x', category: null, index: 0, started: 999 };
    items[`c:x:${SA}:live:101`] = { number: 1, category: 'News', index: 0, started: 999 };
    items[`c:x:${SA}:live:102`] = { number: 1, category: { src: SA }, index: 0, started: 999 };
    const doc = docOf('recent', { items, registers: {} });
    const out = applySection(profile(), 'recent', { ...doc, items: { ...doc.items, [`c:x:${SA}:live:103`]: { t: 2, gone: true, number: 1, category: null, index: 0, started: 999 } } }, IDS, { itemOf: item }).profile;
    expect(out.channels.length).toBe(MAX_CHANNELS);
    expect(out.channels[0]?.item.key).toBe(`x:s1:live:${MAX_CHANNELS + 3}`);
    expect(out.channels[MAX_CHANNELS - 1]?.item.key).toBe('x:s1:live:4');
  });
});

describe('properties', () => {
  const SRCS = ['s1', 's2', 's3'];
  const keyArb = fc.tuple(fc.constantFrom(...SRCS), fc.constantFrom('x', 'm'), fc.nat(5)).map(([src, type, n]) => (type === 'x' ? `x:${src}:live:${n}` : `m:${src}:h${n}:0`));
  const favArb = fc.record({ group: fc.option(fc.constantFrom('News', 'Kids'), { nil: undefined }), epgId: fc.option(fc.option(fc.constantFrom('a.b'), { nil: null }), { nil: undefined }), added: fc.nat(9), missingSince: fc.option(fc.nat(9), { nil: null }) });

  /** A profile as the app keeps one: lists hold pool items, the pool is what they hold, channels newest first. */
  const profileArb = fc
    .record({
      keys: fc.uniqueArray(keyArb, { maxLength: 8 }),
      facts: fc.array(favArb, { minLength: 8, maxLength: 8 }),
      lists: fc.uniqueArray(fc.record({ id: fc.constantFrom('l1', 'l2', 'l9'), name: fc.constantFrom(null, 'Kids', 'kids'), pick: fc.array(fc.nat(7), { maxLength: 6 }) }), { selector: (l) => l.id, maxLength: 3 }),
      progress: fc.uniqueArray(fc.record({ key: keyArb, positionMs: fc.nat(99), lengthMs: fc.option(fc.integer({ min: 1, max: 99 }), { nil: null }), updated: fc.nat(99) }), { selector: (p) => p.key, maxLength: 5 }),
      shows: fc.uniqueArray(fc.record({ src: fc.constantFrom(...SRCS), n: fc.nat(3), epSrc: fc.constantFrom(...SRCS), watched: fc.boolean(), more: fc.option(fc.boolean(), { nil: undefined }), updated: fc.nat(99) }), { selector: (s) => s.src + s.n, maxLength: 4 }),
      channels: fc.uniqueArray(fc.record({ key: keyArb, started: fc.nat(50), list: fc.constantFrom(undefined, 'l1', 'l2'), cat: fc.boolean() }), { selector: (c) => c.key, maxLength: 6 }),
    })
    .map((g) => {
      const lists = g.lists.map((l) => {
        const keys: string[] = [];
        for (const i of l.pick) {
          const key = g.keys[i];
          if (key !== undefined && keys.indexOf(key) === -1) keys.push(key);
        }
        return { id: l.id, name: l.name, keys };
      });
      const held = (key: string): boolean => lists.some((l) => l.keys.indexOf(key) !== -1);
      const favourites = g.keys.filter(held).map((key) => {
        const f = g.facts[g.keys.indexOf(key)]!;
        const ref = fav(key, { added: f.added, missingSince: f.missingSince });
        if (f.group !== undefined) ref.group = f.group;
        if (f.epgId !== undefined) ref.epgId = f.epgId;
        return ref;
      });
      const progress: ProfileDoc['progress'] = {};
      for (const p of g.progress) progress[p.key] = { positionMs: p.positionMs, lengthMs: p.lengthMs, updated: p.updated };
      const shows: ProfileDoc['shows'] = {};
      for (const s of g.shows) {
        const show: ProfileDoc['shows'][string] = { episode: `x:${s.epSrc}:episode:${s.n}`, watched: s.watched, updated: s.updated };
        if (s.more !== undefined) show.more = s.more;
        shows[`x:${s.src}:series:${s.n}`] = show;
      }
      const channels = g.channels
        .map((c) => channel(c.key, c.started, { list: c.list, category: c.cat ? { src: c.key.slice(2, c.key.indexOf(':', 2)), name: 'News' } : null }))
        .map((c) => {
          if (c.list === undefined) delete c.list;
          return c;
        })
        .sort((a, b) => b.started - a.started || (a.item.key < b.item.key ? -1 : 1));
      const out = profile({ favourites, progress, shows, channels });
      if (lists.length > 0) out.favouriteLists = lists;
      return out;
    });
  const SECTIONS: SectionName[] = ['fav', 'watch', 'recent'];

  it("gives back the same profile from its own values", () => {
    fc.assert(
      fc.property(profileArb, (p) => {
        for (const section of SECTIONS) expect(applySection(p, section, docOf(section, sectionValues(p, section, IDS)), IDS, { itemOf: item }).profile).toEqual(p);
      }),
      { numRuns: 300 },
    );
  });

  it("is idempotent, and sends back no more than the household's live entries", () => {
    fc.assert(
      fc.property(profileArb, profileArb, fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }), (p, q, gone) => {
        for (const section of SECTIONS) {
          const theirs = docOf(section, sectionValues(q, section, IDS), 2);
          const items: Record<string, SyncItem> = {};
          Object.keys(theirs.items).forEach((id, i) => {
            items[id] = gone[i % 40] === true ? { t: 3, gone: true } : (theirs.items[id] as SyncItem);
          });
          const doc = { ...theirs, items };
          const once = applySection(p, section, doc, IDS, { itemOf: item });
          const twice = applySection(once.profile, section, doc, once.ids, { itemOf: item });
          expect(twice.profile).toEqual(once.profile);
          expect(twice.ids).toEqual(once.ids);
          const sent = sectionValues(once.profile, section, once.ids);
          for (const id of Object.keys(sent.items)) expect(doc.items[id]?.gone).toBeUndefined();
          for (const id of Object.keys(sent.items)) expect(doc.items[id]).toBeDefined();
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('SECTION_LAYOUTS', () => {
  it("caps each section by data's limits, and names fav's lists", () => {
    expect(SECTION_LAYOUTS.fav).toEqual({
      caps: [
        { kind: 'f', max: 1000 },
        { kind: 'l', max: 20 },
        { kind: 'm', max: 300, perGroup: true },
      ],
      groups: { kind: 'l', name: 'ln', members: ['m'], registers: ['lo'], orders: ['lists'] },
    });
    expect(SECTION_LAYOUTS.watch).toEqual({ caps: [{ kind: 'p', max: 500 }, { kind: 's', max: 200 }] });
    expect(SECTION_LAYOUTS.recent).toEqual({ caps: [{ kind: 'c', max: 20 }] });
  });
});
