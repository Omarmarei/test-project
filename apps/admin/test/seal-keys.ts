import type { AdminSealSecret, BoxKeyPair } from '@lablo/crypto';
import { adminSealKeyId, boxKeyPairFromSecretKey, openAdminSeal, sha256, toBase64Url, utf8 } from '@lablo/crypto';
import type { AdminSealConfig } from '@lablo/web/admin';
import { adminSealConfigFrom } from '@lablo/web/admin';

/**
 * The admin seal's keys in the panel's tests (RELAY step 94d1). The dev pair is the one
 * `config/admin-seal.json` lists (its secret half lives in the tests only, as apps/web's
 * `test/admin-seal-dev.ts`); the two production pairs are made up for a test config.
 */
const pairOf = (seed: string): BoxKeyPair => boxKeyPairFromSecretKey(sha256(utf8(seed)));

export const DEV_PAIR = pairOf('lablo-admin-seal-dev-v1');
export const PROD_PAIR = pairOf('lablo-admin-seal-test-production-a');
export const OLD_PAIR = pairOf('lablo-admin-seal-test-production-b');

const idOf = (pair: BoxKeyPair): string => adminSealKeyId(pair.publicKey);

/** A config with two production keys (the first current) beside the real dev key. */
export const TEST_SEAL_CONFIG: AdminSealConfig = adminSealConfigFrom({
  production: [
    { id: idOf(PROD_PAIR), publicKey: toBase64Url(PROD_PAIR.publicKey), current: true },
    { id: idOf(OLD_PAIR), publicKey: toBase64Url(OLD_PAIR.publicKey) },
  ],
  dev: { id: idOf(DEV_PAIR), publicKey: toBase64Url(DEV_PAIR.publicKey) },
});

/** A pair as `ADMIN_SEAL_KEYS` lists it. */
export const sealEntry = (pair: BoxKeyPair): { id: string; secretKey: string } => ({ id: idOf(pair), secretKey: toBase64Url(pair.secretKey) });

/** A pair as `openAdminSeal` takes it. */
export const sealSecret = (pair: BoxKeyPair): AdminSealSecret => ({ id: idOf(pair), secretKey: pair.secretKey });

/** The code a seal holds under the dev key (null: none, or another key's). */
export function devOpened(sealed: string | null): string | null {
  if (sealed === null) return null;
  const opened = openAdminSeal(sealed, [sealSecret(DEV_PAIR)]);
  return 'code' in opened ? opened.code : null;
}
