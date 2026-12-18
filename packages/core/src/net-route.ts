/**
 * The native network route (RELAY step 101d, ADR-020 decision 3): on Android the page is an https
 * page in the shell's WebView, so a provider's `http://` list, guide, picture, probe or subtitle
 * can't be loaded by the page, and CORS applies. Every provider address goes instead to the shell's
 * same-origin route, `https://appassets.androidplatform.net/net/?u=<address>`, which fetches it
 * natively (OkHttp) and answers with the provider's bytes.
 *
 * - **The prefix** is the build's `__NET_ROUTE__` define: the route's address in Android's build,
 *   `''` in every other (the TVs load providers directly from their `file://` pages), and absent
 *   in Node, Vite and Vitest, where it reads as `''`. Workers can't reach the adapter, so the
 *   build, not `@lablo/platform-android`, hands it over.
 * - **The status:** Android refuses a 3xx as the route's own status, so a 304 comes back as 200.
 *   The provider's real code is in `X-Lablo-Status`, the last address after redirects in
 *   `X-Lablo-Final-Url`, and a failure of the route itself (no connection, an address it refuses)
 *   carries `X-Lablo-Error` instead, which callers treat as the TVs treat a failed request.
 * - Only absolute `http:` and `https:` addresses are routed; anything else is left as it is (and
 *   fails as it would on a TV).
 * - **Nothing on the TVs:** a caller reads the route's headers only behind `NET_ROUTE !== ''`, which
 *   the TVs' builds fold to `false`, so the branch and these helpers leave their bundles (Samsung's
 *   main.js has no room for them), and a TV's XHR never asks for a header CORS hides from it.
 */

declare const __NET_ROUTE__: string | undefined;

/** The route's prefix in this build, `''` when there is none. */
export const NET_ROUTE: string = typeof __NET_ROUTE__ === 'string' ? __NET_ROUTE__ : '';

/** The provider's own status code. */
export const ROUTE_STATUS = 'x-lablo-status';
/** The last address after the redirects the route followed. */
export const ROUTE_FINAL_URL = 'x-lablo-final-url';
/** Present when the route itself failed: no connection, a broken answer, or an address it refuses. */
export const ROUTE_ERROR = 'x-lablo-error';

const ROUTABLE = /^https?:\/\//i;

/** `url` through the route at `route` (an http or https address only); unchanged without a route. */
export function routeUrl(route: string, url: string): string {
  return route !== '' && ROUTABLE.test(url) ? route + encodeURIComponent(url) : url;
}

/** A provider's address as this build loads it: through the route on Android, as it is on the TVs. */
export function providerUrl(url: string): string {
  return NET_ROUTE === '' ? url : routeUrl(NET_ROUTE, url);
}

/** What a routed answer says: the provider's status and last address. */
export interface RoutedAnswer {
  readonly status: number;
  readonly finalUrl: string | null;
}

/**
 * Reads an answer that came through the route: `null` when the route failed (`X-Lablo-Error`),
 * else the provider's status from `X-Lablo-Status` (`status`, the answer's own, when the header is
 * missing or not a status) and its final address.
 */
export function routedAnswer(status: number, header: (name: string) => string | null): RoutedAnswer | null {
  if (header(ROUTE_ERROR) !== null) return null;
  const real = Number(header(ROUTE_STATUS));
  return { status: real >= 100 && real <= 599 && Math.floor(real) === real ? real : status, finalUrl: header(ROUTE_FINAL_URL) };
}
