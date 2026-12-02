/**
 * The remote page's socket (RELAY step 77d2, ADR-017): the only file in `apps/web` that may open a
 * `WebSocket` (eslint.config.js's `WEBSOCKET_ALLOWED_RULES`, proven by
 * test/lint-web-outbound.test.ts). It runs in the phone's browser, to the relay's origin the build
 * names, which the page's `connect-src` alone allows (`relayCsp` in next.config.ts).
 */
import type { PhoneSocket } from './phone-relay';

export function browserSocket(url: string): PhoneSocket {
  return new WebSocket(url) as unknown as PhoneSocket;
}
