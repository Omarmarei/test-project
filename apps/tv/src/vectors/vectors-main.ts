/**
 * The vectors page's entry (`dist/tv-vectors/main.js`, see vectors-protocol.ts). The crypto
 * vectors come from `vectors.js` (`window.LABLO_CRYPTO_VECTORS`), loaded before this script; the
 * protocol samples are in the bundle (vectors-checks.ts). The page runs every check, then the
 * worker does, then a second worker runs the backup worker's checks (step 32b), then, when the
 * address carries `?relay=<base>`, the page drives the companion worker against that relay (step
 * 77c2b, relay-check.ts); the report goes to `window.__LABLO_VECTORS__` and the screen.
 */
import type { CryptoVectors } from '@lablo/crypto/check-vectors';
import RelayWorker from '@lablo/data/relay.worker?worker';
import { DataEngine } from '../data/engine';
import type { PhoneSocket } from './relay-check';
import { checkRelay } from './relay-check';
import type { VectorsReport, VectorsRun } from './vectors-protocol';
import { runChecks } from './vectors-checks';
import { relayBase, where } from './vectors-protocol';
import BackupCheckWorker from './backup-check.worker?worker';
import VectorsWorker from './vectors.worker?worker';

/** A worker that answers nothing in this long has failed (Chromium 53 runs the lot in seconds). */
const WORKER_TIMEOUT_MS = 90_000;

function inPage(vectors: CryptoVectors): Promise<VectorsRun> {
  const started = Date.now();
  return runChecks(vectors).then(
    (results): VectorsRun => ({ results, ms: Date.now() - started, error: null, where: where() }),
    (error: unknown): VectorsRun => ({ results: null, ms: Date.now() - started, error: String(error), where: where() }),
  );
}

/** A run in a worker made by `start`: the vectors go in, one `VectorsRun` comes back. */
function inWorker(vectors: CryptoVectors, start: () => Worker): Promise<VectorsRun> {
  const started = Date.now();
  return new Promise((resolve) => {
    let worker: Worker;
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ results: null, ms: Date.now() - started, error: 'the worker did not answer', where: 'worker' });
    }, WORKER_TIMEOUT_MS);
    const done = (run: VectorsRun): void => {
      clearTimeout(timer);
      worker.terminate();
      resolve(run);
    };
    try {
      worker = start();
    } catch (error) {
      clearTimeout(timer);
      resolve({ results: null, ms: Date.now() - started, error: `the worker did not start: ${String(error)}`, where: 'worker' });
      return;
    }
    worker.onmessage = (event: MessageEvent<VectorsRun>) => done(event.data);
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      done({ results: null, ms: Date.now() - started, error: `the worker failed: ${event.message}`, where: 'worker' });
    };
    worker.postMessage(vectors);
  });
}

/**
 * The relay run: an engine whose only worker is the companion worker (the TV build's, inlined as
 * the app inlines it), its sessions made by `DataEngine.relay()`, the phone on the page's own
 * `WebSocket`.
 */
function inRelay(base: string): Promise<VectorsRun> {
  const started = Date.now();
  const errors: string[] = [];
  const unused = (): never => {
    throw new Error('the vectors page starts no other data worker');
  };
  const engine = new DataEngine({
    startQueryWorker: unused,
    startIngestWorker: unused,
    startEpgWorker: unused,
    startConfigWorker: unused,
    startRelayWorker: () => new RelayWorker(),
    onWorkerError: (error) => errors.push(`${error.worker}: ${error.message}`),
  });
  return checkRelay({
    base,
    session: () => engine.relay(),
    socket: (url) => new WebSocket(url) as unknown as PhoneSocket,
    workerErrors: () => errors,
  }).then(
    (results): VectorsRun => ({ results, ms: Date.now() - started, error: null, where: where() }),
    (error: unknown): VectorsRun => ({ results: null, ms: Date.now() - started, error: String(error), where: where() }),
  );
}

function line(label: string, run: VectorsRun): string {
  if (run.results === null) return `${label}: ${run.error ?? 'no results'}`;
  let passed = 0;
  let failures = '';
  for (let i = 0; i < run.results.length; i++) {
    const result = run.results[i]!;
    if (result.ok) passed++;
    else failures += `\n  ${result.name}: ${result.detail}`;
  }
  return `${label}: ${passed}/${run.results.length} passed in ${run.ms} ms${failures}`;
}

function show(text: string): void {
  const out = document.getElementById('out');
  if (out !== null) out.textContent = text;
}

const vectors = window.LABLO_CRYPTO_VECTORS;
if (vectors === undefined) {
  const missing: VectorsRun = { results: null, ms: 0, error: 'vectors.js did not load', where: 'page' };
  window.__LABLO_VECTORS__ = { page: missing, worker: { ...missing, where: 'worker' }, backup: { ...missing, where: 'worker' }, relay: null, userAgent: navigator.userAgent };
  show(missing.error ?? '');
} else {
  show('running…');
  void inPage(vectors).then((page) =>
    inWorker(vectors, () => new VectorsWorker()).then((worker) =>
      inWorker(vectors, () => new BackupCheckWorker()).then((backup) => {
        const base = relayBase(location.search);
        return (base === null ? Promise.resolve(null) : inRelay(base)).then((relay) => {
          const report: VectorsReport = { page, worker, backup, relay, userAgent: navigator.userAgent };
          window.__LABLO_VECTORS__ = report;
          const relayLine = relay === null ? '' : `\n${line('relay', relay)}`;
          show(`${line('page', page)}\n${line('worker', worker)}\n${line('backup worker', backup)}${relayLine}\n${navigator.userAgent}`);
        });
      }),
    ),
  );
}
