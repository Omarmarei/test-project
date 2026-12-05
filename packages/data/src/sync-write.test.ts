// Every edit writer stamps the sync state in its own transaction (RELAY step 80d3b1, ADR-018 §G):
// `updateProfile` (and through it the query worker's `editProfile` and the ingest worker's source
// removal), `saveProfile` and `loadProfile`'s migration write. With no `sync.ids` record, nothing
// in kv changes.

import { beforeEach, describe, expect, it } from 'vitest';
import { getValue, openDatabase, transact } from './idb';
import type { StoredGuide } from './epg-sources';
import type { AnyProfile, ProfileDoc, StoredSource } from './profile';
import { listSnapshots, loadProfile, putProfileFromCode, putProfileIfNone, putProfileOver, restoreSnapshot, saveProfile, updateProfile } from './profile';
import { QueryService } from './query-service';
import { STORE } from './schema';
import { removeSourceFromProfile } from './source-removal';
import type { SectionName, SyncIds } from './sync-sections';
import { householdKey, sectionValues } from './sync-sections';
import type { SectionState, SyncIdsRecord } from './sync-state';
import { NO_CHANGES, SYNC_IDS_KEY, syncSectionKey } from './sync-state';
import { GA, IDS, SA, SB, SC, SECTIONS, docOf, fav, profile } from './sync-test-support';
import { dumpStore, freshFactory } from './test-support';

const K1 = 'x:s1:live:1';
const K2 = 'x:s1:live:2';
const K3 = 'x:s2:live:3';
const S1: StoredSource = { id: 's1', type: 'xtream', name: 'Cedar', account: { base: 'http://panel.test:8080', username: 'u1', password: 'p1' }, added: 1 };
const S2: StoredSource = { id: 's2', type: 'm3u', name: 'Falcon', url: 'http://p.test/a.m3u', added: 1 };
const S3: StoredSource = { id: 's3', type: 'm3u', name: 'Lumen', url: 'http://q.test/b.m3u', added: 1 };
const G1: StoredGuide = { id: 'g1', url: 'http://g.test/a.xml' };
/** P0's ids: its two sources (it has no list or guide). */
const IDS0: SyncIds = { sources: IDS.sources, lists: {}, guides: {} };
const hk = (key: string, ids: SyncIds = IDS0): string => householdKey(key, ids) as string;
/** This TV's clock at the write, and household time less it. */
const NOW = 5000;
const OFFSET = 700;
/** The household time the write is stamped at. */
const AT = NOW + OFFSET;

const P0: ProfileDoc = profile({ sources: [S1, S2], favourites: [fav(K1), fav(K3)] });

let db: IDBDatabase;

beforeEach(async () => {
  db = await openDatabase(freshFactory());
});

function putKv(entries: Record<string, unknown>): Promise<void> {
  return transact<void>(db, STORE.kv, 'readwrite', (tx) => {
    const kv = tx.objectStore(STORE.kv);
    for (const key of Object.keys(entries)) kv.put(entries[key], key);
  });
}

/** A section's state whose base is `p`'s values (every entry stamped 1), with no changes. */
function stateOf(section: SectionName, p: ProfileDoc, ids: SyncIds = IDS0): SectionState {
  return { base: docOf(section, sectionValues(p, section, ids), 1), changes: NO_CHANGES };
}

/** A joined TV: `p` stored (nothing to stamp yet), every section's base its values, the ids and the clock. */
async function joined(p: ProfileDoc, ids: SyncIds = IDS0, offset = OFFSET): Promise<void> {
  await saveProfile(db, p, { now: 1 });
  const entries: Record<string, unknown> = { [SYNC_IDS_KEY]: { ids, offset } satisfies SyncIdsRecord };
  for (const section of SECTIONS) entries[syncSectionKey(section)] = stateOf(section, p, ids);
  await putKv(entries);
}

