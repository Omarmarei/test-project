// Sync's sections out of the profile and back (RELAY step 80d1, ADR-018 §A, §E and §F):
// `fav`, `watch` and `recent` in household ids, pending items both ways, what a TV keeps to
// itself, and the merge (`@lablo/core/sync-merge`) run on real section values.

import type { CatalogItem } from '@lablo/core';
import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';
import { mergeSection } from '@lablo/core/sync-merge';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ChannelEdit } from './channel-edits';
import { MAX_CHANNEL_EDITS } from './channel-edits';
import { MAX_LIST_ITEMS } from './favourite-lists';
import { MAX_FOLLOWS } from './follows';
import { MAX_GROUP_LOCKS } from './parental';
import type { StoredGuide } from './epg-sources';
import type { PrayerDoc } from './prayer';
import type { FavouriteRef, LastChannel, ProfileDoc, StoredSource } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, emptyProfile } from './profile';
import type { SectionName, SectionValues, SyncIds } from './sync-sections';
import { SECTION_LAYOUTS, applySection, householdGuide, householdKey, localGuide, localKey, representable, sectionValues } from './sync-sections';

const SA = 'SourceA_______________';
const SB = 'SourceB_______________';
const SC = 'SourceC_______________';
const LA = 'ListA_________________';
const LB = 'ListB_________________';
const LC = 'ListC_________________';
const GA = 'GuideA________________';
const GB = 'GuideB________________';
const GC = 'GuideC________________';

/** s1 and s2 have household ids; s3 (a source without its login, say) has none yet; so for g1, g2 and g9. */
const IDS: SyncIds = { sources: { s1: SA, s2: SB }, lists: { l1: LA, l2: LB }, guides: { g1: GA, g2: GB } };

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

function edit(key: string, more: Partial<ChannelEdit> = {}): ChannelEdit {
  return { ...fav(key), ...more };
}

const MAKKAH: PrayerDoc = { city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 }, method: 'ummAlQura' };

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
    expect(out.ids).toEqual({ sources: IDS.sources, lists: { l1: LA, l2: LB, [LC]: LC }, guides: IDS.guides });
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

describe('guide refs', () => {
  it("maps a user guide, a source's guide and no guide both ways", () => {
    expect(householdGuide('u~g1', IDS)).toBe(`u~${GA}`);
    expect(householdGuide('s1:xmltv', IDS)).toBe(`${SA}:xmltv`);
    expect(householdGuide('s2:tvg3', IDS)).toBe(`${SB}:tvg3`);
    expect(householdGuide('', IDS)).toBe('');
    expect(localGuide(`u~${GA}`, IDS)).toBe('u~g1');
    expect(localGuide(`${SB}:tvg3`, IDS)).toBe('s2:tvg3');
    expect(localGuide('', IDS)).toBe('');
  });

  it('looks a user guide up among the guides only (a guide moved from a source keeps its id)', () => {
    const ids: SyncIds = { ...IDS, guides: { s1: GC } };
    expect(householdGuide('u~s1', ids)).toBe(`u~${GC}`);
    expect(householdGuide('u~g1', ids)).toBeNull();
    expect(localGuide(`u~${GC}`, ids)).toBe('u~s1');
  });

  it("gives null for a guide or source without a household id, or a ref that isn't one", () => {
    expect(householdGuide('u~g9', IDS)).toBeNull();
    expect(householdGuide('s3:xmltv', IDS)).toBeNull();
    expect(householdGuide('s1x', IDS)).toBeNull();
    expect(localGuide(`u~${GC}`, IDS)).toBeNull();
    expect(localGuide(`${SC}:xmltv`, IDS)).toBeNull();
    expect(localGuide(`${SA}x`, IDS)).toBeNull();
  });
});

describe('representable: lineup, settings, parental, and an item\'s refs', () => {
  it('holds the edits, groups and pins whose source and guide map here', () => {
    expect(representable('lineup', `e:x:${SA}:live:1`, IDS)).toBe(true);
    expect(representable('lineup', `e:x:${SC}:live:1`, IDS)).toBe(false);
    expect(representable('lineup', `h:${SA}:News`, IDS)).toBe(true);
    expect(representable('lineup', `h:${SC}:News`, IDS)).toBe(false);
    expect(representable('lineup', `h:${SA}x`, IDS)).toBe(false);
    expect(representable('lineup', `o:x:${SA}:live:1`, IDS)).toBe(true);
    expect(representable('lineup', `o:x:${SA}:live:1`, IDS, { epgSrc: `u~${GA}`, channel: 'a' })).toBe(true);
    expect(representable('lineup', `o:x:${SA}:live:1`, IDS, { epgSrc: `u~${GC}`, channel: 'a' })).toBe(false);
    expect(representable('lineup', `o:x:${SA}:live:1`, IDS, { epgSrc: 3, channel: 'a' })).toBe(false);
    expect(representable('lineup', `o:x:${SC}:live:1`, IDS, { epgSrc: '', channel: null })).toBe(false);
    expect(representable('lineup', `f:x:${SA}:live:1`, IDS)).toBe(false);
  });

  it("holds a show only with its episode, when the item's fields are given", () => {
    expect(representable('watch', `s:x:${SA}:series:1`, IDS)).toBe(true);
    expect(representable('watch', `s:x:${SA}:series:1`, IDS, { episode: `x:${SA}:episode:4` })).toBe(true);
    expect(representable('watch', `s:x:${SA}:series:1`, IDS, { episode: `x:${SC}:episode:4` })).toBe(false);
    expect(representable('watch', `p:x:${SA}:movie:1`, IDS, { episode: `x:${SC}:episode:4` })).toBe(true);
  });

  it('holds every follow, and the group choices whose source maps here', () => {
    expect(representable('settings', 'w:cedar fc', IDS)).toBe(true);
    expect(representable('settings', 'x:cedar fc', IDS)).toBe(false);
    expect(representable('parental', `g:${SA}:live:Adults`, IDS)).toBe(true);
    expect(representable('parental', `g:${SC}:live:Adults`, IDS)).toBe(false);
    expect(representable('parental', `w:${SA}:live:Adults`, IDS)).toBe(false);
  });
});

