import { describe, expect, it } from 'vitest';
import type { HijriDoc } from './hijri';
import { applyHijri, hijriOf, sameHijri } from './hijri';

describe('hijriOf (RELAY step 69f2)', () => {
  it('reads the defaults from a document without the field, or with no object in it', () => {
    for (const doc of [{ v: 9 }, null, 'x', { hijri: null }, { hijri: 'on' }, { hijri: 1 }]) expect(hijriOf(doc)).toEqual({});
  });

  it('reads the date shown and the adjust as stored, a copy with the defaults left out', () => {
    const stored = { show: true, adjust: -1 };
    const read = hijriOf({ hijri: stored });
    expect(read).toEqual(stored);
    expect(read).not.toBe(stored);
    expect(Object.keys(read)).toEqual(['show', 'adjust']);
    expect(hijriOf({ hijri: { adjust: 1 } })).toEqual({ adjust: 1 });
    expect(hijriOf({ hijri: { show: true } })).toEqual({ show: true });
  });

  it('reads anything else as its default: no field', () => {
    for (const show of [false, 'true', 1, null]) expect(hijriOf({ hijri: { show } })).toEqual({});
    for (const adjust of [0, 2, -2, 0.5, '1', null, Number.NaN]) expect(hijriOf({ hijri: { adjust } })).toEqual({});
    expect(hijriOf({ hijri: { show: true, adjust: 3, extra: 'x' } })).toEqual({ show: true });
  });

  it('reads only its own fields, not inherited ones', () => {
    const inherited = Object.create({ show: true, adjust: 1 }) as object;
    expect(hijriOf({ hijri: inherited })).toEqual({});
  });
});

describe('sameHijri (RELAY step 69f2)', () => {
  it('compares the two settings as read', () => {
    expect(sameHijri({}, {})).toBe(true);
    expect(sameHijri({ show: true }, { show: true })).toBe(true);
    expect(sameHijri({ show: true, adjust: -1 }, { show: true, adjust: -1 })).toBe(true);
    expect(sameHijri({ show: true }, {})).toBe(false);
    expect(sameHijri({}, { show: true })).toBe(false);
    expect(sameHijri({ adjust: 1 }, { adjust: -1 })).toBe(false);
    expect(sameHijri({ adjust: 1 }, {})).toBe(false);
    expect(sameHijri({}, { adjust: -1 })).toBe(false);
  });
});

describe('applyHijri (RELAY step 69f2)', () => {
  it('stores new settings as read back, and nothing for the stored ones again', () => {
    expect(applyHijri({ v: 9 }, { show: true })).toEqual({ show: true });
    expect(applyHijri({ v: 9, hijri: { show: true } }, { show: true, adjust: 1 })).toEqual({ show: true, adjust: 1 });
    expect(applyHijri({ v: 9, hijri: { show: true } }, { show: true })).toBeUndefined();
    // A value the app doesn't know is stored as its default.
    expect(applyHijri({ v: 9 }, { show: true, adjust: 2 as HijriDoc['adjust'] })).toEqual({ show: true });
  });

  it('takes the field out for the defaults, and writes nothing when there is none', () => {
    expect(applyHijri({ v: 9, hijri: { show: true } }, {})).toBeNull();
    expect(applyHijri({ v: 9, hijri: { adjust: -1 } }, { adjust: 0 as HijriDoc['adjust'] })).toBeNull();
    expect(applyHijri({ v: 9 }, {})).toBeUndefined();
    // A stored field that reads as the defaults goes too.
    expect(applyHijri({ v: 9, hijri: { show: 'yes' } }, {})).toBeNull();
  });
});
