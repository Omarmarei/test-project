// RELAY step 62b "Done when", the bench: one full scan of the scale guide by the extras worker's
// service. The 150 MB guide (`pnpm fixtures`) is read as the EPG worker reads it (core's
// EpgGuideReader, every live channel of the 200k playlist wanted, the full tier's window: 668,536
// programmes in 34,748 channel-day buckets, the count S6 kept on the 2020 Samsung) and stored as the
// refresh stores it (`putEpgBuckets`, ten buckets a transaction, then the commit), in fake
// IndexedDB. Then `ExtrasService.scan` reads every bucket of the guide's current generation in
// chunks, puts every title through `normalizeName` and counts the ones holding the query: the
// step-62b stand-in for step 68c's scan, and the work PLAN-2 §6.7 asks to benchmark first. Its
// counts are checked against the load's own, its time against a budget; the times are printed.
// Runs in `pnpm test:media` (CI job `media`).

import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createGunzip } from 'node:zlib';
import type { EpgBucket } from '@lablo/core';
import { EpgGuideReader, EpgWantedSet, normalizeName, searchTerms } from '@lablo/core';
import { ExtrasService, beginEpgGeneration, commitEpgGeneration, openDatabase, putEpgBuckets } from '@lablo/data';
import { beforeAll, describe, expect, it } from 'vitest';
import { freshFactory } from '../packages/data/src/test-support';
import { EPG_BENCH_NOW, parsePlaylistItems } from '../tools/bench/src/suites';

const fixtures = process.env['LABLO_FIXTURES_DIR'] ?? join(import.meta.dirname, '..', '.cache', 'fixtures');
const guide = join(fixtures, 'xmltv-150mb.xml.gz');
const playlist = join(fixtures, 'playlist.m3u');
/** What the full tier keeps of the 150 MB guide with every channel wanted (S6 on the 2020 Samsung: 668,536). */
const PROGRAMMES = 668_536;
const BUCKETS = 34_748;
const QUERY = 'news';

/**
 * The budget, in calibrations (RELAY step 53's method). A calibration is the scan's kinds of work
 * in this file's own code, timed in the same process just before each measured scan: a quarter of
 * the guide's buckets (`CALIBRATION_SHARE`), stored at the start in a fake IndexedDB store of their
 * own, read back 100 at a time, each read in its own transaction (the structured clone and the
 * transactions the scan's reads pay), and each title folded (`NFKD`, lower case, as
 * `normalizeName` begins) and searched. A slow or busy machine slows both alike, so the budget
 * holds the scan's speed against the machine's. The figure is the median of `SAMPLES` scans, each
 * scan's time over its own calibration's.
 *
 * Measured 2026-11-28 on this project's desktop (16 cores) and on CI's media job (PR #211), median of
 * 9 (the runs' spread):
 *
 *   desktop idle            21.2 calibrations (18.9–23.9); the scan 1,246 ms, a calibration 57 ms
 *   desktop, 14 cores busy  16.0 (13.8–17.3); the scan 1,738 ms, a calibration 109 ms
 *   CI's runner             12.5 (9.2–15.8); the scan 2,552 ms, a calibration 218 ms
 *   `LABLO_SLOWDOWN=3`, desktop idle   57.7 (48.5–72.4); on CI about 37.5 (3 × 12.5)
 *
 * The budget sits between the slowest machine at speed (the desktop, 24 at most) and the fastest
 * at 3× (CI, about 37.5), so a scan made 3× slower fails on both while a busy machine passes. A
 * first calibration of an eighth of the buckets, read in one transaction and folded by a character
 * loop, swung 19–47: too unlike the scan. A first budget of 36 sat too near CI's 3×.
 */
const LIMIT = 30;
const SAMPLES = 9;
const CALIBRATION_SHARE = 4;
/**
 * Runs each timed scan this many times, as code that many times slower would. With 3 the budget
 * fails: the check that it isn't blind
 * (`LABLO_SLOWDOWN=3 pnpm test:media test/guide-scan-150mb.media.test.ts`).
 */
const SLOWDOWN = Number(process.env['LABLO_SLOWDOWN'] ?? '1');

/** A full collection before each calibration and each scan, so neither pays for the other's garbage. */
setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc') as () => void;

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** The calibration's own store: every `CALIBRATION_SHARE`th bucket's titles. */
async function calibrationStore(buckets: readonly { title: string[] }[]): Promise<IDBDatabase> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = freshFactory().open('calibration', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('records');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    const store = tx.objectStore('records');
    buckets.forEach((b, i) => store.put({ title: b.title }, i));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return db;
}

/** Records `from` to `from + 99` of the calibration's store, in a transaction of their own. */
function hundred(db: IDBDatabase, from: number): Promise<{ title: string[] }[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction('records', 'readonly').objectStore('records').getAll(IDBKeyRange.lowerBound(from), 100);
    request.onsuccess = () => resolve(request.result as { title: string[] }[]);
    request.onerror = () => reject(request.error);
  });
}

/** One calibration, in ms: the store read back 100 records at a time, every title folded and searched. */
async function calibration(db: IDBDatabase): Promise<number> {
  const t = performance.now();
  let found = 0;
  for (let from = 0; ; from += 100) {
    const records = await hundred(db, from);
    for (const r of records) for (const title of r.title) if (title.normalize('NFKD').toLowerCase().indexOf(QUERY) !== -1) found++;
    if (records.length < 100) break;
  }
  const ms = performance.now() - t;
  expect(found).toBeGreaterThan(0);
  return ms;
}

