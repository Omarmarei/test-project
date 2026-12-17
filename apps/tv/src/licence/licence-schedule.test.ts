import { signal } from '@preact/signals';
import type { ConfigResult } from '@lablo/data';
import type { LicenceLockReason, LicenceResult, LicenceRunRequest, LicenceStatus, PolicyLicence } from '@lablo/data/client';
import { neverOnlinePolicy, noPolicy } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { HintStorage, LicenceBuildRequest, LicenceEngine, RunningClock } from './licence-schedule';
import { LICENCE_CHECK_MS, LICENCE_COUNT_MS, LICENCE_COUNTED_KEY, LICENCE_JUMP_MS, LICENCE_LOCKED_KEY, LICENCE_RETRY_MS, createLicenceSchedule, licencePolicyOf, licenceViewOf, lockReasonOf, onesElsewhere, readLockHint, runningClock, trialWeeksAtStake } from './licence-schedule';

// RELAY step 72a (ADR-016 §E): when main asks the licence worker, and what it keeps of the answer.

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const HOUR = 3_600_000;
const BUILD = { base: 'http://127.0.0.1:3100', platform: 'webos' as const, appVersion: '1.1.0', appId: 'com.lablo.iptv', secret: null };
const POLICY: PolicyLicence = { lockFrom: 0, trialDays: 42, graceDays: 7, tokenKeys: ['k'], web: false };

function status(state: LicenceStatus['state'], fields: Partial<LicenceStatus> = {}): LicenceStatus {
  return { state, ends: null, reason: null, seats: 0, now: T0, changesAt: null, ...fields };
}
const result = (s: LicenceStatus, token: LicenceResult['token'] = 'fresh', failure: LicenceResult['failure'] = null, household = false): LicenceResult => ({ status: s, token, failure, household });

interface Held {
  readonly request: LicenceRunRequest;
  cached(r: LicenceResult): void;
  resolve(r: LicenceResult): void;
  reject(error: unknown): void;
}

/** A data engine whose licence runs are held until the test settles them. */
class FakeEngine implements LicenceEngine {
  readonly runs: Held[] = [];
  /** The licences told used, by their `usedFrom`. */
  readonly used: number[] = [];
  licenceUsed(usedFrom: number): Promise<void> {
    this.used.push(usedFrom);
    return Promise.resolve();
  }
  checkLicence(request: LicenceRunRequest, onCached?: (r: LicenceResult) => void): Promise<LicenceResult> {
    return new Promise<LicenceResult>((resolve, reject) => {
      this.runs.push({ request, cached: (r) => onCached?.(r), resolve, reject });
    });
  }
  get last(): Held {
    const held = this.runs[this.runs.length - 1];
    if (held === undefined) throw new Error('no run');
    return held;
  }
}

/**
 * Timers run by hand (as in config-schedule.test.ts), on the running time as a TV's are: `advance`
 * moves the TV's clock and the running time together; `jump` sets the TV's clock alone (a clock set
 * back or ahead, a sleep), and fires nothing.
 */
function manualTimers(start: number) {
  let now = start;
  /** The running time (`performance.now`). */
  let perf = 0;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: SchedulerTimers = {
    set: (run, ms) => {
      seq += 1;
      queue.push({ id: seq, at: perf + ms, run });
      return seq;
    },
    clear: (handle) => {
      const i = queue.findIndex((t) => t.id === handle);
      if (i !== -1) queue.splice(i, 1);
    },
  };
  return {
    timers,
    now: () => now,
    perf: () => perf,
    due: () => queue.map((t) => t.at - perf).sort((a, b) => a - b),
    jump(ms: number): void {
      now += ms;
    },
    advance(ms: number): void {
      const end = perf + ms;
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now += next.at - perf;
        perf = next.at;
        next.run();
      }
      now += end - perf;
      perf = end;
    },
  };
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const schedules: { dispose(): void }[] = [];
afterEach(() => {
  for (const s of schedules.splice(0)) s.dispose();
  vi.restoreAllMocks();
});

function setup(options: { policy?: PolicyLicence | null | undefined; lifecycle?: boolean; request?: (allow: boolean) => Promise<LicenceBuildRequest>; hint?: HintStorage | null; config?: ConfigResult | null } = {}) {
  const engine = new FakeEngine();
  const time = manualTimers(T0);
  const policy = signal<PolicyLicence | null | undefined>('policy' in options ? options.policy : POLICY);
  const config = signal<ConfigResult | null>(options.config ?? null);
  let painted: (() => void) | null = null;
  let listener: ((event: LifecycleEvent) => void) | null = null;
  const counts = { counted: 0, kept: 0 };
  const running: RunningClock = {
    counted: () => counts.counted,
    keep: () => {
      counts.kept++;
    },
  };
  const schedule = createLicenceSchedule({
    engine,
    request: options.request ?? (() => Promise.resolve(BUILD)),
    policy,
    config: 'config' in options ? config : undefined,
    afterPaint: (run) => {
      painted = run;
    },
    lifecycle: options.lifecycle
      ? (l) => {
          listener = l;
          return () => {
            listener = null;
          };
        }
      : undefined,
    now: time.now,
    perfNow: time.perf,
    timers: time.timers,
    running,
    hint: 'hint' in options ? options.hint : null,
  });
  schedules.push(schedule);
  return {
    engine,
    time,
    policy,
    config,
    counts,
    schedule,
    paint: () => painted?.(),
    lifecycle: (event: LifecycleEvent) => listener?.(event),
  };
}

