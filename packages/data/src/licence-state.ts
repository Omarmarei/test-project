/**
 * The licence's state on the TV (ADR-016 §E, RELAY step 72a): pure, from the cached token, the
 * config's policy for this TV and the TV's trusted clock. The licence worker works it out at each
 * run and posts it to main, which shows it (72b's countdown, 72c's lock).
 *
 * - **No licence policy** (no config yet, or a config with no `licence` block): `exempt`. Without
 *   the config's `tokenKeys` no token can be verified, and no rule locks.
 * - **A token** (verified, this TV's) decides until its `expiresAt` plus `graceDays`: a trial past
 *   its end and a pass past its `until` are `locked` (`over`); `locked` and `exempt` are the
 *   server's. Past that hold, the TV's own rule decides: `locked` (`unchecked`) where it locks,
 *   else `exempt` for a while (below), except after a `licensed` token (next), and after a `trial`
 *   or `locked` token, which stays
 *   `locked` (`unchecked`) (step 78x3): the server matched the country the trial began in, the
 *   config the one it came through, so a config fetched through another country (a VPN) can't end
 *   the lock offline.
 * - **A licence** (a `licensed` token) holds at least `LICENCE_OFFLINE_DAYS` (60) after the last
 *   answer or config from our server, whatever the rule says. After that it is `overdue`: `locked`
 *   (`unchecked`) only while the run's `reach` says this TV has no internet. Our server down, or a
 *   reach not worked out yet, locks nobody who has a licence.
 * - **An `exempt` token where a rule now locks** holds the `LICENCE_QUIET_DAYS` (30) such a TV may
 *   go without a check, and the grace: the check that the new rule brings comes before any lock.
 * - **No token yet:** the TV's own rule. Where it locks, the trial counts from the TV's own first
 *   start (or a later lock-on day), then `locked` (`unchecked`). A TV with no trial (step 78x1a,
 *   `trial: false`) has 0 days: `locked` from that start, as the server answers it.
 * - **Where no rule locks it and no token holds** (step 98b2; Omar, 2026-12-16: the most without
 *   our server is the trial's days): `exempt` until the policy's `trialDays` after the last contact
 *   with it, then `locked` (`unchecked`) until the next. The contact is the later of the kept
 *   token's `serverNow` (the first start before any) and the last config fetched from it
 *   (`lastContact`): while the licence service is down, a config that turns the lock off still
 *   frees the TV. The same for a TV with no trial.
 * - **A TV with no trial** (step 78x1b) reads `no-trial` where the server's `locked` token or its
 *   own count locks it. A trial's or a pass's end (`over`) and a token past its hold (`unchecked`)
 *   read as for any TV.
 * - **A blocked TV** (RELAY step 94c4): the server's `locked` token with `blocked` reads `blocked`,
 *   while the token holds and past its hold too, under any licence policy: only a later check ends it.
 * - **A TV that never had a verified config** (step 78x2): main gives `neverOnlinePolicy()`, so it
 *   counts 42 days from its first start, then `locked` (`unchecked`), even with no trial: no rule
 *   reached it.
 * - **`changesAt`** is when the state changes by itself (a trial's or a pass's end, the token's
 *   hold), so the app runs the worker again then.
 *
 * **The clock:** the later of the TV's clock and a floor that never takes the TV's own clock: the
 * largest `serverNow` seen, plus the app's running time counted since (main counts it). A clock
 * set back never goes before the floor, and a clock set wrong forward doesn't stay. Before any
 * `serverNow` the floor is the first start plus the running time (step 98b1).
 *
 * **The first start** (step 98b1) is the earliest day the TV's clock was right (`firstStart`): it
 * moves back to a clock that reads earlier, so a TV first started with its clock ahead counts from
 * the day the clock is set right. A clock that isn't set yet (before `LICENCE_EPOCH_MS`) moves it
 * nowhere, and a first start kept from one is the first day a set clock reads.
 *
 * TV code (a worker bundle): no `split`, array destructuring or object spread.
 */
import type { BlockReason, CodeLicence, Licence, LicenceTokenDoc } from '@lablo/protocol/licence';
import { LICENCE_OFFLINE_DAYS, LICENCE_QUIET_DAYS, RULE_DAY_MS, trialEndsAt } from '@lablo/protocol/rules';
import type { PolicyLicence } from './config-policy';

/** What the app shows: the trial, a licence, the lock, or no lock for this TV. */
export type LicenceViewState = 'trial' | 'licensed' | 'locked' | 'exempt';

