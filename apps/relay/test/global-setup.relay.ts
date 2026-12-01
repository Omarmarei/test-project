/**
 * `pnpm test:relay`'s server (ADR-017, RELAY step 77a): the relay under `wrangler dev` on free
 * ports, its Durable Objects kept in a fresh folder, the room's times shortened by `--var` (12 h
 * and 10 min would never end in a test), and stopped with its workerd children afterwards.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    relayUrl: string;
  }
}

/** What the tests shorten the room's times to (ms). */
export const TEST_TTL_MS = 8000;
export const TEST_IDLE_MS = 3000;

const APP = join(import.meta.dirname, '..');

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

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const port = await freePort();
  const inspector = await freePort();
  const state = mkdtempSync(join(tmpdir(), 'lablo-relay-'));
  const wrangler = join(APP, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const args = [
    wrangler,
    'dev',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--inspector-port',
    String(inspector),
    '--persist-to',
    state,
    '--var',
    `LABLO_RELAY_TTL_MS:${TEST_TTL_MS}`,
    '--var',
    `LABLO_RELAY_IDLE_MS:${TEST_IDLE_MS}`,
  ];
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
  project.provide('relayUrl', url);
  return stop;
}
