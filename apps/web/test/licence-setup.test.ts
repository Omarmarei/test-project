import { createPrivateKey, createPublicKey } from 'node:crypto';
import { sha256, signLicenceToken, toBase64Url, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy } from '@lablo/protocol';
import { LICENCE_DEV_SEED_LABEL } from '@lablo/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import signedFile from '../../../config/config.signed.json';
import { LICENCE_KEY_ENV, LicenceSetupError, licenceDevSeed, licencePolicyFrom, licenceSetup, licenceSetupFrom, licenceSignerFrom, resetLicenceSetup } from '../src/server/licence-setup';

/**
 * The licence service's signing key and policy (RELAY step 71b1, ADR-016 §C and §D): the key from
 * `LABLO_LICENCE_KEY` or, outside Vercel, the dev key; the policy from the signed config the
 * server bundles; and the refusal of a key the TVs wouldn't trust.
 */

/** The dev licence key's public key, as `packages/crypto/test/vectors.json` has it (`licenceToken[1]`). */
const DEV_PUBLIC_KEY = 'c_8rcVjpCzxLV6y0PHmZI1R60164-8En0aNTuXXuiV4';

/** `LABLO_LICENCE_KEY`'s public key on Vercel: Omar's licence-1 (step 34's key ceremony, 2026-12-09). */
const PRODUCTION_PUBLIC_KEY = 'bnD_KQ-9CR7uhghFsEOpqQxbdoskR8SHZQKr5oBjG8s';

/** The committed production config's licence block (step 34): no rule, the trial's and grace's days, licence-1 alone. */
const PRODUCTION_BLOCK = { rules: [], trialDays: 42, graceDays: 7, tokenKeys: [PRODUCTION_PUBLIC_KEY] };

const SEED = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const SEED_TEXT = toBase64Url(SEED);

/** A seed's Ed25519 public key by Node's own crypto (RFC 8410's PKCS #8 prefix), base64url. */
function nodePublicKey(seed: Uint8Array): string {
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(seed)]);
  const spki = createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).export({ format: 'der', type: 'spki' });
  return spki.subarray(spki.length - 32).toString('base64url');
}

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

const policy = (tokenKeys: string[]): LicencePolicy => ({ rules: [{ id: 'all', match: {}, lock: true, from: 1_800_000_000_000 }], trialDays: 42, graceDays: 14, tokenKeys });

/** The bundled signed config with a `licence` block added to its doc (the server doesn't check its own file's signature). */
function signedWith(licence: unknown): unknown {
  const doc = JSON.parse((signedFile as { doc: string }).doc) as Record<string, unknown>;
  return { doc: JSON.stringify({ ...doc, licence }), sig: (signedFile as { sig: string }).sig };
}

