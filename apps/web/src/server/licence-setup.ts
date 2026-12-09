/**
 * What the licence service signs with and decides by (ADR-016 §C and §D; RELAY step 71b1).
 *
 * - **The signing key** is `LABLO_LICENCE_KEY`: a 32-byte Ed25519 seed as 43 base64url characters
 *   (`pnpm sign-config keygen --out <file>` makes one; the seed file's whole line is taken too).
 *   Without it a server outside Vercel signs with the dev key, whose seed is SHA-256 of a public
 *   label. On Vercel an unset key, a malformed one and the dev key are all refused: the licence
 *   routes answer 503 and say why in the log, and every other route goes on.
 * - **The policy** is the `licence` block of the signed config this server bundles
 *   (`config/config.signed.json`, the file `GET /v1/config` serves), or none: then the lock is off
 *   on every TV.
 * - **The key must be one the TVs trust.** A TV verifies a token against the config's `tokenKeys`,
 *   so a signing key they don't list would have every TV drop its token. That is refused here,
 *   except for the dev key outside Vercel (RELAY step 34): the committed config is the production
 *   one, which lists only `LABLO_LICENCE_KEY`'s public key, while the dev and e2e servers sign with
 *   the dev key for TVs whose test configs list it. On Vercel the dev key is refused before this.
 *
 * An error's message names the variable or the config field, never a value.
 */
import { fromBase64Url, sha256, signKeyPairFromSeed, toBase64Url, utf8 } from '@lablo/crypto';
import type { LicencePolicy } from '@lablo/protocol';
import { configDocSchema, LICENCE_DEV_SEED_LABEL, signedConfigSchema } from '@lablo/protocol';
import signedFile from '../../../../config/config.signed.json';

type Env = Readonly<Record<string, string | undefined>>;

export const LICENCE_KEY_ENV = 'LABLO_LICENCE_KEY';

/** What `pnpm sign-config keygen` writes before the seed (tools/sign-config's `SEED_PREFIX`). */
const SEED_FILE_PREFIX = 'lablo-config-seed-v1:';
const SEED_BYTES = 32;

/** The setup refused: the message is ours and names no value, so the route's log may show it. */
export class LicenceSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LicenceSetupError';
  }
}

export interface LicenceSigner {
  /** The key's public half, base64url: one of the config's `licence.tokenKeys`. */
  readonly publicKey: string;
  /** tweetnacl's 64-byte secret key, for `signLicenceToken`. */
  readonly secretKey: Uint8Array;
}

export interface LicenceSetup {
  readonly signer: LicenceSigner;
  /** The config's licence policy; null when it has none (the lock is off on every TV). */
  readonly policy: LicencePolicy | null;
  /** On Vercel (`VERCEL` set): the desktop dev app's `browser` platform is refused (step 71b2). */
  readonly production: boolean;
}

/** Whether the env holds `name` with a value (an empty one counts as unset). */
export const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

/** `a`, `a and b`, `a, b and c`. */
function listed(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * A store's env (steps 71c1 and 71c2): every one of `names`, or a `LicenceSetupError` naming the
 * ones unset (all of them and step 34 when none is set), never a value.
 */
export function requiredEnv<N extends string>(env: Env, names: readonly N[], who: string): Readonly<Record<N, string>> {
  const missing = names.filter((name) => !isSet(env, name));
  if (missing.length === names.length) throw new LicenceSetupError(`${who} needs ${listed(names)} (RELAY step 34)`);
  if (missing.length > 0) throw new LicenceSetupError(`${who} needs ${listed(missing)} too`);
  const values = {} as Record<N, string>;
  for (const name of names) values[name] = env[name]!;
  return values;
}

/** The dev licence key's seed (ADR-016 §D): public on purpose, for development and tests. */
export function licenceDevSeed(): Uint8Array {
  return sha256(utf8(LICENCE_DEV_SEED_LABEL));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b));
}

/** The seed `LABLO_LICENCE_KEY` holds. */
function seedFrom(value: string): Uint8Array {
  const line = value.trim();
  const seed = fromBase64Url(line.startsWith(SEED_FILE_PREFIX) ? line.slice(SEED_FILE_PREFIX.length) : line);
  if (seed === null || seed.length !== SEED_BYTES) throw new LicenceSetupError(`${LICENCE_KEY_ENV} is not a seed (43 base64url characters)`);
  return seed;
}

/** The key the server signs tokens with: `LABLO_LICENCE_KEY`'s, or the dev key outside Vercel. */
export function licenceSignerFrom(env: Env): LicenceSigner {
  const production = isSet(env, 'VERCEL');
  let seed: Uint8Array;
  if (isSet(env, LICENCE_KEY_ENV)) {
    seed = seedFrom(env[LICENCE_KEY_ENV]!);
    if (production && sameBytes(seed, licenceDevSeed())) throw new LicenceSetupError(`${LICENCE_KEY_ENV} is the dev key, which is public`);
  } else {
    if (production) throw new LicenceSetupError(`on Vercel the licence needs ${LICENCE_KEY_ENV} (RELAY step 34)`);
    seed = licenceDevSeed();
  }
  const pair = signKeyPairFromSeed(seed);
  return { publicKey: toBase64Url(pair.publicKey), secretKey: pair.secretKey };
}

/** The licence policy of a signed config file (its doc's `licence` block), or null when it has none. */
export function licencePolicyFrom(signed: unknown): LicencePolicy | null {
  const doc = configDocSchema.parse(JSON.parse(signedConfigSchema.parse(signed).doc));
  return doc.licence ?? null;
}

/**
 * The key and the policy, refused when the policy's `tokenKeys` don't list the key (the dev key
 * outside Vercel excepted, step 34); and whether this is production.
 */
export function licenceSetupFrom(env: Env, signed: unknown): LicenceSetup {
  const signer = licenceSignerFrom(env);
  const policy = licencePolicyFrom(signed);
  const production = isSet(env, 'VERCEL');
  const devOutsideVercel = !production && signer.publicKey === toBase64Url(signKeyPairFromSeed(licenceDevSeed()).publicKey);
  if (policy !== null && !devOutsideVercel && !policy.tokenKeys.includes(signer.publicKey)) {
    throw new LicenceSetupError('the config’s licence.tokenKeys do not list the licence key’s public key');
  }
  return { signer, policy, production };
}

const kept = globalThis as typeof globalThis & { labloLicenceSetup?: LicenceSetup };

/** The process's setup, made on first use from the env and the bundled config. */
export function licenceSetup(env: Env = process.env): LicenceSetup {
  kept.labloLicenceSetup ??= licenceSetupFrom(env, signedFile);
  return kept.labloLicenceSetup;
}

/** Forgets the process's setup (tests). */
export function resetLicenceSetup(): void {
  delete kept.labloLicenceSetup;
}
