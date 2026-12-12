import { createRequire } from 'node:module';
import path from 'node:path';
import type * as Pg from 'pg';
import type { TestProject } from 'vitest/node';
import { ADMIN, prisma, serverUrl, TEST_DATABASE, withDatabase } from './admin-db';

// Vitest resolves a global setup's bare imports from the root, which has no `pg`: load apps/admin's.
const pg = createRequire(path.join(ADMIN, 'package.json'))('pg') as typeof Pg;

declare module 'vitest' {
  export interface ProvidedContext {
    /** The fresh admin test database, migrated from apps/admin/prisma/migrations, as its owner. */
    adminDatabaseUrl: string;
  }
}

/**
 * `pnpm test:admin` (RELAY step 94a2): drops and creates `lablo_admin_test` on the
 * ADMIN_MIGRATE_URL server, then applies every admin migration to it. A failure here fails the
 * run. (Step 94b adds a main database migrated from apps/web's, for the panel's reads.)
 */
export default async function setup(project: TestProject): Promise<void> {
  const server = serverUrl();
  // The server's own `postgres` database: the URL's (the development one) may not exist yet.
  const owner = new pg.Client({ connectionString: withDatabase(server, 'postgres'), connectionTimeoutMillis: 5000 });
  try {
    await owner.connect();
  } catch (error) {
    throw new Error(`pnpm test:admin: no database answers at ADMIN_MIGRATE_URL; start it with \`pnpm web:db\` (${String(error)})`);
  }
  try {
    await owner.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
    await owner.query(`CREATE DATABASE ${TEST_DATABASE}`);
  } finally {
    await owner.end();
  }
  const url = withDatabase(server, TEST_DATABASE);
  const deploy = prisma(['migrate', 'deploy'], url);
  if (deploy.status !== 0) throw new Error(`prisma migrate deploy failed (${deploy.status}):\n${deploy.output}`);
  project.provide('adminDatabaseUrl', url);
}
