import { describe, expect, it } from 'vitest';
import config, { helperCsp, pageHeaders, phoneCsp, relayCsp } from '../next.config';
import { RELAY_DEV_ORIGIN, buildRelayOrigin, relaySocketOrigin } from '../src/remote/origin';

/**
 * The relay's origin as a build value and the `/r` page's policy (RELAY step 77d2, ADR-017's
 * consequences): the page may open a socket to that relay and to nothing else; `/p` and the legal
 * pages keep their own policy.
 */

const POLICY_REST = [
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
];

describe("the relay's origin", () => {
  it("is the dev relay's without LABLO_RELAY_ORIGIN (pnpm relay:dev's address)", () => {
    expect(RELAY_DEV_ORIGIN).toBe('http://127.0.0.1:8790');
    expect(buildRelayOrigin({})).toBe(RELAY_DEV_ORIGIN);
    expect(buildRelayOrigin({ LABLO_RELAY_ORIGIN: '' })).toBe(RELAY_DEV_ORIGIN);
    // An empty VERCEL is not Vercel.
    expect(buildRelayOrigin({ VERCEL: '' })).toBe(RELAY_DEV_ORIGIN);
  });

  it('takes an http(s) origin as it is', () => {
    expect(buildRelayOrigin({ LABLO_RELAY_ORIGIN: 'https://relay.example.com' })).toBe('https://relay.example.com');
    expect(buildRelayOrigin({ LABLO_RELAY_ORIGIN: 'http://127.0.0.1:8791' })).toBe('http://127.0.0.1:8791');
    expect(buildRelayOrigin({ LABLO_RELAY_ORIGIN: 'https://relay.example.com:8443' })).toBe('https://relay.example.com:8443');
    expect(buildRelayOrigin({ LABLO_RELAY_ORIGIN: 'https://relay.example.com', VERCEL: '1' })).toBe('https://relay.example.com');
  });

  it.each([
    'relay.example.com',
    'https://relay.example.com/',
    'https://relay.example.com/v1',
    'https://relay.example.com?x=1',
    'https://relay.example.com#x',
    'https://user@relay.example.com',
    'HTTPS://relay.example.com',
    'https://Relay.Example.com',
    'https://relay.example.com:443',
    'wss://relay.example.com',
    'ftp://relay.example.com',
    ' https://relay.example.com',
    'https://relay.example.com ',
    'https://',
  ])('refuses anything but an origin as the URL standard writes it: %s', (value) => {
    expect(() => buildRelayOrigin({ LABLO_RELAY_ORIGIN: value })).toThrow(new Error('LABLO_RELAY_ORIGIN must be an http(s) origin, such as https://relay.example.com (no path, no trailing slash)'));
  });

  it("refuses a Vercel build without one: the page's connect-src would name the dev relay", () => {
    for (const env of [{ VERCEL: '1' }, { VERCEL: '1', LABLO_RELAY_ORIGIN: '' }]) {
      expect(() => buildRelayOrigin(env)).toThrow(new Error("on Vercel the build needs LABLO_RELAY_ORIGIN (the remote page's connect-src; RELAY step 34)"));
    }
  });

  it('refuses plain http on Vercel: a phone page on https may not open ws://', () => {
    expect(() => buildRelayOrigin({ VERCEL: '1', LABLO_RELAY_ORIGIN: 'http://relay.example.com' })).toThrow(new Error('on Vercel LABLO_RELAY_ORIGIN must be https'));
  });

  it('gives the socket origin: http to ws, https to wss', () => {
    expect(relaySocketOrigin('http://127.0.0.1:8790')).toBe('ws://127.0.0.1:8790');
    expect(relaySocketOrigin('https://relay.example.com')).toBe('wss://relay.example.com');
  });
});

