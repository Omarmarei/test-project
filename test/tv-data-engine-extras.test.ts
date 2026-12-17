import { buildEpgBucket } from '@lablo/core';
import type { GuideScanResult, RpcHandlers, RpcPort } from '@lablo/data';
import { CancelError, CancelSource, ExtrasService, QueryService, beginEpgGeneration, commitEpgGeneration, openDatabase, putEpgBuckets, putEpgChannels, serveRpc } from '@lablo/data';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataEngineOptions, WorkerError, WorkerLike } from '../apps/tv/src/data/engine';
import { DataEngine } from '../apps/tv/src/data/engine';
import { freshFactory, ingest, item } from '../packages/data/src/test-support';

/**
 * The extras worker in the app's data engine (RELAY steps 62b and 68c, apps/tv/src/data/engine.ts): persistent, started once by
 * `startExtras` (main.tsx calls it after the first paint) or by the first scan, told of every
 * busy change, and started afresh after it dies; `guideMatches` puts its matches on live channels
 * through the query worker.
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

const DAY = 20394;
/** A scan's time: the start of the guide's day, so nothing has ended. */
const AT = DAY * 1440 * 60_000;
/** The live channels: One and its +1 (One Plus) both take the guide's channel `a`. */
const ONE = item('tv', 'live', 1, 'One', 'News');
const PLUS = item('tv', 'live', 2, 'One Plus', 'News');

/** Each text's matches, counted over the guides. */
const matched = (result: GuideScanResult): number[] => result.texts.map((t) => t.guides.reduce((n, g) => n + g.matches.length, 0));