describe('the signing key', () => {
  it('is LABLO_LICENCE_KEY’s name', () => {
    expect(LICENCE_KEY_ENV).toBe('LABLO_LICENCE_KEY');
  });

  it('is the dev key outside Vercel when the name is unset or empty: SHA-256 of the public label', () => {
    expect(LICENCE_DEV_SEED_LABEL).toBe('lablo.licence.dev-key.v1');
    expect(Buffer.from(licenceDevSeed()).equals(Buffer.from(sha256(utf8('lablo.licence.dev-key.v1'))))).toBe(true);
    for (const env of [{}, { LABLO_LICENCE_KEY: '' }, { LABLO_LICENCE_KEY: undefined }]) {
      const signer = licenceSignerFrom(env);
      expect(signer.publicKey).toBe(DEV_PUBLIC_KEY);
      expect(signer.secretKey.length).toBe(64);
      expect(verifyLicenceToken(signLicenceToken('{"v":1}', signer.secretKey), [DEV_PUBLIC_KEY])).toBe(true);
    }
    expect(nodePublicKey(licenceDevSeed())).toBe(DEV_PUBLIC_KEY);
  });

  it('is the seed’s key pair when the name holds 43 base64url characters, with spaces and line ends around them ignored', () => {
    for (const value of [SEED_TEXT, ` ${SEED_TEXT}\n`, `\t${SEED_TEXT}\r\n`]) {
      const signer = licenceSignerFrom({ LABLO_LICENCE_KEY: value });
      expect(signer.publicKey).toBe(nodePublicKey(SEED));
      expect(verifyLicenceToken(signLicenceToken('{"v":1}', signer.secretKey), [nodePublicKey(SEED)])).toBe(true);
      expect(verifyLicenceToken(signLicenceToken('{"v":1}', signer.secretKey), [DEV_PUBLIC_KEY])).toBe(false);
    }
  });

  it('takes the whole line of a `pnpm sign-config keygen` seed file too', () => {
    expect(licenceSignerFrom({ LABLO_LICENCE_KEY: `lablo-config-seed-v1:${SEED_TEXT}\n` }).publicKey).toBe(nodePublicKey(SEED));
  });

  it('refuses a value that is not a seed, never repeating it', () => {
    const bad = [
      SEED_TEXT.slice(1),
      `${SEED_TEXT}A`,
      `${SEED_TEXT.slice(0, 20)} ${SEED_TEXT.slice(20)}`,
      `${SEED_TEXT.slice(0, 42)}+`,
      `${SEED_TEXT.slice(0, 42)}=`,
      `lablo-licence-seed:${SEED_TEXT}`,
      `lablo-config-seed-v1:${SEED_TEXT.slice(1)}`,
      `x${`lablo-config-seed-v1:${SEED_TEXT}`}`,
      Buffer.from(SEED).toString('hex'),
      'marker-value',
    ];
    for (const value of bad) {
      for (const env of [{ LABLO_LICENCE_KEY: value }, { LABLO_LICENCE_KEY: value, VERCEL: '1' }]) {
        const error = thrown(() => licenceSignerFrom(env));
        expect(error, value).toBeInstanceOf(LicenceSetupError);
        expect((error as Error).message, value).toBe('LABLO_LICENCE_KEY is not a seed (43 base64url characters)');
      }
    }
  });

  it('on Vercel refuses an unset key and the dev key, and takes a real one', () => {
    for (const env of [{ VERCEL: '1' }, { VERCEL: '1', LABLO_LICENCE_KEY: '' }]) {
      const error = thrown(() => licenceSignerFrom(env));
      expect(error).toBeInstanceOf(LicenceSetupError);
      expect((error as Error).message).toBe('on Vercel the licence needs LABLO_LICENCE_KEY (RELAY step 34)');
    }
    const dev = toBase64Url(licenceDevSeed());
    for (const value of [dev, `lablo-config-seed-v1:${dev}`]) {
      const error = thrown(() => licenceSignerFrom({ VERCEL: '1', LABLO_LICENCE_KEY: value }));
      expect(error).toBeInstanceOf(LicenceSetupError);
      expect((error as Error).message).toBe('LABLO_LICENCE_KEY is the dev key, which is public');
    }
    expect(licenceSignerFrom({ VERCEL: '1', LABLO_LICENCE_KEY: SEED_TEXT }).publicKey).toBe(nodePublicKey(SEED));
    // Outside Vercel the dev seed may be named outright, and an empty VERCEL is not Vercel.
    expect(licenceSignerFrom({ LABLO_LICENCE_KEY: dev }).publicKey).toBe(DEV_PUBLIC_KEY);
    expect(licenceSignerFrom({ VERCEL: '' }).publicKey).toBe(DEV_PUBLIC_KEY);
  });

  it('names its error so the log can show it', () => {
    const error = new LicenceSetupError('x');
    expect([error.name, error.message, error instanceof Error]).toStrictEqual(['LicenceSetupError', 'x', true]);
  });
});

describe('the policy', () => {
  it('is the signed config’s licence block, or null when the config has none', () => {
    expect(licencePolicyFrom(signedWith(undefined))).toBeNull();
    const block = policy([DEV_PUBLIC_KEY]);
    expect(licencePolicyFrom(signedWith(block))).toStrictEqual(block);
  });

  it('refuses a file that is not a signed config, or whose doc the protocol refuses', () => {
    expect(() => licencePolicyFrom({ doc: '{}' })).toThrow();
    // A good doc without its signature, or with one that isn't 64 bytes: not a signed config.
    const { doc } = signedFile as { doc: string };
    expect(() => licencePolicyFrom({ doc })).toThrow();
    expect(() => licencePolicyFrom({ doc, sig: 'AAAA' })).toThrow();
    expect(licencePolicyFrom({ doc, sig: (signedFile as { sig: string }).sig })).toStrictEqual(PRODUCTION_BLOCK);
    expect(() => licencePolicyFrom({ doc: 'not json', sig: (signedFile as { sig: string }).sig })).toThrow();
    expect(() => licencePolicyFrom(signedWith({ ...policy([DEV_PUBLIC_KEY]), trialDays: 0 }))).toThrow();
  });
});

