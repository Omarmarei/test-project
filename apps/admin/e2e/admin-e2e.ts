import { createHash, randomBytes } from 'node:crypto';
import { adminSealKeyId, boxKeyPairFromSecretKey, sha256, toBase64Url, utf8 } from '@lablo/crypto';
import { AUD, EMAIL } from '../test/access-token';
import { serverUrl, withDatabase } from '../test/admin-db';

/**
 * `pnpm e2e:admin`'s settings (RELAY step 94a5; playwright.admin.config.ts, docs/runbooks/admin.md):
 * the built panel under `next start`, behind a stand-in Cloudflare Access team
 * (`access-stand-in.ts`), on a fresh admin database migrated by `global-setup.ts`.
 */

/** The panel's port. */
export const PANEL_PORT = Number(process.env.LABLO_ADMIN_E2E_PORT ?? 3201);
/** The stand-in Access team's port. */
export const ISSUER_PORT = Number(process.env.LABLO_ADMIN_E2E_ISSUER_PORT ?? 3202);

/**
 * The panel's origin as the browser sees it, and so `LABLO_ADMIN_ORIGIN`: WebAuthn's RP ID is
 * `localhost` (never `127.0.0.1`, which WebAuthn refuses as an RP ID). The server listens on
 * 127.0.0.1; Chromium sends `localhost` there.
 */
export const PANEL_ORIGIN = `http://localhost:${PANEL_PORT}`;

/** The stand-in team's origin: `LABLO_ACCESS_TEAM`, and its tokens' `iss` (a loopback origin passes off Vercel only). */
export const ISSUER_ORIGIN = `http://127.0.0.1:${ISSUER_PORT}`;

/**
 * The database each run drops, creates and migrates: `LABLO_ADMIN_E2E_DATABASE` gives two runs on
 * one server a database each. Only a `lablo_admin_e2e` name is taken, so a run never drops a
 * development database.
 */
export const E2E_DATABASE = e2eDatabase(process.env.LABLO_ADMIN_E2E_DATABASE);

function e2eDatabase(name: string | undefined): string {
  if (name === undefined || name === '') return 'lablo_admin_e2e';
  if (!/^lablo_admin_e2e_[a-z0-9_]{1,30}$/.test(name)) throw new Error(`LABLO_ADMIN_E2E_DATABASE must be lablo_admin_e2e_ and lower-case letters, digits or _: ${name}`);
  return name;
}

/**
 * The panel's `LABLO_MAIL_SECRET` (step 94b4): fixed for the run, so the seed can key the
 * reminders' address hashes the way the site does (`desk-seed.ts`). Derived, not written out: a
 * made-up value that only this test database ever sees.
 */
export const E2E_MAIL_SECRET = createHash('sha256').update('lablo admin e2e mail').digest('base64url');

/** The panel's login on its own database (apps/admin's first migration makes it, with no login). */
export const RUNTIME_ROLE = 'lablo_admin_app';

/** The main database the desk reads (step 94b1): migrated from apps/web's migrations and seeded (`desk-seed.ts`) each run. */
export const MAIN_E2E_DATABASE = `${E2E_DATABASE}_main`;

/** The panel's login on the main database (apps/web's migration `20261211130000_lablo_admin_role` makes it, with no login). */
export const MAIN_ROLE = 'lablo_admin';

/** The e2e database as its owner (ADMIN_MIGRATE_URL's user): the global setup and `pnpm admin:setup`. */
export function ownerUrl(): string {
  return withDatabase(serverUrl(), E2E_DATABASE);
}

/** The e2e main database as its owner: the global setup migrates and seeds it. */
export function mainOwnerUrl(): string {
  return withDatabase(serverUrl(), MAIN_E2E_DATABASE);
}

/** The same server and database as another user, with no password: the local and CI servers trust loopback logins. */
export function asUser(url: string, user: string): string {
  const parsed = new URL(url);
  parsed.username = user;
  parsed.password = '';
  return parsed.toString();
}

/**
 * The panel's env: every name `readAdminEnv` asks for, off Vercel (no alert topic: the alerts go
 * to the server's log). `DATABASE_URL` logs in as `lablo_admin` to the seeded main database, as
 * in production (the global setup lets the role log in for the run). `ADMIN_MIGRATE_URL`
 * is blanked: the run's own env (CI's job, or `next start` loading apps/admin/.env) would
 * otherwise hand the panel the owner's URL, which `readAdminEnv` refuses.
 */
/**
 * The panel's `ADMIN_SEAL_KEYS` in the walk (step 94d3): the dev pair `config/admin-seal.json` lists
 * (its secret half is test-only, as apps/admin/test/seal-keys.ts), which the site seals with off Vercel.
 */
function devSealKeys(): string {
  const pair = boxKeyPairFromSecretKey(sha256(utf8('lablo-admin-seal-dev-v1')));
  return JSON.stringify([{ id: adminSealKeyId(pair.publicKey), secretKey: toBase64Url(pair.secretKey) }]);
}

export function panelEnv(): Record<string, string> {
  const server = serverUrl();
  return {
    LABLO_ACCESS_TEAM: ISSUER_ORIGIN,
    LABLO_ACCESS_AUD: AUD,
    LABLO_ADMIN_EMAIL: EMAIL,
    DATABASE_URL: asUser(withDatabase(server, MAIN_E2E_DATABASE), MAIN_ROLE),
    ADMIN_DATABASE_URL: asUser(withDatabase(server, E2E_DATABASE), RUNTIME_ROLE),
    LABLO_ADMIN_ORIGIN: PANEL_ORIGIN,
    // A new key each run: the TOTP secrets it seals live only in this run's database.
    LABLO_ADMIN_TOTP_KEY: randomBytes(32).toString('hex'),
    // Off Vercel the mail is the memory sender: nothing leaves the PC.
    LABLO_MAIL_SECRET: E2E_MAIL_SECRET,
    ADMIN_MIGRATE_URL: '',
    ADMIN_SEAL_KEYS: devSealKeys(),
    NEXT_TELEMETRY_DISABLED: '1',
  };
}
