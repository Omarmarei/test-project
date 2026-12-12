import { createRequire } from 'node:module';
import path from 'node:path';
import type * as Pg from 'pg';
import { ADMIN, prisma, serverUrl, webPrisma, withDatabase } from '../test/admin-db';
import { E2E_DATABASE, MAIN_E2E_DATABASE, MAIN_ROLE, mainOwnerUrl, ownerUrl, RUNTIME_ROLE } from './admin-e2e';
import { seedDesk } from './desk-seed';

// Playwright resolves a global setup's bare imports from the root, which has no `pg`: load apps/admin's.
const pg = createRequire(path.join(ADMIN, 'package.json'))('pg') as typeof Pg;

/** Runs `work` with a client of `url`'s database as its owner. */
async function asOwnerOf(url: string, work: (client: Pg.Client) => Promise<void>): Promise<void> {
  const owner = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    await owner.connect();
  } catch (error) {
    throw new Error(`pnpm e2e:admin: no database answers at ADMIN_MIGRATE_URL; start it with \`pnpm web:db\` (${String(error)})`);
  }
  try {
    await work(owner);
  } finally {
    await owner.end();
  }
}

async function onServer(sql: string): Promise<void> {
  await asOwnerOf(withDatabase(serverUrl(), 'postgres'), async (client) => {
    await client.query(sql);
  });
}

/**
 * `pnpm e2e:admin` (RELAY steps 94a5, 94b1): drops and creates `lablo_admin_e2e` on the
 * ADMIN_MIGRATE_URL server and applies every admin migration to it (`next start` is up already; it
 * connects on its first query), and the same for `lablo_admin_e2e_main` with apps/web's
 * migrations, which it seeds with the desk walk's rows (`desk-seed.ts`). Then it lets
 * `lablo_admin_app` and `lablo_admin` log in, which the panel's env check insists on and the
 * migrations leave off (Omar sets their passwords by hand), and takes that back afterwards.
 *
 * A role belongs to the whole server: while a run is on, `pnpm test:admin`'s role checks and
 * `pnpm test:web`'s (`admin-role.web.test.ts`, `rolcanlogin`) fail on the same server. Run them one
 * after the other, as CI's `admin` job does.
 */
export default async function setup(): Promise<() => Promise<void>> {
  for (const database of [E2E_DATABASE, MAIN_E2E_DATABASE]) {
    await onServer(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await onServer(`CREATE DATABASE ${database}`);
  }
  const deploy = prisma(['migrate', 'deploy'], ownerUrl());
  if (deploy.status !== 0) throw new Error(`prisma migrate deploy failed (${deploy.status}):\n${deploy.output}`);
  const mainDeploy = webPrisma(['migrate', 'deploy'], mainOwnerUrl());
  if (mainDeploy.status !== 0) throw new Error(`prisma migrate deploy (apps/web) failed (${mainDeploy.status}):\n${mainDeploy.output}`);
  await asOwnerOf(mainOwnerUrl(), seedDesk);
  for (const role of [RUNTIME_ROLE, MAIN_ROLE]) await onServer(`ALTER ROLE ${role} LOGIN`);
  return async () => {
    for (const role of [RUNTIME_ROLE, MAIN_ROLE]) await onServer(`ALTER ROLE ${role} NOLOGIN`);
  };
}
