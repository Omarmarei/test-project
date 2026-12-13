/**
 * The admin seal on the site (RELAY step 94d1, `src/server/admin-seal.ts`): the committed config,
 * which key seals where, and that nothing the site ships can open a seal.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { adminSealKeyId, newBoxKeyPair, openAdminSeal, toBase64Url } from '@lablo/crypto';
import { describe, expect, it } from 'vitest';
import sealFile from '../../../config/admin-seal.json';
import { DEV_SEAL, DEV_SEAL_SECRETS } from './admin-seal-dev';
import { adminSealConfig, adminSealConfigFrom, adminSealKeyFor, NO_SEAL, panelSeal, sealsAsProduction } from '../src/server/admin-seal';


const CODE = '7K3QZ9M2XR4T';
const LOCAL = { DATABASE_URL: 'postgresql://lablo@127.0.0.1:54329/lablo' };
const entry = (publicKey: Uint8Array, current?: boolean): object => ({ id: adminSealKeyId(publicKey), publicKey: toBase64Url(publicKey), ...(current === undefined ? {} : { current }) });

describe('the admin seal’s config (config/admin-seal.json)', () => {
  it('lists the dev key whose secret only the tests hold, and production keys apart', () => {
    const config = adminSealConfig();
    expect(config.dev.id).toBe('XB1doTwzHz0');
    expect(toBase64Url(config.dev.publicKey)).toBe(toBase64Url(DEV_SEAL.publicKey));
    expect(config.production.map((key) => key.id)).not.toContain(config.dev.id);
    expect(config.current === null || config.production.some((key) => key.id === config.current!.id)).toBe(true);
  });

  it('refuses an id that isn’t its key’s, two keys with one id, two current keys, and a key that isn’t 32 bytes', () => {
    const one = newBoxKeyPair().publicKey;
    const two = newBoxKeyPair().publicKey;
    const dev = sealFile.dev;
    expect(() => adminSealConfigFrom({ production: [{ ...entry(one), id: adminSealKeyId(two) }], dev })).toThrow(/production\[0\]'s id/);
    expect(() => adminSealConfigFrom({ production: [entry(one), entry(one)], dev })).toThrow(/two keys have one id/);
    expect(() => adminSealConfigFrom({ production: [entry(one, true), entry(two, true)], dev })).toThrow(/more than one production key is current/);
    expect(() => adminSealConfigFrom({ production: [{ id: 'x', publicKey: toBase64Url(new Uint8Array(31)) }], dev })).toThrow(/32-byte publicKey/);
    expect(() => adminSealConfigFrom({ production: {}, dev })).toThrow(/not a list/);
    expect(adminSealConfigFrom({ production: [entry(one), entry(two, true)], dev }).current?.id).toBe(adminSealKeyId(two));
    expect(adminSealConfigFrom({ production: [entry(one, false)], dev }).current).toBeNull();
  });
});

describe('which key seals a new code', () => {
  it('seals as production on Vercel or with a database that isn’t on this machine', () => {
    expect(sealsAsProduction({ VERCEL: '1', ...LOCAL })).toBe(true);
    expect(sealsAsProduction({ DATABASE_URL: 'postgresql://neondb_owner@ep-test.eu-central-1.aws.neon.tech/neondb' })).toBe(true);
    expect(sealsAsProduction({ DATABASE_URL: 'not a url' })).toBe(true);
    expect(sealsAsProduction(LOCAL)).toBe(false);
    expect(sealsAsProduction({ DATABASE_URL: 'postgresql://lablo@localhost:5432/lablo' })).toBe(false);
    expect(sealsAsProduction({ VERCEL: '', ...LOCAL })).toBe(false);
    expect(sealsAsProduction({})).toBe(false);
  });

  it('off production: the dev key, which the dev secret opens and no other key does', () => {
    const seal = panelSeal(CODE, LOCAL);
    expect(seal.sealKeyId).toBe('XB1doTwzHz0');
    expect(openAdminSeal(seal.sealedCode!, DEV_SEAL_SECRETS)).toEqual({ code: CODE });
    const other = newBoxKeyPair();
    expect(openAdminSeal(seal.sealedCode!, [{ id: adminSealKeyId(other.publicKey), secretKey: other.secretKey }])).toEqual({ refused: 'no-key' });
  });

  it('in production: only the current production key, never the dev key; none listed is no seal', () => {
    const production = newBoxKeyPair();
    const config = adminSealConfigFrom({ production: [entry(newBoxKeyPair().publicKey), entry(production.publicKey, true)], dev: sealFile.dev });
    for (const env of [{ VERCEL: '1', ...LOCAL }, { DATABASE_URL: 'postgresql://u@ep-test.neon.tech/db' }]) {
      const seal = panelSeal(CODE, env, config);
      expect(seal.sealKeyId).toBe(adminSealKeyId(production.publicKey));
      expect(seal.sealKeyId).not.toBe(config.dev.id);
      expect(openAdminSeal(seal.sealedCode!, [{ id: seal.sealKeyId!, secretKey: production.secretKey }])).toEqual({ code: CODE });
      expect(openAdminSeal(seal.sealedCode!, DEV_SEAL_SECRETS)).toEqual({ refused: 'no-key' });
    }
    const none = adminSealConfigFrom({ production: [entry(newBoxKeyPair().publicKey)], dev: sealFile.dev });
    expect(panelSeal(CODE, { VERCEL: '1' }, none)).toEqual(NO_SEAL);
    expect(adminSealKeyFor(none, true)).toBeNull();
    expect(adminSealKeyFor(none, false)?.id).toBe('XB1doTwzHz0');
  });
});

describe('the site can seal but never open', () => {
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (name === 'generated' || name === 'node_modules') return [];
      return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  }

  it('no file it ships (src, admin) names openAdminSeal: only the admin panel opens a seal', () => {
    const shipped = [...files(join(__dirname, '../src')), ...files(join(__dirname, '../admin'))];
    expect(shipped.length).toBeGreaterThan(100);
    expect(shipped.filter((path) => readFileSync(path, 'utf8').includes('openAdminSeal'))).toStrictEqual([]);
  });
});
