/**
 * `pnpm test:relay`'s server (ADR-017, RELAY step 77a): the relay under `wrangler dev` on free
 * ports (relay-server.ts), its Durable Objects kept in a fresh folder, the room's times shortened by
 * `--var` (12 h and 10 min would never end in a test), and stopped with its workerd children afterwards.
 */
import type { TestProject } from 'vitest/node';
import { startRelay } from './relay-server';

declare module 'vitest' {
  export interface ProvidedContext {
    relayUrl: string;
  }
}

/** What the tests shorten the room's times to (ms). */
export const TEST_TTL_MS = 8000;
export const TEST_IDLE_MS = 3000;
/**
 * The cap of live rooms per address (step 78y3), lowered below the open limit's 10 so the cap is
 * what refuses, and above the most rooms 127.0.0.1 holds at once in the other tests.
 */
export const TEST_ROOM_CAP = 6;

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const relay = await startRelay({ LABLO_RELAY_TTL_MS: String(TEST_TTL_MS), LABLO_RELAY_IDLE_MS: String(TEST_IDLE_MS), LABLO_RELAY_ROOM_CAP: String(TEST_ROOM_CAP) });
  project.provide('relayUrl', relay.url);
  return relay.stop;
}
