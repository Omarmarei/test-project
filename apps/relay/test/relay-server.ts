/**
 * The relay under `wrangler dev` for the runs against workerd (ADR-017): `pnpm test:relay`
 * (global-setup.relay.ts, RELAY step 77a) and `pnpm load:relay` (global-setup.load.ts, step 77e).
 * Each run gets its own process on free ports, its Durable Objects in a fresh folder, and so its own
 * rate-limit counters; `vars` may shorten the room's times (`roomTimes` takes only shorter values).
 * `stop` ends wrangler with its workerd children and deletes the folder.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = join(import.meta.dirname, '..');

export interface RelayServer {
  readonly url: string;
  stop(): Promise<void>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => (typeof address === 'object' && address !== null ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

async function waitForHealth(url: string, output: () => string): Promise<void> {
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    try {
      if ((await fetch(`${url}/v1/health`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`wrangler dev didn't answer within 90 s:\n${output()}`);
}

/**
 * The address key of every local relay (step 78y3): not a secret. Without a key the relay opens no
 * room; production's is a Worker secret set at step 34 (runbook relay.md).
 */
export const LOCAL_ADDRESS_KEY = 'lablo-local-relay-address-key-not-secret';

/** Starts the relay; `vars` are `wrangler dev --var` pairs (the room's shortened times, a lower cap). */
export async function startRelay(vars: Readonly<Record<string, string>>): Promise<RelayServer> {
  const port = await freePort();
  const inspector = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'lablo-relay-'));
  const wrangler = join(APP, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const args = [wrangler, 'dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', state];
  for (const [name, value] of Object.entries({ LABLO_RELAY_ADDRESS_KEY: LOCAL_ADDRESS_KEY, ...vars })) args.push('--var', `${name}:${value}`);
  const child = spawn(process.execPath, args, {
    cwd: APP,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    // Its own process group on Linux, so the teardown stops workerd with it.
    detached: process.platform !== 'win32',
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));

  const stop = async (): Promise<void> => {
    if (child.pid !== undefined && child.exitCode === null) {
      try {
        if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        else process.kill(-child.pid, 'SIGTERM');
      } catch {
        // Gone already.
      }
    }
    // Windows frees workerd's files a moment after taskkill returns.
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        rmSync(state, { recursive: true, force: true });
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  };

  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(url, () => output);
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, stop };
}
