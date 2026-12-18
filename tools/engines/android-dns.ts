/**
 * `pnpm android:dns`: keeps an Android emulator off production (RELAY step 100c; step 95h for
 * the browsers). See src/dns-guard.ts.
 *
 *   pnpm android:dns serve [--port 53] [--upstream <ip>]
 *     The guard on 127.0.0.1. Start it first, then the emulator with `-dns-server 127.0.0.1`
 *     (that flag takes no port, so the guard needs 53; on Linux that port needs root or
 *     `sysctl net.ipv4.ip_unprivileged_port_start=53`). The upstream defaults to the machine's
 *     first IPv4 resolver that isn't the guard itself.
 *
 *   pnpm android:dns check <adb serial> [--control <name> [--wait <seconds>]]
 *     Fails unless every production name (`lablo.net`, the API's and the relay's hosts, and a
 *     made-up name under the domain) is unknown on the device. `--control` names a lookup that
 *     must succeed, to show the device's resolver works at all; `--wait` first waits that long
 *     for it, since a device just booted has no network yet and every name is unknown then
 *     (CI's first run, step 101b: the production names "passed" with no resolver at all).
 */
import { spawnSync } from 'node:child_process';
import { getServers } from 'node:dns';
import { PRODUCTION_DOMAIN } from '../../tv-defines.config';
import { productionNames, readPing, startDnsGuard, type Lookup } from './src/dns-guard';

const GUARD_HOST = '127.0.0.1';

function lookup(serial: string, name: string): Lookup {
  const run = spawnSync('adb', ['-s', serial, 'shell', 'ping', '-c', '1', '-W', '2', name], { encoding: 'utf8', timeout: 20_000 });
  return readPing(`${run.stdout ?? ''}\n${run.stderr ?? ''}`);
}

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
}

async function serve(args: string[]): Promise<void> {
  const port = Number(option(args, '--port') ?? '53');
  const upstreamHost = option(args, '--upstream') ?? getServers().find((server) => /^\d+\.\d+\.\d+\.\d+$/.test(server) && server !== GUARD_HOST);
  if (upstreamHost === undefined) throw new Error('no IPv4 upstream resolver found: pass --upstream <ip>');
  const guard = await startDnsGuard({
    listen: { host: GUARD_HOST, port },
    upstream: { host: upstreamHost, port: 53 },
    onQuestion: (name, verdict) => {
      if (verdict === 'blocked') console.log(`blocked ${name}`);
    },
  });
  console.log(`dns guard on ${GUARD_HOST}:${guard.port}, upstream ${upstreamHost}: ${PRODUCTION_DOMAIN} and its names get NXDOMAIN`);
  const stop = (): void => {
    console.log(`dns guard stops: ${JSON.stringify(guard.counts)}`);
    void guard.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

async function check(args: string[]): Promise<number> {
  const serial = args[0];
  if (serial === undefined || serial.startsWith('--')) throw new Error('usage: android:dns check <adb serial> [--control <name> [--wait <seconds>]]');
  const control = option(args, '--control');
  const waitMs = Number(option(args, '--wait') ?? '0') * 1000;
  if (control !== undefined && waitMs > 0) {
    // The production names are checked only once the device resolves names at all.
    const started = Date.now();
    while (lookup(serial, control).kind !== 'resolved' && Date.now() - started < waitMs) await new Promise((resolve) => setTimeout(resolve, 2_000));
    console.log(`control ${control}: waited ${((Date.now() - started) / 1000).toFixed(0)} s for the device's resolver`);
  }
  let failed = 0;
  for (const name of productionNames()) {
    const seen = lookup(serial, name);
    const ok = seen.kind === 'unknown';
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${seen.kind === 'resolved' ? `resolves to ${seen.address}` : seen.kind === 'unclear' ? `unclear: ${seen.output}` : 'unknown host'}`);
  }
  if (control !== undefined) {
    const seen = lookup(serial, control);
    const ok = seen.kind === 'resolved';
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} control ${control}: ${seen.kind === 'resolved' ? `resolves to ${seen.address}` : seen.kind}`);
  }
  console.log(failed === 0 ? 'the device never reaches production by name' : `${failed} check(s) failed`);
  return failed === 0 ? 0 : 1;
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'serve') {
  await serve(rest);
} else if (command === 'check') {
  process.exitCode = await check(rest);
} else {
  console.error('usage: android:dns serve [--port 53] [--upstream <ip>] | check <adb serial> [--control <name> [--wait <seconds>]]');
  process.exitCode = 2;
}
