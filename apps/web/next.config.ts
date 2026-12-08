import path from 'node:path';
import type { NextConfig } from 'next';
import { buildRelayOrigin, relaySocketOrigin } from './src/remote/origin';
import { r2Origin } from './src/server/r2-origin';

/**
 * The phone page's content security policy (RELAY step 31b): its scripts may talk only to this
 * origin (`connect-src 'self'`), so the page can't contact a provider or anyone else, and it loads
 * nothing from another host. `'unsafe-inline'` is for Next's inline bootstrap scripts and React's
 * style attributes: a nonce would need a proxy and per-request rendering, for a page that renders
 * no one else's HTML.
 *
 * With R2 (step 65b) the page also PUTs the encrypted M3U file straight to a presigned URL on
 * R2's S3 origin (`r2Origin`), so `connect-src` names that origin too: one per account, since the
 * store's URLs are path-style.
 */
export function phoneCsp(r2: string | null): string {
  return policy(r2 === null ? "connect-src 'self'" : `connect-src 'self' ${r2}`);
}

/**
 * The remote page's policy (RELAY step 77d2, ADR-017): `phoneCsp`'s, with the relay's socket origin
 * (`ws://` or `wss://`, from the build's `LABLO_RELAY_ORIGIN`) in `connect-src` and nothing for R2.
 * The page opens only the socket there; its one HTTP request, the typed code's lookup (step 78a2a),
 * goes to its own origin.
 */
export function relayCsp(socketOrigin: string): string {
  return policy(`connect-src 'self' ${socketOrigin}`);
}

/**
 * The helper's page's policy (RELAY step 79c1, ADR-017 "The family helper"): the remote page's,
 * with the relay's http(s) origin too, for the two requests a helper's phone makes there (its
 * room's open and the knock on its TV's door, `relay-http.ts`), and its socket origin.
 */
export function helperCsp(origin: string): string {
  return policy(`connect-src 'self' ${origin} ${relaySocketOrigin(origin)}`);
}

function policy(connect: string): string {
  return [
    "default-src 'self'",
    connect,
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

type Env = Readonly<Record<string, string | undefined>>;

const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

/**
 * R2's origin for the policy, from the build's `R2_ACCOUNT_ID` (step 65b): `headers()` runs at
 * build time, so Vercel's build env needs it as well as the runtime's. Without it, null (the memory
 * store's URLs are on this origin); a malformed one fails the build. On Vercel (`VERCEL` is set
 * at build too) a missing one fails the build: the runtime there refuses without R2
 * (services.ts), and a policy without R2's origin would block every file upload.
 */
export function buildR2Origin(env: Env): string | null {
  if (isSet(env, 'R2_ACCOUNT_ID')) return r2Origin(env.R2_ACCOUNT_ID!);
  if (isSet(env, 'VERCEL')) throw new Error("on Vercel the build needs R2_ACCOUNT_ID (the phone page's connect-src; RELAY step 34)");
  return null;
}

type Headers = Awaited<ReturnType<NonNullable<NextConfig['headers']>>>;

/**
 * The pages' headers in a production build (`/p`, `/terms`, `/privacy`, the buy page `/buy`, step
 * 78w3, the remote page `/r`, step 77d2, the helper's page `/h`, step 79c1, the landing page `/`,
 * step 83a, the email updates' `/subscribe/confirm` and `/subscribe/stop`, step 83c2, a buyer's stop page
 * `/remind/stop`, step 87a2, "Lost your code?"'s `/buy/lost` and `/buy/lost/new`, step 87e2, and a household's
 * reminders `/remind` and `/remind/confirm`, step 87f2), from the build's env; `next dev` gets none and reads nothing (its reloads use eval
 * and a websocket). Fixed at build: a changed `R2_ACCOUNT_ID` or `LABLO_RELAY_ORIGIN` needs a new
 * deploy.
 */
export function pageHeaders(production: boolean, env: Env): Headers {
  if (!production) return [];
  const csp = phoneCsp(buildR2Origin(env));
  const relay = buildRelayOrigin(env);
  const remote = relayCsp(relaySocketOrigin(relay));
  const page = (source: string, value: string) => ({
    source,
    headers: [
      { key: 'Content-Security-Policy', value },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
    ],
  });
  // The legal pages (step 40d): plain text pages under the same policy; they open from the stores' listings and the TV's
  // text, so they may be linked from anywhere, and send no referrer of their own.
  // The buy page (step 78w3) talks to its own origin only: R2 is the phone page's. Paymentwall's widget is a navigation,
  // which `connect-src` doesn't govern (and no form posts there: `form-action 'self'` stays).
  // The landing page (step 83a) as the buy page: its own origin only; the stores' links are navigations.
  // The email updates' link pages (step 83c2) too: their token is in the URL, which `no-referrer` keeps from anyone.
  // So is a buyer's stop page (step 87a2), and the lost-code mail's link page `/buy/lost/new` (step 87e2); its asking page
  // `/buy/lost` goes with it. So are a household's reminders page `/remind` (the TV's link is in its URL) and its
  // confirmation page `/remind/confirm` (step 87f2). `source` matches one path only: `/buy`'s entry doesn't reach them.
  return [
    ...['/p', '/terms', '/privacy'].map((source) => page(source, csp)),
    page('/buy', phoneCsp(null)),
    page('/r', remote),
    page('/h', helperCsp(relay)),
    page('/', phoneCsp(null)),
    ...['/subscribe/confirm', '/subscribe/stop', '/remind/stop', '/buy/lost', '/buy/lost/new', '/remind', '/remind/confirm'].map((source) => page(source, phoneCsp(null))),
  ];
}

/** The backend (RELAY step 29a, docs/runbooks/web.md) and its pages (step 31b). */
const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => pageHeaders(process.env.NODE_ENV === 'production', process.env),
  // The relay the remote page connects to (step 77d2), inlined at build: the same value as its policy's.
  env: { LABLO_RELAY_ORIGIN: buildRelayOrigin(process.env) },
  reactStrictMode: true,
  // The workspace packages ship TypeScript source (RELAY step 30a: /v1/config reads the protocol).
  // Turbopack compiled them without this too (they resolve outside node_modules); it says so.
  transpilePackages: ['@lablo/protocol', '@lablo/crypto'],
  // The pnpm workspace's root, so Next doesn't guess from the lockfiles it finds.
  turbopack: { root: path.join(import.meta.dirname, '../..') },
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
};

export default config;
