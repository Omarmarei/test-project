import { describe, expect, it } from 'vitest';
import { countUse, dayUse, NO_USE, roomShare, USE_AWAKE_MS, USE_CUT, USE_CUT_MS, USE_FRAMES, USE_JOIN, USE_OPEN, USE_OUTPUT, USE_PER_DAY, USE_REPORT, USE_WATCH, USE_WATCH_MS } from './use';

describe('the units of use (steps 98d3 and 98d4)', () => {
  it("pins each by value: a unit is a hundred-thousandth of Workers Free's day", () => {
    expect({ USE_AWAKE_MS, USE_OUTPUT, USE_WATCH_MS, USE_WATCH, USE_CUT_MS, USE_CUT, USE_FRAMES, USE_JOIN, USE_OPEN, USE_REPORT, USE_PER_DAY }).toEqual({
      USE_AWAKE_MS: 1_040,
      USE_OUTPUT: 262_144,
      USE_WATCH_MS: 300_000,
      USE_WATCH: 2,
      USE_CUT_MS: 5_000,
      USE_CUT: 5,
      USE_FRAMES: 20,
      USE_JOIN: 4,
      USE_OPEN: 8,
      USE_REPORT: 100,
      USE_PER_DAY: 20_000,
    });
    // 13,000 GB-s of an object billed at 128 MB.
    expect(USE_AWAKE_MS).toBe((13_000 / 0.125 / 100_000) * 1000);
    expect(USE_CUT).toBe(Math.ceil(USE_CUT_MS / USE_AWAKE_MS));
  });

  it("gives each room a hundredth of its address's day as its own (step 98d4)", () => {
    expect([roomShare(USE_PER_DAY), roomShare(1000)]).toEqual([200, 10]);
  });

  it("keeps an address's worst day at 35% of the plan's: its budget, and 50 rooms' own share with what each holds untold", () => {
    expect(USE_PER_DAY + 50 * (roomShare(USE_PER_DAY) + USE_REPORT)).toBeLessThanOrEqual(35_000);
  });
});

describe('counting (step 98d3)', () => {
  it('counts 20 frames as a unit and carries the rest', () => {
    const nineteen = countUse(NO_USE, 0, 19);
    expect(nineteen).toEqual({ units: 0, frames: 19 });
    expect(countUse(nineteen, 0, 2)).toEqual({ units: 1, frames: 1 });
    expect(countUse(NO_USE, 0, 45)).toEqual({ units: 2, frames: 5 });
  });

  it('adds the units it is given', () => {
    expect(countUse(countUse(NO_USE, USE_JOIN), USE_JOIN)).toEqual({ units: 2 * USE_JOIN, frames: 0 });
  });
});

describe("an address's day, from the environment", () => {
  it('is lowered only by a whole number below it (test:relay)', () => {
    expect(dayUse({})).toBe(20_000);
    expect(dayUse({ LABLO_RELAY_DAY_USE: '100' })).toBe(100);
    for (const bad of ['20000', '20001', '0', '-5', '1.5', 'abc', '']) expect(dayUse({ LABLO_RELAY_DAY_USE: bad }), bad).toBe(20_000);
  });
});
