import { describe, expect, it } from 'vitest';
import { failureAlert, loginAlert } from '../src/server/attempts';
import { cookieFrom, originAllowed, refusalStatus } from '../src/server/guard';
import { LIMIT_FAILURES, LIMIT_MS, closedUntil } from '../src/server/limits';
import { isRefused } from '../src/server/refusal';
import { SESSION_COOKIE, clearedSessionCookie } from '../src/server/session';

/** The one wrapper's rules and the login limits (RELAY step 94a4), without a database. */

const SITE = { origin: 'https://joudy.lablo.example' };

describe('the Origin check', () => {
  it('passes the panel’s own origin on a POST, and any origin on GET and HEAD', () => {
    expect(originAllowed('POST', SITE.origin, SITE)).toBe(true);
    for (const method of ['GET', 'HEAD', 'get', 'head']) expect(originAllowed(method, 'https://evil.example', SITE)).toBe(true);
  });

  it('refuses a missing origin and every near miss, on every method but GET and HEAD', () => {
    const misses = [null, '', 'null', 'https://evil.example', 'http://joudy.lablo.example', 'https://joudy.lablo.example/', 'https://joudy.lablo.example:443', 'https://JOUDY.lablo.example', 'https://x.joudy.lablo.example'];
    for (const method of ['POST', 'post', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      for (const origin of misses) expect(originAllowed(method, origin, SITE), `${method} ${String(origin)}`).toBe(false);
    }
  });
});

describe('the login limits', () => {
  const T = Date.UTC(2026, 11, 12, 9, 0, 0);
  const run = (count: number, gapMs: number): number[] => Array.from({ length: count }, (_, i) => T + i * gapMs);

  it(`${LIMIT_FAILURES} failures within an hour close the kind for an hour after the last one`, () => {
    const times = run(LIMIT_FAILURES, 60_000);
    const last = times[times.length - 1] ?? 0;
    expect(closedUntil(times, last)).toBe(last + LIMIT_MS);
    expect(closedUntil(times, last + LIMIT_MS - 1)).toBe(last + LIMIT_MS);
    expect(closedUntil(times, last + LIMIT_MS)).toBeNull();
  });

  it(`${LIMIT_FAILURES - 1} failures, or ${LIMIT_FAILURES} spread over an hour or more, leave it open`, () => {
    const nine = run(LIMIT_FAILURES - 1, 1000);
    expect(closedUntil(nine, nine[nine.length - 1] ?? 0)).toBeNull();
    const spread = run(LIMIT_FAILURES, LIMIT_MS / (LIMIT_FAILURES - 1));
    expect(closedUntil(spread, spread[spread.length - 1] ?? 0)).toBeNull();
    // One millisecond less between the first and the tenth closes it.
    const tight = [...spread.slice(0, -1), (spread[spread.length - 1] ?? 0) - 1];
    expect(closedUntil(tight, tight[tight.length - 1] ?? 0)).not.toBeNull();
  });

  it('a later run of ten moves the opening on; an old run doesn’t count', () => {
    const times = [...run(LIMIT_FAILURES, 1000), T + LIMIT_FAILURES * 1000 + 5 * 60_000];
    const last = times[times.length - 1] ?? 0;
    expect(closedUntil(times, last)).toBe(last + LIMIT_MS);
    expect(closedUntil(run(LIMIT_FAILURES, 1000), T + 3 * LIMIT_MS)).toBeNull();
  });
});

describe('the wrapper’s answers', () => {
  it('tells its refusals from an action’s own', () => {
    for (const refused of ['origin', 'session', 'stepup']) expect(isRefused({ ok: false, refused })).toBe(true);
    for (const answer of [{ ok: false, refused: 'wrong' }, { ok: false, refused: 'token' }, { ok: true }, { ok: true, refused: 'origin' }, null, 'origin', undefined, { challenge: 'x' }]) {
      expect(isRefused(answer)).toBe(false);
    }
  });

  it('asks a route’s caller to sign in only for a gone session', () => {
    expect(refusalStatus('session')).toBe(401);
    expect(refusalStatus('origin')).toBe(403);
    expect(refusalStatus('stepup')).toBe(403);
  });

  it('reads the session cookie from a Cookie header', () => {
    expect(cookieFrom(`a=1; ${SESSION_COOKIE}=tok-en=; b=2`)).toBe('tok-en=');
    expect(cookieFrom(`x${SESSION_COOKIE}=no; ${SESSION_COOKIE}x=no`)).toBeUndefined();
    expect(cookieFrom(null)).toBeUndefined();
  });

  it('ends the cookie with the same __Host- attributes, so the browser takes the ending', () => {
    expect(clearedSessionCookie()).toStrictEqual({ name: SESSION_COOKIE, value: '', httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 0 });
  });

  it('names the factor in Omar’s alerts', () => {
    expect(loginAlert('passkey')).toBe('Lablo admin: signed in with a passkey.');
    expect(failureAlert('login', 'totp')).toBe('Lablo admin: a sign-in with an authenticator app code failed.');
    expect(failureAlert('stepup', 'passkey')).toBe('Lablo admin: a step-up with a passkey failed.');
  });
});