/** An engine whose extras workers serve the real `ExtrasService` on one fake database, and its query worker the real `QueryService`. */
async function setup(options: Partial<DataEngineOptions> = {}) {
  const factory = freshFactory();
  const db = await openDatabase(factory);
  await ingest(db, 'tv', [ONE, PLUS]);
  const gen = await beginEpgGeneration(db, 'g');
  const day = DAY;
  await putEpgChannels(db, 'g', gen, {
    matches: [
      { key: ONE.key, channel: 'a', method: 'id', ambiguous: false, shift: 0 },
      { key: PLUS.key, channel: 'a', method: 'id', ambiguous: false, shift: 1 },
    ],
    channels: [],
    unmatched: [],
  });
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
    startQueryWorker: () => fakeWorker(new QueryService({ openDb: () => openDatabase(factory) }).handlers()),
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
/** The idle time of the busy-change tests: far longer than a loaded runner's stall between two checks. */
const SLOW_IDLE_MS = 200;

describe('the data engine: the extras worker', () => {
  it('starts it once at startExtras, and never before', async () => {
    const t = await setup();
    await tick();
    expect(t.started).toHaveLength(0);
    t.engine.startExtras();
    t.engine.startExtras();
    expect(t.started).toHaveLength(1);
    expect(matched(await t.engine.scanGuides({ texts: ['news'], at: AT }))).toEqual([2]);
    expect(t.started).toHaveLength(1);
  });

  it('starts it at the first scan when startExtras was never called, and keeps it for the next', async () => {
    const t = await setup();
    const first = await t.engine.scanGuides({ texts: ['news'], at: AT });
    expect({ ...first, texts: matched(first) }).toEqual({ texts: [2], programmes: 3, buckets: 1, restarts: 0, cached: 0 });
    // The same worker, so its cache: nothing read again.
    expect((await t.engine.scanGuides({ texts: ['news'], at: AT })).buckets).toBe(0);
    await t.engine.scanGuides({ texts: ['film'], at: AT });
    expect(t.started).toHaveLength(1);
    expect(t.started[0]!.terminated).toBe(false);
  });

  it('passes a cancel token through', async () => {
    const t = await setup();
    const source = new CancelSource();
    const scan = t.engine.scanGuides({ texts: ['news'], at: AT }, source.token);
    source.cancel();
    await expect(scan).rejects.toBeInstanceOf(CancelError);
  });

  // The busy changes run on real timers: each check waits for the call it expects (one `tick()` lost
  // the race on a loaded CI runner, legs 186 and 368-369), and the idle time is long enough (200 ms)
  // that the flip back to idle can't land before a check of the busy state.
  it('tells a started extras worker of each busy change, and a new one at once if keys are down', async () => {
    const t = await setup({ idleMs: SLOW_IDLE_MS });
    t.engine.noteActivity();
    // Not started yet: nothing to tell.
    expect(t.started).toHaveLength(0);
    t.engine.startExtras();
    await vi.waitFor(() => expect(t.started[0]!.calls).toEqual(['setBusy:true']));
    // Idle 200 ms after the last key.
    await vi.waitFor(() => expect(t.started[0]!.calls).toEqual(['setBusy:true', 'setBusy:false']), { timeout: 5_000 });
    t.engine.noteActivity();
    await vi.waitFor(() => expect(t.started[0]!.calls).toEqual(['setBusy:true', 'setBusy:false', 'setBusy:true']));
  });

  it("tells nothing to a worker started while the UI is idle until a key comes", async () => {
    const t = await setup({ idleMs: SLOW_IDLE_MS });
    t.engine.startExtras();
    await tick();
    expect(t.started[0]!.calls).toEqual([]);
    t.engine.noteActivity();
    await vi.waitFor(() => expect(t.started[0]!.calls).toEqual(['setBusy:true']));
  });

  it("reports a dead extras worker as `extras`, rejects its calls, ends it, and starts a fresh one at the next call", async () => {
    const t = await setup();
    t.engine.startExtras();
    const first = t.started[0]!;
    // A scan that never answers (the worker is about to die).
    first.postMessage = () => undefined;
    const pending = t.engine.scanGuides({ texts: ['news'], at: AT });
    first.fire({ message: 'Uncaught RangeError: Out of memory', lineno: 3, colno: 4 });
    await expect(pending).rejects.toThrow(/^Extras worker failed: Uncaught RangeError: Out of memory$/);
    expect(t.reports).toEqual([{ worker: 'extras', message: 'Uncaught RangeError: Out of memory', line: 3, col: 4 }]);
    expect(first.terminated).toBe(true);
    expect(matched(await t.engine.scanGuides({ texts: ['news'], at: AT }))).toEqual([2]);
    expect(t.started).toHaveLength(2);
    // The dead one hears no more busy changes; the new one does.
    t.engine.noteActivity();
    await vi.waitFor(() => expect(t.started[1]!.calls).toContain('setBusy:true'));
    expect(first.calls).not.toContain('setBusy:true');
  });

  it('a second error from a worker already replaced changes nothing', async () => {
    const t = await setup();
    t.engine.startExtras();
    const first = t.started[0]!;
    first.fire({ message: 'Uncaught Error: one' });
    await t.engine.scanGuides({ texts: ['news'], at: AT });
    first.fire({ message: 'Uncaught Error: two' });
    expect(t.started[1]!.terminated).toBe(false);
    expect(matched(await t.engine.scanGuides({ texts: ['news'], at: AT }))).toEqual([2]);
    expect(t.started).toHaveLength(2);
  });

  it('ends the extras worker on dispose, and starts none after', async () => {
    const t = await setup();
    t.engine.startExtras();
    t.engine.dispose();
    expect(t.started[0]!.terminated).toBe(true);
    t.engine.startExtras();
    expect(t.started).toHaveLength(1);
    await expect(t.engine.scanGuides({ texts: ['news'], at: AT })).rejects.toThrow('The data engine was disposed');
  });

  it('an engine without an extras worker starts none, and its scans reject', async () => {
    const t = await setup({ startExtrasWorker: undefined });
    t.engine.startExtras();
    expect(t.started).toHaveLength(0);
    await expect(t.engine.scanGuides({ texts: ['news'], at: AT })).rejects.toThrow('This data engine has no extras worker');
    await expect(t.engine.guideMatches({ texts: ['news'], at: AT })).rejects.toThrow('This data engine has no extras worker');
  });
});

describe("the data engine: this TV's own answers", () => {
  it('keeps an answer through the extras worker: the profile has it beside it from then on, and what follows the profile hears of it', async () => {
    let changes = 0;
    const t = await setup({
      onProfileChanged: () => {
        changes += 1;
      },
    });
    await t.engine.editProfile({ kind: 'answers', answers: { language: 'ar' } });
    expect((await t.engine.profile())!.tv).toBeUndefined();
    changes = 0;
    const before = Date.now();
    const kept = await t.engine.answerTv({ questions: ['trialId', 'backup'], yes: true, lang: 'ar' });
    expect(kept).toEqual({ v: 1, trialId: { yes: true, at: expect.any(Number) as number, lang: 'ar' }, backup: kept.trialId });
    expect(kept.backup!.at).toBeGreaterThanOrEqual(before);
    expect(changes).toBe(1);
    expect((await t.engine.profile())!.tv).toEqual(kept);
    expect(await t.engine.answerTv({ questions: ['backup'], yes: false, lang: 'en' })).toEqual({ v: 1, trialId: kept.trialId, backup: { yes: false, at: expect.any(Number) as number, lang: 'en' } });
    expect(t.started).toHaveLength(1);
  });

  it('refuses an answer that is neither yes nor no, and rejects without an extras worker', async () => {
    const t = await setup();
    await expect(t.engine.answerTv({ questions: ['backup'], yes: 'yes' as unknown as boolean, lang: 'en' })).rejects.toThrow('An answer is a yes or a no');
    await expect(t.engine.answerTv({ questions: ['backup'], yes: true } as never)).rejects.toThrow('in a language');
    await t.engine.editProfile({ kind: 'answers', answers: { language: 'ar' } });
    expect((await t.engine.profile())!.tv).toBeUndefined();
    const none = await setup({ startExtrasWorker: undefined });
    await expect(none.engine.answerTv({ questions: ['backup'], yes: true, lang: 'en' })).rejects.toThrow('This data engine has no extras worker');
  });
});

describe('the data engine: guideMatches (step 68c)', () => {
  it("gives each text's programmes on the live channels that show them, in their own time, by start then channel", async () => {
    const t = await setup();
    const answers = await t.engine.guideMatches({ texts: ['news', 'zzz'], at: AT });
    const m = DAY * 1440;
    expect(answers).toEqual([
      {
        text: 'news',
        matches: [
          { key: ONE.key, start: m, end: m + 60, title: 'Evening News' },
          // One Plus shows it an hour later.
          { key: PLUS.key, start: m + 60, end: m + 120, title: 'Evening News' },
          { key: ONE.key, start: m + 120, end: m + 180, title: 'News at Ten' },
          { key: PLUS.key, start: m + 180, end: m + 240, title: 'News at Ten' },
        ],
        capped: false,
      },
      { text: 'zzz', matches: [], capped: false },
    ]);
    // An hour later, One's "Evening News" has ended; One Plus's hasn't.
    const [later] = await t.engine.guideMatches({ texts: ['news'], at: AT + 60 * 60_000 });
    expect(later!.matches.map((x) => `${x.key === ONE.key ? 'One' : 'Plus'} ${x.start - m}`)).toEqual(['Plus 60', 'One 120', 'Plus 180']);
  });

  it("scans at the engine's clock when no time is given", async () => {
    const t = await setup({ now: () => AT + 2 * 60 * 60_000 });
    const [news] = await t.engine.guideMatches({ texts: ['news'] });
    expect(news!.matches.map((x) => x.start - DAY * 1440)).toEqual([120, 180]);
  });

  it('passes a cancel token to the scan', async () => {
    const t = await setup();
    const source = new CancelSource();
    const found = t.engine.guideMatches({ texts: ['news'], at: AT }, source.token);
    source.cancel();
    await expect(found).rejects.toBeInstanceOf(CancelError);
  });
});
