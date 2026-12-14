import type { LicenceView } from './licence-schedule';

/**
 * The live header's countdown (RELAY step 72b; PLAN-2 §2: "A countdown shows from day 1, so the
 * lock is never a surprise"): a trial's days from its first day to its last, and a 1-year pass's
 * in its last `PASS_NOTICE_DAYS` ("When a pass runs out, the countdown shows again"). Lifetime,
 * the lock and a TV where the lock is off show none.
 *
 * The days are the time left rounded up: day 1 of a 42-day trial reads 42, its last day 1. The
 * time left counts on the trusted clock (the TV's clock plus the view's `ahead`), so a clock set
 * back adds no days. Past the end the chip goes: the worker's run at the state's change locks the
 * TV (72c's card).
 *
 * Main-bundle code.
 */

/** A day, in ms. */
export const LICENCE_DAY_MS = 86_400_000;
/** A pass shows its countdown in its last 30 days. */
export const PASS_NOTICE_DAYS = 30;
/**
 * From 7 days left the chip turns the accent colour and takes the header's slot even during
 * Ramadan (RELAY step 96h1, ux-pass T1): a trial's last week, and a pass's.
 */
export const LICENCE_URGENT_DAYS = 7;

export interface LicenceChip {
  /** A trial reads "Free trial: 12 days", a pass "1-year pass: 12 days" (main's catalog, LiveApp.tsx). */
  readonly kind: 'trial' | 'pass';
  /** Whole days left, at least 1. */
  readonly days: number;
  /** `days` is `LICENCE_URGENT_DAYS` or fewer. */
  readonly urgent: boolean;
}

/** The whole days left to `view.ends` at `clock` (the TV's), on the trusted clock, rounded up; 0 past it or with no end. */
export function licenceDaysLeft(view: LicenceView, clock: number): number {
  if (view.ends === null) return 0;
  const left = view.ends - (clock + view.ahead);
  return left > 0 ? Math.ceil(left / LICENCE_DAY_MS) : 0;
}

/** The chip to show at `clock`, or null. */
export function licenceChip(view: LicenceView | null, clock: number): LicenceChip | null {
  if (view === null) return null;
  const days = licenceDaysLeft(view, clock);
  if (days === 0) return null;
  const urgent = days <= LICENCE_URGENT_DAYS;
  if (view.state === 'trial') return { kind: 'trial', days, urgent };
  return view.state === 'licensed' && days <= PASS_NOTICE_DAYS ? { kind: 'pass', days, urgent } : null;
}
