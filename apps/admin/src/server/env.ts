/**
 * The panel's env (RELAY step 94a1; docs/design/admin-panel.md "Admin env"). Read once per
 * process by `src/proxy.ts`; a problem makes every request answer 503, so a half-configured panel
 * never opens.
 *
 * The panel must never hold the keys that would let it sell or sign on its own: the licence
 * token's private key, Paymentwall's keys, or the config's signing seed (TV orders are signed only
 * on Omar's PC, decision 21). Finding any of them is a refusal too, whatever the variable's name
 * for the seed, which is recognised by its prefix.
 *
 * Its two database logins (RELAY step 94a2) must be the panel's own roles: a pasted owner's URL
 * would silently lift the main database's column grants, or the audit log's append-only guard.
 *
 * The sign-in (RELAY step 94a3) needs the panel's own origin, which is also the passkeys' RP ID,
 * and the key that seals the authenticator app's secret. On Vercel the ntfy topic is required too:
 * the code lock and every new factor alert Omar's phone.
 *
 * The admin seal's secret keys (RELAY step 94d1) are optional: until Omar sets them, codes are
 * still sealed and stored, and a reveal says the key isn't set.
 */
import type { AdminSealSecret } from '@lablo/crypto';
import { boxKeyPairFromSecretKey, fromBase64Url } from '@lablo/crypto';
import type { AdminSealConfig } from '@lablo/web/admin';
import { adminSealConfig, alertFrom } from '@lablo/web/admin';
import { accessIssuer } from './access-keys';
import type { AccessExpect } from './access';

/** Every variable the panel needs: the Access check's (94a1), the two databases' (94a2) and the sign-in's (94a3). Later parts add theirs. */
export const ADMIN_ENV = [
  'LABLO_ACCESS_TEAM',
  'LABLO_ACCESS_AUD',
  'LABLO_ADMIN_EMAIL',
  'DATABASE_URL',
  'ADMIN_DATABASE_URL',
  'LABLO_ADMIN_ORIGIN',
  'LABLO_ADMIN_TOTP_KEY',
] as const;

/** The alert topic: required on Vercel only (development and the e2e log the alerts instead). */
export const ALERT_ENV = 'LABLO_ALERT_NTFY_URL';

/**
 * The admin seal's secret keys (RELAY step 94d1), optional: a JSON list of `{ id, secretKey }`
 * (the secret base64url), as `pnpm admin:seal-key` writes it. Each id names a key of
 * `config/admin-seal.json` (the dev key off Vercel only) and each secret gives that key.
 */
export const SEAL_ENV = 'ADMIN_SEAL_KEYS';

/** Variables the panel must not have; `ADMIN_MIGRATE_URL` is the admin database owner's, for Omar's PC only. */
export const FORBIDDEN_ENV = ['LABLO_LICENCE_KEY', 'PAYMENTWALL_PROJECT_KEY', 'PAYMENTWALL_SECRET_KEY', 'ADMIN_MIGRATE_URL'] as const;

/** How a config signing seed starts (tools/sign-config's `SEED_PREFIX`). */
export const SEED_PREFIX = 'lablo-config-seed-v1:';

/**
 * The panel's role on the main database (`DATABASE_URL`): it reads every table and writes only the
 * columns step 94's later groups grant (apps/web's migration `20261211130000_lablo_admin_role`).
 */
export const MAIN_DATABASE_ROLE = 'lablo_admin';

/** The panel's role on its own database (`ADMIN_DATABASE_URL`), which owns nothing (apps/admin/prisma). */
export const ADMIN_DATABASE_ROLE = 'lablo_admin_app';

type Env = Readonly<Record<string, string | undefined>>;

export interface AdminDatabases {
  /** The main database, as `lablo_admin`. */
  readonly main: string;
  /** The panel's own database, as `lablo_admin_app`. */
  readonly admin: string;
}

/** The panel's own address, which WebAuthn checks (RELAY step 94a3). */
export interface AdminSite {
  /** `https://joudy.lablo.net`: what a browser reports as a passkey's origin. */
  readonly origin: string;
  /** Its host, the passkeys' relying party id (never an IP address: WebAuthn refuses one). */
  readonly rpID: string;
}

