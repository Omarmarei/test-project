import { createHash } from 'node:crypto';
import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';
import { config } from '../src/proxy';
import { LANGS } from '../src/phone/lang';
import type { GateRequest } from '../src/server/site-gate';
import { closedAnswer, CONSTRUCTION_WORDS, constructionPage, isPreviewKey, PREVIEW_COOKIE, PREVIEW_HASH, previewHash, SIGN_UP_PATH, siteOpen } from '../src/server/site-gate';

const KEY = 'a-made-up-preview-key';
const HASH = createHash('sha256').update(KEY).digest('hex');

function ask(address: string, over: Partial<GateRequest> = {}): Response | null {
  const url = new URL(address, 'https://lablo.net');
  return closedAnswer({ method: 'GET', origin: url.origin, path: url.pathname, query: url.searchParams, cookie: undefined, acceptLanguage: null, ...over }, HASH);
}

describe('the public site’s switch (Omar, 2026-12-16)', () => {
  it('is closed on Vercel whatever its settings say, until the switch in the code is on', () => {
    expect(siteOpen({ VERCEL: '1', NODE_ENV: 'production' }, false)).toBe(false);
    expect(siteOpen({ VERCEL: '1', NODE_ENV: 'production', LABLO_SITE_OPEN: '1' }, false)).toBe(false);
    expect(siteOpen({ VERCEL: '1', NODE_ENV: 'development' }, false)).toBe(false);
    expect(siteOpen({ VERCEL: '1', NODE_ENV: 'production' }, true)).toBe(true);
  });

  it('off Vercel is open under `next dev` and with LABLO_SITE_OPEN=1 only', () => {
    expect(siteOpen({ NODE_ENV: 'development' }, false)).toBe(true);
    expect(siteOpen({ NODE_ENV: 'production', LABLO_SITE_OPEN: '1' }, false)).toBe(true);
    expect(siteOpen({ NODE_ENV: 'production' }, false)).toBe(false);
    expect(siteOpen({ NODE_ENV: 'production', LABLO_SITE_OPEN: '0' }, false)).toBe(false);
  });

  it('takes the test’s preview hash off Vercel only', () => {
    expect(previewHash({ LABLO_SITE_PREVIEW_HASH: HASH })).toBe(HASH);
    expect(previewHash({ LABLO_SITE_PREVIEW_HASH: HASH, VERCEL: '1' })).toBe(PREVIEW_HASH);
    expect(previewHash({})).toBe(PREVIEW_HASH);
  });

  it('comes before every page and picture, and before no route of the TV’s or the stores’', () => {
    const matches = (url: string): boolean => doesProxyMatch({ config, nextConfig: { ...nextConfig, headers: undefined }, url });
    for (const path of ['/', '/p', '/r', '/h', '/buy', '/buy/lost/new', '/terms', '/privacy', '/subscribe/confirm', '/opengraph-image', '/remote.webmanifest', '/remote-icon/192', '/icon', '/home/tv.webp', '/v1', '/v1x', SIGN_UP_PATH]) {
      expect(matches(path), path).toBe(true);
    }
    for (const path of ['/v1/health', '/v1/config', '/v1/licence/check', '/v1/licence/paymentwall', '/v1/cron/daily', '/v1/pair', '/v1/subscribe/stop', '/v1/subscribe/confirm', '/_next/static/chunks/a.js']) {
      expect(matches(path), path).toBe(false);
    }
  });
});