describe("order registers keep the household's entries this TV can't map", () => {
  const p = profile({ favourites: [fav('x:s1:live:1'), fav('x:s2:live:2')], favouriteLists: [{ id: 'l1', name: 'Kids', keys: ['x:s1:live:1', 'x:s2:live:2'] }], groupOrder: [{ src: 's1', name: 'News' }] });
  const base = docOf('fav', {
    items: {},
    registers: {
      lists: [LC, LA, LB],
      [`lo:${LA}`]: [`x:${SC}:live:9`, `x:${SA}:live:1`, `x:${SC}:live:8`, `x:${SB}:live:2`, `x:${SB}:live:3`],
    },
  });

  it("puts each after the entry it followed in the base's order, and drops what this TV removed", () => {
    const values = sectionValues(p, 'fav', IDS, base);
    expect(values.registers[`lo:${LA}`]).toEqual([`x:${SC}:live:9`, `x:${SA}:live:1`, `x:${SC}:live:8`, `x:${SB}:live:2`]);
    expect(values.registers.lists).toEqual([LC, LA]);
    const lineup = sectionValues(p, 'lineup', IDS, docOf('lineup', { items: {}, registers: { groupOrder: [`${SC}:Kids`, `${SA}:News`, `${SC}:Films`, `${SA}:Gone`] } }));
    expect(lineup.registers.groupOrder).toEqual([`${SC}:Kids`, `${SA}:News`, `${SC}:Films`]);
  });

  it("is this TV's own order without a base, or with a register that isn't an order", () => {
    expect(sectionValues(p, 'fav', IDS).registers[`lo:${LA}`]).toEqual([`x:${SA}:live:1`, `x:${SB}:live:2`]);
    expect(sectionValues(p, 'fav', IDS, null).registers.lists).toEqual([LA]);
    const odd = docOf('fav', { items: {}, registers: { lists: 'LC', [`lo:${LA}`]: [7, `x:${SC}:live:9`] } });
    expect(sectionValues(p, 'fav', IDS, odd).registers.lists).toEqual([LA]);
    expect(sectionValues(p, 'fav', IDS, odd).registers[`lo:${LA}`]).toEqual([`x:${SC}:live:9`, `x:${SA}:live:1`, `x:${SB}:live:2`]);
  });
});

