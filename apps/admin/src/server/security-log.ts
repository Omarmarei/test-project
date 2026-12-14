/**
 * The security page's sessions and sign-in history (RELAY step 94h4; docs/design/admin-panel.md
 * §12), read as the panel's runtime role. Read only: ending sessions stays with "Sign out" and
 * "Sign out everywhere" (`security.ts`).
 *
 * A session is named on the page by a short tag, the first characters of its token's hash, so a
 * history row can be matched to the session it signed in. The hash is not the cookie (the cookie's
 * token is never stored, `factors.ts`), and the page never gets the whole hash.
 */
import type { AdminDb } from './db';
import type { SessionState } from './session';
import { sessionState } from './session';

/** The newest rows each list shows. */
export const SECURITY_ROWS = 50;
/** How many of the hash's characters name a session on the page. */
export const SESSION_TAG_LENGTH = 6;
/** The audit's sign-in actions, as `attempts.ts`, `sign-in.ts` and `security.ts` write them. */
export const HISTORY_ACTIONS: readonly string[] = ['login', 'stepup', 'setup', 'signout', 'signout.everywhere', 'factor.add'];

/** The tag that names a session on the page. */
export function sessionTag(tokenHash: string): string {
  return tokenHash.slice(0, SESSION_TAG_LENGTH);
}

export interface SessionLine {
  readonly tag: string;
  /** How it signed in: passkey, totp or recovery. */
  readonly factor: string;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly stepUpAt: Date | null;
  readonly endedAt: Date | null;
  readonly state: SessionState;
  /** The session reading the page. */
  readonly current: boolean;
}

/** The newest sessions, newest first, each with its state now. */
export async function sessionLines(db: AdminDb, currentHash: string, now: number): Promise<SessionLine[]> {
  const rows = await db.adminSession.findMany({ orderBy: [{ createdAt: 'desc' }, { tokenHash: 'asc' }], take: SECURITY_ROWS });
  return rows.map((row) => ({
    tag: sessionTag(row.tokenHash),
    factor: row.factor,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    stepUpAt: row.stepUpAt,
    endedAt: row.endedAt,
    state: sessionState(row, now),
    current: row.tokenHash === currentHash,
  }));
}

export interface HistoryLine {
  readonly at: Date;
  readonly action: string;
  /** The factor's kind (passkey, totp, recovery), if the row names one. */
  readonly kind: string | null;
  /** `ok`, `refused` or `failed`: a change's `start` row is left out. */
  readonly outcome: string;
  /** A refusal's reason (`wrong`, `locked`, `closed`, a setup's step) or a failure's error name. */
  readonly reason: string | null;
  /** A passkey's name, once it is added. */
  readonly label: string | null;
  /** How many sessions "Sign out everywhere" ended. */
  readonly ended: number | null;
  /** The session it signed in, stepped up or signed out; null when none was. */
  readonly tag: string | null;
}

/** A field of an audit row's JSON, when it is an object holding one of that type. */
function jsonField(json: unknown, key: string): unknown {
  return json !== null && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>)[key] : undefined;
}

/** The newest sign-ins, step-ups, setups, sign-outs and factors added, newest first. */
export async function signInHistory(db: AdminDb): Promise<HistoryLine[]> {
  const rows = await db.adminAudit.findMany({
    where: { action: { in: [...HISTORY_ACTIONS] }, outcome: { not: 'start' } },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: SECURITY_ROWS,
    select: { at: true, action: true, target: true, outcome: true, reason: true, after: true, sessionHash: true },
  });
  return rows.map((row) => {
    const label = jsonField(row.after, 'label');
    const ended = jsonField(row.after, 'ended');
    return {
      at: row.at,
      action: row.action,
      kind: row.target,
      outcome: row.outcome,
      reason: row.reason,
      label: typeof label === 'string' ? label : null,
      ended: typeof ended === 'number' ? ended : null,
      tag: row.sessionHash === null ? null : sessionTag(row.sessionHash),
    };
  });
}
