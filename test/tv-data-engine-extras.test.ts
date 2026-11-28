import { buildEpgBucket } from '@lablo/core';
import type { RpcHandlers, RpcPort } from '@lablo/data';
import { CancelError, CancelSource, ExtrasService, beginEpgGeneration, commitEpgGeneration, openDatabase, putEpgBuckets, serveRpc } from '@lablo/data';
import { afterEach, describe, expect, it } from 'vitest';
import type { DataEngineOptions, WorkerError, WorkerLike } from '../apps/tv/src/data/engine';
import { DataEngine } from '../apps/tv/src/data/engine';
import { freshFactory } from '../packages/data/src/test-support';

/**
 * The extras worker in the app's data engine (RELAY step 62b, apps/tv/src/data/engine.ts): persistent, started once by
 * `startExtras` (main.tsx calls it after the first paint) or by the first scan, told of every
 * busy change, and started afresh after it dies.
 */

const ports: MessagePort[] = [];
const engines: DataEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  for (const port of ports.splice(0)) port.close();
});

interface FakeWorker extends WorkerLike {
  /** Fires the worker's `error` event, as a `Worker` does for an uncaught error in it. */
  fire(event: Partial<ErrorEvent>): void;
  terminated: boolean;
  /** The methods called on it, in order. */
  calls: string[];
}

/** A worker serving `handlers` over a MessageChannel, recording the methods called. */
function fakeWorker(handlers: RpcHandlers): FakeWorker {
  const { port1, port2 } = new MessageChannel();
  ports.push(port1, port2);
  const calls: string[] = [];
  const recorded: RpcHandlers = {};
  for (const name of Object.keys(handlers)) {
    recorded[name] = (arg: unknown, ctx) => {
      calls.push(name === 'setBusy' ? `setBusy:${String((arg as { busy: boolean }).busy)}` : name);
      return handlers[name]!(arg, ctx);
    };
  }
  serveRpc(port1 as unknown as RpcPort, recorded);
  const worker: FakeWorker = {
    onerror: null,
    terminated: false,
    calls,
    postMessage: (message, transfer) => port2.postMessage(message, transfer ?? []),
    addEventListener: (type, listener) => port2.addEventListener(type, listener),
    removeEventListener: (type, listener) => port2.removeEventListener(type, listener),
    start: () => port2.start(),
    terminate: () => {
      worker.terminated = true;
    },
    fire: (event) => worker.onerror?.(event as ErrorEvent),
  };
  return worker;
}

const never = (): WorkerLike => {
  throw new Error('not started in these tests');
};

/** An engine whose extras workers serve the real `ExtrasService` on one fake database. */
async function setup(options: Partial<DataEngineOptions> = {}) {
  const factory = freshFactory();
  const db = await openDatabase(factory);
  const gen = await beginEpgGeneration(db, 'g');
  const day = 20394;
  await putEpgBuckets(db, 'g', gen, [
    buildEpgBucket(
      'a',
      day,
      ['Evening News', 'Film', 'News at Ten'].map((title, i) => ({ start: day * 1440 + i * 60, end: day * 1440 + i * 60 + 60, title, sub: '', desc: '', category: '', episode: '', flags: 0 })),
      false,
    ),
  ]);
  await commitEpgGeneration(db, 'g', gen, 1_000);
  db.close();
  const started: FakeWorker[] = [];
  const reports: WorkerError[] = [];
  const engine = new DataEngine({
    startQueryWorker: never,
    startIngestWorker: never,
    startEpgWorker: never,
    startConfigWorker: never,
    startExtrasWorker: () => {
      const worker = fakeWorker(new ExtrasService({ openDb: () => openDatabase(factory) }).handlers());
      started.push(worker);
      return worker;
    },
    onWorkerError: (error) => reports.push(error),
    idleMs: 20,
    ...options,
  });
  engines.push(engine);
  return { engine, started, reports };
}

