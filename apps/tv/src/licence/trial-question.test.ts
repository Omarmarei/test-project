import type { ConfigResult, PolicyLicence } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import type { HintStorage } from './licence-schedule';
import { TRIAL_ASK_KEY, heldPolicy, keepTrialAsk, readTrialAsk, trialWeeks, trialWeeksUnknown } from './trial-question';

const LOCKS: PolicyLicence = { lockFrom: 0, trialDays: 42, graceDays: 7, tokenKeys: ['k'], web: false };
const OPEN: PolicyLicence = { ...LOCKS, lockFrom: null };

function answer(status: ConfigResult['status'], licence: PolicyLicence | null, failure: ConfigResult['failure']): ConfigResult {
  return { status, policy: { licence } as ConfigResult['policy'], issuedAt: null, expiresAt: null, failure, stored: false };
}

function storage(broken = false): HintStorage & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  const touch = (): void => {
    if (broken) throw new Error('SecurityError');
  };
  return {
    kept,
    getItem: (key) => (touch(), kept.get(key) ?? null),
    setItem: (key, value) => (touch(), void kept.set(key, value)),
    removeItem: (key) => (touch(), void kept.delete(key)),
  };
}

describe('trialWeeks', () => {
  it('is not known before the config answers: nothing read, or no kept copy and the fetch still on its way', () => {
    for (const neverOnline of [false, true]) {
      expect(trialWeeks(null, neverOnline)).toBeUndefined();
      expect(trialWeeks(answer('none', null, null), neverOnline)).toBeUndefined();
    }
  });

  it('is the rule’s trial once a copy is in, and none where no rule locks', () => {
    expect(trialWeeks(answer('cached', LOCKS, null), false)).toBe(6);
    expect(trialWeeks(answer('fresh', { ...LOCKS, trialDays: 14 }, null), true)).toBe(2);
    expect(trialWeeks(answer('fresh', OPEN, null), true)).toBeNull();
    expect(trialWeeks(answer('fresh', null, null), true)).toBeNull();
  });

  it('is the never-online trial when the first fetch fails, in a build that has one', () => {
    expect(trialWeeks(answer('none', null, 'network'), true)).toBe(6);
    expect(trialWeeks(answer('none', null, 'network'), false)).toBeNull();
    expect([trialWeeksUnknown(true), trialWeeksUnknown(false)]).toEqual([6, null]);
  });
});

describe('heldPolicy', () => {
  it('gives the licence no policy until this TV has answered, so it chooses no number', () => {
    expect(heldPolicy(LOCKS, false)).toBeNull();
    expect(heldPolicy(OPEN, false)).toBeNull();
    expect(heldPolicy(LOCKS, true)).toBe(LOCKS);
    expect(heldPolicy(null, true)).toBeNull();
  });

  it('keeps "not known" as it is: the licence waits for the config either way', () => {
    expect(heldPolicy(undefined, false)).toBeUndefined();
    expect(heldPolicy(undefined, true)).toBeUndefined();
  });
});

describe('the note for the next start', () => {
  it('is left, read and taken away', () => {
    const kept = storage();
    expect(readTrialAsk(kept)).toBe(false);
    keepTrialAsk(kept, true);
    expect([...kept.kept]).toEqual([[TRIAL_ASK_KEY, '1']]);
    expect(readTrialAsk(kept)).toBe(true);
    keepTrialAsk(kept, false);
    expect(readTrialAsk(kept)).toBe(false);
  });

  it('counts as none where the storage can’t be used', () => {
    for (const none of [null, storage(true)]) {
      expect(() => keepTrialAsk(none, true)).not.toThrow();
      expect(() => keepTrialAsk(none, false)).not.toThrow();
      expect(readTrialAsk(none)).toBe(false);
    }
  });
});
