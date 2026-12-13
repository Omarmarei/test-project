import { describe, expect, it } from 'vitest';
import { adminSealConfig } from '@lablo/web/admin';
import { ADMIN_ENV, ALERT_ENV, FORBIDDEN_ENV, readAdminEnv, SEAL_ENV, SEED_PREFIX } from '../src/server/env';
import { AUD, EMAIL, TEAM } from './access-token';
import { ADMIN_URL, GOOD_ENV as GOOD, MAIN_DIRECT, MAIN_URL, ORIGIN, TOTP_KEY_HEX } from './good-env';
import { DEV_PAIR, OLD_PAIR, PROD_PAIR, sealEntry, sealSecret, TEST_SEAL_CONFIG } from './seal-keys';

const problems = (env: Record<string, string | undefined>, onVercel = true): readonly string[] => {
  const read = readAdminEnv(env, onVercel, TEST_SEAL_CONFIG);
  return read.ok ? [] : read.problems;
};

describe('readAdminEnv (RELAY steps 94a1, 94a2 and 94a3)', () => {
  it('gives the Access settings when every variable is set', () => {
    expect(readAdminEnv(GOOD, true)).toEqual({
      ok: true,
      access: { issuer: TEAM, aud: AUD, email: EMAIL },
      databases: { main: MAIN_URL, admin: ADMIN_URL },
      site: { origin: ORIGIN, rpID: 'joudy.lablo.example' },
      totpKey: Uint8Array.from(Buffer.from(TOTP_KEY_HEX, 'hex')),
      sealKeys: [],
    });
  });

  describe(`${SEAL_ENV}, optional (RELAY step 94d1)`, () => {
    const keys = (value: string, onVercel = true): unknown => {
      const read = readAdminEnv({ ...GOOD, [SEAL_ENV]: value }, onVercel, TEST_SEAL_CONFIG);
      return read.ok ? read.sealKeys : read.problems;
    };

    it('takes production keys whose secrets give the listed public keys, and no keys when unset or empty', () => {
      expect(keys(JSON.stringify([sealEntry(PROD_PAIR), sealEntry(OLD_PAIR)]))).toEqual([sealSecret(PROD_PAIR), sealSecret(OLD_PAIR)]);
      expect(keys('')).toEqual([]);
      expect(keys('[]')).toEqual([]);
    });

    it('takes the dev key off Vercel only', () => {
      const dev = JSON.stringify([sealEntry(DEV_PAIR)]);
      expect(keys(dev, false)).toEqual([sealSecret(DEV_PAIR)]);
      expect(keys(dev)).toEqual([`${SEAL_ENV}[0]'s id is not a production key of config/admin-seal.json`]);
    });

    it('refuses a value that is no JSON list, a bad secret, an unknown id, a secret of another key and a repeat, by place', () => {
      const notList = [`${SEAL_ENV} is not a JSON list of { id, secretKey }`];
      for (const bad of ['{', 'not json', '{"id":"x"}', 'null', '"[]"']) expect(keys(bad), bad).toEqual(notList);
      const prod = sealEntry(PROD_PAIR);
      expect(keys(JSON.stringify([prod, { id: prod.id }, { ...prod, secretKey: prod.secretKey.slice(2) }, { ...prod, secretKey: '!!' }, 'x']))).toEqual([
        `${SEAL_ENV}[1] has no 32-byte secretKey`,
        `${SEAL_ENV}[2] has no 32-byte secretKey`,
        `${SEAL_ENV}[3] has no 32-byte secretKey`,
        `${SEAL_ENV}[4] has no 32-byte secretKey`,
      ]);
      expect(keys(JSON.stringify([{ ...prod, id: 'AAAAAAAAAAA' }]))).toEqual([`${SEAL_ENV}[0]'s id is not a production key of config/admin-seal.json`]);
      expect(keys(JSON.stringify([{ ...prod, secretKey: sealEntry(OLD_PAIR).secretKey }]))).toEqual([`${SEAL_ENV}[0]'s secretKey is not its id's key`]);
      expect(keys(JSON.stringify([prod, prod]))).toEqual([`${SEAL_ENV}[1] repeats a key`]);
    });

    it("never quotes the value, JSON.parse's message included", () => {
      const secret = sealEntry(PROD_PAIR).secretKey;
      for (const value of [`[{"id":"private-id","secretKey":"${secret}"}]`, `[{"id":"private-id","secretKey":"${secret}"`, 'private-garbage']) {
        const said = JSON.stringify(keys(value));
        for (const part of ['private-id', 'private-garbage', secret]) expect(said).not.toContain(part);
      }
    });

    it('checks against the bundled config by default, which lists the dev key', () => {
      expect(adminSealConfig().dev.id).toBe(sealSecret(DEV_PAIR).id);
      expect(readAdminEnv({ ...GOOD, [SEAL_ENV]: JSON.stringify([sealEntry(DEV_PAIR)]) }, false)).toMatchObject({ ok: true, sealKeys: [sealSecret(DEV_PAIR)] });
    });
  });

  it('names every missing variable, empty counting as missing', () => {
    expect(problems({})).toEqual([...ADMIN_ENV.map((name) => `${name} is missing`), `${ALERT_ENV} is missing`]);
    expect(problems({}, false)).toEqual(ADMIN_ENV.map((name) => `${name} is missing`));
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

  it('takes the panel’s origin as the passkeys’ RP ID: https and a host on Vercel, http://localhost off it, never an IP address (RELAY step 94a3)', () => {
    const notOrigin = 'LABLO_ADMIN_ORIGIN is not https://<host>';
    for (const bad of ['http://joudy.lablo.example', 'https://joudy.lablo.example/', 'https://joudy.lablo.example:8443', 'https://joudy.lablo.example/setup', 'https://JOUDY.lablo.example', 'https://203.0.113.7', 'http://localhost:3200']) {
      expect(problems({ ...GOOD, LABLO_ADMIN_ORIGIN: bad }), bad).toEqual([notOrigin]);
    }
    expect(readAdminEnv({ ...GOOD, LABLO_ADMIN_ORIGIN: 'http://localhost:3200' }, false)).toMatchObject({ ok: true, site: { origin: 'http://localhost:3200', rpID: 'localhost' } });
    expect(problems({ ...GOOD, LABLO_ADMIN_ORIGIN: 'http://127.0.0.1:3200' }, false)).toEqual([`${notOrigin} or http://localhost:<port>`]);
  });

  it('takes a 64-hex-character TOTP key, and nothing shorter or longer (RELAY step 94a3)', () => {
    const notKey = ['LABLO_ADMIN_TOTP_KEY is not 64 hex characters'];
    expect(problems({ ...GOOD, LABLO_ADMIN_TOTP_KEY: TOTP_KEY_HEX.slice(1) })).toEqual(notKey);
    expect(problems({ ...GOOD, LABLO_ADMIN_TOTP_KEY: `${TOTP_KEY_HEX}0` })).toEqual(notKey);
    expect(problems({ ...GOOD, LABLO_ADMIN_TOTP_KEY: `${TOTP_KEY_HEX.slice(1)}g` })).toEqual(notKey);
    expect(problems({ ...GOOD, LABLO_ADMIN_TOTP_KEY: TOTP_KEY_HEX.toUpperCase() })).toEqual([]);
  });

  it('needs the ntfy topic on Vercel, checks its shape wherever it is set, and runs without it off Vercel (RELAY step 94a3)', () => {
    const { [ALERT_ENV]: _topic, ...noTopic } = GOOD;
    expect(problems(noTopic)).toEqual([`${ALERT_ENV} is missing`]);
    expect(problems(noTopic, false)).toEqual([]);
    expect(problems({ ...GOOD, [ALERT_ENV]: 'https://ntfy.example/topic' })).toEqual([`${ALERT_ENV} is not a topic URL on ntfy.sh`]);
    expect(problems({ ...GOOD, [ALERT_ENV]: 'https://ntfy.example/topic' }, false)).toEqual([`${ALERT_ENV} is not a topic URL on ntfy.sh`]);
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
      LABLO_ADMIN_ORIGIN: 'https://private-origin.test/x',
      LABLO_ADMIN_TOTP_KEY: 'private-totp',
      LABLO_ALERT_NTFY_URL: 'https://private-ntfy.test/x',
    }).join(' ');
    for (const value of ['secret-team', 'tiny', 'private-name', 'private-key-value', 'private-seed', 'private-user', 'private-password', 'private-host', 'private-garbage', 'private-origin', 'private-totp', 'private-ntfy']) {
      expect(all).not.toContain(value);
    }
  });
});
