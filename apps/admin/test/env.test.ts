import { describe, expect, it } from 'vitest';
import { ADMIN_ENV, FORBIDDEN_ENV, readAdminEnv, SEED_PREFIX } from '../src/server/env';
import { AUD, EMAIL, TEAM } from './access-token';

const GOOD = { LABLO_ACCESS_TEAM: TEAM, LABLO_ACCESS_AUD: AUD, LABLO_ADMIN_EMAIL: EMAIL };

const problems = (env: Record<string, string | undefined>, onVercel = true): readonly string[] => {
  const read = readAdminEnv(env, onVercel);
  return read.ok ? [] : read.problems;
};

describe('readAdminEnv (RELAY step 94a1)', () => {
  it('gives the Access settings when every variable is set', () => {
    expect(readAdminEnv(GOOD, true)).toEqual({ ok: true, access: { issuer: TEAM, aud: AUD, email: EMAIL } });
  });

  it('names every missing variable, empty counting as missing', () => {
    expect(problems({})).toEqual(ADMIN_ENV.map((name) => `${name} is missing`));
    expect(problems({ ...GOOD, LABLO_ADMIN_EMAIL: '' })).toEqual(['LABLO_ADMIN_EMAIL is missing']);
  });

  it("refuses a team that isn't https://<team>.cloudflareaccess.com on Vercel, and takes a loopback stand-in off it", () => {
    expect(problems({ ...GOOD, LABLO_ACCESS_TEAM: 'https://evil.test' })).toEqual(['LABLO_ACCESS_TEAM is not https://<team>.cloudflareaccess.com']);
    expect(problems({ ...GOOD, LABLO_ACCESS_TEAM: 'http://127.0.0.1:8788' })).toHaveLength(1);
    expect(readAdminEnv({ ...GOOD, LABLO_ACCESS_TEAM: 'http://127.0.0.1:8788' }, false)).toMatchObject({ ok: true, access: { issuer: 'http://127.0.0.1:8788' } });
  });

  it('refuses an AUD tag or an email that has the wrong shape', () => {
    expect(problems({ ...GOOD, LABLO_ACCESS_AUD: 'short' })).toEqual(['LABLO_ACCESS_AUD is not an AUD tag']);
    expect(problems({ ...GOOD, LABLO_ACCESS_AUD: `${AUD} x` })).toEqual(['LABLO_ACCESS_AUD is not an AUD tag']);
    expect(problems({ ...GOOD, LABLO_ADMIN_EMAIL: 'omar' })).toEqual(['LABLO_ADMIN_EMAIL is not an email address']);
  });

  it("refuses the keys the panel must never hold: the licence key, Paymentwall's, a config seed under any name", () => {
    for (const name of FORBIDDEN_ENV) {
      expect(problems({ ...GOOD, [name]: 'x' }), name).toEqual([`${name} must not be set for the admin panel`]);
    }
    expect(problems({ ...GOOD, SOME_NAME: `${SEED_PREFIX}abc` })).toEqual(['SOME_NAME holds a config signing seed, which never belongs to the admin panel']);
    expect(problems({ ...GOOD, SOME_NAME: `  ${SEED_PREFIX}abc` })).toHaveLength(1);
  });

  it('never puts a value in a problem', () => {
    const all = problems({ LABLO_ACCESS_TEAM: 'https://secret-team.example', LABLO_ACCESS_AUD: 'tiny', LABLO_ADMIN_EMAIL: 'private-name', LABLO_LICENCE_KEY: 'private-key-value', X: `${SEED_PREFIX}private-seed` }).join(' ');
    for (const value of ['secret-team', 'tiny', 'private-name', 'private-key-value', 'private-seed']) expect(all).not.toContain(value);
  });
});