export type AdminEnv =
  | {
      readonly ok: true;
      readonly access: AccessExpect;
      readonly databases: AdminDatabases;
      readonly site: AdminSite;
      /** The 32-byte AES-256-GCM key that seals the authenticator app's secret (`LABLO_ADMIN_TOTP_KEY`). */
      readonly totpKey: Uint8Array;
      /** The admin seal's secret keys (`ADMIN_SEAL_KEYS`); empty while it isn't set. */
      readonly sealKeys: readonly AdminSealSecret[];
    }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * The panel's origin on Vercel: `https://` and a DNS name, no port, path or trailing slash. Off
 * Vercel, `http://localhost:<port>` passes too (the e2e and development); never `127.0.0.1`,
 * which WebAuthn can't use as an RP ID.
 */
const SITE = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/;
const LOCAL_SITE = /^http:\/\/(localhost):[1-9][0-9]{0,4}$/;

/** The site `LABLO_ADMIN_ORIGIN` names, or null when it isn't one. */
export function adminSite(value: string | undefined, onVercel: boolean): AdminSite | null {
  if (value === undefined) return null;
  const match = SITE.exec(value) ?? (onVercel ? null : LOCAL_SITE.exec(value));
  const rpID = match?.[1];
  return rpID === undefined ? null : { origin: value, rpID };
}

/** `LABLO_ADMIN_TOTP_KEY`: 64 hex characters (`openssl rand -hex 32`). */
const TOTP_KEY = /^[0-9a-f]{64}$/i;

interface DatabaseLogin {
  readonly user: string;
  /** The server, the same for Neon's direct and pooled addresses. */
  readonly server: string;
}

/** The user and server of a Postgres URL, or null when it isn't one. */
function databaseLogin(value: string): DatabaseLogin | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') return null;
    // A non-special scheme keeps the host's case; Neon's pooled address adds `-pooler` to the endpoint's id.
    const server = url.hostname.toLowerCase().replace(/^([^.]+)-pooler\./, '$1.');
    if (server === '') return null;
    return { user: decodeURIComponent(url.username), server };
  } catch {
    return null;
  }
}

/**
 * The problems with the two database URLs (names only, never a value). Off Vercel (the e2e and
 * development) both databases may sit on one local server; on Vercel they must not, since the
 * main database's owner could then reach the panel's tables.
 */
