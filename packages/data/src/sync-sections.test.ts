// Sync's sections out of the profile and back (RELAY step 80d1, ADR-018 §A, §E and §F):
// `fav`, `watch` and `recent` in household ids, pending items both ways, what a TV keeps to
// itself, and the merge (`@lablo/core/sync-merge`) run on real section values.

import type { CatalogItem } from '@lablo/core';
import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';
import { mergeSection } from '@lablo/core/sync-merge';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_CHANNEL_EDITS } from './channel-edits';
import { MAX_LIST_ITEMS } from './favourite-lists';
import { MAX_FOLLOWS } from './follows';
import { MAX_GROUP_LOCKS } from './parental';
import type { LastChannel, ProfileDoc } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, MAX_WATCHED } from './profile';
import type { SectionName, SectionValues, SyncIds } from './sync-sections';
import { SECTION_LAYOUTS, applySection, householdGuide, householdKey, localGuide, localKey, representable, sectionValues } from './sync-sections';
import { GA, GB, GC, IDS, LA, LB, LC, LV2, LV2B, LV3, LV9, MAKKAH, OTHER, OTHER_VIEWERS, SA, SB, SC, SECTIONS, VIEWER_IDS, channel, docOf, edit, fav, item, otherArb, otherViewersArb, profile, profileArb, sent, viewersArb, withViewers } from './sync-test-support';
import type { ViewerData } from './viewers';
import { VIEWER_CAPS } from './viewers';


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