interface Loaded {
  readonly factory: IDBFactory;
  /** Programmes and buckets stored, and the titles holding the query, counted as they were stored. */
  readonly programmes: number;
  readonly buckets: number;
  readonly matched: number;
  readonly calibrationDb: IDBDatabase;
  readonly ms: number;
}

/** The guide read and stored as the EPG worker does it (see the file's comment). */
async function load(): Promise<Loaded> {
  const t = performance.now();
  const live = await parsePlaylistItems(playlist, 'live');
  const factory = freshFactory();
  const db = await openDatabase(factory);
  const gen = await beginEpgGeneration(db, 'scale');
  const reader = new EpgGuideReader({ epgSrc: 'scale', wanted: EpgWantedSet.fromItems(live), tier: 'full', nowMs: EPG_BENCH_NOW, languages: ['ar', 'en'] });
  const terms = searchTerms(normalizeName(QUERY));
  const sample: { title: string[] }[] = [];
  let pending: EpgBucket[] = [];
  let buckets = 0;
  let programmes = 0;
  let matched = 0;
  const store = async (all: boolean): Promise<void> => {
    while (pending.length >= 10 || (all && pending.length > 0)) {
      const batch = pending.slice(0, 10);
      pending = pending.slice(10);
      for (const b of batch) {
        // (The 150 MB guide is in time order: no fragment to merge into a stored bucket.)
        expect(b.merge).toBe(false);
        if (buckets % CALIBRATION_SHARE === 0) sample.push({ title: b.title });
        buckets++;
        programmes += b.title.length;
        for (const title of b.title) if (terms.every((term) => normalizeName(title).indexOf(term) !== -1)) matched++;
      }
      await putEpgBuckets(db, 'scale', gen, batch);
    }
  };
  const decoder = new TextDecoder();
  for await (const chunk of createReadStream(guide).pipe(createGunzip())) {
    pending.push(...reader.push(decoder.decode(chunk as Uint8Array, { stream: true })));
    await store(false);
  }
  pending.push(...reader.push(decoder.decode()), ...reader.end());
  await store(true);
  await commitEpgGeneration(db, 'scale', gen, EPG_BENCH_NOW);
  db.close();
  expect(reader.report().programmes.kept).toBe(PROGRAMMES);
  return { factory, programmes, buckets, matched, calibrationDb: await calibrationStore(sample), ms: performance.now() - t };
}

let loaded: Loaded;
beforeAll(async () => {
  if (!existsSync(guide) || !existsSync(playlist)) throw new Error(`${fixtures} lacks the guide or playlist: run pnpm fixtures (pnpm verify:media does)`);
  loaded = await load();
});

describe('the extras worker at scale: one full scan of the 150 MB guide', () => {
  it(`reads all ${PROGRAMMES.toLocaleString('en')} programmes and finds every "${QUERY}" in ≤ ${LIMIT} calibrations`, async () => {
    expect(loaded.programmes).toBe(PROGRAMMES);
    expect(loaded.buckets).toBe(BUCKETS);
    const service = new ExtrasService({ openDb: () => openDatabase(loaded.factory) });
    // A first scan, not timed: the database opened, the code warm.
    const first = await service.scan({ query: QUERY });
    expect(first).toEqual({ guides: [{ epgSrc: 'scale', gen: 1, programmes: PROGRAMMES, matched: loaded.matched }], programmes: PROGRAMMES, matched: loaded.matched, buckets: BUCKETS, restarts: 0 });
    expect(loaded.matched).toBeGreaterThan(1_000);

    const ms: number[] = [];
    const units: number[] = [];
    const calibrations: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      collect();
      const calibrated = await calibration(loaded.calibrationDb);
      collect();
      let took = 0;
      for (let k = 0; k < SLOWDOWN; k++) {
        const t = performance.now();
        const result = await service.scan({ query: QUERY });
        took += performance.now() - t;
        expect(result.matched).toBe(loaded.matched);
      }
      ms.push(took / SLOWDOWN);
      units.push(took / calibrated);
      calibrations.push(calibrated);
    }
    const scanMs = median(ms);
    console.log(
      `guide scan (150 MB guide, ${PROGRAMMES} programmes, ${BUCKETS} buckets, ${loaded.matched} "${QUERY}"): ` +
        `${median(units).toFixed(2)} calibrations (budget ${LIMIT}; runs ${units.map((u) => u.toFixed(2)).join(' ')}), ` +
        `scan ${scanMs.toFixed(0)} ms (${Math.round(PROGRAMMES / (scanMs / 1000)).toLocaleString('en')} programmes/s), ` +
        `scans ${ms.map((m) => m.toFixed(0)).join(' ')} ms, calibration ${median(calibrations).toFixed(0)} ms (${calibrations.map((c) => c.toFixed(0)).join(' ')}), the load ${(loaded.ms / 1000).toFixed(1)} s, slowdown ${SLOWDOWN}`,
    );
    expect(median(units)).toBeLessThanOrEqual(LIMIT);
  }, 600_000);
});
