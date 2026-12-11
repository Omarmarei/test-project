import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { WatchedEntry } from './watched';
import { isWatchedEntry, watchedOf, withWatched } from './watched';

const movie = (n: number, updated = n): WatchedEntry => ({ key: `x:s1:movie:${n}`, kind: 'movie', updated });
const show = (n: number, updated = n): WatchedEntry => ({ key: `x:s1:series:${n}`, kind: 'series', updated });

describe('isWatchedEntry (step 92c)', () => {
  it('takes a movie or a show with a key and a time', () => {
    expect(isWatchedEntry(movie(1))).toBe(true);
    expect(isWatchedEntry(show(2))).toBe(true);
    expect(isWatchedEntry({ key: 'm:s2:h1:0', kind: 'movie', updated: 0 })).toBe(true);
  });

  it("refuses what isn't one: no key, another kind, a time that isn't one", () => {
    for (const bad of [
      null,
      'x:s1:movie:1',
      [],
      { kind: 'movie', updated: 1 },
      { key: '', kind: 'movie', updated: 1 },
      { key: 7, kind: 'movie', updated: 1 },
      { key: 'x:s1:live:1', kind: 'live', updated: 1 },
      { key: 'x:s1:episode:1', kind: 'episode', updated: 1 },
      { key: 'x:s1:movie:1', updated: 1 },
      { key: 'x:s1:movie:1', kind: 'movie' },
      { key: 'x:s1:movie:1', kind: 'movie', updated: '1' },
      { key: 'x:s1:movie:1', kind: 'movie', updated: -1 },
      { key: 'x:s1:movie:1', kind: 'movie', updated: Infinity },
      { key: 'x:s1:movie:1', kind: 'movie', updated: NaN },
    ]) {
      expect(isWatchedEntry(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('watchedOf (step 92c)', () => {
  it('reads no field, or one that is no list, as none', () => {
    for (const none of [undefined, null, {}, 'x', 3]) expect(watchedOf(none)).toEqual([]);
  });

  it('keeps the entries in their order, each key once (its first), and leaves out what it cannot read', () => {
    const stored = [show(5), { key: 'x:s1:movie:9', kind: 'live', updated: 4 }, movie(3), show(5, 2), 'junk', show(1)];
    expect(watchedOf(stored)).toEqual([show(5), movie(3), show(1)]);
  });

  it("copies each entry's own fields only", () => {
    const stored = [{ ...movie(1), extra: true }];
    const read = watchedOf(stored);
    expect(read).toEqual([movie(1)]);
    expect(read[0]).not.toBe(stored[0]);
  });

  it("reads keys that are Object.prototype's names as keys", () => {
    const odd = [
      { key: 'constructor', kind: 'movie', updated: 1 },
      { key: '__proto__', kind: 'movie', updated: 2 },
      { key: '__proto__', kind: 'series', updated: 3 },
    ];
    expect(watchedOf(odd)).toEqual([odd[0], odd[1]]);
  });
});

describe('withWatched (step 92c)', () => {
  it('puts the entry first, in a new list, leaving the one given alone', () => {
    const before = [movie(2), show(1)];
    const next = withWatched(before, movie(3), 10)!;
    expect(next).toEqual([movie(3), movie(2), show(1)]);
    expect(before).toEqual([movie(2), show(1)]);
    expect(withWatched([], show(1), 10)).toEqual([show(1)]);
  });

  it('moves a key played again first with its new time and kind', () => {
    expect(withWatched([movie(3), movie(2), movie(1)], movie(1, 9), 10)).toEqual([movie(1, 9), movie(3), movie(2)]);
    expect(withWatched([movie(3), movie(2)], movie(3, 9), 10)).toEqual([movie(3, 9), movie(2)]);
    expect(withWatched([movie(3), { key: show(2).key, kind: 'movie', updated: 2 }], show(2, 9), 10)).toEqual([show(2, 9), movie(3)]);
  });

  it('changes nothing when the entry leads already, the same in every field', () => {
    expect(withWatched([movie(3), movie(2)], movie(3), 10)).toBeNull();
    expect(withWatched([movie(3), movie(2)], movie(2), 10)).toEqual([movie(2), movie(3)]);
    expect(withWatched([{ key: movie(3).key, kind: 'series', updated: 3 }], movie(3), 10)).toEqual([movie(3)]);
  });

  it('keeps at most the cap, dropping the ones played longest ago', () => {
    const full = [movie(4), movie(3), movie(2), movie(1)];
    expect(withWatched(full, movie(5), 4)).toEqual([movie(5), movie(4), movie(3), movie(2)]);
    // One played again frees its old place: nothing else goes.
    expect(withWatched(full, movie(1, 6), 4)).toEqual([movie(1, 6), movie(4), movie(3), movie(2)]);
    // A list already past the cap (a newer app's) comes back to it.
    expect(withWatched(full, movie(5), 2)).toEqual([movie(5), movie(4)]);
  });

  it('keeps each key once, the newest first, within the cap (property)', () => {
    const entry = fc.record({ key: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), kind: fc.constantFrom('movie' as const, 'series' as const), updated: fc.nat(9) });
    fc.assert(
      fc.property(fc.array(entry, { maxLength: 30 }), fc.integer({ min: 1, max: 5 }), (plays, cap) => {
        let list: WatchedEntry[] = [];
        for (const play of plays) list = withWatched(list, play, cap) ?? list;
        const keys = list.map((w) => w.key);
        expect(list.length).toBeLessThanOrEqual(cap);
        expect(new Set(keys).size).toBe(keys.length);
        // The keys played last, newest first.
        const last: string[] = [];
        for (let i = plays.length - 1; i >= 0 && last.length < cap; i -= 1) if (last.indexOf(plays[i]!.key) === -1) last.push(plays[i]!.key);
        expect(keys).toEqual(last);
        if (plays.length > 0) expect(list[0]).toEqual(plays[plays.length - 1]);
      }),
    );
  });
});
