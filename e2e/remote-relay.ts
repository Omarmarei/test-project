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
