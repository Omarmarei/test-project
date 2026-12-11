import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

/**
 * The Prisma CLI's configuration for the admin database (RELAY step 94a2). Its migrations run as
 * the database's owner, `ADMIN_MIGRATE_URL`, from the environment or else from apps/admin/.env
 * (gitignored; copy .env.example). The panel itself logs in as `lablo_admin_app`
 * (`ADMIN_DATABASE_URL`) and never holds the owner's URL (src/server/env.ts).
 *
 * `prisma generate` needs no database: it runs on every `pnpm install`, the site's Vercel
 * install too, so nothing here may throw without the URL.
 */
const envFile = path.join(import.meta.dirname, '.env');
if (process.env.ADMIN_MIGRATE_URL === undefined && existsSync(envFile)) process.loadEnvFile(envFile);

const url = process.env.ADMIN_MIGRATE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(url === undefined ? {} : { datasource: { url } }),
});
