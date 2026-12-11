// Sync's state on the TV (RELAY step 80d3a, ADR-018 §G): the records and their validators, the
// merge's `local` from kv alone, a first sync's document, and the stamps every profile write
// leaves (a change after the entry it replaces, a removal as a tombstone only where the base has
// the item and this TV can hold it, a removed source's items in every section).

import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';
import { canonicalJson } from '@lablo/core/sync-merge';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ProfileDoc, StoredSource } from './profile';
import { emptyProfile } from './profile';
import { removeSourceFromProfile } from './source-removal';
import type { SectionName, SectionValues, SyncIds } from './sync-sections';
import { householdKey, representable, sectionValues } from './sync-sections';
import type { SectionState, SectionStates } from './sync-state';
import { NO_CHANGES, SYNC_IDS_KEY, firstSyncDoc, idsIn, localDoc, sectionStateOf, stampSections, syncDocOf, syncIdsRecordOf, syncSectionKey, touchedSections, withoutNewTombstones } from './sync-state';
import { GA, IDS, LA, LB, LC, LV2, LV3, LV9, SA, SB, SC, SECTIONS, VIEWER_IDS, channel, docOf, edit, fav, profile, profileArb, viewersArb, withViewers } from './sync-test-support';
import type { ViewerData } from './viewers';

const NOW = 1000;
const K1 = 'x:s1:live:1';
const K2 = 'x:s1:live:2';
const K3 = 'x:s2:live:3';
const hk = (key: string): string => householdKey(key, IDS) as string;
const S1: StoredSource = { id: 's1', type: 'xtream', name: 'Cedar', account: { base: 'http://panel.test:8080', username: 'u1', password: 'p1' }, added: 1 };
const S2: StoredSource = { id: 's2', type: 'm3u', name: 'Falcon', url: 'http://p.test/a.m3u', added: 1 };

function fieldsOf(item: SyncItem): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of Object.keys(item)) if (field !== 't' && field !== 'gone') out[field] = item[field];
  return out;
}

/** A section's state whose base is `p`'s values, every entry stamped `t`, and no changes. */
function stateOf(section: SectionName, p: ProfileDoc, t = 1): SectionState {
  return { base: docOf(section, sectionValues(p, section, IDS), t), changes: NO_CHANGES };
}

/** Every section's state from `p`. */
function statesOf(p: ProfileDoc, t = 1): SectionStates {
  const out: { [S in SectionName]?: SectionState } = {};
  for (const section of SECTIONS) out[section] = stateOf(section, p, t);
  return out;
}

function stampOne(section: SectionName, state: SectionState, after: ProfileDoc, now = NOW): SectionState {
  return stampSections({ [section]: state }, after, IDS, now)[section] as SectionState;
}

function withBaseItem(state: SectionState, id: string, item: SyncItem): SectionState {
  const base = state.base as SyncDoc;
  return { ...state, base: { ...base, items: { ...base.items, [id]: item } } };
}

describe('records', () => {
  const good = docOf('fav', sectionValues(profile({ favourites: [fav(K1)] }), 'fav', IDS));

  it('keeps each section under its own kv key, and the ids and clock under one', () => {
    expect(syncSectionKey('fav')).toBe('sync.fav');
    expect(syncSectionKey('sources')).toBe('sync.sources');
    expect(SYNC_IDS_KEY).toBe('sync.ids');
  });

  it('reads a document of the section asked for, tombstones included', () => {
    expect(syncDocOf(good, 'fav')).toBe(good);
    const gone = { ...good, items: { 'f:a': { t: 3, gone: true } } };
    expect(syncDocOf(gone, 'fav')).toBe(gone);
  });

  it("reads anything else as no document", () => {
    expect(syncDocOf(good, 'watch')).toBeNull();
    expect(syncDocOf(null, 'fav')).toBeNull();
    expect(syncDocOf([good], 'fav')).toBeNull();
    expect(syncDocOf({ ...good, v: '1' }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, rev: -1 }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, rev: 1.5 }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, pruned: NaN }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, items: [] }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, items: { 'f:a': { t: '1' } } }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, items: { 'f:a': { t: 1, gone: false } } }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, items: { 'f:a': 1 } }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, registers: { lists: { t: 1 } } }, 'fav')).toBeNull();
    expect(syncDocOf({ ...good, registers: { lists: { t: Infinity, value: [] } } }, 'fav')).toBeNull();
  });

  it('reads a section state with no base yet, or with one', () => {
    const none = { base: null, changes: NO_CHANGES };
    expect(sectionStateOf(none, 'fav')).toBe(none);
    const some = { base: good, changes: { items: { 'f:a': { t: 2, gone: true } }, registers: { lists: { t: 2, value: [] } } } };
    expect(sectionStateOf(some, 'fav')).toBe(some);
  });

  it('reads a malformed state as none, so the next sync is a first sync', () => {
    expect(sectionStateOf(null, 'fav')).toBeNull();
    expect(sectionStateOf({ changes: NO_CHANGES }, 'fav')).toBeNull();
    expect(sectionStateOf({ base: { ...good, rev: -2 }, changes: NO_CHANGES }, 'fav')).toBeNull();
    expect(sectionStateOf({ base: good, changes: NO_CHANGES }, 'watch')).toBeNull();
    expect(sectionStateOf({ base: good }, 'fav')).toBeNull();
    expect(sectionStateOf({ base: good, changes: { items: { 'f:a': { gone: true } }, registers: {} } }, 'fav')).toBeNull();
    expect(sectionStateOf({ base: good, changes: { items: {}, registers: { lists: [] } } }, 'fav')).toBeNull();
  });

  it('reads the ids and the clock, or none', () => {
    const record = { ids: IDS, offset: -5 };
    expect(syncIdsRecordOf(record)).toBe(record);
    expect(syncIdsRecordOf({ ids: IDS })).toBeNull();
    expect(syncIdsRecordOf({ ids: IDS, offset: Infinity })).toBeNull();
    expect(syncIdsRecordOf({ ids: { sources: {}, lists: {} }, offset: 0 })).toBeNull();
    expect(syncIdsRecordOf({ ids: { sources: { s1: 5 }, lists: {}, guides: {} }, offset: 0 })).toBeNull();
    expect(syncIdsRecordOf({ ids: { sources: {}, lists: {}, guides: { g1: null } }, offset: 0 })).toBeNull();
    expect(syncIdsRecordOf('ids')).toBeNull();
  });
});

