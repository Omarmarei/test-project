import type { LicenceTokenDoc } from '@lablo/protocol/licence';
import { describe, expect, it } from 'vitest';
import type { PolicyLicence } from './config-policy';
import { neverOnlinePolicy } from './config-policy';
import { licenceStatus90185ec4 } from './fixtures/licence-status-90185ec4';
import type { LicenceStatus, ServerReach } from './licence-state';
import { LICENCE_OFFLINE_DAYS, LICENCE_QUIET_DAYS } from '@lablo/protocol/rules';
import { LICENCE_EPOCH_MS, advanceClock, firstStart, lastContact, licenceStatus, readLicenceClock, trustedNow } from './licence-state';

// RELAY step 72a (ADR-016 §E): the licence's state on the TV, and its clock.

const DAY = 86_400_000;
const HASH = 'H'.repeat(42) + 'A';
const ON: PolicyLicence = { lockFrom: 0, trialDays: 42, graceDays: 7, tokenKeys: ['k'], web: false };
const OFF: PolicyLicence = { ...ON, lockFrom: null };
/** The TV's first start: day 10. */
const FIRST = 10 * DAY;

const base = { v: 1 as const, tvIdHash: HASH, seats: 2, serverNow: 20 * DAY, expiresAt: 27 * DAY };
const trial = (trialEnds: number): LicenceTokenDoc => ({ ...base, state: 'trial', trialEnds });
/** A pass voucher's licence (decision 20: the pass is a voucher only). */
const pass = (until: number): LicenceTokenDoc => ({ ...base, state: 'licensed', licence: { kind: 'pass', until } });
const home: LicenceTokenDoc = { ...base, state: 'licensed', licence: { kind: 'home' } };
const locked: LicenceTokenDoc = { ...base, state: 'locked' };
const exempt: LicenceTokenDoc = { ...base, state: 'exempt' };
/** The token above holds until its expiry plus the 7 days' grace: day 34. */
const HOLDS = 34 * DAY;
/** A `licensed` token holds 60 days from the server's answer, on day 20: to day 80. */
const PAID_HOLDS = 80 * DAY;
/** An `exempt` token holds where a rule now locks: the 30 days between its checks and the grace, from day 20: to day 57. */
const FREE_HOLDS = 57 * DAY;
/** Where no rule locks: the trial's 42 days after the token's answer, on day 20 (step 98b2). */
const ALONE = 62 * DAY;

const at = (now: number, token: LicenceTokenDoc | null, policy: PolicyLicence | null = ON, first = FIRST): LicenceStatus => licenceStatus({ policy, token, first, now });
/** `more`: the licence's kind and the code's holding (step 90b3), absent unless given. */
const view = (state: LicenceStatus['state'], ends: number | null, reason: LicenceStatus['reason'], seats: number, now: number, changesAt: number | null, more: Pick<LicenceStatus, 'kind' | 'code' | 'overdue' | 'before'> = {}): LicenceStatus => ({
  state,
  ends,
  reason,
  seats,
  now,
  changesAt,
  ...more,
});