/**
 * Why a TV is locked: the trial or the pass is over (or the server says so), no check answered for
 * too long, a TV with no free trial (step 78x1b: "Not now" to its ID) is locked by the server or
 * its own count, or the server blocked it (step 94c4: the panel's block or freeze).
 */
export type LicenceLockReason = 'over' | 'unchecked' | 'no-trial' | 'blocked';

/**
 * What a failed licence check says of the TV's connection (./server-reach.ts): not known yet; our
 * server answered; this TV has no internet; or the internet works and our server doesn't.
 */
export type ServerReach = 'checking' | 'answered' | 'no-internet' | 'us-down';

export interface LicenceStatus {
  state: LicenceViewState;
  /** A trial's end, or a pass voucher's (`null` for a One, a Home and the other states). */
  ends: number | null;
  /** Why `locked`; `null` otherwise. */
  reason: LicenceLockReason | null;
  /** The TVs in the household, from the token (0 without one). */
  seats: number;
  /** The trusted time the state is for. */
  now: number;
  /** When the state changes by itself (trusted time), `null` when only a check changes it. */
  changesAt: number | null;
  /**
   * The licence that covers this TV while it is `licensed` (decision 20, RELAY step 90b3): a One, a
   * Home (an upgrade's included) or a pass. Absent in the other states.
   */
  kind?: LicenceHeld;
  /**
   * What the TV's Lablo code holds (the token's `codeLicence`), whether or not it covers this TV,
   * while the token holds: a TV in its trial or locked on a code with a One learns that the One
   * covers another TV. Absent with no token, past its hold, or a code that holds nothing.
   */
  code?: CodeLicence;
  /** A licence past its days without our server: `LicenceStatusInput.reach` decides whether it locks. Absent otherwise. */
  overdue?: true;
  /** Why a `blocked` TV is blocked (legal Task 13: the token's `why`); absent when the token gives none. */
  why?: BlockReason;
  /**
   * A TV our server locks `over` while this install's own trial would still run (terms 12.5, legal
   * Task 13): its free trial went before, perhaps with an earlier owner. Absent otherwise.
   */
  before?: true;
  /**
   * A notice the TV shows once a day until its date (legal Task 13): `stopping`, this licence came
   * from a code the panel stopped and ends then (terms 9.3; the token's `stopping`); `warn`, the
   * panel warned this TV or its household, with the reason, to put things right by then (terms
   * 20.3; the token's `warn`). A stop comes first. Absent otherwise, and on a blocked TV.
   */
  notice?: LicenceNotice;
}

/** A notice on the licence (`LicenceStatus.notice`). */
export type LicenceNotice = { readonly kind: 'stopping'; readonly until: number } | { readonly kind: 'warn'; readonly why: BlockReason; readonly until: number };

/** The kinds of licence that cover a TV (protocol's token `licence`). */
export type LicenceHeld = Licence['kind'];

export interface LicenceStatusInput {
  policy: PolicyLicence | null;
  /** The cached or fresh token, verified against the policy's keys and this TV's `tvIdHash`. */
  token: LicenceTokenDoc | null;
  /** The TV's first start (`firstStart`). */
  first: number;
  /** When a config last came from our server (`lastContact`, step 98b2); `null` or absent: none known. */
  contact?: number | null;
  /** The trusted time. */
  now: number;
  /**
   * `false`: no free trial (step 78x1a, a TV that said "Not now" to its ID). With no token, where
   * its rule locks, its trial lasts 0 days: locked from its first start, or from a later lock-on
   * day. Absent: a trial.
   */
  trial?: boolean;
  /** What the last check reached, for a licence past its days without our server. Absent: `checking`. */
  reach?: ServerReach | undefined;
}

/**
 * 1 December 2026, the month Lablo's licences began: no right clock reads an earlier day. A TV's
 * clock before it isn't set yet, and a kept floor below it holds running time alone, as no server
 * has answered.
 */
export const LICENCE_EPOCH_MS = 1_796_083_200_000;

/** What `kv` keeps of the clock: the floor, and main's running-time count when it was set. */
export interface LicenceClock {
  floor: number;
  counted: number;
}

function status(state: LicenceViewState, ends: number | null, reason: LicenceLockReason | null, seats: number, now: number, changesAt: number | null): LicenceStatus {
  return { state, ends, reason, seats, now, changesAt };
}

