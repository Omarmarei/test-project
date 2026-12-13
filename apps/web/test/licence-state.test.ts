import { RULE_DAY_MS } from '@lablo/protocol';
import { describe, expect, it } from 'vitest';
import type { LicenceRule } from '../src/server/licence';
import { licenceStateAt, lockFromAt, trialStateAt, tvRuleOf } from '../src/server/licence';

/**
 * The one definition of a TV's state (RELAY step 94f4, review line 4): what the licence check
 * (`tokenFor`) answers with and the admin panel's licences page counts with. Pure; the check's
 * routes are proven by the licence web tests, the panel's counts by `reports.admin.test.ts`.
 */

const MATCH_ALL = {};
const LOCK: LicenceRule = { id: 'lock-all', match: MATCH_ALL, lock: true, from: Date.UTC(2032, 0, 1) };
const OFF: LicenceRule = { id: 'off', match: MATCH_ALL, lock: false };
const ONE = { kind: 'one' } as const;

describe('licenceStateAt', () => {
  it('answers blocked for a refused TV whatever it holds or whatever rule matches it', () => {
    expect(licenceStateAt({ refused: true, licence: ONE, rule: LOCK })).toStrictEqual({ state: 'blocked' });
    expect(licenceStateAt({ refused: true, licence: null, rule: null })).toStrictEqual({ state: 'blocked' });
  });

  it('answers licensed with the licence before any rule', () => {
    expect(licenceStateAt({ refused: false, licence: ONE, rule: LOCK })).toStrictEqual({ state: 'licensed', licence: ONE });
  });

  it('answers exempt with no rule or a rule that leaves the lock off', () => {
    expect(licenceStateAt({ refused: false, licence: null, rule: null })).toStrictEqual({ state: 'exempt' });
    expect(licenceStateAt({ refused: false, licence: null, rule: OFF })).toStrictEqual({ state: 'exempt' });
  });

  it('hands a locking rule’s switch-on day to the trial', () => {
    expect(licenceStateAt({ refused: false, licence: null, rule: LOCK })).toStrictEqual({ state: 'lock', from: LOCK.from });
  });
});

describe('trialStateAt and lockFromAt', () => {
  const firstSeen = new Date(Date.UTC(2031, 11, 1));
  it('counts the trial from the later of the first sight and the switch-on day, or from the date written', () => {
    expect(lockFromAt({ firstSeen, lockFrom: null }, LOCK.from)).toBe(LOCK.from);
    expect(lockFromAt({ firstSeen: new Date(LOCK.from + 5), lockFrom: null }, LOCK.from)).toBe(LOCK.from + 5);
    expect(lockFromAt({ firstSeen, lockFrom: new Date(Date.UTC(2031, 0, 1)) }, LOCK.from)).toBe(Date.UTC(2031, 0, 1));
  });

  it('is in its trial until the last instant before trialDays have passed, then locked; a TV with no trial is locked at once', () => {
    const ends = LOCK.from + 42 * RULE_DAY_MS;
    expect(trialStateAt(LOCK.from, false, 42, ends - 1)).toStrictEqual({ state: 'trial', trialEnds: ends });
    expect(trialStateAt(LOCK.from, false, 42, ends)).toStrictEqual({ state: 'locked' });
    expect(trialStateAt(LOCK.from, true, 42, LOCK.from)).toStrictEqual({ state: 'locked' });
    expect(trialStateAt(LOCK.from, true, 42, LOCK.from - 1)).toStrictEqual({ state: 'trial', trialEnds: LOCK.from });
  });
});

describe('tvRuleOf', () => {
  const policy = { rules: [{ ...LOCK, match: { countries: ['SA'] } }], trialDays: 42, graceDays: 7, tokenKeys: ['k'] };
  it('matches with the request’s country until the trial began, then with the country it began in', () => {
    const input = { platform: 'tizen', version: '1.1.0', country: 'SA' };
    expect(tvRuleOf(null, { lockFrom: null, lockCountry: null }, input)).toBeNull();
    expect(tvRuleOf(policy, { lockFrom: null, lockCountry: null }, input)?.id).toBe('lock-all');
    expect(tvRuleOf(policy, { lockFrom: null, lockCountry: null }, { ...input, country: 'US' })).toBeNull();
    expect(tvRuleOf(policy, { lockFrom: new Date(LOCK.from), lockCountry: 'SA' }, { ...input, country: 'US' })?.id).toBe('lock-all');
    expect(tvRuleOf(policy, { lockFrom: new Date(LOCK.from), lockCountry: 'US' }, input)).toBeNull();
  });
});
