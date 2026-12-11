/**
 * The panel's security headers (RELAY step 94a1; docs/design/admin-panel.md "Hardening"), set by
 * `src/proxy.ts` on every answer, refusals included.
 *
 * The CSP takes a fresh nonce per request (Next's guide, `next/dist/docs/01-app/02-guides/content-security-policy.md`):
 * Next reads it from the request's own `Content-Security-Policy` header and puts it on its
 * scripts, so no inline script runs without it. `'strict-dynamic'` lets those scripts load Next's
 * chunks. Styles come from the bundle's CSS files (`'self'`); the panel writes no `style`
 * attributes. Development needs `'unsafe-eval'` for React's error overlays, never production.
 */

/** A fresh nonce: 16 random bytes, base64. */
export function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
}

export function adminCsp(nonce: string, dev: boolean): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "connect-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

/** Every header but the CSP, the same on every answer. */
export const ADMIN_HEADERS: Readonly<Record<string, string>> = {
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

/** Puts the CSP and `ADMIN_HEADERS` on `headers`. */
export function setAdminHeaders(headers: Headers, csp: string): void {
  headers.set('Content-Security-Policy', csp);
  for (const [name, value] of Object.entries(ADMIN_HEADERS)) headers.set(name, value);
}