describe('licenceStatus', () => {
  it('is exempt with no licence policy (no config, or none in it), whatever the token says', () => {
    expect(at(21 * DAY, null, null)).toEqual(view('exempt', null, null, 0, 21 * DAY, null));
    expect(at(21 * DAY, locked, null)).toEqual(view('exempt', null, null, 0, 21 * DAY, null));
  });

  describe('before the first token: the TV counts the trial from its own first start', () => {
    it("where no rule locks this TV: exempt for the trial's days from the first start, then locked (it couldn't check) (step 98b2)", () => {
      expect(at(FIRST, null, OFF)).toEqual(view('exempt', null, null, 0, FIRST, 52 * DAY));
      expect(at(52 * DAY - 1, null, OFF)).toEqual(view('exempt', null, null, 0, 52 * DAY - 1, 52 * DAY));
      expect(at(52 * DAY, null, OFF)).toEqual(view('locked', null, 'unchecked', 0, 52 * DAY, null));
      expect(at(500 * DAY, null, OFF)).toEqual(view('locked', null, 'unchecked', 0, 500 * DAY, null));
      // The config's own trial days.
      expect(at(52 * DAY, null, { ...OFF, trialDays: 60 })).toEqual(view('exempt', null, null, 0, 52 * DAY, 70 * DAY));
    });

    it('is a trial of trialDays from the first start, changing at its end', () => {
      expect(at(11 * DAY, null)).toEqual(view('trial', 52 * DAY, null, 0, 11 * DAY, 52 * DAY));
      expect(at(52 * DAY - 1, null)).toEqual(view('trial', 52 * DAY, null, 0, 52 * DAY - 1, 52 * DAY));
    });

    it('counts from a late lock-on day instead of an earlier first start', () => {
      expect(at(31 * DAY, null, { ...ON, lockFrom: 30 * DAY })).toEqual(view('trial', 72 * DAY, null, 0, 31 * DAY, 72 * DAY));
      // A one-day trial from a lock-on day after the first start ends a day after that day.
      expect(at(31 * DAY, null, { ...ON, lockFrom: 30 * DAY, trialDays: 1 })).toEqual(view('locked', null, 'unchecked', 0, 31 * DAY, null));
    });

    it("is locked (it couldn't check) from the trial's end", () => {
      expect(at(52 * DAY, null)).toEqual(view('locked', null, 'unchecked', 0, 52 * DAY, null));
      expect(at(900 * DAY, null)).toEqual(view('locked', null, 'unchecked', 0, 900 * DAY, null));
    });
  });

  describe("a token decides until its expiry and the grace's days", () => {
    it('a trial: its end, and the change at the earlier of its end and the hold', () => {
      expect(at(21 * DAY, trial(50 * DAY))).toEqual(view('trial', 50 * DAY, null, 2, 21 * DAY, HOLDS));
      expect(at(21 * DAY, trial(31 * DAY))).toEqual(view('trial', 31 * DAY, null, 2, 21 * DAY, 31 * DAY));
    });

    it("a trial past its end is locked (it's over), until the hold ends", () => {
      // Day 31, 21 days after this install's first start: its trial went before (terms 12.5).
      expect(at(31 * DAY, trial(31 * DAY))).toEqual(view('locked', null, 'over', 2, 31 * DAY, HOLDS, { before: true }));
      expect(at(31 * DAY - 1, trial(31 * DAY))).toEqual(view('trial', 31 * DAY, null, 2, 31 * DAY - 1, 31 * DAY));
    });

    it('a Home: licensed with no end, changing when the hold ends', () => {
      expect(at(21 * DAY, home)).toEqual(view('licensed', null, null, 2, 21 * DAY, PAID_HOLDS, { kind: 'home' }));
    });

    it('a One and a Home (decision 20): licensed with no end, whatever the code holds; the kind and the holding said (step 90b3)', () => {
      for (const kind of ['one', 'home'] as const) {
        const token: LicenceTokenDoc = { ...base, state: 'licensed', licence: { kind }, codeLicence: { kind: 'one', ones: 1 } };
        expect(at(21 * DAY, token)).toEqual(view('licensed', null, null, 2, 21 * DAY, PAID_HOLDS, { kind, code: { kind: 'one', ones: 1 } }));
      }
    });

    it('a pass: licensed until its end, then locked (no kind once locked)', () => {
      expect(at(21 * DAY, pass(33 * DAY))).toEqual(view('licensed', 33 * DAY, null, 2, 21 * DAY, 33 * DAY, { kind: 'pass' }));
      expect(at(21 * DAY, pass(400 * DAY))).toEqual(view('licensed', 400 * DAY, null, 2, 21 * DAY, PAID_HOLDS, { kind: 'pass' }));
      expect(at(33 * DAY, pass(33 * DAY))).toEqual(view('locked', null, 'over', 2, 33 * DAY, PAID_HOLDS));
    });

    it('a licence from a stopped code (terms 9.3): licensed with its notice until the date the token says, then locked', () => {
      const stopping: LicenceTokenDoc = { ...home, stopping: 26 * DAY };
      expect(at(21 * DAY, stopping)).toEqual({ ...view('licensed', null, null, 2, 21 * DAY, 26 * DAY, { kind: 'home' }), notice: { kind: 'stopping', until: 26 * DAY } });
      // A pass that would end first keeps its own end; one that ends later, the stop's.
      const stoppedPass = (until: number): LicenceTokenDoc => ({ ...base, state: 'licensed', licence: { kind: 'pass', until }, stopping: 26 * DAY });
      expect(at(21 * DAY, stoppedPass(24 * DAY))).toMatchObject({ state: 'licensed', ends: 24 * DAY, changesAt: 24 * DAY, notice: { kind: 'stopping', until: 26 * DAY } });
      expect(at(21 * DAY, stoppedPass(400 * DAY))).toMatchObject({ state: 'licensed', changesAt: 26 * DAY });
      expect(at(26 * DAY, stopping)).toEqual(view('locked', null, 'over', 2, 26 * DAY, PAID_HOLDS));
      // Without the field (a token from before), no notice.
      expect(at(21 * DAY, home)).not.toHaveProperty('notice');
    });

    it('a warning (terms 20.3): the notice in any state until its date, changing then; a stop comes first, and a blocked TV gets none', () => {
      const warn = { why: 'misuse' as const, until: 25 * DAY };
      expect(at(21 * DAY, { ...home, warn })).toEqual({ ...view('licensed', null, null, 2, 21 * DAY, 25 * DAY, { kind: 'home' }), notice: { kind: 'warn', why: 'misuse', until: 25 * DAY } });
      expect(at(21 * DAY, { ...trial(50 * DAY), warn })).toMatchObject({ state: 'trial', changesAt: 25 * DAY, notice: { kind: 'warn', why: 'misuse', until: 25 * DAY } });
      expect(at(21 * DAY, { ...locked, warn })).toMatchObject({ state: 'locked', reason: 'over', notice: { kind: 'warn' } });
      expect(at(21 * DAY, { ...base, state: 'exempt', warn })).toMatchObject({ state: 'exempt', notice: { kind: 'warn' } });
      // An earlier change stays the earlier one.
      expect(at(21 * DAY, { ...trial(23 * DAY), warn })).toMatchObject({ changesAt: 23 * DAY });
      // From its date, none.
      expect(at(25 * DAY, { ...home, warn })).toEqual(view('licensed', null, null, 2, 25 * DAY, PAID_HOLDS, { kind: 'home' }));
      // A stop says the licence ends: it comes first.
      expect(at(21 * DAY, { ...home, stopping: 26 * DAY, warn })).toMatchObject({ notice: { kind: 'stopping', until: 26 * DAY } });
      expect(at(21 * DAY, { ...locked, blocked: true, warn })).not.toHaveProperty('notice');
      // A licence past its days without our server keeps it too.
      expect(at(PAID_HOLDS + DAY, { ...home, warn: { why: 'order', until: PAID_HOLDS + 2 * DAY } })).toMatchObject({ state: 'licensed', overdue: true, notice: { kind: 'warn', why: 'order' } });
    });

    it("the code's holding (step 90b3) in every state while the token holds, and none past the hold or with none", () => {
      const ones = { kind: 'one', ones: 2 } as const;
      expect(at(21 * DAY, { ...trial(50 * DAY), codeLicence: ones })).toEqual(view('trial', 50 * DAY, null, 2, 21 * DAY, HOLDS, { code: ones }));
      // Past the trial's end, before the server's lock: the code still holds its Ones.
      expect(at(31 * DAY, { ...trial(31 * DAY), codeLicence: ones })).toEqual(view('locked', null, 'over', 2, 31 * DAY, HOLDS, { code: ones, before: true }));
      expect(at(21 * DAY, { ...locked, codeLicence: ones })).toEqual(view('locked', null, 'over', 2, 21 * DAY, HOLDS, { code: ones, before: true }));
      expect(at(33 * DAY, { ...pass(33 * DAY), codeLicence: { kind: 'pass', until: 33 * DAY } })).toEqual(view('locked', null, 'over', 2, 33 * DAY, PAID_HOLDS, { code: { kind: 'pass', until: 33 * DAY } }));
      expect(at(21 * DAY, { ...exempt, codeLicence: { kind: 'home' } })).toEqual(view('exempt', null, null, 2, 21 * DAY, FREE_HOLDS, { code: { kind: 'home' } }));
      expect(at(HOLDS, { ...locked, codeLicence: ones })).toEqual(view('locked', null, 'unchecked', 2, HOLDS, null));
      expect(at(HOLDS, { ...exempt, codeLicence: ones }, OFF)).toEqual(view('exempt', null, null, 2, HOLDS, ALONE));
      expect(at(21 * DAY, trial(50 * DAY))).not.toHaveProperty('code');
    });

    it("locked and exempt as the server said, with the token's seats", () => {
      expect(at(21 * DAY, locked)).toEqual(view('locked', null, 'over', 2, 21 * DAY, HOLDS, { before: true }));
      expect(at(21 * DAY, exempt)).toEqual(view('exempt', null, null, 2, 21 * DAY, FREE_HOLDS));
      // The token wins over the TV's own rule while it holds (the server matched today's rule).
      expect(at(21 * DAY, exempt, ON).state).toBe('exempt');
      expect(at(21 * DAY, trial(50 * DAY), OFF).state).toBe('trial');
    });

    it("past the hold, the TV's own rule: locked (it couldn't check) where it locks; where it doesn't, exempt after an exempt token, until the trial's days after the server's last answer (step 98b2)", () => {
      for (const token of [trial(50 * DAY), locked]) {
        expect(at(HOLDS, token), token.state).toEqual(view('locked', null, 'unchecked', 2, HOLDS, null));
        expect(at(HOLDS - 1, token).reason, token.state).not.toBe('unchecked');
      }
      expect(at(HOLDS, exempt, OFF)).toEqual(view('exempt', null, null, 2, HOLDS, ALONE));
      expect(at(ALONE - 1, exempt, OFF)).toEqual(view('exempt', null, null, 2, ALONE - 1, ALONE));
      expect(at(ALONE, exempt, OFF)).toEqual(view('locked', null, 'unchecked', 2, ALONE, null));
      expect(at(900 * DAY, exempt, OFF)).toEqual(view('locked', null, 'unchecked', 2, 900 * DAY, null));
      // A trial shorter than the hold: the token still decides while it holds.
      expect(at(HOLDS - 1, exempt, { ...OFF, trialDays: 1 })).toEqual(at(HOLDS - 1, exempt, OFF));
      expect(at(HOLDS, exempt, { ...OFF, trialDays: 1 })).toEqual(view('locked', null, 'unchecked', 2, HOLDS, null));
    });

    it('an `exempt` token where a rule now locks: it holds the 30 days between two checks and the grace, so a TV last checked 30 days ago is not locked before the check that rule brings', () => {
      expect(LICENCE_QUIET_DAYS).toBe(30);
      expect(at(50 * DAY, exempt)).toEqual(view('exempt', null, null, 2, 50 * DAY, FREE_HOLDS));
      expect(at(FREE_HOLDS - 1, exempt).state).toBe('exempt');
      expect(at(FREE_HOLDS, exempt)).toEqual(view('locked', null, 'unchecked', 2, FREE_HOLDS, null));
      // A longer expiry still counts.
      expect(at(60 * DAY, { ...exempt, expiresAt: 60 * DAY }).changesAt).toBe(67 * DAY);
    });

    it("past the hold, a `trial` or `locked` token keeps the lock where the TV's own rule has it off: the server matched the trial's country, the config the one it came through (step 78x3)", () => {
      for (const token of [trial(50 * DAY), trial(31 * DAY), locked]) {
        expect(at(HOLDS, token, OFF), JSON.stringify(token)).toEqual(view('locked', null, 'unchecked', 2, HOLDS, null));
        expect(at(HOLDS + 900 * DAY, token, OFF), JSON.stringify(token)).toEqual(view('locked', null, 'unchecked', 2, HOLDS + 900 * DAY, null));
        expect(at(HOLDS - 1, token, OFF).reason, JSON.stringify(token)).not.toBe('unchecked');
      }
      // No licence policy at all is still Omar's switch-off.
      expect(at(HOLDS, locked, null)).toEqual(view('exempt', null, null, 0, HOLDS, null));
    });

    it('with no grace, the hold ends at the expiry', () => {
      const noGrace = { ...ON, graceDays: 0 };
      expect(at(27 * DAY, trial(50 * DAY), noGrace)).toEqual(view('locked', null, 'unchecked', 2, 27 * DAY, null));
      expect(at(27 * DAY - 1, trial(50 * DAY), noGrace)).toEqual(view('trial', 50 * DAY, null, 2, 27 * DAY - 1, 27 * DAY));
    });
  });

  describe('a licence (a `licensed` token) holds for 60 days without our server, then locks only where the TV has no internet', () => {
    const REACHES: (ServerReach | undefined)[] = [undefined, 'checking', 'answered', 'no-internet', 'us-down'];
    const reached = (reach: ServerReach | undefined, now: number, token: LicenceTokenDoc = home, policy: PolicyLicence = ON, contact: number | null = null): LicenceStatus => licenceStatus({ policy, token, first: FIRST, now, contact, reach });

    it('counts 60 days', () => {
      expect(LICENCE_OFFLINE_DAYS).toBe(60);
    });

    it('through day 60: licensed, whatever is reached and whatever the rule says', () => {
      for (const reach of REACHES) {
        for (const policy of [ON, OFF, { ...ON, graceDays: 0 }]) {
          expect(reached(reach, 79 * DAY, home, policy), String(reach)).toEqual(view('licensed', null, null, 2, 79 * DAY, PAID_HOLDS, { kind: 'home' }));
          expect(reached(reach, PAID_HOLDS - 1, home, policy).state, String(reach)).toBe('licensed');
        }
      }
    });

    it('after day 60: only a TV with no internet locks; our server down, or not known yet, leaves it licensed', () => {
      for (const policy of [ON, OFF]) {
        for (const now of [PAID_HOLDS, 81 * DAY, 900 * DAY]) {
          expect(reached('no-internet', now, home, policy)).toEqual(view('locked', null, 'unchecked', 2, now, null, { overdue: true }));
          for (const reach of REACHES) {
            if (reach === 'no-internet') continue;
            expect(reached(reach, now, home, policy), String(reach)).toEqual(view('licensed', null, null, 2, now, null, { kind: 'home', overdue: true }));
          }
        }
      }
    });

    it("the code's holding is still said after day 60 while the TV is licensed", () => {
      const token: LicenceTokenDoc = { ...base, state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 2 } };
      expect(reached('us-down', 81 * DAY, token)).toEqual(view('licensed', null, null, 2, 81 * DAY, null, { kind: 'one', code: { kind: 'one', ones: 2 }, overdue: true }));
    });

    it("a longer grace in the config holds longer: 90 days' grace to day 97", () => {
      const long = { ...ON, graceDays: 90 };
      expect(reached('no-internet', (20 + 97) * DAY - 1, home, long).state).toBe('licensed');
      expect(reached('no-internet', (20 + 97) * DAY, home, long).state).toBe('locked');
    });

    it('a config fetched from our server starts the 60 days again', () => {
      expect(reached('no-internet', 99 * DAY, home, ON, 40 * DAY)).toEqual(view('licensed', null, null, 2, 99 * DAY, 100 * DAY, { kind: 'home' }));
      expect(reached('no-internet', 100 * DAY, home, ON, 40 * DAY).state).toBe('locked');
      // An older one than the answer changes nothing.
      expect(reached('no-internet', PAID_HOLDS, home, ON, 15 * DAY).state).toBe('locked');
    });

    it('a pass past its end is over, whatever is reached', () => {
      for (const reach of REACHES) {
        expect(reached(reach, 81 * DAY, pass(60 * DAY)), String(reach)).toEqual(view('locked', null, 'over', 2, 81 * DAY, null));
      }
      expect(reached('us-down', 81 * DAY, pass(90 * DAY))).toEqual(view('licensed', 90 * DAY, null, 2, 81 * DAY, 90 * DAY, { kind: 'pass', overdue: true }));
      expect(reached('no-internet', 81 * DAY, pass(90 * DAY))).toEqual(view('locked', null, 'unchecked', 2, 81 * DAY, null, { overdue: true }));
    });

    it('a trial, a lock and a block go by their own days, whatever is reached', () => {
      const blocked: LicenceTokenDoc = { ...base, state: 'locked', blocked: true };
      for (const reach of REACHES) {
        expect(reached(reach, 35 * DAY, trial(62 * DAY)), String(reach)).toEqual(view('locked', null, 'unchecked', 2, 35 * DAY, null));
        expect(reached(reach, 81 * DAY, locked), String(reach)).toEqual(view('locked', null, 'unchecked', 2, 81 * DAY, null));
        expect(reached(reach, 81 * DAY, blocked), String(reach)).toEqual(view('locked', null, 'blocked', 2, 81 * DAY, null));
        expect(reached(reach, 81 * DAY, exempt), String(reach)).toEqual(view('locked', null, 'unchecked', 2, 81 * DAY, null));
      }
    });
  });

  describe('the last config fetched from our server is contact too (`contact`, step 98b2)', () => {
    const since = (contact: number | null | undefined, now: number, token: LicenceTokenDoc | null = null, policy: PolicyLicence = OFF): LicenceStatus => licenceStatus({ policy, token, first: FIRST, contact, now });

    it("where no rule locks: the trial's days count from it when it is later than the first start, or than the token's answer", () => {
      expect(since(30 * DAY, 72 * DAY - 1)).toEqual(view('exempt', null, null, 0, 72 * DAY - 1, 72 * DAY));
      expect(since(30 * DAY, 72 * DAY)).toEqual(view('locked', null, 'unchecked', 0, 72 * DAY, null));
      expect(since(30 * DAY, 72 * DAY - 1, exempt)).toEqual(view('exempt', null, null, 2, 72 * DAY - 1, 72 * DAY));
      expect(since(30 * DAY, 72 * DAY, exempt)).toEqual(view('locked', null, 'unchecked', 2, 72 * DAY, null));
    });

    it('an earlier one, or none, changes nothing', () => {
      for (const contact of [null, undefined, 0, FIRST - 1, FIRST]) expect(since(contact, 52 * DAY - 1), String(contact)).toEqual(at(52 * DAY - 1, null, OFF));
      for (const contact of [null, undefined, 15 * DAY, 20 * DAY]) expect(since(contact, ALONE - 1, exempt), String(contact)).toEqual(at(ALONE - 1, exempt, OFF));
    });

    it("changes nothing where a rule locks the TV, while a token holds, or after a `trial` or `locked` token (step 78x3)", () => {
      const late = 60 * DAY;
      expect(since(late, late, null, ON)).toEqual(view('locked', null, 'unchecked', 0, late, null));
      expect(since(late, late, exempt, ON)).toEqual(view('locked', null, 'unchecked', 2, late, null));
      expect(since(late, late, null, neverOnlinePolicy())).toEqual(view('locked', null, 'unchecked', 0, late, null));
      expect(since(21 * DAY, 21 * DAY, exempt)).toEqual(view('exempt', null, null, 2, 21 * DAY, HOLDS));
      for (const token of [trial(50 * DAY), locked]) expect(since(late, late, token), token.state).toEqual(view('locked', null, 'unchecked', 2, late, null));
    });
  });

  describe('a TV with no trial (`trial: false`, step 78x1a)', () => {
    const noTrial = (now: number, token: LicenceTokenDoc | null, policy: PolicyLicence | null = ON, first = FIRST): LicenceStatus => licenceStatus({ policy, token, first, now, trial: false });

    it('with no token, where its rule locks: locked from its first start, never a trial, and says why (`no-trial`, step 78x1b)', () => {
      expect(noTrial(FIRST, null)).toEqual(view('locked', null, 'no-trial', 0, FIRST, null));
      expect(noTrial(FIRST + 41 * DAY, null)).toEqual(view('locked', null, 'no-trial', 0, FIRST + 41 * DAY, null));
      expect(noTrial(FIRST + 900 * DAY, null)).toEqual(view('locked', null, 'no-trial', 0, FIRST + 900 * DAY, null));
      // `true`, or no `trial`, is the trial as before.
      expect(licenceStatus({ policy: ON, token: null, first: FIRST, now: FIRST, trial: true })).toEqual(view('trial', FIRST + 42 * DAY, null, 0, FIRST, FIRST + 42 * DAY));
      expect(at(FIRST, null)).toEqual(view('trial', FIRST + 42 * DAY, null, 0, FIRST, FIRST + 42 * DAY));
    });

    it('with no token, before a later lock-on day: free until that day, then locked (as the server answers it)', () => {
      const later = { ...ON, lockFrom: FIRST + 10 * DAY };
      expect(noTrial(FIRST + 5 * DAY, null, later)).toEqual(view('trial', FIRST + 10 * DAY, null, 0, FIRST + 5 * DAY, FIRST + 10 * DAY));
      expect(noTrial(FIRST + 10 * DAY, null, later)).toEqual(view('locked', null, 'no-trial', 0, FIRST + 10 * DAY, null));
    });

    it('where its rule keeps the lock off: exempt for as many days as any TV (step 98b2), or with no policy', () => {
      for (const now of [FIRST, 52 * DAY - 1, 52 * DAY]) expect(noTrial(now, null, OFF)).toEqual(at(now, null, OFF));
      for (const now of [HOLDS, ALONE - 1, ALONE]) expect(noTrial(now, exempt, OFF)).toEqual(at(now, exempt, OFF));
      expect(noTrial(FIRST, null, OFF).state).toBe('exempt');
      expect(noTrial(FIRST, null, null)).toEqual(view('exempt', null, null, 0, FIRST, null));
    });

    it('follows a token as any TV: the server answered it', () => {
      for (const token of [trial(50 * DAY), home, pass(400 * DAY), locked, exempt]) {
        expect(noTrial(HOLDS, token), token.state).toEqual(at(HOLDS, token));
        if (token !== locked) expect(noTrial(21 * DAY, token), token.state).toEqual(at(21 * DAY, token));
      }
    });

    it('reads `no-trial` under the server’s `locked` token while it holds (step 78x1b); a trial’s or a pass’s end, and a token past its hold, read as for any TV', () => {
      expect(noTrial(21 * DAY, locked)).toEqual(view('locked', null, 'no-trial', 2, 21 * DAY, HOLDS));
      expect(noTrial(HOLDS - 1, locked)).toEqual(view('locked', null, 'no-trial', 2, HOLDS - 1, HOLDS));
      // Any other TV's `locked` token is `over`, as before.
      expect(at(21 * DAY, locked)).toEqual(view('locked', null, 'over', 2, 21 * DAY, HOLDS, { before: true }));
      expect(licenceStatus({ policy: ON, token: locked, first: FIRST, now: 21 * DAY, trial: true })).toEqual(view('locked', null, 'over', 2, 21 * DAY, HOLDS, { before: true }));
      expect(noTrial(31 * DAY, trial(31 * DAY))).toEqual(view('locked', null, 'over', 2, 31 * DAY, HOLDS, { before: true }));
      expect(noTrial(31 * DAY, pass(31 * DAY))).toEqual(view('locked', null, 'over', 2, 31 * DAY, PAID_HOLDS));
      expect(noTrial(HOLDS, locked)).toEqual(view('locked', null, 'unchecked', 2, HOLDS, null));
    });

    it('a TV with a trial keeps `unchecked` for its own count’s lock', () => {
      expect(licenceStatus({ policy: ON, token: null, first: FIRST, now: 52 * DAY, trial: true })).toEqual(view('locked', null, 'unchecked', 0, 52 * DAY, null));
    });
  });

  describe('a blocked TV (the server’s `locked` token with `blocked`, step 94c4)', () => {
    const blocked: LicenceTokenDoc = { ...base, state: 'locked', blocked: true };

    it('reads `blocked` while the token holds, on a TV with no trial too', () => {
      expect(at(21 * DAY, blocked)).toEqual(view('locked', null, 'blocked', 2, 21 * DAY, HOLDS));
      expect(licenceStatus({ policy: ON, token: blocked, first: FIRST, now: 21 * DAY, trial: false })).toEqual(view('locked', null, 'blocked', 2, 21 * DAY, HOLDS));
    });

    it('stays `blocked` past its hold (offline), where the rule locks and where it is off: only a later check ends it', () => {
      expect(at(HOLDS, blocked)).toEqual(view('locked', null, 'blocked', 2, HOLDS, null));
      expect(at(400 * DAY, blocked, OFF)).toEqual(view('locked', null, 'blocked', 2, 400 * DAY, null));
      expect(licenceStatus({ policy: ON, token: blocked, first: FIRST, now: 400 * DAY, trial: false })).toEqual(view('locked', null, 'blocked', 2, 400 * DAY, null));
      // A plain `locked` token past its hold is `unchecked`, as before.
      expect(at(HOLDS, locked)).toEqual(view('locked', null, 'unchecked', 2, HOLDS, null));
    });

    it('carries the block’s reason (the token’s `why`, legal Task 13) while the token holds and past its hold; none without it, nor on a token that isn’t `blocked`', () => {
      const why: LicenceTokenDoc = { ...base, state: 'locked', blocked: true, why: 'misuse' };
      expect(at(21 * DAY, why)).toEqual({ ...view('locked', null, 'blocked', 2, 21 * DAY, HOLDS), why: 'misuse' });
      expect(at(HOLDS, why)).toEqual({ ...view('locked', null, 'blocked', 2, HOLDS, null), why: 'misuse' });
      expect(at(400 * DAY, why, OFF)).toEqual({ ...view('locked', null, 'blocked', 2, 400 * DAY, null), why: 'misuse' });
      expect(at(21 * DAY, blocked)).not.toHaveProperty('why');
      const notBlocked: LicenceTokenDoc = { ...base, state: 'locked', why: 'order' };
      expect(at(21 * DAY, notBlocked)).not.toHaveProperty('why');
      expect(at(HOLDS, notBlocked)).not.toHaveProperty('why');
    });

    it('locks a build from before step 94c4 too (a frozen copy of its `licenceStatus`), online and offline, where the rule is off too', () => {
      // Its schema drops `blocked` (protocol's licence.test.ts, the 3da5dda5 copy): it reads plain `locked`.
      const old = (now: number, policy: PolicyLicence, trialOn = true) => licenceStatus90185ec4({ policy, token: locked, first: FIRST, now, trial: trialOn });
      expect(old(21 * DAY, ON)).toMatchObject({ state: 'locked', reason: 'over', changesAt: HOLDS });
      expect(old(21 * DAY, OFF)).toMatchObject({ state: 'locked', reason: 'over' });
      expect(old(21 * DAY, ON, false)).toMatchObject({ state: 'locked', reason: 'no-trial' });
      // Offline past the token's hold: still locked, where the rule locks and where it is off.
      expect(old(HOLDS, ON)).toMatchObject({ state: 'locked', reason: 'unchecked', changesAt: null });
      expect(old(400 * DAY, OFF)).toMatchObject({ state: 'locked', reason: 'unchecked', changesAt: null });
      // The copy is today's code without the block: the same answers as today's for a plain lock (a
      // TV past its own trial's days, as the copy has no `before` either).
      for (const now of [21 * DAY, HOLDS, 400 * DAY]) for (const policy of [ON, OFF]) expect(old(now, policy)).toEqual(at(now, locked, policy, now - 50 * DAY));
    });
  });

  describe('a used TV (terms 12.5, legal Task 13): `before` when the server ends a trial this install would still run', () => {
    // FIRST is day 10 and the trial 42 days: this install's own trial runs to day 52, `before` up to day 51.
    it('a server trial or lock that ends it `over` while this install has more than a day of its own trial left', () => {
      expect(at(31 * DAY, trial(31 * DAY))).toMatchObject({ reason: 'over', before: true });
      expect(at(21 * DAY, locked)).toMatchObject({ reason: 'over', before: true });
      expect(at(51 * DAY - 1, { ...locked, expiresAt: 60 * DAY })).toMatchObject({ reason: 'over', before: true });
    });

    it("none once this install's own trial is within a day of its end, nor where the trial ran on this install", () => {
      expect(at(51 * DAY, { ...locked, expiresAt: 60 * DAY })).not.toHaveProperty('before');
      expect(at(52 * DAY, { ...trial(52 * DAY), expiresAt: 60 * DAY })).not.toHaveProperty('before');
      expect(at(21 * DAY, locked, ON, 21 * DAY - 41 * DAY)).not.toHaveProperty('before');
    });

    it('none for a pass that ended, a block, `no-trial`, a trial still running, or a lock past the hold', () => {
      expect(at(33 * DAY, pass(33 * DAY))).not.toHaveProperty('before');
      expect(at(21 * DAY, { ...locked, blocked: true })).not.toHaveProperty('before');
      expect(licenceStatus({ policy: ON, token: locked, first: FIRST, now: 21 * DAY, trial: false })).not.toHaveProperty('before');
      expect(at(21 * DAY, trial(50 * DAY))).not.toHaveProperty('before');
      expect(at(HOLDS, locked)).not.toHaveProperty('before');
      expect(at(11 * DAY, null)).not.toHaveProperty('before');
    });
  });

  describe('a TV that never had a verified config (`neverOnlinePolicy()`, step 78x2)', () => {
    const NEVER = neverOnlinePolicy();
    const ENDS = FIRST + 42 * DAY;

    it('is the fixed policy: no doc, lock on from the start, 42 days, no keys', () => {
      expect(NEVER).toEqual({ lockFrom: 0, trialDays: 42, graceDays: 7, tokenKeys: [], web: false, neverOnline: true });
      // A fresh copy each time: a caller can't change the next one.
      expect(neverOnlinePolicy()).not.toBe(NEVER);
    });

    it('counts 42 days from its own first start, then locks (it couldn’t check)', () => {
      expect(at(FIRST, null, NEVER)).toEqual(view('trial', ENDS, null, 0, FIRST, ENDS));
      expect(at(ENDS - 1, null, NEVER)).toEqual(view('trial', ENDS, null, 0, ENDS - 1, ENDS));
      expect(at(ENDS, null, NEVER)).toEqual(view('locked', null, 'unchecked', 0, ENDS, null));
      expect(at(ENDS + 900 * DAY, null, NEVER)).toEqual(view('locked', null, 'unchecked', 0, ENDS + 900 * DAY, null));
    });

    it('gives the same 42 days to a TV that said "Not now" (no rule reached it), and its lock reads `unchecked`', () => {
      expect(licenceStatus({ policy: NEVER, token: null, first: FIRST, now: FIRST, trial: false })).toEqual(view('trial', ENDS, null, 0, FIRST, ENDS));
      expect(licenceStatus({ policy: NEVER, token: null, first: FIRST, now: ENDS, trial: false })).toEqual(view('locked', null, 'unchecked', 0, ENDS, null));
      // A doc's locking policy keeps "Not now" at 0 days.
      expect(licenceStatus({ policy: ON, token: null, first: FIRST, now: FIRST, trial: false })).toEqual(view('locked', null, 'no-trial', 0, FIRST, null));
    });
  });
});

