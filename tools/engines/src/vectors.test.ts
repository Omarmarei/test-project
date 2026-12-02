import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { VectorCheck, VectorsRun, VectorsRunState } from './vectors';
import {
  BACKUP_CHECKS,
  RELAY_CHECKS,
  VECTORS_DIR,
  VECTORS_RELAY_SEED,
  VECTORS_SEED,
  VECTORS_STATE_EXPRESSION,
  evaluateVectors,
  relayTimes,
  seedFailures,
  stageVectors,
  stageVectorsSeed,
  vectorsSummary,
  vectorsUrl,
} from './vectors';

const NAMES = ['sha256[0]', 'sha256[1]', 'backup[0].master', 'random'];
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/53.0.2785.0 Safari/537.36';

const checks = (failing: string | null = null): VectorCheck[] =>
  NAMES.map((name) => ({ name, ok: name !== failing, detail: name === failing ? 'digest: got a, expected b' : '', ms: name === 'backup[0].master' ? 1500 : 3 }));
const runState = (results: VectorCheck[] | null, ms = 2000, error: string | null = null, where = 'page'): VectorsRunState => ({ results, ms, error, where });
const workerState = (results: VectorCheck[] | null, ms = 2000, error: string | null = null): VectorsRunState => runState(results, ms, error, 'worker');
/** The backup worker's run (step 32b): every check passing, `failing` failing, scrypt 1.2 s. */
const backupState = (failing: string | null = null, names: readonly string[] = BACKUP_CHECKS, where = 'worker'): VectorsRunState =>
  runState(
    names.map((name) => ({ name, ok: name !== failing, detail: name === failing ? 'master: got a, expected b; ' : '', ms: name === 'backup.device' ? 1200 : name === 'backup.restore' ? 1300 : name === 'backup.restoreCode' ? 1400 : 4 })),
    1400,
    null,
    where,
  );

function run(page: VectorsRunState, worker: VectorsRunState, extra: Partial<VectorsRun> = {}, userAgent = UA, backup: VectorsRunState | null = backupState()): VectorsRun {
  return {
    url: vectorsUrl(VECTORS_DIR),
    state: { href: 'file:///app/vectors/index.html', report: backup === null ? { page, worker, userAgent } : { page, worker, backup, userAgent }, userAgent },
    finished: true,
    exceptions: [],
    durationMs: 5000,
    ...extra,
  };
}

describe('evaluateVectors', () => {
  it('passes when the page and the worker answer every check under Node’s names', () => {
    expect(evaluateVectors(run(runState(checks()), workerState(checks())), { major: 53 }, NAMES)).toEqual([]);
  });

  it("names a failing check in the page or in the worker, with what differed", () => {
    expect(evaluateVectors(run(runState(checks('sha256[1]')), workerState(checks())), { major: 53 }, NAMES)).toEqual(['page: sha256[1]: digest: got a, expected b']);
    expect(evaluateVectors(run(runState(checks()), workerState(checks('random'))), { major: 53 }, NAMES)).toEqual(['worker: random: digest: got a, expected b']);
  });

  it('fails a run with other checks than Node’s, or none', () => {
    const fewer = checks().slice(0, 3);
    expect(evaluateVectors(run(runState(fewer), workerState(checks())), { major: 53 }, NAMES)).toEqual([
      "page: 3 checks, expected Node's 4 under the same names (a stale dist/tv-vectors? run pnpm build:tv)",
    ]);
    const renamed = checks().map((c, i) => (i === 0 ? { ...c, name: 'sha256[9]' } : c));
    expect(evaluateVectors(run(runState(checks()), workerState(renamed)), { major: 53 }, NAMES)).toHaveLength(1);
    expect(evaluateVectors(run(runState(checks()), workerState(null, 90000, 'the worker did not answer')), { major: 53 }, NAMES)).toEqual([
      'worker: no results (the worker did not answer)',
    ]);
  });

  it('fails a run that did not run where it says: the worker run must have had no document', () => {
    expect(evaluateVectors(run(runState(checks()), runState(checks())), { major: 53 }, NAMES)).toEqual(['worker: ran in the page']);
    expect(evaluateVectors(run(workerState(checks()), workerState(checks())), { major: 53 }, NAMES)).toEqual(['page: ran in the worker']);
  });

  it('fails without a report, on an uncaught error, or in another engine', () => {
    const unfinished: VectorsRun = { ...run(runState(checks()), workerState(checks())), finished: false, state: { href: 'x', report: null, userAgent: UA } };
    expect(evaluateVectors(unfinished, { major: 53 }, NAMES)).toEqual(['no report from the vectors page (still running)']);
    expect(evaluateVectors({ ...unfinished, state: null }, { major: 53 }, NAMES)).toEqual(['no report from the vectors page (it never answered the probe)']);
    expect(evaluateVectors(run(runState(checks()), workerState(checks()), { exceptions: ['ReferenceError: BigInt is not defined'] }), { major: 53 }, NAMES)).toEqual([
      'uncaught: ReferenceError: BigInt is not defined',
    ]);
    expect(evaluateVectors(run(runState(checks()), workerState(checks())), { major: 68 }, NAMES)).toEqual([`user agent ${UA}: expected Chrome 68`]);
  });
});

