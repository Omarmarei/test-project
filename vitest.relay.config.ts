import type { TestSpecification } from 'vitest/node';
import { BaseSequencer } from 'vitest/node';
import { defineConfig } from 'vitest/config';

/** The file whose last test uses up the address's opens for the minute. */
const OPENS_LAST = 'apps/relay/test/relay.relay.test.ts';

/** Every other file first (by path), then that one: the rest need opens of their own. */
class OpensLast extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const last = (file: TestSpecification): number => (file.moduleId.replace(/\\/g, '/').endsWith(OPENS_LAST) ? 1 : 0);
    return [...files].sort((a, b) => last(a) - last(b) || a.moduleId.localeCompare(b.moduleId));
  }
}

/**
 * `pnpm test:relay` (RELAY steps 77a, 77c1 and 77c2a, docs/runbooks/relay.md): the relay under a
 * real `wrangler dev` (apps/relay/test/global-setup.relay.ts), with WebSockets from Node: the relay's
 * own tests, the TV's client against it (test/relay-client.relay.test.ts), and the bundled companion
 * worker in a Chromium 68 stand-in realm (test/relay-worker.relay.test.ts). Kept out of
 * `pnpm test`, whose runs of the room's logic and the client's need no workerd. CI's `relay` job
 * runs it.
 */
export default defineConfig({
  test: {
    include: ['apps/relay/test/**/*.relay.test.ts', 'test/**/*.relay.test.ts'],
    globalSetup: ['apps/relay/test/global-setup.relay.ts'],
    // One server, one address's rate limits: the files run one after another, the opens' last user last.
    fileParallelism: false,
    sequence: { sequencer: OpensLast },
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
