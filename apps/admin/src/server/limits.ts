/**
 * The login limits (RELAY step 94a4; docs/design/admin-panel.md "Hardening"), kept in the panel's
 * database: one `AdminFailure` row per failed sign-in or step-up. 10 failures of one factor kind
 * within an hour close that kind for an hour after the tenth. A closed kind isn't tried, so its
 * refusals add no rows, and it opens again on time.
 *
 * This sits beside the code lock (`factors.ts`: 5 wrong codes in a row lock TOTP and recovery
 * codes until a passkey sign-in), which a passkey sign-in lifts; these limits only time lifts.
 */
import type { AdminDb } from './db';

export type FactorKind = 'passkey' | 'totp' | 'recovery';

export const LIMIT_FAILURES = 10;
export const LIMIT_MS = 60 * 60_000;

/**
 * Until when a kind is closed, from its failures' times in ascending order; null when it is open
 * at `now`. A run of 10 within an hour closes it for an hour after the run's last failure.
 */
export function closedUntil(times: readonly number[], now: number): number | null {
  let until: number | null = null;
  for (let last = LIMIT_FAILURES - 1; last < times.length; last += 1) {
    const end = times[last] ?? 0;
    const first = times[last - LIMIT_FAILURES + 1] ?? 0;
    if (end - first >= LIMIT_MS) continue;
    const opens = end + LIMIT_MS;
    if (opens > now && (until === null || opens > until)) until = opens;
  }
  return until;
}

/** Whether `kind` is closed at `now`. Only the last two hours can hold a run that still closes it. */
export async function kindClosed(db: AdminDb, kind: FactorKind, now: number): Promise<boolean> {
  const rows = await db.adminFailure.findMany({ where: { kind, at: { gt: new Date(now - 2 * LIMIT_MS) } }, select: { at: true }, orderBy: { at: 'asc' } });
  return closedUntil(rows.map((row) => row.at.getTime()), now) !== null;
}

/** Records a failure of `kind`, and drops the rows too old to matter. */
export async function recordFailure(db: AdminDb, kind: FactorKind, now: number): Promise<void> {
  await db.adminFailure.create({ data: { kind, at: new Date(now) } });
  await db.adminFailure.deleteMany({ where: { at: { lte: new Date(now - 2 * LIMIT_MS) } } });
}
