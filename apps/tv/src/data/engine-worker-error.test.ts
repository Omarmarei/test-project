import type { RpcHandlers, RpcPort } from '@lablo/data';
import { serveRpc } from '@lablo/data';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataEngineOptions, WorkerError, WorkerLike, WorkerName } from './engine';
import { DataEngine } from './engine';

/**
 * `DataEngineOptions.onWorkerError` (RELAY step 33c): each worker the engine starts tells it of
 * its uncaught errors, named, after its client has failed its calls.
 */

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  vi.restoreAllMocks();
});

interface FakeWorker extends WorkerLike {
  /** Fires the worker's `error` event, as a `Worker` does for an uncaught error in it. */
  fire(event: Partial<ErrorEvent>): void;
  terminated: boolean;
}

/** A worker that answers `handlers` (none: it never answers). */
function fakeWorker(handlers: RpcHandlers | null = null): FakeWorker {
  let post: RpcPort['postMessage'] = () => undefined;
  let listen: RpcPort['addEventListener'] = () => undefined;
  let unlisten: RpcPort['removeEventListener'] = () => undefined;
  let start: () => void = () => undefined;
  if (handlers !== null) {
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    serveRpc(port1 as unknown as RpcPort, handlers);
    post = (message, transfer) => port2.postMessage(message, transfer ?? []);
    listen = (type, listener) => port2.addEventListener(type, listener);
    unlisten = (type, listener) => port2.removeEventListener(type, listener);
    start = () => port2.start();
  }
  const worker: FakeWorker = {
    onerror: null,
    terminated: false,
    postMessage: (message, transfer) => post(message, transfer),
    addEventListener: (type, listener) => listen(type, listener),
    removeEventListener: (type, listener) => unlisten(type, listener),
    start: () => start(),
    terminate: () => {
      worker.terminated = true;
    },
    fire: (event) => worker.onerror?.(event as ErrorEvent),
  };
  return worker;
}