/**
 * `found` with the token's warning (terms 20.3, legal Task 13) as its notice while it runs, unless
 * it has one already (a stop) or is blocked; the state changes again at its date.
 */
function withWarn(found: LicenceStatus, token: LicenceTokenDoc): LicenceStatus {
  const warn = token.warn;
  if (warn === undefined || found.now >= warn.until || found.notice !== undefined || found.reason === 'blocked') return found;
  found.notice = { kind: 'warn', why: warn.why, until: warn.until };
  found.changesAt = earlier(warn.until, found.changesAt);
  return found;
}

/** `found` with a blocked token's reason (`why`, legal Task 13) when it has one. */
function withWhy(found: LicenceStatus, token: LicenceTokenDoc): LicenceStatus {
  if (token.state === 'locked' && token.blocked === true && token.why !== undefined) found.why = token.why;
  return found;
}

/** The earlier of `a` and `b` (`b` may be `null`: none). */
function earlier(a: number, b: number | null): number {
  return b !== null && b < a ? b : a;
}

/** The later of `a` and `b` (`b` may be `null` or absent: none). */
function later(a: number, b: number | null | undefined): number {
  return typeof b === 'number' && b > a ? b : a;
}

/** `found` with the code's holding (`code`, step 90b3) when there is one. */
function withCode(found: LicenceStatus, code: CodeLicence | undefined): LicenceStatus {
  if (code !== undefined) found.code = code;
  return found;
}

/** The state from a token that still holds (`now` before `holds`; `null`: a licence past its days, which a check alone changes); `refused`: a `locked` token's reason. */
function fromToken(token: LicenceTokenDoc, now: number, holds: number | null, refused: LicenceLockReason): LicenceStatus {
  const seats = token.seats;
  const code = token.codeLicence;
  if (token.state === 'trial') {
    if (now >= token.trialEnds) return withCode(status('locked', null, 'over', seats, now, holds), code);
    return withCode(status('trial', token.trialEnds, null, seats, now, earlier(token.trialEnds, holds)), code);
  }
  if (token.state === 'licensed') {
    const licence = token.licence;
    const stopping = token.stopping;
    let found: LicenceStatus;
    // Only a pass ends (decision 20: a One and a Home are paid once), and a licence from a stopped code (terms 9.3).
    if (stopping !== undefined && now >= stopping) return withCode(status('locked', null, 'over', seats, now, holds), code);
    if (licence.kind !== 'pass') found = status('licensed', null, null, seats, now, holds);
    else if (now >= licence.until) return withCode(status('locked', null, 'over', seats, now, holds), code);
    else found = status('licensed', licence.until, null, seats, now, earlier(licence.until, holds));
    found.kind = licence.kind;
    if (stopping !== undefined) {
      found.notice = { kind: 'stopping', until: stopping };
      found.changesAt = earlier(stopping, found.changesAt);
    }
    return withCode(found, code);
  }
  if (token.state === 'locked') return withWhy(withCode(status('locked', null, token.blocked === true ? 'blocked' : refused, seats, now, holds), code), token);
  return withCode(status('exempt', null, null, seats, now, holds), code);
}

/** When a token stops deciding; see the module's comment. */
function holdOf(token: LicenceTokenDoc, policy: PolicyLicence, contact: number | null | undefined): number {
  const holds = token.expiresAt + policy.graceDays * RULE_DAY_MS;
  if (token.state === 'licensed') return later(holds, later(token.serverNow, contact) + LICENCE_OFFLINE_DAYS * RULE_DAY_MS);
  if (token.state === 'exempt' && policy.lockFrom !== null) return later(holds, token.serverNow + (LICENCE_QUIET_DAYS + policy.graceDays) * RULE_DAY_MS);
  return holds;
}

/** A licence past its days without our server: locked only where the TV has no internet. */
function overdue(token: LicenceTokenDoc, now: number, reach: ServerReach | undefined): LicenceStatus {
  let found = fromToken(token, now, null, 'over');
  if (found.state !== 'licensed') return found;
  if (reach === 'no-internet') found = status('locked', null, 'unchecked', token.seats, now, null);
  found.overdue = true;
  return found;
}

/** Where no rule locks the TV (step 98b2): `exempt` for the trial's days after the last contact, `answered` or a later `contact`, then `locked`. */
function notLocking(answered: number, contact: number | null | undefined, policy: PolicyLicence, seats: number, now: number): LicenceStatus {
  const until = later(answered, contact) + policy.trialDays * RULE_DAY_MS;
  return now < until ? status('exempt', null, null, seats, now, until) : status('locked', null, 'unchecked', seats, now, null);
}

