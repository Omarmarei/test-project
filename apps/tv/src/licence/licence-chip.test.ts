import { describe, expect, it } from 'vitest';
import type { LicenceView } from './licence-schedule';
import { LICENCE_DAY_MS, LICENCE_URGENT_DAYS, PASS_NOTICE_DAYS, licenceChip, licenceDaysLeft } from './licence-chip';

// RELAY step 72b: the live header's countdown, from the licence's view and the live screen's clock.

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

function view(state: LicenceView['state'], fields: Partial<LicenceView> = {}): LicenceView {
  return { state, ends: null, reason: null, seats: 0, household: false, ahead: 0, ...fields };
}

describe('licenceDaysLeft', () => {
  it('keeps its day and the pass’s notice by value: 24 h, 30 days', () => {
    expect(LICENCE_DAY_MS).toBe(DAY);
    expect(PASS_NOTICE_DAYS).toBe(30);
    expect(LICENCE_URGENT_DAYS).toBe(7);
  });

  it.each([
    ['a whole 42 days (day 1 of a trial)', 42 * DAY, 42],
    ['a minute under 42 days', 42 * DAY - 60_000, 42],
    ['41 days and a minute', 41 * DAY + 60_000, 42],
    ['exactly 41 days', 41 * DAY, 41],
    ['a day and a ms', DAY + 1, 2],
    ['exactly a day', DAY, 1],
    ['a ms (the last day)', 1, 1],
    ['none left', 0, 0],
    ['past the end', -DAY, 0],
  ])('%s left: %i days', (_name, left, days) => {
    expect(licenceDaysLeft(view('trial', { ends: T0 + left }), T0)).toBe(days);
  });

  it('counts on the trusted clock: the TV’s clock plus how far the worker’s was ahead', () => {
    // The TV's clock set back 10 days: the worker's trusted time was 10 days ahead of it.
    expect(licenceDaysLeft(view('trial', { ends: T0 + 12 * DAY, ahead: 10 * DAY }), T0 - 10 * DAY)).toBe(12);
    // A day later on the TV's own clock: a day less.
    expect(licenceDaysLeft(view('trial', { ends: T0 + 12 * DAY, ahead: 10 * DAY }), T0 - 9 * DAY)).toBe(11);
    // Behind (a few ms of the answer's way to main) counts too: 3 ms past the end on the TV's clock is 2 ms before it.
    expect(licenceDaysLeft(view('trial', { ends: T0 + DAY, ahead: -5 }), T0 + DAY + 3)).toBe(1);
    expect(licenceDaysLeft(view('trial', { ends: T0 + DAY, ahead: -5 }), T0 + DAY + 5)).toBe(0);
  });

  it('is 0 with no end', () => {
    expect(licenceDaysLeft(view('licensed'), T0)).toBe(0);
  });
});

describe('licenceChip', () => {
  it('shows a trial’s days from day 1 to its last', () => {
    expect(licenceChip(view('trial', { ends: T0 + 42 * DAY }), T0)).toEqual({ kind: 'trial', days: 42, urgent: false });
    expect(licenceChip(view('trial', { ends: T0 + 1 }), T0)).toEqual({ kind: 'trial', days: 1, urgent: true });
  });

  it('shows none for a trial past its end (the worker’s next run locks it)', () => {
    expect(licenceChip(view('trial', { ends: T0 }), T0)).toBeNull();
    expect(licenceChip(view('trial', { ends: T0 - DAY }), T0)).toBeNull();
  });

  it('shows a pass’s days (a voucher’s: decision 20) only in its last 30', () => {
    expect(licenceChip(view('licensed', { ends: T0 + 30 * DAY }), T0)).toEqual({ kind: 'pass', days: 30, urgent: false });
    expect(licenceChip(view('licensed', { ends: T0 + 30 * DAY + 1 }), T0)).toBeNull();
    expect(licenceChip(view('licensed', { ends: T0 + 365 * DAY }), T0)).toBeNull();
    expect(licenceChip(view('licensed', { ends: T0 + 2 * DAY }), T0)).toEqual({ kind: 'pass', days: 2, urgent: true });
  });

  it('marks the last week urgent: 7 days left and fewer, a trial’s and a pass’s (step 96h1, ux-pass T1)', () => {
    expect(licenceChip(view('trial', { ends: T0 + 7 * DAY }), T0)).toEqual({ kind: 'trial', days: 7, urgent: true });
    expect(licenceChip(view('trial', { ends: T0 + 7 * DAY + 1 }), T0)).toEqual({ kind: 'trial', days: 8, urgent: false });
    expect(licenceChip(view('licensed', { ends: T0 + 7 * DAY }), T0)).toEqual({ kind: 'pass', days: 7, urgent: true });
    expect(licenceChip(view('licensed', { ends: T0 + 8 * DAY }), T0)).toEqual({ kind: 'pass', days: 8, urgent: false });
    // On the trusted clock: a worker's clock 2 days ahead takes 9 days to 7.
    expect(licenceChip(view('trial', { ends: T0 + 9 * DAY, ahead: 2 * DAY }), T0)).toEqual({ kind: 'trial', days: 7, urgent: true });
  });

  it('shows none for a licence with no end (a One, a Home), locked, exempt or no state yet', () => {
    expect(licenceChip(view('licensed'), T0)).toBeNull();
    expect(licenceChip(view('locked', { reason: 'over' }), T0)).toBeNull();
    expect(licenceChip(view('exempt'), T0)).toBeNull();
    expect(licenceChip(null, T0)).toBeNull();
    // (A state with an end but neither a trial nor a licence shows none either.)
    expect(licenceChip(view('locked', { ends: T0 + DAY, reason: 'over' }), T0)).toBeNull();
    expect(licenceChip(view('exempt', { ends: T0 + DAY }), T0)).toBeNull();
  });
});
