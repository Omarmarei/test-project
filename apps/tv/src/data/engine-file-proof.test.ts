import type { FileFeed, RpcHandlers, RpcPort } from '@lablo/data';
import { serveRpc } from '@lablo/data';
import { afterEach, describe, expect, it } from 'vitest';
import type { WorkerLike } from './engine';
import { DataEngine } from './engine';

/**
 * `DataEngine.fileMatches` (RELAY step 96e): the phone's file goes to a fresh ingest worker, port
 * transferred, for a sample of its addresses; the query worker then judges the sample.
 */

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
});

function fakeWorker(handlers: RpcHandlers, ended?: () => void): WorkerLike {
  const { port1, port2 } = new MessageChannel();
  ports.push(port1, port2);
  serveRpc(port1 as unknown as RpcPort, handlers);
  return {
    onerror: null,
    postMessage: (message, transfer) => port2.postMessage(message, transfer ?? []),
    addEventListener: (type, listener) => port2.addEventListener(type, listener),
    removeEventListener: (type, listener) => port2.removeEventListener(type, listener),
    start: () => port2.start(),
    terminate: () => ended?.(),
  };
}

describe('DataEngine.fileMatches', () => {
  it("samples the file in an ingest worker (the port transferred), then asks the query worker, then ends the ingest worker", async () => {
    const calls: string[] = [];
    const engine = new DataEngine({
      startQueryWorker: () =>
        fakeWorker({
          fileMatches: (arg: { urls: string[] }) => {
            calls.push(`match ${arg.urls.join(' ')}`);
            return arg.urls.length === 2;
          },
        }),
      startIngestWorker: () =>
        fakeWorker(
          {
            prune: () => 0,
            fileSample: (req: { file: FileFeed }) => {
              calls.push(`sample ${req.file.size} ${req.file.port instanceof MessagePort}`);
              return ['http://a.test/1.ts', 'http://a.test/2.ts'];
            },
          },
          () => calls.push('ended'),
        ),
      startEpgWorker: () => fakeWorker({}),
      startConfigWorker: () => fakeWorker({}),
      startPairWorker: () => fakeWorker({}),
      startBackupWorker: () => fakeWorker({}),
      startTelemetryWorker: () => fakeWorker({}),
    });
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    expect(await engine.fileMatches({ port: port2 as unknown as RpcPort, size: 1234 })).toBe(true);
    expect(calls).toEqual(['sample 1234 true', 'ended', 'match http://a.test/1.ts http://a.test/2.ts']);
  });
});
