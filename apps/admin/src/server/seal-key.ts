/**
 * `pnpm admin:seal-key`'s work (RELAY step 94d1; docs/design/admin-panel.md "### 4. Activation
 * codes"): a new admin seal key pair, made on Omar's PC. The secret half goes only to a file he
 * names outside every git repository (`D:/My Secrets/Lablo/`), as `ADMIN_SEAL_KEYS` takes it; the
 * public half and its id are printed for `config/admin-seal.json`.
 */
import path from 'node:path';
import type { BoxKeyPair } from '@lablo/crypto';
import { adminSealKeyId, newBoxKeyPair, toBase64Url } from '@lablo/crypto';

export interface SealKeyMade {
  readonly id: string;
  /** The public key, base64url. */
  readonly publicKey: string;
  /** The entry for `config/admin-seal.json`'s `production` list. */
  readonly configEntry: { readonly id: string; readonly publicKey: string; readonly current: true };
  /** The secret file's whole text: `[{ id, secretKey }]`, the value `ADMIN_SEAL_KEYS` takes. */
  readonly secretFile: string;
}

/** A new key pair, as the config and the secret file keep it (`pair` for tests only). */
export function newSealKey(pair: BoxKeyPair = newBoxKeyPair()): SealKeyMade {
  const id = adminSealKeyId(pair.publicKey);
  const publicKey = toBase64Url(pair.publicKey);
  return {
    id,
    publicKey,
    configEntry: { id, publicKey, current: true },
    secretFile: `${JSON.stringify([{ id, secretKey: toBase64Url(pair.secretKey) }])}\n`,
  };
}

/**
 * Why `out` can't take the secret, or null when it can: it must be given, absolute, new, and
 * outside every git repository (a `.git` in its folder or any folder above), so a commit never
 * picks it up.
 */
export function sealKeyOutProblem(out: string | undefined, exists: (file: string) => boolean): string | null {
  if (out === undefined || out === '') return 'name the secret file: --out <file> (under D:/My Secrets/Lablo/)';
  if (!path.isAbsolute(out)) return '--out must be an absolute path';
  const file = path.resolve(out);
  if (exists(file)) return '--out names a file that exists already: the secret is never overwritten';
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (exists(path.join(dir, '.git'))) return '--out is inside a git repository: keep the secret out of every repository';
    if (path.dirname(dir) === dir) return null;
  }
}