const state = (section: SectionName): Promise<SectionState | undefined> => getValue<SectionState>(db, STORE.kv, syncSectionKey(section));
const changes = async (section: SectionName): Promise<SectionState['changes'] | undefined> => (await state(section))?.changes;

describe('updateProfile (step 80d3b1)', () => {
  it('stamps an edit at household time, in its section only', async () => {
    await joined(P0);
    expect(await updateProfile(db, (doc) => ({ ...doc, favourites: [...doc.favourites, fav(K2)] }), { now: NOW })).toBe(true);
    expect(await changes('fav')).toEqual({ items: { ['f:' + hk(K2)]: { t: AT, kind: 'live', normName: 'name ' + K2, added: 100 } }, registers: {} });
    for (const section of SECTIONS) if (section !== 'fav') expect(await state(section)).toEqual(stateOf(section, P0));
    expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: IDS0, offset: OFFSET });
  });

  it('stamps after the entry it replaces when household time is behind it', async () => {
    await joined(P0, IDS0, -NOW);
    await updateProfile(db, (doc) => ({ ...doc, favourites: [fav(K3)] }), { now: NOW });
    // Household time is 0 here, the base's entry was stamped 1: the removal is stamped 2.
    expect(await changes('fav')).toEqual({ items: { ['f:' + hk(K1)]: { t: 2, gone: true } }, registers: {} });
  });

  it("removes a source's entry and its items everywhere, and drops its id (the ingest worker's removal)", async () => {
    await joined(P0);
    expect(await updateProfile(db, (doc) => removeSourceFromProfile(doc, 's1'), { now: NOW })).toBe(true);
    expect((await changes('sources'))?.items).toEqual({ ['s:' + SA]: { t: AT, gone: true } });
    expect((await changes('fav'))?.items).toEqual({ ['f:' + hk(K1)]: { t: AT, gone: true } });
    expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: { ...IDS0, sources: { s2: SB } }, offset: OFFSET });
  });

  it('stamps with the ids pruned to the profile before the write: a new source under a stale id gets none', async () => {
    // The map still names s3 (another source, removed before this record was written).
    const stale: SyncIds = { ...IDS0, sources: { ...IDS0.sources, s3: SC } };
    await joined(P0, stale);
    await updateProfile(db, (doc) => ({ ...doc, sources: [S1, S2, S3], favourites: [...doc.favourites, fav('x:s3:live:9')] }), { now: NOW });
    expect(await changes('sources')).toEqual(NO_CHANGES);
    expect(await changes('fav')).toEqual(NO_CHANGES);
    expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: IDS0, offset: OFFSET });
  });

  it('reads and stamps only the sections the write touched', async () => {
    await joined(P0);
    // A settings base that differs from the profile: only a write that touches settings stamps it.
    const settings: SectionState = { base: docOf('settings', { items: {}, registers: { prayerOff: true } }), changes: NO_CHANGES };
    await putKv({ [syncSectionKey('settings')]: settings });
    await updateProfile(db, (doc) => ({ ...doc, progress: { [K2]: { positionMs: 9, lengthMs: null, updated: 3 } } }), { now: NOW });
    expect(Object.keys((await changes('watch'))?.items ?? {})).toEqual(['p:' + hk(K2)]);
    expect(await state('settings')).toEqual(settings);
    await updateProfile(db, (doc) => ({ ...doc, follows: [] }), { now: NOW });
    expect((await changes('settings'))?.registers).toEqual({ prayerOff: { t: AT, value: false } });
  });

  it("leaves a section with no state, or no base yet, as it is", async () => {
    await joined(P0);
    await transact<void>(db, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).delete(syncSectionKey('fav'));
      tx.objectStore(STORE.kv).put({ base: null, changes: NO_CHANGES } satisfies SectionState, syncSectionKey('lineup'));
    });
    await updateProfile(db, (doc) => ({ ...doc, favourites: [fav(K2)], cleanNames: true }), { now: NOW });
    expect(await state('fav')).toBeUndefined();
    expect(await state('lineup')).toEqual({ base: null, changes: NO_CHANGES });
  });

  it('stamps nothing and writes nothing to kv when the TV has no sync.ids record (or one that cannot be read)', async () => {
    for (const ids of [undefined, { ids: IDS0 }]) {
      db = await openDatabase(freshFactory());
      await joined(P0);
      await transact<void>(db, STORE.kv, 'readwrite', (tx) => {
        if (ids === undefined) tx.objectStore(STORE.kv).delete(SYNC_IDS_KEY);
        else tx.objectStore(STORE.kv).put(ids, SYNC_IDS_KEY);
      });
      const before = await dumpStore(db, STORE.kv);
      // A source removed and a register changed: neither is stamped.
      expect(await updateProfile(db, (doc) => ({ ...(removeSourceFromProfile(doc, 's1') as ProfileDoc), cleanNames: true }), { now: NOW })).toBe(true);
      expect(await dumpStore(db, STORE.kv)).toEqual(before);
    }
  });
});

