import { createRequire } from 'node:module';
import path from 'node:path';
import type * as Pg from 'pg';
import { releaseRow } from '../test/config-release';
import { E2E_BOOK_DATABASE, E2E_DATABASE, E2E_LOCKED_COUNTRY, prisma, serverUrl, WEB, withDatabase } from '../test/web-db';

// The root has no `pg`: load apps/web's.
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as typeof Pg;

/**
 * `pnpm e2e:web` (RELAY step 31b): drops and creates `lablo_e2e` on the DATABASE_URL server, then
 * applies every migration to it; the same for the price book's server's `lablo_e2e_book` (step
 * 94e1). The `next start`s are already up (each connects on its first query).
 */
export default async function setup(): Promise<void> {
  const server = serverUrl();
  const admin = new pg.Client({ connectionString: server, connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(`pnpm e2e:web: no database answers at DATABASE_URL; start it with \`pnpm web:db\` (${String(error)})`);
  }
  const databases = [E2E_DATABASE, E2E_BOOK_DATABASE];
  try {
    for (const database of databases) {
      await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${database}`);
    }
  } finally {
    await admin.end();
  }
  for (const database of databases) {
    const deploy = prisma(['migrate', 'deploy'], withDatabase(server, database));
    if (deploy.status !== 0) throw new Error(`prisma migrate deploy on ${database} failed (${deploy.status}):\n${deploy.output}`);
  }
  await seedRelease(withDatabase(server, E2E_BOOK_DATABASE));
}

/**
 * The live config's release (step 94f1, review line 11), in the price book's database only, before
 * that server's first read: it locks Saudi Arabia (`E2E_LOCKED_COUNTRY`) from a day ago. The first two
 * servers' `lablo_e2e` holds no release, so they serve the bundled file. apps/web/e2e/live-config.spec.ts
 * reads the row back.
 */
async function seedRelease(url: string): Promise<void> {
  const row = releaseRow({ licence: { rules: [{ id: 'e2e-lock', match: { countries: [E2E_LOCKED_COUNTRY] }, lock: true, from: Date.now() - 86_400_000 }] } });
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('INSERT INTO "ConfigRelease" ("id", "doc", "sig", "issuedAt", "expiresAt", "keyId", "note") VALUES ($1, $2, $3, $4, $5, $6, $7)', [
      row.id,
      row.doc,
      row.sig,
      row.issuedAt,
      row.expiresAt,
      row.keyId,
      'e2e: the lock on in one country',
    ]);
  } finally {
    await client.end();
  }
}