describe('localDoc', () => {
  it("puts this TV's changes over the base, and leaves the base as it was", () => {
    const base: SyncDoc = {
      v: 1,
      section: 'settings',
      rev: 4,
      pruned: 2,
      items: { 'w:a': { t: 1, text: 'a' }, 'w:b': { t: 1, text: 'b' } },
      registers: { prayerOff: { t: 1, value: false }, hijri: { t: 1, value: { show: false } } },
    };
    const changes = {
      items: { 'w:a': { t: 5, text: 'A' }, 'w:b': { t: 5, gone: true as const }, 'w:c': { t: 5, text: 'c' } },
      registers: { prayerOff: { t: 5, value: true } },
    };
    expect(localDoc(base, changes)).toEqual({
      v: 1,
      section: 'settings',
      rev: 4,
      pruned: 2,
      items: { 'w:a': { t: 5, text: 'A' }, 'w:b': { t: 5, gone: true }, 'w:c': { t: 5, text: 'c' } },
      registers: { prayerOff: { t: 5, value: true }, hijri: { t: 1, value: { show: false } } },
    });
    expect(base.items['w:a']).toEqual({ t: 1, text: 'a' });
    expect(base.registers.prayerOff).toEqual({ t: 1, value: false });
  });
});

describe('firstSyncDoc', () => {
  it("stamps each item with the profile's own time (added, updated, started), else 0", () => {
    const p = profile({
      sources: [S1],
      favourites: [fav(K1, { added: 40 })],
      progress: { [K2]: { positionMs: 5, lengthMs: 9, updated: 70 } },
      channels: [channel(K3, 90)],
      follows: [{ text: 'Lumen' }],
      channelEdits: [edit(K1, { hidden: true, added: 30 })],
    });
    const t = (section: SectionName, id: string): number | undefined => firstSyncDoc(section, sectionValues(p, section, IDS)).items[id]?.t;
    expect(t('fav', 'f:' + hk(K1))).toBe(40);
    expect(t('watch', 'p:' + hk(K2))).toBe(70);
    expect(t('recent', 'c:' + hk(K3))).toBe(90);
    expect(t('lineup', 'e:' + hk(K1))).toBe(30);
    expect(t('settings', 'w:lumen')).toBe(0);
    expect(t('sources', 's:' + SA)).toBe(0);
    const doc = firstSyncDoc('fav', sectionValues(p, 'fav', IDS));
    expect(doc).toEqual({ v: 1, section: 'fav', rev: 0, pruned: 0, items: { ['f:' + hk(K1)]: { ...sectionValues(p, 'fav', IDS).items['f:' + hk(K1)], t: 40 } }, registers: {} });
  });

  it('leaves out every register at its default, and stamps the others 0', () => {
    const doc = (section: SectionName, p: ProfileDoc): SyncDoc => firstSyncDoc(section, sectionValues(p, section, IDS));
    for (const section of SECTIONS) expect(doc(section, emptyProfile()).registers).toEqual({});
    expect(doc('settings', profile({ prayerOff: true })).registers).toEqual({ prayerOff: { t: 0, value: true } });
    expect(doc('lineup', profile({ cleanNames: true })).registers).toEqual({ cleanNames: { t: 0, value: true } });
    expect(doc('parental', profile({ parental: { adult: false } })).registers).toEqual({ adult: { t: 0, value: false } });
    const lists = doc('fav', profile({ favourites: [fav(K1)], favouriteLists: [{ id: 'l1', name: 'Kids', keys: [K1] }] }));
    expect(lists.registers).toEqual({ ['ln:' + LA]: { t: 0, value: 'Kids' }, ['lo:' + LA]: { t: 0, value: [hk(K1)] }, lists: { t: 0, value: [LA] } });
    expect(lists.items['l:' + LA]).toEqual({ t: 0 });
  });
});