describe("the query worker's editProfile (step 80d3b1)", () => {
  it('stamps a register it changes', async () => {
    await joined(P0);
    const q = new QueryService({ openDb: async () => db, now: () => NOW });
    expect(await q.editProfile({ kind: 'cleanNames', on: true })).toBe(true);
    expect(await changes('lineup')).toEqual({ items: {}, registers: { cleanNames: { t: AT, value: true } } });
  });
});

describe('saveProfile (step 80d3b1)', () => {
  it('stamps the document it saves over the stored one', async () => {
    await joined(P0);
    await saveProfile(db, { ...P0, favourites: [fav(K1)] }, { now: NOW });
    expect(await changes('fav')).toEqual({ items: { ['f:' + hk(K3)]: { t: AT, gone: true } }, registers: {} });
  });

  it('writes nothing to kv when the TV has no sync.ids record', async () => {
    await joined(P0);
    await transact<void>(db, STORE.kv, 'readwrite', (tx) => tx.objectStore(STORE.kv).delete(SYNC_IDS_KEY));
    const before = await dumpStore(db, STORE.kv);
    await saveProfile(db, { ...P0, favourites: [fav(K1)], cleanNames: true }, { now: NOW });
    expect(await dumpStore(db, STORE.kv)).toEqual(before);
  });
});

