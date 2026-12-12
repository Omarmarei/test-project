import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * Helpers for `pnpm test:admin` (vitest.admin.config.ts, RELAY step 94a2): the admin database the
 * tests run against, and the Prisma CLI.
 */

export const ADMIN = path.resolve(import.meta.dirname, '..');

/**
 * The database each `pnpm test:admin` run drops, creates and migrates from scratch:
 * `LABLO_ADMIN_TEST_DATABASE` gives two runs on one server a database each. Only a
 * `lablo_admin_test` name is taken, so a run can never drop a development database.
 */
export const TEST_DATABASE = testDatabase(process.env.LABLO_ADMIN_TEST_DATABASE);

function testDatabase(name: string | undefined): string {
  if (name === undefined || name === '') return 'lablo_admin_test';
  if (!/^lablo_admin_test_[a-z0-9_]{1,30}$/.test(name)) throw new Error(`LABLO_ADMIN_TEST_DATABASE must be lablo_admin_test_ and lower-case letters, digits or _: ${name}`);
  return name;
}

/** The panel's login on its own database (the first migration makes it). */
export const RUNTIME_ROLE = 'lablo_admin_app';

/** The owner's URL, ADMIN_MIGRATE_URL, from the environment (CI) or else from apps/admin/.env. */
export function serverUrl(): string {
  const envFile = path.join(ADMIN, '.env');
  if (process.env.ADMIN_MIGRATE_URL === undefined && existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.ADMIN_MIGRATE_URL;
  if (url === undefined || url === '') {
    throw new Error('pnpm test:admin needs a database: `pnpm web:db`, then copy apps/admin/.env.example to apps/admin/.env');
  }
  return url;
}

/** The same server and user, another database. */
export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export interface CliResult {
  status: number | null;
  output: string;
}

/** Runs the Prisma CLI in apps/admin against `databaseUrl`, as its owner. */
export function prisma(args: string[], databaseUrl: string): CliResult {
  const bin = createRequire(path.join(ADMIN, 'package.json')).resolve('prisma/build/index.js');
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: ADMIN,
    env: { ...process.env, ADMIN_MIGRATE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' },
    encoding: 'utf8',
    timeout: 120_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}
