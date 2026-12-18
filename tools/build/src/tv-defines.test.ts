// RELAY step 30b2: the TV app's build constants (tv-defines.config.ts at the repo root).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEV_API_BASE, DEV_PAYMENTWALL_KEY, DEV_RELAY_BASE, PAYMENTWALL_PROJECT_KEY, PRODUCTION_API_BASE, PRODUCTION_RELAY_BASE, SAMSUNG_CHECKOUT, appIdFor, defineValues, neverOnlineLockFor, readConfigKeys, trustedConfigKeys, tvDefines } from '../../../tv-defines.config';
import { checkAppinfo, checkConfigXml, fillCheckout, fillTemplate } from './platform-files';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const DEV = 'XSL7BTMmu8T8z5VeovgdDDUYpXucxAgRpaNV8mOUSxc';
// Two made-up production keys (the last character holds two unused bits: A, E, I…).
const P1 = `${'A'.repeat(42)}E`;
const P2 = `${'B'.repeat(42)}w`;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A repo-shaped folder with these keys and this app version. */
function repo(keys: unknown, version = '1.2.3'): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'lablo-defines-'));
  dirs.push(dir);
  mkdirSync(path.join(dir, 'config'));
  mkdirSync(path.join(dir, 'apps/tv'), { recursive: true });
  writeFileSync(path.join(dir, 'config/keys.json'), JSON.stringify(keys));
  writeFileSync(path.join(dir, 'apps/tv/package.json'), JSON.stringify({ name: '@lablo/app-tv', version }));
  return dir;
}

describe('tvDefines', () => {
  it("reads this repo: the app's version, the dev API base and the committed keys", () => {
    const keys = JSON.parse(readFileSync(path.join(ROOT, 'config/keys.json'), 'utf8')) as { production: string[]; dev: string };
    const { version } = JSON.parse(readFileSync(path.join(ROOT, 'apps/tv/package.json'), 'utf8')) as { version: string };
    expect(keys.dev).toBe(DEV);
    expect(tvDefines('dev')).toEqual({ apiBase: DEV_API_BASE, version, configKeys: [...keys.production, DEV], paymentwallKey: DEV_PAYMENTWALL_KEY, samsungCheckout: false, relayBase: DEV_RELAY_BASE, neverOnlineLock: false });
    expect(tvDefines('package').version).toBe(version);
    // Step 34's key ceremony (Omar, 2026-12-09): the two production config keys, current first.
    expect(keys.production).toEqual(['7VhW8kO5fxcmTl3uENFvHWDD9X0nlDQsE7fpm-Ld7Fg', 'wORCglTk7Vw47tEpM0CkpqCHNZqZuzAx4r8ayKqjL8E']);
    expect(tvDefines('package').configKeys).toEqual(keys.production);
    // The production domain since step 34 (decision 17): a TV build asks lablo.net. The buy QR's
    // link is the base + 162 of its 213 bytes, so the base stays at 51 characters or fewer (leg 415).
    expect(PRODUCTION_API_BASE).toBe('https://lablo.net');
    expect(tvDefines('package').apiBase).toBe('https://lablo.net');
    expect(tvDefines('package').apiBase.length).toBeLessThanOrEqual(51);
    expect(tvDefines('dev').apiBase).toBe('http://127.0.0.1:3100');
    // Nor a Paymentwall project before step 34 (step 75a2): no store on the LG; the dev app's made-up key.
    expect(PAYMENTWALL_PROJECT_KEY).toBeNull();
    expect(tvDefines('package').paymentwallKey).toBeNull();
    expect(DEV_PAYMENTWALL_KEY).toBe('lablo_dev_paymentwall_key');
    // Nor Samsung Checkout before Samsung's Q1 answer (step 76a2): the Public Seller build.
    expect(SAMSUNG_CHECKOUT).toBe(false);
    expect(tvDefines('package').samsungCheckout).toBe(false);
    // The relay's host since step 34 (step 77c2a); the dev app asks `pnpm relay:dev`'s address.
    expect(PRODUCTION_RELAY_BASE).toBe('https://relay.lablo.net');
    expect(DEV_RELAY_BASE).toBe('http://127.0.0.1:8790');
    expect(tvDefines('package').relayBase).toBe('https://relay.lablo.net');
    expect(tvDefines('dev').relayBase).toBe('http://127.0.0.1:8790');
    // The never-online count is on in a TV build since step 34 (step 78x2): a store build that
    // never reaches lablo.net locks after the 42 days; the dev app never counts.
    expect(tvDefines('package').neverOnlineLock).toBe(true);
    expect(tvDefines('dev').neverOnlineLock).toBe(false);
  });

  it('turns the never-online count on only in a TV build with a production API (step 78x2)', () => {
    expect(neverOnlineLockFor('package', 'https://api.test')).toBe(true);
    expect(neverOnlineLockFor('package', null)).toBe(false);
    expect(neverOnlineLockFor('dev', 'https://api.test')).toBe(false);
    expect(neverOnlineLockFor('dev', null)).toBe(false);
  });

  it('gives a TV build the dev key while there are no production keys', () => {
    const dir = repo({ production: [], dev: DEV });
    expect(tvDefines('package', dir)).toEqual({ apiBase: PRODUCTION_API_BASE, version: '1.2.3', configKeys: [DEV], paymentwallKey: null, samsungCheckout: false, relayBase: PRODUCTION_RELAY_BASE, neverOnlineLock: true });
    expect(tvDefines('dev', dir).configKeys).toEqual([DEV]);
  });

  it('never gives a TV build the dev key once production keys exist; the dev app trusts both', () => {
    const dir = repo({ production: [P1, P2], dev: DEV });
    expect(tvDefines('package', dir).configKeys).toEqual([P1, P2]);
    expect(tvDefines('dev', dir).configKeys).toEqual([P1, P2, DEV]);
  });

  it('turns the constants into define values (JSON literals)', () => {
    expect(defineValues({ apiBase: 'http://a.test', version: '0.1.0', configKeys: [P1, DEV], paymentwallKey: 't_key', samsungCheckout: true, relayBase: 'https://r.test', neverOnlineLock: true })).toEqual({
      __API_BASE__: '"http://a.test"',
      __APP_VERSION__: '"0.1.0"',
      __CONFIG_KEYS__: `["${P1}","${DEV}"]`,
      __PAYMENTWALL_KEY__: '"t_key"',
      __SAMSUNG_CHECKOUT__: 'true',
      __RELAY_BASE__: '"https://r.test"',
      __NEVER_ONLINE_LOCK__: 'true',
    });
    const plain = defineValues({ apiBase: 'http://a.test', version: '0.1.0', configKeys: [P1], paymentwallKey: null, samsungCheckout: false, relayBase: DEV_RELAY_BASE, neverOnlineLock: false });
    expect([plain.__PAYMENTWALL_KEY__, plain.__SAMSUNG_CHECKOUT__, plain.__NEVER_ONLINE_LOCK__]).toEqual(['null', 'false', 'false']);
  });
});