describe('lineup', () => {
  const start = profile({
    channelEdits: [edit('x:s1:live:1', { hidden: true, missingSince: 7 }), edit('x:s3:live:2', { number: 5 }), edit('x:s2:live:3', { name: 'Cedar One', number: 9, locked: true, group: 'News', epgId: null })],
    hiddenGroups: [
      { src: 's1', name: 'News' },
      { src: 's3', name: 'Kids' },
      { src: 's2', name: 'A:b' },
    ],
    groupOrder: [
      { src: 's3', name: 'Kids' },
      { src: 's2', name: 'Films' },
      { src: 's1', name: 'News' },
    ],
    cleanNames: true,
    epgOverrides: {
      'x:s1:live:1': { epgSrc: 'u~g1', channel: 'one.tv' },
      'x:s2:live:3': { epgSrc: 's1:tvg0', channel: 'three.tv' },
      'x:s1:live:4': { epgSrc: '', channel: null },
      'x:s1:live:5': { epgSrc: 'u~g9', channel: 'five.tv' },
      'x:s3:live:6': { epgSrc: 's2:xmltv', channel: 'six.tv' },
    },
  });

  it("sends the changed channels, hidden groups and pins in household ids, never a TV's own src or missingSince", () => {
    expect(sectionValues(start, 'lineup', IDS)).toEqual({
      items: {
        [`e:x:${SA}:live:1`]: { normName: 'name x:s1:live:1', added: 100, hidden: true },
        [`e:x:${SB}:live:3`]: { normName: 'name x:s2:live:3', added: 100, group: 'News', epgId: null, name: 'Cedar One', number: 9, locked: true },
        [`h:${SA}:News`]: {},
        [`h:${SB}:A:b`]: {},
        [`o:x:${SA}:live:1`]: { epgSrc: `u~${GA}`, channel: 'one.tv' },
        [`o:x:${SB}:live:3`]: { epgSrc: `${SA}:tvg0`, channel: 'three.tv' },
        [`o:x:${SA}:live:4`]: { epgSrc: '', channel: null },
      },
      registers: { groupOrder: [`${SB}:Films`, `${SA}:News`], cleanNames: true },
    });
    expect(sectionValues(profile(), 'lineup', IDS)).toEqual({ items: {}, registers: { groupOrder: [], cleanNames: false } });
  });

  it('gives back the same profile from its own values', () => {
    expect(applySection(start, 'lineup', docOf('lineup', sectionValues(start, 'lineup', IDS)), IDS).profile).toEqual(start);
  });

  it("takes the household's edits with this TV's missingSince, skipping tombstones, pending ones and those with no valid change", () => {
    const doc = docOf('lineup', {
      items: {
        [`e:x:${SA}:live:1`]: { normName: 'one', added: 5, number: 3 },
        [`e:x:${SB}:live:7`]: { normName: 'seven', added: 6, name: 'Falcon' },
        [`e:x:${SB}:live:8`]: { normName: 'eight', added: 6 },
        [`e:x:${SB}:live:9`]: { normName: 'nine', added: 6, number: 0 },
        [`e:x:${SB}:live:10`]: { normName: 'ten', added: 'x', hidden: true },
        [`e:x:${SC}:live:1`]: { normName: 'pending', added: 6, hidden: true },
      },
      registers: {},
    });
    const items = { ...doc.items, [`e:x:${SA}:live:11`]: { t: 2, gone: true as const, normName: 'gone', added: 1, hidden: true as const } };
    const out = applySection(start, 'lineup', { ...doc, items }, IDS).profile;
    expect(out.channelEdits).toEqual([
      { key: 'x:s1:live:1', src: 's1', kind: 'live', normName: 'one', added: 5, missingSince: 7, number: 3 },
      start.channelEdits?.[1],
      { key: 'x:s2:live:7', src: 's2', kind: 'live', normName: 'seven', added: 6, missingSince: null, name: 'Falcon' },
    ]);
  });

  it('gives a number two edits hold to the one changed last (the lesser household id at an equal t), the same on every TV', () => {
    const p = profile({ channelEdits: [edit('x:s3:live:2', { number: 5 }), edit('x:s3:live:20', { number: 6, hidden: true })] });
    const n = (more: Record<string, unknown>): Record<string, unknown> => ({ normName: 'n', added: 1, ...more });
    const doc: SyncDoc = {
      v: 1,
      section: 'lineup',
      rev: 1,
      pruned: 0,
      items: {
        [`e:x:${SA}:live:1`]: { t: 5, ...n({ number: 4 }) },
        [`e:x:${SB}:live:3`]: { t: 9, ...n({ number: 4 }) },
        [`e:x:${SA}:live:11`]: { t: 7, ...n({ number: 6, hidden: true }) },
        [`e:x:${SB}:live:12`]: { t: 7, ...n({ number: 6 }) },
        [`e:x:${SA}:live:13`]: { t: 1, ...n({ number: 5 }) },
      },
      registers: {},
    };
    const out = applySection(p, 'lineup', doc, IDS).profile.channelEdits ?? [];
    // Edits left with no change go: x:s1:live:1, x:s2:live:12 and x:s3:live:2.
    expect(out.map((e) => [e.key, e.number, e.hidden])).toEqual([
      ['x:s3:live:20', undefined, true],
      ['x:s1:live:13', 5, undefined],
      ['x:s1:live:11', 6, true],
      ['x:s2:live:3', 4, undefined],
    ]);
    // A TV whose own ids sort the other way keeps the same numbers on the same household channels.
    const swapped: SyncIds = { sources: { s1: SB, s2: SA }, lists: {}, guides: {} };
    const there = applySection(profile(), 'lineup', doc, swapped).profile;
    expect(sectionValues(there, 'lineup', swapped).items).toEqual(sectionValues(applySection(profile(), 'lineup', doc, IDS).profile, 'lineup', IDS).items);
  });

  it("takes the household's hidden groups in this TV's order, then new ones oldest first, keeping its own it can't send", () => {
    const doc = docOf('lineup', { items: { [`h:${SB}:A:b`]: {}, [`h:${SC}:News`]: {} }, registers: {} });
    const items = { ...doc.items, [`h:${SA}:Zeta`]: { t: 3 }, [`h:${SA}:Alpha`]: { t: 3 }, [`h:${SB}:Kids`]: { t: 2 }, [`h:${SA}:Gone`]: { t: 4, gone: true as const }, [`h:${SA}x`]: { t: 1 } };
    const out = applySection(start, 'lineup', { ...doc, items }, IDS).profile;
    expect(out.hiddenGroups).toEqual([
      { src: 's2', name: 'A:b' },
      { src: 's2', name: 'Kids' },
      { src: 's1', name: 'Alpha' },
      { src: 's1', name: 'Zeta' },
      { src: 's3', name: 'Kids' },
    ]);
  });

  it("takes the household's group order, each group once, keeping this TV's own it can't send in their places", () => {
    const doc = docOf('lineup', { items: {}, registers: { groupOrder: [`${SA}:News`, `${SC}:Pending`, `${SB}:Films`, `${SA}:News`, 7, `${SB}:New`, 'nosource'] } });
    expect(applySection(start, 'lineup', doc, IDS).profile.groupOrder).toEqual([
      { src: 's3', name: 'Kids' },
      { src: 's1', name: 'News' },
      { src: 's2', name: 'Films' },
      { src: 's2', name: 'New' },
    ]);
    const none = applySection(profile({ groupOrder: [{ src: 's1', name: 'News' }] }), 'lineup', docOf('lineup', { items: {}, registers: {} }), IDS).profile;
    expect(none.groupOrder).toBeUndefined();
    expect(none.hiddenGroups).toBeUndefined();
    expect(none.channelEdits).toBeUndefined();
  });

  it("takes the household's pins it can apply over its own it can't send, and drops its own the household lacks", () => {
    const doc = docOf('lineup', {
      items: {
        [`o:x:${SA}:live:5`]: { epgSrc: `${SB}:xmltv`, channel: 'five.b' },
        [`o:x:${SA}:live:1`]: { epgSrc: `u~${GC}`, channel: 'one.c' },
        [`o:x:${SB}:live:7`]: { epgSrc: `u~${GB}`, channel: 'seven.tv' },
        [`o:x:${SB}:live:8`]: { epgSrc: '', channel: 'no guide' },
        [`o:x:${SA}:live:9`]: { epgSrc: 5, channel: 'nine.tv' },
        [`o:x:${SC}:live:9`]: { epgSrc: '', channel: null },
      },
      registers: {},
    });
    expect(applySection(start, 'lineup', doc, IDS).profile.epgOverrides).toEqual({
      'x:s1:live:5': { epgSrc: 's2:xmltv', channel: 'five.b' },
      'x:s3:live:6': { epgSrc: 's2:xmltv', channel: 'six.tv' },
      'x:s2:live:7': { epgSrc: 'u~g2', channel: 'seven.tv' },
    });
    const empty = docOf('lineup', { items: {}, registers: {} });
    expect(applySection(profile({ epgOverrides: {} }), 'lineup', empty, IDS).profile.epgOverrides).toEqual({});
    expect('epgOverrides' in applySection(profile(), 'lineup', empty, IDS).profile).toBe(false);
  });

  it('turns cleanNames on only for true', () => {
    const on = (value?: unknown): boolean | undefined => applySection(start, 'lineup', docOf('lineup', { items: {}, registers: value === undefined ? {} : { cleanNames: value } }), IDS).profile.cleanNames;
    expect(on(true)).toBe(true);
    expect(on(false)).toBeUndefined();
    expect(on('yes')).toBeUndefined();
    expect(on()).toBeUndefined();
  });

  it('keeps at most MAX_CHANNEL_EDITS', () => {
    const items: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i <= MAX_CHANNEL_EDITS; i += 1) items[`e:x:${SA}:live:${i}`] = { normName: 'n', added: i, hidden: true };
    expect(applySection(profile(), 'lineup', docOf('lineup', { items, registers: {} }), IDS).profile.channelEdits?.length).toBe(MAX_CHANNEL_EDITS);
  });
});

