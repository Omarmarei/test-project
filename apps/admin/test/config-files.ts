import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sha256, signDetached, signKeyPairFromSeed, toBase64Url, utf8 } from '@lablo/crypto';

/**
 * Signed configs for the control room's tests (RELAY step 94g3), as apps/web/test/config-release.ts
 * makes them for the live config's (the panel may not import another app's tests): the committed
 * doc with changes, signed with the config's dev key (keys.json's `dev`) or a `stranger` key no
 * file lists, which a test passes as the production key (no test holds a production seed).
 */

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The committed signed file, which the site serves while no release passes. */
export const committedConfig = JSON.parse(readFileSync(path.join(ROOT, 'config/config.signed.json'), 'utf8')) as { doc: string; sig: string };
export const committedDoc = JSON.parse(committedConfig.doc) as Record<string, unknown> & { issuedAt: number; expiresAt: number; licence: Record<string, unknown> & { tokenKeys: string[] } };

/** tools/sign-config's `DEV_SEED_LABEL` (pinned by apps/web's tests). */
const DEV_PAIR = signKeyPairFromSeed(sha256(utf8('lablo.config.dev-key.v1')));
const STRANGER_PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
export const DEV_KEY = toBase64Url(DEV_PAIR.publicKey);
export const STRANGER_KEY = toBase64Url(STRANGER_PAIR.publicKey);

export const DAY = 86_400_000;

export interface Signed {
  readonly id: string;
  readonly doc: string;
  readonly sig: string;
  readonly issuedAt: Date;
  readonly expiresAt: Date;
  readonly keyId: string;
}

/**
 * The committed doc `laterDays` after its issue time (180 days to expiry), with `fields` over it
 * (an `expiresAt` among them too), signed with `key`: a release row's columns (with a fresh id),
 * and the file the signer writes.
 */
export function signed(laterDays: number, key: 'dev' | 'stranger', fields: Record<string, unknown> = {}): Signed & { readonly file: string } {
  const issuedAt = committedDoc.issuedAt + laterDays * DAY;
  const content = { ...committedDoc, issuedAt, expiresAt: issuedAt + 180 * DAY, ...fields };
  const doc = JSON.stringify(content);
  const pair = key === 'dev' ? DEV_PAIR : STRANGER_PAIR;
  const sig = toBase64Url(signDetached(utf8(doc), pair.secretKey));
  return { id: `r${randomBytes(16).toString('hex')}`, doc, sig, issuedAt: new Date(content.issuedAt), expiresAt: new Date(content.expiresAt), keyId: toBase64Url(pair.publicKey), file: `${JSON.stringify({ doc, sig }, null, 2)}\n` };
}
