// The companion worker as the TV runs it (RELAY step 77c2a), for test/relay-worker-bundle.test.ts
// (a fake relay) and test/relay-worker.relay.test.ts (the relay under `wrangler dev`):
// packages/data/src/relay.worker.ts bundled by the TV pipeline (Rollup IIFE, Babel chrome 68,
// core-js, the ES2019 gate), started in a fresh realm that stands in for a Chromium 68 worker (none
// of the newer APIs 68 lacks, no `globalThis`, no code generation), with the `fetch` and the
// `WebSocket` a test gives it, and the app's real client (`createRelayClient`) on the other end.
import { randomFillSync } from 'node:crypto';
import { join } from 'node:path';
import vm from 'node:vm';
import type { RelayClient } from '@lablo/data';
import { createRelayClient } from '@lablo/data';
import { expect } from 'vitest';
import { bundleIife } from '../tools/build/src/bundle';
import { CHROMIUM_68_MISSING, pipe } from './realm-support';

let bundled: Promise<string> | null = null;
/** The worker as the TV build bundles it (once per file). */
export function relayWorkerCode(): Promise<string> {
  bundled ??= bundleIife({ input: join(import.meta.dirname, '..', 'packages', 'data', 'src', 'relay.worker.ts'), platform: 'webos', label: 'relay.worker.js' }).then((b) => b.code);
  return bundled;
}

/** What the realm's `WebSocket` constructor is given and makes. */
export type RealmSocketFactory = new (url: string) => unknown;

/** A started worker: the app's client, and a way to hand the realm bytes it can read as its own. */
export interface RelayRealm {
  readonly client: RelayClient;
  /** `bytes` as an `ArrayBuffer` of the realm (a socket's binary message, as the worker's own would be). */
  readonly buffer: (bytes: Uint8Array) => ArrayBuffer;
}

/**
 * Starts `code` in a fresh Chromium 68 stand-in realm. `Socket(realm)` is the realm's `WebSocket`:
 * it gets `RelayRealm.buffer` so its binary messages are the realm's own `ArrayBuffer`s (the
 * client checks `instanceof ArrayBuffer`, as one realm does in a real worker).
 */
export function startRelayRealm(code: string, fetch: unknown, Socket: (buffer: RelayRealm['buffer']) => RealmSocketFactory): RelayRealm {
  const [workerPort, appPort] = pipe();
  let RealmBytes: Uint8ArrayConstructor | null = null;
  const buffer = (bytes: Uint8Array): ArrayBuffer => {
    const copy = new RealmBytes!(bytes.length);
    copy.set(bytes);
    return copy.buffer as ArrayBuffer;
  };
  const realm = vm.createContext(
    {
      fetch,
      WebSocket: Socket(buffer),
      TextEncoder,
      TextDecoder,
      postMessage: workerPort.postMessage,
      addEventListener: workerPort.addEventListener,
      removeEventListener: workerPort.removeEventListener,
      setTimeout,
      clearTimeout,
      crypto: { getRandomValues: (array: Uint8Array): Uint8Array => randomFillSync(array) },
    },
    { codeGeneration: { strings: false, wasm: false } },
  );
  vm.runInContext('var self = this;', realm);
  vm.runInContext(CHROMIUM_68_MISSING, realm);
  expect(vm.runInContext('typeof globalThis + " " + typeof Object.fromEntries', realm)).toBe('undefined undefined');
  expect(() => vm.runInContext('new Function("return 1")', realm)).toThrow(/Code generation from strings disallowed/);
  RealmBytes = vm.runInContext('Uint8Array', realm) as Uint8ArrayConstructor;
  vm.runInContext(code, realm);
  return { client: createRelayClient(appPort), buffer };
}
