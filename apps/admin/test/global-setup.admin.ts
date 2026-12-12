import { createRequire } from 'node:module';
import path from 'node:path';
import type * as Pg from 'pg';
import type { TestProject } from 'vitest/node';
import { ADMIN, MAIN_TEST_DATABASE, prisma, serverUrl, TEST_DATABASE, webPrisma, withDatabase } from './admin-db';

// Vitest resolves a global setup's bare imports from the root, which has no `pg`: load apps/admin's.
const pg = createRequire(path.join(ADMIN, 'package.json'))('pg') as typeof Pg;

declare module 'vitest' {
  export interface ProvidedContext {
    /** The fresh admin test database, migrated from apps/admin/prisma/migrations, as its owner. */
    adminDatabaseUrl: string;
    /** The fresh main database, migrated from apps/web/prisma/migrations, as its owner (`asRole` reads it as `lablo_admin`). */
    mainDatabaseUrl: string;
  }
}

/**
 * `pnpm test:admin` (RELAY step 94a2): drops and creates `lablo_admin_test` on the
 * ADMIN_MIGRATE_URL server, then applies every admin migration to it. Since step 94b1 it does
 * the same for `lablo_admin_test_main` with apps/web's migrations, the main database the desk
 * reads. A failure here fails the run.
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
    for (const name of [TEST_DATABASE, MAIN_TEST_DATABASE]) {
      await owner.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await owner.query(`CREATE DATABASE ${name}`);
    }
  } finally {
    await owner.end();
  }
  const url = withDatabase(server, TEST_DATABASE);
  const deploy = prisma(['migrate', 'deploy'], url);
  if (deploy.status !== 0) throw new Error(`prisma migrate deploy failed (${deploy.status}):\n${deploy.output}`);
  project.provide('adminDatabaseUrl', url);
  const mainUrl = withDatabase(server, MAIN_TEST_DATABASE);
  const mainDeploy = webPrisma(['migrate', 'deploy'], mainUrl);
  if (mainDeploy.status !== 0) throw new Error(`prisma migrate deploy (apps/web) failed (${mainDeploy.status}):\n${mainDeploy.output}`);
  project.provide('mainDatabaseUrl', mainUrl);
}