describe('createLicenceSchedule', () => {
  it('keeps its times and its storage key: 12 h, 30 minutes, 5 minutes', () => {
    expect([LICENCE_CHECK_MS, LICENCE_RETRY_MS, LICENCE_COUNT_MS]).toEqual([12 * HOUR, HOUR / 2, HOUR / 12]);
    expect(LICENCE_COUNTED_KEY).toBe('lablo.licence.counted');
  });

  it('runs once the start has painted and the config’s policy is known, with the build, the policy and the count', async () => {
    const t = setup({ policy: undefined });
    t.schedule.start();
    await settle();
    expect(t.engine.runs).toEqual([]);
    t.paint();
    await settle();
    // The config's cached copy not read yet: no run.
    expect(t.engine.runs).toEqual([]);
    t.counts.counted = 1234;
    t.policy.value = POLICY;
    await settle();
    expect(t.engine.runs.map((r) => r.request)).toEqual([{ ...BUILD, policy: POLICY, counted: 1234, quiet: true }]);
    expect(t.counts.kept).toBe(1);
    // A second start does nothing.
    t.schedule.start();
    await settle();
    expect(t.engine.runs).toHaveLength(1);
  });

  it('runs with no policy (none in the config) as null', async () => {
    const t = setup({ policy: null });
    t.schedule.start();
    t.paint();
    await settle();
    expect(t.engine.last.request.policy).toBeNull();
  });

  it('shows the cached state at once, then the answer’s; the view is the state without its clock', async () => {
    const t = setup();
    expect(t.schedule.view.value).toBeNull();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.cached(result(status('trial', { ends: T0 + 9 * HOUR, changesAt: T0 + 9 * HOUR }), 'cached'));
    expect(t.schedule.view.value).toEqual({ state: 'trial', ends: T0 + 9 * HOUR, reason: null, seats: 0, household: false, ahead: 0 });
    t.engine.last.resolve(result(status('locked', { reason: 'over', seats: 3 })));
    await settle();
    expect(t.schedule.view.value).toEqual({ state: 'locked', ends: null, reason: 'over', seats: 3, household: false, ahead: 0 });
    expect(t.schedule.last.value).toEqual(result(status('locked', { reason: 'over', seats: 3 })));
  });

  it('tells the worker a licence was used at the first play from its `usedFrom` on, by the trusted clock, and offers its money back no more', async () => {
    const t = setup();
    const refund = { state: 'open', until: T0 + 90 * HOUR, usedFrom: T0 + 5 * HOUR } as const;
    const licensed = (offer: LicenceResult['refund']): LicenceResult => ({ ...result(status('licensed', { now: T0 + 2 * HOUR })), refund: offer });
    t.schedule.played();
    t.schedule.start();
    t.paint();
    await settle();
    // The trusted clock is 2 hours ahead of the TV's.
    t.engine.last.resolve(licensed(refund));
    await settle();
    expect(t.schedule.view.value?.refund).toEqual(refund);
    t.time.jump(3 * HOUR - 1);
    t.schedule.played();
    expect([t.engine.used, t.schedule.view.value?.refund]).toEqual([[], refund]);
    t.time.jump(1);
    t.schedule.played();
    expect([t.engine.used, t.schedule.view.value?.refund, t.schedule.view.value?.state]).toEqual([[T0 + 5 * HOUR], undefined, 'licensed']);
    // Once is enough; and a play changes nothing where a used licence is paid back too, or once it was asked.
    t.schedule.played();
    for (const offer of [{ state: 'open', until: T0 + 90 * HOUR }, { state: 'asked' }, undefined] as const) {
      void t.schedule.checkNow();
      await settle();
      t.engine.last.resolve(licensed(offer));
      await settle();
      t.schedule.played();
      expect(t.schedule.view.value?.refund).toEqual(offer);
    }
    expect(t.engine.used).toHaveLength(1);
  });

  it('asks for a new code and for the money back in place of the check', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial')));
    await settle();
    void t.schedule.checkNow({ label: 'LG', fresh: true });
    await settle();
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0, household: { label: 'LG', fresh: true } });
    t.engine.last.resolve(result(status('trial')));
    await settle();
    void t.schedule.checkNow({ refund: true });
    await settle();
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0, refund: true });
  });

  it('keeps how far the trusted clock was ahead of the TV’s at each answer (step 72b: the chip counts on it)', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    // The TV's clock 10 days behind the worker's trusted time (a clock set back).
    t.engine.last.cached(result(status('trial', { ends: T0 + 20 * 24 * HOUR, now: T0 + 10 * 24 * HOUR }), 'cached'));
    expect(t.schedule.view.value?.ahead).toBe(10 * 24 * HOUR);
    // The answer an hour later on the TV's clock, the trusted time 10 days and 5 ms ahead of it.
    t.time.jump(HOUR);
    t.engine.last.resolve(result(status('trial', { ends: T0 + 20 * 24 * HOUR, now: T0 + HOUR + 10 * 24 * HOUR + 5 })));
    await settle();
    expect(t.schedule.view.value).toEqual({ state: 'trial', ends: T0 + 20 * 24 * HOUR, reason: null, seats: 0, household: false, ahead: 10 * 24 * HOUR + 5 });
  });

  it('makes a view of an answer at a time of the TV’s clock', () => {
    expect(licenceViewOf(result(status('licensed', { ends: T0 + HOUR, seats: 2, now: T0 + 7 })), T0)).toEqual({ state: 'licensed', ends: T0 + HOUR, reason: null, seats: 2, household: false, ahead: 7 });
    expect(licenceViewOf(result(status('exempt', { now: T0 })), T0 + 3).ahead).toBe(-3);
    // The licence's kind and the code's holding (RELAY step 90b3), when the answer has them.
    const one = licenceViewOf(result(status('licensed', { kind: 'one', code: { kind: 'one', ones: 2 } })), T0);
    expect([one.kind, one.code]).toEqual(['one', { kind: 'one', ones: 2 }]);
    const plain = licenceViewOf(result(status('trial')), T0);
    expect([plain.kind, plain.code]).toEqual([undefined, undefined]);
    // The TV ID (step 94c4) when the TV has its keys.
    expect(plain.tvId).toBeUndefined();
    expect(licenceViewOf({ ...result(status('locked', { reason: 'blocked' })), tvId: '7KQ-2MD-X9F' }, T0)).toMatchObject({ state: 'locked', reason: 'blocked', tvId: '7KQ-2MD-X9F' });
  });

  it('counts the code’s Ones that cover other TVs for a TV in its trial or locked; 0 otherwise (step 90b3)', () => {
    const at = (state: LicenceStatus['state'], fields: Partial<LicenceStatus> = {}) => onesElsewhere(licenceViewOf(result(status(state, fields)), T0));
    expect(at('trial', { code: { kind: 'one', ones: 1 } })).toBe(1);
    expect(at('locked', { reason: 'over', code: { kind: 'one', ones: 3 } })).toBe(3);
    // This TV covered, or needing none: its own licence speaks.
    expect(at('licensed', { kind: 'one', code: { kind: 'one', ones: 2 } })).toBe(0);
    expect(at('exempt', { code: { kind: 'one', ones: 1 } })).toBe(0);
    // A code holding a Home or a pass, or nothing known.
    expect(at('trial', { code: { kind: 'home' } })).toBe(0);
    expect(at('trial', { code: { kind: 'pass', until: T0 + HOUR } })).toBe(0);
    expect(at('trial')).toBe(0);
    expect(onesElsewhere(null)).toBe(0);
  });

  it('checks again 12 h after a fresh token, 30 minutes after a failure or a dead worker', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    expect(t.time.due()).toContain(LICENCE_CHECK_MS);
    t.time.advance(LICENCE_CHECK_MS - 1);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.time.advance(1);
    await settle();
    expect(t.engine.runs).toHaveLength(2);

    t.engine.last.resolve(result(status('licensed'), 'cached', 'network'));
    await settle();
    t.time.advance(LICENCE_RETRY_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(3);

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.engine.last.reject(new Error('Licence worker failed'));
    await settle();
    // The state shown stays the last answer's.
    expect(t.schedule.view.value?.state).toBe('licensed');
    t.time.advance(LICENCE_RETRY_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(4);
  });

  it('runs again when the state changes by itself (a trial’s end), counted on the trusted clock', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    // The trusted clock is 2 h ahead of the TV's; the trial ends 3 h after it.
    t.engine.last.resolve(result(status('trial', { now: T0 + 2 * HOUR, ends: T0 + 5 * HOUR, changesAt: T0 + 5 * HOUR })));
    await settle();
    t.time.advance(3 * HOUR - 1);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.time.advance(1);
    await settle();
    expect(t.engine.runs).toHaveLength(2);
  });

  it('waits at least a second for a change that is due already', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial', { changesAt: T0 })));
    await settle();
    expect(t.time.due()).toContain(1000);
    t.time.advance(1000);
    await settle();
    expect(t.engine.runs).toHaveLength(2);
  });

  it('runs again when the config’s licence policy changes, not when an equal one comes', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial')));
    await settle();
    t.policy.value = { ...POLICY, tokenKeys: ['k'] };
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.policy.value = { ...POLICY, lockFrom: null };
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request.policy).toEqual({ ...POLICY, lockFrom: null });
    // During a run: once it ends.
    t.policy.value = null;
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    t.engine.last.resolve(result(status('exempt')));
    await settle();
    expect(t.engine.runs).toHaveLength(3);
    expect(t.engine.last.request.policy).toBeNull();
    // Step 78x2: the never-online policy against a doc's with the same numbers.
    for (const changed of [{ ...POLICY, trialDays: 30 }, { ...POLICY, graceDays: 1 }, { ...POLICY, tokenKeys: ['k', 'n'] }, { ...POLICY, neverOnline: true }]) {
      t.engine.last.resolve(result(status('trial')));
      await settle();
      const before = t.engine.runs.length;
      t.policy.value = POLICY;
      await settle();
      t.engine.last.resolve(result(status('trial')));
      await settle();
      t.policy.value = changed;
      await settle();
      expect(t.engine.runs.length, JSON.stringify(changed)).toBe(before + 2);
    }
  });

  describe('a config that came from our server is contact (step 98b2)', () => {
    const OFF: PolicyLicence = { ...POLICY, lockFrom: null };
    const answered = (status: ConfigResult['status'], failure: ConfigResult['failure'] = null): ConfigResult => ({ status, policy: noPolicy(), issuedAt: 1, expiresAt: 2, failure, stored: true });
    const unchecked = (failure: LicenceResult['failure'] = 'network'): LicenceResult => result(status('locked', { reason: 'unchecked' }), 'none', failure);

    it('is told by the next run alone, which no config asks for; the cached copy and a failed fetch are none', async () => {
      const t = setup({ policy: OFF, config: null });
      t.schedule.start();
      t.config.value = answered('cached');
      t.paint();
      await settle();
      expect(t.engine.runs.map((r) => r.request)).toEqual([{ ...BUILD, policy: OFF, counted: 0, quiet: true }]);
      t.engine.last.resolve(result(status('exempt')));
      await settle();
      t.config.value = answered('fresh');
      t.config.value = answered('cached', 'network');
      await settle();
      expect(t.engine.runs).toHaveLength(1);
      t.time.advance(LICENCE_CHECK_MS);
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      expect(t.engine.last.request).toEqual({ ...BUILD, policy: OFF, counted: 0, contact: true, quiet: true });
      t.engine.last.resolve(result(status('exempt')));
      await settle();
      t.time.advance(LICENCE_CHECK_MS);
      await settle();
      expect(t.engine.runs).toHaveLength(3);
      expect(t.engine.last.request).not.toHaveProperty('contact');
    });

    it('is told by the first run when it came before it', async () => {
      const t = setup({ policy: OFF, config: answered('fresh') });
      t.schedule.start();
      t.paint();
      await settle();
      expect(t.engine.runs).toHaveLength(1);
      expect(t.engine.last.request.contact).toBe(true);
    });

    it('runs at once where the TV is locked though no rule locks it, once for each config', async () => {
      const t = setup({ policy: OFF, config: answered('cached') });
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.resolve(unchecked());
      await settle();
      expect(t.engine.runs).toHaveLength(1);
      t.config.value = answered('fresh');
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      expect(t.engine.last.request.contact).toBe(true);
      // Still locked (a trial's token past its hold): no run after run.
      t.engine.last.resolve(unchecked());
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      t.config.value = answered('cached', 'network');
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      t.config.value = answered('fresh');
      await settle();
      expect(t.engine.runs).toHaveLength(3);
    });

    it('waits for the next run where it can free nothing: a rule locks the TV, no policy, another lock, or no lock', async () => {
      for (const [policy, shown] of [
        [POLICY, unchecked()],
        [null, unchecked()],
        [OFF, result(status('locked', { reason: 'over' }))],
        [OFF, result(status('locked', { reason: 'blocked' }))],
        [OFF, result(status('exempt'), 'none', 'network')],
      ] as const) {
        const t = setup({ policy, config: answered('cached') });
        t.schedule.start();
        t.paint();
        await settle();
        t.engine.last.resolve(shown);
        await settle();
        t.config.value = answered('fresh');
        await settle();
        expect(t.engine.runs, JSON.stringify([policy, shown.status])).toHaveLength(1);
      }
    });

    it('coming during a run, is the next one’s to tell: at once when that run leaves the TV locked, else when it is due', async () => {
      const t = setup({ policy: OFF, config: answered('cached') });
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.cached(unchecked(null));
      t.config.value = answered('fresh');
      await settle();
      expect(t.engine.runs).toHaveLength(1);
      t.engine.last.resolve(unchecked());
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      expect(t.engine.last.request.contact).toBe(true);
      // One more during the run that tells the first: kept for the next, which waits.
      t.config.value = answered('fresh');
      t.engine.last.resolve(result(status('exempt'), 'none', 'network'));
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      t.time.advance(LICENCE_RETRY_MS);
      await settle();
      expect(t.engine.runs).toHaveLength(3);
      expect(t.engine.last.request.contact).toBe(true);
    });

    it('a dead worker took none: the next run tells it, when it is due', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const t = setup({ policy: OFF, config: answered('cached') });
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.resolve(unchecked());
      await settle();
      t.config.value = answered('fresh');
      await settle();
      t.engine.last.reject(new Error('gone'));
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      t.time.advance(LICENCE_RETRY_MS);
      await settle();
      expect(t.engine.runs).toHaveLength(3);
      expect(t.engine.last.request.contact).toBe(true);
    });

    it('is not looked for after dispose', async () => {
      const t = setup({ policy: OFF, config: answered('cached') });
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.resolve(unchecked());
      await settle();
      t.schedule.dispose();
      t.config.value = answered('fresh');
      await settle();
      expect(t.engine.runs).toHaveLength(1);
    });
  });

  it("answers the website's QR switch from the policy (step 78w4b1): off before the config and without a policy; a change runs nothing", async () => {
    const t = setup({ policy: undefined });
    expect(t.schedule.web.value).toBe(false);
    t.policy.value = { ...POLICY, web: true };
    expect(t.schedule.web.value).toBe(true);
    t.schedule.start();
    t.paint();
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.engine.last.resolve(result(status('trial')));
    await settle();
    // The licence worker doesn't read it: switching it needs no run.
    t.policy.value = { ...POLICY, web: false };
    await settle();
    expect(t.schedule.web.value).toBe(false);
    expect(t.engine.runs).toHaveLength(1);
    t.policy.value = { ...POLICY, web: true };
    await settle();
    expect(t.schedule.web.value).toBe(true);
    expect(t.engine.runs).toHaveLength(1);
    t.policy.value = null;
    expect(t.schedule.web.value).toBe(false);
  });

  it('waits while hidden: a run due then happens when the app is visible; hiding keeps the count', async () => {
    const t = setup({ lifecycle: true });
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    const kept = t.counts.kept;
    t.lifecycle('hidden');
    expect(t.counts.kept).toBe(kept + 1);
    t.time.advance(LICENCE_CHECK_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.lifecycle('visible');
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    // A TV that slept past the due time runs when it wakes.
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    t.time.jump(LICENCE_CHECK_MS + 1);
    t.lifecycle('visible');
    await settle();
    expect(t.engine.runs).toHaveLength(3);
  });

  it('keeps its clock-jump size by value: a minute', () => {
    expect(LICENCE_JUMP_MS).toBe(60_000);
  });

  it('runs again when the TV’s clock jumps against the running time, at the 5-minute tick (step 72d: a clock set back adds no days)', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial', { ends: T0 + 20 * 24 * HOUR })));
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    // The clock set back 10 days while the app shows: the next tick sees it and runs.
    t.time.jump(-10 * 24 * HOUR);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    t.engine.last.resolve(result(status('trial', { ends: T0 + 20 * 24 * HOUR })));
    await settle();
    // No jump since: the ticks run nothing.
    t.time.advance(LICENCE_COUNT_MS);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    // Forward too (a clock set ahead).
    t.time.jump(2 * HOUR);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(3);
  });

  it('takes a minute’s move or less as no jump, either way', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    t.time.jump(LICENCE_JUMP_MS);
    t.time.advance(LICENCE_COUNT_MS);
    t.time.jump(-LICENCE_JUMP_MS);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    // Just over a minute back: a jump.
    t.time.jump(-LICENCE_JUMP_MS - 1);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    // Just over a minute on: a jump.
    t.time.jump(LICENCE_JUMP_MS + 1);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(3);
  });

  it('measures each jump from the last look, so two small moves are not one jump', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    t.time.jump(40_000);
    t.time.advance(LICENCE_COUNT_MS);
    t.time.jump(40_000);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
  });

  it('takes the clock as it is at each run: a jump before a run isn’t run for again at the next tick', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('licensed')));
    await settle();
    t.time.jump(-24 * HOUR);
    const asked = t.schedule.checkNow();
    await settle();
    t.engine.last.resolve(result(status('licensed')));
    await asked;
    expect(t.engine.runs).toHaveLength(2);
    t.time.advance(LICENCE_COUNT_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(2);
  });

  it('runs nothing on a jump before the first run', async () => {
    const t = setup({ lifecycle: true });
    t.schedule.start();
    t.time.jump(-10 * 24 * HOUR);
    t.time.advance(LICENCE_COUNT_MS);
    t.lifecycle('hidden');
    t.time.jump(-HOUR);
    t.lifecycle('visible');
    await settle();
    expect(t.engine.runs).toHaveLength(0);
    t.paint();
    await settle();
    expect(t.engine.runs).toHaveLength(1);
  });

  it('runs when the app shows after its clock was set back while hidden, a run due or not (step 72d: no stall)', async () => {
    const t = setup({ lifecycle: true });
    t.schedule.start();
    t.paint();
    await settle();
    // A trial ending in an hour: the run then is due on the TV's clock.
    t.engine.last.resolve(result(status('trial', { ends: T0 + HOUR, changesAt: T0 + HOUR })));
    await settle();
    t.lifecycle('hidden');
    // The run comes due while hidden (its timer fires and waits), then the clock is set back a day.
    t.time.advance(HOUR + 1);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.time.jump(-24 * HOUR);
    t.lifecycle('visible');
    await settle();
    // Before step 72d: not due on the set-back clock, and no timer left, so no run ever came.
    expect(t.engine.runs).toHaveLength(2);
    t.engine.last.resolve(result(status('locked', { reason: 'over' })));
    await settle();
    // Set back while hidden with nothing due: shown, it runs too (its answer brings the new `ahead`).
    t.lifecycle('hidden');
    t.time.jump(-24 * HOUR);
    t.lifecycle('visible');
    await settle();
    expect(t.engine.runs).toHaveLength(3);
    t.engine.last.resolve(result(status('locked', { reason: 'over' })));
    await settle();
    // Hidden and shown with no jump and nothing due: no run.
    t.lifecycle('hidden');
    t.time.advance(LICENCE_COUNT_MS);
    t.lifecycle('visible');
    await settle();
    expect(t.engine.runs).toHaveLength(3);
  });

  it('keeps the count every 5 minutes while it runs', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    const kept = t.counts.kept;
    t.time.advance(LICENCE_COUNT_MS);
    expect(t.counts.kept).toBe(kept + 1);
    t.time.advance(LICENCE_COUNT_MS);
    expect(t.counts.kept).toBe(kept + 2);
  });

  it('checks now on asking, after the run in progress, and answers it', async () => {
    const t = setup();
    expect(await t.schedule.checkNow()).toBeNull();
    t.schedule.start();
    t.paint();
    await settle();
    const asked = t.schedule.checkNow();
    expect(t.engine.runs).toHaveLength(1);
    t.engine.last.resolve(result(status('trial')));
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    t.engine.last.resolve(result(status('licensed')));
    expect(await asked).toEqual(result(status('licensed')));
  });

  it('asked before the config is known (a press just after a start), waits for it: a run with no policy would lift the lock (step 96y)', async () => {
    const t = setup({ policy: undefined, hint: hintStorage('no-trial') });
    const locks: (LicenceLockReason | null)[] = [];
    t.schedule.locked.subscribe((reason) => locks.push(reason));
    t.schedule.start();
    t.paint();
    const asked = t.schedule.checkNow({ allow: true });
    await settle();
    expect(t.engine.runs).toEqual([]);
    t.policy.value = POLICY;
    await settle();
    expect(t.engine.runs.map((r) => [r.request.policy, r.request.allow])).toEqual([[POLICY, true]]);
    const locked = result(status('locked', { reason: 'no-trial' }));
    t.engine.last.resolve(locked);
    expect(await asked).toEqual(locked);
    await settle();
    // That run was the start's too, and the lock never lifted.
    expect(t.engine.runs).toHaveLength(1);
    expect(locks).toEqual(['no-trial']);
  });

  it('asked while a later config fetch leaves the policy unknown (never online), runs once it is known, the same or not', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial')));
    await settle();
    t.policy.value = undefined;
    const asked = t.schedule.checkNow();
    await settle();
    expect(t.engine.runs).toHaveLength(1);
    t.policy.value = { ...POLICY };
    await settle();
    expect(t.engine.runs.map((r) => r.request.policy)).toEqual([POLICY, POLICY]);
    t.engine.last.resolve(result(status('licensed')));
    expect(await asked).toEqual(result(status('licensed')));
    await settle();
    expect(t.engine.runs).toHaveLength(2);
  });

  it('makes the household when asked (step 73a): that run alone carries the create, after the run in progress; its answer says a code is kept', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    expect(t.engine.last.request.household).toBeUndefined();
    const made = t.schedule.checkNow({ label: 'LG OLED55A1PVA' });
    // The run in progress first: no second worker meanwhile.
    expect(t.engine.runs).toHaveLength(1);
    t.engine.last.resolve(result(status('trial')));
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0, household: { label: 'LG OLED55A1PVA' } });
    t.engine.last.resolve(result(status('trial', { seats: 1 }), 'fresh', null, true));
    expect(await made).toEqual(result(status('trial', { seats: 1 }), 'fresh', null, true));
    expect(t.schedule.view.value).toEqual({ state: 'trial', ends: null, reason: null, seats: 1, household: true, ahead: 0 });
    // The next run is a check again.
    const checked = t.schedule.checkNow();
    await settle();
    expect(t.engine.runs).toHaveLength(3);
    expect(t.engine.last.request.household).toBeUndefined();
    t.engine.last.resolve(result(status('trial', { seats: 1 }), 'fresh', null, true));
    await checked;
  });

  it('joins a household when asked with a typed code (step 73b1): the run carries the label and the code, the next run is a check', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial')));
    await settle();
    const joined = t.schedule.checkNow({ label: 'LG OLED55A1PVA', code: '7ABCDEFGHJKMNPQRSTVWXYZ012' });
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0, household: { label: 'LG OLED55A1PVA', code: '7ABCDEFGHJKMNPQRSTVWXYZ012' } });
    t.engine.last.resolve(result(status('trial', { seats: 2 }), 'fresh', null, true));
    expect(await joined).toEqual(result(status('trial', { seats: 2 }), 'fresh', null, true));
    const checked = t.schedule.checkNow();
    await settle();
    expect(t.engine.last.request.household).toBeUndefined();
    t.engine.last.resolve(result(status('trial', { seats: 2 }), 'fresh', null, true));
    await checked;
  });

  it('posts a purchase when asked (step 74a2): that run alone carries the store’s receipt, after the run in progress; its answer shows; the next run is a check', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    const purchase = { country: 'SA', store: 'fake' as const, product: 'home' as const, receipt: 'fake-0123' };
    const bought = t.schedule.checkNow({ purchase });
    // The run in progress first: no second worker meanwhile.
    expect(t.engine.runs).toHaveLength(1);
    t.engine.last.resolve(result(status('trial'), 'fresh', null, true));
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0, purchase });
    t.engine.last.resolve(result(status('licensed', { seats: 1 }), 'fresh', null, true));
    expect(await bought).toEqual(result(status('licensed', { seats: 1 }), 'fresh', null, true));
    expect(t.schedule.view.value).toEqual({ state: 'licensed', ends: null, reason: null, seats: 1, household: true, ahead: 0 });
    const checked = t.schedule.checkNow();
    await settle();
    expect(t.engine.runs).toHaveLength(3);
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0 });
    t.engine.last.resolve(result(status('licensed', { seats: 1 }), 'fresh', null, true));
    await checked;
  });

  it("allows the TV's ID when asked (step 96y): that run alone reads the request with the ID and says so; the view says when it may", async () => {
    const asked: boolean[] = [];
    const t = setup({ request: (allow: boolean) => (asked.push(allow), Promise.resolve(allow ? { ...BUILD, secret: 'ID-1' } : BUILD)) });
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve({ ...result(status('locked')), canAllow: true });
    await settle();
    expect(t.schedule.view.value?.canAllow).toBe(true);
    void t.schedule.checkNow({ allow: true });
    await settle();
    expect(t.engine.last.request).toEqual({ ...BUILD, secret: 'ID-1', policy: POLICY, counted: 0, allow: true });
    t.engine.last.resolve(result(status('trial')));
    await settle();
    expect(t.schedule.view.value?.canAllow).toBeUndefined();
    void t.schedule.checkNow();
    await settle();
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0 });
    expect(asked).toEqual([false, true, false]);
  });

  it('redeems a voucher when asked (step 74a2): that run alone carries the code; a failure answers as it is; the next run is a check', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('trial')));
    await settle();
    const redeemed = t.schedule.checkNow({ voucher: '0123456789AB' });
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0, voucher: '0123456789AB' });
    t.engine.last.resolve(result(status('trial'), 'cached', 'used'));
    expect(await redeemed).toEqual(result(status('trial'), 'cached', 'used'));
    const checked = t.schedule.checkNow();
    await settle();
    expect(t.engine.last.request).toEqual({ ...BUILD, policy: POLICY, counted: 0 });
    t.engine.last.resolve(result(status('trial')));
    await checked;
  });

  it('says which runs nobody asked for (`quiet`): the schedule’s own and a policy’s change, never a `checkNow`', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    expect(t.engine.last.request.quiet).toBe(true);
    t.engine.last.resolve(result(status('exempt')));
    await settle();
    void t.schedule.checkNow();
    await settle();
    expect(t.engine.runs).toHaveLength(2);
    expect(t.engine.last.request).not.toHaveProperty('quiet');
    // A policy that changes during it, then the 12 hours.
    t.policy.value = { ...POLICY, trialDays: 30 };
    t.engine.last.resolve(result(status('exempt')));
    await settle();
    expect(t.engine.runs).toHaveLength(3);
    expect(t.engine.last.request.quiet).toBe(true);
    t.engine.last.resolve(result(status('exempt'), 'cached'));
    await settle();
    t.time.advance(LICENCE_CHECK_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(4);
    expect(t.engine.last.request.quiet).toBe(true);
    // Asked while a run goes on: the next one is the asked one.
    void t.schedule.checkNow({ voucher: '0123456789AB' });
    t.engine.last.resolve(result(status('exempt')));
    await settle();
    expect(t.engine.last.request).toMatchObject({ voucher: '0123456789AB' });
    expect(t.engine.last.request).not.toHaveProperty('quiet');
  });

  describe('a licence past its days without our server (`overdue`)', () => {
    const OPEN = result(status('licensed', { kind: 'home', overdue: true }), 'cached');
    /** The check's answer: what it reached decides. */
    const answer = (reach: LicenceResult['reach'], failure: LicenceResult['failure'] = 'network'): LicenceResult => ({
      ...result(reach === 'no-internet' ? status('locked', { reason: 'unchecked', overdue: true }) : status('licensed', { kind: 'home', overdue: true }), 'cached', failure),
      reach,
    });

    it('no internet: no lock until the check says so, then the lock; the next start again shows none until then', async () => {
      const storage = hintStorage();
      const t = setup({ hint: storage });
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.cached(OPEN);
      expect(t.schedule.locked.value).toBeNull();
      t.engine.last.resolve(answer('no-internet'));
      await settle();
      expect(t.schedule.locked.value).toBe('unchecked');
      expect(t.schedule.view.value).toMatchObject({ state: 'locked', overdue: true, reach: 'no-internet' });
      expect(storage.kept.has(LICENCE_LOCKED_KEY)).toBe(false);
      expect(setup({ hint: storage }).schedule.locked.value).toBeNull();
    });

    it('a lock kept by an earlier start is taken away by the cached state, before the check answers', async () => {
      const storage = hintStorage('unchecked');
      const t = setup({ hint: storage });
      expect(t.schedule.locked.value).toBe('unchecked');
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.cached(OPEN);
      expect(t.schedule.locked.value).toBeNull();
      expect(storage.kept.has(LICENCE_LOCKED_KEY)).toBe(false);
    });

    it('our server down: no lock, and the view says so', async () => {
      const t = setup();
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.resolve(answer('us-down', 'status'));
      await settle();
      expect(t.schedule.locked.value).toBeNull();
      expect(t.schedule.view.value).toMatchObject({ state: 'licensed', reach: 'us-down' });
    });

    it('locked, it stays locked while it checks again every 30 minutes; our server answering 503 opens it', async () => {
      const t = setup();
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.resolve(answer('no-internet'));
      await settle();
      const seen: (LicenceLockReason | null)[] = [];
      t.schedule.locked.subscribe((reason) => seen.push(reason));
      t.time.advance(LICENCE_RETRY_MS);
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      t.engine.last.cached(OPEN);
      t.engine.last.resolve(answer('no-internet'));
      await settle();
      expect(seen).toEqual(['unchecked']);
      // The internet is back, our server is not.
      t.time.advance(LICENCE_RETRY_MS);
      await settle();
      t.engine.last.cached(OPEN);
      expect(seen).toEqual(['unchecked']);
      t.engine.last.resolve(answer('us-down', 'status'));
      await settle();
      expect(seen).toEqual(['unchecked', null]);
    });

    it('a config from our server opens it at once, whatever the rule: the next run tells of it', async () => {
      const t = setup({ config: null });
      t.schedule.start();
      t.paint();
      await settle();
      t.engine.last.resolve(answer('no-internet'));
      await settle();
      expect(t.schedule.locked.value).toBe('unchecked');
      expect(t.engine.runs).toHaveLength(1);
      t.config.value = { status: 'fresh', policy: noPolicy(), issuedAt: 1, expiresAt: 2, failure: null, stored: true };
      await settle();
      expect(t.engine.runs).toHaveLength(2);
      expect(t.engine.last.request.contact).toBe(true);
      t.engine.last.cached(result(status('licensed', { kind: 'home' }), 'cached'));
      expect(t.schedule.locked.value).toBeNull();
    });
  });

  it('is idle while no worker runs', async () => {
    const t = setup();
    expect(t.schedule.idle()).toBe(true);
    t.schedule.start();
    t.paint();
    await settle();
    expect(t.schedule.idle()).toBe(false);
    t.engine.last.resolve(result(status('trial')));
    await settle();
    expect(t.schedule.idle()).toBe(true);
  });

  it('passes "Not now" on as `declined` (step 78x1b), and leaves it out when the build says `false` or nothing', async () => {
    const asked = async (build: typeof BUILD & { declined?: boolean }): Promise<LicenceRunRequest> => {
      const t = setup({ request: () => Promise.resolve(build) });
      t.schedule.start();
      t.paint();
      await settle();
      return t.engine.last.request;
    };
    expect(await asked({ ...BUILD, declined: true })).toEqual({ ...BUILD, declined: true, policy: POLICY, counted: 0, quiet: true });
    expect(await asked({ ...BUILD, declined: false })).toEqual({ ...BUILD, policy: POLICY, counted: 0, quiet: true });
    expect(await asked(BUILD)).toEqual({ ...BUILD, policy: POLICY, counted: 0, quiet: true });
  });

  it('passes the TV’s store country on (step 94c4), and leaves it out when the platform gave none', async () => {
    const asked = async (build: typeof BUILD & { storeCountry?: string | null }): Promise<LicenceRunRequest> => {
      const t = setup({ request: () => Promise.resolve(build) });
      t.schedule.start();
      t.paint();
      await settle();
      return t.engine.last.request;
    };
    expect(await asked({ ...BUILD, storeCountry: 'SA' })).toEqual({ ...BUILD, storeCountry: 'SA', policy: POLICY, counted: 0, quiet: true });
    expect(await asked({ ...BUILD, storeCountry: null })).toEqual({ ...BUILD, policy: POLICY, counted: 0, quiet: true });
  });

  it('treats a request that can’t be made as a failed run', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup({ request: () => Promise.reject(new Error('no profile')) });
    t.schedule.start();
    t.paint();
    await settle();
    expect(t.engine.runs).toEqual([]);
    expect(t.schedule.idle()).toBe(true);
    expect(t.time.due()).toContain(LICENCE_RETRY_MS);
  });

  it('stops on dispose: no more runs, an answer that comes is dropped, a waiting ask answers null', async () => {
    const t = setup();
    t.schedule.start();
    t.paint();
    await settle();
    const asked = t.schedule.checkNow();
    t.schedule.dispose();
    expect(await asked).toBeNull();
    t.engine.last.resolve(result(status('locked')));
    await settle();
    expect(t.schedule.view.value).toBeNull();
    t.time.advance(10 * LICENCE_CHECK_MS);
    await settle();
    expect(t.engine.runs).toHaveLength(1);
  });
});

