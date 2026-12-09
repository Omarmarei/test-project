/**
 * How the production services' adapters make their requests (RELAY step 65a): r2-blob-store.ts and
 * upstash-rate-limiter.ts, the only files the outbound-network lint lets call `fetch`, pass it in.
 * This file never touches the network itself.
 *
 * Every request goes to the adapter's own origin (checked here, before `fetch`), follows no
 * redirect, skips every cache and has a time limit. A failure is a `ServiceError` whose `code`
 * is all a log shows (health.ts `errorKind`): never a URL (a presigned one carries a signature,
 * and R2's host names the account), a token or a body.
 */

export type ServiceName = 'R2' | 'UPSTASH' | 'SAMSUNG' | 'RESEND' | 'NTFY';

export class ServiceError extends Error {
  /** `R2_HTTP_503`, `UPSTASH_TIMEOUT`, … */
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'ServiceError';
    this.code = code;
  }
}

/** Sends one request to `origin` with `send` (the adapter's `fetch`), within `timeoutMs`. */
export async function serviceRequest(service: ServiceName, send: typeof fetch, origin: string, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  if (new URL(url).origin !== origin) throw new ServiceError(`${service}_OTHER_ORIGIN`);
  try {
    return await send(url, { ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const timedOut = typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'TimeoutError';
    throw new ServiceError(`${service}_${timedOut ? 'TIMEOUT' : 'NETWORK'}`);
  }
}

/** Reads and drops an answer's body, so its connection goes back to the pool. */
export async function drain(response: Response): Promise<void> {
  try {
    await response.arrayBuffer();
  } catch {
    // A body that fails to arrive changes nothing about the answer.
  }
}

/** The origin of an https URL (or http, for a stand-in on this machine), refusing anything with a path, a query, a login or another scheme. */
export function originOf(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new RangeError('not a URL');
  }
  const bare = parsed.pathname === '/' && parsed.search === '' && parsed.hash === '' && parsed.username === '' && parsed.password === '';
  if (!bare || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !url.startsWith(`${parsed.origin}`)) throw new RangeError('not an origin');
  return parsed.origin;
}
