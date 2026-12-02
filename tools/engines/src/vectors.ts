/**
 * The crypto vectors page in the old engines (RELAY step 29b1): `dist/tv-vectors` (built by
 * `pnpm build:tv` through the TV pipeline) runs @lablo/crypto's shared vectors in the page and
 * in a Blob worker. Each engine must give every check the answer Node gives, under the same
 * names, so the TV's crypto path (tweetnacl and @noble/hashes through Babel and core-js) is
 * held to OpenSSL's answers on Chromium 68. The self-test runs a page with one
 * vector changed, which must fail. Since step 32b a third run, in a worker of its own, keeps the
 * backup's master key and code in a real IndexedDB (`@lablo/data/check-backup`), and since step
 * 32c1 sends a profile to the backup API in memory and restores it after a wipe: its checks must
 * all pass under `BACKUP_CHECKS`. Since step 77c2b a fourth run, when the address carries
 * `?relay=<base>`, drives the companion worker (`DataEngine.relay()`) against the relay the harness
 * serves (relay-server.ts), the page playing the phone: its checks must all pass under
 * `RELAY_CHECKS`.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CdpClient } from './cdp';
import type { Engine } from './engines';
import { blankPage, waitForProbe, watchErrors } from './scenario';

/** The vectors page's folder in the container's /app. */
export const VECTORS_DIR = 'vectors';

/** One check's result, as `checkVectors` gives it (packages/crypto/src/check-vectors.ts). */
export interface VectorCheck {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
  readonly ms: number;
}

/** One run of every check, in the page or in the worker (apps/tv/src/vectors/vectors-protocol.ts). */
export interface VectorsRunState {
  readonly results: readonly VectorCheck[] | null;
  readonly ms: number;
  readonly error: string | null;
  /** `worker` when the run's realm had no document. */
  readonly where: string;
}

/**
 * The backup worker's checks, in their order: `BACKUP_CHECK_NAMES` in packages/data/src/check-backup.ts
 * (the harness doesn't depend on @lablo/data; test/backup-worker-bundle.test.ts pins the two lists).
 */
export const BACKUP_CHECKS: readonly string[] = [
  'backup.reset',
  'backup.device',
  'backup.master',
  'backup.lookupId',
  'backup.cached',
  'backup.upload',
  'backup.same',
  'backup.code',
  'backup.codeKept',
  'backup.restore',
  'backup.held',
  'backup.restoreHeld',
  'backup.replaceHeld',
  'backup.off',
  'backup.on',
  'backup.noLogins',
  'backup.restoreNoLogins',
  'backup.codeUpload',
  'backup.restoreCode',
  'backup.cleanup',
];

/**
 * The relay run's checks, in their order: `RELAY_CHECK_NAMES` in apps/tv/src/vectors/relay-check.ts
 * (tools import no app; test/vectors-relay.test.ts pins the two lists).
 */
export const RELAY_CHECKS: readonly string[] = [
  'relay.open',
  'relay.link',
  'relay.join',
  'relay.accept',
  'relay.hello',
  'relay.take',
  'relay.key',
  'relay.page',
  'relay.burst',
  'relay.bye',
  'relay.left',
  'relay.end',
];

export interface VectorsState {
  readonly href: string;
  /** `backup` is missing from a page built before step 32b, `relay` before step 77c2b; `relay` is null without `?relay=`. */
  readonly report: {
    readonly page: VectorsRunState;
    readonly worker: VectorsRunState;
    readonly backup?: VectorsRunState;
    readonly relay?: VectorsRunState | null;
    readonly userAgent: string;
  } | null;
  readonly userAgent: string;
}

export interface VectorsRun {
  readonly url: string;
  readonly state: VectorsState | null;
  readonly finished: boolean;
  readonly exceptions: readonly string[];
  readonly durationMs: number;
}

/** ES5: the probe runs in the engine as written, untranspiled. */
export const VECTORS_STATE_EXPRESSION = `(function () {
  return JSON.stringify({
    href: location.href,
    report: window.__LABLO_VECTORS__ || null,
    userAgent: navigator.userAgent
  });
})()`;

/** Copies the vectors page next to the app variants; null when it wasn't built. */
export function stageVectors(distVectors: string, variantsDir: string): string | null {
  for (const file of ['index.html', 'main.js', 'vectors.js']) if (!existsSync(path.join(distVectors, file))) return null;
  const target = path.join(variantsDir, VECTORS_DIR);
  mkdirSync(target, { recursive: true });
  cpSync(distVectors, target, { recursive: true });
  return target;
}