describe('settings', () => {
  const start = profile({ follows: [{ text: 'Cedar FC', remind: true }, { text: 'falcon stars' }, { text: 'Lumen' }], prayer: MAKKAH, hijri: { show: true }, prayerOff: true });

  it("sends each followed text under its lower case, without this TV's reminders, and the prayer settings as registers", () => {
    expect(sectionValues(start, 'settings', IDS)).toEqual({
      items: { 'w:cedar fc': { text: 'Cedar FC' }, 'w:falcon stars': { text: 'falcon stars' }, 'w:lumen': { text: 'Lumen' } },
      registers: { prayer: MAKKAH, hijri: { show: true }, prayerOff: true },
    });
    expect(sectionValues(profile(), 'settings', IDS)).toEqual({ items: {}, registers: { prayer: null, hijri: {}, prayerOff: false } });
  });

  it('gives back the same profile from its own values', () => {
    expect(applySection(start, 'settings', docOf('settings', sectionValues(start, 'settings', IDS)), IDS).profile).toEqual(start);
  });

  it("takes the household's texts in this TV's order, then new ones oldest first, with this TV's reminders, and its prayer settings", () => {
    const doc = docOf('settings', {
      items: { 'w:lumen': { text: 'LUMEN' }, 'w:cedar fc': { text: 'Cedar FC' }, 'w:other': { text: 'Another' }, 'w:x  y': { text: 'x  y' }, 'w:none': { text: '' } },
      registers: { prayer: { ...MAKKAH, method: 'mwl' }, hijri: { adjust: 1 }, prayerOff: false },
    });
    const items = { ...doc.items, 'w:oasis': { t: 5, text: 'Oasis' }, 'w:aaa': { t: 5, text: 'Aaa' }, 'w:falcon stars': { t: 2, gone: true as const, text: 'falcon stars' } };
    const out = applySection(start, 'settings', { ...doc, items }, IDS).profile;
    expect(out.follows).toEqual([{ text: 'Cedar FC', remind: true }, { text: 'LUMEN' }, { text: 'Aaa' }, { text: 'Oasis' }]);
    expect(out.prayer).toEqual({ ...MAKKAH, method: 'mwl' });
    expect(out.hijri).toEqual({ adjust: 1 });
    expect('prayerOff' in out).toBe(false);
  });

  it('leaves no field for the defaults, or for registers the household lacks', () => {
    const defaults = applySection(start, 'settings', docOf('settings', { items: {}, registers: { prayer: null, hijri: {}, prayerOff: false } }), IDS).profile;
    const absent = applySection(start, 'settings', docOf('settings', { items: {}, registers: {} }), IDS).profile;
    for (const out of [defaults, absent]) for (const field of ['follows', 'prayer', 'hijri', 'prayerOff']) expect(field in out).toBe(false);
  });

  it('keeps at most MAX_FOLLOWS', () => {
    const items: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < MAX_FOLLOWS + 2; i += 1) items[`w:team ${i}`] = { text: `Team ${i}` };
    expect(applySection(profile(), 'settings', docOf('settings', { items, registers: {} }), IDS).profile.follows?.length).toBe(MAX_FOLLOWS);
  });
});

