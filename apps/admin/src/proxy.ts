/**
 * Next 16's proxy (RELAY step 94a1): every request to the panel passes Cloudflare Access's token
 * check first, or gets a 403 (a 503 while the env is wrong). See `server/proxy-handler.ts`.
 */
import { liveGate, proxyWith } from './server/proxy-handler';

export const proxy = proxyWith(liveGate(process.env));
