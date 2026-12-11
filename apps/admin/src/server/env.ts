/**
 * The panel's env (RELAY step 94a1; docs/design/admin-panel.md "Admin env"). Read once per
 * process by `src/proxy.ts`; a problem makes every request answer 503, so a half-configured panel
 * never opens.
 *
 * The panel must never hold the keys that would let it sell or sign on its own: the licence
 * token's private key, Paymentwall's keys, or the config's signing seed (TV orders are signed only
 * on Omar's PC, decision 21). Finding any of them is a refusal too, whatever the variable's name
 * for the seed, which is recognised by its prefix.
 */
import { accessIssuer } from './access-keys';
import type { AccessExpect } from './access';

/** Every variable 94a1's check needs. Later parts add theirs. */
export const ADMIN_ENV = ['LABLO_ACCESS_TEAM', 'LABLO_ACCESS_AUD', 'LABLO_ADMIN_EMAIL'] as const;

/** Variables the panel must not have. */
export const FORBIDDEN_ENV = ['LABLO_LICENCE_KEY', 'PAYMENTWALL_PROJECT_KEY', 'PAYMENTWALL_SECRET_KEY'] as const;

/** How a config signing seed starts (tools/sign-config's `SEED_PREFIX`). */
export const SEED_PREFIX = 'lablo-config-seed-v1:';

type Env = Readonly<Record<string, string | undefined>>;

export type AdminEnv = { readonly ok: true; readonly access: AccessExpect } | { readonly ok: false; readonly problems: readonly string[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Access's AUD tags are 64 hex characters; anything printable without spaces is accepted, so a format change doesn't lock Omar out. */
const AUD = /^[\x21-\x7e]{16,256}$/;

const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

/**
 * The panel's settings, or every problem found (names only, never a value). `onVercel` decides
 * which Access team origins pass (`accessIssuer`).
 */
export function readAdminEnv(env: Env, onVercel: boolean): AdminEnv {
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
  if (problems.length > 0 || issuer === null) return { ok: false, problems };
  return { ok: true, access: { issuer, aud, email } };
}
