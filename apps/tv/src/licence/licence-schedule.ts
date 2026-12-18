import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { ConfigResult } from '@lablo/data';
import type { LicenceLockReason, LicencePurchase, LicenceResult, LicenceRunRequest, LicenceStatus, LicenceViewState, PolicyLicence, ServerReach } from '@lablo/data/client';
import { neverOnlinePolicy } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import { afterPaint } from '../data/after-paint';
import type { SchedulerTimers } from '../data/refresh-scheduler';

/**
 * The licence while the app runs (RELAY step 72a, ADR-016 §E). The licence worker decides the
 * state (`DataEngine.checkLicence`); this schedule decides when it is asked, and keeps the answer
 * as main's small state signal (`view`), which 72b's countdown and 72c's lock read.
 *
 * - **When:** the first run once the live screen has painted (`start`, then `afterPaint`) and the
 *   config's cached copy has been read (`policy` is no longer `undefined`). Then 12 h after a run
 *   (`LICENCE_CHECK_MS`), 30 minutes after one whose check failed or whose worker died
 *   (`LICENCE_RETRY_MS`), and sooner when the state changes by itself (`changesAt`: a trial's end,
 *   a pass's, the token's hold), at least a second on. A run due while the app is hidden happens
 *   when it is visible again; a TV that slept past the due time runs at once when it wakes.
 * - **The config's licence policy changed** (another lock-on day, trial, grace or key list): a
 *   run now, or right after the one in progress.
 * - **The cached state first:** the worker's `cached` event sets `view` before its check answers,
 *   so a locked TV is known locked at once.
 * - **No check without a reason:** a run nobody asked for (no `checkNow`) says so (`quiet`), and the
 *   worker sends nothing for one where no rule locks the TV, for 30 days after its last check.
 * - **A licence past its days without our server** (`overdue`) locks only once its check has said
 *   that the TV has no internet: the cached state shows no lock, none is kept for the next start,
 *   and a TV it locked stays locked through the next checks, until one says otherwise.
 * - **The running-time count** (`RunningClock`): read for each run, and kept every 5 minutes and
 *   when the app hides. The worker's clock floor grows by it, so a clock set back while the server
 *   is blocked still runs out a token.
 * - **One at a time:** a run never starts while another runs.
 * - **Never without the config** (step 96y): a run asked for before the config's policy is known
 *   ("Check now" just after a start) waits for it; run without one it answered `exempt`, and the
 *   lock lifted until the next run.
 * - **The lock at start** (step 72c): each answer keeps its lock reason in `localStorage`
 *   (`LICENCE_LOCKED_KEY`; removed when it isn't locked), so the next start knows a locked TV at
 *   its first paint, before the worker answers: `locked` reads the hint until the first answer.
 * - **A create** (step 73a): `checkNow({label})` makes the next run a create (the request's
 *   `household`): the household made and this TV seated, in place of the check. It waits for the
 *   run in progress, as any run; its answer sets `view` (the seats, and that a code is kept).
 *   `checkNow({label, code})` (step 73b1) makes it a join of the typed code's household.
 * - **A purchase or a voucher** (step 74a2): `checkNow({purchase})` makes the next run post the
 *   store's receipt for the kept household, `checkNow({voucher})` redeem a voucher, each in place of
 *   the check; their answers set `view` as a check's.
 * - **The TV's ID allowed later** (step 96y): `checkNow({allow: true})` makes the next run the
 *   device ID's check after "Not now", its request read with the ID (`request(true)`).
 * - **The TV's clock set** (step 72d): at the 5-minute tick and when the app shows, the TV's clock
 *   is compared with the running time (`performance.now`). A move of more than `LICENCE_JUMP_MS`
 *   either way since the last look (a clock set back or ahead, a sleep) runs the licence again:
 *   its answer brings a new `ahead`, so the countdown adds no days, and a run that came due while
 *   hidden still happens when the clock went back meanwhile (its due time is on the TV's clock).
 *
 * Main-bundle code: no `JSON.stringify`, `split` or newer built-ins.
 */

