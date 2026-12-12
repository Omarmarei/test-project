import { createRequire } from 'node:module';
import path from 'node:path';
import type * as Pg from 'pg';
import { ADMIN, prisma, serverUrl, withDatabase } from '../test/admin-db';
import { E2E_DATABASE, ownerUrl, RUNTIME_ROLE } from './admin-e2e';

// Playwright resolves a global setup's bare imports from the root, which has no `pg`: load apps/admin's.
const pg = createRequire(path.join(ADMIN, 'package.json'))('pg') as typeof Pg;

async function onServer(sql: string): Promise<void> {
  const owner = new pg.Client({ connectionString: withDatabase(serverUrl(), 'postgres'), connectionTimeoutMillis: 5000 });
  try {
    await owner.connect();
  } catch (error) {
    throw new Error(`pnpm e2e:admin: no database answers at ADMIN_MIGRATE_URL; start it with \`pnpm web:db\` (${String(error)})`);
  }
  try {
    await owner.query(sql);
  } finally {
    await owner.end();
  }
}

/**
 * `pnpm e2e:admin` (RELAY step 94a5): drops and creates `lablo_admin_e2e` on the ADMIN_MIGRATE_URL
 * server and applies every admin migration to it (`next start` is up already; it connects on its
 * first query). Then it lets `lablo_admin_app` log in, which the panel's env check insists on and
 * the migration leaves off (Omar sets its password by hand), and takes that back afterwards.
 *
 * A role belongs to the whole server: while a run is on, `pnpm test:admin`'s role checks on the
 * same server fail (`rolcanlogin`). Run the two one after the other, as CI's `admin` job does.
 */
export default async function setup(): Promise<() => Promise<void>> {
  await onServer(`DROP DATABASE IF EXISTS ${E2E_DATABASE} WITH (FORCE)`);
  await onServer(`CREATE DATABASE ${E2E_DATABASE}`);
  const deploy = prisma(['migrate', 'deploy'], ownerUrl());
  if (deploy.status !== 0) throw new Error(`prisma migrate deploy failed (${deploy.status}):\n${deploy.output}`);
  await onServer(`ALTER ROLE ${RUNTIME_ROLE} LOGIN`);
  return async () => {
    await onServer(`ALTER ROLE ${RUNTIME_ROLE} NOLOGIN`);
  };
}
