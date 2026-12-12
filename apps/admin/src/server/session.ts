/**
 * The panel's sessions (RELAY step 94a3; docs/design/admin-panel.md "Sessions"): the rules, kept
 * free of the database so the tests drive them with plain rows. `factors.ts` stores them.
 *
 * - The cookie holds 32 random bytes; the database keeps only their SHA-256 (`AdminSession.tokenHash`).
 * - A session lasts 8 hours at most and ends after 30 minutes without a request.
 * - A write or a reveal needs a step-up (a passkey tap or a TOTP code) within the last 5 minutes.
 *
 * Signing out ends the row (`endedAt`) and the cookie (`clearedSessionCookie`); "Sign out
 * everywhere" ends every row. The Origin check and the one wrapper are in `guard.ts` (94a4).
 */

/** `__Host-`: the browser takes it only Secure, from this exact host, for Path=/ (no Domain). */
export const SESSION_COOKIE = '__Host-lablo_admin';
export const SESSION_MAX_MS = 8 * 60 * 60_000;
export const SESSION_IDLE_MS = 30 * 60_000;
export const STEP_UP_MS = 5 * 60_000;

/** How a session signed in. */
export type SessionFactor = 'passkey' | 'totp' | 'recovery';

/** The columns of `AdminSession` these rules read. */
export interface SessionRow {
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly stepUpAt: Date | null;
  readonly endedAt: Date | null;
}

export type SessionState = 'live' | 'ended' | 'expired' | 'idle';

/** Whether a stored session still signs its cookie in at `now`. */
export function sessionState(row: SessionRow, now: number): SessionState {
  if (row.endedAt !== null) return 'ended';
  if (now - row.createdAt.getTime() >= SESSION_MAX_MS) return 'expired';
  if (now - row.lastSeenAt.getTime() >= SESSION_IDLE_MS) return 'idle';
  return 'live';
}

/** Whether the session stepped up within the last 5 minutes (a tap or a code at `now` counts). */
export function steppedUp(row: Pick<SessionRow, 'stepUpAt'>, now: number): boolean {
  if (row.stepUpAt === null) return false;
  const age = now - row.stepUpAt.getTime();
  return age >= 0 && age < STEP_UP_MS;
}

/** Thrown by `requireStepUp`: the page asks for a passkey tap or a TOTP code, then tries again. */
export class StepUpNeeded extends Error {
  constructor() {
    super('a fresh passkey tap or TOTP code is needed');
    this.name = 'StepUpNeeded';
  }
}

/** Throws `StepUpNeeded` unless the session stepped up within the last 5 minutes. */
export function requireStepUp(row: Pick<SessionRow, 'stepUpAt'>, now: number): void {
  if (!steppedUp(row, now)) throw new StepUpNeeded();
}

/** The cookie's attributes (Next's `cookies().set` options). It ends with the session's longest life. */
export function sessionCookie(token: string): {
  name: string;
  value: string;
  httpOnly: true;
  secure: true;
  sameSite: 'strict';
  path: '/';
  maxAge: number;
} {
  return { name: SESSION_COOKIE, value: token, httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: SESSION_MAX_MS / 1000 };
}

/**
 * The cookie that ends the session's cookie in the browser: the same `__Host-` attributes (a
 * browser drops a `__Host-` cookie set without Secure or Path=/, so Next's bare `delete` could
 * leave the old one), no value, and no life left.
 */
export function clearedSessionCookie(): ReturnType<typeof sessionCookie> {
  return { ...sessionCookie(''), maxAge: 0 };
}
