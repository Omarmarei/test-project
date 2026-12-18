/**
 * The public site's one switch (Omar, 2026-12-16). While `SITE_PUBLISHED` is false, every page and
 * picture of lablo.net answers "Lablo, under construction" in the visitor's language and says
 * nothing about the app; the site goes on being built behind it. **Only Omar's word publishes it:**
 * set `SITE_PUBLISHED` to true in a PR (docs/runbooks/web.md, "Under construction").
 *
 * What stays open while it is closed:
 * - `/v1/*`, which the TV app, the stores and the cron job call (`proxy.ts`'s matcher leaves it
 *   out), but not the email sign-up;
 * - the two stop links in mails already sent, with their token: stopping always works;
 * - a buyer's copy of the contract (`/receipt/<token>`, a token of the right shape): a buyer can
 *   always read what they paid for;
 * - what our server keeps about a device (`/data/<token>`, a token of the right shape, legal run
 *   Task 11): its TV's "Your data" page shows it as a QR;
 * - everything, for a browser that opened the private preview link (`?preview=<key>`) once. Only the
 *   key's hash is here: the key is 192 random bits.
 *
 * Pure: `proxy.ts` is its one caller.
 */
import { createHash } from 'node:crypto';
import { isDataPath } from '../data/token';
import type { Lang } from '../phone/lang';
import { dirOf, pickLang } from '../phone/lang';
import { isReceiptPath } from '../receipt/token';
import { THEME } from '../ui/theme';

/** The switch. False: the public sees the construction page. */
export const SITE_PUBLISHED: boolean = false;

/** SHA-256 of the preview link's key, in hex. A new key is a new hash here. */
export const PREVIEW_HASH = '3b5a212dd53a80288ad591a444fa60dbee800e9e31e3009e5a03293e2477af48';

export const PREVIEW_PARAM = 'preview';
export const PREVIEW_COOKIE = 'lablo-preview';
const PREVIEW_DAYS = 180;

/** Closed with the site, though under `/v1`: no new address is taken. Its confirm and stop routes stay. */
export const SIGN_UP_PATH = '/v1/subscribe';

/** The stop links' pages, in mails already sent. */
const STOP_PATHS: readonly string[] = ['/subscribe/stop', '/remind/stop'];

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Whether everyone sees the site. Off Vercel, `next dev` and a server started with
 * `LABLO_SITE_OPEN=1` (the e2e's) show it too; on Vercel neither counts, so no setting there can
 * publish it by mistake.
 */
export function siteOpen(env: Env, published: boolean = SITE_PUBLISHED): boolean {
  if (published) return true;
  if (env.VERCEL !== undefined) return false;
  return env.NODE_ENV === 'development' || env.LABLO_SITE_OPEN === '1';
}

/** The preview key's hash: the e2e's own off Vercel, else the one above. */
export function previewHash(env: Env): string {
  return env.VERCEL === undefined && env.LABLO_SITE_PREVIEW_HASH !== undefined ? env.LABLO_SITE_PREVIEW_HASH : PREVIEW_HASH;
}

export function isPreviewKey(key: string | null | undefined, hash: string): boolean {
  return key !== null && key !== undefined && key !== '' && createHash('sha256').update(key).digest('hex') === hash;
}

export interface GateRequest {
  readonly method: string;
  /** The request's own origin, as Next gives it: a redirect's address must be absolute there (Next sends it on as a path). */
  readonly origin: string;
  readonly path: string;
  readonly query: URLSearchParams;
  /** The preview cookie's value. */
  readonly cookie: string | undefined;
  readonly acceptLanguage: string | null;
}

/** The closed site's answer to a request, or null: the request goes on to the site. */
export function closedAnswer(request: GateRequest, hash: string): Response | null {
  const { path, query } = request;
  const key = query.get(PREVIEW_PARAM);
  if (isPreviewKey(key, hash)) return previewAnswer(request.origin, path, query, key!);
  if (isPreviewKey(request.cookie, hash)) return null;
  if (STOP_PATHS.includes(path) && (query.get('t') ?? '') !== '') return null;
  if (isReceiptPath(path)) return null;
  if (isDataPath(path)) return null;
  if (path === SIGN_UP_PATH) return Response.json({ error: 'not-found' }, { status: 404, headers: CLOSED_HEADERS });
  const html = constructionPage(pickLang(query.get('lang') ?? undefined, request.acceptLanguage));
  // Every other path is "not here": a search engine drops what it had of the old pages.
  return new Response(request.method === 'HEAD' ? null : html, { status: path === '/' ? 200 : 404, headers: { ...CLOSED_HEADERS, 'Content-Type': 'text/html; charset=utf-8', Vary: 'Accept-Language, Cookie' } });
}

/** `no-store`: the real page shows at once on the day it is published. */
const CLOSED_HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } as const;

/** Keeps the key in the browser and opens the same page without it in the address. */
function previewAnswer(origin: string, path: string, query: URLSearchParams, key: string): Response {
  const rest = new URLSearchParams(query);
  rest.delete(PREVIEW_PARAM);
  const tail = rest.toString();
  // `//host` would be another site's address.
  const location = origin + path.replace(/^\/+/, '/') + (tail === '' ? '' : `?${tail}`);
  return new Response(null, {
    status: 307,
    headers: { ...CLOSED_HEADERS, Location: location, 'Referrer-Policy': 'no-referrer', 'Set-Cookie': `${PREVIEW_COOKIE}=${key}; Path=/; Max-Age=${PREVIEW_DAYS * 86_400}; HttpOnly; Secure; SameSite=Lax` },
  });
}

export const CONSTRUCTION_WORDS: Readonly<Record<Lang, string>> = {
  en: 'Under construction',
  ar: 'قيد الإنشاء',
  fr: 'En construction',
  es: 'En construcción',
};

/**
 * The page: the name and one line, in one file with no script, picture or link. Not a page of the
 * app, whose layout, fonts and share image would carry the site's own words and names along.
 */
export function constructionPage(lang: Lang): string {
  return `<!doctype html>
<html lang="${lang}" dir="${dirOf(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="${THEME.bg}">
<title>Lablo</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ICON)}">
<style>
html, body { height: 100%; margin: 0; }
body {
  display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 24px;
  background: radial-gradient(60rem 34rem at 30% 28%, rgba(63, 208, 194, 0.16), transparent 70%), radial-gradient(56rem 34rem at 74% 76%, rgba(124, 108, 255, 0.16), transparent 70%), ${THEME.bg};
  color: ${THEME.text}; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Arabic', sans-serif; text-align: center;
}
h1 { margin: 0; font-size: clamp(3.5rem, 14vw, 7.5rem); font-weight: 700; line-height: 1; letter-spacing: -0.015em; }
h1 span { color: ${THEME.accent}; }
p { margin: 28px 0 0; color: #A6B3C3; font-size: clamp(1.0625rem, 2.6vw, 1.375rem); line-height: 1.6; }
</style>
</head>
<body>
<main>
<h1 lang="en" dir="ltr" translate="no" aria-label="Lablo">Lablo<span aria-hidden="true">.</span></h1>
<p>${CONSTRUCTION_WORDS[lang]}</p>
</main>
</body>
</html>
`;
}

/** A dot in the accent on the page's ground: the site's own icon is a TV. */
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="${THEME.bg}"/><circle cx="12" cy="12" r="5" fill="${THEME.accent}"/></svg>`;
