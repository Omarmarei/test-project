import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callerKey, clientIp, fromOtherSite, otherSiteRefused } from '../src/server/http';

/** Who a route counts a request under, and whose page it came from (RELAY step 98d1). */
const from = (address: string): Headers => new Headers({ 'x-forwarded-for': address });

describe('callerKey', () => {
  it('is an IPv4 address, and an IPv6 address’s /64', () => {
    expect(callerKey(from('203.0.113.9'))).toBe('203.0.113.9');
    const line = ['2001:db8:77:1::1', '2001:db8:77:1:ffff:ffff:ffff:ffff', '2001:DB8:77:1:a:b:c:d'].map((address) => callerKey(from(address)));
    expect(new Set(line)).toStrictEqual(new Set(['2001:db8:77:1::/64']));
    expect(callerKey(from('2001:db8:77:2::1'))).not.toBe(line[0]);
    expect(callerKey(new Headers())).toBe('unknown');
  });

  it('is what every limit of the server counts under; `clientIp` is only for the lists of addresses', () => {
    const folder = new URL('../src/server/', import.meta.url);
    const files = readdirSync(folder).filter((name) => name.endsWith('.ts'));
    const source = files.map((name) => readFileSync(new URL(name, folder), 'utf8')).join('\n');
    expect(source.match(/rateKey\([^()]*, callerKey\(/g)!.length).toBeGreaterThanOrEqual(12);
    expect(source).not.toMatch(/rateKey\([^()]*, clientIp\(/);
    expect(clientIp(from('2001:db8:77:1::1'))).toBe('2001:db8:77:1::1');
  });
});

describe('fromOtherSite', () => {
  const asked = (headers: Record<string, string>): boolean => fromOtherSite(new Headers({ host: 'site.example', ...headers }));

  it('goes by Sec-Fetch-Site where the browser sends it', () => {
    expect(asked({ 'sec-fetch-site': 'same-origin', origin: 'https://site.example' })).toBe(false);
    expect(asked({ 'sec-fetch-site': 'none' })).toBe(false);
    expect(asked({ 'sec-fetch-site': 'cross-site', origin: 'https://other.example' })).toBe(true);
    expect(asked({ 'sec-fetch-site': 'same-site', origin: 'https://joined.site.example' })).toBe(true);
  });

  it('goes by Origin in an older browser: its host is the one asked', () => {
    expect(asked({ origin: 'https://site.example' })).toBe(false);
    expect(asked({ origin: 'https://other.example' })).toBe(true);
    expect(asked({ origin: 'https://site.example.other.example' })).toBe(true);
    expect(asked({ origin: 'null' })).toBe(true);
    expect(asked({ origin: 'https://site.example', 'x-forwarded-host': 'site.example', host: 'inner.example' })).toBe(false);
  });

  it('lets a request with neither through: no page sent it', () => {
    expect(asked({})).toBe(false);
  });

  it('is answered 403, with no CORS headers', async () => {
    const refused = otherSiteRefused(new Request('https://site.example/v1/x', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } }))!;
    expect([refused.status, await refused.json(), refused.headers.get('access-control-allow-origin')]).toStrictEqual([403, { error: 'other_site' }, null]);
    expect(otherSiteRefused(new Request('https://site.example/v1/x', { method: 'POST' }))).toBeNull();
  });
});
