// RELAY steps 62b and 68c "Done when", the bench: full scans of the scale guide by the extras
// worker's service. The 150 MB guide (`pnpm fixtures`) is read as the EPG worker reads it (core's
// EpgGuideReader, every live channel of the 200k playlist wanted, the full tier's window: 668,536
// programmes in 34,748 channel-day buckets, the count S6 kept on the 2020 Samsung) and stored as the
// refresh stores it (`putEpgBuckets`, ten buckets a transaction, then the commit), in fake
// IndexedDB. Then `ExtrasService.scan` reads every bucket of the guide's current generation in
// chunks and puts every title through core's `scanGuide` (`normalizeName` once, then each text's
// words): the work PLAN-2 §6.7 asks to benchmark first. Timed: one text with no cache (against a
// calibrated budget), ten texts in one pass, and a scan the cache answers. Each answer is checked
// against the load's own matching; the times are printed. Runs in `pnpm test:media` (CI job
// `media`).

import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createGunzip } from 'node:zlib';
import type { EpgBucket } from '@lablo/core';
import { EpgGuideReader, EpgWantedSet, GUIDE_SCAN_MAX, normalizeName, searchTerms } from '@lablo/core';
import type { GuideScanResult } from '@lablo/data';
import { ExtrasService, SCAN_SHIFT_MARGIN, beginEpgGeneration, commitEpgGeneration, openDatabase, putEpgBuckets } from '@lablo/data';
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
 * Ten texts for one pass (step 68d follows up to 10), words the scale guide's titles use, in both
 * languages. Generic words only: no team, league or broadcaster names (step 68f).
 */
const TEXTS = [QUERY, 'weather', 'match day', 'cartoon', 'movie', 'family', 'market close', 'الطقس', 'نشرة', 'live'];
/** The scans' time: the guide's window was cut at it. */
const AT = EPG_BENCH_NOW;
/** Guide minutes: what ended by then is left out (the service's `from`). */
const FROM = Math.floor(AT / 60_000) - SCAN_SHIFT_MARGIN;

/**
 * The budget of one text's scan with no cache, in calibrations (RELAY step 53's method). A calibration is the scan's kinds of work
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

/** One text's matches as the load found them: `channel start`, sorted as the scan sorts. */
interface Expected {
  /** Every match not ended by `FROM`. */
  readonly all: number;
  /** The `GUIDE_SCAN_MAX` soonest, by start then channel. */
  readonly kept: string[];
}

interface Loaded {
  readonly factory: IDBFactory;
  /** Programmes and buckets stored, counted as they were stored. */
  readonly programmes: number;
  readonly buckets: number;
  /** Per text of `TEXTS`, what a scan at `AT` must answer. */
  readonly expected: Expected[];
  readonly calibrationDb: IDBDatabase;
  readonly ms: number;
}

/** A scan's matches of text `t` as `channel start` (one guide). */
const keptOf = (result: GuideScanResult, t: number): string[] => result.texts[t]!.guides[0]!.matches.map((m) => `${m.channel} ${m.start}`);

/** Checks a scan of `TEXTS.slice(0, n)` against the load's own matching. */
function checkAnswer(result: GuideScanResult, n: number): void {
  expect(result.texts).toHaveLength(n);
  for (let t = 0; t < n; t++) {
    const want = loaded.expected[t]!;
    expect(result.texts[t]!.guides.map((g) => [g.epgSrc, g.gen])).toEqual([['scale', 1]]);
    expect(keptOf(result, t), TEXTS[t]).toEqual(want.kept);
    expect(result.texts[t]!.guides[0]!.capped, TEXTS[t]).toBe(want.all > GUIDE_SCAN_MAX);
  }
}

/** The guide read and stored as the EPG worker does it (see the file's comment). */
async function load(): Promise<Loaded> {
  const t = performance.now();
  const live = await parsePlaylistItems(playlist, 'live');
  const factory = freshFactory();
  const db = await openDatabase(factory);
  const gen = await beginEpgGeneration(db, 'scale');
  const reader = new EpgGuideReader({ epgSrc: 'scale', wanted: EpgWantedSet.fromItems(live), tier: 'full', nowMs: EPG_BENCH_NOW, languages: ['ar', 'en'] });
  const terms = TEXTS.map((text) => searchTerms(normalizeName(text)));
  const found: { start: number; channel: string }[][] = TEXTS.map(() => []);
  const sample: { title: string[] }[] = [];
  let pending: EpgBucket[] = [];
  let buckets = 0;
  let programmes = 0;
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
        b.title.forEach((title, i) => {
          if (b.end[i]! <= FROM) return;
          const name = normalizeName(title);
          terms.forEach((words, t) => {
            if (words.every((word) => name.indexOf(word) !== -1)) found[t]!.push({ start: b.start[i]!, channel: b.channel });
          });
        });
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
  const expected = found.map((list): Expected => {
    list.sort((a, b) => a.start - b.start || (a.channel < b.channel ? -1 : a.channel > b.channel ? 1 : 0));
    return { all: list.length, kept: list.slice(0, GUIDE_SCAN_MAX).map((m) => `${m.channel} ${m.start}`) };
  });
  return { factory, programmes, buckets, expected, calibrationDb: await calibrationStore(sample), ms: performance.now() - t };
}