describe('the restores (step 80d3b2)', () => {
  const NO_IDS: SyncIds = { sources: {}, lists: {}, guides: {} };
  /** A backup's put in the backup worker's transaction shape (profile and kv). */
  const restore = (put: typeof putProfileOver, doc: AnyProfile, now = NOW): Promise<boolean> =>
    transact<boolean>(db, [STORE.profile, STORE.kv], 'readwrite', (tx, done) => {
      put(tx.objectStore(STORE.profile), doc, now, done);
    });
  /** The profile record written as it is (a broken one, or none). */
  const storeCurrent = (doc: unknown): Promise<void> =>
    transact<void>(db, STORE.profile, 'readwrite', (tx) => {
      if (doc === undefined) tx.objectStore(STORE.profile).delete('current');
      else tx.objectStore(STORE.profile).put({ id: 'current', savedAt: 1, doc });
    });
  /** Every tombstone in the sections' changes. */
  const tombstones = async (): Promise<string[]> => {
    const out: string[] = [];
    for (const section of SECTIONS) {
      const items = (await changes(section))?.items ?? {};
      for (const id of Object.keys(items)) if (items[id]?.gone === true) out.push(section + ' ' + id);
    }
    return out;
  };

  describe('putProfileOver (a held backup from Settings)', () => {
    // The backup holds s1 as it is, but its s2 is another source (ids start again at s1 after a
    // wipe); it lacks K3 and edits K1.
    const S2X: StoredSource = { id: 's2', type: 'm3u', name: 'Oasis', url: 'http://r.test/c.m3u', added: 1 };
    const P1: ProfileDoc = profile({ sources: [S1, S2X], favourites: [fav(K1, { group: 'News' }), fav('x:s2:live:5')], cleanNames: true });

    it('stamps what it brings back, removes nothing, and keeps only the ids of what both profiles hold alike', async () => {
      await joined(P0);
      expect(await restore(putProfileOver, P1)).toBe(true);
      expect(await changes('fav')).toEqual({ items: { ['f:' + hk(K1)]: { t: AT, kind: 'live', normName: 'name ' + K1, added: 100, group: 'News' } }, registers: {} });
      expect(await changes('lineup')).toEqual({ items: {}, registers: { cleanNames: { t: AT, value: true } } });
      expect(await tombstones()).toEqual([]);
      // The backup's s2 isn't stamped over the household's SB: its id goes, the next sync gives it one.
      expect(await state('sources')).toEqual(stateOf('sources', P0));
      expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: { ...IDS0, sources: { s1: SA } }, offset: OFFSET });
    });

    it('keeps the changes this TV made before it where the restore lacks the item', async () => {
      await joined(P0);
      // Before the restore: K3 removed here (a tombstone), K2 added.
      await updateProfile(db, (doc) => ({ ...doc, favourites: [fav(K1), fav(K2)] }), { now: NOW - 100 });
      const k3 = (await changes('fav'))?.items['f:' + hk(K3)];
      expect(k3).toEqual({ t: AT - 100, gone: true });
      // The backup holds s2 as it was, and lacks K1 and K2.
      await restore(putProfileOver, profile({ sources: [S1, S2], favourites: [] }));
      // K1 isn't removed elsewhere, K2 (never sent) goes with the profile, K3's removal stands.
      expect((await changes('fav'))?.items).toEqual({ ['f:' + hk(K3)]: k3 });
    });

    it('over a document it cannot read (a broken one), keeps no id and still removes nothing', async () => {
      await joined(P0);
      await storeCurrent({ v: 'broken' });
      expect(await restore(putProfileOver, P1)).toBe(true);
      expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: NO_IDS, offset: OFFSET });
      // With no ids, only what needs none is stamped.
      expect(await changes('fav')).toEqual(NO_CHANGES);
      expect(await changes('lineup')).toEqual({ items: {}, registers: { cleanNames: { t: AT, value: true } } });
      expect(await tombstones()).toEqual([]);
    });

    it('writes nothing to kv when the TV has no sync.ids record', async () => {
      await joined(P0);
      await transact<void>(db, STORE.kv, 'readwrite', (tx) => tx.objectStore(STORE.kv).delete(SYNC_IDS_KEY));
      const before = await dumpStore(db, STORE.kv);
      await restore(putProfileOver, P1);
      expect(await dumpStore(db, STORE.kv)).toEqual(before);
    });
  });

  it('putProfileIfNone (a restore at the first start) stamps with no ids where there was no profile', async () => {
    await joined(P0);
    await storeCurrent(undefined);
    expect(await restore(putProfileIfNone, { ...P0, cleanNames: true })).toBe(true);
    expect(await changes('lineup')).toEqual({ items: {}, registers: { cleanNames: { t: AT, value: true } } });
    expect(await changes('fav')).toEqual(NO_CHANGES);
    expect(await tombstones()).toEqual([]);
    expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: NO_IDS, offset: OFFSET });
  });

  it("putProfileFromCode (a typed code over onboarding's answers) stamps the restore", async () => {
    // A profile with no source yet, but a guide: the record's source ids are stale, so none is
    // kept; the guide's is, as the backup holds the same one.
    const answers = profile({ prayerOff: true, guides: [G1] });
    const ids: SyncIds = { ...IDS0, guides: { g1: GA } };
    await joined(answers, ids);
    expect(await restore(putProfileFromCode, { ...P0, guides: [G1], cleanNames: true })).toBe(true);
    expect(await changes('lineup')).toEqual({ items: {}, registers: { cleanNames: { t: AT, value: true } } });
    expect(await changes('settings')).toEqual({ items: {}, registers: { prayerOff: { t: AT, value: false } } });
    expect(await changes('fav')).toEqual(NO_CHANGES);
    expect(await changes('sources')).toEqual(NO_CHANGES);
    expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: { ...NO_IDS, guides: { g1: GA } }, offset: OFFSET });
  });

  it("writes nothing to kv when a restore doesn't put (a profile there, one with a source, one from a newer app)", async () => {
    await joined(P0);
    const before = await dumpStore(db, STORE.kv);
    const P1 = profile({ sources: [S1], favourites: [], cleanNames: true });
    expect(await restore(putProfileIfNone, P1)).toBe(false);
    expect(await restore(putProfileFromCode, P1)).toBe(false);
    await storeCurrent({ ...P0, v: 99 });
    expect(await restore(putProfileOver, P1)).toBe(false);
    expect(await dumpStore(db, STORE.kv)).toEqual(before);
  });

  it('restoreSnapshot (a rollback) stamps the snapshot as a restore: what the later profile added elsewhere stays', async () => {
    await joined(P0);
    // A later profile without K3 (the edit's tombstone), then one with K3 back and K2 added:
    // the snapshots hold P0 and the profile without K3.
    await saveProfile(db, { ...P0, favourites: [fav(K1)] }, { now: NOW - 200, snapshotEveryMs: 0 });
    await saveProfile(db, { ...P0, favourites: [fav(K1), fav(K2), fav(K3)] }, { now: NOW - 100, snapshotEveryMs: 0 });
    expect(Object.keys((await changes('fav'))?.items ?? {})).toEqual(['f:' + hk(K2)]);
    const withoutK3 = (await listSnapshots(db))[0];
    expect(withoutK3?.doc).toEqual({ ...P0, favourites: [fav(K1)] });
    await restoreSnapshot(db, withoutK3?.id as string, { now: NOW });
    // K2 (never sent) goes with the profile; K3 isn't removed elsewhere.
    expect(await changes('fav')).toEqual({ items: {}, registers: {} });
    expect(await tombstones()).toEqual([]);
    // Every id is kept: the snapshot holds the same sources.
    expect(await getValue(db, STORE.kv, SYNC_IDS_KEY)).toEqual({ ids: IDS0, offset: OFFSET });
  });
});

