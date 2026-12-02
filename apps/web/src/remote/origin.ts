/**
 * The relay's origin for the remote page `/r` (RELAY step 77d2, ADR-017): a build value, as R2's is
 * for `/p` (`next.config.ts`). The build puts it into the page's code (next.config's `env`) and into
 * `/r`'s `connect-src`, so the page can't open a socket its policy refuses. `pnpm relay:dev`'s
 * address without one; on Vercel the build needs it (step 34 sets it), over https.
 */

type Env = Readonly<Record<string, string | undefined>>;

/** `pnpm relay:dev`'s relay (and e2e:web's). */
export const RELAY_DEV_ORIGIN = 'http://127.0.0.1:8790';

const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

/** Whether `value` is an http(s) origin exactly as the URL standard writes it: no path, no trailing slash, the host in lower case, no default port. */
function isOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
}

/** The relay's http(s) origin from the build's `LABLO_RELAY_ORIGIN`, else the dev relay's; a malformed one, or none on Vercel, fails the build. */
export function buildRelayOrigin(env: Env): string {
  const onVercel = isSet(env, 'VERCEL');
  if (!isSet(env, 'LABLO_RELAY_ORIGIN')) {
    if (onVercel) throw new Error("on Vercel the build needs LABLO_RELAY_ORIGIN (the remote page's connect-src; RELAY step 34)");
    return RELAY_DEV_ORIGIN;
  }
  const origin = env.LABLO_RELAY_ORIGIN!;
  if (!isOrigin(origin)) throw new Error('LABLO_RELAY_ORIGIN must be an http(s) origin, such as https://relay.example.com (no path, no trailing slash)');
  if (onVercel && !origin.startsWith('https:')) throw new Error('on Vercel LABLO_RELAY_ORIGIN must be https');
  return origin;
}

/** The origin the page's sockets go to: http to ws, https to wss. */
export function relaySocketOrigin(origin: string): string {
  return 'ws' + origin.slice(4);
}
