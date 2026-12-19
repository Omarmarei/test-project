/**
 * `pnpm android:walk <adb serial> <test apk> [--mock <origin>] [--out <folder>]`: the Android
 * emulator walk (RELAY step 101b; src/android-walk.ts says what it checks). It installs the test
 * copy, clears its data, lets the device reach the mock provider over `adb reverse`, opens the app,
 * finds its WebView's DevTools socket and forwards it, then walks setup to the live screen. From the
 * app's page it then asks each of the mock's faults through the shell's network route and compares
 * the answers with a TV's own fetch of the same address (step 101d, `routeCases`). Last, the player
 * (step 101e, `runPlayerChecks`): full screen, three zaps with never more than one stream open at
 * the provider, and a channel that answers 404 (the mock's `provider-errors` scenario). Then the
 * shell's player beyond a channel (step 101f, `runShellPlayerChecks`): its stats, HOME and back,
 * film 206's text and picture subtitles, and the Picture button's fits.
 *
 * It writes `report.json`, the steps' screenshots and the app's logcat to the out folder (default
 * `artifacts/android`) and fails unless every check passed. Needs adb on PATH, `pnpm mock` running
 * at `--mock` (default http://127.0.0.1:8080) with its media (`pnpm mock:media`: placeholder bytes
 * never play), and the emulator started behind `pnpm android:dns
 * serve` (CI's `android-emulator` job does all of it; docs/runbooks/android-build.md by hand).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ANDROID_NET_ROUTE } from '../../tv-defines.config';
import type { AndroidRun, MockSource, PlayerRun, RouteCheck, ShellPlayerRun } from './src/android-walk';
import {
  ACTIVITY,
  TEST_APP_ID,
  WALK_PAGE,
  appUrl,
  devtoolsRefused,
  devtoolsSocket,
  evaluateAndroidRun,
  firstFrames,
  forwardedPort,
  openStreams,
  pidOf,
  playerFailures,
  routeCases,
  routeFailures,
  runAndroidWalk,
  runPlayerChecks,
  runRouteChecks,
  runShellPlayerChecks,
  setupRouteFailures,
  shellPlayerFailures,
  typedLink,
} from './src/android-walk';
import type { CdpClient } from './src/cdp';
import { connectToPage, waitForDevtools } from './src/cdp';
import { delay } from './src/scenario';

/** The app's own logcat tags (MainActivity.kt), its crashes, and the WebView's. */
const LOG_TAGS = ['LabloConsole:*', 'LabloNet:*', 'LabloKeys:*', 'LabloPlayer:*', 'AndroidRuntime:*', 'chromium:*', '*:S'];

function option(args: readonly string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
}