/** An engine whose workers are fakes, each kept by its name; the query worker answers the EPG refresh's two questions. */
function setup(options: Partial<DataEngineOptions> = {}) {
  const started: Record<WorkerName, FakeWorker[]> = { query: [], ingest: [], epg: [], config: [], pair: [], backup: [], telemetry: [], extras: [], licence: [], relay: [], sync: [] };
  const reports: WorkerError[] = [];
  const make = (name: WorkerName, handlers: RpcHandlers | null = null) => () => {
    const worker = fakeWorker(handlers);
    started[name].push(worker);
    return worker;
  };
  const engine = new DataEngine({
    startQueryWorker: make('query', {
      epgStatus: () => ({ guides: [], matched: 0, sources: [], mapping: '' }),
      blocked: (args: { urls: string[] }) => args.urls.map(() => false),
      status: () => new Promise(() => undefined),
    }),
    startIngestWorker: make('ingest'),
    startEpgWorker: make('epg'),
    startConfigWorker: make('config'),
    startPairWorker: make('pair'),
    startBackupWorker: make('backup'),
    startTelemetryWorker: make('telemetry'),
    startExtrasWorker: make('extras'),
    startLicenceWorker: make('licence'),
    startRelayWorker: make('relay'),
    startSyncWorker: make('sync'),
    onWorkerError: (error) => reports.push(error),
    ...options,
  });
  return { engine, started, reports };
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const BACKUP = { platform: 'webos', appId: 'com.lablo.iptv', secret: { kind: 'code' } } as unknown as Parameters<DataEngine['backupStatus']>[0];
const TELEMETRY = { events: [], base: 'http://api.test', platform: 'webos', appVersion: '1.0.0', sampling: null };
const CONFIG = { base: 'http://api.test', platform: 'webos', version: '1.0.0', keys: [] } as unknown as Parameters<DataEngine['refreshConfig']>[0];
const LICENCE: Parameters<DataEngine['checkLicence']>[0] = { base: 'http://api.test', platform: 'webos', appVersion: '1.1.0', appId: 'com.lablo.iptv', secret: null, policy: null, counted: 0 };

describe('the data engine: onWorkerError', () => {
  it("tells of each worker's uncaught error by the worker's name, its message and position, after the worker's calls failed", async () => {
    const t = setup();
    const cases: [WorkerName, () => Promise<unknown>, RegExp][] = [
      ['telemetry', () => t.engine.sendTelemetry(TELEMETRY), /^Telemetry worker failed: Uncaught Error: telemetry$/],
      ['config', () => t.engine.refreshConfig(CONFIG), /^Config worker failed: Uncaught Error: config$/],
      ['backup', () => t.engine.backupStatus(BACKUP), /^Backup worker failed: Uncaught Error: backup$/],
      ['pair', () => t.engine.pairing(null).open('http://api.test'), /^Pair worker failed: Uncaught Error: pair$/],
      ['query', () => t.engine.summary(), /^Query worker failed: Uncaught Error: query$/],
      ['extras', () => t.engine.scanGuides({ texts: ['news'] }), /^Extras worker failed: Uncaught Error: extras$/],
      ['licence', () => t.engine.checkLicence(LICENCE), /^Licence worker failed: Uncaught Error: licence$/],
      ['relay', () => t.engine.relay().open('http://relay.test', 'en'), /^Relay worker failed: Uncaught Error: relay$/],
      ['sync', () => t.engine.syncNow({ base: 'http://api.test' }), /^Sync worker failed: Uncaught Error: sync$/],
    ];
    for (let i = 0; i < cases.length; i++) {
      const [name, call, failed] = cases[i]!;
      const pending = call();
      await tick();
      const worker = t.started[name][t.started[name].length - 1]!;
      worker.fire({ message: `Uncaught Error: ${name}`, filename: 'blob:file:///0b8c3c48-5d1e-4f43-9a83-1b0a5c4c2a11', lineno: 10 + i, colno: 20 + i });
      await expect(pending).rejects.toThrow(failed);
      expect(t.reports[i]).toEqual({ worker: name, message: `Uncaught Error: ${name}`, line: 10 + i, col: 20 + i });
    }
    expect(t.reports).toHaveLength(cases.length);
  });

  it("names the ingest worker (the start's prune) and the EPG worker (a guide refresh)", async () => {
    const t = setup();
    const refresh = t.engine.refreshEpg([], { tier: 'full' });
    await tick();
    // The refresh waits for the start's prune, in an ingest worker; it dies.
    t.started.ingest[0]!.fire({ message: 'Uncaught Error: prune', lineno: 1, colno: 2 });
    await vi.waitFor(() => expect(t.started.epg).toHaveLength(1));
    t.started.epg[0]!.fire({ message: 'Uncaught RangeError: epg', lineno: 3, colno: 4 });
    await expect(refresh).rejects.toThrow(/^EPG worker failed: Uncaught RangeError: epg$/);
    expect(t.reports).toEqual([
      { worker: 'ingest', message: 'Uncaught Error: prune', line: 1, col: 2 },
      { worker: 'epg', message: 'Uncaught RangeError: epg', line: 3, col: 4 },
    ]);
    // Each was ended as the refresh ended.
    expect(t.started.ingest[0]!.terminated).toBe(true);
    expect(t.started.epg[0]!.terminated).toBe(true);
  });

  it("tells of a worker whose script didn't load (a plain `Event`) with no message and no position", async () => {
    const t = setup();
    const pending = t.engine.sendTelemetry(TELEMETRY);
    await tick();
    t.started.telemetry[0]!.fire({});
    await expect(pending).rejects.toThrow(/^Telemetry worker failed: unknown error$/);
    expect(t.reports).toEqual([{ worker: 'telemetry', message: '', line: 0, col: 0 }]);
  });

  it("still fails the worker's calls when the report throws, or when there is no one to tell", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const thrown = new Error('the report broke');
    const t = setup({
      onWorkerError: () => {
        throw thrown;
      },
    });
    const pending = t.engine.sendTelemetry(TELEMETRY);
    await tick();
    t.started.telemetry[0]!.fire({ message: 'Uncaught Error: x', lineno: 1, colno: 1 });
    await expect(pending).rejects.toThrow(/^Telemetry worker failed: Uncaught Error: x$/);
    expect(warn).toHaveBeenCalledWith('A worker error was not reported', thrown);

    const quiet = setup({ onWorkerError: undefined });
    const summary = quiet.engine.summary();
    await tick();
    const worker = quiet.started.query[0]!;
    worker.fire({ message: 'Uncaught Error: y' });
    await expect(summary).rejects.toThrow(/^Query worker failed: Uncaught Error: y$/);
    expect(quiet.reports).toEqual([]);
    // (Nothing to tell is not a failure to tell.)
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('the data engine: checkLicence (RELAY step 72a)', () => {
  const status = (state: string, now: number) => ({ state, ends: null, reason: null, seats: 0, now, changesAt: null });

  it('runs in a licence worker of its own: the cached state first, then the answer; the worker ends after', async () => {
    const asked: unknown[] = [];
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          run: (request: unknown, ctx: { emit(event: string, payload: unknown): void }) => {
            asked.push(request);
            ctx.emit('cached', { status: status('trial', 1), token: 'cached', failure: null });
            return { status: status('licensed', 2), token: 'fresh', failure: null };
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    const cached: unknown[] = [];
    const result = await t.engine.checkLicence(LICENCE, (r) => cached.push(r));
    expect(asked).toEqual([LICENCE]);
    expect(cached).toEqual([{ status: status('trial', 1), token: 'cached', failure: null }]);
    expect(result).toEqual({ status: status('licensed', 2), token: 'fresh', failure: null });
    expect(t.started.licence).toHaveLength(1);
    expect(t.started.licence[0]!.terminated).toBe(true);
    // No other worker starts for it.
    expect(t.started.query.length + t.started.config.length + t.started.backup.length).toBe(0);
  });

  it('refuses without a licence worker', async () => {
    const t = setup({ startLicenceWorker: undefined });
    await expect(t.engine.checkLicence(LICENCE)).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceCode()).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceHouseholdId()).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceSamsungList({ base: 'http://x', list: 'products', country: 'AE' })).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceSeats({ base: 'http://x' })).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceRemoveSeat({ base: 'http://x', seat: 'AAAAAAAAAAAAAAAAAAAAAA' })).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceLink({ base: 'http://x', pairCode: 'ABCDEFGH' })).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceLinkProgress({ base: 'http://x', pairCode: 'ABCDEFGH' })).rejects.toThrow('This data engine has no licence worker');
    await expect(t.engine.licenceMailLink({ base: 'http://x' })).rejects.toThrow('This data engine has no licence worker');
  });

  it('asks for the household’s mail link in a licence worker of its own (step 87g1), which ends after', async () => {
    const asked: unknown[] = [];
    const link = { ok: true, token: 'T', exp: 2 };
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          mailLink: (request: unknown) => {
            asked.push(request);
            return link;
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    expect(await t.engine.licenceMailLink({ base: 'http://x' })).toEqual(link);
    expect(asked).toEqual([{ base: 'http://x' }]);
    expect(t.started.licence).toHaveLength(1);
    expect(t.started.licence[0]!.terminated).toBe(true);
  });

  it('sends the Lablo code to a new TV and reads how far it got, in a licence worker of its own each (step 73b2b2), which ends after', async () => {
    const asked: [string, unknown][] = [];
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          link: (request: unknown) => {
            asked.push(['link', request]);
            return { ok: false, failure: 'used' };
          },
          linkProgress: (request: unknown) => {
            asked.push(['linkProgress', request]);
            return { state: 'done', status: 'joined' };
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    expect(await t.engine.licenceLink({ base: 'http://x', pairCode: 'ABCDEFGH' })).toEqual({ ok: false, failure: 'used' });
    expect(await t.engine.licenceLinkProgress({ base: 'http://x', pairCode: 'ABCD1234' })).toEqual({ state: 'done', status: 'joined' });
    expect(asked).toEqual([
      ['link', { base: 'http://x', pairCode: 'ABCDEFGH' }],
      ['linkProgress', { base: 'http://x', pairCode: 'ABCD1234' }],
    ]);
    expect(t.started.licence).toHaveLength(2);
    expect(t.started.licence.every((worker) => worker.terminated)).toBe(true);
  });

  it('lists and removes the seats in a licence worker of its own each (step 73b1), which ends after', async () => {
    const asked: [string, unknown][] = [];
    const seats = { ok: true, seats: [{ seat: 'AAAAAAAAAAAAAAAAAAAAAA', label: 'LG OLED55A1PVA', addedAt: 1, seenAt: 2, self: true }] };
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          seats: (request: unknown) => {
            asked.push(['seats', request]);
            return seats;
          },
          remove: (request: unknown) => {
            asked.push(['remove', request]);
            return { ok: false, failure: 'unknown' };
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    expect(await t.engine.licenceSeats({ base: 'http://x', code: null })).toEqual(seats);
    expect(await t.engine.licenceRemoveSeat({ base: 'http://x', seat: 'AQEBAQEBAQEBAQEBAQEBAQ' })).toEqual({ ok: false, failure: 'unknown' });
    expect(asked).toEqual([
      ['seats', { base: 'http://x', code: null }],
      ['remove', { base: 'http://x', seat: 'AQEBAQEBAQEBAQEBAQEBAQ' }],
    ]);
    expect(t.started.licence).toHaveLength(2);
    expect(t.started.licence.every((worker) => worker.terminated)).toBe(true);
  });

  it('reads the kept Lablo code in a licence worker of its own (step 73a), which ends after', async () => {
    let calls = 0;
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          code: () => {
            calls++;
            return '7ABCDEFGHJKMNPQRSTVWXYZ012';
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    expect(await t.engine.licenceCode()).toBe('7ABCDEFGHJKMNPQRSTVWXYZ012');
    expect(calls).toBe(1);
    expect(t.started.licence).toHaveLength(1);
    expect(t.started.licence[0]!.terminated).toBe(true);
  });

  it('reads the kept household’s id for the store in a licence worker of its own (step 74a2), which ends after', async () => {
    let calls = 0;
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          householdId: () => {
            calls++;
            return 'HOUSEHOLD_ID';
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    expect(await t.engine.licenceHouseholdId()).toBe('HOUSEHOLD_ID');
    expect(calls).toBe(1);
    expect(t.started.licence).toHaveLength(1);
    expect(t.started.licence[0]!.terminated).toBe(true);
  });

  it('asks for a Samsung list’s key in a licence worker of its own each (step 76a2), which ends after', async () => {
    const asked: unknown[] = [];
    const t = setup({
      startLicenceWorker: () => {
        const worker = fakeWorker({
          samsungList: (request: unknown) => {
            asked.push(request);
            return { ok: true, appId: '3201234567890', zone: 'DEV', checkValue: 'cv' };
          },
        } as unknown as RpcHandlers);
        t.started.licence.push(worker);
        return worker;
      },
    });
    expect(await t.engine.licenceSamsungList({ base: 'http://x', list: 'products', country: 'AE' })).toEqual({ ok: true, appId: '3201234567890', zone: 'DEV', checkValue: 'cv' });
    expect(await t.engine.licenceSamsungList({ base: 'http://x', list: 'purchases', country: 'AE', page: 2 })).toMatchObject({ ok: true });
    expect(asked).toEqual([
      { base: 'http://x', list: 'products', country: 'AE' },
      { base: 'http://x', list: 'purchases', country: 'AE', page: 2 },
    ]);
    expect(t.started.licence).toHaveLength(2);
    expect(t.started.licence.every((worker) => worker.terminated)).toBe(true);
  });

  it('syncs in a sync worker of its own each run (step 80e2), which ends after, and refuses without one', async () => {
    const asked: unknown[] = [];
    const answer = { state: 'synced', failure: null, changed: { sections: [], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } }, newer: [] };
    const t = setup({
      startSyncWorker: () => {
        const worker = fakeWorker({
          run: (request: unknown) => {
            asked.push(request);
            return answer;
          },
        } as unknown as RpcHandlers);
        t.started.sync.push(worker);
        return worker;
      },
    });
    expect(await t.engine.syncNow({ base: 'http://x' })).toEqual(answer);
    expect(await t.engine.syncNow({ base: 'http://y' })).toEqual(answer);
    expect(asked).toEqual([{ base: 'http://x' }, { base: 'http://y' }]);
    expect(t.started.sync).toHaveLength(2);
    expect(t.started.sync.every((worker) => worker.terminated)).toBe(true);
    // No other worker starts for a run that changed nothing.
    expect(t.started.query.length + t.started.backup.length + t.started.licence.length).toBe(0);
    await expect(setup({ startSyncWorker: undefined }).engine.syncNow({ base: 'http://x' })).rejects.toThrow('This data engine has no sync worker');
  });

  it('reloads the query worker before it answers when the run changed a section (step 80f2), not otherwise; a reload that fails still answers', async () => {
    const changed = { state: 'synced', failure: null, changed: { sections: ['fav'], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } }, newer: [] };
    const nothing = { state: 'synced', failure: null, changed: { sections: [], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } }, newer: [] };
    let answer: unknown = changed;
    let reload: 'hold' | 'fail' | 'ok' = 'hold';
    let reloads = 0;
    const held: (() => void)[] = [];
    const t = setup({
      startQueryWorker: () => {
        const worker = fakeWorker({
          reload: () => {
            reloads += 1;
            if (reload === 'fail') return Promise.reject(new Error('no IndexedDB'));
            if (reload === 'ok') return {};
            return new Promise((resolve) => held.push(() => resolve({})));
          },
        } as unknown as RpcHandlers);
        t.started.query.push(worker);
        return worker;
      },
      startSyncWorker: () => {
        const worker = fakeWorker({ run: () => answer } as unknown as RpcHandlers);
        t.started.sync.push(worker);
        return worker;
      },
    });
    // A run that changed a section: the answer waits for the reload.
    let done = false;
    const run = t.engine.syncNow({ base: 'http://x' }).then((result) => {
      done = true;
      return result;
    });
    for (let i = 0; i < 50 && held.length === 0; i += 1) await tick();
    expect(reloads).toBe(1);
    await tick();
    expect(done).toBe(false);
    held[0]!();
    expect(await run).toEqual(changed);
    // A reload that fails: the commit happened, so the run still answers.
    reload = 'fail';
    expect(await t.engine.syncNow({ base: 'http://x' })).toEqual(changed);
    expect(reloads).toBe(2);
    // Nothing changed, or no run: no reload.
    reload = 'ok';
    answer = nothing;
    expect(await t.engine.syncNow({ base: 'http://x' })).toEqual(nothing);
    answer = { state: 'off' };
    expect(await t.engine.syncNow({ base: 'http://x' })).toEqual({ state: 'off' });
    expect(reloads).toBe(2);
    expect(t.started.query).toHaveLength(1);
  });
});
