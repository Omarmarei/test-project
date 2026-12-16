import { describe, expect, it } from 'vitest';
import { countUse, dayUse, NO_USE, USE_FRAMES, USE_JOIN, USE_OPEN, USE_PER_DAY, USE_REPORT, USE_SLICE, USE_SLICE_MS } from './use';

const T0 = 1795000000000;

describe('the units of use (step 98d3)', () => {
  it("pins each by value: a unit is a hundred-thousandth of Workers Free's day", () => {
    expect({ USE_SLICE_MS, USE_SLICE, USE_FRAMES, USE_JOIN, USE_OPEN, USE_REPORT, USE_PER_DAY }).toEqual({
      USE_SLICE_MS: 10_000,
      USE_SLICE: 10,
      USE_FRAMES: 20,
      USE_JOIN: 4,
      USE_OPEN: 8,
      USE_REPORT: 100,
      USE_PER_DAY: 20_000,
    });
    // 13,000 GB-s is 10,400 slices of 128 MB: a slice costs a 10,400th of the day, no less than its units say.
    expect(USE_SLICE).toBeGreaterThanOrEqual(100_000 / (13_000 / (0.125 * (USE_SLICE_MS / 1000))));
  });

  it("keeps an address's worst day under a quarter of the plan's: its budget, and what 50 rooms hold untold", () => {
    expect(USE_PER_DAY + 50 * USE_REPORT).toBeLessThanOrEqual(25_000);
  });
});

describe('counting (step 98d3)', () => {
  it('counts a slice once, at its first event, and the next one from its first millisecond', () => {
    const first = countUse(NO_USE, T0, 0);
    expect(first).toEqual({ units: USE_SLICE, slice: T0 / USE_SLICE_MS, frames: 0 });
    expect(countUse(first, T0 + 9_999, 0)).toEqual(first);
    expect(countUse(first, T0 + 10_000, 0).units).toBe(2 * USE_SLICE);
    expect(countUse(first, T0 + 50_000, 0).units).toBe(2 * USE_SLICE);
  });

  it('counts 20 frames as a unit and carries the rest', () => {
    const start = countUse(NO_USE, T0, 0);
    const nineteen = countUse(start, T0, 0, 19);
    expect([nineteen.units, nineteen.frames]).toEqual([USE_SLICE, 19]);
    const more = countUse(nineteen, T0, 0, 2);
    expect([more.units, more.frames]).toEqual([USE_SLICE + 1, 1]);
    expect(countUse(start, T0, 0, 45)).toMatchObject({ units: USE_SLICE + 2, frames: 5 });
  });

  it('adds the units it is given', () => {
    expect(countUse(countUse(NO_USE, T0, USE_JOIN), T0, USE_JOIN).units).toBe(USE_SLICE + 2 * USE_JOIN);
  });
});

describe("an address's day, from the environment", () => {
  it('is lowered only by a whole number below it (test:relay)', () => {
    expect(dayUse({})).toBe(20_000);
    expect(dayUse({ LABLO_RELAY_DAY_USE: '100' })).toBe(100);
    for (const bad of ['20000', '20001', '0', '-5', '1.5', 'abc', '']) expect(dayUse({ LABLO_RELAY_DAY_USE: bad }), bad).toBe(20_000);
  });
});
