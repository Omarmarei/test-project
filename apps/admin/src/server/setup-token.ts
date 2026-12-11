/**
 * `pnpm admin:setup`'s work (RELAY step 94a3; docs/design/admin-panel.md "Login layers"): on Omar's
 * PC, as the admin database's owner (`ADMIN_MIGRATE_URL`; the panel's own role may only read and
 * delete the token), it replaces any earlier token with a new one that works for an hour, and
 * gives it to be printed once. Only its hash is stored. /setup takes it to enrol the first passkey
 * and authenticator app, then deletes it.
 *
 * The owner's login is the root of trust anyway, so the command also works after factors exist:
 * it is how Omar gets back in with every factor and recovery code lost.
 */
import { newToken, secretHash } from './secrets';

export const SETUP_TOKEN_MS = 60 * 60_000;

/** A query on the owner's connection (node-postgres's `client.query`). */
export type OwnerQuery = (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

export interface SetupIssued {
  readonly token: string;
  readonly expiresAt: Date;
  /** Passkeys and authenticator apps already enrolled (the token adds to them; it removes none). */
  readonly factors: number;
}

export async function issueSetupToken(query: OwnerQuery, now: number): Promise<SetupIssued> {
  const token = newToken();
  const expiresAt = new Date(now + SETUP_TOKEN_MS);
  await query('BEGIN');
  try {
    await query('DELETE FROM "AdminSetup"');
    // As UTC text: node-postgres sends a Date in the PC's own zone, and a `timestamp` column (no
    // zone, read by Prisma as UTC) would drop the offset, so in Cairo the token would last 3 hours.
    await query('INSERT INTO "AdminSetup" ("tokenHash", "createdAt", "expiresAt") VALUES ($1, $2, $3)', [secretHash(token), new Date(now).toISOString(), expiresAt.toISOString()]);
    const { rows } = await query('SELECT (SELECT count(*) FROM "AdminPasskey")::int + (SELECT count(*) FROM "AdminTotp")::int AS n');
    await query('COMMIT');
    return { token, expiresAt, factors: Number(rows[0]?.n ?? 0) };
  } catch (error) {
    await query('ROLLBACK');
    throw error;
  }
}
