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

/** apps/web, whose migrations make the main database (step 94b1). */
export const WEB = path.resolve(ADMIN, '..', 'web');

/** The main database each run makes beside the admin one (step 94b1): the same name and `_main`. */
export const MAIN_TEST_DATABASE = `${TEST_DATABASE}_main`;

/** The panel's role on the main database: apps/web's migration `20261211130000_lablo_admin_role` makes it, with no login. */
export const MAIN_ROLE = 'lablo_admin';

/**
 * The owner's URL with every session set to `role` at its start (`options=-c role=…`): the
 * tests read the main database as `lablo_admin` without giving it a login, which
 * `pnpm test:web`'s role test would see on the same server (`rolcanlogin`).
 */
export function asRole(url: string, role: string = MAIN_ROLE): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role}`);
  return parsed.toString();
}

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

/** Runs apps/web's Prisma CLI against `databaseUrl` (the main database), as its owner. */
export function webPrisma(args: string[], databaseUrl: string): CliResult {
  const bin = createRequire(path.join(WEB, 'package.json')).resolve('prisma/build/index.js');
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: WEB,
    env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' },
    encoding: 'utf8',
    timeout: 120_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}
