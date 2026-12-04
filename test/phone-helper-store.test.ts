import { describe, expect, it } from 'vitest';
import type { HelperTv } from '../apps/web/src/remote/helper-store';
import { HELPER_DB, HELPER_DB_VERSION, HELPER_TVS, openHelperStore } from '../apps/web/src/remote/helper-store';
import { freshFactory } from '../packages/data/src/test-support';

/**
 * The phone's helper store (RELAY step 79a3, ADR-017 "The family helper"): IndexedDB `lablo-helper`,
 * one record per TV this phone helps, read by 79c's page. fake-indexeddb through packages/data's
 * test support (here, as apps/web's own tests may not import packages/data), a fresh database per
 * test.
 */

const key = (fill: number): string => 'A'.repeat(42) + 'AEIMQUYcgkosw048'[fill % 16];
/** A door's name (step 79b2a): 16 bytes, 22 characters, the last carrying 2 bits. */
const door = (fill: number): string => 'B'.repeat(21) + 'AQgw'[fill % 4];
const tvOf = (id: string, tvKey: string, added: number, tv: HelperTv['tv'] = 'tizen'): HelperTv => ({ id, sk: key(1), pk: key(2), tvKey, tv, door: door(1), added });

/** The raw records in the store, as 79c would find them, and the store's keyPath. */
function raw(factory: IDBFactory): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const open = factory.open(HELPER_DB);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const store = db.transaction(HELPER_TVS, 'readonly').objectStore(HELPER_TVS);
      expect(store.keyPath).toBe('id');
      const all = store.getAll();
      all.onsuccess = () => {
        db.close();
        resolve(all.result as unknown[]);
      };
      all.onerror = () => reject(all.error);
    };
  });
}