describe("loadProfile's migration write (step 80d3b1)", () => {
  /** `p` stored as a version 8 document (8 → 9 changes only the version). */
  const storeV8 = (p: ProfileDoc): Promise<void> =>
    transact<void>(db, STORE.profile, 'readwrite', (tx) => {
      tx.objectStore(STORE.profile).put({ id: 'current', savedAt: 1, doc: { ...p, v: 8 } });
    });

  it('stamps the upgraded document', async () => {
    await joined(P0);
    await storeV8({ ...P0, favourites: [...P0.favourites, fav(K2)] });
    const loaded = await loadProfile(db, { now: NOW });
    expect(loaded?.migratedFrom).toBe(8);
    expect((await changes('fav'))?.items).toEqual({ ['f:' + hk(K2)]: { t: AT, kind: 'live', normName: 'name ' + K2, added: 100 } });
  });

  it('writes nothing to kv when the TV has no sync.ids record, and stamps nothing on a load with no upgrade', async () => {
    await joined(P0);
    const before = await dumpStore(db, STORE.kv);
    await loadProfile(db, { now: NOW });
    expect(await dumpStore(db, STORE.kv)).toEqual(before);
    await transact<void>(db, STORE.kv, 'readwrite', (tx) => tx.objectStore(STORE.kv).delete(SYNC_IDS_KEY));
    const without = await dumpStore(db, STORE.kv);
    await storeV8({ ...P0, favourites: [...P0.favourites, fav(K2)], cleanNames: true });
    expect((await loadProfile(db, { now: NOW }))?.migratedFrom).toBe(8);
    expect(await dumpStore(db, STORE.kv)).toEqual(without);
  });
});