describe('stampSections', () => {
  const before = profile({ favourites: [fav(K1), fav(K2)] });

  it('leaves a section with no state, or no base yet (the first sync stamps), as it is', () => {
    const none: SectionState = { base: null, changes: NO_CHANGES };
    const out = stampSections({ fav: none }, profile({ favourites: [fav(K3)] }), IDS, NOW);
    expect(out.fav).toBe(none);
    expect(Object.keys(out)).toEqual(['fav']);
  });

  it('gives back the same state when the write changed nothing in the section', () => {
    const states = statesOf(before);
    const out = stampSections(states, before, IDS, NOW);
    for (const section of SECTIONS) expect(out[section]).toBe(states[section]);
  });

  it('stamps an added item now, and an edit after the entry it replaces', () => {
    const after = profile({ favourites: [fav(K1, { normName: 'other' }), fav(K2), fav(K3)] });
    expect(stampOne('fav', stateOf('fav', before), after).changes.items).toEqual({
      ['f:' + hk(K1)]: { kind: 'live', normName: 'other', added: 100, t: NOW },
      ['f:' + hk(K3)]: { kind: 'live', normName: 'name ' + K3, added: 100, t: NOW },
    });
    // The base stamped ahead of this TV's clock: the edit is still after it; a new item is now.
    const ahead = stampOne('fav', stateOf('fav', before, 5000), after).changes.items;
    expect(ahead['f:' + hk(K1)]?.t).toBe(5001);
    expect(ahead['f:' + hk(K3)]?.t).toBe(NOW);
  });

  it('stamps a second edit after the first, even within one ms', () => {
    const once = stampOne('fav', stateOf('fav', before), profile({ favourites: [fav(K1, { normName: 'one' }), fav(K2)] }));
    const twice = stampOne('fav', once, profile({ favourites: [fav(K1, { normName: 'two' }), fav(K2)] }));
    expect(twice.changes.items['f:' + hk(K1)]).toEqual({ kind: 'live', normName: 'two', added: 100, t: NOW + 1 });
  });

  it('records a removal as a tombstone after the entry it replaces, and only once', () => {
    const after = profile({ favourites: [fav(K1)] });
    const removed = stampOne('fav', stateOf('fav', before), after);
    expect(removed.changes.items).toEqual({ ['f:' + hk(K2)]: { t: NOW, gone: true } });
    expect(stampOne('fav', removed, after, NOW + 50)).toBe(removed);
    expect(stampOne('fav', stateOf('fav', before, 5000), after).changes.items['f:' + hk(K2)]).toEqual({ t: 5001, gone: true });
  });

  it('drops the change of an item back at the base, a tombstone included', () => {
    const edited = stampOne('fav', stateOf('fav', before), profile({ favourites: [fav(K1, { normName: 'other' }), fav(K2)] }));
    const back = stampOne('fav', edited, before);
    expect(back.changes.items).toEqual({});
    expect(back.base).toBe(edited.base);
    // A hidden group (an item with no fields) shown and hidden again.
    const hidden = profile({ hiddenGroups: [{ src: 's1', name: 'News' }] });
    const shown = stampOne('lineup', stateOf('lineup', hidden), profile());
    expect(shown.changes.items).toEqual({ ['h:' + SA + ':News']: { t: NOW, gone: true } });
    expect(stampOne('lineup', shown, hidden).changes.items).toEqual({});
  });

  it('stamps an item added again after its tombstone, with its new fields', () => {
    const removed = stampOne('fav', stateOf('fav', before), profile({ favourites: [fav(K1)] }));
    const again = stampOne('fav', removed, profile({ favourites: [fav(K1), fav(K2, { added: 300 })] }), NOW + 10);
    expect(again.changes.items['f:' + hk(K2)]).toEqual({ kind: 'live', normName: 'name ' + K2, added: 300, t: NOW + 10 });
  });

  it('leaves no tombstone for an item added and removed between two pushes', () => {
    const added = stampOne('fav', stateOf('fav', before), profile({ favourites: [fav(K1), fav(K2), fav(K3)] }));
    expect(Object.keys(added.changes.items)).toEqual(['f:' + hk(K3)]);
    expect(stampOne('fav', added, before).changes.items).toEqual({});
  });

  it("never tombstones the household's items this TV can't hold (pending here)", () => {
    const state = withBaseItem(stateOf('fav', before), 'f:x:' + SC + ':live:5', { t: 1, kind: 'live', normName: 'n', added: 1 });
    expect(stampOne('fav', state, before)).toBe(state);
    const pins = profile({ epgOverrides: { [K1]: { epgSrc: 'u~g1', channel: 'a' } } });
    const pin = withBaseItem(stateOf('lineup', pins), 'o:' + hk(K3), { t: 1, epgSrc: 'u~' + SC, channel: 'b' });
    expect(stampOne('lineup', pin, pins)).toBe(pin);
  });

  it("never tombstones a recent channel that left (the cap), and drops a change of one", () => {
    const played = profile({ channels: [channel(K1, 5), channel(K2, 4)] });
    const state = stateOf('recent', played);
    expect(stampOne('recent', state, profile({ channels: [channel(K1, 5)] }))).toBe(state);
    const again = stampOne('recent', state, profile({ channels: [channel(K2, 9), channel(K1, 5)] }));
    expect(Object.keys(again.changes.items)).toEqual(['c:' + hk(K2)]);
    expect(stampOne('recent', again, profile({ channels: [channel(K1, 5)] })).changes.items).toEqual({});
  });

  it('stamps a changed register after its entry, and drops a change back at the base', () => {
    const clean = stampOne('lineup', stateOf('lineup', profile()), profile({ cleanNames: true }));
    expect(clean.changes.registers).toEqual({ cleanNames: { t: NOW, value: true } });
    expect(stampOne('lineup', clean, profile()).changes.registers).toEqual({});
    expect(stampOne('lineup', stateOf('lineup', profile(), 5000), profile({ cleanNames: true })).changes.registers).toEqual({ cleanNames: { t: 5001, value: true } });
  });

  it("reads a register the base lacks as its default (the household never set it)", () => {
    const full = stateOf('lineup', profile());
    const registers = { ...(full.base as SyncDoc).registers };
    delete registers.cleanNames;
    const state: SectionState = { ...full, base: { ...(full.base as SyncDoc), registers } };
    expect(stampOne('lineup', state, profile())).toBe(state);
    const on = stampOne('lineup', state, profile({ cleanNames: true }));
    expect(on.changes.registers).toEqual({ cleanNames: { t: NOW, value: true } });
    expect(stampOne('lineup', on, profile()).changes.registers).toEqual({});
  });

  it("drops a new list's changes, its name and order too, when it goes before a push", () => {
    const listed = profile({ favourites: [fav(K1)], favouriteLists: [{ id: 'l1', name: 'Kids', keys: [K1] }] });
    const start = profile({ favourites: [fav(K1)] });
    const added = stampOne('fav', stateOf('fav', start), listed);
    expect(Object.keys(added.changes.items).sort()).toEqual(['l:' + LA, 'm:' + LA + ':' + hk(K1)].sort());
    expect(Object.keys(added.changes.registers).sort()).toEqual(['lists', 'ln:' + LA, 'lo:' + LA]);
    const gone = stampOne('fav', added, start);
    expect(gone.changes).toEqual({ items: {}, registers: {} });
  });

  it("keeps the base's entries this TV can't place in an order register, so it reads as no edit", () => {
    const ordered = profile({ groupOrder: [{ src: 's1', name: 'Kids' }] });
    const full = stateOf('lineup', ordered);
    const base = full.base as SyncDoc;
    const state: SectionState = { ...full, base: { ...base, registers: { ...base.registers, groupOrder: { t: 1, value: [SC + ':News', SA + ':Kids'] } } } };
    expect(stampOne('lineup', state, ordered)).toBe(state);
  });

  describe('a removed source', () => {
    const shows = { 'x:s2:series:1': { episode: 'x:s1:episode:1', watched: false, updated: 5 } };
    const both = profile({ sources: [S1, S2], favourites: [fav(K1), fav(K3)], channels: [channel(K1, 9), channel(K3, 8)], shows });
    const pendingShow = 's:' + hk('x:s1:series:2');

    it('takes its items in every section, recent channels included, and leaves the others', () => {
      const states: SectionStates = { sources: stateOf('sources', both), fav: stateOf('fav', both), recent: stateOf('recent', both) };
      const out = stampSections(states, removeSourceFromProfile(both, 's1') as ProfileDoc, IDS, NOW);
      expect(out.sources?.changes.items).toEqual({ ['s:' + SA]: { t: NOW, gone: true } });
      expect(out.fav?.changes.items).toEqual({ ['f:' + hk(K1)]: { t: NOW, gone: true } });
      expect(out.recent?.changes.items).toEqual({ ['c:' + hk(K1)]: { t: NOW, gone: true } });
    });

    it("leaves what the profile still has, and the household's items this TV couldn't hold", () => {
      // A show of s2 whose episode is of s1 stays in the profile; a show of s1 with an episode of
      // a source this TV lacks was never this TV's to hold.
      const watch = withBaseItem(stateOf('watch', both), pendingShow, { t: 1, episode: 'x:' + SC + ':episode:2', watched: true, updated: 3 });
      const out = stampSections({ sources: stateOf('sources', both), watch }, removeSourceFromProfile(both, 's1') as ProfileDoc, IDS, NOW);
      expect(out.watch).toBe(watch);
    });

    it('takes nothing more in a later write', () => {
      const sources: SectionState = { ...stateOf('sources', both), changes: { items: { ['s:' + SA]: { t: 900, gone: true } }, registers: {} } };
      const recent = stateOf('recent', both);
      const out = stampSections({ sources, recent }, profile({ sources: [S2], favourites: [fav(K3)], channels: [channel(K3, 8)], shows }), IDS, NOW);
      expect(out.sources).toBe(sources);
      expect(out.recent).toBe(recent);
    });
  });
});

