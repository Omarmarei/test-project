/**
 * The phone's helper store (RELAY step 79a3, ADR-017 "The family helper"): the TVs this phone
 * helps, in IndexedDB `lablo-helper`, store `tvs`, one record per TV under a random id: this
 * phone's key pair for that TV (`sk`, `pk`), the TV's helper key from its `trusted` answer
 * (`tvKey`, 79b's room key), its platform, its door's name (`door`, step 79b2a: where the phone
 * knocks) and when it was kept. Keys are base64url. Step 79c's page lists them.
 *
 * A browser that won't open it (no IndexedDB, storage refused, a private window that blocks it)
 * gets no store: the page then sends nothing. A TV kept again (its `tvKey`) replaces its record in
 * the same transaction, so a phone keeps one record per TV. A record that doesn't read as one is
 * left out of the list.
 *
 * The TV's name (step 79c1) lives only here: an optional `name`, set by the helper's page's
 * "Rename" (the page shows the platform's name without one). A record whose name doesn't read
 * reads without it, and the database stays v1. A TV kept again keeps its old record's name.
 * "Forget" deletes the record: the TV keeps this phone until it is removed there.
 */
import { fromBase64Url } from '@lablo/crypto';
import type { RelayTvPlatform } from '@lablo/protocol/relay-frames';
import { RELAY_HELPER_NAME_MAX, RELAY_TV_PLATFORMS } from '@lablo/protocol/relay-frames';

export const HELPER_DB = 'lablo-helper';
export const HELPER_DB_VERSION = 1;
export const HELPER_TVS = 'tvs';

/** A TV this phone helps. */
export interface HelperTv {
  readonly id: string;
  /** This phone's key pair for this TV (one per TV, so two TVs can't tell they share a helper). */
  readonly sk: string;
  readonly pk: string;
  /** The TV's helper public key, from its `trusted`. */
  readonly tvKey: string;
  readonly tv: RelayTvPlatform;
  /** The TV's door's name, from its `trusted` (step 79b2a): where this phone knocks, 16 bytes. */
  readonly door: string;
  /** When the TV kept this phone, on the phone's clock (ms). */
  readonly added: number;
  /** The helper's name for this TV (step 79c1): 1 to `RELAY_HELPER_NAME_MAX` characters, trimmed. */
  readonly name?: string;
}

export interface HelperStore {
  /** Keeps `tv` in place of any record of the same TV (and that record's name, when `tv` has none): false when it couldn't be written. */
  keep(tv: HelperTv): Promise<boolean>;
  /** The TVs, the last kept first; empty when they can't be read. */
  list(): Promise<HelperTv[]>;
  /** Names the TV `id` (step 79c1): false for a name that wouldn't read, a TV it doesn't hold, or a failed write. */
  rename(id: string, name: string): Promise<boolean>;
  /** Forgets the TV `id` (step 79c1): false when it couldn't be written. */
  forget(id: string): Promise<boolean>;
  close(): void;
}

const isKey = (value: unknown): value is string => typeof value === 'string' && fromBase64Url(value)?.length === 32;
const isDoor = (value: unknown): value is string => typeof value === 'string' && fromBase64Url(value)?.length === 16;
/** A TV's name as the page writes it: trimmed, 1 to `RELAY_HELPER_NAME_MAX` characters. */
const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= RELAY_HELPER_NAME_MAX && value.trim() === value;

/** The record as the list gives it: without a name that doesn't read. */
function readTv(tv: HelperTv): HelperTv {
  if (!('name' in tv) || isName(tv.name)) return tv;
  const { name: _name, ...rest } = tv;
  return rest;
}

/** Runs `work` in one transaction on the store: true once it completes, false when it fails or `work` says so. */
function write(db: IDBDatabase, work: (tvs: IDBObjectStore, refuse: () => void) => void): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(HELPER_TVS, 'readwrite');
      let refused = false;
      work(tx.objectStore(HELPER_TVS), () => {
        refused = true;
      });
      tx.oncomplete = () => resolve(!refused);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function isHelperTv(value: unknown): value is HelperTv {
  if (typeof value !== 'object' || value === null) return false;
  const tv = value as Record<string, unknown>;
  return (
    typeof tv.id === 'string' &&
    isKey(tv.sk) &&
    isKey(tv.pk) &&
    isKey(tv.tvKey) &&
    (RELAY_TV_PLATFORMS as readonly unknown[]).includes(tv.tv) &&
    isDoor(tv.door) &&
    Number.isFinite(tv.added)
  );
}

function storeOf(db: IDBDatabase): HelperStore {
  return {
    keep: (tv) =>
      write(db, (tvs) => {
        const all = tvs.getAll();
        all.onsuccess = () => {
          let kept = tv;
          // Every record has its key at `id` (the store's keyPath); the put after a delete of the same id wins.
          for (const old of all.result as ReadonlyArray<{ readonly id: IDBValidKey; readonly tvKey?: unknown; readonly name?: unknown }>) {
            if (old.tvKey !== tv.tvKey) continue;
            tvs.delete(old.id);
            // Asking the TV again keeps the helper's name for it.
            if (kept.name === undefined && isName(old.name)) kept = { ...tv, name: old.name };
          }
          tvs.put(kept);
        };
      }),
    list: () =>
      new Promise<HelperTv[]>((resolve) => {
        try {
          const all = db.transaction(HELPER_TVS, 'readonly').objectStore(HELPER_TVS).getAll();
          all.onsuccess = () => resolve((all.result as unknown[]).filter(isHelperTv).map(readTv).sort((a, b) => b.added - a.added));
          all.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      }),
    rename: (id, name) =>
      isName(name)
        ? write(db, (tvs, refuse) => {
            const got = tvs.get(id);
            got.onsuccess = () => {
              const old: unknown = got.result;
              if (isHelperTv(old)) tvs.put({ ...old, name });
              else refuse();
            };
          })
        : Promise.resolve(false),
    forget: (id) => write(db, (tvs) => void tvs.delete(id)),
    close: () => db.close(),
  };
}

/** Opens the store, or null where the browser has no IndexedDB or won't open it. */
export function openHelperStore(factory: IDBFactory | null): Promise<HelperStore | null> {
  return new Promise((resolve) => {
    if (factory === null) {
      resolve(null);
      return;
    }
    try {
      const open = factory.open(HELPER_DB, HELPER_DB_VERSION);
      open.onupgradeneeded = () => {
        open.result.createObjectStore(HELPER_TVS, { keyPath: 'id' });
      };
      open.onsuccess = () => resolve(storeOf(open.result));
      // Version 1 upgrades only a database that isn't there yet, so no open connection can block it.
      open.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