describe('the backup worker run (step 32b)', () => {
  const both = (): [VectorsRunState, VectorsRunState] => [runState(checks()), workerState(checks())];

  it('names the backup worker checks in their order', () => {
    expect(BACKUP_CHECKS).toEqual([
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
    ]);
  });

  it('fails each backup check that fails, a run in the page, other names, and no run', () => {
    expect(evaluateVectors(run(...both(), {}, UA, backupState('backup.master')), { major: 53 }, NAMES)).toEqual(['backup: backup.master: master: got a, expected b; ']);
    expect(evaluateVectors(run(...both(), {}, UA, backupState(null, BACKUP_CHECKS, 'page')), { major: 53 }, NAMES)).toEqual(['backup: ran in the page']);
    expect(evaluateVectors(run(...both(), {}, UA, backupState(null, BACKUP_CHECKS.slice(1))), { major: 53 }, NAMES)).toEqual([
      "backup: 19 checks, expected Node's 20 under the same names (a stale dist/tv-vectors? run pnpm build:tv)",
    ]);
    expect(evaluateVectors(run(...both(), {}, UA, workerState(null, 90000, 'the worker did not answer')), { major: 53 }, NAMES)).toEqual(['backup: no results (the worker did not answer)']);
    expect(evaluateVectors(run(...both(), {}, UA, null), { major: 53 }, NAMES)).toEqual(['backup: no run (a stale dist/tv-vectors? run pnpm build:tv)']);
  });
});

