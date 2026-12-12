/**
 * `pnpm admin:setup` (RELAY step 94a3; docs/runbooks/admin.md): prints a one-time setup token for
 * the admin panel's /setup page. Run on Omar's PC with the admin database owner's URL in
 * `ADMIN_MIGRATE_URL` (or in apps/admin/.env). The token is printed once and never stored; it
 * works for an hour, and a new run replaces it.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { issueSetupToken } from '../src/server/setup-token';

const envFile = path.resolve(import.meta.dirname, '..', '.env');
if (process.env.ADMIN_MIGRATE_URL === undefined && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.ADMIN_MIGRATE_URL ?? '';
if (url === '') {
  console.error('pnpm admin:setup needs ADMIN_MIGRATE_URL: the admin database owner’s URL (docs/runbooks/admin.md).');
  process.exit(2);
}

const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
await client.connect();
try {
  const issued = await issueSetupToken((sql, values) => client.query(sql, values), Date.now());
  console.log('The admin panel’s setup token (shown once; it works until', issued.expiresAt.toISOString(), '):');
  console.log('');
  console.log(`  ${issued.token}`);
  console.log('');
  console.log('Open /setup on the panel and paste it there.');
  if (issued.factors > 0) console.log(`${issued.factors} passkey(s) or authenticator app(s) are enrolled already: the token adds new ones, and removes none.`);
} finally {
  await client.end();
}
