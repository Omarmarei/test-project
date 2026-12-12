import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';

/**
 * The main database as the admin panel reads it (RELAY step 94b1): apps/web's generated client
 * over `DATABASE_URL`, which logs in as `lablo_admin` (`readAdminEnv` checks it). One client per
 * URL per process, kept on `globalThis` so that Next's dev reloads don't open a new pool each
 * time; the connect timeout is the site's and the panel's (2 s).
 */
export type MainDb = PrismaClient;

/** A client of its own for `url`, kept nowhere: the tests seed their rows with one, as the database's owner. */
export function createMainDb(url: string): MainDb {
  return createDb(url);
}

const kept = globalThis as typeof globalThis & { labloAdminMainDb?: { url: string; client: MainDb } };

/** The process's client for `url` (a new one if the URL changed). */
export function mainDb(url: string): MainDb {
  if (kept.labloAdminMainDb?.url !== url) {
    const old = kept.labloAdminMainDb?.client;
    kept.labloAdminMainDb = { url, client: createDb(url) };
    void old?.$disconnect();
  }
  return kept.labloAdminMainDb.client;
}