/** Puts `value` in the store as it is (a record another version wrote, or a broken one). */
function putRaw(factory: IDBFactory, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = factory.open(HELPER_DB);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(HELPER_TVS, 'readwrite');
      tx.objectStore(HELPER_TVS).put(value);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

describe("the phone's helper store (step 79a3)", () => {
  it('opens `lablo-helper` v1 with its store `tvs` keyed by id, and keeps a TV', async () => {
    expect([HELPER_DB, HELPER_DB_VERSION, HELPER_TVS]).toEqual(['lablo-helper', 1, 'tvs']);
    const factory = freshFactory();
    const store = await openHelperStore(factory);
    expect(store).not.toBeNull();
    const tv = { ...tvOf('one', key(3), 1000, 'webos'), door: door(2) };
    expect(await store!.keep(tv)).toBe(true);
    expect(await store!.list()).toEqual([tv]);
    store!.close();
    expect(await raw(factory)).toEqual([tv]);
    const versions = await factory.databases();
    expect(versions).toEqual([{ name: HELPER_DB, version: 1 }]);
  });

  it('keeps one record per TV: a TV kept again replaces its record, the others stay; the newest first', async () => {
    const factory = freshFactory();
    const store = (await openHelperStore(factory))!;
    await store.keep(tvOf('a', key(3), 1000));
    await store.keep(tvOf('b', key(4), 2000));
    await store.keep(tvOf('c', key(5), 3000));
    expect(await store.keep(tvOf('d', key(4), 4000, 'webos'))).toBe(true);
    expect((await store.list()).map((tv) => [tv.id, tv.added])).toEqual([
      ['d', 4000],
      ['c', 3000],
      ['a', 1000],
    ]);
    store.close();
  });

  it('lists only the records that read as a TV', async () => {
    const factory = freshFactory();
    const good = tvOf('good', key(3), 1000);
    (await openHelperStore(factory))!.close();
    for (const bad of [
      { ...good, id: 'k1', sk: 'short' },
      { ...good, id: 'k2', pk: 7 },
      { ...good, id: 'k3', tvKey: key(3) + '=' },
      { ...good, id: 'k4', tv: 'other' },
      { ...good, id: 'k5', added: '1000' },
      { ...good, id: 'k6', added: Number.NaN },
      { id: 'k7' },
      // The door's name (step 79b2a): 16 bytes, and needed.
      { ...good, id: 'k9', door: undefined },
      { ...good, id: 'k10', door: 'B'.repeat(21) + 'B' },
      { ...good, id: 'k11', door: key(3) },
      { ...good, id: 'k12', door: 16 },
      // Another version's number id (a valid key, not this version's).
      { ...good, id: 8 },
    ]) {
      await putRaw(factory, bad);
    }
    await putRaw(factory, good);
    const store = (await openHelperStore(factory))!;
    expect(await store.list()).toEqual([good]);
    store.close();
  });

  it("is null where the browser has no IndexedDB, or won't open it", async () => {
    expect(await openHelperStore(null)).toBeNull();
    const throwing = { open: () => { throw new DOMException('no', 'SecurityError'); } } as unknown as IDBFactory;
    expect(await openHelperStore(throwing)).toBeNull();
    const failing = {
      open: () => {
        const request = { onerror: null as ((event: unknown) => void) | null, onsuccess: null, onupgradeneeded: null, onblocked: null, error: new DOMException('no', 'UnknownError') };
        queueMicrotask(() => request.onerror?.({}));
        return request;
      },
    } as unknown as IDBFactory;
    expect(await openHelperStore(failing)).toBeNull();
  });

  it('answers false when a TV can’t be kept, and an empty list when it can’t read', async () => {
    const store = (await openHelperStore(freshFactory()))!;
    store.close();
    expect(await store.keep(tvOf('a', key(3), 1000))).toBe(false);
    expect(await store.list()).toEqual([]);
  });
});

describe("the TV's name and forgetting a TV (step 79c1)", () => {
  it('reads a name of 1 to 30 trimmed characters, and a record with any other name without it', async () => {
    const factory = freshFactory();
    (await openHelperStore(factory))!.close();
    const named = { ...tvOf('named', key(3), 9000), name: 'Living room' };
    const longest = { ...tvOf('longest', key(4), 8000), name: 'L'.repeat(30) };
    await putRaw(factory, named);
    await putRaw(factory, longest);
    const bad: [string, unknown][] = [
      ['empty', ''],
      ['blank', '   '],
      ['padded', ' Den '],
      ['long', 'L'.repeat(31)],
      ['number', 7],
      ['null', null],
    ];
    for (const [i, [id, name]] of bad.entries()) await putRaw(factory, { ...tvOf(id, key(5 + i), 1000 - i), name });
    const store = (await openHelperStore(factory))!;
    const listed = await store.list();
    store.close();
    expect(listed.slice(0, 2)).toEqual([named, longest]);
    expect(listed.slice(2).map((tv) => tv.id)).toEqual(bad.map(([id]) => id));
    for (const tv of listed.slice(2)) expect('name' in tv).toBe(false);
  });

  it('renames a TV and leaves the others as they were', async () => {
    const factory = freshFactory();
    const store = (await openHelperStore(factory))!;
    const a = tvOf('a', key(3), 1000);
    const b = { ...tvOf('b', key(4), 2000), name: 'Den' };
    await store.keep(a);
    await store.keep(b);
    expect(await store.rename('a', 'Living room')).toBe(true);
    expect(await store.rename('b', 'Bedroom')).toBe(true);
    expect(await store.list()).toEqual([
      { ...b, name: 'Bedroom' },
      { ...a, name: 'Living room' },
    ]);
    store.close();
    expect(await raw(factory)).toEqual([
      { ...a, name: 'Living room' },
      { ...b, name: 'Bedroom' },
    ]);
  });

  it("refuses a name that wouldn't read, an id it doesn't hold, and a record that doesn't read, writing nothing", async () => {
    const factory = freshFactory();
    const store = (await openHelperStore(factory))!;
    const a = { ...tvOf('a', key(3), 1000), name: 'Den' };
    await store.keep(a);
    for (const name of ['', '  ', ' Den', 'L'.repeat(31)]) expect(await store.rename('a', name)).toBe(false);
    expect(await store.rename('missing', 'Den')).toBe(false);
    store.close();
    const broken = { id: 'broken', name: 'Old' };
    await putRaw(factory, broken);
    const again = (await openHelperStore(factory))!;
    expect(await again.rename('broken', 'New')).toBe(false);
    again.close();
    expect(await raw(factory)).toEqual([a, broken]);
  });

  it('forgets a TV: its record goes, the others stay; forgetting one it no longer holds is done already', async () => {
    const factory = freshFactory();
    const store = (await openHelperStore(factory))!;
    const a = tvOf('a', key(3), 1000);
    const b = tvOf('b', key(4), 2000);
    await store.keep(a);
    await store.keep(b);
    expect(await store.forget('b')).toBe(true);
    expect(await store.list()).toEqual([a]);
    expect(await store.forget('b')).toBe(true);
    store.close();
    expect(await raw(factory)).toEqual([a]);
  });

  it("keeps the old record's name when the same TV is kept again, unless the new one has its own", async () => {
    const factory = freshFactory();
    const store = (await openHelperStore(factory))!;
    await store.keep({ ...tvOf('a', key(3), 1000), name: 'Den' });
    await store.keep({ ...tvOf('b', key(4), 1500), name: 'Kitchen' });
    const again = tvOf('c', key(3), 2000);
    expect(await store.keep(again)).toBe(true);
    expect(await store.list()).toEqual([{ ...again, name: 'Den' }, { ...tvOf('b', key(4), 1500), name: 'Kitchen' }]);
    const own = { ...tvOf('d', key(3), 3000), name: 'Lounge' };
    await store.keep(own);
    expect((await store.list())[0]).toEqual(own);
    store.close();
    // An old name that doesn't read isn't carried.
    await putRaw(factory, { ...tvOf('e', key(6), 4000), name: ' bad ' });
    const later = (await openHelperStore(factory))!;
    const fresh = tvOf('f', key(6), 5000);
    await later.keep(fresh);
    const kept = (await later.list())[0]!;
    expect(kept).toEqual(fresh);
    expect('name' in kept).toBe(false);
    later.close();
  });

  it('answers false when a rename or a forget can’t be written', async () => {
    const store = (await openHelperStore(freshFactory()))!;
    await store.keep(tvOf('a', key(3), 1000));
    store.close();
    expect(await store.rename('a', 'Den')).toBe(false);
    expect(await store.forget('a')).toBe(false);
  });
});
