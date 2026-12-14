import { describe, expect, it } from 'vitest';
import { applyProfileEdit, emptyProfile } from './profile';
import type { ProfileDoc } from './profile';
import { MAX_TIPS, applyTip, isTipId, tipsShownOf } from './tips';

const tip = (doc: ProfileDoc, id: string): ProfileDoc | null => applyProfileEdit(doc, { kind: 'tip', id });

describe('isTipId (RELAY step 96i1)', () => {
  it('takes 1 to 40 lowercase letters, digits, "-" and "."', () => {
    for (const id of ['follow-after-reminder', 'new-1.2.0', 'trial', 'a', 'x'.repeat(40), '0']) expect(isTipId(id), id).toBe(true);
  });

  it('refuses anything else', () => {
    for (const id of ['', 'x'.repeat(41), 'Follow', 'new 1', 'new_1', 'تلميح', 'a/b', 7, null, undefined, ['a']]) expect(isTipId(id), String(id)).toBe(false);
  });
});

describe('tipsShownOf (RELAY step 96i1)', () => {
  it('reads none from a document without the field, or with no list in it', () => {
    for (const doc of [{ v: 10 }, null, 'x', 7, { tipsShown: 'trial' }, { tipsShown: null }, { tipsShown: {} }]) expect(tipsShownOf(doc)).toEqual([]);
  });

  it('reads the ids in order, each once, and drops what is not an id', () => {
    expect(tipsShownOf({ tipsShown: ['a', 7, 'Bad Id', '', 'new-1.2.0', null, 'a'] })).toEqual(['a', 'new-1.2.0']);
  });

  it('reads only an own field', () => {
    expect(tipsShownOf(Object.create({ tipsShown: ['a'] }) as object)).toEqual([]);
  });
});

describe("the profile's tip edit (RELAY step 96i1)", () => {
  it('adds an id once, after the ones before, and leaves the document it was given', () => {
    const doc = emptyProfile();
    expect(doc.tipsShown).toBeUndefined();
    const one = tip(doc, 'follow-after-reminder')!;
    expect(one.tipsShown).toEqual(['follow-after-reminder']);
    expect(tip(one, 'follow-after-reminder')).toBeNull();
    expect(tip(one, 'new-1.2.0')!.tipsShown).toEqual(['follow-after-reminder', 'new-1.2.0']);
    expect(one.tipsShown).toEqual(['follow-after-reminder']);
    expect(doc.tipsShown).toBeUndefined();
  });

  it('writes nothing for what is not an id', () => {
    for (const bad of ['', 'Bad Id', 'x'.repeat(41), 7, null]) expect(applyProfileEdit(emptyProfile(), { kind: 'tip', id: bad as string }), String(bad)).toBeNull();
  });

  it(`keeps the latest ${MAX_TIPS}, dropping the one shown longest ago`, () => {
    expect(MAX_TIPS).toBe(64);
    let doc = emptyProfile();
    for (let i = 0; i < MAX_TIPS; i += 1) doc = tip(doc, `t${i}`)!;
    expect(doc.tipsShown).toHaveLength(MAX_TIPS);
    const next = tip(doc, 'newest')!;
    expect(next.tipsShown).toHaveLength(MAX_TIPS);
    expect(next.tipsShown![0]).toBe('t1');
    expect(next.tipsShown![MAX_TIPS - 1]).toBe('newest');
    // A stored list longer than the cap (an older or edited document) is cut to it.
    const long = { ...emptyProfile(), tipsShown: Array.from({ length: MAX_TIPS + 5 }, (_v, i) => `l${i}`) };
    const cut = tip(long, 'newest')!;
    expect(cut.tipsShown).toHaveLength(MAX_TIPS);
    expect(cut.tipsShown![0]).toBe('l6');
  });

  it('writes the stored list read with checks: a bad stored entry goes with the write', () => {
    expect(applyTip({ tipsShown: ['a', 7, 'a'] }, 'b')).toEqual(['a', 'b']);
    expect(applyTip({ tipsShown: ['a'] }, 'a')).toBeUndefined();
  });
});