describe('the clock', () => {
  it('starts with no floor and the count it is given', () => {
    expect(advanceClock(null, 5_000, null)).toEqual({ floor: 0, counted: 5_000 });
  });

  it('grows by the running time counted since, and by none when the count went back', () => {
    expect(advanceClock({ floor: 100, counted: 1_000 }, 1_500, null)).toEqual({ floor: 600, counted: 1_500 });
    expect(advanceClock({ floor: 100, counted: 1_000 }, 1_000, null)).toEqual({ floor: 100, counted: 1_000 });
    // A wiped count starts again from where it is.
    expect(advanceClock({ floor: 100, counted: 1_000 }, 400, null)).toEqual({ floor: 100, counted: 400 });
  });

  it("takes a fresh token's serverNow when it is later, never an earlier one", () => {
    expect(advanceClock({ floor: 100, counted: 0 }, 50, 1_000)).toEqual({ floor: 1_000, counted: 50 });
    expect(advanceClock({ floor: 5_000, counted: 0 }, 50, 1_000)).toEqual({ floor: 5_050, counted: 50 });
    expect(advanceClock(null, 50, 1_000)).toEqual({ floor: 1_000, counted: 50 });
  });

  it("is the later of the TV's clock and the floor: a clock set back never goes before it", () => {
    const floor = LICENCE_EPOCH_MS + 1_000;
    // Whatever the first start was: a server's time needs none.
    for (const first of [null, 0, LICENCE_EPOCH_MS + 50 * DAY]) {
      expect(trustedNow({ floor, counted: 0 }, first, floor - 100)).toBe(floor);
      expect(trustedNow({ floor, counted: 0 }, first, floor + 200)).toBe(floor + 200);
    }
  });

  it("before any server's time (step 98b1), is never before the first start plus the running time", () => {
    const first = LICENCE_EPOCH_MS + 10 * DAY;
    const clock = { floor: 3 * DAY, counted: 3 * DAY };
    expect(trustedNow(clock, first, first)).toBe(first + 3 * DAY);
    expect(trustedNow(clock, first, first - 9 * DAY)).toBe(first + 3 * DAY);
    expect(trustedNow(clock, first, first + 4 * DAY)).toBe(first + 4 * DAY);
    // No first start yet: the TV's clock alone.
    expect(trustedNow(clock, null, first)).toBe(first);
    // The day itself is a server's time, the millisecond before it a running time.
    expect(trustedNow({ floor: LICENCE_EPOCH_MS, counted: 0 }, 5, 7)).toBe(LICENCE_EPOCH_MS);
    expect(trustedNow({ floor: LICENCE_EPOCH_MS - 1, counted: 0 }, 5, 7)).toBe(LICENCE_EPOCH_MS + 4);
  });

  it('starts at 1 December 2026: no right clock reads an earlier day (pinned)', () => {
    expect(LICENCE_EPOCH_MS).toBe(Date.UTC(2026, 11, 1));
  });

  it('reads a kept clock, and nothing else', () => {
    expect(readLicenceClock({ floor: 10, counted: 0 })).toEqual({ floor: 10, counted: 0 });
    for (const bad of [undefined, null, 1, 'x', {}, { floor: 1 }, { counted: 1 }, { floor: -1, counted: 0 }, { floor: 1, counted: -1 }, { floor: NaN, counted: 0 }, { floor: 0, counted: Infinity }, { floor: '1', counted: 0 }]) {
      expect(readLicenceClock(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('the last contact (`lastContact`, step 98b2)', () => {
  const NOW = LICENCE_EPOCH_MS + 50 * DAY;

  it('is the run a config has come before, else the kept one', () => {
    expect(lastContact(null, false, NOW, NOW)).toBeNull();
    expect(lastContact(null, true, NOW, NOW)).toBe(NOW);
    expect(lastContact(NOW - DAY, false, NOW, NOW)).toBe(NOW - DAY);
    expect(lastContact(NOW - DAY, true, NOW, NOW)).toBe(NOW);
    expect(lastContact(NOW, false, NOW, NOW)).toBe(NOW);
  });

  it('kept from a clock that was ahead, moves back to now; to the floor where the clock reads before it', () => {
    for (const reached of [false, true]) {
      expect(lastContact(NOW + 180 * DAY, reached, NOW, NOW)).toBe(NOW);
      expect(lastContact(NOW + 1, reached, NOW, NOW - 3 * DAY)).toBe(NOW);
      expect(lastContact(NOW + 1, reached, LICENCE_EPOCH_MS, LICENCE_EPOCH_MS)).toBe(LICENCE_EPOCH_MS);
    }
  });

  it("a clock that isn't set yet moves it nowhere back; with none kept, the first is kept as it is", () => {
    for (const reached of [false, true]) expect(lastContact(NOW + DAY, reached, NOW, LICENCE_EPOCH_MS - 1)).toBe(NOW + DAY);
    expect(lastContact(null, true, 5 * DAY, 5 * DAY)).toBe(5 * DAY);
  });
});

describe("the first start (step 98b1): the earliest day the TV's clock was right", () => {
  const DAY_10 = LICENCE_EPOCH_MS + 10 * DAY;

  it('stays while the clock reads the same day or a later one', () => {
    expect(firstStart(DAY_10, DAY_10)).toBe(DAY_10);
    expect(firstStart(DAY_10, DAY_10 + 400 * DAY)).toBe(DAY_10);
    expect(firstStart(LICENCE_EPOCH_MS, DAY_10)).toBe(LICENCE_EPOCH_MS);
  });

  it('moves back to a clock that reads earlier: the count starts on the day the clock is set right', () => {
    expect(firstStart(DAY_10 + 70 * 365 * DAY, DAY_10)).toBe(DAY_10);
    expect(firstStart(DAY_10, DAY_10 - 1)).toBe(DAY_10 - 1);
    expect(firstStart(DAY_10, LICENCE_EPOCH_MS)).toBe(LICENCE_EPOCH_MS);
  });

  it("never moves to a clock that isn't set yet", () => {
    for (const unset of [0, 5 * DAY, LICENCE_EPOCH_MS - 1]) expect(firstStart(DAY_10, unset), String(unset)).toBe(DAY_10);
  });

  it('kept from a clock that was not set yet, is the first day a set clock reads', () => {
    expect(firstStart(0, DAY_10)).toBe(DAY_10);
    expect(firstStart(LICENCE_EPOCH_MS - 1, LICENCE_EPOCH_MS)).toBe(LICENCE_EPOCH_MS);
    // Still not set: as it was.
    expect(firstStart(5 * DAY, 9 * DAY)).toBe(5 * DAY);
    expect(firstStart(5 * DAY, 2 * DAY)).toBe(5 * DAY);
  });
});
