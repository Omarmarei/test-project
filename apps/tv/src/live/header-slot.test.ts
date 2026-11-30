import { describe, expect, it } from 'vitest';
import { headerSlot } from './header-slot';

// RELAY step 72b: the live header's meta slot holds one thing (Arabic with Larger text has room for one).

describe('headerSlot', () => {
  it('shows Ramadan’s countdown first, then the licence’s chip, then the Hijri date, else the meta line', () => {
    expect(headerSlot(true, true, true)).toBe('countdown');
    expect(headerSlot(true, false, false)).toBe('countdown');
    expect(headerSlot(true, false, true)).toBe('countdown');
    expect(headerSlot(true, true, false)).toBe('countdown');
    expect(headerSlot(false, true, true)).toBe('licence');
    expect(headerSlot(false, true, false)).toBe('licence');
    expect(headerSlot(false, false, true)).toBe('hijri');
    expect(headerSlot(false, false, false)).toBe('meta');
  });
});
