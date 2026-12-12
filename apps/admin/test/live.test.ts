import { describe, expect, it } from 'vitest';
import { liveDeps } from '../src/server/live';
import { GOOD_ENV, NTFY_URL, ORIGIN, TOTP_KEY_HEX } from './good-env';

/** A stand-in for the alert's request that records it. */
function recorder(status = 200): { sent: { url: string; body: unknown }[]; send: typeof fetch } {
  const sent: { url: string; body: unknown }[] = [];
  const send = (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: init?.body });
    return Promise.resolve(new Response('', { status }));
  };
  return { sent, send: send as typeof fetch };
}

describe('liveDeps (the running panel’s sign-in dependencies, RELAY step 94a3)', () => {
  it('takes the site and the TOTP key from the env, on Vercel and off it', () => {
    for (const env of [GOOD_ENV, { ...GOOD_ENV, VERCEL: '1' }]) {
      const deps = liveDeps(env);
      expect(deps?.site).toStrictEqual({ origin: ORIGIN, rpID: new URL(ORIGIN).hostname });
      expect(Buffer.from(deps?.totpKey ?? []).toString('hex')).toBe(TOTP_KEY_HEX);
    }
  });

  it('is null while the env is wrong', () => {
    // Only the site is compared: a failure message that printed the Prisma client would overflow the stack.
    const siteOf = (env: Parameters<typeof liveDeps>[0]) => liveDeps(env)?.site ?? null;
    expect(siteOf({})).toBeNull();
    expect(siteOf({ ...GOOD_ENV, LABLO_ADMIN_TOTP_KEY: 'short' })).toBeNull();
    // On Vercel the alert topic is required.
    expect(siteOf({ ...GOOD_ENV, VERCEL: '1', LABLO_ALERT_NTFY_URL: undefined })).toBeNull();
    expect(siteOf({ ...GOOD_ENV, LABLO_ALERT_NTFY_URL: undefined })).not.toBeNull();
  });

  it('sends the lock’s and the new factors’ alerts to the env’s ntfy topic, and logs one that fails', async () => {
    const ok = recorder();
    const lines: string[] = [];
    await liveDeps(GOOD_ENV, { log: (line) => lines.push(line), send: ok.send })?.alert('codes locked');
    expect(ok.sent).toStrictEqual([{ url: NTFY_URL, body: 'codes locked' }]);
    expect(lines).toStrictEqual([]);
    const failing = recorder(500);
    await liveDeps(GOOD_ENV, { log: (line) => lines.push(line), send: failing.send })?.alert('a new passkey');
    expect(lines).toStrictEqual(['admin alert failed (NTFY_HTTP_500): a new passkey']);
  });

  it('reads the clock at each call', () => {
    const deps = liveDeps(GOOD_ENV);
    const before = Date.now();
    const now = deps?.now() ?? 0;
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });
});
