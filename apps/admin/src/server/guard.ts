/**
 * The one wrapper (RELAY step 94a4; docs/design/admin-panel.md "Hardening"): every server action
 * (`guardedAction`, `src/server/guarded.ts`) and route handler (`guardedRoute`) runs through
 * `runGuarded`, which checks, in order:
 *
 * 1. the Origin, on every method but GET and HEAD: it must be `LABLO_ADMIN_ORIGIN` exactly, and a
 *    missing one is refused (a server action is always a POST);
 * 2. a live session, unless the policy is `public` (the sign-in and /setup's actions);
 * 3. a step-up within the last 5 minutes, for a `write` (every write and every reveal).
 *
 * Each refusal is audited. `test/guarded-exports.test.ts` fails for any `'use server'` export or
 * `route.ts` handler that skips the wrapper. Kept free of Next, so the tests drive it.
 */
import { auditEvent } from './audit';
import type { AdminSite } from './env';
import type { PasskeyDeps, Session } from './factors';
import { findSession } from './factors';
import type { Refusal, Refused } from './refusal';
import { SESSION_COOKIE, StepUpNeeded, steppedUp } from './session';

/** `public`: the Origin only. `session`: a live session too. `write`: a fresh step-up too. */
export type Policy = 'public' | 'session' | 'write';

/** What a handler is given: a public one runs without a session. */
export type SessionFor<P extends Policy> = P extends 'public' ? null : Session;

export interface Guarded<P extends Policy> {
  readonly deps: PasskeyDeps;
  readonly session: SessionFor<P>;
}

/** What the wrapper reads from a request. */
export interface GuardRequest {
  readonly method: string;
  readonly origin: string | null;
  /** The session cookie's value, if sent. */
  readonly cookie: string | undefined;
}

/** Whether the request's Origin passes: any for GET and HEAD, else exactly the panel's own. */
export function originAllowed(method: string, origin: string | null, site: Pick<AdminSite, 'origin'>): boolean {
  const verb = method.toUpperCase();
  if (verb === 'GET' || verb === 'HEAD') return true;
  return origin !== null && origin === site.origin;
}

async function refuse(deps: PasskeyDeps, name: string, refused: Refusal, sessionHash: string | null): Promise<Refused> {
  await auditEvent(deps.db, { action: name, reason: refused, sessionHash }, 'refused', deps.now());
  return { ok: false, refused };
}

/** The checks alone: the session the request may act as (null for `public`), or the refusal. */
export async function guardRequest(policy: Policy, name: string, request: GuardRequest, deps: PasskeyDeps): Promise<Refused | { readonly ok: true; readonly session: Session | null }> {
  if (!originAllowed(request.method, request.origin, deps.site)) return refuse(deps, name, 'origin', null);
  if (policy === 'public') return { ok: true, session: null };
  const now = deps.now();
  const session = await findSession(deps.db, request.cookie ?? '', now);
  if (session === null) return refuse(deps, name, 'session', null);
  if (policy === 'write' && !steppedUp(session, now)) return refuse(deps, name, 'stepup', session.tokenHash);
  return { ok: true, session };
}

/**
 * Runs `handler` when the request passes `policy`; otherwise gives the refusal. `name` is the audit's
 * action. A handler that finds the step-up gone by the time it writes (`StepUpNeeded`) is a refusal too.
 */
export async function runGuarded<P extends Policy, T>(policy: P, name: string, request: GuardRequest, deps: PasskeyDeps, handler: (guarded: Guarded<P>) => Promise<T>): Promise<T | Refused> {
  const checked = await guardRequest(policy, name, request, deps);
  if (!checked.ok) return checked;
  try {
    return await handler({ deps, session: checked.session as SessionFor<P> });
  } catch (error) {
    if (error instanceof StepUpNeeded) return refuse(deps, name, 'stepup', checked.session?.tokenHash ?? null);
    throw error;
  }
}

/** The session cookie a `Cookie` header carries. */
export function cookieFrom(header: string | null): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === SESSION_COOKIE) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** The HTTP status of a refusal: 401 asks for a sign-in, 403 for the rest. */
export function refusalStatus(refused: Refusal): number {
  return refused === 'session' ? 401 : 403;
}

/** A route handler behind the wrapper; `guarded.ts`'s `guardedRoute` hands in the process's dependencies. */
export function routeGuard<P extends Policy>(
  policy: P,
  name: string,
  handler: (guarded: Guarded<P>, request: Request) => Promise<Response>,
  depsOf: () => PasskeyDeps,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const answer = await runGuarded(policy, name, { method: request.method, origin: request.headers.get('origin'), cookie: cookieFrom(request.headers.get('cookie')) }, depsOf(), (guarded) =>
      handler(guarded, request),
    );
    return answer instanceof Response ? answer : Response.json(answer, { status: refusalStatus(answer.refused) });
  };
}
