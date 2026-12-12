/**
 * The audit log (RELAY step 94a4; docs/design/admin-panel.md "Audit"): every write, reveal, login,
 * failure, factor change and sign-out, in `AdminAudit`. Rows are only ever added: the runtime role
 * holds no UPDATE or DELETE on the table, and a trigger refuses both (database.admin.test.ts).
 *
 * A change is two rows: `start`, with what it is about to do (`before`, `reason`), appended before
 * the change, then its outcome (`ok`, `failed` or `refused`, with `after`) pointing back at it. An
 * event that changes nothing of Omar's (a login, a refusal) is one row.
 */
import type { Prisma } from '../generated/prisma/client';
import type { AdminTx } from './db';

export type AuditOutcome = 'ok' | 'failed' | 'refused';

export interface AuditEntry {
  /** What was done: `login`, `stepup`, `factor.add`, `signout` ("voucher.reveal" from step 94b). */
  readonly action: string;
  /** What it was done to (an id, a hash or a factor's kind), if anything. */
  readonly target?: string | null;
  readonly before?: Prisma.InputJsonValue;
  readonly after?: Prisma.InputJsonValue;
  /** Why: Omar's reason for a write, or a refusal's reason. */
  readonly reason?: string | null;
  /** The signed-in session's token hash, if any. */
  readonly sessionHash?: string | null;
}

/** Appends one row and gives its id. */
async function append(db: AdminTx, entry: AuditEntry, outcome: AuditOutcome | 'start', at: number, startId: bigint | null): Promise<bigint> {
  const row = await db.adminAudit.create({
    data: {
      at: new Date(at),
      action: entry.action,
      target: entry.target ?? null,
      ...(entry.before === undefined ? {} : { before: entry.before }),
      ...(entry.after === undefined ? {} : { after: entry.after }),
      reason: entry.reason ?? null,
      outcome,
      startId,
      sessionHash: entry.sessionHash ?? null,
    },
    select: { id: true },
  });
  return row.id;
}

/** Records an event (a login, a failure, a sign-out, a refusal) as one row. */
export async function auditEvent(db: AdminTx, entry: AuditEntry, outcome: AuditOutcome, at: number): Promise<void> {
  await append(db, entry, outcome, at, null);
}

/** What a change ends as: its outcome, what it left (`after`), and its value for the caller. */
export interface ChangeEnd<T> {
  readonly outcome: AuditOutcome;
  readonly after?: Prisma.InputJsonValue;
  readonly value: T;
}

/**
 * Runs a change between two rows: `start` first (so a change the log can't record never runs),
 * then the outcome. A change that throws gets a `failed` row, and the error goes on.
 */
export async function audited<T>(db: AdminTx, entry: Omit<AuditEntry, 'after'>, now: () => number, change: () => Promise<ChangeEnd<T>>): Promise<T> {
  const startId = await append(db, entry, 'start', now(), null);
  let end: ChangeEnd<T>;
  try {
    end = await change();
  } catch (error) {
    await append(db, { ...entry, reason: error instanceof Error ? error.name : 'error' }, 'failed', now(), startId);
    throw error;
  }
  await append(db, { ...entry, ...(end.after === undefined ? {} : { after: end.after }) }, end.outcome, now(), startId);
  return end.value;
}