describe('parental', () => {
  const start = profile({
    parental: {
      salt: 'salt1',
      hash: 'hash1',
      adult: false,
      groups: [
        { src: 's1', kind: 'live', name: 'Adults', locked: false },
        { src: 's3', kind: 'movie', name: 'X', locked: true },
        { src: 's2', kind: 'series', name: 'A:b', locked: true },
      ],
    },
  });

  it("sends each group choice in household ids, and the PIN and \"Lock adult groups\" as registers", () => {
    expect(sectionValues(start, 'parental', IDS)).toEqual({
      items: { [`g:${SA}:live:Adults`]: { locked: false }, [`g:${SB}:series:A:b`]: { locked: true } },
      registers: { pin: { salt: 'salt1', hash: 'hash1' }, adult: false },
    });
    expect(sectionValues(profile(), 'parental', IDS)).toEqual({ items: {}, registers: { pin: null, adult: true } });
  });

  it('gives back the same profile from its own values', () => {
    expect(applySection(start, 'parental', docOf('parental', sectionValues(start, 'parental', IDS)), IDS).profile).toEqual(start);
  });

  it("takes the household's PIN, switch and choices, keeping this TV's own it can't send in their places", () => {
    const doc = docOf('parental', {
      items: {
        [`g:${SA}:live:Adults`]: { locked: true },
        [`g:${SA}:live:Bad`]: { locked: 'yes' },
        [`g:${SA}:radio:R`]: { locked: true },
        [`g:${SA}:nokind`]: { locked: true },
        [`g:${SC}:live:P`]: { locked: true },
      },
      registers: { pin: { salt: 'salt2', hash: 'hash2' }, adult: true },
    });
    const items = { ...doc.items, [`g:${SB}:movie:New`]: { t: 3, locked: true }, [`g:${SB}:series:A:b`]: { t: 2, gone: true as const, locked: true } };
    expect(applySection(start, 'parental', { ...doc, items }, IDS).profile.parental).toEqual({
      salt: 'salt2',
      hash: 'hash2',
      groups: [
        { src: 's1', kind: 'live', name: 'Adults', locked: true },
        { src: 's3', kind: 'movie', name: 'X', locked: true },
        { src: 's2', kind: 'movie', name: 'New', locked: true },
      ],
    });
  });

  it('takes no PIN without its hash, reads a missing switch as on, and leaves no field for the defaults', () => {
    const half = applySection(start, 'parental', docOf('parental', { items: {}, registers: { pin: { salt: 'salt2' }, adult: false } }), IDS).profile;
    expect(half.parental).toEqual({ adult: false, groups: [{ src: 's3', kind: 'movie', name: 'X', locked: true }] });
    expect('parental' in applySection(profile(), 'parental', docOf('parental', { items: {}, registers: {} }), IDS).profile).toBe(false);
    expect('parental' in applySection(profile(), 'parental', docOf('parental', { items: {}, registers: { pin: null, adult: true } }), IDS).profile).toBe(false);
  });

  it('keeps at most MAX_GROUP_LOCKS', () => {
    const items: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i <= MAX_GROUP_LOCKS; i += 1) items[`g:${SA}:live:G${i}`] = { locked: true };
    expect(applySection(profile(), 'parental', docOf('parental', { items, registers: {} }), IDS).profile.parental?.groups?.length).toBe(MAX_GROUP_LOCKS);
  });

  it("keeps one TV's PIN and another's lock through the merge", () => {
    const base = docOf('parental', sectionValues(profile(), 'parental', IDS));
    const mine: SyncDoc = { ...base, registers: { ...base.registers, pin: { t: 5, value: { salt: 'salt1', hash: 'hash1' } } } };
    const theirs: SyncDoc = { ...base, rev: 2, items: { [`g:${SB}:live:Adults`]: { t: 6, locked: true } } };
    const merged = mergeSection(base, mine, theirs, SECTION_LAYOUTS.parental).doc;
    expect(applySection(profile(), 'parental', merged, IDS).profile.parental).toEqual({ salt: 'salt1', hash: 'hash1', groups: [{ src: 's2', kind: 'live', name: 'Adults', locked: true }] });
  });
});