/** A run this long after the last one (ADR-016 §E: "every 12 h"). */
export const LICENCE_CHECK_MS = 12 * 60 * 60 * 1000;
/** The next try after a check that failed, or a worker that died. */
export const LICENCE_RETRY_MS = 30 * 60 * 1000;
/** How often the running-time count is kept while the app runs. */
export const LICENCE_COUNT_MS = 5 * 60 * 1000;
/** A move of the TV's clock against the running time larger than this is a jump (step 72d): the licence runs again. */
export const LICENCE_JUMP_MS = 60 * 1000;
/** The shortest wait for a change that is due already. */
const MIN_WAIT_MS = 1000;
/** `localStorage`'s key for the running-time count (whole ms). */
export const LICENCE_COUNTED_KEY = 'lablo.licence.counted';
/** `localStorage`'s key for the last answer's lock reason (step 72c): absent when it wasn't locked. */
export const LICENCE_LOCKED_KEY = 'lablo.licence.locked';

/** What main shows: the worker's state without its clock. */
export interface LicenceView {
  readonly state: LicenceViewState;
  /** A trial's end, or a pass's (`null` for lifetime and the other states). */
  readonly ends: number | null;
  /** Why `locked` (`null` otherwise). */
  readonly reason: LicenceLockReason | null;
  /** The TVs in the household. */
  readonly seats: number;
  /** A Lablo code is kept (step 73a; the code itself stays in the licence worker). */
  readonly household: boolean;
  /**
   * How far the worker's trusted time was ahead of this TV's clock at the answer (ms; a few ms
   * behind counts too): step 72b's countdown counts the time left on the TV's clock plus this, so
   * a clock set back adds no days.
   */
  readonly ahead: number;
  /** The licence that covers this TV while `licensed` (RELAY step 90b3): a One, a Home or a pass; absent otherwise. */
  readonly kind?: LicenceStatus['kind'];
  /** What the TV's Lablo code holds, whether or not it covers this TV (step 90b3); absent: nothing known. */
  readonly code?: LicenceStatus['code'];
  /** The TV ID support asks for (`tvIdLabel`, step 94c4); absent before the TV has its keys. */
  readonly tvId?: string;
  /** "Allow this TV's ID" would start its trial (step 96y: `LicenceResult.canAllow`); absent: it wouldn't. */
  readonly canAllow?: boolean;
  /** A licence past its days without our server (`LicenceStatus.overdue`): locked, the TV has no internet. */
  readonly overdue?: boolean;
  /** Why a `blocked` TV is blocked (`LicenceStatus.why`, legal Task 13); absent: not said. */
  readonly why?: LicenceStatus['why'];
  /** Locked `over` with this install's own trial still running: the trial went before (`LicenceStatus.before`, terms 12.5). */
  readonly before?: true;
  /** A licence from a stopped code ends then (`LicenceStatus.notice`, terms 9.3): the Licence page says so, and opens by itself once a day. */
  readonly notice?: LicenceStatus['notice'];
  /** What the last check reached (`LicenceResult.reach`); absent: not said. */
  readonly reach?: ServerReach;
  /** The money back (`LicenceResult.refund`); absent: nothing to ask for. */
  readonly refund?: LicenceResult['refund'];
  /** The buyer's copy of the contract (`LicenceResult.receipt`): the Licence page shows its QR. */
  readonly receipt?: string;
}

/** An answer as main shows it at `at` (the TV's clock): its state, and its trusted time as `ahead`. */
export function licenceViewOf(result: LicenceResult, at: number): LicenceView {
  const s = result.status;
  return { state: s.state, ends: s.ends, reason: s.reason, seats: s.seats, household: result.household, ahead: s.now - at, kind: s.kind, code: s.code, tvId: result.tvId, canAllow: result.canAllow, overdue: s.overdue, why: s.why, before: s.before, notice: s.notice, reach: result.reach, refund: result.refund, receipt: result.receipt };
}

