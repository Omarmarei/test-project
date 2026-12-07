import type { RpcHandlers, RpcPort } from '@lablo/data';
import { serveRpc } from '@lablo/data';
import { afterEach, describe, expect, it } from 'vitest';
import type { WorkerLike } from './engine';
import { DataEngine } from './engine';

/**
 * `DataEngine.pairing(platform)` (RELAY step 83b): the session's status carries the platform it
 * was given to the pair worker, so the phone's "Rate Lablo" opens that TV's store; `null` (the
 * desktop dev app) carries none. The worker builds the body (pair-service.test.ts).
 */

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
});

/** A worker that answers `handlers`. */
function fakeWorker(handlers: RpcHandlers): WorkerLike {
  const { port1, port2 } = new MessageChannel();
  ports.push(port1, port2);
  serveRpc(port1 as unknown as RpcPort, handlers);
  return {
    onerror: null,
    postMessage: (message, transfer) => port2.postMessage(message, transfer ?? []),
    addEventListener: (type, listener) => port2.addEventListener(type, listener),
    removeEventListener: (type, listener) => port2.removeEventListener(type, listener),
    start: () => port2.start(),
    terminate: () => undefined,
  };
}

function setup() {
  const asked: unknown[] = [];
  const engine = new DataEngine({
    startQueryWorker: () => fakeWorker({}),
    startIngestWorker: () => fakeWorker({}),
    startEpgWorker: () => fakeWorker({}),
    startConfigWorker: () => fakeWorker({}),
    startPairWorker: () =>
      fakeWorker({
        status: (req: unknown) => {
          asked.push(req);
          return { ok: true };
        },
      }),
    startBackupWorker: () => fakeWorker({}),
    startTelemetryWorker: () => fakeWorker({}),
  });
  return { engine, asked };
}

describe('DataEngine.pairing and the platform (RELAY step 83b)', () => {
  it("sends the build's platform with the status", async () => {
    const t = setup();
    for (const platform of ['tizen', 'webos'] as const) {
      const session = t.engine.pairing(platform);
      expect(await session.status('ok')).toEqual({ ok: true });
      session.close();
    }
    expect(t.asked).toStrictEqual([
      { status: 'ok', platform: 'tizen' },
      { status: 'ok', platform: 'webos' },
    ]);
  });

  it('sends none for the desktop dev app', async () => {
    const t = setup();
    const session = t.engine.pairing(null);
    expect(await session.status('joined')).toEqual({ ok: true });
    session.close();
    expect(t.asked).toStrictEqual([{ status: 'joined' }]);
  });
});
