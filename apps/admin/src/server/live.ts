/**
 * The sign-in's dependencies in the running panel (RELAY step 94a3): the env `readAdminEnv`
 * checked, the panel's database as `lablo_admin_app`, and the alerts to Omar's phone (the code
 * lock's, the setup's and a new passkey's) through `adminAlert`, whose failures go to the
 * server's log.
 */
import { adminAlert } from './alerts';
import { adminDb } from './db';
import { readAdminEnv } from './env';
import type { PasskeyDeps } from './factors';

type Env = Readonly<Record<string, string | undefined>>;

export interface LiveOptions {
  /** Where a failed or unsent alert is logged; the server's log by default. */
  readonly log?: (line: string) => void;
  /** The tests' stand-in for the alert's request. */
  readonly send?: Parameters<typeof adminAlert>[2];
}

/** The dependencies `env` gives, or null while it is wrong (the proxy answers 503 then). */
export function liveDeps(env: Env, options: LiveOptions = {}): PasskeyDeps | null {
  const read = readAdminEnv(env, env.VERCEL !== undefined && env.VERCEL !== '');
  if (!read.ok) return null;
  const log = options.log ?? ((line: string) => console.warn(line));
  return { db: adminDb(read.databases.admin), totpKey: read.totpKey, site: read.site, alert: adminAlert(env, log, options.send), now: Date.now };
}

let kept: PasskeyDeps | null | undefined;

/** The process's dependencies, built once. Throws while the env is wrong; the proxy refuses every request then anyway. */
export function panelDeps(): PasskeyDeps {
  kept ??= liveDeps(process.env);
  if (kept === null) throw new Error('the admin panel env is wrong (see readAdminEnv)');
  return kept;
}
