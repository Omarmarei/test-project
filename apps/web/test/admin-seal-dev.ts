/**
 * The admin seal's dev key pair (RELAY step 94d1): its public half is `config/admin-seal.json`'s
 * `dev`, its secret half lives in the tests only. Off production the site seals with it.
 */
import { adminSealKeyId, boxKeyPairFromSecretKey, openAdminSeal, sha256, utf8 } from '@lablo/crypto';

export const DEV_SEAL = boxKeyPairFromSecretKey(sha256(utf8('lablo-admin-seal-dev-v1')));
export const DEV_SEAL_SECRETS = [{ id: adminSealKeyId(DEV_SEAL.publicKey), secretKey: DEV_SEAL.secretKey }];
export const DEV_SEAL_ID = DEV_SEAL_SECRETS[0]!.id;

/** The code a row's seal holds, opened with the dev secret (null: no seal, or another key's). */
export function devOpened(sealed: string | null): string | null {
  if (sealed === null) return null;
  const opened = openAdminSeal(sealed, DEV_SEAL_SECRETS);
  return 'code' in opened ? opened.code : null;
}