describe('the setup', () => {
  afterEach(() => resetLicenceSetup());

  it('is the key and the policy together', () => {
    const block = policy([DEV_PUBLIC_KEY]);
    const setup = licenceSetupFrom({}, signedWith(block));
    expect(setup.policy).toStrictEqual(block);
    expect(setup.signer.publicKey).toBe(DEV_PUBLIC_KEY);
    expect(licenceSetupFrom({ LABLO_LICENCE_KEY: SEED_TEXT }, signedWith(undefined))).toMatchObject({ policy: null, signer: { publicKey: nodePublicKey(SEED) } });
  });

  it('says whether this is production (Vercel), where the desktop dev app’s `browser` is refused (step 71b2)', () => {
    expect(licenceSetupFrom({}, signedWith(undefined)).production).toBe(false);
    expect(licenceSetupFrom({ VERCEL: '' }, signedWith(undefined)).production).toBe(false);
    expect(licenceSetupFrom({ VERCEL: '1', LABLO_LICENCE_KEY: SEED_TEXT }, signedWith(undefined)).production).toBe(true);
  });

  it('takes a key the config’s tokenKeys list, wherever it is in them', () => {
    const mine = nodePublicKey(SEED);
    const other = nodePublicKey(new Uint8Array(32).fill(9));
    for (const keys of [[mine], [mine, other], [other, mine], [other, DEV_PUBLIC_KEY, mine]]) {
      expect(licenceSetupFrom({ LABLO_LICENCE_KEY: SEED_TEXT }, signedWith(policy(keys))).signer.publicKey, keys.join()).toBe(mine);
    }
  });

  it('refuses a key the TVs would not trust: one the config’s tokenKeys do not list', () => {
    const other = nodePublicKey(new Uint8Array(32).fill(9));
    for (const keys of [[other], [other, DEV_PUBLIC_KEY]]) {
      const error = thrown(() => licenceSetupFrom({ LABLO_LICENCE_KEY: SEED_TEXT }, signedWith(policy(keys))));
      expect(error, keys.join()).toBeInstanceOf(LicenceSetupError);
      expect((error as Error).message).toBe('the config’s licence.tokenKeys do not list the licence key’s public key');
    }
    // On Vercel the same: a real key is checked wherever it runs (only the dev key, below, isn't).
    expect(thrown(() => licenceSetupFrom({ VERCEL: '1', LABLO_LICENCE_KEY: SEED_TEXT }, signedWith(policy([other]))))).toBeInstanceOf(LicenceSetupError);
  });

  it('outside Vercel takes the dev key even where the config does not list it (step 34: the dev and e2e servers bundle the production config)', () => {
    const other = nodePublicKey(new Uint8Array(32).fill(9));
    const dev = toBase64Url(licenceDevSeed());
    for (const env of [{}, { LABLO_LICENCE_KEY: '' }, { VERCEL: '' }, { LABLO_LICENCE_KEY: dev }]) {
      const setup = licenceSetupFrom(env, signedWith(policy([other])));
      expect(setup.signer.publicKey, JSON.stringify(env)).toBe(DEV_PUBLIC_KEY);
      // The policy stays the config's: the dev key isn't added to what the TVs are told to trust.
      expect(setup.policy).toStrictEqual(policy([other]));
      expect(setup.production).toBe(false);
    }
    // On Vercel the dev key is refused before any list is read.
    const error = thrown(() => licenceSetupFrom({ VERCEL: '1', LABLO_LICENCE_KEY: dev }, signedWith(policy([other]))));
    expect((error as Error).message).toBe('LABLO_LICENCE_KEY is the dev key, which is public');
  });

  it('today: the bundled production config’s licence block has no rule, so the lock is off on every TV, and lists licence-1 alone (step 34)', () => {
    expect(licencePolicyFrom(signedFile)).toStrictEqual(PRODUCTION_BLOCK);
    // Outside Vercel the dev key still signs (the dev app and the e2e's configs list it themselves).
    expect(licenceSetup({})).toMatchObject({ policy: PRODUCTION_BLOCK, signer: { publicKey: DEV_PUBLIC_KEY }, production: false });
    // Any other key is refused, on Vercel or not.
    expect(thrown(() => licenceSetupFrom({ LABLO_LICENCE_KEY: SEED_TEXT }, signedFile))).toBeInstanceOf(LicenceSetupError);
    expect(thrown(() => licenceSetupFrom({ VERCEL: '1', LABLO_LICENCE_KEY: SEED_TEXT }, signedFile))).toBeInstanceOf(LicenceSetupError);
  });

  it('is made once per process, from the env at its first use, until it is reset', () => {
    // (The bundled production config lists only licence-1: another real key is refused, step 34.)
    const first = licenceSetup({});
    expect(first.signer.publicKey).toBe(DEV_PUBLIC_KEY);
    expect(licenceSetup({ LABLO_LICENCE_KEY: SEED_TEXT })).toBe(first);
    resetLicenceSetup();
    expect(() => licenceSetup({ LABLO_LICENCE_KEY: SEED_TEXT })).toThrow(LicenceSetupError);
    const second = licenceSetup({});
    expect(second).not.toBe(first);
    expect(second.signer.publicKey).toBe(DEV_PUBLIC_KEY);
  });

  it('is not kept when it refuses: the next call reads the env again', () => {
    expect(thrown(() => licenceSetup({ VERCEL: '1' }))).toBeInstanceOf(LicenceSetupError);
    expect(licenceSetup({}).signer.publicKey).toBe(DEV_PUBLIC_KEY);
  });
});
