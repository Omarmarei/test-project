import { describe, expect, it } from 'vitest';
import { ADMIN_ENV, FORBIDDEN_ENV, readAdminEnv, SEED_PREFIX } from '../src/server/env';
import { AUD, EMAIL, TEAM } from './access-token';
import { ADMIN_URL, GOOD_ENV as GOOD, MAIN_DIRECT, MAIN_URL } from './good-env';

const problems = (env: Record<string, string | undefined>, onVercel = true): readonly string[] => {
  const read = readAdminEnv(env, onVercel);
  return read.ok ? [] : read.problems;
};

describe('readAdminEnv (RELAY steps 94a1 and 94a2)', () => {
  it('gives the Access settings when every variable is set', () => {
    expect(readAdminEnv(GOOD, true)).toEqual({ ok: true, access: { issuer: TEAM, aud: AUD, email: EMAIL }, databases: { main: MAIN_URL, admin: ADMIN_URL } });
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

  it('refuses a database URL that logs in as anyone but the panel’s own role (RELAY step 94a2)', () => {
    // The owner's URL pasted in would lift the main database's column grants, or the audit log's guard.
    expect(problems({ ...GOOD, DATABASE_URL: MAIN_URL.replace('lablo_admin@', 'neondb_owner@') })).toEqual(['DATABASE_URL must log in as lablo_admin']);
    expect(problems({ ...GOOD, DATABASE_URL: MAIN_URL.replace('lablo_admin@', 'lablo_admin_app@') })).toEqual(['DATABASE_URL must log in as lablo_admin']);
    expect(problems({ ...GOOD, ADMIN_DATABASE_URL: ADMIN_URL.replace('lablo_admin_app@', 'neondb_owner@') })).toEqual(['ADMIN_DATABASE_URL must log in as lablo_admin_app']);
    expect(problems({ ...GOOD, ADMIN_DATABASE_URL: ADMIN_URL.replace('lablo_admin_app@', 'lablo_admin@') })).toEqual(['ADMIN_DATABASE_URL must log in as lablo_admin_app']);
    // The same, off Vercel: the e2e logs in as the panel's roles too.
    expect(problems({ ...GOOD, DATABASE_URL: 'postgresql://lablo@127.0.0.1:54329/lablo_e2e' }, false)).toEqual(['DATABASE_URL must log in as lablo_admin']);
    expect(problems({ ...GOOD, DATABASE_URL: 'https://lablo_admin@db.example/neondb', ADMIN_DATABASE_URL: 'not a url' })).toEqual([
      'DATABASE_URL is not a Postgres URL',
      'ADMIN_DATABASE_URL is not a Postgres URL',
    ]);
    expect(problems({ ...GOOD, DATABASE_URL: 'postgres://lablo_admin@db.example/neondb' })).toEqual([]);
  });

  it('refuses both databases on one server on Vercel, Neon’s pooled and direct addresses counting as one, and allows it off Vercel (RELAY step 94a2)', () => {
    const sameServer = 'ADMIN_DATABASE_URL must be on another server than DATABASE_URL';
    const admin = (main: string): string => main.replace('lablo_admin@', 'lablo_admin_app@');
    expect(problems({ ...GOOD, ADMIN_DATABASE_URL: admin(MAIN_URL) })).toEqual([sameServer]);
    expect(problems({ ...GOOD, ADMIN_DATABASE_URL: admin(MAIN_DIRECT) })).toEqual([sameServer]);
    expect(problems({ ...GOOD, DATABASE_URL: MAIN_DIRECT, ADMIN_DATABASE_URL: admin(MAIN_URL).replace('ep-main', 'EP-MAIN') })).toEqual([sameServer]);
    const local = { ...GOOD, DATABASE_URL: 'postgresql://lablo_admin@127.0.0.1:54329/lablo_e2e', ADMIN_DATABASE_URL: 'postgresql://lablo_admin_app@127.0.0.1:54329/lablo_admin_e2e' };
    expect(problems(local)).toEqual([sameServer]);
    expect(problems(local, false)).toEqual([]);
  });

  it('never puts a value in a problem', () => {
    const all = problems({
      LABLO_ACCESS_TEAM: 'https://secret-team.example',
      LABLO_ACCESS_AUD: 'tiny',
      LABLO_ADMIN_EMAIL: 'private-name',
      LABLO_LICENCE_KEY: 'private-key-value',
      X: `${SEED_PREFIX}private-seed`,
      DATABASE_URL: 'postgresql://private-user:private-password@private-host.test/db',
      ADMIN_DATABASE_URL: 'private-garbage',
    }).join(' ');
    for (const value of ['secret-team', 'tiny', 'private-name', 'private-key-value', 'private-seed', 'private-user', 'private-password', 'private-host', 'private-garbage']) expect(all).not.toContain(value);
  });
});
