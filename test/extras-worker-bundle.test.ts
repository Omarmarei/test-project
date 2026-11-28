// The extras worker as the TV runs it (RELAY step 62b): `packages/data/src/extras.worker.ts` bundled
// by the TV pipeline (Rollup IIFE, Babel chrome 68, core-js, the ES2019 gate), checked against the
// worker budget, then started in a fresh realm that stands in for a Chromium 68 worker (none of
// the newer APIs Chromium 68 lacks, no `globalThis`, no code generation). IndexedDB is
// fake-indexeddb holding two guides as the EPG worker writes them; a UI-side ExtrasClient scans
// them, with Arabic titles, through a busy pause and a guide refreshed between two scans.
import { join } from 'node:path';
import vm from 'node:vm';
import { buildEpgBucket } from '@lablo/core';
import type { EpgBucket } from '@lablo/core';
import { beginEpgGeneration, commitEpgGeneration, createExtrasClient, openDatabase, putEpgBuckets } from '@lablo/data';
import { describe, expect, it } from 'vitest';
import { freshFactory } from '../packages/data/src/test-support';
import { checkBudget, formatBudget } from '../tools/build/src/budgets';
import { bundleIife } from '../tools/build/src/bundle';
import { CHROMIUM_68_MISSING, pipe } from './realm-support';

const DAY = 20394;
const bucket = (channel: string, titles: string[]): EpgBucket =>
  buildEpgBucket(
    channel,
    DAY,
    titles.map((title, i) => ({ start: DAY * 1440 + i * 60, end: DAY * 1440 + i * 60 + 60, title, sub: '', desc: '', category: '', episode: '', flags: 0 })),
    false,
  );

describe('the bundled extras worker', () => {
  it('builds to gated Chromium 68 code within the worker budget and scans the guides in IndexedDB', async () => {
    const input = join(import.meta.dirname, '..', 'packages', 'data', 'src', 'extras.worker.ts');
    const { code } = await bundleIife({ input, platform: 'tizen', label: 'extras.worker.js' });
    const budget = checkBudget('extras.worker.js', 'worker', code);
    console.log(formatBudget(budget));
    expect(budget.ok).toBe(true);

    const factory = freshFactory();
    const db = await openDatabase(factory);
    for (const [epgSrc, rank, buckets] of [
      ['g', 1, [bucket('a', ['Evening News', 'Film']), bucket('b', ['نشرة الأخبار'])]],
      ['h', 0, [bucket('z', ['News at Ten'])]],
    ] as const) {
      const gen = await beginEpgGeneration(db, epgSrc, rank);
      await putEpgBuckets(db, epgSrc, gen, [...buckets]);
      await commitEpgGeneration(db, epgSrc, gen, 1_000, { rank });
    }

    const [workerPort, uiPort] = pipe();
    const realm = vm.createContext(
      {
        postMessage: workerPort.postMessage,
        addEventListener: workerPort.addEventListener,
        removeEventListener: workerPort.removeEventListener,
        indexedDB: factory,
        IDBKeyRange,
        setTimeout,
        clearTimeout,
      },
      { codeGeneration: { strings: false, wasm: false } },
    );
    vm.runInContext('var self = this;', realm);
    vm.runInContext(CHROMIUM_68_MISSING, realm);
    expect(vm.runInContext('typeof globalThis + " " + typeof Object.fromEntries', realm)).toBe('undefined undefined');
    vm.runInContext(code, realm);

    const client = createExtrasClient(uiPort);
    expect(await client.call('scan', { query: 'news' })).toEqual({
      guides: [
        { epgSrc: 'h', gen: 1, programmes: 1, matched: 1 },
        { epgSrc: 'g', gen: 1, programmes: 3, matched: 1 },
      ],
      programmes: 4,
      matched: 2,
      buckets: 3,
      restarts: 0,
    });
    expect((await client.call('scan', { query: 'الاخبار' })).matched).toBe(1);

    // A busy UI holds the scan; idle again, it answers.
    await client.call('setBusy', { busy: true });
    let answered = false;
    const held = client.call('scan', { query: 'film' }).then((r) => {
      answered = true;
      return r;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(answered).toBe(false);
    await client.call('setBusy', { busy: false });
    expect((await held).matched).toBe(1);

    // A refresh of h between two scans: the next scan reads its new generation.
    const gen = await beginEpgGeneration(db, 'h', 0);
    await putEpgBuckets(db, 'h', gen, [bucket('z', ['Late News', 'Morning News'])]);
    await commitEpgGeneration(db, 'h', gen, 2_000, { rank: 0 });
    db.close();
    expect((await client.call('scan', { query: 'news' })).guides[0]).toEqual({ epgSrc: 'h', gen: 2, programmes: 2, matched: 2 });
  }, 120_000);
});
