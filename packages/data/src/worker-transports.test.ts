import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Which workers ask a provider and which ask our own servers (RELAY step 101d). On Android a
 * provider's address must go through the shell's route (`providerTransport`); our API, relay and
 * storage answer any origin over https and stay direct (`fetchTransport`). A worker entry is one
 * line, so this reads the sources: the emulator walk would not notice a list fetched directly,
 * since a debug build allows it.
 */
const PROVIDER_WORKERS = ['epg.worker.ts', 'ingest.worker.ts', 'query.worker.ts'];

describe("the workers' transports", () => {
  const dir = import.meta.dirname;
  const workers = readdirSync(dir).filter((name) => name.endsWith('.worker.ts'));

  it('knows every worker', () => {
    expect(workers.length).toBeGreaterThanOrEqual(11);
    for (const name of PROVIDER_WORKERS) expect(workers).toContain(name);
  });

  for (const name of workers) {
    it(`${name} ${PROVIDER_WORKERS.includes(name) ? "asks a provider through Android's route" : 'never takes the route'}`, () => {
      const source = readFileSync(path.join(dir, name), 'utf8');
      if (PROVIDER_WORKERS.includes(name)) {
        expect(source).toMatch(/transport: providerTransport\(\)/);
        expect(source).not.toMatch(/fetchTransport/);
      } else {
        expect(source).not.toMatch(/providerTransport|routedTransport/);
      }
    });
  }
});