/** A `localStorage` stand-in for the lock's hint. */
function hintStorage(initial: string | null = null) {
  const kept = new Map<string, string>();
  if (initial !== null) kept.set(LICENCE_LOCKED_KEY, initial);
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

describe('the lock at start (step 72c): the last answer’s reason, kept for the next start', () => {
  it('keeps its storage key', () => {
    expect(LICENCE_LOCKED_KEY).toBe('lablo.licence.locked');
  });

  it('reads a kept reason, and nothing else', () => {
    expect(readLockHint(hintStorage('over'))).toBe('over');
    expect(readLockHint(hintStorage('unchecked'))).toBe('unchecked');
    // A TV with no free trial (step 78x1b).
    expect(readLockHint(hintStorage('no-trial'))).toBe('no-trial');
    // A blocked TV (step 94c4): the next start shows the blocked card before the worker answers.
    expect(readLockHint(hintStorage('blocked'))).toBe('blocked');
    for (const bad of [null, '', 'locked', 'OVER', 'trial', 'no_trial', 'noTrial']) expect(readLockHint(hintStorage(bad)), String(bad)).toBeNull();
    expect(readLockHint(null)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(readLockHint(broken)).toBeNull();
  });

  it('gives the view’s reason once there is a view, else the hint’s', () => {
    const view = (state: 'trial' | 'licensed' | 'locked' | 'exempt', reason: 'over' | 'unchecked' | null = null) => ({ state, ends: null, reason, seats: 0, household: false, ahead: 0 });
    expect(lockReasonOf(null, null)).toBeNull();
    expect(lockReasonOf(null, 'unchecked')).toBe('unchecked');
    expect(lockReasonOf(view('locked', 'unchecked'), null)).toBe('unchecked');
    expect(lockReasonOf(view('locked', 'over'), 'unchecked')).toBe('over');
    // A locked view without its reason reads as over.
    expect(lockReasonOf(view('locked'), null)).toBe('over');
    for (const state of ['trial', 'licensed', 'exempt'] as const) expect(lockReasonOf(view(state), 'over'), state).toBeNull();
  });

  it('is locked from the hint before the first answer, then as each answer says, and keeps the reason (removed when not locked)', async () => {
    const storage = hintStorage('unchecked');
    const t = setup({ hint: storage });
    expect(t.schedule.locked.value).toBe('unchecked');
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.cached(result(status('locked', { reason: 'over' }), 'cached'));
    expect(t.schedule.locked.value).toBe('over');
    expect(storage.kept.get(LICENCE_LOCKED_KEY)).toBe('over');
    t.engine.last.resolve(result(status('trial', { ends: T0 + HOUR })));
    await settle();
    expect(t.schedule.locked.value).toBeNull();
    expect(storage.kept.has(LICENCE_LOCKED_KEY)).toBe(false);
  });

  it('is not locked with no hint, nor with no storage, before the first answer', () => {
    expect(setup({ hint: hintStorage() }).schedule.locked.value).toBeNull();
    expect(setup({ hint: null }).schedule.locked.value).toBeNull();
  });

  it('runs on when the storage throws', async () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const t = setup({ hint: broken });
    t.schedule.start();
    t.paint();
    await settle();
    t.engine.last.resolve(result(status('locked', { reason: 'over' })));
    await settle();
    expect(t.schedule.locked.value).toBe('over');
    const asked = t.schedule.checkNow();
    await settle();
    t.engine.last.resolve(result(status('exempt')));
    await expect(asked).resolves.toEqual(result(status('exempt')));
    expect(t.schedule.locked.value).toBeNull();
  });
});

describe('trialWeeksAtStake: what "Not now" to the TV’s ID costs (step 96y)', () => {
  it('is the policy’s trial in whole weeks where a rule locks, the default before a config is read, none where none locks', () => {
    expect(trialWeeksAtStake(POLICY)).toBe(6);
    expect(trialWeeksAtStake({ ...POLICY, trialDays: 30 })).toBe(4);
    expect(trialWeeksAtStake({ ...POLICY, trialDays: 5 })).toBe(0);
    expect(trialWeeksAtStake(undefined)).toBe(6);
    expect(trialWeeksAtStake(neverOnlinePolicy())).toBe(6);
    expect(trialWeeksAtStake({ ...POLICY, lockFrom: null })).toBeNull();
    expect(trialWeeksAtStake(null)).toBeNull();
  });
});

describe('licencePolicyOf: the config’s answer as the licence policy (step 78x2)', () => {
  const answer = (status: ConfigResult['status'], licence: PolicyLicence | null, failure: ConfigResult['failure']): ConfigResult => ({
    status,
    policy: { ...noPolicy(), licence },
    issuedAt: status === 'none' ? null : 1,
    expiresAt: status === 'none' ? null : 2,
    failure,
    stored: status !== 'none',
  });
  const OFF: PolicyLicence = { ...POLICY, lockFrom: null };

  it('is unknown before the config’s cached copy is read, either way', () => {
    expect(licencePolicyOf(null, false)).toBeUndefined();
    expect(licencePolicyOf(null, true)).toBeUndefined();
  });

  it('gives a verified doc’s policy, fresh or cached, either way: a rule that keeps the lock off, or no licence block, stays as it is', () => {
    for (const neverOnline of [false, true]) {
      for (const licence of [POLICY, OFF, null]) {
        expect(licencePolicyOf(answer('fresh', licence, null), neverOnline)).toBe(licence);
        expect(licencePolicyOf(answer('cached', licence, null), neverOnline)).toBe(licence);
        expect(licencePolicyOf(answer('cached', licence, 'network'), neverOnline)).toBe(licence);
      }
    }
  });

  it('without the count (dev, tests, a TV build before step 34): no doc ever is no policy (exempt), as before', () => {
    expect(licencePolicyOf(answer('none', null, null), false)).toBeNull();
    expect(licencePolicyOf(answer('none', null, 'network'), false)).toBeNull();
    expect(licencePolicyOf(answer('none', null, 'timeout'), false)).toBeNull();
  });

  it('with it: no doc ever waits for this start’s fetch, then gives the never-online policy when that fails too', () => {
    expect(licencePolicyOf(answer('none', null, null), true)).toBeUndefined();
    // A doc that fails its checks is no doc: "never had a verified config".
    for (const failure of ['network', 'timeout', 'status', 'too-large', 'bad-signature', 'expired'] as const) {
      expect(licencePolicyOf(answer('none', null, failure), true), failure).toEqual(neverOnlinePolicy());
    }
  });
});

describe('runningClock', () => {
  function storage(initial: string | null) {
    const kept = new Map<string, string>();
    if (initial !== null) kept.set(LICENCE_COUNTED_KEY, initial);
    return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  }

  it('counts on from the kept count, and keeps whole milliseconds', () => {
    let perf = 500;
    const s = storage('10000');
    const clock = runningClock(s, () => perf);
    expect(clock.counted()).toBe(10_000);
    perf = 2_500.7;
    expect(clock.counted()).toBe(12_000.7);
    clock.keep();
    expect(s.kept.get(LICENCE_COUNTED_KEY)).toBe('12000');
  });

  it('starts from 0 without a kept count, or with one that isn’t a count', () => {
    for (const bad of [null, '', 'x', '-5', 'Infinity', 'NaN']) {
      expect(runningClock(storage(bad), () => 7).counted(), String(bad)).toBe(0);
    }
  });

  it('counts without storage, or with storage that throws', () => {
    let perf = 0;
    const none = runningClock(null, () => perf);
    perf = 50;
    expect(none.counted()).toBe(50);
    none.keep();
    const broken = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const clock = runningClock(broken, () => perf);
    expect(clock.counted()).toBe(0);
    expect(() => clock.keep()).not.toThrow();
  });
});
