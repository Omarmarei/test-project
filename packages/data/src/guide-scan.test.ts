import type { EpgBucket, EpgProgramme } from '@lablo/core';
import { buildEpgBucket } from '@lablo/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { beginEpgGeneration, commitEpgGeneration, deleteEpgGeneration, deleteEpgSource, markEpgFailed, putEpgBuckets } from './epg-store';
import type { GuideVisit, WalkOptions } from './guide-scan';
import { GuideScanError, MAX_PASSES, SCAN_CHUNK, walkGuides } from './guide-scan';
import { openDatabase } from './idb';
import { CancelError, CancelSource } from './rpc';
import { dumpStore, freshFactory } from './test-support';

/**
 * The extras worker's walk over the guides (RELAY step 62b): every guide's current generation from
 * `epg_meta`, read-only, in chunks; a generation that changes mid-pass restarts that guide's pass.
 */

const DAY = 1440;
const D0 = 20394; // 2025-11-02, a UTC day number

let db: IDBDatabase;
beforeEach(async () => {
  db = await openDatabase(freshFactory());
});
afterEach(() => {
  db.close();
});

const prog = (start: number, title: string): EpgProgramme => ({ start, end: start + 30, title, sub: '', desc: '', category: '', episode: '', flags: 0 });
/** A bucket of `channel` on day `D0 + day` with one programme per title, 30 minutes apart. */
const bucket = (channel: string, day: number, titles: string[]): EpgBucket =>
  buildEpgBucket(
    channel,
    D0 + day,
    titles.map((t, i) => prog((D0 + day) * DAY + i * 30, t)),
    false,
  );

/** Writes and commits a generation of `epgSrc` holding `buckets`. Returns its number. */
async function guide(epgSrc: string, buckets: EpgBucket[], rank = 0): Promise<number> {
  const gen = await beginEpgGeneration(db, epgSrc, rank);
  if (buckets.length > 0) await putEpgBuckets(db, epgSrc, gen, buckets);
  await commitEpgGeneration(db, epgSrc, gen, 1_000, { rank });
  return gen;
}

/** A visit that keeps what it was shown as `channel/day:title,title`. */
function recorder(): (g: { epgSrc: string; gen: number }) => GuideVisit<string[]> {
  return () => {
    const seen: string[] = [];
    return {
      bucket: (b) => {
        seen.push(`${b.channel}/${b.day - D0}:${b.title.join(',')}`);
      },
      end: () => seen,
    };
  };
}

/** Options whose checkpoint counts its calls and runs `at(n)` before letting the walk go on. */
function counted(at: (n: number) => Promise<void> | void = () => undefined, extra: Partial<WalkOptions> = {}): { options: WalkOptions; calls: () => number } {
  let n = 0;
  return {
    options: {
      ...extra,
      checkpoint: async () => {
        n++;
        await at(n);
      },
    },
    calls: () => n,
  };
}

