/**
 * Which key seals a new code for the admin panel (RELAY step 94d1; `@lablo/crypto`'s admin seal).
 *
 * - `config/admin-seal.json` lists the public keys only: `production` (`{ id, publicKey, current }`,
 *   at most one `current`; `pnpm admin:seal-key` makes a pair on Omar's PC) and `dev` (its secret
 *   half is in the tests only). The panel holds the secret halves (`ADMIN_SEAL_KEYS`); nothing
 *   under `apps/web` ever opens a seal (`admin-seal.web.test.ts` greps for it).
 * - **Production never stores the dev key's seal:** a process on Vercel (`VERCEL` set), or one
 *   whose `DATABASE_URL` isn't on this machine (the CLI against Neon), seals only with the current
 *   production key, and with none listed it stores no seal (`sealedCode` null). Only off Vercel
 *   with a local database does the dev key seal.
 * - A code made without a seal stays hash-only: it redeems as before, and the panel shows it as
 *   "made before sealing".
 */
import { adminSealKeyId, fromBase64Url, sealForAdmin } from '@lablo/crypto';
import sealFile from '../../../../config/admin-seal.json';
import { isSet } from './licence-setup';

type Env = Readonly<Record<string, string | undefined>>;

/** A public key of the config, by its id. */
export interface AdminSealKey {
  readonly id: string;
  readonly publicKey: Uint8Array;
}

export interface AdminSealConfig {
  readonly production: readonly AdminSealKey[];
  /** The one production key new codes are sealed with; null while none is listed. */
  readonly current: AdminSealKey | null;
  readonly dev: AdminSealKey;
}

/** What a code's row keeps besides its hash: its seal and the key's id, both or neither. */
export interface CodeSeal {
  readonly sealedCode: string | null;
  readonly sealKeyId: string | null;
}

export const NO_SEAL: CodeSeal = { sealedCode: null, sealKeyId: null };

function keyOf(entry: unknown, where: string): AdminSealKey & { readonly current: boolean } {
  const fields = (typeof entry === 'object' && entry !== null ? entry : {}) as { id?: unknown; publicKey?: unknown; current?: unknown };
  const publicKey = typeof fields.publicKey === 'string' ? fromBase64Url(fields.publicKey) : null;
  if (publicKey === null || publicKey.length !== 32) throw new Error(`config/admin-seal.json: ${where} has no 32-byte publicKey`);
  if (fields.id !== adminSealKeyId(publicKey)) throw new Error(`config/admin-seal.json: ${where}'s id is not its public key's`);
  if (fields.current !== undefined && typeof fields.current !== 'boolean') throw new Error(`config/admin-seal.json: ${where}'s current is not true or false`);
  return { id: fields.id, publicKey, current: fields.current === true };
}

/** The config's keys, checked: each id is its key's, ids differ, at most one production key is current. */
export function adminSealConfigFrom(file: unknown): AdminSealConfig {
  const fields = (typeof file === 'object' && file !== null ? file : {}) as { production?: unknown; dev?: unknown };
  if (!Array.isArray(fields.production)) throw new Error('config/admin-seal.json: production is not a list');
  const production = fields.production.map((entry, i) => keyOf(entry, `production[${i}]`));
  const dev = keyOf(fields.dev, 'dev');
  const ids = new Set([...production.map((key) => key.id), dev.id]);
  if (ids.size !== production.length + 1) throw new Error('config/admin-seal.json: two keys have one id');
  const current = production.filter((key) => key.current);
  if (current.length > 1) throw new Error('config/admin-seal.json: more than one production key is current');
  const plain = (key: AdminSealKey): AdminSealKey => ({ id: key.id, publicKey: key.publicKey });
  return { production: production.map(plain), current: current.length === 0 ? null : plain(current[0]!), dev: plain(dev) };
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whether this process seals as production: on Vercel, or with a database that isn't on this machine (an unreadable URL counts as not). */
export function sealsAsProduction(env: Env): boolean {
  if (isSet(env, 'VERCEL')) return true;
  const url = env.DATABASE_URL;
  if (url === undefined || url === '') return false;
  try {
    return !LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return true;
  }
}

/** The key new codes are sealed with here: production's current one (or none), the dev key only off production. */
export function adminSealKeyFor(config: AdminSealConfig, production: boolean): AdminSealKey | null {
  return production ? config.current : config.dev;
}

let kept: AdminSealConfig | undefined;

/** The bundled config, read on first use. */
export function adminSealConfig(): AdminSealConfig {
  kept ??= adminSealConfigFrom(sealFile);
  return kept;
}

/** `code`'s seal for the panel under this process's key (none: hash-only). */
export function panelSeal(code: string, env: Env = process.env, config: AdminSealConfig = adminSealConfig()): CodeSeal {
  const key = adminSealKeyFor(config, sealsAsProduction(env));
  return key === null ? NO_SEAL : { sealedCode: sealForAdmin(code, key.publicKey), sealKeyId: key.id };
}