describe('readConfigKeys and trustedConfigKeys', () => {
  it('refuses a keys file without valid keys', () => {
    const bad: [unknown, RegExp][] = [
      [{ dev: DEV }, /production must be a list/],
      [{ production: 'x', dev: DEV }, /production must be a list/],
      [{ production: [P1.slice(1)], dev: DEV }, /production must be a list/],
      [{ production: [`${'A'.repeat(42)}B`], dev: DEV }, /production must be a list/],
      [{ production: [`${'A'.repeat(42)}=`], dev: DEV }, /production must be a list/],
      [{ production: [5], dev: DEV }, /production must be a list/],
      // A regex test alone would read [key] as the key's text.
      [{ production: [[P1]], dev: DEV }, /production must be a list/],
      [{ production: [] }, /dev must be a 32-byte base64url key/],
      [{ production: [], dev: `${DEV}A` }, /dev must be a 32-byte base64url key/],
      [{ production: [], dev: 7 }, /dev must be a 32-byte base64url key/],
      [{ production: [DEV], dev: DEV }, /the dev key is listed as a production key/],
    ];
    for (const [keys, message] of bad) expect(() => readConfigKeys(JSON.stringify(keys))).toThrow(message);
    expect(() => tvDefines('package', repo({ production: [DEV], dev: DEV }))).toThrow(/dev key is listed/);
    expect(readConfigKeys(JSON.stringify({ production: [P1, P2], dev: DEV }))).toEqual({ production: [P1, P2], dev: DEV });
    // Every last character with its two unused bits clear is a key's.
    for (const last of 'AEIMQUYcgkosw048') expect(readConfigKeys(JSON.stringify({ production: [], dev: `${'A'.repeat(42)}${last}` })).dev).toHaveLength(43);
  });

  it('copies the lists it gives', () => {
    const keys = { production: [P1], dev: DEV };
    const packaged = trustedConfigKeys('package', keys);
    packaged.push('x');
    expect(keys.production).toEqual([P1]);
  });
});