const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('the data engine: the extras worker', () => {
  it('starts it once at startExtras, and never before', async () => {
    const t = await setup();
    await tick();
    expect(t.started).toHaveLength(0);
    t.engine.startExtras();
    t.engine.startExtras();
    expect(t.started).toHaveLength(1);
    await expect(t.engine.scanGuides({ query: 'news' })).resolves.toMatchObject({ programmes: 3, matched: 2 });
    expect(t.started).toHaveLength(1);
  });

  it('starts it at the first scan when startExtras was never called, and keeps it for the next', async () => {
    const t = await setup();
    expect(await t.engine.scanGuides({ query: 'news' })).toEqual({ guides: [{ epgSrc: 'g', gen: 1, programmes: 3, matched: 2 }], programmes: 3, matched: 2, buckets: 1, restarts: 0 });
    await t.engine.scanGuides({ query: 'film' });
    expect(t.started).toHaveLength(1);
    expect(t.started[0]!.terminated).toBe(false);
  });

  it('passes a cancel token through', async () => {
    const t = await setup();
    const source = new CancelSource();
    const scan = t.engine.scanGuides({ query: 'news' }, source.token);
    source.cancel();
    await expect(scan).rejects.toBeInstanceOf(CancelError);
  });

  it('tells a started extras worker of each busy change, and a new one at once if keys are down', async () => {
    const t = await setup();
    t.engine.noteActivity();
    // Not started yet: nothing to tell.
    expect(t.started).toHaveLength(0);
    t.engine.startExtras();
    await tick();
    expect(t.started[0]!.calls).toEqual(['setBusy:true']);
    // Idle 20 ms after the last key.
    await tick(60);
    expect(t.started[0]!.calls).toEqual(['setBusy:true', 'setBusy:false']);
    t.engine.noteActivity();
    await tick();
    expect(t.started[0]!.calls).toEqual(['setBusy:true', 'setBusy:false', 'setBusy:true']);
  });

  it("tells nothing to a worker started while the UI is idle until a key comes", async () => {
    const t = await setup();
    t.engine.startExtras();
    await tick();
    expect(t.started[0]!.calls).toEqual([]);
    t.engine.noteActivity();
    await tick();
    expect(t.started[0]!.calls).toEqual(['setBusy:true']);
  });

  it("reports a dead extras worker as `extras`, rejects its calls, ends it, and starts a fresh one at the next call", async () => {
    const t = await setup();
    t.engine.startExtras();
    const first = t.started[0]!;
    // A scan that never answers (the worker is about to die).
    first.postMessage = () => undefined;
    const pending = t.engine.scanGuides({ query: 'news' });
    first.fire({ message: 'Uncaught RangeError: Out of memory', lineno: 3, colno: 4 });
    await expect(pending).rejects.toThrow(/^Extras worker failed: Uncaught RangeError: Out of memory$/);
    expect(t.reports).toEqual([{ worker: 'extras', message: 'Uncaught RangeError: Out of memory', line: 3, col: 4 }]);
    expect(first.terminated).toBe(true);
    await expect(t.engine.scanGuides({ query: 'news' })).resolves.toMatchObject({ matched: 2 });
    expect(t.started).toHaveLength(2);
    // The dead one hears no more busy changes; the new one does.
    t.engine.noteActivity();
    await tick();
    expect(first.calls).not.toContain('setBusy:true');
    expect(t.started[1]!.calls).toContain('setBusy:true');
  });

  it('a second error from a worker already replaced changes nothing', async () => {
    const t = await setup();
    t.engine.startExtras();
    const first = t.started[0]!;
    first.fire({ message: 'Uncaught Error: one' });
    await t.engine.scanGuides({ query: 'news' });
    first.fire({ message: 'Uncaught Error: two' });
    expect(t.started[1]!.terminated).toBe(false);
    await expect(t.engine.scanGuides({ query: 'news' })).resolves.toMatchObject({ matched: 2 });
    expect(t.started).toHaveLength(2);
  });

  it('ends the extras worker on dispose, and starts none after', async () => {
    const t = await setup();
    t.engine.startExtras();
    t.engine.dispose();
    expect(t.started[0]!.terminated).toBe(true);
    t.engine.startExtras();
    expect(t.started).toHaveLength(1);
    await expect(t.engine.scanGuides({ query: 'news' })).rejects.toThrow('The data engine was disposed');
  });

  it('an engine without an extras worker starts none, and its scans reject', async () => {
    const t = await setup({ startExtrasWorker: undefined });
    t.engine.startExtras();
    expect(t.started).toHaveLength(0);
    await expect(t.engine.scanGuides({ query: 'news' })).rejects.toThrow('This data engine has no extras worker');
  });
});