describe('idsIn', () => {
  it('keeps the sources, lists and guides the profile has', () => {
    const all = profile({ sources: [S1, S2], favouriteLists: [{ id: 'l1', name: null, keys: [] }, { id: 'l2', name: 'Kids', keys: [] }], guides: [{ id: 'g1', url: 'http://g.test/a.xml' }, { id: 'g2', url: null, origin: 'http://g.test' }] });
    expect(idsIn(IDS, all)).toBe(IDS);
    const some = profile({ sources: [S1], favouriteLists: [{ id: 'l1', name: null, keys: [] }], guides: [{ id: 'g1', url: 'http://g.test/a.xml' }] });
    expect(idsIn(IDS, some)).toEqual({ sources: { s1: SA }, lists: { l1: LA }, guides: { g1: GA } });
    const lists = idsIn(IDS, { ...all, favouriteLists: [{ id: 'l1', name: null, keys: [] }] });
    expect(lists).toEqual({ ...IDS, lists: { l1: LA } });
    expect(lists.sources).toBe(IDS.sources);
  });
});

describe('touchedSections (step 80d3b1)', () => {
  const p = profile({ sources: [S1, S2], favourites: [fav(K1)], progress: { [K2]: { positionMs: 1, lengthMs: null, updated: 1 } } });

  it('names the sections with a field that is another object, in stamping order', () => {
    expect(touchedSections(p, p)).toEqual([]);
    expect(touchedSections(p, { ...p })).toEqual([]);
    expect(touchedSections(p, { ...p, progress: { ...p.progress } })).toEqual(['watch']);
    // What was watched (step 92c).
    expect(touchedSections(p, { ...p, watched: [{ key: K2, kind: 'movie', updated: 1 }] })).toEqual(['watch']);
    expect(touchedSections(p, { ...p, channels: [], favourites: [] })).toEqual(['fav', 'recent']);
    expect(touchedSections(p, { ...p, prayerOff: true, parental: { adult: false }, cleanNames: true })).toEqual(['lineup', 'settings', 'parental']);
    expect(touchedSections(p, { ...p, channelEdits: [] })).toEqual(['lineup']);
    // A field no section reads touches none.
    expect(touchedSections(p, { ...p, player: { ...p.player, subtitleSize: 'large' } })).toEqual([]);
  });

  it("counts a change to a sources field as every section (the ids, and a removal's cascade)", () => {
    for (const field of ['sources', 'guides', 'epgOffsets', 'backupLogins'] as const) {
      expect(touchedSections(p, { ...p, [field]: field === 'backupLogins' ? false : [] } as ProfileDoc)).toEqual(SECTIONS);
    }
  });

  it("leaves out only sections whose values the write didn't change", () => {
    fc.assert(
      fc.property(profileArb, profileArb, fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }), (a, b, pick) => {
        // `a` with some of its fields taken from `b`; the rest keep their objects. Sources' fields
        // stay (a change to one touches every section, tested above), so each run checks some.
        const was = a as unknown as Record<string, unknown>;
        const other = b as unknown as Record<string, unknown>;
        const next: Record<string, unknown> = { ...was };
        const fields = Object.keys({ ...was, ...other }).sort();
        fields.forEach((field, i) => {
          if (!pick[i % pick.length] || ['sources', 'guides', 'epgOffsets', 'backupLogins'].includes(field)) return;
          if (field in other) next[field] = other[field];
          else delete next[field];
        });
        const after = next as unknown as ProfileDoc;
        const touched = touchedSections(a, after);
        for (const section of SECTIONS) {
          if (touched.includes(section)) continue;
          expect(canonicalJson(sectionValues(after, section, IDS, null))).toBe(canonicalJson(sectionValues(a, section, IDS, null)));
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('withoutNewTombstones (step 80d3b2: a restore removes nothing elsewhere)', () => {
  const P = profile({ sources: [S1, S2], favourites: [fav(K1), fav(K2), fav(K3)] });
  /** A restore of `after` over `state`: stamped as an edit, then without the tombstones that added. */
  const restoreOne = (state: SectionState, after: ProfileDoc): SectionState => withoutNewTombstones({ fav: state }, stampSections({ fav: state }, after, IDS, NOW + 50)).fav as SectionState;

  it('puts back the entry each new tombstone replaced, else the base; a tombstone the changes had stays', () => {
    // Before the restore this TV edited K1 and removed K2.
    const edited = stampOne('fav', stateOf('fav', P), profile({ ...P, favourites: [fav(K1, { group: 'News' }), fav(K3)] }));
    const k1 = edited.changes.items['f:' + hk(K1)] as SyncItem;
    const k2 = edited.changes.items['f:' + hk(K2)] as SyncItem;
    expect(k1.gone).toBeUndefined();
    expect(k2).toEqual({ t: NOW, gone: true });
    // A restore that holds none of them: K1 keeps its edit, K2 its tombstone, K3 the base's entry.
    expect(restoreOne(edited, profile({ ...P, favourites: [] }))).toBe(edited);
    // One that brings K2 back as the base has it: back to the base; K1 still keeps its edit.
    const back = restoreOne(edited, profile({ ...P, favourites: [fav(K2)] }));
    expect(back.changes).toEqual({ items: { ['f:' + hk(K1)]: k1 }, registers: {} });
    expect(back.changes.items['f:' + hk(K1)]).toBe(k1);
    expect(back.base).toBe(edited.base);
  });

  it('keeps what the restore changed or brought back, stamped as an edit', () => {
    const removed = stampOne('fav', stateOf('fav', P), profile({ ...P, favourites: [fav(K3)] }));
    const out = restoreOne(removed, profile({ ...P, favourites: [fav(K1, { group: 'Kids' })] }));
    expect(out.changes.items).toEqual({
      ['f:' + hk(K1)]: { t: NOW + 50, kind: 'live', normName: 'name ' + K1, added: 100, group: 'Kids' },
      ['f:' + hk(K2)]: removed.changes.items['f:' + hk(K2)],
    });
  });

  it('gives back a section the stamp left alone, and leaves out one with no state', () => {
    const states = statesOf(P);
    const stamped = stampSections(states, P, IDS, NOW);
    const out = withoutNewTombstones(states, stamped);
    for (const section of SECTIONS) expect(out[section]).toBe(states[section]);
    expect(withoutNewTombstones({}, { fav: states.fav })).toEqual({ fav: states.fav });
    expect(withoutNewTombstones({ fav: states.fav }, {})).toEqual({});
  });

  it('adds no tombstone and holds what the restored profile holds wherever this TV can hold it; a second restore changes nothing', () => {
    fc.assert(
      fc.property(profileArb, profileArb, profileArb, fc.nat(2000), (p, q, r, t) => {
        // Changes this TV made before the restore (an edit from p to q), then the restore of r.
        const before = stampSections(statesOf(p, t), q, IDS, NOW);
        const out = withoutNewTombstones(before, stampSections(before, r, IDS, NOW + 9));
        for (const section of SECTIONS) {
          const was = before[section] as SectionState;
          const state = out[section] as SectionState;
          for (const id of Object.keys(state.changes.items)) {
            const entry = state.changes.items[id] as SyncItem;
            if (entry.gone === true) expect(entry).toBe(was.changes.items[id]);
          }
          const local = localDoc(state.base as SyncDoc, state.changes);
          const values = sectionValues(r, section, IDS, state.base);
          for (const id of Object.keys(values.items)) {
            const entry = local.items[id] as SyncItem;
            expect(entry.gone).toBeUndefined();
            expect(canonicalJson(fieldsOf(entry))).toBe(canonicalJson(values.items[id]));
          }
          // Each register holds the restored value (one the base lacks, at its default).
          const defaults = sectionValues(emptyProfile(), section, { sources: {}, lists: {}, guides: {} }, null).registers;
          for (const name of Object.keys(values.registers)) {
            const register = local.registers[name];
            expect(canonicalJson(register === undefined ? defaults[name] : register.value)).toBe(canonicalJson(values.registers[name]));
          }
        }
        const again = withoutNewTombstones(out, stampSections(out, r, IDS, NOW + 20));
        for (const section of SECTIONS) expect(again[section]).toBe(out[section]);
      }),
      { numRuns: 300 },
    );
  });
});

describe('properties', () => {
  const EMPTY_IDS: SyncIds = { sources: {}, lists: {}, guides: {} };
  const defaults = (section: SectionName): SectionValues['registers'] => sectionValues(emptyProfile(), section, EMPTY_IDS, null).registers;
  const expectedT = (was: { t: number } | undefined, now: number): number => (was === undefined || was.t < now ? now : was.t + 1);
  /** `q` with `p`'s sources present (no source removed), each as `q` has it where it has it. */
  const keepSources = (p: ProfileDoc, q: ProfileDoc): ProfileDoc => ({
    ...q,
    sources: p.sources.map((s) => q.sources.find((x) => x.id === s.id) ?? s).concat(q.sources.filter((x) => !p.sources.some((s) => s.id === x.id))),
  });

  it('stamps nothing for a write that changes nothing, whatever the base\'s times', () => {
    fc.assert(
      fc.property(profileArb, fc.nat(2000), (p, t) => {
        const states = statesOf(p, t);
        const out = stampSections(states, p, IDS, NOW);
        for (const section of SECTIONS) expect(out[section]).toBe(states[section]);
      }),
      { numRuns: 300 },
    );
  });

  it("holds the profile's values in base plus changes wherever this TV can hold them, each stamp after the entry it replaces; a second stamp changes nothing", () => {
    fc.assert(
      fc.property(profileArb, profileArb, fc.nat(2000), (p, q0, t) => {
        const q = keepSources(p, q0);
        const states = statesOf(p, t);
        const out = stampSections(states, q, IDS, NOW);
        for (const section of SECTIONS) {
          const state = out[section] as SectionState;
          const base = state.base as SyncDoc;
          const local = localDoc(base, state.changes);
          const values = sectionValues(q, section, IDS, base);
          for (const id of Object.keys(values.items)) {
            const entry = local.items[id] as SyncItem;
            expect(entry.gone).toBeUndefined();
            expect(canonicalJson(fieldsOf(entry))).toBe(canonicalJson(values.items[id]));
          }
          for (const id of Object.keys(local.items)) {
            if (id in values.items) continue;
            const entry = local.items[id] as SyncItem;
            const was = base.items[id] as SyncItem;
            if (entry.gone === true) {
              expect(section).not.toBe('recent');
              expect(was.gone).toBeUndefined();
              expect(representable(section, id, IDS, fieldsOf(was))).toBe(true);
            } else {
              expect(entry).toBe(was);
              expect(section === 'recent' || !representable(section, id, IDS, fieldsOf(entry))).toBe(true);
            }
          }
          for (const name of Object.keys(values.registers)) {
            const register = local.registers[name];
            if (register === undefined) {
              expect(name in base.registers).toBe(false);
              expect(canonicalJson(values.registers[name])).toBe(canonicalJson(defaults(section)[name]));
            } else {
              expect(canonicalJson(register.value)).toBe(canonicalJson(values.registers[name]));
            }
          }
          for (const id of Object.keys(state.changes.items)) expect(state.changes.items[id]?.t).toBe(expectedT(base.items[id], NOW));
          for (const name of Object.keys(state.changes.registers)) expect(state.changes.registers[name]?.t).toBe(expectedT(base.registers[name], NOW));
        }
        const again = stampSections(out, q, IDS, NOW + 7);
        for (const section of SECTIONS) expect(again[section]).toBe(out[section]);
      }),
      { numRuns: 300 },
    );
  });

  it('takes every item naming a removed source that this TV could hold and no longer has, in every section', () => {
    fc.assert(
      fc.property(profileArb, fc.constantFrom('s1', 's2'), fc.nat(2000), (p, src, t) => {
        const q = removeSourceFromProfile(p, src);
        if (q === null) return;
        const out = stampSections(statesOf(p, t), q, IDS, NOW);
        const sid = IDS.sources[src] as string;
        const left: SyncIds = { ...IDS, sources: src === 's1' ? { s2: SB } : { s1: SA } };
        expect((out.sources as SectionState).changes.items['s:' + sid]?.gone).toBe(true);
        for (const section of SECTIONS) {
          const state = out[section] as SectionState;
          const local = localDoc(state.base as SyncDoc, state.changes);
          const values = sectionValues(q, section, IDS, state.base);
          for (const id of Object.keys(local.items)) {
            const entry = local.items[id] as SyncItem;
            if (entry.gone === true || id in values.items) continue;
            const fields = fieldsOf(entry);
            if (representable(section, id, IDS, fields)) expect(representable(section, id, left, fields)).toBe(true);
          }
        }
      }),
      { numRuns: 300 },
    );
  });
});
describe('viewers 2 to 5 (step 81g3)', () => {
  const K4 = 'x:s2:live:4';
  const blank: ViewerData = { favourites: [], progress: {}, shows: {}, channels: [] };
  const v2: ViewerData = { favourites: [fav(K1), fav(K4)], favouriteLists: [{ id: 'l1', name: 'Sara', keys: [K1, K4] }], progress: {}, shows: {}, channels: [] };
  const mine = withViewers(profile({ sources: [S1, S2] }), ['v2', v2], ['v3', blank]);
  const stateFor = (section: SectionName, p: ProfileDoc): SectionState => ({ base: docOf(section, sectionValues(p, section, VIEWER_IDS)), changes: NO_CHANGES });
  const stamp = (section: SectionName, state: SectionState, after: ProfileDoc): SectionState => stampSections({ [section]: state }, after, VIEWER_IDS, NOW)[section] as SectionState;
  /** `mine` with viewer `at`'s data changed. */
  const edited = (data: Partial<ViewerData>, at = 1): ProfileDoc => {
    const viewers = (mine.viewers ?? []).slice();
    const viewer = viewers[at] as NonNullable<ProfileDoc['viewers']>[number];
    viewers[at] = { ...viewer, data: { ...(viewer.data as ViewerData), ...data } };
    return { ...mine, viewers };
  };

  it("stamps a viewer's edits in its scope, and tombstones what it removed", () => {
    const favs = stateFor('fav', mine);
    expect(stamp('fav', favs, mine)).toBe(favs);
    const out = stamp('fav', favs, edited({ favourites: [fav(K1)], favouriteLists: [{ id: 'l1', name: 'Sara', keys: [K1] }] }));
    expect(out.changes.items).toEqual({ [`f:v2/${hk(K4)}`]: { t: NOW, gone: true }, [`m:v2/${LV2}:${hk(K4)}`]: { t: NOW, gone: true } });
    expect(out.changes.registers).toEqual({ [`lo:v2/${LV2}`]: { t: NOW, value: [hk(K1)] } });
    const watch = stateFor('watch', mine);
    const watched = stamp('watch', watch, edited({ progress: { [K3]: { positionMs: 4, lengthMs: 9, updated: 7 } } }, 2));
    expect(watched.changes).toEqual({ items: { [`p:v3/${hk(K3)}`]: { positionMs: 4, lengthMs: 9, updated: 7, t: NOW } }, registers: {} });
  });

  it("takes a removed source's items from every viewer", () => {
    const out = stampSections({ fav: stateFor('fav', mine) }, removeSourceFromProfile(mine, 's2') as ProfileDoc, VIEWER_IDS, NOW).fav as SectionState;
    expect(out.changes.items[`f:v2/${hk(K4)}`]).toEqual({ t: NOW, gone: true });
    expect(out.changes.items[`m:v2/${LV2}:${hk(K4)}`]).toEqual({ t: NOW, gone: true });
    expect(out.changes.items[`f:v2/${hk(K1)}`]).toBeUndefined();
  });

  it('never tombstones the items of a viewer this TV lacks (pending here)', () => {
    let state = stateFor('fav', mine);
    state = withBaseItem(state, `f:v9/${hk(K1)}`, { t: 1, kind: 'live', normName: 'n', added: 1 });
    state = withBaseItem(state, `l:v9/${LV9}`, { t: 1 });
    state = withBaseItem(state, `m:v9/${LV9}:${hk(K1)}`, { t: 1 });
    expect(stamp('fav', state, mine)).toBe(state);
    const recent = withBaseItem(stateFor('recent', mine), `c:v9/${hk(K1)}`, { t: 1, number: 1, category: null, index: 0, started: 5 });
    expect(stamp('recent', recent, mine)).toBe(recent);
  });

  describe("a removed viewer's items (step 81g4)", () => {
    const placed = edited({ progress: { [K3]: { positionMs: 4, lengthMs: 9, updated: 7 } }, channels: [channel(K1, 8)] });
    const without = (p: ProfileDoc, vid: string): ProfileDoc => ({ ...p, viewers: (p.viewers ?? []).filter((v) => v.id !== vid) });
    const scope = (id: string): string => {
      const rest = id.slice(id.indexOf(':') + 1);
      return rest.indexOf('/') > 0 ? rest.slice(0, rest.indexOf('/')) : '';
    };
    const pendingFav = { t: 1, kind: 'live', normName: 'n', added: 1 };
    const states = (p: ProfileDoc): SectionStates => ({
      viewers: stateFor('viewers', p),
      fav: withBaseItem(stateFor('fav', p), `f:v2/x:${SC}:live:9`, pendingFav),
      watch: stateFor('watch', p),
      recent: stateFor('recent', p),
    });

    it('tombstones its live entries in fav, watch and recent, held and pending alike, and nothing of the others', () => {
      const before = states(placed);
      const out = stampSections(before, without(placed, 'v2'), VIEWER_IDS, NOW);
      expect(out.viewers?.changes.items).toEqual({ 'v:v2': { t: NOW, gone: true } });
      for (const section of ['fav', 'watch', 'recent'] as const) {
        const base = (before[section] as SectionState).base as SyncDoc;
        const v2 = Object.keys(base.items).filter((id) => scope(id) === 'v2');
        expect(v2.length, section).toBeGreaterThan(0);
        const gone: Record<string, SyncItem> = {};
        for (const id of v2) gone[id] = { t: NOW, gone: true };
        expect((out[section] as SectionState).changes.items, section).toEqual(gone);
      }
      expect(Object.keys(out.fav?.changes.items ?? {})).toContain(`f:v2/x:${SC}:live:9`);
    });

    it('tombstones what another TV added to a viewer this TV holds as removed', () => {
      const viewers = withBaseItem(stateFor('viewers', mine), 'v:v9', { t: 3, gone: true });
      let favs = withBaseItem(stateFor('fav', mine), `f:v9/${hk(K1)}`, pendingFav);
      favs = withBaseItem(favs, `l:v9/${LV9}`, { t: 1 });
      const out = stampSections({ viewers, fav: favs }, mine, VIEWER_IDS, NOW);
      expect(out.fav?.changes.items).toEqual({ [`f:v9/${hk(K1)}`]: { t: NOW, gone: true }, [`l:v9/${LV9}`]: { t: NOW, gone: true } });
      expect(out.viewers).toBe(viewers);
      // Without `viewers` in the same stamp, fav's pending entries stay.
      expect(stampSections({ fav: favs }, mine, VIEWER_IDS, NOW).fav).toBe(favs);
    });

    it('stamps nothing for a viewer added and removed between two syncs', () => {
      const viewers = stateFor('viewers', mine);
      const added = stampSections({ viewers }, { ...mine, viewers: [...(mine.viewers ?? []), { id: 'v9', name: 'New', colour: 4, kind: 'adult' }] }, VIEWER_IDS, NOW).viewers as SectionState;
      expect(Object.keys(added.changes.items)).toEqual(['v:v9']);
      const favs = stateFor('fav', mine);
      const out = stampSections({ viewers: added, fav: favs }, mine, VIEWER_IDS, NOW + 1);
      expect(out.viewers?.changes).toEqual({ items: {}, registers: {} });
      expect(out.fav).toBe(favs);
    });
  });

  it("leaves a viewer's lists' order unset until it has one, as the main viewer's", () => {
    const none = withViewers(profile({ sources: [S1, S2] }), ['v2', blank], ['v3', blank]);
    expect(firstSyncDoc('fav', sectionValues(none, 'fav', VIEWER_IDS)).registers).toEqual({});
    const favs = stateFor('fav', none);
    expect(favs.base?.registers).toEqual({ lists: { t: 1, value: [] }, 'lists:v2/': { t: 1, value: [] }, 'lists:v3/': { t: 1, value: [] } });
    const bare = { ...favs, base: { ...(favs.base as SyncDoc), registers: {} } };
    expect(stamp('fav', bare, none)).toBe(bare);
    const made = stamp('fav', bare, withViewers(profile({ sources: [S1, S2] }), ['v2', blank], ['v3', { ...blank, favouriteLists: [{ id: 'l1', name: 'Mine', keys: [] }] }]));
    expect(made.changes.registers).toEqual({ [`ln:v3/${LV3}`]: { t: NOW, value: 'Mine' }, [`lo:v3/${LV3}`]: { t: NOW, value: [] }, 'lists:v3/': { t: NOW, value: [`v3/${LV3}`] } });
  });

  it("counts a change to the viewers as fav's, watch's and recent's, and step 81g4's `viewers`", () => {
    expect(touchedSections(mine, edited({ channels: [] }))).toEqual(['viewers', 'fav', 'watch', 'recent']);
  });

  it("keeps each viewer's lists' ids while it has them", () => {
    // v2 has no l2, v3 no list, and this TV no v9.
    const ids: SyncIds = { ...VIEWER_IDS, lists: { ...VIEWER_IDS.lists, 'v2/l2': LV9, 'v9/l1': LC } };
    expect(idsIn(ids, mine).lists).toEqual({ 'v2/l1': LV2 });
    const both = { ...mine, favouriteLists: [{ id: 'l1', name: null, keys: [] }, { id: 'l2', name: null, keys: [] }] };
    expect(idsIn(ids, both).lists).toEqual({ l1: LA, l2: LB, 'v2/l1': LV2 });
    // Nothing to drop: the same ids back.
    const exact: SyncIds = { sources: IDS.sources, lists: { l1: LA, l2: LB, 'v2/l1': LV2 }, guides: {} };
    expect(idsIn(exact, both)).toBe(exact);
  });

  it("holds each viewer's values in base plus changes wherever this TV can hold them; a second stamp changes nothing (property)", () => {
    fc.assert(
      fc.property(viewersArb, viewersArb, (p, q0) => {
        const q = { ...q0, sources: p.sources };
        const states: { [S in SectionName]?: SectionState } = {};
        for (const section of SECTIONS) states[section] = stateFor(section, p);
        const out = stampSections(states, q, VIEWER_IDS, NOW);
        for (const section of ['fav', 'watch', 'recent'] as const) {
          const state = out[section] as SectionState;
          const local = localDoc(state.base as SyncDoc, state.changes);
          const values = sectionValues(q, section, VIEWER_IDS, state.base);
          for (const id of Object.keys(values.items)) expect(canonicalJson(fieldsOf(local.items[id] as SyncItem))).toBe(canonicalJson(values.items[id]));
          for (const id of Object.keys(local.items)) {
            if (id in values.items || local.items[id]?.gone === true) continue;
            expect(section === 'recent' || !representable(section, id, VIEWER_IDS, fieldsOf(local.items[id] as SyncItem), ['v2', 'v3'])).toBe(true);
          }
        }
        const again = stampSections(out, q, VIEWER_IDS, NOW + 7);
        for (const section of SECTIONS) expect(again[section]).toBe(out[section]);
      }),
      { numRuns: 200 },
    );
  });
});
