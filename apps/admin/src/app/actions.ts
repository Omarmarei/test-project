'use server';
/**
 * The sign-in's server actions (RELAY step 94a3): each hands `server/sign-in.ts` the process's
 * dependencies (`panelDeps`: the admin database, the TOTP key, the site, the alerts) and Next's
 * cookies. Their arguments are whatever a request sends, so each takes `unknown`.
 *
 * 94a4 puts every action behind one wrapper (the Origin check, the session and step-up rules)
 * and a scan test that fails for an export that skips it.
 */
import { cookies } from 'next/headers';
import { panelDeps } from '../server/live';
import type { CodeSignIn, SetCookie, SetupDone, SetupShown } from '../server/sign-in';
import { loginStart, loginWithCode, loginWithPasskey, setupFinish, setupStart } from '../server/sign-in';

/** Sets the cookie on this action's answer. */
async function cookieSetter(): Promise<SetCookie> {
  const jar = await cookies();
  return (cookie) => {
    jar.set(cookie);
  };
}

export async function startSetupAction(token: unknown): Promise<SetupShown> {
  return setupStart(panelDeps(), token);
}

export async function finishSetupAction(input: unknown): Promise<SetupDone> {
  return setupFinish(panelDeps(), await cookieSetter(), input);
}

export async function startPasskeyLoginAction(): Promise<Awaited<ReturnType<typeof loginStart>>> {
  return loginStart(panelDeps());
}

export async function passkeyLoginAction(response: unknown): Promise<{ readonly ok: boolean }> {
  return loginWithPasskey(panelDeps(), await cookieSetter(), response);
}

export async function codeLoginAction(input: unknown): Promise<CodeSignIn> {
  return loginWithCode(panelDeps(), await cookieSetter(), input);
}
