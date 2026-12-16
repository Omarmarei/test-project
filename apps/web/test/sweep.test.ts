import { afterEach, describe, expect, it, vi } from 'vitest';
import { BLOBS_AT_ONCE, deleteBlobs, sweepOnTheWay } from '../src/server/sweep';

/**
 * What the sweeps of rows with files share (RELAY step 98d2). Each sweep's own rules are in
 * pair.web, backup.web and sync.web.
 */
const keys = (count: number): string[] => Array.from({ length: count }, (_, i) => `k${i}`);

afterEach(() => vi.restoreAllMocks());

describe('deleteBlobs', () => {
  it('deletes ten files at a time, the next ten once those are done', async () => {
    expect(BLOBS_AT_ONCE).toBe(10);
    let open = 0;
    let most = 0;
    const deleted: string[] = [];
    const store = {
      delete: async (key: string): Promise<void> => {
        open += 1;
        most = Math.max(most, open);
        await new Promise((resolve) => setTimeout(resolve, 1));
        deleted.push(key);
        open -= 1;
      },
    };
    expect(await deleteBlobs(store, keys(25))).toStrictEqual({ gone: keys(25), error: null });
    expect(most).toBe(10);
    expect(deleted).toStrictEqual(keys(25));
  });

  it('starts no other ten after one that failed, and says which files went and the first error', async () => {
    const asked: string[] = [];
    const store = {
      delete: (key: string): Promise<void> => {
        asked.push(key);
        return key === 'k12' || key === 'k15' ? Promise.reject(new Error(`no ${key}`)) : Promise.resolve();
      },
    };
    const { gone, error } = await deleteBlobs(store, keys(40));
    expect(asked).toStrictEqual(keys(20));
    expect(gone).toStrictEqual(keys(20).filter((key) => key !== 'k12' && key !== 'k15'));
    expect((error as Error).message).toBe('no k12');
  });

  it('says it failed when a store refuses with no reason', async () => {
    const { gone, error } = await deleteBlobs({ delete: () => Promise.reject(undefined) }, ['a']);
    expect(gone).toStrictEqual([]);
    expect(error).toBeInstanceOf(Error);
  });

  it('asks nothing for no files', async () => {
    const remove = vi.fn(() => Promise.resolve());
    expect(await deleteBlobs({ delete: remove }, [])).toStrictEqual({ gone: [], error: null });
    expect(remove).not.toHaveBeenCalled();
  });
});

describe('sweepOnTheWay', () => {
  it('waits for the sweep, and logs nothing when it ends well', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let done = false;
    await sweepOnTheWay('pair', async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      done = true;
    });
    expect(done).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it('logs a failure by its route and its error’s kind alone, and lets the caller go on', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(sweepOnTheWay('pair', () => Promise.reject(new TypeError('https://files.example/secret')))).resolves.toBeUndefined();
    expect(errors.mock.calls).toStrictEqual([['pair: the sweep failed (TypeError)']]);
  });
});
