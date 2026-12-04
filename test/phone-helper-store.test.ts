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