/**
 * How many of the code's Ones cover other TVs when `view` is a TV in its trial or locked on a code
 * that holds Ones and no Home (decision 20, RELAY step 90b3); 0 otherwise (no view, this TV
 * licensed or exempt, or a code holding a Home, a pass or nothing).
 */
export function onesElsewhere(view: LicenceView | null): number {
  if (view === null || (view.state !== 'trial' && view.state !== 'locked')) return 0;
  const code = view.code;
  return code !== undefined && code.kind === 'one' ? code.ones : 0;
}

/**
 * The `usedFrom` a play at `at` (the TV's clock) goes against: `view`'s licence may be paid back
 * only while it wasn't used, and a play counts from then on; `null`: a play changes nothing.
 */
export function usesLicence(view: LicenceView | null, at: number): number | null {
  const refund = view === null ? undefined : view.refund;
  return refund !== undefined && refund.state === 'open' && refund.usedFrom !== undefined && at + view!.ahead >= refund.usedFrom ? refund.usedFrom : null;
}

/** The storage the lock's hint is kept in (`localStorage`; tests pass a fake). */
export type HintStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The lock reason the last start kept (`null`: none, one that isn't a reason, or storage that throws). */
export function readLockHint(storage: HintStorage | null): LicenceLockReason | null {
  try {
    const text = storage === null ? null : storage.getItem(LICENCE_LOCKED_KEY);
    return text === 'over' || text === 'unchecked' || text === 'no-trial' || text === 'blocked' ? text : null;
  } catch {
    return null;
  }
}

/** Keeps `reason` for the next start, or removes it (best effort). */
function keepLockHint(storage: HintStorage | null, reason: LicenceLockReason | null): void {
  try {
    if (storage === null) return;
    if (reason === null) storage.removeItem(LICENCE_LOCKED_KEY);
    else storage.setItem(LICENCE_LOCKED_KEY, reason);
  } catch {
    // The next start waits for the worker's answer instead.
  }
}

/** Why the TV is locked: the view's reason once there is a view (`over` when it gives none), else the hint's; `null`: not locked. */
export function lockReasonOf(view: LicenceView | null, hint: LicenceLockReason | null): LicenceLockReason | null {
  if (view === null) return hint;
  return view.state === 'locked' ? (view.reason ?? 'over') : null;
}

/** What the schedule needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface LicenceEngine {
  checkLicence(request: LicenceRunRequest, onCached?: (result: LicenceResult) => void): Promise<LicenceResult>;
  /** Keeps that the licence whose `refund` names `usedFrom` was used. */
  licenceUsed(usedFrom: number): Promise<void>;
}

/** The app's running time, counted across starts. */
export interface RunningClock {
  /** The running time this install has counted, in ms. */
  counted(): number;
  /** Keeps the count for the next start (best effort). */
  keep(): void;
}