function databaseProblems(env: Env, onVercel: boolean): string[] {
  const problems: string[] = [];
  const logins: Partial<Record<'DATABASE_URL' | 'ADMIN_DATABASE_URL', DatabaseLogin>> = {};
  const roles = { DATABASE_URL: MAIN_DATABASE_ROLE, ADMIN_DATABASE_URL: ADMIN_DATABASE_ROLE } as const;
  for (const name of ['DATABASE_URL', 'ADMIN_DATABASE_URL'] as const) {
    const value = env[name];
    if (value === undefined || value === '') continue;
    const login = databaseLogin(value);
    if (login === null) {
      problems.push(`${name} is not a Postgres URL`);
      continue;
    }
    if (login.user !== roles[name]) problems.push(`${name} must log in as ${roles[name]}`);
    logins[name] = login;
  }
  if (onVercel && logins.DATABASE_URL !== undefined && logins.DATABASE_URL.server === logins.ADMIN_DATABASE_URL?.server) {
    problems.push('ADMIN_DATABASE_URL must be on another server than DATABASE_URL');
  }
  return problems;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Access's AUD tags are 64 hex characters; anything printable without spaces is accepted, so a format change doesn't lock Omar out. */
const AUD = /^[\x21-\x7e]{16,256}$/;

const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

/**
 * `ADMIN_SEAL_KEYS`'s keys, or its problems (an entry's place only, never a value: `JSON.parse`'s
 * own message would quote the input). Unset is no keys.
 */
export function sealKeysFrom(value: string | undefined, config: AdminSealConfig, onVercel: boolean): { readonly keys: readonly AdminSealSecret[] } | { readonly problems: readonly string[] } {
  if (value === undefined || value === '') return { keys: [] };
  let list: unknown;
  try {
    list = JSON.parse(value);
  } catch {
    list = undefined;
  }
  if (!Array.isArray(list)) return { problems: [`${SEAL_ENV} is not a JSON list of { id, secretKey }`] };
  const listed = onVercel ? config.production : [...config.production, config.dev];
  const problems: string[] = [];
  const keys: AdminSealSecret[] = [];
  for (const [i, entry] of (list as unknown[]).entries()) {
    const where = `${SEAL_ENV}[${i}]`;
    const fields = (typeof entry === 'object' && entry !== null ? entry : {}) as { id?: unknown; secretKey?: unknown };
    const secretKey = typeof fields.secretKey === 'string' ? fromBase64Url(fields.secretKey) : null;
    const key = listed.find((one) => one.id === fields.id);
    if (secretKey === null || secretKey.length !== 32) problems.push(`${where} has no 32-byte secretKey`);
    else if (key === undefined) problems.push(`${where}'s id is not ${onVercel ? 'a production key' : 'a key'} of config/admin-seal.json`);
    else if (!sameBytes(boxKeyPairFromSecretKey(secretKey).publicKey, key.publicKey)) problems.push(`${where}'s secretKey is not its id's key`);
    else if (keys.some((one) => one.id === key.id)) problems.push(`${where} repeats a key`);
    else keys.push({ id: key.id, secretKey });
  }
  return problems.length > 0 ? { problems } : { keys };
}

/**
 * The panel's settings, or every problem found (names only, never a value). `onVercel` decides
 * which Access team origins pass (`accessIssuer`), and whether the dev seal key may be held.
 */
export function readAdminEnv(env: Env, onVercel: boolean, sealConfig: AdminSealConfig = adminSealConfig()): AdminEnv {
  const problems: string[] = [];
  for (const name of ADMIN_ENV) if (!isSet(env, name)) problems.push(`${name} is missing`);
  for (const name of FORBIDDEN_ENV) if (isSet(env, name)) problems.push(`${name} must not be set for the admin panel`);
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined && value.trim().startsWith(SEED_PREFIX)) problems.push(`${name} holds a config signing seed, which never belongs to the admin panel`);
  }
  const issuer = accessIssuer(env.LABLO_ACCESS_TEAM, onVercel);
  if (isSet(env, 'LABLO_ACCESS_TEAM') && issuer === null) problems.push('LABLO_ACCESS_TEAM is not https://<team>.cloudflareaccess.com');
  const aud = env.LABLO_ACCESS_AUD ?? '';
  if (isSet(env, 'LABLO_ACCESS_AUD') && !AUD.test(aud)) problems.push('LABLO_ACCESS_AUD is not an AUD tag');
  const email = env.LABLO_ADMIN_EMAIL ?? '';
  if (isSet(env, 'LABLO_ADMIN_EMAIL') && !EMAIL.test(email)) problems.push('LABLO_ADMIN_EMAIL is not an email address');
  problems.push(...databaseProblems(env, onVercel));
  const site = adminSite(env.LABLO_ADMIN_ORIGIN, onVercel);
  if (isSet(env, 'LABLO_ADMIN_ORIGIN') && site === null) problems.push(`LABLO_ADMIN_ORIGIN is not https://<host>${onVercel ? '' : ' or http://localhost:<port>'}`);
  const totpKey = env.LABLO_ADMIN_TOTP_KEY ?? '';
  if (isSet(env, 'LABLO_ADMIN_TOTP_KEY') && !TOTP_KEY.test(totpKey)) problems.push('LABLO_ADMIN_TOTP_KEY is not 64 hex characters');
  if (onVercel || isSet(env, ALERT_ENV)) {
    // The send is never called here: only the URL's shape is checked.
    const alert = alertFrom(env, () => Promise.reject(new Error('not sent')));
    if (typeof alert === 'string') problems.push(isSet(env, ALERT_ENV) ? alert : `${ALERT_ENV} is missing`);
  }
  const seal = sealKeysFrom(env[SEAL_ENV], sealConfig, onVercel);
  if ('problems' in seal) problems.push(...seal.problems);
  const main = env.DATABASE_URL;
  const admin = env.ADMIN_DATABASE_URL;
  if (problems.length > 0 || issuer === null || main === undefined || admin === undefined || site === null || !('keys' in seal)) return { ok: false, problems };
  return { ok: true, access: { issuer, aud, email }, databases: { main, admin }, site, totpKey: Uint8Array.from(Buffer.from(totpKey, 'hex')), sealKeys: seal.keys };
}
