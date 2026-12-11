/**
 * The panel's front door (RELAY step 94a1): what `src/proxy.ts` does with each request, kept free
 * of Next so the tests drive it with a plain `Request`.
 *
 * - The env is wrong → 503 for everything (`readAdminEnv`).
 * - No valid Access token → 403 for everything, static files included.
 * - Otherwise the request goes on, with a fresh nonce in its CSP for Next to use.
 *
 * Every answer carries the security headers. A refusal's page says only what happened, never why
 * (the reason goes to the server's log as one word).
 */
import { ACCESS_HEADER, verifyAccessToken } from './access';
import type { AccessKeyFor, AccessRefusal } from './access';
import type { AdminEnv } from './env';
import { adminCsp, newNonce, setAdminHeaders } from './headers';

export interface GateDeps {
  readonly env: AdminEnv;
  /** Null when the env is wrong (no team to ask). */
  readonly keyFor: AccessKeyFor | null;
  readonly now: () => number;
  readonly dev: boolean;
  /** One line per refusal: its status and reason word, nothing from the request. */
  readonly log: (line: string) => void;
}

export type GateResult =
  | { readonly pass: true; readonly email: string; readonly nonce: string; readonly csp: string }
  | { readonly pass: false; readonly status: 403 | 503; readonly reason: AccessRefusal | 'env' };

export async function admit(request: Request, deps: GateDeps): Promise<GateResult> {
  if (!deps.env.ok || deps.keyFor === null) return { pass: false, status: 503, reason: 'env' };
  const verdict = await verifyAccessToken(request.headers.get(ACCESS_HEADER), deps.keyFor, deps.env.access, deps.now());
  if (!verdict.ok) return { pass: false, status: 403, reason: verdict.refusal };
  const nonce = newNonce();
  return { pass: true, email: verdict.email, nonce, csp: adminCsp(nonce, deps.dev) };
}

const REFUSAL_TEXT = { 403: 'Forbidden', 503: 'The admin panel is not set up.' } as const;

/** The plain page a refusal answers with, its headers set. */
export function refusalResponse(status: 403 | 503): Response {
  const headers = new Headers({ 'Content-Type': 'text/plain; charset=utf-8' });
  setAdminHeaders(headers, adminCsp(newNonce(), false));
  return new Response(`${REFUSAL_TEXT[status]}\n`, { status, headers });
}

/** Logs a refusal as its status and one word. */
export function logRefusal(result: Extract<GateResult, { pass: false }>, deps: Pick<GateDeps, 'log'>): void {
  deps.log(`admin gate ${result.status} ${result.reason}`);
}
