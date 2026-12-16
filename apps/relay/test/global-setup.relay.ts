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
    /** The second relay, whose addresses have `TEST_DAY_USE` units a day. */
    relayDayUrl: string;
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

/**
 * An address's day on a relay of its own (step 98d3): what one room tells first, so its first
 * telling uses the day up. The room's times there are production's.
 */
export const TEST_DAY_USE = 100;

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const relay = await startRelay({ LABLO_RELAY_TTL_MS: String(TEST_TTL_MS), LABLO_RELAY_IDLE_MS: String(TEST_IDLE_MS), LABLO_RELAY_ROOM_CAP: String(TEST_ROOM_CAP) });
  try {
    const day = await startRelay({ LABLO_RELAY_DAY_USE: String(TEST_DAY_USE) });
    project.provide('relayUrl', relay.url);
    project.provide('relayDayUrl', day.url);
    return async () => {
      await day.stop();
      await relay.stop();
    };
  } catch (error) {
    await relay.stop();
    throw error;
  }
}
