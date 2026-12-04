import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REMOTE_RELAY_COMMAND } from '../e2e/remote-relay';

describe("e2e:web's relay (playwright.web.config.ts, e2e/remote-relay.ts)", () => {
  it("runs from the relay's e2e config, 240 joins a minute for the run's 127.0.0.1 (RELAY step 79e1)", () => {
    // apps/relay/wrangler.e2e.json (pinned to the relay's own by apps/relay/src/config.test.ts); without it the run's
    // browsers share production's 60, which leg 315 measured at 59 in the busiest minute.
    expect(REMOTE_RELAY_COMMAND).toMatch(/^pnpm --filter @lablo\/relay exec wrangler dev --config wrangler\.e2e\.json /);
    // The config is read as text: importing it loads apps/web/test/web-db, which needs a database (not in CI's unit job).
    const config = readFileSync(new URL('../playwright.web.config.ts', import.meta.url), 'utf8');
    expect(config.split('command: REMOTE_RELAY_COMMAND,')).toHaveLength(2);
  });
});
