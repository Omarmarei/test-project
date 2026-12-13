import { describe, expect, it } from 'vitest';
import { HISTORY_ACTIONS } from '../src/server/security-log';
import { CONSOLE_LINKS } from '../src/ui/links';
import { WORDS } from '../src/ui/words';

/** The services Lablo runs on: a link's host is one of theirs. */
const SERVICE_DOMAINS = ['vercel.com', 'neon.tech', 'upstash.com', 'cloudflare.com', 'resend.com', 'zoho.com', 'paymentwall.com', 'samsungapps.com', 'lgappstv.com', 'github.com'];

describe('the links hub (RELAY step 94h4)', () => {
  it('links each service once, over https, to an address that carries no key, token, topic or query', () => {
    expect(CONSOLE_LINKS.length).toBeGreaterThanOrEqual(SERVICE_DOMAINS.length);
    expect(new Set(CONSOLE_LINKS.map((link) => link.name)).size).toBe(CONSOLE_LINKS.length);
    expect(new Set(CONSOLE_LINKS.map((link) => link.url)).size).toBe(CONSOLE_LINKS.length);
    for (const link of CONSOLE_LINKS) {
      const url = new URL(link.url);
      expect(url.href, link.name).toBe(link.url);
      expect(url.protocol, link.name).toBe('https:');
      expect([url.username, url.password, url.port, url.search, url.hash], link.name).toStrictEqual(['', '', '', '', '']);
      expect(SERVICE_DOMAINS.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)), link.name).toBe(true);
      // Words and dashes only, short: no id, key or token in the path.
      for (const segment of url.pathname.split('/').filter((part) => part !== '')) expect(segment, link.name).toMatch(/^[A-Za-z-]{1,16}$/);
      expect(link.what.length, link.name).toBeGreaterThan(10);
    }
    // Every service has its link.
    for (const domain of SERVICE_DOMAINS) expect(CONSOLE_LINKS.some((link) => new URL(link.url).hostname.endsWith(domain)), domain).toBe(true);
    // The alerts' topic is a secret of its own.
    expect(JSON.stringify(CONSOLE_LINKS)).not.toMatch(/ntfy/i);
  });
});

describe('the sign-in history’s words (RELAY step 94h4)', () => {
  const { result, actions, factors, sessionStates } = WORDS.security;

  it('says how each row ended, with the passkey’s name or the sessions ended', () => {
    expect(result('ok', null, null, null)).toBe('OK');
    expect(result('ok', null, 'Spare key', null)).toBe('OK: “Spare key”');
    expect(result('ok', null, null, 1)).toBe('OK: 1 session ended');
    expect(result('ok', null, null, 3)).toBe('OK: 3 sessions ended');
    expect(result('ok', null, null, 0)).toBe('OK: 0 sessions ended');
    expect(result('refused', 'wrong', null, null)).toBe('Refused: wrong passkey or code');
    expect(result('refused', 'closed', null, null)).toBe('Refused: too many failures: closed for an hour');
    expect(result('refused', 'challenge', null, null)).toBe('Refused: the setup expired or was used');
    expect(result('refused', 'odd', null, null)).toBe('Refused: odd');
    expect(result('refused', null, null, null)).toBe('Refused');
    expect(result('failed', 'TypeError', null, null)).toBe('Failed: TypeError');
  });

  it('names every action, factor and state the page can show', () => {
    expect(Object.keys(actions).sort()).toStrictEqual(['factor.add', 'login', 'setup', 'signout', 'signout.everywhere', 'stepup']);
    expect([...HISTORY_ACTIONS].sort()).toStrictEqual(Object.keys(actions).sort());
    expect(Object.keys(factors).sort()).toStrictEqual(['passkey', 'recovery', 'totp']);
    expect(Object.keys(sessionStates).sort()).toStrictEqual(['ended', 'expired', 'idle', 'live']);
  });
});