describe('properties', () => {
  const SRCS = ['s1', 's2', 's3'];
  const keyArb = fc.tuple(fc.constantFrom(...SRCS), fc.constantFrom('x', 'm'), fc.nat(5)).map(([src, type, n]) => (type === 'x' ? `x:${src}:live:${n}` : `m:${src}:h${n}:0`));
  const favArb = fc.record({ group: fc.option(fc.constantFrom('News', 'Kids'), { nil: undefined }), epgId: fc.option(fc.option(fc.constantFrom('a.b'), { nil: null }), { nil: undefined }), added: fc.nat(9), missingSince: fc.option(fc.nat(9), { nil: null }) });
  const groupArb = fc.record({ src: fc.constantFrom(...SRCS), name: fc.constantFrom('News', 'Kids', 'A:b', '') });
  const groupKey = (g: { src: string; name: string }): string => g.src + '|' + g.name;
  const lineupArb = fc.record({
    edits: fc.uniqueArray(
      fc.record({
        key: keyArb,
        hidden: fc.boolean(),
        name: fc.option(fc.constantFrom('Cedar', 'Lumen'), { nil: undefined }),
        number: fc.option(fc.integer({ min: 1, max: 4 }), { nil: undefined }),
        locked: fc.boolean(),
        added: fc.nat(9),
        missingSince: fc.option(fc.nat(9), { nil: null }),
      }),
      { selector: (e) => e.key, maxLength: 5 },
    ),
    hidden: fc.uniqueArray(groupArb, { selector: groupKey, maxLength: 4 }),
    order: fc.uniqueArray(groupArb, { selector: groupKey, maxLength: 4 }),
    clean: fc.boolean(),
    pins: fc.uniqueArray(fc.record({ key: keyArb, guide: fc.constantFrom('', 'u~g1', 'u~g2', 'u~g9', 's1:xmltv', 's2:tvg0', 's3:xmltv') }), { selector: (p) => p.key, maxLength: 4 }),
    pinsField: fc.boolean(),
  });
  const settingsArb = fc.record({
    follows: fc.uniqueArray(fc.record({ text: fc.constantFrom('Cedar FC', 'cedar fc', 'Falcon', 'Oasis Stars', 'Lumen'), remind: fc.boolean() }), { selector: (f) => f.text.toLowerCase(), maxLength: 4 }),
    method: fc.option(fc.constantFrom('ummAlQura' as const, 'mwl' as const), { nil: null }),
    show: fc.boolean(),
    adjust: fc.constantFrom(0, -1 as const, 1 as const),
    off: fc.boolean(),
  });
  const parentalArb = fc.record({
    pin: fc.option(fc.constantFrom('salt1', 'salt2'), { nil: null }),
    adult: fc.boolean(),
    groups: fc.uniqueArray(fc.record({ src: fc.constantFrom(...SRCS), kind: fc.constantFrom('live' as const, 'movie' as const, 'series' as const), name: fc.constantFrom('Adults', 'A:b', ''), locked: fc.boolean() }), {
      selector: (g) => [g.src, g.kind, g.name].join('|'),
      maxLength: 4,
    }),
  });

  const sourceArb = fc.record({
    present: fc.boolean(),
    login: fc.boolean(),
    name: fc.constantFrom('Cedar', 'Falcon'),
    server: fc.constantFrom('http://panel.test:8080', 'http://p.test'),
    user: fc.constantFrom('u1', 'u2'),
    password: fc.constantFrom('p1', 'p2'),
    path: fc.constantFrom('a.m3u', 'b.m3u?x=1'),
  });
  const guideArb = fc.record({
    present: fc.boolean(),
    link: fc.boolean(),
    host: fc.constantFrom('http://g.test', 'http://epg.test'),
    file: fc.constantFrom('a.xml', 'b.xml'),
    zone: fc.option(fc.constantFrom(0, 60, -120), { nil: undefined }),
  });
  type SourceType = StoredSource['type'];
  const source = (id: string, type: SourceType, s: typeof sourceArb extends fc.Arbitrary<infer T> ? T : never): StoredSource => {
    if (type === 'm3u-file') return { id, type, name: s.name, added: 1 };
    if (type === 'xtream') return s.login ? { id, type, name: s.name, account: { base: s.server, username: s.user, password: s.password }, added: 1 } : { id, type, name: s.name, account: null, base: s.server, added: 1 };
    return s.login ? { id, type, name: s.name, url: s.server + '/' + s.path, added: 1 } : { id, type, name: s.name, url: null, origin: s.server, added: 1 };
  };

  /**
   * A profile as the app keeps one: lists hold pool items, the pool is what they hold, channels
   * newest first. A source's type is its household id's on every TV (`types`, by local id).
   */
  const profileFor = (types: Record<'s1' | 's2' | 's3', SourceType>): fc.Arbitrary<ProfileDoc> =>
    fc
    .record({
      sources: fc.tuple(sourceArb, sourceArb, sourceArb),
      guides: fc.tuple(guideArb, guideArb, guideArb),
      offsets: fc.uniqueArray(fc.record({ ref: fc.constantFrom('u~g1', 'u~g2', 'u~g9', 's1:xmltv', 's2:tvg0', 's3:xmltv'), minutes: fc.constantFrom(30, -60, 90) }), { selector: (o) => o.ref, maxLength: 4 }),
      offsetsField: fc.boolean(),
      off: fc.boolean(),
      keys: fc.uniqueArray(keyArb, { maxLength: 8 }),
      facts: fc.array(favArb, { minLength: 8, maxLength: 8 }),
      lists: fc.uniqueArray(fc.record({ id: fc.constantFrom('l1', 'l2', 'l9'), name: fc.constantFrom(null, 'Kids', 'kids'), pick: fc.array(fc.nat(7), { maxLength: 6 }) }), { selector: (l) => l.id, maxLength: 3 }),
      progress: fc.uniqueArray(fc.record({ key: keyArb, positionMs: fc.nat(99), lengthMs: fc.option(fc.integer({ min: 1, max: 99 }), { nil: null }), updated: fc.nat(99) }), { selector: (p) => p.key, maxLength: 5 }),
      shows: fc.uniqueArray(fc.record({ src: fc.constantFrom(...SRCS), n: fc.nat(3), epSrc: fc.constantFrom(...SRCS), watched: fc.boolean(), more: fc.option(fc.boolean(), { nil: undefined }), updated: fc.nat(99) }), { selector: (s) => s.src + s.n, maxLength: 4 }),
      channels: fc.uniqueArray(fc.record({ key: keyArb, started: fc.nat(50), list: fc.constantFrom(undefined, 'l1', 'l2'), cat: fc.boolean() }), { selector: (c) => c.key, maxLength: 6 }),
      lineup: lineupArb,
      settings: settingsArb,
      parental: parentalArb,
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
      // lineup: each edit changes something, and no two hold one number.
      const taken: number[] = [];
      const channelEdits: ChannelEdit[] = [];
      for (const e of g.lineup.edits) {
        const ce = edit(e.key, { added: e.added, missingSince: e.missingSince });
        if (e.hidden) ce.hidden = true;
        if (e.name !== undefined) ce.name = e.name;
        if (e.number !== undefined && taken.indexOf(e.number) === -1) {
          ce.number = e.number;
          taken.push(e.number);
        }
        if (e.locked) ce.locked = true;
        if (ce.hidden || ce.name !== undefined || ce.number !== undefined || ce.locked) channelEdits.push(ce);
      }
      if (channelEdits.length > 0) out.channelEdits = channelEdits;
      if (g.lineup.hidden.length > 0) out.hiddenGroups = g.lineup.hidden;
      if (g.lineup.order.length > 0) out.groupOrder = g.lineup.order;
      if (g.lineup.clean) out.cleanNames = true;
      const pins: Record<string, { epgSrc: string; channel: string | null }> = {};
      for (const pin of g.lineup.pins) pins[pin.key] = { epgSrc: pin.guide, channel: pin.guide === '' ? null : 'ch.' + pin.key };
      if (g.lineup.pins.length > 0 || g.lineup.pinsField) out.epgOverrides = pins;
      // settings
      if (g.settings.follows.length > 0) out.follows = g.settings.follows.map((f) => (f.remind ? { text: f.text, remind: true as const } : { text: f.text }));
      if (g.settings.method !== null) out.prayer = { ...MAKKAH, method: g.settings.method };
      if (g.settings.show) out.hijri = { show: true };
      if (g.settings.adjust !== 0) out.hijri = { ...out.hijri, adjust: g.settings.adjust };
      if (g.settings.off) out.prayerOff = true;
      // parental
      const parental: NonNullable<ProfileDoc['parental']> = {};
      if (g.parental.pin !== null) {
        parental.salt = g.parental.pin;
        parental.hash = 'hash of ' + g.parental.pin;
      }
      if (!g.parental.adult) parental.adult = false;
      if (g.parental.groups.length > 0) parental.groups = g.parental.groups;
      if (Object.keys(parental).length > 0) out.parental = parental;
      // sources
      const ids = ['s1', 's2', 's3'] as const;
      out.sources = [];
      g.sources.forEach((s, i) => {
        const id = ids[i]!;
        if (s.present) out.sources.push(source(id, types[id], s));
      });
      out.guides = [];
      g.guides.forEach((u, i) => {
        if (!u.present) return;
        const id = ['g1', 'g2', 'g9'][i]!;
        const guide: StoredGuide = u.link ? { id, url: u.host + '/' + id + u.file } : { id, url: null, origin: u.host };
        if (u.zone !== undefined) guide.offsetMinutes = u.zone;
        out.guides.push(guide);
      });
      const offsets: Record<string, number> = {};
      for (const o of g.offsets) offsets[o.ref] = o.minutes;
      if (g.offsets.length > 0 || g.offsetsField) out.epgOffsets = offsets;
      if (g.off) out.backupLogins = false;
      return out;
    });
  const profileArb = profileFor({ s1: 'xtream', s2: 'm3u', s3: 'm3u-file' });
  /** Another TV's profile: its s1 is this TV's s2 (`OTHER`), its s3 this TV's s1. */
  const otherArb = profileFor({ s1: 'm3u', s2: 'm3u-file', s3: 'xtream' });
  /** `sources` first: it removes what the household removed, and its ids name only what the profile has. */
  const SECTIONS: SectionName[] = ['sources', 'fav', 'lineup', 'watch', 'recent', 'settings', 'parental'];
  const LOGIN = ['server', 'user', 'password', 'url', 'origin'];
  const hasLogin = (fields: Readonly<Record<string, unknown>>): boolean => typeof fields.url === 'string' || typeof fields.user === 'string';
  /**
   * The household's `sources` entry as this TV sends it after an apply: a TV that sends its logins
   * fills in its own where the entry has none (the one apply that reads as an edit; it only adds).
   */
  const filledIn = (section: SectionName, id: string, fields: Record<string, unknown>, now: ProfileDoc, ids: SyncIds): Record<string, unknown> => {
    if (section !== 'sources' || now.backupLogins === false || hasLogin(fields)) return fields;
    const mine = sectionValues(now, 'sources', ids).items[id];
    if (mine === undefined || !hasLogin(mine)) return fields;
    const out: Record<string, unknown> = { ...fields };
    for (const field of LOGIN) {
      delete out[field];
      if (field in mine) out[field] = mine[field];
    }
    return out;
  };
  /** Another TV's ids: its s1 is this TV's s2, its s2 a source this TV lacks, its s3 this TV's s1; so for lists and guides. */
  const OTHER: SyncIds = { sources: { s1: SB, s2: SC, s3: SA }, lists: { l1: LB, l2: LC, l9: LA }, guides: { g1: GB, g2: GC, g9: GA } };
  /** A profile as another TV sends it: a channel played from a list keeps it only while the list is there. */
  const sent = (q: ProfileDoc): ProfileDoc => {
    const lists = (q.favouriteLists ?? []).map((l) => l.id);
    return { ...q, channels: q.channels.map((c) => (c.list === undefined || lists.indexOf(c.list) !== -1 ? c : { ...c, list: undefined })).map((c) => JSON.parse(JSON.stringify(c)) as LastChannel) };
  };

  it("gives back the same profile from its own values", () => {
    fc.assert(
      fc.property(profileArb, (p) => {
        for (const section of SECTIONS) expect(applySection(p, section, docOf(section, sectionValues(p, section, IDS)), IDS, { itemOf: item }).profile).toEqual(p);
      }),
      { numRuns: 300 },
    );
  });

  it("reads after an apply as the household's document wherever this TV can hold it (an apply is no edit)", () => {
    fc.assert(
      fc.property(profileArb, otherArb, (p, q) => {
        let now = p;
        let ids = IDS;
        const docs: Record<string, SyncDoc> = {};
        for (const section of SECTIONS) {
          const doc = docOf(section, sectionValues(sent(q), section, OTHER), 2);
          docs[section] = doc;
          const applied = applySection(now, section, doc, ids, { itemOf: item });
          now = applied.profile;
          ids = applied.ids;
        }
        for (const section of SECTIONS) {
          const doc = docs[section] as SyncDoc;
          const expected: SectionValues = { items: {}, registers: {} };
          for (const id of Object.keys(doc.items)) {
            const { t: _t, ...fields } = doc.items[id] as SyncItem;
            if (representable(section, id, ids, fields)) (expected.items as Record<string, unknown>)[id] = filledIn(section, id, fields, now, ids);
          }
          for (const name of Object.keys(doc.registers)) (expected.registers as Record<string, unknown>)[name] = doc.registers[name]?.value;
          expect(sectionValues(now, section, ids, doc)).toEqual(expected);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("is idempotent, and sends back no more than the household's live entries", () => {
    fc.assert(
      fc.property(profileArb, otherArb, fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }), (p, q, gone) => {
        for (const section of SECTIONS) {
          const theirs = docOf(section, sectionValues(q, section, OTHER), 2);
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
    expect(SECTION_LAYOUTS.lineup).toEqual({
      caps: [
        { kind: 'e', max: 2000 },
        { kind: 'h', max: 1000 },
      ],
    });
    expect(SECTION_LAYOUTS.settings).toEqual({ caps: [{ kind: 'w', max: 10 }] });
    expect(SECTION_LAYOUTS.parental).toEqual({ caps: [{ kind: 'g', max: 2000 }] });
    expect(SECTION_LAYOUTS.sources).toEqual({ caps: [] });
  });
});