describe('watch: what was watched (step 92c)', () => {
  const start = profile({
    watched: [
      { key: 'x:s1:series:4', kind: 'series', updated: 30 },
      { key: 'x:s3:movie:2', kind: 'movie', updated: 25 },
      { key: 'm:s2:h1:0', kind: 'movie', updated: 20 },
    ],
  });

  it('sends each entry in household ids with its kind and time', () => {
    expect(sectionValues(start, 'watch', IDS)).toEqual({
      items: {
        [`w:x:${SA}:series:4`]: { kind: 'series', updated: 30 },
        [`w:m:${SB}:h1:0`]: { kind: 'movie', updated: 20 },
      },
      registers: {},
    });
    expect(representable('watch', `w:x:${SA}:movie:1`, IDS)).toBe(true);
    expect(representable('watch', 'w:x:SourceC:movie:1', IDS)).toBe(false);
  });

  it("gives back the same profile from its own values, keeping what this TV can't send in its place by time", () => {
    expect(applySection(start, 'watch', docOf('watch', sectionValues(start, 'watch', IDS)), IDS).profile).toEqual(start);
    const emptied = applySection(start, 'watch', docOf('watch', { items: {}, registers: {} }), IDS).profile;
    expect(emptied.watched).toEqual([{ key: 'x:s3:movie:2', kind: 'movie', updated: 25 }]);
    // With nothing left, no field.
    const sendable = profile({ watched: [{ key: 'x:s1:movie:1', kind: 'movie', updated: 1 }] });
    expect('watched' in applySection(sendable, 'watch', docOf('watch', { items: {}, registers: {} }), IDS).profile).toBe(false);
  });

  it("takes the household's entries newest first, skipping tombstones, other sources and fields this version doesn't keep", () => {
    const doc = docOf('watch', {
      items: {
        [`w:x:${SB}:movie:7`]: { kind: 'movie', updated: 22 },
        [`w:x:${SA}:series:8`]: { kind: 'series', updated: 40 },
        [`w:x:${SA}:movie:9`]: { kind: 'live', updated: 41 },
        [`w:x:${SA}:movie:10`]: { kind: 'movie' },
        'w:x:SourceC:movie:1': { kind: 'movie', updated: 50 },
      },
      registers: {},
    });
    const withGone: SyncDoc = { ...doc, items: { ...doc.items, [`w:x:${SA}:series:11`]: { t: 2, gone: true } } };
    expect(applySection(start, 'watch', withGone, IDS).profile.watched).toEqual([
      { key: 'x:s1:series:8', kind: 'series', updated: 40 },
      { key: 'x:s3:movie:2', kind: 'movie', updated: 25 },
      { key: 'x:s2:movie:7', kind: 'movie', updated: 22 },
    ]);
    // On an equal time, by key.
    const tie = docOf('watch', { items: { [`w:x:${SB}:movie:7`]: { kind: 'movie', updated: 25 } }, registers: {} });
    expect(applySection(start, 'watch', tie, IDS).profile.watched!.map((w) => w.key)).toEqual(['x:s2:movie:7', 'x:s3:movie:2']);
  });

  it(`keeps the ${MAX_WATCHED} played last, and a viewer's ${VIEWER_CAPS.watched}`, () => {
    const items: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < MAX_WATCHED + 3; i += 1) items[`w:x:${SA}:movie:${i}`] = { kind: 'movie', updated: i };
    for (let i = 0; i < VIEWER_CAPS.watched + 3; i += 1) items[`w:v2/x:${SA}:series:${i}`] = { kind: 'series', updated: i };
    const blank: ViewerData = { favourites: [], progress: {}, shows: {}, channels: [] };
    const out = applySection(withViewers(profile(), ['v2', blank], ['v3', blank]), 'watch', docOf('watch', { items, registers: {} }), VIEWER_IDS).profile;
    expect(out.watched).toHaveLength(MAX_WATCHED);
    expect(out.watched![0]).toEqual({ key: `x:s1:movie:${MAX_WATCHED + 2}`, kind: 'movie', updated: MAX_WATCHED + 2 });
    expect(out.watched![MAX_WATCHED - 1]!.key).toBe('x:s1:movie:3');
    const v2 = out.viewers[1]!.data!.watched!;
    expect(v2).toHaveLength(VIEWER_CAPS.watched);
    expect(v2[0]).toEqual({ key: `x:s1:series:${VIEWER_CAPS.watched + 2}`, kind: 'series', updated: VIEWER_CAPS.watched + 2 });
    expect('watched' in out.viewers[2]!.data!).toBe(false);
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

  it("gives back the same profile from its own values, a list that isn't mapped included (step 80e1a)", () => {
    const out = applySection(start, 'recent', docOf('recent', sectionValues(start, 'recent', IDS)), IDS).profile;
    expect(out.channels).toStrictEqual(start.channels);
  });

  it("keeps this TV's unmapped list only for the same play, and never a mapped list the household's entry lacks", () => {
    const values = sectionValues(start, 'recent', IDS).items;
    const third = values[`c:x:${SB}:live:3`] as Record<string, unknown>;
    const first = values[`c:x:${SA}:live:1`] as Record<string, unknown>;
    const { list: _mapped, ...firstBare } = first;
    const doc = docOf('recent', { items: { [`c:x:${SB}:live:3`]: { ...third, started: 11 }, [`c:x:${SA}:live:1`]: firstBare }, registers: {} });
    const out = applySection(start, 'recent', doc, IDS).profile;
    const { list: _l1, ...one } = start.channels[0] as LastChannel;
    const { list: _l9, ...three } = start.channels[2] as LastChannel;
    expect(out.channels).toEqual([one, start.channels[1], { ...three, started: 11 }]);
    // The household's entry naming a list wins over this TV's unmapped one.
    const named = docOf('recent', { items: { [`c:x:${SB}:live:3`]: { ...third, list: LA } }, registers: {} });
    expect(applySection(start, 'recent', named, IDS).profile.channels.find((c) => c.item.key === 'x:s2:live:3')?.list).toBe('l1');
    // A channel played from no list gets no `list` key.
    const plain = profile({ channels: [channel('x:s1:live:5', 40)] });
    expect(applySection(plain, 'recent', docOf('recent', sectionValues(plain, 'recent', IDS)), IDS).profile.channels).toStrictEqual(plain.channels);
    // A repeated channel: the play sent is the first (the newest).
    const twice = profile({ channels: [channel('x:s2:live:3', 10, { list: 'l9' }), channel('x:s2:live:3', 5, { list: 'l9' })] });
    expect(applySection(twice, 'recent', docOf('recent', sectionValues(twice, 'recent', IDS)), IDS).profile.channels).toEqual([twice.channels[0]]);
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

  it('sends each group choice in household ids, and the PIN and the two switches as registers', () => {
    expect(sectionValues(start, 'parental', IDS)).toEqual({
      items: { [`g:${SA}:live:Adults`]: { locked: false }, [`g:${SB}:series:A:b`]: { locked: true } },
      registers: { pin: { salt: 'salt1', hash: 'hash1' }, adult: false, adults: true },
    });
    expect(sectionValues(profile(), 'parental', IDS)).toEqual({ items: {}, registers: { pin: null, adult: true, adults: true } });
  });

  it('carries "Ask the PIN for adult profiles" both ways (step 96u)', () => {
    const off = profile({ parental: { adults: false } });
    expect(sectionValues(off, 'parental', IDS).registers).toEqual({ pin: null, adult: true, adults: false });
    const apply = (to: ProfileDoc, registers: Record<string, unknown>): ProfileDoc => applySection(to, 'parental', docOf('parental', { items: {}, registers }), IDS).profile;
    expect(apply(profile(), { adults: false }).parental).toEqual({ adults: false });
    expect('parental' in apply(off, { adults: true })).toBe(false);
    // A household from before it has none: on.
    expect('parental' in apply(off, { pin: null, adult: true })).toBe(false);
    expect(apply(profile(), { pin: { salt: 's', hash: 'h' }, adult: false, adults: 'no' }).parental).toEqual({ salt: 's', hash: 'h', adult: false });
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
      // Viewers 2 to 5's, each apart (step 81g2): viewers.ts' VIEWER_CAPS.
      scoped: [
        { kind: 'f', max: 500 },
        { kind: 'l', max: 10 },
        { kind: 'm', max: 300, perGroup: true },
      ],
    });
    expect(SECTION_LAYOUTS.watch).toEqual({
      caps: [
        { kind: 'p', max: 500 },
        { kind: 's', max: 200 },
        // What was watched (step 92c).
        { kind: 'w', max: 200 },
      ],
      scoped: [
        { kind: 'p', max: 250 },
        { kind: 's', max: 100 },
        { kind: 'w', max: 100 },
      ],
    });
    expect(SECTION_LAYOUTS.recent).toEqual({ caps: [{ kind: 'c', max: 50 }], scoped: [{ kind: 'c', max: 50 }] });
    // Step 81g4: viewers 2 to 5, four at most in the household's document as on each TV.
    expect(SECTION_LAYOUTS.viewers).toEqual({ caps: [{ kind: 'v', max: 4 }] });
    // No scopes where an id may hold `<letters>/` otherwise (settings' followed texts).
    for (const name of ['sources', 'viewers', 'lineup', 'settings', 'parental'] as const) expect(SECTION_LAYOUTS[name].scoped).toBeUndefined();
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

describe('the viewers (step 81a)', () => {
  it("keeps this TV's viewers at the other sections' applies, and their names and kinds at fav's, watch's and recent's (step 81g3 syncs their items)", () => {
    const viewers = [
      { id: 'main', name: 'Main', colour: 3, kind: 'adult' },
      { id: 'v2', name: 'Sara', colour: 2, kind: 'adult', data: { favourites: [fav('x:s1:live:7')], progress: {}, shows: {}, channels: [] } },
    ] as ProfileDoc['viewers'];
    const mine = profile({ favourites: [fav('x:s1:live:1')], viewers });
    const theirs = profile({ follows: [{ text: 'Cedar' }], cleanNames: true });
    for (const section of SECTIONS) {
      const out = applySection(mine, section, docOf(section, sectionValues(theirs, section, IDS)), IDS).profile;
      // The household has none of v2's favourites (nor the main viewer's): they go, as the main viewer's do.
      if (section === 'fav') expect(out.viewers).toEqual([viewers?.[0], { ...viewers?.[1], data: { favourites: [], progress: {}, shows: {}, channels: [] } }]);
      // Step 81g4's `viewers` takes the household's: no viewer 2, the main viewer unnamed.
      else if (section === 'viewers') expect(out.viewers).toEqual([{ id: 'main', name: null, colour: 0, kind: 'adult' }]);
      else expect(out.viewers).toBe(viewers);
    }
    // The apply took the other TV's: its follows and clean names.
    expect(applySection(mine, 'settings', docOf('settings', sectionValues(theirs, 'settings', IDS)), IDS).profile.follows).toEqual([{ text: 'Cedar' }]);
    expect(applySection(mine, 'lineup', docOf('lineup', sectionValues(theirs, 'lineup', IDS)), IDS).profile.cleanNames).toBe(true);
  });
});
describe('viewers 2 to 5 (step 81g3)', () => {
  const VIDS = ['v2', 'v3'];
  const v2: ViewerData = {
    favourites: [fav('x:s1:live:7'), fav('x:s3:live:8')],
    favouriteLists: [{ id: 'l1', name: 'Sara', keys: ['x:s1:live:7', 'x:s3:live:8'] }],
    progress: { 'x:s1:movie:2': { positionMs: 5, lengthMs: 9, updated: 40 } },
    shows: { 'x:s1:series:1': { episode: 'x:s1:episode:2', watched: false, updated: 41 } },
    channels: [channel('x:s2:live:3', 60, { list: 'l1' })],
    watched: [{ key: 'x:s1:series:1', kind: 'series', updated: 42 }],
    prefs: { audioLang: 'fr', captionColor: 'yellow' },
  };
  const v3: ViewerData = { favourites: [fav('x:s2:live:4')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s2:live:4'] }], progress: {}, shows: {}, channels: [] };
  const main = profile({ favourites: [fav('x:s1:live:1')], favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1'] }] });
  const mine = withViewers(main, ['v2', v2], ['v3', v3]);
  const VIEWER_SECTIONS: SectionName[] = ['fav', 'watch', 'recent'];
  const blank = (prefs?: ViewerData['prefs']): ViewerData => (prefs === undefined ? { favourites: [], progress: {}, shows: {}, channels: [] } : { favourites: [], progress: {}, shows: {}, channels: [], prefs });

  it("reads a viewer's lists' order from its own gids only (step 81g4's mutation)", () => {
    const two = withViewers(main, ['v2', { ...v2, favouriteLists: [...(v2.favouriteLists ?? []), { id: 'l2', name: 'Two', keys: [] }] }], ['v3', v3]);
    const ids: SyncIds = { ...VIEWER_IDS, lists: { ...VIEWER_IDS.lists, 'v2/l2': LV2B } };
    const values = sectionValues(two, 'fav', ids);
    expect(values.registers['lists:v2/']).toEqual([`v2/${LV2}`, `v2/${LV2B}`]);
    // Another scope's gid whose rest is v2's LV2 names nothing of v2's: only LV2B is placed.
    const doc = docOf('fav', { items: values.items, registers: { ...values.registers, 'lists:v2/': [`x9/${LV2}`, `v2/${LV2B}`] } });
    expect(applySection(two, 'fav', doc, ids).profile.viewers?.[1]?.data?.favouriteLists?.map((l) => l.id)).toEqual(['l2', 'l1']);
  });

  it("sends each viewer's items and lists in its scope, beside the main viewer's as they were", () => {
    const favs = sectionValues(mine, 'fav', VIEWER_IDS);
    expect(favs.items).toEqual({
      ...sectionValues(main, 'fav', IDS).items,
      [`f:v2/x:${SA}:live:7`]: { kind: 'live', normName: 'name x:s1:live:7', added: 100 },
      [`l:v2/${LV2}`]: {},
      [`m:v2/${LV2}:x:${SA}:live:7`]: {},
      [`f:v3/x:${SB}:live:4`]: { kind: 'live', normName: 'name x:s2:live:4', added: 100 },
      [`l:v3/${LV3}`]: {},
      [`m:v3/${LV3}:x:${SB}:live:4`]: {},
    });
    expect(favs.registers).toEqual({
      [`ln:${LA}`]: null,
      [`lo:${LA}`]: [`x:${SA}:live:1`],
      lists: [LA],
      [`ln:v2/${LV2}`]: 'Sara',
      [`lo:v2/${LV2}`]: [`x:${SA}:live:7`],
      'lists:v2/': [`v2/${LV2}`],
      [`ln:v3/${LV3}`]: null,
      [`lo:v3/${LV3}`]: [`x:${SB}:live:4`],
      'lists:v3/': [`v3/${LV3}`],
    });
    expect(sectionValues(mine, 'watch', VIEWER_IDS)).toEqual({
      items: {
        [`p:v2/x:${SA}:movie:2`]: { positionMs: 5, lengthMs: 9, updated: 40 },
        [`s:v2/x:${SA}:series:1`]: { episode: `x:${SA}:episode:2`, watched: false, updated: 41 },
        [`w:v2/x:${SA}:series:1`]: { kind: 'series', updated: 42 },
      },
      registers: {},
    });
    expect(sectionValues(mine, 'recent', VIEWER_IDS)).toEqual({ items: { [`c:v2/x:${SB}:live:3`]: { number: 7, category: { src: SB, name: 'News' }, index: 3, started: 60, list: LV2 } }, registers: {} });
    // The other sections have none of them.
    for (const section of ['sources', 'lineup', 'settings', 'parental'] as const) expect(sectionValues(mine, section, VIEWER_IDS)).toEqual(sectionValues(main, section, IDS));
  });

  it('never sends player choices, and a viewer with nothing of its own sends no item', () => {
    for (const section of VIEWER_SECTIONS) {
      const text = JSON.stringify(sectionValues(mine, section, VIEWER_IDS));
      for (const word of ['prefs', 'audioLang', 'captionColor', 'yellow']) expect(text).not.toContain(word);
    }
    const empty = withViewers(main, ['v2', blank({ audioLang: 'fr' })], ['v3', blank()]);
    for (const section of VIEWER_SECTIONS) expect(sectionValues(empty, section, VIEWER_IDS).items).toEqual(sectionValues(main, section, IDS).items);
  });

  it("gives back the same profile from its own values, each viewer's list ids its own", () => {
    for (const section of SECTIONS) {
      const out = applySection(mine, section, docOf(section, sectionValues(mine, section, VIEWER_IDS)), VIEWER_IDS, { itemOf: item });
      expect(out.profile).toEqual(mine);
      // (`sources` prunes the ids to the sources the profile has.)
      if (VIEWER_SECTIONS.includes(section)) expect(out.ids).toBe(VIEWER_IDS);
    }
  });

  it("brings each viewer's items to a TV that has the viewers but none of their data, keeping that TV's player choices", () => {
    let now = withViewers(main, ['v2', blank({ subtitleSize: 'large' })], ['v3', blank()]);
    let ids = IDS;
    for (const section of VIEWER_SECTIONS) {
      const applied = applySection(now, section, docOf(section, sectionValues(mine, section, VIEWER_IDS)), ids, { itemOf: item });
      now = applied.profile;
      ids = applied.ids;
    }
    // v2's and v3's lists came in under their lids, each keyed in its viewer's scope.
    expect(ids).toEqual({ ...IDS, lists: { ...IDS.lists, [`v2/${LV2}`]: LV2, [`v3/${LV3}`]: LV3 } });
    expect(now.viewers?.[1]?.data).toEqual({
      favourites: [fav('x:s1:live:7')],
      favouriteLists: [{ id: LV2, name: 'Sara', keys: ['x:s1:live:7'] }],
      progress: v2.progress,
      shows: v2.shows,
      channels: [channel('x:s2:live:3', 60, { list: LV2 })],
      watched: v2.watched,
      prefs: { subtitleSize: 'large' },
    });
    expect(now.viewers?.[2]).toEqual({ id: 'v3', name: null, colour: 1, kind: 'kids', kids: { lists: ['l1'], groups: [] }, data: { ...v3, favouriteLists: [{ id: LV3, name: null, keys: ['x:s2:live:4'] }] } });
    expect(now.viewers?.[0]).toEqual(mine.viewers?.[0]);
    expect(now.favourites).toEqual(main.favourites);
    expect(now.favouriteLists).toEqual(main.favouriteLists);
    // And it sends back what came.
    for (const section of VIEWER_SECTIONS) expect(sectionValues(now, section, ids)).toEqual(sectionValues(mine, section, VIEWER_IDS));
  });

  it("keeps viewers' lists of one local id apart: a rename of v2's l1 is v2's alone", () => {
    const values = sectionValues(mine, 'fav', VIEWER_IDS);
    const out = applySection(mine, 'fav', docOf('fav', { items: values.items, registers: { ...values.registers, [`ln:v2/${LV2}`]: 'Films' } }), VIEWER_IDS).profile;
    expect(out.favouriteLists).toEqual(main.favouriteLists);
    expect(out.viewers?.[1]?.data?.favouriteLists).toEqual([{ id: 'l1', name: 'Films', keys: ['x:s1:live:7', 'x:s3:live:8'] }]);
    expect(out.viewers?.[2]).toBe(mine.viewers?.[2]);
    // A list of v2's gone takes only v2's: its favourites go, the main viewer's and v3's l1 stay.
    const items = { ...values.items };
    delete items[`l:v2/${LV2}`];
    const gone = applySection(mine, 'fav', docOf('fav', { items, registers: values.registers }), VIEWER_IDS).profile;
    expect(gone.viewers?.[1]?.data).toEqual({ ...v2, favourites: [], favouriteLists: undefined });
    expect(gone.favouriteLists).toEqual(main.favouriteLists);
    expect(gone.viewers?.[2]).toBe(mine.viewers?.[2]);
  });

  it("leaves a viewer this TV lacks pending: its items neither applied nor held, and the main viewer's lists never take its", () => {
    const values = sectionValues(mine, 'fav', VIEWER_IDS);
    const items = { ...values.items, [`f:v9/x:${SA}:live:5`]: { kind: 'live', normName: 'five', added: 1 }, [`l:v9/${LV9}`]: {}, [`m:v9/${LV9}:x:${SA}:live:5`]: {} };
    const registers = { ...values.registers, [`ln:v9/${LV9}`]: null, [`lo:v9/${LV9}`]: [`x:${SA}:live:5`], 'lists:v9/': [`v9/${LV9}`] };
    const out = applySection(mine, 'fav', docOf('fav', { items, registers }), VIEWER_IDS);
    expect(out.profile).toEqual(mine);
    expect(out.ids).toBe(VIEWER_IDS);
    // Nor on a TV without viewers.
    expect(applySection(main, 'fav', docOf('fav', { items, registers }), IDS).profile).toEqual(main);

    expect(representable('fav', `f:v9/x:${SA}:live:5`, VIEWER_IDS, undefined, VIDS)).toBe(false);
    expect(representable('fav', `f:v9/x:${SA}:live:5`, VIEWER_IDS, undefined, ['v9'])).toBe(true);
    expect(representable('fav', `l:v9/${LV9}`, VIEWER_IDS, undefined, ['v9'])).toBe(false);
    expect(representable('fav', `l:v2/${LV2}`, VIEWER_IDS, undefined, VIDS)).toBe(true);
    expect(representable('fav', `l:v2/${LV2}`, IDS, undefined, VIDS)).toBe(false);
    expect(representable('fav', `l:v3/${LV2}`, VIEWER_IDS, undefined, VIDS)).toBe(false);
    expect(representable('fav', `l:${LV2}`, VIEWER_IDS, undefined, VIDS)).toBe(true);
    expect(representable('fav', `m:v2/${LV2}:x:${SA}:live:1`, VIEWER_IDS, undefined, VIDS)).toBe(true);
    expect(representable('fav', `m:v2/${LV2}:x:${SC}:live:1`, VIEWER_IDS, undefined, VIDS)).toBe(false);
    expect(representable('watch', `p:v2/x:${SA}:movie:1`, VIEWER_IDS, undefined, VIDS)).toBe(true);
    expect(representable('watch', `s:v3/x:${SA}:series:1`, VIEWER_IDS, { episode: `x:${SC}:episode:1` }, VIDS)).toBe(false);
    expect(representable('recent', `c:v3/x:${SB}:live:1`, VIEWER_IDS, undefined, VIDS)).toBe(true);
    // Without this TV's viewers, a viewer's item is never held.
    expect(representable('recent', `c:v3/x:${SB}:live:1`, VIEWER_IDS)).toBe(false);
    // The sections without viewers read no scope.
    expect(representable('settings', 'w:ab/cd', VIEWER_IDS)).toBe(true);
  });

  it("keeps each viewer within VIEWER_CAPS, and the main viewer within the profile's", () => {
    const progress: SectionValues = { items: {}, registers: {} };
    for (let i = 0; i < VIEWER_CAPS.progress + 10; i += 1) {
      (progress.items as Record<string, unknown>)[`p:v2/x:${SA}:movie:${i}`] = { positionMs: 1, lengthMs: 9, updated: i };
      (progress.items as Record<string, unknown>)[`p:x:${SA}:movie:${i}`] = { positionMs: 1, lengthMs: 9, updated: i };
    }
    const watched = applySection(mine, 'watch', docOf('watch', progress), VIEWER_IDS).profile;
    const kept = watched.viewers?.[1]?.data?.progress ?? {};
    expect(Object.keys(kept)).toHaveLength(VIEWER_CAPS.progress);
    expect(kept['x:s1:movie:9']).toBeUndefined();
    expect(kept[`x:s1:movie:${VIEWER_CAPS.progress + 9}`]).toBeDefined();
    expect(Object.keys(watched.progress)).toHaveLength(VIEWER_CAPS.progress + 10);

    const lists: SectionValues = { items: {}, registers: { 'lists:v2/': [] } };
    for (let i = 0; i < VIEWER_CAPS.lists + 2; i += 1) {
      (lists.items as Record<string, unknown>)[`l:v2/List${i}`] = {};
      (lists.registers as Record<string, unknown>)[`ln:v2/List${i}`] = `List ${i}`;
      ((lists.registers as Record<string, unknown>)['lists:v2/'] as string[]).push(`v2/List${i}`);
    }
    const listed = applySection(mine, 'fav', docOf('fav', lists), VIEWER_IDS).profile;
    expect(listed.viewers?.[1]?.data?.favouriteLists?.map((l) => l.id)).toEqual(Array.from({ length: VIEWER_CAPS.lists }, (_, i) => `List${i}`));
  });

  it('gives back the same profile from its own values (property)', () => {
    fc.assert(
      fc.property(viewersArb, (p) => {
        for (const section of SECTIONS) {
          const out = applySection(p, section, docOf(section, sectionValues(p, section, VIEWER_IDS)), VIEWER_IDS, { itemOf: item });
          expect(out.profile).toEqual(p);
          if (VIEWER_SECTIONS.includes(section)) expect(out.ids).toBe(VIEWER_IDS);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("reads after an apply as the household's document wherever this TV can hold it, a viewer it lacks left out (property)", () => {
    fc.assert(
      fc.property(viewersArb, otherViewersArb, (p, q) => {
        let now = p;
        let ids = VIEWER_IDS;
        const docs: Record<string, SyncDoc> = {};
        for (const section of VIEWER_SECTIONS) {
          const doc = docOf(section, sectionValues(q, section, OTHER_VIEWERS), 2);
          docs[section] = doc;
          const applied = applySection(now, section, doc, ids, { itemOf: item });
          now = applied.profile;
          ids = applied.ids;
        }
        for (const section of VIEWER_SECTIONS) {
          const doc = docs[section] as SyncDoc;
          const expected: SectionValues = { items: {}, registers: {} };
          for (const id of Object.keys(doc.items)) {
            const { t: _t, ...fields } = doc.items[id] as SyncItem;
            if (representable(section, id, ids, fields, VIDS)) (expected.items as Record<string, unknown>)[id] = fields;
          }
          for (const name of Object.keys(doc.registers)) if (name.indexOf('v9/') === -1) (expected.registers as Record<string, unknown>)[name] = doc.registers[name]?.value;
          const got = sectionValues(now, section, ids, doc);
          // An order at its default that the household never set (v3's, which the other TV lacks) reads as unset.
          const registers: Record<string, unknown> = {};
          for (const name of Object.keys(got.registers)) if (name in doc.registers || JSON.stringify(got.registers[name]) !== '[]') registers[name] = got.registers[name];
          expect({ items: got.items, registers }).toEqual(expected);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("is idempotent with viewers, and sends back no more than the household's live entries (property)", () => {
    fc.assert(
      fc.property(viewersArb, otherViewersArb, fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }), (p, q, gone) => {
        for (const section of SECTIONS) {
          const theirs = docOf(section, sectionValues(q, section, OTHER_VIEWERS), 2);
          const items: Record<string, SyncItem> = {};
          Object.keys(theirs.items).forEach((id, i) => {
            items[id] = gone[i % 40] === true ? { t: 3, gone: true } : (theirs.items[id] as SyncItem);
          });
          const doc = { ...theirs, items };
          const once = applySection(p, section, doc, VIEWER_IDS, { itemOf: item });
          const twice = applySection(once.profile, section, doc, once.ids, { itemOf: item });
          expect(twice.profile).toEqual(once.profile);
          expect(twice.ids).toEqual(once.ids);
          const back = sectionValues(once.profile, section, once.ids);
          for (const id of Object.keys(back.items)) expect(doc.items[id]?.gone).toBeUndefined();
          for (const id of Object.keys(back.items)) expect(doc.items[id]).toBeDefined();
        }
      }),
      { numRuns: 200 },
    );
  });
});
