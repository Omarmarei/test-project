import path from 'node:path';

/**
 * The relay e2e:web runs for the remote page (RELAY step 77d2): `wrangler dev` on the address a build
 * without `LABLO_RELAY_ORIGIN` gives the page (`RELAY_DEV_ORIGIN`, `pnpm relay:dev`'s), so
 * `pnpm build:web` needs nothing new. Its rooms live 30 s, so a spec sees a room's end. Read by
 * playwright.web.config.ts (the fourth web server) and e2e/remote-page-api.spec.ts.
 */
export const REMOTE_RELAY_PORT = 8790;
export const REMOTE_RELAY_ORIGIN = `http://127.0.0.1:${REMOTE_RELAY_PORT}`;
/** Each room's time-to-live in the run (the relay only shortens its 12 h). */
export const REMOTE_RELAY_TTL_MS = 30000;
/** Its Durable Objects, relative to apps/relay (gitignored under artifacts/). */
export const REMOTE_RELAY_STATE = '../../artifacts/relay-e2e-state';
/**
 * The run's relay (playwright.web.config.ts's fourth web server): rooms of 30 s, a local address key
 * (step 78y3: without one the relay opens no room; not a secret), and the relay's config with 240
 * joins a minute (step 79e1, apps/relay/wrangler.e2e.json), since every browser of the run joins
 * from 127.0.0.1. Here, not in the config, so a unit test can read it (test/playwright-web-config.test.ts:
 * the config's import of apps/web/test/web-db needs a database).
 */
export const REMOTE_RELAY_COMMAND = `pnpm --filter @lablo/relay exec wrangler dev --config wrangler.e2e.json --ip 127.0.0.1 --port ${REMOTE_RELAY_PORT} --persist-to ${REMOTE_RELAY_STATE} --var LABLO_RELAY_TTL_MS:${REMOTE_RELAY_TTL_MS} --var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`;
/**
 * Everything `wrangler dev` logs in the run, the worker's own output included (step 78i: the relay's
 * logs, which e2e/relay-no-plaintext.spec.ts searches). An absolute file: wrangler appends to it, so a
 * spec reads what came after its start. Gitignored under artifacts/.
 */
export const REMOTE_RELAY_LOG = path.resolve(import.meta.dirname, '../artifacts/relay-e2e-wrangler.log');
