// The vectors page's relay run (RELAY step 77c2b) and the harness that reads it on Chromium 68: tools
// import no app, so the harness keeps its own copies, pinned here against their owners. The check
// names (apps/tv/src/vectors/relay-check.ts), the relay's address in each container (the TV build's
// dev relay, tv-defines.config.ts) and the self-test seed against the RPC's real call messages.
import type { RpcPort } from '@lablo/data';
import { createRelayClient } from '@lablo/data';
import { describe, expect, it } from 'vitest';
import { RELAY_CHECK_NAMES } from '../apps/tv/src/vectors/relay-check';
import { RELAY_ORIGIN } from '../tools/engines/src/relay-server';
import { RELAY_CHECKS, VECTORS_RELAY_SEED } from '../tools/engines/src/vectors';
import { DEV_RELAY_BASE } from '../tv-defines.config';

describe("the vectors page's relay run and its harness", () => {
  it('reads the checks under the names the page gives them, in their order', () => {
    expect(RELAY_CHECKS).toEqual(RELAY_CHECK_NAMES);
  });

  it("gives the TV's worker the TV build's dev relay address", () => {
    expect(RELAY_ORIGIN).toBe(DEV_RELAY_BASE);
  });

  it("seeds a page whose close call never reaches the companion worker, and nothing else is dropped", () => {
    const posted: string[] = [];
    class FakeWorker {
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage(message: { m?: string }): void {
        posted.push(message.m ?? '?');
      }
      addEventListener(): void {}
      removeEventListener(): void {}
      start(): void {}
      terminate(): void {}
    }
    new Function('Worker', VECTORS_RELAY_SEED.script)(FakeWorker);
    const client = createRelayClient(new FakeWorker() as unknown as RpcPort);
    const calls = [client.call('open', { base: 'http://relay.test', lang: 'en' }), client.call('close'), client.call('take', { session: 1 })];
    expect(posted).toEqual(['open', 'take']);
    client.close();
    return Promise.allSettled(calls);
  });
});