function adb(serial: string, args: readonly string[], timeoutMs = 60_000): { ok: boolean; out: string } {
  const run = spawnSync('adb', ['-s', serial, ...args], { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  return { ok: run.status === 0, out: `${run.stdout ?? ''}${run.stderr ?? ''}` };
}

/** Runs an adb command that must succeed. */
function must(serial: string, what: string, args: readonly string[], timeoutMs?: number): string {
  const run = adb(serial, args, timeoutMs);
  if (!run.ok) throw new Error(`${what} failed: ${run.out.trim()}`);
  return run.out;
}

/** The device's screen as PNG bytes. */
function screencap(serial: string): Buffer {
  const run = spawnSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 30_000, maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`screencap failed: ${run.stderr.toString().trim()}`);
  return run.stdout;
}

/**
 * Connects to the page, trying again: the first request after `/json/version` once failed on
 * the WebView's forwarded socket ("fetch failed", leg 675).
 */
async function connect(port: number): Promise<CdpClient> {
  let last: unknown = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await connectToPage(port);
    } catch (error) {
      last = error;
      await delay(1_000);
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** Polls `read` until it gives a value or the time is up. */
async function until<T>(what: string, read: () => T | null, timeoutMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = read();
    if (value !== null) return value;
    await delay(500);
  }
  throw new Error(`${what}: nothing after ${timeoutMs / 1000} s`);
}

async function main(): Promise<number> {
  const [serial, apk, ...rest] = process.argv.slice(2);
  if (serial === undefined || apk === undefined || serial.startsWith('--') || apk.startsWith('--')) {
    console.error('usage: android:walk <adb serial> <test apk> [--mock http://127.0.0.1:8080] [--out artifacts/android]');
    return 2;
  }
  const mock = option(rest, '--mock') ?? 'http://127.0.0.1:8080';
  const out = path.resolve(option(rest, '--out') ?? 'artifacts/android');
  mkdirSync(out, { recursive: true });
  const mockPort = new URL(mock).port === '' ? '80' : new URL(mock).port;
  const started = Date.now();
  let devPort: number | null = null;
  let run: AndroidRun | null = null;
  let source: MockSource | null = null;
  let route: RouteCheck[] = [];
  let player: PlayerRun | null = null;
  let shellPlayer: ShellPlayerRun | null = null;
  const failures: string[] = [];
  try {
    must(serial, 'installing the test copy', ['install', '-r', apk], 180_000);
    must(serial, "clearing the app's data", ['shell', 'pm', 'clear', TEST_APP_ID]);
    must(serial, 'adb reverse to the mock', ['reverse', `tcp:${mockPort}`, `tcp:${mockPort}`]);
    const answer = await fetch(`${mock}/__lab/source`);
    if (!answer.ok) throw new Error(`the mock's /__lab/source answered ${answer.status}`);
    source = (await answer.json()) as MockSource;
    console.log(`mock: ${source.live} live channels, ${source.items} entries`);

    let opened: { readonly pid: number; readonly browser: string; readonly client: CdpClient } | null = null;
    for (let attempt = 1; opened === null; attempt += 1) {
      must(serial, 'opening the app', ['shell', 'am', 'start', '-n', `${TEST_APP_ID}/${ACTIVITY}`, '--es', 'page', `'${WALK_PAGE}'`]);
      const pid = await until('the app process', () => pidOf(adb(serial, ['shell', 'pidof', TEST_APP_ID]).out), 30_000);
      const socket = await until("the WebView's DevTools socket", () => devtoolsSocket(adb(serial, ['shell', 'cat', '/proc/net/unix']).out, pid), 30_000);
      devPort = forwardedPort(must(serial, 'forwarding DevTools', ['forward', 'tcp:0', `localabstract:${socket}`]));
      if (devPort === null) throw new Error('adb forward named no port');
      let client: CdpClient | null = null;
      try {
        const browser = (await waitForDevtools(devPort, 30_000)).Browser;
        // The page's socket and its domains too: in leg 677 `/json/version` answered and the page's
        // socket then refused every connection, or closed at the first command.
        client = await connect(devPort);
        for (const domain of ['Page', 'Runtime', 'Console', 'Log']) await client.send(`${domain}.enable`);
        opened = { pid, browser, client };
      } catch (error) {
        client?.close();
        // Only after WebView's own "Cannot start http server for devtools", and only once: a new process brings it back.
        if (attempt > 1 || !devtoolsRefused(adb(serial, ['logcat', '-d', '-v', 'time', 'chromium:E', '*:S']).out, pid)) throw error;
        console.log(`DevTools never answered in process ${pid} (WebView: "Cannot start http server for devtools"); the app's data cleared and the app opened again`);
        adb(serial, ['forward', '--remove', `tcp:${devPort}`]);
        devPort = null;
        must(serial, "clearing the app's data", ['shell', 'pm', 'clear', TEST_APP_ID]);
      }
    }
    if (devPort === null) throw new Error('DevTools has no forwarded port');
    console.log(`DevTools: ${opened.browser} on port ${devPort} (process ${opened.pid})`);

    const client = opened.client;
    try {
      run = await runAndroidWalk(client, appUrl(WALK_PAGE), typedLink(source.m3u), {
        bootTimeoutMs: 90_000,
        keyTimeoutMs: 15_000,
        loadTimeoutMs: 180_000,
        liveTimeoutMs: 45_000,
        screenshot: (screen) => path.join(out, `android-${screen}.png`),
        capture: () => screencap(serial),
        save: (file, png) => writeFileSync(file, png),
      });
      // The checks below need the live screen: a setup that stopped short is its own failure, and theirs
      // would only repeat it (PR #103's CI: a link typed wrong, then "no full-screen player").
      if (run.steps.length === run.planned && run.steps.every((step) => step.met)) {
        // The network route (step 101d): setup's own requests, then from the app's page each fault through the route against a TV's own fetch.
        failures.push(...setupRouteFailures(adb(serial, ['logcat', '-d', '-v', 'time', 'LabloNet:I', '*:S']).out, opened.pid, new URL(source.m3u).origin));
        const listed = await fetch(source.m3u);
        await listed.arrayBuffer();
        route = await runRouteChecks(client, ANDROID_NET_ROUTE, routeCases(source.m3u, listed.headers.get('etag')));
        // The player (step 101e), on the live screen setup ended on.
        const pid = opened.pid;
        const connections = async (): Promise<number> => {
          const open = await fetch(`${mock}/__mock/connections`);
          if (!open.ok) throw new Error(`the mock's /__mock/connections answered ${open.status}`);
          return openStreams(await open.json());
        };
        const playerLog = (): string => adb(serial, ['logcat', '-d', '-v', 'time', 'LabloPlayer:I', '*:S']).out;
        const capture = (): Buffer => screencap(serial);
        const save = (name: string, png: Buffer): void => writeFileSync(path.join(out, `android-${name}.png`), png);
        player = await runPlayerChecks(
          client,
          {
            connections,
            firstFrames: () => firstFrames(playerLog(), pid),
            scenario: async (name) => {
              const switched = await fetch(`${mock}/__mock/scenario`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
              if (!switched.ok) throw new Error(`the mock's scenario ${name ?? 'off'}: ${switched.status} ${await switched.text()}`);
            },
            capture,
            save,
          },
          { playTimeoutMs: 30_000, closeTimeoutMs: 5_000, sampleMs: 100, zaps: 3 },
        );
        // The shell's player beyond a channel (step 101f), from the error card the player's walk ended on.
        if (playerFailures(player).length === 0) {
          const own = new RegExp(`/LabloPlayer\\(\\s*${pid}\\): `);
          shellPlayer = await runShellPlayerChecks(
            client,
            {
              connections,
              playerLog: () =>
                playerLog()
                  .split('\n')
                  .filter((line) => own.test(line))
                  .map((line) => line.trim()),
              home: () => void adb(serial, ['shell', 'input', 'keyevent', 'KEYCODE_HOME']),
              launch: () => void adb(serial, ['shell', 'am', 'start', '-n', `${TEST_APP_ID}/${ACTIVITY}`]),
              capture,
              save,
            },
            { timeoutMs: 20_000 },
          );
        }
      }
    } finally {
      client.close();
    }
    failures.push(
      ...evaluateAndroidRun(run, source),
      ...routeFailures(route),
      ...(player === null ? [] : playerFailures(player)),
      ...(shellPlayer === null ? [] : shellPlayerFailures(shellPlayer)),
    );
  } catch (error) {
    // Node's fetch says only "fetch failed": the socket's own error is its cause.
    const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
    failures.push(`${error instanceof Error ? error.message : String(error)}${cause}`);
  } finally {
    writeFileSync(path.join(out, 'logcat.txt'), adb(serial, ['logcat', '-d', '-v', 'time', ...LOG_TAGS]).out);
    if (devPort !== null) adb(serial, ['forward', '--remove', `tcp:${devPort}`]);
    adb(serial, ['reverse', '--remove', `tcp:${mockPort}`]);
    adb(serial, ['shell', 'am', 'force-stop', TEST_APP_ID]);
  }

  writeFileSync(path.join(out, 'report.json'), `${JSON.stringify({ serial, apk, source, failures, run, route, player, shellPlayer, durationMs: Date.now() - started }, null, 2)}\n`);
  for (const step of run?.steps ?? []) console.log(`${step.met ? 'ok  ' : 'FAIL'} ${step.label} (${(step.ms / 1000).toFixed(1)} s)`);
  for (const check of route) console.log(`route: ${check.name}: ${check.routed.error ? 'no answer' : check.routed.status} (a TV's fetch: ${check.direct.error ? 'no answer' : check.direct.status})`);
  for (const step of player?.steps ?? []) console.log(`${step.met ? 'ok  ' : 'FAIL'} player: ${step.label} (${(step.ms / 1000).toFixed(1)} s)`);
  if (player !== null) console.log(`player: at most ${player.mostOpen} stream(s) open at the provider in ${player.samples} samples; after the error card ${player.openAfterFailure ?? 'not read'}`);
  for (const check of shellPlayer?.checks ?? []) console.log(`${check.met ? 'ok  ' : 'FAIL'} shell player: ${check.label} (${(check.ms / 1000).toFixed(1)} s)`);
  if (failures.length > 0) {
    console.error(`android walk: ${failures.length} failure(s):\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
    return 1;
  }
  console.log(`android walk: setup to the live screen on WebView 66, ${route.length} route checks and the player in ${((Date.now() - started) / 1000).toFixed(0)} s; report in ${path.relative(process.cwd(), out)}`);
  return 0;
}

process.exitCode = await main();
