import { describe, expect, it } from 'vitest';
import { isTipId } from '@lablo/data/client';
import { MORE_HIDDEN, MORE_MAX, REMOTE_USED, moreTiles } from './home-more';

/** A profile with nothing used: no follow, no phone, one viewer. */
const NEW = { v: 12, sources: [] };
const TWO = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];

describe('"Get more from Lablo"\'s tiles (step 96q1, ux-pass L6)', () => {
  it('invites to what a new profile has not used, then "Hide this row"', () => {
    expect(moreTiles(NEW, false)).toEqual(['follow', 'phone', 'viewers', 'hide']);
    expect(moreTiles(null, false)).toEqual(['follow', 'phone', 'viewers', 'hide']);
  });

  it('adds prayer times second where they are offered, three invitations at most', () => {
    expect(MORE_MAX).toBe(3);
    expect(moreTiles(NEW, true)).toEqual(['follow', 'prayer', 'phone', 'hide']);
    // One used: the next one takes its place.
    expect(moreTiles({ ...NEW, follows: [{ text: 'Desert Falcons' }] }, true)).toEqual(['prayer', 'phone', 'viewers', 'hide']);
  });

  it('drops each invitation once its feature is used', () => {
    expect(moreTiles({ ...NEW, follows: [{ text: 'Desert Falcons' }] }, false)).toEqual(['phone', 'viewers', 'hide']);
    expect(moreTiles({ ...NEW, tipsShown: [REMOTE_USED] }, false)).toEqual(['follow', 'viewers', 'hide']);
    expect(moreTiles({ ...NEW, viewers: TWO }, false)).toEqual(['follow', 'phone', 'hide']);
    // One viewer stored is still one.
    expect(moreTiles({ ...NEW, viewers: TWO.slice(0, 1) }, false)).toEqual(['follow', 'phone', 'viewers', 'hide']);
  });

  it('has no row once all are used (never "Hide this row" alone), or once hidden', () => {
    const all = { ...NEW, follows: [{ text: 'Desert Falcons' }], tipsShown: [REMOTE_USED], viewers: TWO };
    expect(moreTiles(all, false)).toEqual([]);
    expect(moreTiles(all, true)).toEqual(['prayer', 'hide']);
    expect(moreTiles({ ...NEW, tipsShown: ['keyboard-phone', MORE_HIDDEN] }, true)).toEqual([]);
  });

  it('uses marks the profile keeps', () => {
    // (The edit refuses an id that isn't one: the row would come back.)
    expect([MORE_HIDDEN, REMOTE_USED].map(isTipId)).toEqual([true, true]);
  });
});