/** A seeded page that must fail: one expected SHA-256 changed before the checks run. */
export const VECTORS_SEED = {
  id: 'vectors-seed-changed',
  script: "window.LABLO_CRYPTO_VECTORS.sha256[1].digest = '0'.repeat(64);",
  failing: 'sha256[1]',
} as const;

/**
 * A seeded page whose relay run must fail (step 77c2b): the page's `close` call to the companion
 * worker never reaches it, so only the worker's end, `RELAY_CLOSE_GRACE_MS` later, closes its socket:
 * no bye reaches the phone. ES5, before main.js.
 */
export const VECTORS_RELAY_SEED = {
  id: 'vectors-relay-no-close',
  script:
    "(function () { var post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (message) { if (message && message.t === 'call' && message.m === 'close') return; return post.apply(this, arguments); }; })();",
  failing: 'relay.bye',
} as const;

/** A seed's failures when its own check is among them; none otherwise, so the run reads as an unexpected pass. */
export function seedFailures(failures: readonly string[], failing: string): readonly string[] {
  return failures.some((failure) => failure.includes(`: ${failing}: `)) ? failures : [];
}

export function stageVectorsSeed(vectorsDir: string, variantsDir: string, seed: { readonly id: string; readonly script: string } = VECTORS_SEED): string {
  const target = path.join(variantsDir, seed.id);
  cpSync(vectorsDir, target, { recursive: true });
  const index = path.join(target, 'index.html');
  const html = readFileSync(index, 'utf8');
  const marker = '<script src="main.js"></script>';
  if (!html.includes(marker)) throw new Error(`${index} has no main.js script to seed before`);
  writeFileSync(index, html.replace(marker, `<script>${seed.script}</script>\n${marker}`));
  return target;
}

/** The page in the container; with `relay`, its relay run against that relay (step 77c2b). */
export function vectorsUrl(dir: string, relay: string | null = null): string {
  return `file:///app/${dir}/index.html${relay === null ? '' : `?relay=${encodeURIComponent(relay)}`}`;
}

export async function runVectors(client: CdpClient, url: string, timeoutMs: number): Promise<VectorsRun> {
  const started = Date.now();
  await blankPage(client);
  const watch = watchErrors(client);
  try {
    await client.send('Page.navigate', { url });
    const done = await waitForProbe<VectorsState>(client, VECTORS_STATE_EXPRESSION, (state) => state.report !== null || watch.erroredOut(), timeoutMs);
    return { url, state: done.state, finished: done.met && done.state?.report !== null, exceptions: watch.errors(), durationMs: Date.now() - started };
  } finally {
    watch.stop();
  }
}

function evaluateRunState(label: 'page' | 'worker' | 'backup' | 'relay', run: VectorsRunState, expected: readonly string[]): string[] {
  const failures: string[] = [];
  // The relay run is driven from the page: its worker is the TV's.
  const realm = label === 'page' || label === 'relay' ? 'page' : 'worker';
  if (run.where !== realm) failures.push(`${label}: ran in the ${run.where}`);
  if (run.results === null) return [...failures, `${label}: no results (${run.error ?? 'no error given'})`];
  for (const result of run.results) if (!result.ok) failures.push(`${label}: ${result.name}: ${result.detail}`);
  const names = run.results.map((r) => r.name).join(' ');
  const whose = label === 'relay' ? 'the relay run' : 'Node';
  if (names !== expected.join(' ')) failures.push(`${label}: ${run.results.length} checks, expected ${whose}'s ${expected.length} under the same names (a stale dist/tv-vectors? run pnpm build:tv)`);
  return failures;
}

/**
 * Every check passed in the page and in the worker, under exactly the names Node's run has, and
 * every backup worker check under `BACKUP_CHECKS`; with `relay` (the address carried `?relay=`),
 * every relay check under `RELAY_CHECKS`.
 */