describe('the closed site’s answers', () => {
  it('shows the construction page at `/`, and as "not here" everywhere else', async () => {
    const home = ask('/')!;
    expect(home.status).toBe(200);
    expect(home.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(home.headers.get('cache-control')).toBe('no-store');
    expect(home.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await home.text()).toBe(constructionPage('en'));
    for (const path of ['/terms', '/privacy', '/p', '/buy', '/home/tv.webp', '/opengraph-image', '/nothing']) {
      const answer = ask(path)!;
      expect(answer.status, path).toBe(404);
      expect(await answer.text(), path).toBe(constructionPage('en'));
    }
  });

  it('follows ?lang=, then the browser, then English', async () => {
    expect(await ask('/?lang=fr', { acceptLanguage: 'ar' })!.text()).toBe(constructionPage('fr'));
    expect(await ask('/', { acceptLanguage: 'ar-EG,en;q=0.5' })!.text()).toBe(constructionPage('ar'));
    expect(await ask('/', { acceptLanguage: 'de' })!.text()).toBe(constructionPage('en'));
  });

  it('sends no body to a HEAD', async () => {
    const answer = ask('/', { method: 'HEAD' })!;
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('');
  });

  it('takes no email address', async () => {
    const answer = ask(SIGN_UP_PATH, { method: 'POST' })!;
    expect(answer.status).toBe(404);
    expect(await answer.json()).toStrictEqual({ error: 'not-found' });
  });

  it('lets a mail’s stop link through with its token, and nothing without one', () => {
    for (const path of ['/subscribe/stop', '/remind/stop']) {
      expect(ask(`${path}?t=abc&lang=en`), path).toBeNull();
      expect(ask(path)!.status, path).toBe(404);
      expect(ask(`${path}?t=`)!.status, path).toBe(404);
    }
    expect(ask('/subscribe/confirm?t=abc')!.status).toBe(404);
  });

  it('lets a buyer’s copy through with a token of its shape, and nothing else under /receipt', () => {
    const signature = 'A'.repeat(43);
    for (const token of [`12.${signature}`, `o${'0a'.repeat(16)}.${signature}`]) expect(ask(`/receipt/${token}?lang=ar`), token).toBeNull();
    for (const token of ['', 'abc', `0.${signature}`, `12.${signature}x`, `o${'0A'.repeat(16)}.${signature}`, `12.${signature}/x`]) expect(ask(`/receipt/${token}`)!.status, token).toBe(404);
    expect(ask('/receipt')!.status).toBe(404);
  });

  it('opens the site to the preview link’s browser, and to no other key', () => {
    const opened = ask(`/terms?lang=ar&preview=${KEY}`)!;
    expect(opened.status).toBe(307);
    expect(opened.headers.get('location')).toBe('https://lablo.net/terms?lang=ar');
    expect(opened.headers.get('set-cookie')).toBe(`${PREVIEW_COOKIE}=${KEY}; Path=/; Max-Age=15552000; HttpOnly; Secure; SameSite=Lax`);
    expect(ask('/terms', { cookie: KEY })).toBeNull();
    expect(ask(SIGN_UP_PATH, { method: 'POST', cookie: KEY })).toBeNull();
    for (const wrong of ['', 'x', HASH, KEY.toUpperCase()]) {
      expect(isPreviewKey(wrong, HASH), wrong).toBe(false);
      expect(ask(`/terms?preview=${wrong}`)!.status, wrong).toBe(404);
      expect(ask('/terms', { cookie: wrong })!.status, wrong).toBe(404);
    }
  });

  it('never sends the preview’s browser to another site', () => {
    const answer = closedAnswer({ method: 'GET', origin: 'https://lablo.net', path: '//example.com/a', query: new URLSearchParams({ preview: KEY }), cookie: undefined, acceptLanguage: null }, HASH)!;
    expect(answer.headers.get('location')).toBe('https://lablo.net/example.com/a');
  });
});

describe('the construction page', () => {
  it('says the name and that it is being built, and nothing else, in each language', () => {
    for (const lang of LANGS) {
      const html = constructionPage(lang);
      const body = html.slice(html.indexOf('<body>'));
      expect(body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), lang).toBe(`Lablo . ${CONSTRUCTION_WORDS[lang]}`);
      expect(html).toContain(`<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">`);
      expect(html, lang).toMatch(/<title>Lablo<\/title>/);
      // No script, link, picture or word of what the app is.
      expect(html, lang).not.toMatch(/<script|<a |<img|IPTV|playlist|player|\bTV\b|channel|description|og:/i);
    }
  });
});
