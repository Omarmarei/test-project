/**
 * What the site stores, against what its plans hold (RELAY step 98d2): the daily job reads it,
 * keeps it in `JobRun.counts` and pushes a warning when a share passes 50% or 80% (daily-pushes.ts).
 * Past its 1 GB Neon's free plan takes no new row; past its 10 GB R2 bills each GB.
 */
import type { PrismaClient } from '../generated/prisma/client';

/** Neon's free plan: bytes a project. */
export const DATABASE_CAP = 1_000_000_000;
/** R2's free part: bytes an account. */
export const BLOBS_CAP = 10_000_000_000;
/** The shares that warn, in percent. */
export const STORED_WARN_PERCENT = [50, 80] as const;

/** Bytes (a type, so `JobRun.counts` takes it as JSON). */
export type Stored = {
  /** The whole database. */
  readonly database: number;
  /** Of it, the telemetry table with its indexes. */
  readonly telemetry: number;
  /** The backups and the sync slots in the blob store, by their rows. */
  readonly blobs: number;
};

/** The highest share of `STORED_WARN_PERCENT` that `bytes` of `cap` reaches, or 0. */
export function storedLevel(bytes: number, cap: number): number {
  return STORED_WARN_PERCENT.filter((percent) => bytes * 100 >= cap * percent).pop() ?? 0;
}

/** Reads the sizes now. */
export async function readStored(client: Pick<PrismaClient, '$queryRaw'>): Promise<Stored> {
  const rows = await client.$queryRaw<{ database: bigint; telemetry: bigint; blobs: bigint }[]>`
    SELECT pg_database_size(current_database())::bigint AS "database",
      pg_total_relation_size('"TelemetryEvent"')::bigint AS "telemetry",
      ((SELECT coalesce(sum("size"), 0) FROM "Backup") + (SELECT coalesce(sum("size"), 0) FROM "SyncSlot"))::bigint AS "blobs"`;
  const row = rows[0]!;
  return { database: Number(row.database), telemetry: Number(row.telemetry), blobs: Number(row.blobs) };
}
