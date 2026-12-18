import { describe, expect, it, vi } from 'vitest';
import { NET_ROUTE, ROUTE_ERROR, ROUTE_FINAL_URL, ROUTE_STATUS, providerUrl, routeUrl, routedAnswer } from './net-route';

const ROUTE = 'https://appassets.androidplatform.net/net/?u=';
const headers =
  (values: Record<string, string>) =>
  (name: string): string | null =>
    values[name.toLowerCase()] ?? null;

describe('the native network route (step 101d)', () => {
  it('sends an http or https address through the route, encoded whole', () => {
    const link = 'http://p.example:8080/get.php?username=u&password=p&type=m3u_plus#x';
    expect(routeUrl(ROUTE, link)).toBe(ROUTE + encodeURIComponent(link));
    expect(new URL(routeUrl(ROUTE, link)).searchParams.get('u')).toBe(link);
    expect(routeUrl(ROUTE, 'HTTPS://p.example/logo.png')).toBe(ROUTE + encodeURIComponent('HTTPS://p.example/logo.png'));
  });

  it('leaves every other address as it is, and every address without a route', () => {
    for (const other of ['data:image/png;base64,AAAA', 'blob:https://x/1', './img/mark.svg', 'file:///x.m3u', 'ftp://p.example/x', 'httpx://p.example/', '']) {
      expect(routeUrl(ROUTE, other)).toBe(other);
    }
    expect(routeUrl('', 'http://p.example/list.m3u')).toBe('http://p.example/list.m3u');
  });

  it('has no route outside an Android build, so a provider address stays direct', () => {
    // Vitest defines no `__NET_ROUTE__`, as Node, Vite and the TVs' builds (`''`) don't.
    expect(NET_ROUTE).toBe('');
    expect(providerUrl('http://p.example/list.m3u')).toBe('http://p.example/list.m3u');
  });

  it("takes the build's route when it defines one", async () => {
    vi.stubGlobal('__NET_ROUTE__', ROUTE);
    vi.resetModules();
    try {
      const android = await import('./net-route');
      expect(android.NET_ROUTE).toBe(ROUTE);
      expect(android.providerUrl('http://p.example/list.m3u')).toBe(ROUTE + encodeURIComponent('http://p.example/list.m3u'));
      expect(android.providerUrl('./img/mark.svg')).toBe('./img/mark.svg');
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("reads the provider's status and last address from the route's headers", () => {
    expect(routedAnswer(200, headers({ [ROUTE_STATUS]: '304' }))).toEqual({ status: 304, finalUrl: null });
    expect(routedAnswer(404, headers({ [ROUTE_STATUS]: '404', [ROUTE_FINAL_URL]: 'http://cdn.example/a.ts' }))).toEqual({ status: 404, finalUrl: 'http://cdn.example/a.ts' });
    // The route's 502 for a 3xx it could not follow keeps the 3xx.
    expect(routedAnswer(502, headers({ [ROUTE_STATUS]: '302' }))?.status).toBe(302);
  });

  it("keeps the answer's own status when the header is missing or is no status", () => {
    for (const odd of [undefined, '', 'abc', '99', '600', '200.5', '-1']) {
      expect(routedAnswer(200, headers(odd === undefined ? {} : { [ROUTE_STATUS]: odd }))?.status).toBe(200);
    }
  });

  it('is no answer when the route itself failed', () => {
    expect(routedAnswer(502, headers({ [ROUTE_ERROR]: 'net' }))).toBeNull();
    expect(routedAnswer(400, headers({ [ROUTE_ERROR]: 'refused', [ROUTE_STATUS]: '400' }))).toBeNull();
  });
});
