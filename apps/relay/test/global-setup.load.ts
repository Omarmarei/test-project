/**
 * `pnpm load:relay`'s server (RELAY step 77e): the relay under `wrangler dev` (relay-server.ts), a
 * process of its own, so its rate-limit counters are not `pnpm test:relay`'s. Rooms keep their 12 h;
 * only the idle time is shortened, so the run sees rooms nobody joined, and rooms everybody left, end.
 */
import type { TestProject } from 'vitest/node';
import { startRelay } from './relay-server';

declare module 'vitest' {
  export interface ProvidedContext {
    relayUrl: string;
  }
}

/** The idle time the load run shortens the room's 10 minutes to (ms). */
export const LOAD_IDLE_MS = 5000;

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const relay = await startRelay({ LABLO_RELAY_IDLE_MS: String(LOAD_IDLE_MS) });
  project.provide('relayUrl', relay.url);
  return relay.stop;
}