describe('the relay run (step 77c2b)', () => {
  const both = (): [VectorsRunState, VectorsRunState] => [runState(checks()), workerState(checks())];
  /** The relay run: every check passing but `failing`, from the page, with its times. */
  const relayState = (failing: string | null = null, names: readonly string[] = RELAY_CHECKS, where = 'page', ms = 27100): VectorsRunState =>
    runState(
      names.map((name, i) => ({ name, ok: name !== failing, detail: name === failing ? 'waited 2000 ms for a frame from the TV' : '', ms: [120, 3, 8, 45, 9, 7, 11, 30, 4012, 1, 4, 2031][i] ?? 0 })),
      ms,
      null,
      where,
    );
  const withRelay = (relay: VectorsRunState | null | undefined): VectorsRun => {
    const base = run(...both());
    const report = base.state!.report!;
    return { ...base, state: { ...base.state!, report: relay === undefined ? report : { ...report, relay } } };
  };

  it('names its twelve checks in their order', () => {
    expect(RELAY_CHECKS).toEqual(['relay.open', 'relay.link', 'relay.join', 'relay.accept', 'relay.hello', 'relay.take', 'relay.key', 'relay.page', 'relay.burst', 'relay.bye', 'relay.left', 'relay.end']);
  });

  it("asks for it in the page's address", () => {
    expect(vectorsUrl(VECTORS_DIR, 'http://127.0.0.1:8790')).toBe('file:///app/vectors/index.html?relay=http%3A%2F%2F127.0.0.1%3A8790');
    expect(vectorsUrl(VECTORS_DIR, null)).toBe('file:///app/vectors/index.html');
  });

  it('passes when every relay check passed in the page, and requires the run only when it was asked for', () => {
    expect(evaluateVectors(withRelay(relayState()), { major: 53 }, NAMES, true)).toEqual([]);
    expect(evaluateVectors(withRelay(null), { major: 53 }, NAMES)).toEqual([]);
    expect(evaluateVectors(withRelay(undefined), { major: 53 }, NAMES, false)).toEqual([]);
  });

  it('fails a relay check that fails, a run elsewhere or under other names, and no run when one was asked for', () => {
    expect(evaluateVectors(withRelay(relayState('relay.bye')), { major: 53 }, NAMES, true)).toEqual(['relay: relay.bye: waited 2000 ms for a frame from the TV']);
    expect(evaluateVectors(withRelay(relayState(null, RELAY_CHECKS, 'worker')), { major: 53 }, NAMES, true)).toEqual(['relay: ran in the worker']);
    expect(evaluateVectors(withRelay(relayState(null, RELAY_CHECKS.slice(0, 11))), { major: 53 }, NAMES, true)).toEqual([
      "relay: 11 checks, expected the relay run's 12 under the same names (a stale dist/tv-vectors? run pnpm build:tv)",
    ]);
    expect(evaluateVectors(withRelay(runState(null, 500, 'Error: the vectors page starts no other data worker')), { major: 53 }, NAMES, true)).toEqual([
      'relay: no results (Error: the vectors page starts no other data worker)',
    ]);
    const none = 'relay: no run (no ?relay= in the address, or a stale dist/tv-vectors? run pnpm build:tv)';
    expect(evaluateVectors(withRelay(null), { major: 53 }, NAMES, true)).toEqual([none]);
    expect(evaluateVectors(withRelay(undefined), { major: 53 }, NAMES, true)).toEqual([none]);
  });

  it("sums up its times for the log, and keeps each passing check's for report.json", () => {
    expect(vectorsSummary(withRelay(relayState()))).toBe(
      "  page 4/4 in 2.0 s, worker 4/4 in 2.0 s, backup worker 20/20 in 1.4 s; the backup's scrypt 1.5 s / 1.5 s / 1.2 s, its restore 1.3 s, the code's 1.4 s; relay 12/12 in 27.1 s: open 120 ms, handshake 45 ms, burst 4.0 s, bye 1 ms, the TV gone 4 ms, room B's end 2.0 s after its exp",
    );
    expect(vectorsSummary(withRelay(relayState('relay.bye')))).toContain('; relay 11/12 in 27.1 s: open 120 ms,');
    // A failed check's time is only how long it took (leg 250's first Chromium 68 run printed room B's end 23.8 s "after its exp").
    expect(vectorsSummary(withRelay(relayState('relay.bye')))).toContain(", bye -, the TV gone 4 ms, room B's end 2.0 s after its exp");
    expect(vectorsSummary(withRelay(runState(null, 500, 'boom')))).toContain('; relay none in 0.5 s (boom)');
    expect(vectorsSummary(withRelay(null))).not.toContain('relay');
    // Room B's end a little before its exp by the page's clock (within the skew the check allows).
    const early = relayState();
    const endedEarly: VectorsRunState = { ...early, results: early.results!.map((r) => (r.name === 'relay.end' ? { ...r, ms: -1500 } : r.name === 'relay.bye' ? { ...r, ms: -12 } : r)) };
    expect(vectorsSummary(withRelay(endedEarly))).toContain("bye -12 ms, the TV gone 4 ms, room B's end -1.5 s after its exp");
    expect(relayTimes(withRelay(relayState('relay.bye')))).toEqual({
      'relay.open': 120,
      'relay.link': 3,
      'relay.join': 8,
      'relay.accept': 45,
      'relay.hello': 9,
      'relay.take': 7,
      'relay.key': 11,
      'relay.page': 30,
      'relay.burst': 4012,
      'relay.left': 4,
      'relay.end': 2031,
    });
    expect(relayTimes(withRelay(null))).toBeNull();
    expect(relayTimes(withRelay(runState(null)))).toBeNull();
  });
});

describe('seeds', () => {
  it("count as caught only when their own check failed (a seed failing for another reason is a miss)", () => {
    const caught = ['page: sha256[1]: digest: got a, expected b', 'worker: sha256[1]: digest: got a, expected b'];
    expect(seedFailures(caught, VECTORS_SEED.failing)).toEqual(caught);
    expect(seedFailures(['relay: relay.open: room B: network'], VECTORS_RELAY_SEED.failing)).toEqual([]);
    expect(seedFailures(['relay: relay.bye: waited 2000 ms for a frame from the TV', 'relay: relay.left: not run'], VECTORS_RELAY_SEED.failing)).toHaveLength(2);
    // Not a check whose name only starts the same.
    expect(seedFailures(['relay: relay.byes: x'], 'relay.bye')).toEqual([]);
    expect(seedFailures([], 'relay.bye')).toEqual([]);
  });
});

