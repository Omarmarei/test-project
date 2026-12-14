import { describe, expect, it } from 'vitest';
import { headerSlot } from './header-slot';

// RELAY step 72b: the live header's meta slot holds one thing (Arabic with Larger text has room for one).

describe('headerSlot', () => {
  it('shows Ramadan’s countdown first, then the licence’s chip, then the Hijri date, else the meta line', () => {
    expect(headerSlot(true, 'chip', true)).toBe('countdown');
    expect(headerSlot(true, 'none', false)).toBe('countdown');
    expect(headerSlot(true, 'none', true)).toBe('countdown');
    expect(headerSlot(true, 'chip', false)).toBe('countdown');
    expect(headerSlot(false, 'chip', true)).toBe('licence');
    expect(headerSlot(false, 'chip', false)).toBe('licence');
    expect(headerSlot(false, 'none', true)).toBe('hijri');
    expect(headerSlot(false, 'none', false)).toBe('meta');
  });

  it('puts the licence’s last week before Ramadan’s countdown (step 96h1, ux-pass T1)', () => {
    expect(headerSlot(true, 'urgent', true)).toBe('licence');
    expect(headerSlot(true, 'urgent', false)).toBe('licence');
    expect(headerSlot(false, 'urgent', true)).toBe('licence');
    expect(headerSlot(false, 'urgent', false)).toBe('licence');
  });
});
