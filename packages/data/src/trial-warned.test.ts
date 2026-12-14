import { describe, expect, it } from 'vitest';
import { applyProfileEdit, emptyProfile } from './profile';
import { applyTrialWarned, trialWarnedOf } from './trial-warned';

const ENDS = 5_000_000_000;

describe('trialWarnedOf (RELAY step 96h2)', () => {
  it('reads none from a document without the field, or with no warning in it', () => {
    for (const doc of [{ v: 10 }, null, 'x', { trialWarned: null }, { trialWarned: 7 }, { trialWarned: { ends: ENDS } }, { trialWarned: { bucket: 7 } }]) expect(trialWarnedOf(doc)).toBeNull();
  });

  it('reads a warning as stored, a copy of its two fields', () => {
    const stored = { ends: ENDS, bucket: 3, more: 'x' };
    const read = trialWarnedOf({ trialWarned: stored });
    expect(read).toEqual({ ends: ENDS, bucket: 3 });
    expect(read).not.toBe(stored);
  });

  it('reads a bad end or bucket as none: not a number, not finite, below 1, not whole', () => {
    for (const trialWarned of [
      { ends: '5', bucket: 7 },
      { ends: Infinity, bucket: 7 },
      { ends: NaN, bucket: 7 },
      { ends: ENDS, bucket: 0 },
      { ends: ENDS, bucket: -3 },
      { ends: ENDS, bucket: 2.5 },
      { ends: ENDS, bucket: '7' },
    ])
      expect(trialWarnedOf({ trialWarned })).toBeNull();
  });
});

describe('applyTrialWarned (RELAY step 96h2)', () => {
  it('writes the first warning, and nothing for one that is not a warning', () => {
    expect(applyTrialWarned({}, { ends: ENDS, bucket: 7 })).toEqual({ ends: ENDS, bucket: 7 });
    expect(applyTrialWarned({}, { ends: ENDS, bucket: 0 })).toBeUndefined();
    expect(applyTrialWarned({}, { ends: NaN, bucket: 3 })).toBeUndefined();
  });

  it('for the same end writes only a smaller bucket; another end replaces whatever is stored', () => {
    const doc = { trialWarned: { ends: ENDS, bucket: 3 } };
    expect(applyTrialWarned(doc, { ends: ENDS, bucket: 3 })).toBeUndefined();
    expect(applyTrialWarned(doc, { ends: ENDS, bucket: 7 })).toBeUndefined();
    expect(applyTrialWarned(doc, { ends: ENDS, bucket: 1 })).toEqual({ ends: ENDS, bucket: 1 });
    expect(applyTrialWarned(doc, { ends: ENDS + 86_400_000, bucket: 7 })).toEqual({ ends: ENDS + 86_400_000, bucket: 7 });
  });
});

describe("the profile's trialWarned edit (RELAY step 96h2)", () => {
  it('keeps the warning, replaces it by a smaller bucket, and writes nothing for the same or a bigger one', () => {
    const first = applyProfileEdit(emptyProfile(), { kind: 'trialWarned', ends: ENDS, bucket: 7 });
    expect(first!.trialWarned).toEqual({ ends: ENDS, bucket: 7 });
    expect(applyProfileEdit(first!, { kind: 'trialWarned', ends: ENDS, bucket: 7 })).toBeNull();
    const smaller = applyProfileEdit(first!, { kind: 'trialWarned', ends: ENDS, bucket: 1 });
    expect(smaller!.trialWarned).toEqual({ ends: ENDS, bucket: 1 });
    expect(applyProfileEdit(smaller!, { kind: 'trialWarned', ends: ENDS, bucket: 3 })).toBeNull();
    // Everything else in the document stays.
    expect({ ...smaller!, trialWarned: undefined }).toEqual({ ...emptyProfile(), trialWarned: undefined });
  });

  it("writes nothing for a bad warning, and leaves the stored one", () => {
    const first = applyProfileEdit(emptyProfile(), { kind: 'trialWarned', ends: ENDS, bucket: 3 });
    expect(applyProfileEdit(first!, { kind: 'trialWarned', ends: ENDS, bucket: 0 })).toBeNull();
    expect(applyProfileEdit(emptyProfile(), { kind: 'trialWarned', ends: Infinity, bucket: 7 })).toBeNull();
  });
});