describe('walkGuides', () => {
  it("reads every bucket of each guide's current generation, the guides in rank order, the buckets by channel then day", async () => {
    await guide('g', [bucket('b', 1, ['B1']), bucket('a', 0, ['A0', 'A0b']), bucket('a', 1, ['A1'])], 1);
    await guide('h', [bucket('z', 0, ['Z0'])], 0);
    const walk = await walkGuides(db, recorder());
    expect(walk.guides).toEqual([
      { epgSrc: 'h', gen: 1, found: ['z/0:Z0'] },
      { epgSrc: 'g', gen: 1, found: ['a/0:A0,A0b', 'a/1:A1', 'b/1:B1'] },
    ]);
    expect(walk.buckets).toBe(4);
    expect(walk.restarts).toBe(0);
  });

  it('orders guides of the same rank by their id', async () => {
    await guide('m', [bucket('a', 0, ['M'])], 0);
    await guide('k', [bucket('a', 0, ['K'])], 0);
    const walk = await walkGuides(db, recorder());
    expect(walk.guides.map((g) => g.epgSrc)).toEqual(['k', 'm']);
  });

  it('reads only the active generation: not an older one still stored, nor one being built', async () => {
    const old = await guide('g', [bucket('a', 0, ['OLD'])]);
    await guide('g', [bucket('a', 0, ['NEW'])]);
    // A refresh is writing the next one.
    const building = await beginEpgGeneration(db, 'g');
    await putEpgBuckets(db, 'g', building, [bucket('a', 0, ['BUILDING'])]);
    const walk = await walkGuides(db, recorder());
    expect(old).toBe(1);
    expect(walk.guides).toEqual([{ epgSrc: 'g', gen: 2, found: ['a/0:NEW'] }]);
  });

  it('skips a guide with nothing stored yet (generation 0: never read, or its first read failed)', async () => {
    await markEpgFailed(db, 'failed', 1_000, 0, { code: 'http', status: 404 });
    await beginEpgGeneration(db, 'first');
    await guide('g', [bucket('a', 0, ['G'])]);
    const walk = await walkGuides(db, recorder());
    expect(walk.guides.map((g) => g.epgSrc)).toEqual(['g']);
  });

  it('gives a guide whose generation holds no buckets an empty pass, and no guides at all an empty walk', async () => {
    expect(await walkGuides(db, recorder())).toEqual({ guides: [], buckets: 0, restarts: 0 });
    await guide('g', []);
    expect(await walkGuides(db, recorder())).toEqual({ guides: [{ epgSrc: 'g', gen: 1, found: [] }], buckets: 0, restarts: 0 });
  });

  it(`reads ${SCAN_CHUNK} buckets per chunk by default, with a checkpoint before each chunk`, async () => {
    const many: EpgBucket[] = [];
    for (let i = 0; i < SCAN_CHUNK * 2 + 1; i++) many.push(bucket(`c${String(i).padStart(3, '0')}`, 0, [`T${i}`]));
    await guide('g', many);
    const c = counted();
    const walk = await walkGuides(db, recorder(), c.options);
    expect(walk.buckets).toBe(SCAN_CHUNK * 2 + 1);
    expect(walk.guides[0]!.found).toHaveLength(SCAN_CHUNK * 2 + 1);
    expect(walk.guides[0]!.found[SCAN_CHUNK * 2]).toBe(`c${String(SCAN_CHUNK * 2).padStart(3, '0')}/0:T${SCAN_CHUNK * 2}`);
    // Three chunks, the last one short.
    expect(c.calls()).toBe(3);
  });

  it('reads every bucket once whatever the chunk size, a full last chunk included', async () => {
    const six = ['a', 'b', 'c'].flatMap((ch) => [bucket(ch, 0, [`${ch}0`]), bucket(ch, 1, [`${ch}1`])]);
    await guide('g', six);
    const expected = ['a/0:a0', 'a/1:a1', 'b/0:b0', 'b/1:b1', 'c/0:c0', 'c/1:c1'];
    for (const [chunk, chunks] of [
      [1, 7],
      [2, 4],
      [3, 3],
      [4, 2],
      [6, 2],
      [7, 1],
    ] as const) {
      const c = counted(undefined, { chunk });
      const walk = await walkGuides(db, recorder(), c.options);
      expect(walk.guides[0]!.found, `chunk ${chunk}`).toEqual(expected);
      expect(walk.buckets, `chunk ${chunk}`).toBe(6);
      // A full last chunk needs one more (empty) read to know it was the last.
      expect(c.calls(), `chunk ${chunk}`).toBe(chunks);
    }
  });

  it("restarts a guide's pass on its new generation when a refresh commits one mid-pass, keeping the other guides' passes", async () => {
    await guide('h', [bucket('z', 0, ['Z0'])], 0);
    await guide('g', [bucket('a', 0, ['A-old']), bucket('b', 0, ['B-old']), bucket('c', 0, ['C-old'])], 1);
    // h's one chunk (1), its empty end (2), g's first chunk (3); then, before g's second, the refresh commits and deletes the old generation.
    const c = counted(
      async (n) => {
        if (n !== 4) return;
        await guide('g', [bucket('a', 0, ['A-new']), bucket('d', 0, ['D-new'])], 1);
        await deleteEpgGeneration(db, 'g', 1);
      },
      { chunk: 1 },
    );
    const walk = await walkGuides(db, recorder(), c.options);
    expect(walk.guides).toEqual([
      { epgSrc: 'h', gen: 1, found: ['z/0:Z0'] },
      { epgSrc: 'g', gen: 2, found: ['a/0:A-new', 'd/0:D-new'] },
    ]);
    expect(walk.restarts).toBe(1);
    // h's 1, g's first old one, then g's 2 new ones.
    expect(walk.buckets).toBe(4);
  });

  it("reads nothing of a guide whose visit skips it (step 68c: cached), answering its end in the guide's place", async () => {
    await guide('h', [bucket('z', 0, ['Z0'])], 0);
    await guide('g', [bucket('a', 0, ['A0']), bucket('b', 0, ['B0'])], 1);
    await guide('k', [bucket('y', 0, ['Y0'])], 2);
    const record = recorder();
    const c = counted();
    const walk = await walkGuides(db, (g) => (g.epgSrc === 'g' ? { skip: true, bucket: () => expect.unreachable('a skipped guide is read'), end: () => [`cached ${g.epgSrc} ${g.gen}`] } : record(g)), c.options);
    expect(walk.guides).toEqual([
      { epgSrc: 'h', gen: 1, found: ['z/0:Z0'] },
      { epgSrc: 'g', gen: 1, found: ['cached g 1'] },
      { epgSrc: 'k', gen: 1, found: ['y/0:Y0'] },
    ]);
    // h's and k's buckets only, and only their chunks' checkpoints.
    expect(walk.buckets).toBe(2);
    expect(c.calls()).toBe(2);
  });

  it("tells each pass its generation's commit time, on a restart too", async () => {
    const first = await beginEpgGeneration(db, 'g', 0);
    await putEpgBuckets(db, 'g', first, [bucket('a', 0, ['A-old']), bucket('b', 0, ['B-old'])]);
    await commitEpgGeneration(db, 'g', first, 5_000, { rank: 0 });
    const passes: string[] = [];
    const c = counted(
      async (n) => {
        if (n !== 2) return;
        const next = await beginEpgGeneration(db, 'g', 0);
        await putEpgBuckets(db, 'g', next, [bucket('a', 0, ['A-new'])]);
        await commitEpgGeneration(db, 'g', next, 7_000, { rank: 0 });
      },
      { chunk: 1 },
    );
    const record = recorder();
    await walkGuides(
      db,
      (g) => {
        passes.push(`${g.epgSrc} ${g.gen} ${g.updatedAt}`);
        return record(g);
      },
      c.options,
    );
    expect(passes).toEqual(['g 1 5000', 'g 2 7000']);
  });

  it('skips a restarted pass whose new generation the visit skips', async () => {
    await guide('g', [bucket('a', 0, ['A-old']), bucket('b', 0, ['B-old'])]);
    const c = counted(
      async (n) => {
        if (n === 2) await guide('g', [bucket('a', 0, ['A-new'])]);
      },
      { chunk: 1 },
    );
    const record = recorder();
    const walk = await walkGuides(db, (g) => (g.gen === 2 ? { skip: true, bucket: () => expect.unreachable('a skipped pass is read'), end: () => ['cached 2'] } : record(g)), c.options);
    expect(walk.guides).toEqual([{ epgSrc: 'g', gen: 2, found: ['cached 2'] }]);
    expect(walk.restarts).toBe(1);
    expect(walk.buckets).toBe(1);
    expect(c.calls()).toBe(2);
  });

  it('restarts on a new generation even while the old one is still stored (the meta decides, not what is left)', async () => {
    await guide('g', [bucket('a', 0, ['A-old']), bucket('b', 0, ['B-old'])]);
    const c = counted(
      async (n) => {
        // Committed, the old generation not deleted yet.
        if (n === 2) await guide('g', [bucket('a', 0, ['A-new'])]);
      },
      { chunk: 1 },
    );
    const walk = await walkGuides(db, recorder(), c.options);
    expect(walk.guides).toEqual([{ epgSrc: 'g', gen: 2, found: ['a/0:A-new'] }]);
    expect(walk.restarts).toBe(1);
  });

  it('drops a guide deleted mid-pass, and keeps going with the next one', async () => {
    await guide('g', [bucket('a', 0, ['A']), bucket('b', 0, ['B'])], 0);
    await guide('h', [bucket('z', 0, ['Z'])], 1);
    const c = counted(
      async (n) => {
        if (n === 2) await deleteEpgSource(db, 'g');
      },
      { chunk: 1 },
    );
    const walk = await walkGuides(db, recorder(), c.options);
    expect(walk.guides).toEqual([{ epgSrc: 'h', gen: 1, found: ['z/0:Z'] }]);
    expect(walk.restarts).toBe(0);
  });

  it(`gives up with a GuideScanError after ${MAX_PASSES} passes over a guide that keeps changing`, async () => {
    await guide('g', [bucket('a', 0, ['A0']), bucket('b', 0, ['B0'])]);
    let next = 1;
    // Each pass's second chunk finds a newer generation.
    const c = counted(
      async (n) => {
        if (n % 2 === 0) await guide('g', [bucket('a', 0, [`A${next++}`]), bucket('b', 0, ['B'])]);
      },
      { chunk: 1 },
    );
    const failure = walkGuides(db, recorder(), c.options);
    await expect(failure).rejects.toBeInstanceOf(GuideScanError);
    await expect(failure).rejects.toMatchObject({ code: 'swapped', epgSrc: 'g' });
    // MAX_PASSES passes, each stopped by a newer generation.
    expect(next).toBe(MAX_PASSES + 1);
  });

  it(`finishes a pass started on the ${MAX_PASSES}th try`, async () => {
    await guide('g', [bucket('a', 0, ['A0']), bucket('b', 0, ['B0'])]);
    let swaps = 0;
    const c = counted(
      async (n) => {
        if (n % 2 === 0 && swaps < MAX_PASSES - 1) {
          swaps++;
          await guide('g', [bucket('a', 0, [`A${swaps}`])]);
        }
      },
      { chunk: 1 },
    );
    const walk = await walkGuides(db, recorder(), c.options);
    expect(walk.guides).toEqual([{ epgSrc: 'g', gen: MAX_PASSES, found: [`a/0:A${MAX_PASSES - 1}`] }]);
    expect(walk.restarts).toBe(MAX_PASSES - 1);
  });

  it('stops with CancelError when cancelled between chunks, and never starts when cancelled before', async () => {
    await guide('g', [bucket('a', 0, ['A']), bucket('b', 0, ['B'])]);
    const source = new CancelSource();
    let visited = 0;
    const visit = (): GuideVisit<number> => ({
      bucket: () => {
        visited++;
      },
      end: () => visited,
    });
    const c = counted(
      (n) => {
        if (n === 2) {
          source.cancel();
          source.token.throwIfCancelled();
        }
      },
      { chunk: 1, token: source.token },
    );
    await expect(walkGuides(db, visit, c.options)).rejects.toBeInstanceOf(CancelError);
    expect(visited).toBe(1);
    const cancelled = new CancelSource();
    cancelled.cancel();
    await expect(walkGuides(db, visit, { token: cancelled.token })).rejects.toBeInstanceOf(CancelError);
    expect(visited).toBe(1);
  });

  it('reads no further chunk once cancelled, even after a checkpoint that resolves', async () => {
    await guide('g', [bucket('a', 0, ['A']), bucket('b', 0, ['B'])]);
    const source = new CancelSource();
    let visited = 0;
    const visit = (): GuideVisit<number> => ({
      bucket: () => {
        visited++;
      },
      end: () => visited,
    });
    await expect(walkGuides(db, visit, { chunk: 1, token: source.token, checkpoint: () => (visited === 1 && source.cancel(), Promise.resolve()) })).rejects.toBeInstanceOf(CancelError);
    expect(visited).toBe(1);
  });

  it('rejects a walk cancelled before it starts, even with no guide to read', async () => {
    const cancelled = new CancelSource();
    cancelled.cancel();
    await expect(walkGuides(db, recorder(), { token: cancelled.token })).rejects.toBeInstanceOf(CancelError);
  });

  it('passes the token to the checkpoint (the throttle stops on it)', async () => {
    await guide('g', [bucket('a', 0, ['A'])]);
    const source = new CancelSource();
    const seen: unknown[] = [];
    await walkGuides(db, recorder(), { token: source.token, checkpoint: (token) => (seen.push(token), Promise.resolve()) });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((t) => t === source.token)).toBe(true);
  });

  it('writes nothing: the guide stores are the same after a walk', async () => {
    await guide('g', [bucket('a', 0, ['A']), bucket('b', 1, ['B'])]);
    const before = JSON.stringify([await dumpStore(db, 'epg_meta'), await dumpStore(db, 'epg_buckets')]);
    await walkGuides(db, recorder(), { chunk: 1 });
    expect(JSON.stringify([await dumpStore(db, 'epg_meta'), await dumpStore(db, 'epg_buckets')])).toBe(before);
  });
});