export function evaluateVectors(run: VectorsRun, engine: Pick<Engine, 'major'>, expected: readonly string[], relay = false): string[] {
  const failures: string[] = [];
  for (const exception of run.exceptions) failures.push(`uncaught: ${exception}`);
  const report = run.state?.report ?? null;
  if (!run.finished || report === null) return [...failures, `no report from the vectors page (${run.state === null ? 'it never answered the probe' : 'still running'})`];
  const major = /Chrome\/(\d+)/.exec(report.userAgent)?.[1];
  if (major !== String(engine.major)) failures.push(`user agent ${report.userAgent}: expected Chrome ${engine.major}`);
  failures.push(...evaluateRunState('page', report.page, expected), ...evaluateRunState('worker', report.worker, expected));
  if (report.backup === undefined) failures.push('backup: no run (a stale dist/tv-vectors? run pnpm build:tv)');
  else failures.push(...evaluateRunState('backup', report.backup, BACKUP_CHECKS));
  if (relay) {
    if (report.relay === undefined || report.relay === null) failures.push('relay: no run (no ?relay= in the address, or a stale dist/tv-vectors? run pnpm build:tv)');
    else failures.push(...evaluateRunState('relay', report.relay, RELAY_CHECKS));
  }
  return failures;
}

/** The relay run's time per check that passed, ms (report.json), or null without a run. */
export function relayTimes(run: VectorsRun): Readonly<Record<string, number>> | null {
  const results = run.state?.report?.relay?.results;
  if (results === undefined || results === null) return null;
  const times: Record<string, number> = {};
  for (const result of results) if (result.ok) times[result.name] = result.ms;
  return times;
}

const passed = (run: VectorsRunState): string => (run.results === null ? 'none' : `${run.results.filter((r) => r.ok).length}/${run.results.length}`);
const checkMs = (run: VectorsRunState, name: string): string => {
  const ms = run.results?.find((r) => r.name === name)?.ms;
  return ms === undefined ? '?' : `${(ms / 1000).toFixed(1)} s`;
};

/** A relay check's time, `-` for one that failed or didn't run (its ms is then only how long it took). */
const relayMs = (run: VectorsRunState, name: string): string => {
  const result = run.results?.find((r) => r.name === name);
  if (result === undefined) return '?';
  if (!result.ok) return '-';
  return Math.abs(result.ms) < 1000 ? `${result.ms} ms` : `${(result.ms / 1000).toFixed(1)} s`;
};

/**
 * `; relay 12/12 in 27.1 s: open 120 ms, handshake 45 ms, burst 4.0 s, bye 1 ms, the TV gone 4 ms,
 * room B's end 2.0 s after its exp`, or nothing without a relay run.
 */
function relaySummary(relay: VectorsRunState | null | undefined): string {
  if (relay === undefined || relay === null) return '';
  const head = `; relay ${passed(relay)} in ${(relay.ms / 1000).toFixed(1)} s`;
  if (relay.results === null) return `${head} (${relay.error ?? 'no error given'})`;
  return `${head}: open ${relayMs(relay, 'relay.open')}, handshake ${relayMs(relay, 'relay.accept')}, burst ${relayMs(relay, 'relay.burst')}, bye ${relayMs(relay, 'relay.bye')}, the TV gone ${relayMs(relay, 'relay.left')}, room B's end ${relayMs(relay, 'relay.end')} after its exp`;
}

/**
 * `  page 86/86 in 3.2 s, worker 86/86 in 3.0 s, backup worker 20/20 in 2.9 s; the backup's scrypt
 * 1.1 s / 1.0 s / 1.2 s, its restore 1.3 s, the code's 1.4 s` for the log (the third scrypt with
 * IndexedDB, as the TV derives it; the restore after a wipe is the look-up at a start with no
 * profile, step 32c; the code's is a typed backup code's restore, step 32d3b), then the relay run's
 * (`relaySummary`).
 */
export function vectorsSummary(run: VectorsRun): string {
  const report = run.state?.report;
  if (report === null || report === undefined) return '';
  const backup = report.backup;
  const backupRun = backup === undefined ? ', no backup worker run' : `, backup worker ${passed(backup)} in ${(backup.ms / 1000).toFixed(1)} s`;
  const backupScrypt = backup === undefined ? '' : ` / ${checkMs(backup, 'backup.device')}, its restore ${checkMs(backup, 'backup.restore')}, the code's ${checkMs(backup, 'backup.restoreCode')}`;
  return `  page ${passed(report.page)} in ${(report.page.ms / 1000).toFixed(1)} s, worker ${passed(report.worker)} in ${(report.worker.ms / 1000).toFixed(1)} s${backupRun}; the backup's scrypt ${checkMs(report.page, 'backup[0].master')} / ${checkMs(report.worker, 'backup[0].master')}${backupScrypt}${relaySummary(report.relay)}`;
}
