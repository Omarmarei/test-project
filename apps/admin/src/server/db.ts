import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';

/**
 * The panel's own database (RELAY step 94a3; apps/admin/prisma): Prisma 7's client over
 * node-postgres, logged in as `lablo_admin_app` (`ADMIN_DATABASE_URL`, which `readAdminEnv`
 * checks). One client per URL per process, kept on `globalThis` so that Next's dev reloads don't
 * open a new pool each time (the pattern of apps/web/src/server/db.ts).
 */

/** How long a new connection may take before the query fails (pg waits forever by default). */
export const CONNECT_TIMEOUT_MS = 2000;

export type AdminDb = PrismaClient;
/** The client inside `$transaction(async (tx) => …)`; an `AdminDb` is one too, outside a transaction. */
export type AdminTx = Prisma.TransactionClient;

export function createAdminDb(url: string): AdminDb {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: CONNECT_TIMEOUT_MS }) });
}

const kept = globalThis as typeof globalThis & { labloAdminDb?: { url: string; client: AdminDb } };

/** The process's client for `url` (a new one if the URL changed). */
export function adminDb(url: string): AdminDb {
  if (kept.labloAdminDb?.url !== url) {
    const old = kept.labloAdminDb?.client;
    kept.labloAdminDb = { url, client: createAdminDb(url) };
    void old?.$disconnect();
  }
  return kept.labloAdminDb.client;
}
