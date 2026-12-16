/**
 * The count of wrong PINs (RELAY step 98f2) behind `QueryService.checkPin`: `most` wrong ones in a
 * row begin a wait of `wait` ms, in which none is checked. It is kept in `kv`, so the count and the
 * wait go on after the app starts again: a wrong PIN is written before it is answered, and the
 * right one, or a new PIN, deletes the record. A TV whose storage takes no write counts in memory.
 *
 * It is this TV's alone: the profile, the backup and the sync don't hold it.
 */
import { getValue, transact } from './idb';
import { STORE } from './schema';

/** The record's `kv` key: `{tries, until}`, the wrong PINs in a row and until when none is checked (`0`: no wait). */
export const PIN_TRIES_KEY = 'pin.tries';

export interface PinTries {
  /** Reads the record, once; anything that isn't one is none tried. */
  load(): Promise<void>;
  /** The ms left to wait at `now`, or `0`. */
  left(now: number): number;
  /** Counts a wrong PIN given at `now`; resolves, once written, whether a wait began. */
  wrong(now: number): Promise<boolean>;
  /** No wrong PINs any more, and no wait. */
  clear(): Promise<void>;
}

export function createPinTries(open: () => Promise<IDBDatabase>, most: number, wait: number): PinTries {
  let tries = 0;
  let until = 0;
  let loaded: Promise<void> | undefined;
  const ignore = (): void => undefined;
  const keep = (): Promise<void> =>
    open()
      .then((db) =>
        transact(db, STORE.kv, 'readwrite', (tx) => {
          const kv = tx.objectStore(STORE.kv);
          if (tries + until === 0) kv.delete(PIN_TRIES_KEY);
          else kv.put({ tries, until }, PIN_TRIES_KEY);
        }),
      )
      .catch(ignore);
  return {
    load: () =>
      (loaded ??= open()
        .then((db) => getValue<{ tries?: unknown; until?: unknown } | null>(db, STORE.kv, PIN_TRIES_KEY))
        .then((record) => {
          const t = record?.tries as number;
          const u = record?.until as number;
          // (Numbers only: `most` wrong ones are never kept, they began a wait.)
          if (Math.floor(t) === t && t >= 0 && t < most && u >= 0 && u - u === 0) {
            tries = t;
            until = u;
          }
        })
        .catch(ignore)),
    left(now) {
      // (A clock set back, or not set yet at a start: never more than a whole wait from now.)
      until = Math.min(until, now + wait);
      return Math.max(until - now, 0);
    },
    wrong(now) {
      tries += 1;
      const waits = tries >= most;
      if (waits) {
        tries = 0;
        until = now + wait;
      }
      return keep().then(() => waits);
    },
    clear() {
      if (tries + until === 0) return Promise.resolve();
      tries = until = 0;
      return keep();
    },
  };
}
