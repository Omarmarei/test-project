/**
 * `src/proxy.ts`'s work (RELAY step 94a1), apart from the file Next loads so the tests can hand it
 * their own dependencies. Next 16 runs the proxy on Node before every request, static files
 * included (there is no matcher).
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { AccessKeys } from './access-keys';
import { readAdminEnv } from './env';
import { admit, logRefusal, refusalResponse } from './gate';
import type { GateDeps } from './gate';
import { setAdminHeaders } from './headers';

/** The request headers the app reads that a visitor must not be able to set. */
export const INTERNAL_HEADERS = ['x-nonce', 'x-admin-email'] as const;

export function proxyWith(deps: () => GateDeps): (request: NextRequest) => Promise<Response> {
  return async (request) => {
    const gate = deps();
    const result = await admit(request, gate);
    if (!result.pass) {
      logRefusal(result, gate);
      return refusalResponse(result.status);
    }
    const forwarded = new Headers(request.headers);
    for (const name of INTERNAL_HEADERS) forwarded.delete(name);
    forwarded.set('x-nonce', result.nonce);
    forwarded.set('x-admin-email', result.email);
    forwarded.set('Content-Security-Policy', result.csp);
    const response = NextResponse.next({ request: { headers: forwarded } });
    setAdminHeaders(response.headers, result.csp);
    return response;
  };
}

type Env = Readonly<Record<string, string | undefined>>;

/** The live dependencies from the process's env, built once per process. */
export function liveGate(env: Env): () => GateDeps {
  let deps: GateDeps | null = null;
  return () => {
    if (deps === null) {
      const onVercel = env.VERCEL !== undefined && env.VERCEL !== '';
      const read = readAdminEnv(env, onVercel);
      deps = {
        env: read,
        keyFor: read.ok ? new AccessKeys(read.access.issuer).keyFor : null,
        now: Date.now,
        dev: env.NODE_ENV === 'development',
        log: (line) => console.warn(line),
      };
    }
    return deps;
  };
}
