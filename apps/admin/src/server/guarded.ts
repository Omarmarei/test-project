/**
 * The one wrapper in Next (RELAY step 94a4): `guard.ts`'s checks with the request's Origin and
 * cookie, and the process's dependencies (`panelDeps`).
 *
 * - `guardedAction(policy, name, handler)`: every export of a `'use server'` file is one.
 * - `guardedRoute(policy, name, handler)`: every handler a `route.ts` exports.
 * - `requirePageSession()`: a page's session, or /login; `pageSession()` for /login itself.
 *
 * `test/guarded-exports.test.ts` fails for an export or a page that skips them.
 */
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Session } from './factors';
import type { Guarded, Policy } from './guard';
import { routeGuard, runGuarded } from './guard';
import { panelDeps } from './live';
import type { Refused } from './refusal';
import { SESSION_COOKIE, clearedSessionCookie } from './session';
import type { SetCookie } from './sign-in';
import { signedIn } from './sign-in';

/** What an action's handler is given besides its input. */
export interface ActionContext<P extends Policy> extends Guarded<P> {
  /** Sets the session's cookie on this action's answer. */
  readonly setCookie: SetCookie;
  /** Ends the cookie in the browser (signing out). */
  readonly clearCookie: () => void;
}

/** A server action behind the wrapper. Its one argument is whatever the request sent. */
export function guardedAction<P extends Policy, T>(policy: P, name: string, handler: (context: ActionContext<P>, input: unknown) => Promise<T>): (input?: unknown) => Promise<T | Refused> {
  return async (input?: unknown) => {
    const jar = await cookies();
    const origin = (await headers()).get('origin');
    const request = { method: 'POST', origin, cookie: jar.get(SESSION_COOKIE)?.value };
    return runGuarded(policy, name, request, panelDeps(), (guarded) =>
      handler(
        {
          ...guarded,
          setCookie: (cookie) => {
            jar.set(cookie);
          },
          clearCookie: () => {
            jar.set(clearedSessionCookie());
          },
        },
        input,
      ),
    );
  };
}

/** A route handler behind the wrapper. */
export function guardedRoute<P extends Policy>(policy: P, name: string, handler: (guarded: Guarded<P>, request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return routeGuard(policy, name, handler, panelDeps);
}

/** The live session this page's request carries (its last request moved to now), or null. */
export async function pageSession(): Promise<Session | null> {
  return signedIn(panelDeps(), (await cookies()).get(SESSION_COOKIE)?.value);
}

/** The page's session; without one, /login. */
export async function requirePageSession(): Promise<Session> {
  const session = await pageSession();
  if (session === null) redirect('/login');
  return session;
}