/**
 * `found` marked `before` (terms 12.5) when the server's trial or lock ended it `over` while this
 * install's own trial days, from its first start, would still run by more than a day (the server
 * counts its trial from the first check, a little after the first start). A pass that ended is no trial.
 */
function withBefore(found: LicenceStatus, token: LicenceTokenDoc, first: number, policy: PolicyLicence): LicenceStatus {
  if (found.reason === 'over' && token.state !== 'licensed' && found.now - first < (policy.trialDays - 1) * RULE_DAY_MS) found.before = true;
  return found;
}

/** The licence's state for the app; see the module's comment. */
export function licenceStatus(input: LicenceStatusInput): LicenceStatus {
  const { policy, token, now } = input;
  if (policy === null) return status('exempt', null, null, 0, now, null);
  // A TV that never had a verified config counts the trial whatever it said (step 78x2).
  const noTrial = input.trial === false && policy.neverOnline !== true;
  if (token !== null) {
    const holds = holdOf(token, policy, input.contact);
    if (now < holds) return withWarn(withBefore(fromToken(token, now, holds, noTrial ? 'no-trial' : 'over'), token, input.first, policy), token);
    if (token.state === 'licensed') return withWarn(overdue(token, now, input.reach), token);
    // The server's lock (a `trial` or `locked` token) outlives a config whose country has it off (step 78x3).
    if (policy.lockFrom === null && token.state !== 'trial' && token.state !== 'locked') return notLocking(token.serverNow, input.contact, policy, token.seats, now);
    return withWhy(status('locked', null, token.state === 'locked' && token.blocked === true ? 'blocked' : 'unchecked', token.seats, now, null), token);
  }
  if (policy.lockFrom === null) return notLocking(input.first, input.contact, policy, 0, now);
  const ends = trialEndsAt(input.first, policy.lockFrom, noTrial ? 0 : policy.trialDays);
  if (now >= ends) return status('locked', null, noTrial ? 'no-trial' : 'unchecked', 0, now, null);
  return status('trial', ends, null, 0, now, ends);
}

/**
 * The clock after a run: the floor grows by the running time `counted` since the kept clock (none
 * when the count went back: a wiped count starts again from there), then takes a fresh token's
 * `serverNow` when that is later.
 */
export function advanceClock(kept: LicenceClock | null, counted: number, serverNow: number | null): LicenceClock {
  let floor = kept === null ? 0 : kept.floor + (counted > kept.counted ? counted - kept.counted : 0);
  if (serverNow !== null && serverNow > floor) floor = serverNow;
  return { floor, counted };
}

/** The first start after a run that reads `tvNow` (`kept`: the one before it); see the module's comment. */
export function firstStart(kept: number, tvNow: number): number {
  return tvNow >= LICENCE_EPOCH_MS && (kept < LICENCE_EPOCH_MS || tvNow < kept) ? tvNow : kept;
}

/**
 * The last contact with our server but its licence answers (step 98b2), in the trusted time, after a
 * run at `now` (trusted) that reads `tvNow`: that run's time when a config has come since the run
 * before it (`reached`), else the `kept` one. One kept from a clock that was ahead moves back to
 * `now`, as the first start does; a clock that isn't set yet moves it nowhere.
 */
export function lastContact(kept: number | null, reached: boolean, now: number, tvNow: number): number | null {
  if (kept === null || kept <= now) return reached ? now : kept;
  return tvNow >= LICENCE_EPOCH_MS ? now : kept;
}

/**
 * The trusted time: the later of the TV's clock and the floor, which counts from the first start
 * before any server's time (`first` `null`: none yet, the TV's clock alone).
 */
export function trustedNow(clock: LicenceClock, first: number | null, tvNow: number): number {
  const floor = clock.floor >= LICENCE_EPOCH_MS ? clock.floor : first === null ? tvNow : first + clock.floor;
  return floor > tvNow ? floor : tvNow;
}

const isCount = (value: unknown): value is number => typeof value === 'number' && isFinite(value) && value >= 0;

/** A kept clock as read from `kv`, or `null` when it isn't one. */
export function readLicenceClock(record: unknown): LicenceClock | null {
  if (typeof record !== 'object' || record === null) return null;
  const { floor, counted } = record as Partial<LicenceClock>;
  return isCount(floor) && isCount(counted) ? { floor, counted } : null;
}
