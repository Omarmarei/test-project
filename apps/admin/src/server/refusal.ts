/**
 * What the one wrapper (`guard.ts`, RELAY step 94a4) answers instead of running an action. Pure,
 * with no imports, so the client forms can read it too.
 *
 * - `origin`: the request's Origin isn't the panel's own (`LABLO_ADMIN_ORIGIN`), or is missing.
 * - `session`: no live session signs this request in; the form goes to /login.
 * - `stepup`: a write or a reveal needs a passkey tap or a TOTP code within the last 5 minutes.
 */
export type Refusal = 'origin' | 'session' | 'stepup';

export interface Refused {
  readonly ok: false;
  readonly refused: Refusal;
}

/** Whether an action's answer is the wrapper's refusal (an action's own refusals carry other reasons). */
export function isRefused(value: unknown): value is Refused {
  if (typeof value !== 'object' || value === null) return false;
  const answer = value as { ok?: unknown; refused?: unknown };
  return answer.ok === false && (answer.refused === 'origin' || answer.refused === 'session' || answer.refused === 'stepup');
}
