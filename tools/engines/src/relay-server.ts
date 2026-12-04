/**
 * The relay for the vectors page's relay run (RELAY step 77c2b): apps/relay under `wrangler dev`, as
 * `pnpm test:relay` starts it (apps/relay/test/global-setup.relay.ts), on free ports with its Durable
 * Objects in a fresh folder and the rooms' time-to-live shortened, so room B's end comes within the
 * run. Each engine's container reaches it as its own 127.0.0.1:`RELAY_PORT` (`forwardToHost`), the TV
 * build's dev relay address (`DEV_RELAY_BASE` in tv-defines.config.ts; test/vectors-relay.test.ts pins
 * the two). A fresh relay per run: its rate limits start empty (two opens a page run).
 *
 * tools import no app: wrangler is run by its path in apps/relay's node_modules.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** The container's own port forwarded to the relay: `DEV_RELAY_BASE`'s. */
export const RELAY_PORT = 8790;
/** The relay as the page in each container gives it to the TV's worker (`?relay=`). */
export const RELAY_ORIGIN = `http://127.0.0.1:${RELAY_PORT}`;
/** Each room's time-to-live in the run (the relay only shortens its 12 h): room B ends within the run. */
export const RELAY_TTL_MS = 25000;
const START_LIMIT_MS = 90000;

/**
 * Where the relay listens: Docker Desktop forwards `host.docker.internal` to the host's loopback; on
 * Linux (CI) it is the bridge's gateway, so every interface there, as the pair server does.
 */
export function relayHost(platform: NodeJS.Platform = process.platform): string {
  return platform === 'linux' ? '0.0.0.0' : '127.0.0.1';
}

export function wranglerPath(root: string): string {
  return path.join(root, 'apps', 'relay', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
}

export function wranglerArgs(options: { wrangler: string; host: string; port: number; inspector: number; state: string }): string[] {
  return [
    options.wrangler,
    'dev',
    '--ip',
    options.host,
    '--port',
    String(options.port),
    '--inspector-port',
    String(options.inspector),
    '--persist-to',
    options.state,
    '--var',
    `LABLO_RELAY_TTL_MS:${RELAY_TTL_MS}`,
    // Without an address key the relay opens no room (step 78y3); this one is local, not a secret.
    '--var',
    'LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret',
  ];
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => (typeof address === 'object' && address !== null ? resolve(address.port) : reject(new Error('no free port'))));
    });
  });
}

export interface RelayServer {
  /** The host's port, which `forwardToHost` takes. */
  readonly port: number;
  stop(): Promise<void>;
}

/** apps/relay under `wrangler dev`, answering `/v1/health`; stopped with its workerd by `stop`. */
export async function startRelayServer(root: string): Promise<RelayServer> {
  const port = await freePort();
  const inspector = await freePort();
  const state = mkdtempSync(path.join(tmpdir(), 'lablo-engines-relay-'));
  const child = spawn(process.execPath, wranglerArgs({ wrangler: wranglerPath(root), host: relayHost(), port, inspector, state }), {
    cwd: path.join(root, 'apps', 'relay'),
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    // Its own process group on Linux, so stop() ends workerd with it.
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

  const until = Date.now() + START_LIMIT_MS;
  while (Date.now() < until) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/v1/health`)).ok) return { port, stop };
    } catch {
      // Not listening yet.
    }
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await stop();
  throw new Error(`wrangler dev (the relay for the vectors page) didn't answer within ${START_LIMIT_MS / 1000} s:\n${output}`);
}
