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
 * film 206's text and picture subtitles, and the Picture button's fits. Step 101h (src/android-rest.ts)
 * adds the guide, Settings and the device's own Back before the player, and last the renderer killed
 * and crashed (the shell rebuilds the page) and Back out of the app. Step 101i (src/android-tv.ts) puts
 * Google's TV checklist before the rebuild: the TV launcher, the screen kept on only while playing,
 * the device's own remote keys, play/pause, and the app's memory. On a phone setup goes by taps
 * (step 103a3c, src/android-touch.ts), and last a second setup from a cleared app picks the mock's
 * playlist, pushed to the phone's Downloads, in the system's file picker.
 *
 * It writes `report.json`, the steps' screenshots and the app's logcat to the out folder (default
 * `artifacts/android`) and fails unless every check passed. Needs adb on PATH, `pnpm mock` running
 * at `--mock` (default http://127.0.0.1:8080) with its media (`pnpm mock:media`: placeholder bytes
 * never play), and the emulator started behind `pnpm android:dns
 * serve` (CI's `android-emulator` job does all of it; docs/runbooks/android-build.md by hand).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ANDROID_NET_ROUTE } from '../../tv-defines.config';
import type { AndroidRun, MockSource, PlayerRun, RouteCheck, ShellPlayerRun } from './src/android-walk';
import {
  ACTIVITY,
  OLDEST_SDK,
  TEST_APP_ID,
  WALK_PAGE,
  androidWalkSteps,
  appUrl,
  devtoolsRefused,
  devtoolsSocket,
  evaluateAndroidRun,
  firstFrames,
  forwardedPort,
  isTv,
  openStreams,
  pidOf,
  playerFailures,
  routeCases,
  routeFailures,
  runAndroidSteps,
  runAndroidWalk,
  runPlayerChecks,
  runRouteChecks,
  runShellPlayerChecks,
  setupRouteFailures,
  shellPlayerFailures,
  typedLink,
} from './src/android-walk';
import type { CheckRun, RebuildRun } from './src/android-rest';
import { appOnTop, checkFailures, rebuildFailures, runRebuildChecks, runScreenChecks } from './src/android-rest';
import type { TvRun } from './src/android-tv';
import { rendererPids, runTvChecks } from './src/android-tv';
import type { PhoneDevice, TouchIo } from './src/android-touch';
import { DOWNLOADS, FILE_NAME, NAMED_PROBE, fileSteps, phoneTouch } from './src/android-touch';
import type { CdpClient } from './src/cdp';
import { connectToPage, waitForDevtools } from './src/cdp';
import { delay, readProbe } from './src/scenario';

/** The app's own logcat tags (MainActivity.kt), its crashes, and the WebView's. */
const LOG_TAGS = ['LabloConsole:*', 'LabloNet:*', 'LabloKeys:*', 'LabloPlayer:*', 'LabloShell:*', 'AndroidRuntime:*', 'chromium:*', '*:S'];

/** The lines of one logcat tag in the app's process `pid` (`adb logcat -v time`), trimmed. */
const ownLines = (logcat: string, tag: string, pid: number): string[] => {
  const own = new RegExp(`/${tag}\\(\\s*${pid}\\): `);
  return logcat
    .split('\n')
    .filter((line) => own.test(line))
    .map((line) => line.trim());
};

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

/** The phone's screen and input through adb (src/android-touch.ts). */
function phoneDevice(serial: string): PhoneDevice {
  const file = '/sdcard/lablo-ui.xml';
  return {
    dump: () => (adb(serial, ['shell', 'uiautomator', 'dump', file], 30_000).ok ? adb(serial, ['exec-out', 'cat', file]).out : ''),
    tapAt: (x, y) => void must(serial, 'a tap', ['shell', 'input', 'tap', String(x), String(y)]),
  };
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
  let screens: CheckRun | null = null;
  let rebuild: Omit<RebuildRun, 'client'> | null = null;
  let tvRun: Omit<TvRun, 'client'> | null = null;
  let touch: TouchIo | null = null;
  let fileTouch: TouchIo | null = null;
  let fileRun: AndroidRun | null = null;
  let named: boolean | null = null;
  let sdk = OLDEST_SDK;
  let tv = false;
  const failures: string[] = [];
  try {
    must(serial, 'installing the test copy', ['install', '-r', apk], 180_000);
    // The API level sets the engine the walk takes: WebView 66 on the oldest image, no older one on a newer (step 101h).
    const level = Number(adb(serial, ['shell', 'getprop', 'ro.build.version.sdk']).out.trim());
    if (Number.isInteger(level) && level > 0) sdk = level;
    // A TV is held to the TV's canvas; a phone shows the TV's layout until its own screens (step 103).
    // A TV low on memory (`ro.config.low_ram`) is held to Google's memory limit too (step 101i); elsewhere the reading is only reported.
    tv = isTv(adb(serial, ['shell', 'pm', 'list', 'features']).out);
    console.log(`device: API ${sdk}, ${tv ? 'a TV' : 'not a TV'}`);
    must(serial, "clearing the app's data", ['shell', 'pm', 'clear', TEST_APP_ID]);
    must(serial, 'adb reverse to the mock', ['reverse', `tcp:${mockPort}`, `tcp:${mockPort}`]);
    const answer = await fetch(`${mock}/__lab/source`);
    if (!answer.ok) throw new Error(`the mock's /__lab/source answered ${answer.status}`);
    source = (await answer.json()) as MockSource;
    console.log(`mock: ${source.live} live channels, ${source.items} entries`);

    /** Opens the app (its data cleared), forwards its WebView's DevTools and connects to the page. */
    const openApp = async (): Promise<{ readonly pid: number; readonly browser: string; readonly client: CdpClient }> => {
      for (let attempt = 1; ; attempt += 1) {
        must(serial, 'opening the app', ['shell', 'am', 'start', '-n', `${TEST_APP_ID}/${ACTIVITY}`, '--es', 'page', `'${WALK_PAGE}'`]);
        const pid = await until('the app process', () => pidOf(adb(serial, ['shell', 'pidof', TEST_APP_ID]).out), 30_000);
        const socket = await until("the WebView's DevTools socket", () => devtoolsSocket(adb(serial, ['shell', 'cat', '/proc/net/unix']).out, pid), 30_000);
        const port = forwardedPort(must(serial, 'forwarding DevTools', ['forward', 'tcp:0', `localabstract:${socket}`]));
        if (port === null) throw new Error('adb forward named no port');
        devPort = port;
        let client: CdpClient | null = null;
        try {
          const browser = (await waitForDevtools(port, 30_000)).Browser;
          // The page's socket and its domains too: in leg 677 `/json/version` answered and the page's
          // socket then refused every connection, or closed at the first command.
          client = await connect(port);
          for (const domain of ['Page', 'Runtime', 'Console', 'Log']) await client.send(`${domain}.enable`);
          console.log(`DevTools: ${browser} on port ${port} (process ${pid})`);
          return { pid, browser, client };
        } catch (error) {
          client?.close();
          // Only after WebView's own "Cannot start http server for devtools", and only once: a new process brings it back.
          if (attempt > 1 || !devtoolsRefused(adb(serial, ['logcat', '-d', '-v', 'time', 'chromium:E', '*:S']).out, pid)) throw error;
          console.log(`DevTools never answered in process ${pid} (WebView: "Cannot start http server for devtools"); the app's data cleared and the app opened again`);
          adb(serial, ['forward', '--remove', `tcp:${port}`]);
          devPort = null;
          must(serial, "clearing the app's data", ['shell', 'pm', 'clear', TEST_APP_ID]);
        }
      }
    };
    const opened = await openApp();
    if (devPort === null) throw new Error('DevTools has no forwarded port');

    let client = opened.client;
    try {
      run = await runAndroidWalk(client, appUrl(WALK_PAGE), typedLink(source.m3u), {
        bootTimeoutMs: 90_000,
        keyTimeoutMs: 15_000,
        loadTimeoutMs: 180_000,
        liveTimeoutMs: 45_000,
        tv,
        touch: tv ? null : (touch = phoneTouch(client, phoneDevice(serial))),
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
        const pid = opened.pid;
        const connections = async (): Promise<number> => {
          const open = await fetch(`${mock}/__mock/connections`);
          if (!open.ok) throw new Error(`the mock's /__mock/connections answered ${open.status}`);
          return openStreams(await open.json());
        };
        const playerLog = (): string => adb(serial, ['logcat', '-d', '-v', 'time', 'LabloPlayer:I', '*:S']).out;
        const capture = (): Buffer => screencap(serial);
        const save = (name: string, png: Buffer): void => writeFileSync(path.join(out, `android-${name}.png`), png);
        const back = (): void => void adb(serial, ['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
        // The guide, Settings and the device's Back (step 101h), on the live screen setup ended on.
        screens = await runScreenChecks(client, { back, capture, save }, { timeoutMs: 20_000 });
        // The player (step 101e), on the live screen's list again.
        if (checkFailures('', screens).length === 0) player = await runPlayerChecks(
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
        const ownPlayerLog = (): string[] => ownLines(playerLog(), 'LabloPlayer', pid);
        if (player !== null && playerFailures(player).length === 0) {
          shellPlayer = await runShellPlayerChecks(
            client,
            {
              connections,
              playerLog: ownPlayerLog,
              home: () => void adb(serial, ['shell', 'input', 'keyevent', 'KEYCODE_HOME']),
              launch: () => void adb(serial, ['shell', 'am', 'start', '-n', `${TEST_APP_ID}/${ACTIVITY}`]),
              capture,
              save,
            },
            { timeoutMs: 20_000 },
          );
        }
        // Google's TV checklist (step 101i), on the film the shell player's walk ended on: it leaves it playing.
        if (shellPlayer !== null && shellPlayerFailures(shellPlayer).length === 0) {
          const port = devPort;
          const lowRam = adb(serial, ['shell', 'getprop', 'ro.config.low_ram']).out.trim() === 'true';
          const { client: after, ...checked } = await runTvChecks(
            client,
            {
              launcher: () => adb(serial, ['shell', 'cmd', 'package', 'query-activities', '--components', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LEANBACK_LAUNCHER']).out,
              windows: () => adb(serial, ['shell', 'dumpsys', 'window', 'windows']).out,
              policy: () => adb(serial, ['shell', 'dumpsys', 'window', 'policy']).out,
              keys: (codes) => void must(serial, "the device's keys", ['shell', 'input', 'keyevent', ...codes]),
              memory: () =>
                [{ pid, name: TEST_APP_ID }, ...rendererPids(adb(serial, ['shell', 'ps', '-A', '-o', 'PID,NAME']).out)].map((process) => ({
                  ...process,
                  status: adb(serial, ['shell', 'cat', `/proc/${process.pid}/status`]).out,
                  meminfo: adb(serial, ['shell', 'dumpsys', 'meminfo', String(process.pid)]).out,
                })),
              detach: () => client.close(),
              reattach: async () => {
                const fresh = await connect(port);
                for (const domain of ['Page', 'Runtime', 'Console', 'Log']) await fresh.send(`${domain}.enable`);
                client = fresh;
                return fresh;
              },
            },
            { appId: TEST_APP_ID, timeoutMs: 20_000, lowRamTv: tv && lowRam },
          );
          client = after;
          tvRun = checked;
        }
        // The renderer lost and the page rebuilt, then Back out of the app (step 101h): last, since it leaves.
        if (tvRun !== null && checkFailures('', tvRun).length === 0) {
          const port = devPort;
          const { client: last, ...run } = await runRebuildChecks(
            client,
            {
              connections,
              shellLog: () => ownLines(adb(serial, ['logcat', '-d', '-v', 'time', 'LabloShell:I', '*:S']).out, 'LabloShell', pid),
              playerLog: ownPlayerLog,
              pid: () => pidOf(adb(serial, ['shell', 'pidof', TEST_APP_ID]).out),
              reconnect: async () => {
                const fresh = await connect(port);
                for (const domain of ['Page', 'Runtime', 'Console', 'Log']) await fresh.send(`${domain}.enable`);
                return fresh;
              },
              back,
              onTop: () => appOnTop(adb(serial, ['shell', 'dumpsys', 'window']).out, TEST_APP_ID),
              capture,
              save,
            },
            { timeoutMs: 30_000, sampleMs: 100 },
          );
          client = last;
          rebuild = run;
        }
      }
    } finally {
      client.close();
    }
    // A phone's file (step 103a3c, 103a2b's check): the mock's playlist pushed to Downloads, then setup again from a cleared app.
    if (!tv) {
      const folder = mkdtempSync(path.join(tmpdir(), 'lablo-walk-'));
      try {
        const list = await fetch(source.m3u);
        if (!list.ok) throw new Error(`the mock's playlist answered ${list.status}`);
        writeFileSync(path.join(folder, FILE_NAME), Buffer.from(await list.arrayBuffer()));
        must(serial, 'pushing the playlist to Downloads', ['push', path.join(folder, FILE_NAME), `${DOWNLOADS}/${FILE_NAME}`]);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
      // The media store lists it (the picker's Recent and Downloads read it from there).
      adb(serial, ['shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', `file://${DOWNLOADS}/${FILE_NAME}`]);
      adb(serial, ['shell', 'am', 'force-stop', TEST_APP_ID]);
      if (devPort !== null) adb(serial, ['forward', '--remove', `tcp:${devPort}`]);
      devPort = null;
      must(serial, "clearing the app's data", ['shell', 'pm', 'clear', TEST_APP_ID]);
      const again = await openApp();
      try {
        fileTouch = phoneTouch(again.client, phoneDevice(serial));
        fileRun = await runAndroidSteps(again.client, appUrl(WALK_PAGE), fileSteps(androidWalkSteps(typedLink(source.m3u))), {
          bootTimeoutMs: 90_000,
          keyTimeoutMs: 15_000,
          loadTimeoutMs: 180_000,
          liveTimeoutMs: 45_000,
          tv,
          touch: fileTouch,
          screenshot: (screen) => path.join(out, `android-${screen}.png`),
          capture: () => screencap(serial),
          save: (file, png) => writeFileSync(file, png),
        });
        if (fileRun.steps.length === fileRun.planned && fileRun.steps.every((step) => step.met)) named = await readProbe<boolean>(again.client, NAMED_PROBE);
      } finally {
        again.client.close();
      }
    }
    failures.push(
      ...evaluateAndroidRun(run, source, sdk, tv),
      ...routeFailures(route),
      ...(screens === null ? [] : checkFailures("the app's screens", screens)),
      ...(player === null ? [] : playerFailures(player)),
      ...(shellPlayer === null ? [] : shellPlayerFailures(shellPlayer)),
      ...(tvRun === null ? [] : checkFailures("Google's TV checklist", tvRun)),
      ...(rebuild === null ? [] : rebuildFailures(rebuild)),
      ...(fileRun === null ? [] : evaluateAndroidRun(fileRun, source, sdk, tv).map((failure) => `the file walk: ${failure}`)),
      ...(fileRun !== null && named === false ? [`the file walk: the done screen never named the source "${FILE_NAME.replace(/\.m3u$/, '')}"`] : []),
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

  writeFileSync(path.join(out, 'report.json'), `${JSON.stringify({ serial, apk, sdk, tv, source, failures, run, route, screens, player, shellPlayer, tvChecklist: tvRun, rebuild, taps: touch?.log ?? null, fileRun, fileTaps: fileTouch?.log ?? null, named, durationMs: Date.now() - started }, null, 2)}\n`);
  for (const step of run?.steps ?? []) console.log(`${step.met ? 'ok  ' : 'FAIL'} ${step.label} (${(step.ms / 1000).toFixed(1)} s)`);
  for (const check of route) console.log(`route: ${check.name}: ${check.routed.error ? 'no answer' : check.routed.status} (a TV's fetch: ${check.direct.error ? 'no answer' : check.direct.status})`);
  for (const check of screens?.checks ?? []) console.log(`${check.met ? 'ok  ' : 'FAIL'} screens: ${check.label} (${(check.ms / 1000).toFixed(1)} s)`);
  for (const step of player?.steps ?? []) console.log(`${step.met ? 'ok  ' : 'FAIL'} player: ${step.label} (${(step.ms / 1000).toFixed(1)} s)`);
  if (player !== null) console.log(`player: at most ${player.mostOpen} stream(s) open at the provider in ${player.samples} samples; after the error card ${player.openAfterFailure ?? 'not read'}`);
  for (const check of shellPlayer?.checks ?? []) console.log(`${check.met ? 'ok  ' : 'FAIL'} shell player: ${check.label} (${(check.ms / 1000).toFixed(1)} s)`);
  for (const check of tvRun?.checks ?? []) console.log(`${check.met ? 'ok  ' : 'FAIL'} TV checklist: ${check.label} (${(check.ms / 1000).toFixed(1)} s)`);
  if (tvRun !== null && tvRun.systemKeys.length > 0) console.log(`keys the system keeps (its global keys, never the app's): ${tvRun.systemKeys.join(', ')}`);
  const memory = tvRun?.memory ?? null;
  if (memory !== null) console.log(`memory: ${memory.totalMb} MB (Anon+Swap ${memory.anonSwapMb}, File ${memory.fileMb}, Graphics ${memory.graphicsMb}${memory.split ? '' : '; RSS not split by this kernel'}) over ${memory.processes.join(', ')}`);
  for (const step of fileRun?.steps ?? []) console.log(`${step.met ? 'ok  ' : 'FAIL'} file walk: ${step.label} (${(step.ms / 1000).toFixed(1)} s)`);
  for (const check of rebuild?.checks ?? []) console.log(`${check.met ? 'ok  ' : 'FAIL'} rebuild: ${check.label} (${(check.ms / 1000).toFixed(1)} s)`);
  if (rebuild !== null) console.log(`rebuild: at most ${rebuild.mostOpen} stream(s) open at the provider`);
  if (failures.length > 0) {
    console.error(`android walk: ${failures.length} failure(s):\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
    return 1;
  }
  console.log(`android walk: setup to the live screen, ${route.length} route checks, the app's screens, the player, Google's TV checklist and the rebuild in${((Date.now() - started) / 1000).toFixed(0)} s; report in ${path.relative(process.cwd(), out)}`);
  return 0;
}

process.exitCode = await main();
