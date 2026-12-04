import { describe, expect, it } from 'vitest';
import config from '../playwright.web.config';
import { REMOTE_RELAY_ORIGIN } from '../e2e/remote-relay';

describe("e2e:web's config (playwright.web.config.ts)", () => {
  it("runs the relay from its e2e config, 240 joins a minute for the run's 127.0.0.1 (RELAY step 79e1)", () => {
    const servers = [config.webServer ?? []].flat();
    const relay = servers.filter((server) => server.url === `${REMOTE_RELAY_ORIGIN}/v1/health`);
    expect(relay).toHaveLength(1);
    // apps/relay/wrangler.e2e.json (pinned to the relay's own by apps/relay/src/config.test.ts); without it the run's
    // browsers share production's 60, which leg 315 measured at 59 in the busiest minute.
    expect(relay[0]?.command).toMatch(/^pnpm --filter @lablo\/relay exec wrangler dev --config wrangler\.e2e\.json /);
  });
});