describe("the remote page's policy", () => {
  it("holds the page to its own origin and the relay's sockets", () => {
    expect(relayCsp('wss://relay.example.com').split('; ')).toEqual(["default-src 'self'", "connect-src 'self' wss://relay.example.com", ...POLICY_REST]);
    expect(relayCsp('ws://127.0.0.1:8790').split('; ')).toEqual(["default-src 'self'", "connect-src 'self' ws://127.0.0.1:8790", ...POLICY_REST]);
    // The pairing page's stays its own.
    expect(phoneCsp(null).split('; ')).toEqual(["default-src 'self'", "connect-src 'self'", ...POLICY_REST]);
  });

  const remoteHeaders = (socket: string) => ({
    source: '/r',
    headers: [
      { key: 'Content-Security-Policy', value: relayCsp(socket) },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
    ],
  });
  const remoteOf = (headers: { source: string }[]) => headers.filter((h) => h.source === '/r');

  it('goes on /r alone, in a production build, with the build’s relay', () => {
    expect(remoteOf(pageHeaders(true, {}))).toEqual([remoteHeaders('ws://127.0.0.1:8790')]);
    expect(remoteOf(pageHeaders(true, { LABLO_RELAY_ORIGIN: 'https://relay.example.com' }))).toEqual([remoteHeaders('wss://relay.example.com')]);
    // /p, the legal pages, /buy and the landing page don't open the relay's sockets (the helper's page /h, step 79c1, does).
    for (const page of pageHeaders(true, { LABLO_RELAY_ORIGIN: 'https://relay.example.com' }).filter((h) => h.source !== '/r' && h.source !== '/h')) {
      expect(JSON.stringify(page)).not.toContain('relay.example.com');
    }
    expect(pageHeaders(true, {}).map((h) => h.source)).toEqual(['/p', '/terms', '/privacy', '/buy', '/r', '/h', '/', '/subscribe/confirm', '/subscribe/stop', '/remind/stop', '/buy/lost', '/buy/lost/new', '/remind', '/remind/confirm']);
    // `next dev` gets none, and reads nothing.
    expect(pageHeaders(false, { LABLO_RELAY_ORIGIN: 'not an origin', VERCEL: '1' })).toEqual([]);
  });

  it('refuses a production build whose relay origin is wrong', () => {
    expect(() => pageHeaders(true, { LABLO_RELAY_ORIGIN: 'https://relay.example.com/' })).toThrow('LABLO_RELAY_ORIGIN must be an http(s) origin');
    expect(() => pageHeaders(true, { VERCEL: '1', R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef' })).toThrow('on Vercel the build needs LABLO_RELAY_ORIGIN');
  });

  it("puts the build's relay into the page's code (next.config's env), so the page and its policy agree", () => {
    expect(config.env).toEqual({ LABLO_RELAY_ORIGIN: buildRelayOrigin(process.env) });
  });
});

describe("the helper's page's policy (step 79c1)", () => {
  it("holds the page to its own origin and the relay's: its requests (the room's open, the knock) and its sockets", () => {
    expect(helperCsp('https://relay.example.com').split('; ')).toEqual(["default-src 'self'", "connect-src 'self' https://relay.example.com wss://relay.example.com", ...POLICY_REST]);
    expect(helperCsp('http://127.0.0.1:8790').split('; ')).toEqual(["default-src 'self'", "connect-src 'self' http://127.0.0.1:8790 ws://127.0.0.1:8790", ...POLICY_REST]);
  });

  it('goes on /h, in a production build, with the build’s relay; /r keeps the sockets alone', () => {
    const helperOf = (env: Record<string, string>) => pageHeaders(true, env).filter((h) => h.source === '/h');
    const helperHeaders = (origin: string) => ({
      source: '/h',
      headers: [
        { key: 'Content-Security-Policy', value: helperCsp(origin) },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    });
    expect(helperOf({})).toEqual([helperHeaders('http://127.0.0.1:8790')]);
    expect(helperOf({ LABLO_RELAY_ORIGIN: 'https://relay.example.com' })).toEqual([helperHeaders('https://relay.example.com')]);
    const remote = pageHeaders(true, { LABLO_RELAY_ORIGIN: 'https://relay.example.com' }).filter((h) => h.source === '/r');
    expect(JSON.stringify(remote)).not.toContain('https://relay.example.com');
  });
});