/** The storage the count is kept in (`localStorage`; tests pass a fake). */
export type CountStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The running time: the count kept in `storage` (none, or one that isn't a count: 0) plus the time
 * since this start by `perfNow` (`performance.now`). Storage that throws counts as none.
 */
export function runningClock(storage: CountStorage | null, perfNow: () => number): RunningClock {
  let base = 0;
  try {
    const text = storage === null ? null : storage.getItem(LICENCE_COUNTED_KEY);
    const kept = text === null || text === '' ? 0 : +text;
    if (isFinite(kept) && kept > 0) base = kept;
  } catch {
    // Counted from 0: the worker's floor then grows from the next count it sees.
  }
  const started = perfNow();
  const counted = (): number => {
    const ran = perfNow() - started;
    return ran > 0 ? base + ran : base;
  };
  return {
    counted,
    keep() {
      try {
        if (storage !== null) storage.setItem(LICENCE_COUNTED_KEY, '' + Math.floor(counted()));
      } catch {
        // Kept at the next try.
      }
    },
  };
}

/**
 * The run's request but the policy, the count and what was asked: the build's, the device ID after
 * "Allow", and `declined` after "Not now" (step 78x1b).
 */
export type LicenceBuildRequest = Omit<LicenceRunRequest, 'policy' | 'counted' | 'contact' | 'quiet' | 'household' | 'purchase' | 'voucher' | 'allow' | 'refund'>;

/** A create (step 73a): this TV's label in the household; with a typed `code`, a join (step 73b1); `fresh`: a new code in the kept one's place. */
export interface LicenceCreate {
  readonly label: string;
  readonly fresh?: true;
  /** A Lablo code exactly as a TV makes it (`readBackupCode` reads the typed text). */
  readonly code?: string;
}

/** A purchase (step 74a2): what the store sold, posted for the kept household. */
export interface LicenceBuy {
  readonly purchase: LicencePurchase;
}

/** A voucher (step 74a2): 12 Crockford characters, upper case. */
export interface LicenceRedeem {
  readonly voucher: string;
}

/** The TV's ID allowed after "Not now" (step 96y). */
export interface LicenceAllow {
  readonly allow: true;
}

/** The money asked back for a licence this TV bought. */
export interface LicenceRefund {
  readonly refund: true;
}

/** What a run asked for does in place of the check. */
export type LicenceAsk = LicenceCreate | LicenceBuy | LicenceRedeem | LicenceAllow | LicenceRefund;

export interface LicenceScheduleOptions {
  readonly engine: LicenceEngine;
  /** The next run's request, read afresh for each run (the profile's consent decides the device ID; `allow`: with it, whatever the profile says). */
  readonly request: (allow: boolean) => Promise<LicenceBuildRequest>;
  /** The config's licence policy for this TV: `undefined` until the config's cached copy is read, `null` with none. */
  readonly policy: ReadonlySignal<PolicyLicence | null | undefined>;
  /**
   * The config schedule's last answer (step 98b2): a `fresh` one is contact with our server, which
   * the next run says (`LicenceRunRequest.contact`). Absent: none is told.
   */
  readonly config?: ReadonlySignal<ConfigResult | null>;
  /** Runs `run` once the next frame has painted (default: an animation frame, then a task). */
  readonly afterPaint?: (run: () => void) => void;
  /** Subscribes to the app's visibility (`Platform.onLifecycle`). */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  readonly now?: () => number;
  /** The running time in ms, which a clock set doesn't move (default `performance.now`): the clock's jumps are seen against it. */
  readonly perfNow?: () => number;
  readonly timers?: SchedulerTimers;
  /** The running-time count (default: `performance.now`, kept in `localStorage`). */
  readonly running?: RunningClock;
  /** Where the lock's hint is kept (default: `localStorage`; `null`: nowhere). */
  readonly hint?: HintStorage | null;
}

export interface LicenceSchedule {
  /** The state to show, `null` before the first answer (the cached one counts). */
  readonly view: ReadonlySignal<LicenceView | null>;
  /** The last answer, `null` before the first. */
  readonly last: ReadonlySignal<LicenceResult | null>;
  /** Why the TV is locked (`null`: it isn't): the view's, or before the first answer the last start's hint (step 72c). */
  readonly locked: ReadonlySignal<LicenceLockReason | null>;
  /** The Buy screen offers the website's QR (step 78w4b1): the config's `licence.web` for this TV; false before the config is read or without a policy. */
  readonly web: ReadonlySignal<boolean>;
  /** The first run after the next paint, then the schedule. Only the first call counts. */
  start(): void;
  /**
   * A run now, or right after the one in progress, resolving with its answer (`null`: its worker
   * died, before `start()`, or once disposed). With a create (step 73a), that run makes the
   * household and seats this TV in it, in place of the check; with a purchase or a voucher (step
   * 74a2), it posts that instead; with an allow (step 96y) it checks as the TV's device ID.
   */
  checkNow(ask?: LicenceAsk): Promise<LicenceResult | null>;
  /** Something plays now: a licence that is paid back only while it isn't used is used (`usesLicence`), and its money back is offered no more. */
  played(): void;
  /** No licence worker is running (none is in the database). */
  idle(): boolean;
  /** Stops the schedule (a run in progress finishes, its answer is dropped). */
  dispose(): void;
}

const defaultTimers: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** A policy as a text that differs when any field the worker reads does (`null`: none; `undefined`: not known); `web` is main's alone. */
function policyKey(policy: PolicyLicence | null | undefined): string {
  if (policy === undefined) return '?';
  if (policy === null) return '-';
  let key = (policy.neverOnline === true ? '!' : '') + policy.lockFrom + '|' + policy.trialDays + '|' + policy.graceDays;
  for (let i = 0; i < policy.tokenKeys.length; i++) key += '|' + policy.tokenKeys[i];
  return key;
}

/**
 * The licence policy main gives the schedule (`policy`), from the config schedule's last answer
 * (step 72a; step 78x2, decision 11). `undefined` before the config's cached copy is read.
 *
 * With `neverOnline` (store builds once there is a production API, `__NEVER_ONLINE_LOCK__`; the
 * desktop's `?never-online=1`), a TV that has never had a verified config (`none`) waits for this
 * start's fetch (`undefined`, so no run first goes without a policy), and when that fails too gets
 * `neverOnlinePolicy()`: 42 days from its first start, then the lock (`unchecked`). Any verified
 * doc, fresh or cached, gives its own policy: a rule that keeps the lock off, or no `licence`
 * block, stays `exempt` (Omar's switch-off, decision 3). Without `neverOnline` (dev and test runs,
 * and store builds until step 34 gives the production API), `none` stays `null`: `exempt`.
 */
export function licencePolicyOf(last: ConfigResult | null, neverOnline: boolean): PolicyLicence | null | undefined {
  if (last === null) return undefined;
  if (!neverOnline || last.status !== 'none') return last.policy.licence;
  return last.failure === null ? undefined : neverOnlinePolicy();
}

/**
 * The weeks of the free trial that a "Not now" to the TV's ID costs (step 96y, S5), for the trial's
 * question (./trial-question.ts): the policy's trial where a rule locks this TV, the never-online default before any config
 * is read, 0 for a trial of less than a week (said without a number); `null`: no lock, no trial.
 */
export function trialWeeksAtStake(policy: PolicyLicence | null | undefined): number | null {
  if (policy === null || (policy !== undefined && policy.lockFrom === null)) return null;
  return Math.floor((policy ?? neverOnlinePolicy()).trialDays / 7);
}

/** `localStorage`, or none where reading it throws. */
export function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function defaultRunning(): RunningClock {
  return runningClock(localStore(), () => performance.now());
}

export function createLicenceSchedule(options: LicenceScheduleOptions): LicenceSchedule {
  const { engine } = options;
  const now = options.now ?? (() => Date.now());
  const perfNow = options.perfNow ?? (() => performance.now());
  const timers = options.timers ?? defaultTimers;
  const running = options.running ?? defaultRunning();
  const hints = options.hint === undefined ? localStore() : options.hint;
  const hint = readLockHint(hints);
  const last = signal<LicenceResult | null>(null);
  const view = signal<LicenceView | null>(null);
  const locked = computed(() => lockReasonOf(view.value, hint));
  const web = computed(() => {
    const policy = options.policy.value;
    return policy !== null && policy !== undefined && policy.web === true;
  });
  let timer: unknown = null;
  let countTimer: unknown = null;
  /** When the next run is due on the TV's clock (none before the first run). */
  let dueAt = Infinity;
  let started = false;
  let painted = false;
  /** The first run has started (later policy changes run again). */
  let ran = false;
  let busy = false;
  /** A run was asked for during a run (a policy change), or before the policy was known. */
  let again = false;
  let hidden = false;
  let disposed = false;
  let ranWith = '?';
  /** The TV's clock less the running time at the last look: a change of more than `LICENCE_JUMP_MS` is a jump. */
  let skew = now() - perfNow();
  const unsubscribers: (() => void)[] = [];
  /** The last config answer looked at, and the `fresh` one no run has told the worker of yet (step 98b2). */
  let looked: ConfigResult | null = null;
  let reached: ConfigResult | null = null;
  /** `checkNow` calls waiting for the next run's answer. */
  let waiters: ((result: LicenceResult | null) => void)[] = [];
  /** What the next run was asked for (a create, step 73a; a purchase or a voucher, step 74a2), `null`: a check. */
  let asked: LicenceAsk | null = null;

  const apply = (result: LicenceResult): void => {
    if (disposed) return;
    view.value = licenceViewOf(result, now());
    last.value = result;
    // (The next start asks again before it locks a licence past its days.)
    keepLockHint(hints, result.status.overdue === true ? null : lockReasonOf(view.peek(), null));
  };

  /** The cached state, shown at once; a licence past its days that is locked stays so until the check's answer. */
  const applyCached = (result: LicenceResult): void => {
    const shown = view.peek();
    if (result.status.overdue !== true || shown === null || shown.state !== 'locked') apply(result);
  };

  const schedule = (ms: number): void => {
    if (timer !== null) timers.clear(timer);
    dueAt = now() + ms;
    timer = timers.set(() => {
      timer = null;
      // Hidden: the next `visible` runs it.
      if (!hidden) void run();
    }, ms);
  };

  /** Whether the TV's clock jumped since the last look (and looks again from now). */
  const jumped = (): boolean => {
    const next = now() - perfNow();
    const moved = next - skew;
    skew = next;
    return moved > LICENCE_JUMP_MS || moved < -LICENCE_JUMP_MS;
  };

  const keepCount = (): void => {
    running.keep();
    countTimer = timers.set(keepCount, LICENCE_COUNT_MS);
    // (Before the first run, its own start comes after the paint.)
    if (jumped() && ran) void run();
  };

  /** Looks at the config's last answer: a `fresh` one is contact the next run tells. */
  const look = (): void => {
    const answer = options.config === undefined ? null : options.config.peek();
    if (answer === looked) return;
    looked = answer;
    if (answer !== null && answer.status === 'fresh') reached = answer;
  };

  /** A contact not told yet may lift this lock (step 98b2): the TV is locked for want of one, and no rule locks it or it has a licence. */
  const contactFrees = (): boolean => {
    const policy = options.policy.peek();
    const shown = view.peek();
    return reached !== null && policy !== null && policy !== undefined && shown !== null && shown.reason === 'unchecked' && (policy.lockFrom === null || shown.overdue === true);
  };

  async function run(): Promise<void> {
    if (disposed) return;
    // Without the config's policy a run answers `exempt`, which lifts the lock: one asked for waits
    // for it (step 96y: a press just after a start), and `maybeRun` makes it.
    if (busy || options.policy.peek() === undefined) {
      again = true;
      return;
    }
    busy = true;
    again = false;
    ran = true;
    // This run's answer sets `ahead` against the clock as it is now.
    jumped();
    const answered = waiters;
    waiters = [];
    const ask = asked;
    asked = null;
    const policy = options.policy.peek();
    ranWith = policyKey(policy);
    const telling = reached;
    let next = LICENCE_RETRY_MS;
    let answer: LicenceResult | null = null;
    try {
      const build = await options.request(ask !== null && 'allow' in ask);
      const request: LicenceRunRequest = {
        base: build.base,
        platform: build.platform,
        appVersion: build.appVersion,
        appId: build.appId,
        secret: build.secret,
        policy: policy === undefined ? null : policy,
        counted: running.counted(),
      };
      if (telling !== null) request.contact = true;
      if (ask === null && answered.length === 0) request.quiet = true;
      // "Not now" to the TV's ID (step 78x1b): no free trial, if the worker chooses its key now.
      if (build.declined === true) request.declined = true;
      // The TV's store country (step 94c4): the check sends it.
      if (typeof build.storeCountry === 'string') request.storeCountry = build.storeCountry;
      if (ask !== null) {
        if ('purchase' in ask) request.purchase = ask.purchase;
        else if ('voucher' in ask) request.voucher = ask.voucher;
        else if ('allow' in ask) request.allow = true;
        else if ('refund' in ask) request.refund = true;
        else if (ask.fresh === true) request.household = { label: ask.label, fresh: true };
        else request.household = ask.code === undefined ? { label: ask.label } : { label: ask.label, code: ask.code };
      }
      running.keep();
      const result = await engine.checkLicence(request, applyCached);
      apply(result);
      answer = result;
      // (A config that came during the run is the next one's to tell.)
      if (reached === telling) reached = null;
      next = result.failure === null ? LICENCE_CHECK_MS : LICENCE_RETRY_MS;
      const changesAt = result.status.changesAt;
      if (changesAt !== null) {
        const wait = changesAt - result.status.now;
        if (wait < next) next = wait > MIN_WAIT_MS ? wait : MIN_WAIT_MS;
      }
    } catch (error) {
      // The worker died (or the request couldn't be made): the state shown stays.
      console.warn('The licence run failed', error);
    } finally {
      busy = false;
    }
    for (const settle of answered) settle(disposed ? null : answer);
    if (disposed) return;
    schedule(next);
    // A policy change, a `checkNow` or a config that frees the TV came during the run: the next one now.
    if (again || waiters.length > 0 || (answer !== null && contactFrees())) void run();
  }

  /** Runs once the start has painted and the policy is known, the first time; later, when the policy changed or a config came that frees the TV. */
  const maybeRun = (): void => {
    look();
    if (disposed || !painted || options.policy.peek() === undefined) return;
    if (!ran || again || policyKey(options.policy.peek()) !== ranWith || (!busy && contactFrees())) void run();
  };

  return {
    view,
    last,
    locked,
    web,
    start() {
      if (started || disposed) return;
      started = true;
      if (options.lifecycle) {
        unsubscribers.push(
          options.lifecycle((event) => {
            if (event === 'hidden') {
              hidden = true;
              running.keep();
              return;
            }
            hidden = false;
            // run() waits for one in progress; its end schedules the next. A jump runs too: the due
            // time is on the TV's clock, so one set back while hidden would otherwise never come.
            const moved = jumped();
            if (ran && (moved || now() >= dueAt)) void run();
          }),
        );
      }
      countTimer = timers.set(keepCount, LICENCE_COUNT_MS);
      (options.afterPaint ?? afterPaint)(() => {
        painted = true;
        maybeRun();
      });
      unsubscribers.push(options.policy.subscribe(() => maybeRun()));
      if (options.config !== undefined) unsubscribers.push(options.config.subscribe(() => maybeRun()));
    },
    checkNow(ask?: LicenceAsk) {
      if (!started || disposed) return Promise.resolve(null);
      return new Promise<LicenceResult | null>((resolve) => {
        if (ask !== undefined) asked = ask;
        waiters.push(resolve);
        void run();
      });
    },
    played() {
      const shown = view.peek();
      const usedFrom = usesLicence(shown, now());
      if (usedFrom === null) return;
      view.value = { ...shown!, refund: undefined };
      engine.licenceUsed(usedFrom).catch((error: unknown) => console.warn('The first use of the licence was not kept', error));
    },
    idle() {
      return !busy;
    },
    dispose() {
      disposed = true;
      if (timer !== null) timers.clear(timer);
      if (countTimer !== null) timers.clear(countTimer);
      timer = null;
      countTimer = null;
      for (const unsubscribe of unsubscribers.splice(0)) unsubscribe();
      for (const settle of waiters.splice(0)) settle(null);
    },
  };
}