describe("appIdFor (the backup salt's app id, step 32b)", () => {
  it("is each platform's id in its manifest, as the build checks it; the desktop app takes webOS's", () => {
    const webos = checkAppinfo(fillTemplate(readFileSync(path.join(ROOT, 'platforms/webos/appinfo.json'), 'utf8'), '0.1.0'), '0.1.0').id;
    const tizen = checkConfigXml(fillCheckout(fillTemplate(readFileSync(path.join(ROOT, 'platforms/tizen/config.xml'), 'utf8'), '0.1.0'), false), '0.1.0', false).appId;
    expect(appIdFor('webos')).toBe(webos);
    expect(appIdFor('tizen')).toBe(tizen);
    expect(appIdFor('browser')).toBe(webos);
    // Pinned: a TV's backup is salted with it, so a change orphans every backup (fine before step 45's release, never after).
    expect([appIdFor('tizen'), appIdFor('webos')]).toEqual(['LabloIPTV1.Lablo', 'com.lablo.iptv']);
    // Android's (step 101a): the store's package name, fixed at the first Play upload; never the debug build's `.dev`.
    expect(appIdFor('android')).toBe('net.lablo.player');
  });

  it('reads the manifests of the repo it is given', () => {
    const dir = repo({ production: [], dev: DEV });
    mkdirSync(path.join(dir, 'platforms/tizen'), { recursive: true });
    mkdirSync(path.join(dir, 'platforms/webos'), { recursive: true });
    mkdirSync(path.join(dir, 'platforms/android/app'), { recursive: true });
    writeFileSync(path.join(dir, 'platforms/tizen/config.xml'), '<widget><tizen:application  id="Pkg1234567.App" package="Pkg1234567"/></widget>');
    writeFileSync(path.join(dir, 'platforms/webos/appinfo.json'), JSON.stringify({ id: 'com.example.app', version: '{{version}}' }));
    // The suffix and a commented-out id come first: neither is the id.
    const gradle = ['android {', '    buildTypes { debug { applicationIdSuffix = ".dev" } }', '    // applicationId = "com.example.old"', '    defaultConfig {', '        applicationId = "com.example.droid"', '    }', '}'];
    writeFileSync(path.join(dir, 'platforms/android/app/build.gradle.kts'), gradle.join('\n'));
    expect(appIdFor('tizen', dir)).toBe('Pkg1234567.App');
    expect(appIdFor('webos', dir)).toBe('com.example.app');
    expect(appIdFor('android', dir)).toBe('com.example.droid');
    expect(appIdFor('browser', dir)).toBe('com.example.app');
  });

  it('refuses manifests without an id', () => {
    const dir = repo({ production: [], dev: DEV });
    mkdirSync(path.join(dir, 'platforms/tizen'), { recursive: true });
    mkdirSync(path.join(dir, 'platforms/webos'), { recursive: true });
    mkdirSync(path.join(dir, 'platforms/android/app'), { recursive: true });
    writeFileSync(path.join(dir, 'platforms/tizen/config.xml'), '<widget><tizen:application package="Pkg1234567"/></widget>');
    writeFileSync(path.join(dir, 'platforms/webos/appinfo.json'), JSON.stringify({ id: '', version: '1.0.0' }));
    writeFileSync(path.join(dir, 'platforms/android/app/build.gradle.kts'), 'android {\n    namespace = "com.example.droid"\n    buildTypes { debug { applicationIdSuffix = ".dev" } }\n}\n');
    expect(() => appIdFor('tizen', dir)).toThrow(/tizen:application id/);
    expect(() => appIdFor('webos', dir)).toThrow(/"id" is missing/);
    expect(() => appIdFor('android', dir)).toThrow(/applicationId = "…" is missing/);
    writeFileSync(path.join(dir, 'platforms/webos/appinfo.json'), JSON.stringify({ version: '1.0.0' }));
    expect(() => appIdFor('browser', dir)).toThrow(/"id" is missing/);
  });
});