describe('vectorsSummary', () => {
  it('gives each run’s count and time and the backup’s scrypt in each', () => {
    expect(vectorsSummary(run(runState(checks()), workerState(checks('random'), 2500)))).toBe(
      "  page 4/4 in 2.0 s, worker 3/4 in 2.5 s, backup worker 20/20 in 1.4 s; the backup's scrypt 1.5 s / 1.5 s / 1.2 s, its restore 1.3 s, the code's 1.4 s",
    );
    expect(vectorsSummary(run(runState(checks()), workerState(checks()), {}, UA, null))).toBe("  page 4/4 in 2.0 s, worker 4/4 in 2.0 s, no backup worker run; the backup's scrypt 1.5 s / 1.5 s");
    expect(vectorsSummary({ ...run(runState(null), workerState(null)), state: null })).toBe('');
  });
});

describe('staging', () => {
  function dist(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'lablo-vectors-'));
    mkdirSync(path.join(dir, 'dist'));
    writeFileSync(path.join(dir, 'dist', 'index.html'), '<body>\n<script src="vectors.js"></script>\n<script src="main.js"></script>\n</body>\n');
    writeFileSync(path.join(dir, 'dist', 'main.js'), '');
    writeFileSync(path.join(dir, 'dist', 'vectors.js'), 'window.LABLO_CRYPTO_VECTORS = {};\n');
    return dir;
  }

  it('copies the built page, and answers null when it was not built', () => {
    const dir = dist();
    const staged = stageVectors(path.join(dir, 'dist'), path.join(dir, 'app'));
    expect(staged).toBe(path.join(dir, 'app', VECTORS_DIR));
    expect(readFileSync(path.join(staged!, 'vectors.js'), 'utf8')).toContain('LABLO_CRYPTO_VECTORS');
    expect(stageVectors(path.join(dir, 'missing'), path.join(dir, 'app2'))).toBeNull();
  });

  it('seeds a changed vector before the page runs', () => {
    const dir = dist();
    const staged = stageVectors(path.join(dir, 'dist'), path.join(dir, 'app'))!;
    const seed = stageVectorsSeed(staged, path.join(dir, 'app'));
    const html = readFileSync(path.join(seed, 'index.html'), 'utf8');
    expect(html.indexOf(VECTORS_SEED.script)).toBeGreaterThan(html.indexOf('vectors.js'));
    expect(html.indexOf(VECTORS_SEED.script)).toBeLessThan(html.indexOf('main.js'));
    expect(VECTORS_SEED.script).toContain(VECTORS_SEED.failing.replace('[1]', ''));
    expect(vectorsUrl(VECTORS_SEED.id)).toBe('file:///app/vectors-seed-changed/index.html');
  });

  it("seeds a page whose close never reaches the companion worker, in ES5 before main.js", async () => {
    const dir = dist();
    const staged = stageVectors(path.join(dir, 'dist'), path.join(dir, 'app'))!;
    const seed = stageVectorsSeed(staged, path.join(dir, 'app'), VECTORS_RELAY_SEED);
    expect(seed).toBe(path.join(dir, 'app', 'vectors-relay-no-close'));
    const html = readFileSync(path.join(seed, 'index.html'), 'utf8');
    expect(html.indexOf(VECTORS_RELAY_SEED.script)).toBeGreaterThan(html.indexOf('vectors.js'));
    expect(html.indexOf(VECTORS_RELAY_SEED.script)).toBeLessThan(html.indexOf('main.js'));
    expect(html).not.toContain(VECTORS_SEED.script);
    expect(VECTORS_RELAY_SEED.failing).toBe('relay.bye');
    const { checkSyntax } = await import('../../build/src/syntax-gate');
    expect(checkSyntax(VECTORS_RELAY_SEED.script, 'seed')).toBeNull();
    expect(VECTORS_RELAY_SEED.script).not.toMatch(/=>|\blet\b|\bconst\b|`/);
    // It drops exactly the RPC's close call and passes every other message on.
    const posted: unknown[] = [];
    class FakeWorker {
      postMessage(message: unknown): void {
        posted.push(message);
      }
    }
    new Function('Worker', VECTORS_RELAY_SEED.script)(FakeWorker);
    const worker = new FakeWorker();
    for (const message of [{ t: 'call', id: 1, m: 'open' }, { t: 'call', id: 2, m: 'close' }, { t: 'call', id: 3, m: 'take' }, { m: 'close' }, null]) worker.postMessage(message);
    expect(posted).toEqual([{ t: 'call', id: 1, m: 'open' }, { t: 'call', id: 3, m: 'take' }, { m: 'close' }, null]);
  });

  it('probes with ES5 only', async () => {
    const { checkSyntax } = await import('../../build/src/syntax-gate');
    expect(checkSyntax(VECTORS_STATE_EXPRESSION, 'probe')).toBeNull();
    expect(VECTORS_STATE_EXPRESSION).not.toMatch(/=>|\blet\b|\bconst\b|`/);
  });
});