let loaded: Loaded;
beforeAll(async () => {
  if (!existsSync(guide) || !existsSync(playlist)) throw new Error(`${fixtures} lacks the guide or playlist: run pnpm fixtures (pnpm verify:media does)`);
  loaded = await load();
});

/** A service with no cache yet, on the database already open: a timed scan pays no open. */
const fresh = (db: IDBDatabase): ExtrasService => new ExtrasService({ openDb: () => Promise.resolve(db) });

/** Median ms of one text's scans with no cache, as the budget's test measured them (for the ratios below). */
let oneTextMs = 0;

describe('the extras worker at scale: full scans of the 150 MB guide', () => {
  it(`reads all ${PROGRAMMES.toLocaleString('en')} programmes and finds every "${QUERY}" with no cache in ≤ ${LIMIT} calibrations`, async () => {
    expect(loaded.programmes).toBe(PROGRAMMES);
    expect(loaded.buckets).toBe(BUCKETS);
    // More than a pass keeps: the cut to the soonest is in the timed work.
    expect(loaded.expected[0]!.all).toBeGreaterThan(GUIDE_SCAN_MAX);
    const db = await openDatabase(loaded.factory);
    // A first scan, not timed: the code warm.
    const first = await fresh(db).scan({ texts: [QUERY], at: AT });
    expect({ programmes: first.programmes, buckets: first.buckets, restarts: first.restarts, cached: first.cached }).toEqual({ programmes: PROGRAMMES, buckets: BUCKETS, restarts: 0, cached: 0 });
    checkAnswer(first, 1);

    const ms: number[] = [];
    const units: number[] = [];
    const calibrations: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      collect();
      const calibrated = await calibration(loaded.calibrationDb);
      collect();
      let took = 0;
      for (let k = 0; k < SLOWDOWN; k++) {
        const service = fresh(db);
        const t = performance.now();
        const result = await service.scan({ texts: [QUERY], at: AT });
        took += performance.now() - t;
        expect(result.buckets).toBe(BUCKETS);
      }
      ms.push(took / SLOWDOWN);
      units.push(took / calibrated);
      calibrations.push(calibrated);
    }
    oneTextMs = median(ms);
    console.log(
      `guide scan, one text (150 MB guide, ${PROGRAMMES} programmes, ${BUCKETS} buckets, ${loaded.expected[0]!.all} "${QUERY}" not ended, ${GUIDE_SCAN_MAX} kept): ` +
        `${median(units).toFixed(2)} calibrations (budget ${LIMIT}; runs ${units.map((u) => u.toFixed(2)).join(' ')}), ` +
        `scan ${oneTextMs.toFixed(0)} ms (${Math.round(PROGRAMMES / (oneTextMs / 1000)).toLocaleString('en')} programmes/s), ` +
        `scans ${ms.map((m) => m.toFixed(0)).join(' ')} ms, calibration ${median(calibrations).toFixed(0)} ms (${calibrations.map((c) => c.toFixed(0)).join(' ')}), the load ${(loaded.ms / 1000).toFixed(1)} s, slowdown ${SLOWDOWN}`,
    );
    db.close();
    expect(median(units)).toBeLessThanOrEqual(LIMIT);
  }, 600_000);

  it(`scans ${TEXTS.length} texts in one pass, well under ${TEXTS.length} passes' time, and a cached scan reads nothing`, async () => {
    expect(oneTextMs).toBeGreaterThan(0);
    const db = await openDatabase(loaded.factory);
    checkAnswer(await fresh(db).scan({ texts: TEXTS, at: AT }), TEXTS.length);
    const ten: number[] = [];
    const cachedMs: number[] = [];
    for (let s = 0; s < 5; s++) {
      collect();
      const service = fresh(db);
      let t = performance.now();
      const result = await service.scan({ texts: TEXTS, at: AT });
      ten.push(performance.now() - t);
      expect(result.buckets).toBe(BUCKETS);
      // Again on the same service: every text cached for this generation.
      t = performance.now();
      const again = await service.scan({ texts: TEXTS, at: AT + 60 * 60_000 });
      cachedMs.push(performance.now() - t);
      expect({ buckets: again.buckets, programmes: again.programmes, cached: again.cached }).toEqual({ buckets: 0, programmes: 0, cached: 1 });
    }
    db.close();
    const tenMs = median(ten);
    const cached = median(cachedMs);
    console.log(
      `guide scan, ${TEXTS.length} texts in one pass: ${tenMs.toFixed(0)} ms (${(tenMs / oneTextMs).toFixed(2)}× one text's ${oneTextMs.toFixed(0)} ms; runs ${ten.map((m) => m.toFixed(0)).join(' ')}), ` +
        `matches not ended ${loaded.expected.map((e) => e.all).join(' ')}; from the cache ${cached.toFixed(1)} ms (runs ${cachedMs.map((m) => m.toFixed(1)).join(' ')})`,
    );
    // One pass: the titles are normalized once, not once per text.
    expect(tenMs).toBeLessThan(oneTextMs * 3);
    expect(cached).toBeLessThan(oneTextMs / 10);
  }, 600_000);
});
