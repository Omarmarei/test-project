import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sha256, signDetached, signKeyPairFromSeed, toBase64Url, utf8 } from '@lablo/crypto';

/**
 * Signed config releases for the live config's tests (RELAY step 94f1): the committed doc with
 * changes, signed with the config's dev key (`pnpm sign-config sign --dev`'s, which `keys.json`
 * lists as `dev`) or another key no one trusts.
 */

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The committed signed file, as `/v1/config` serves it while no release passes. */
export const committedConfig = JSON.parse(readFileSync(path.join(ROOT, 'config/config.signed.json'), 'utf8')) as { doc: string; sig: string };
export const configKeys = JSON.parse(readFileSync(path.join(ROOT, 'config/keys.json'), 'utf8')) as { production: string[]; dev: string };
/** The committed doc, parsed. */
export const committedDoc = JSON.parse(committedConfig.doc) as Record<string, unknown> & { issuedAt: number; expiresAt: number; licence: Record<string, unknown> };

/** tools/sign-config's `DEV_SEED_LABEL`: apps/web may not import tools, so a test pins the key it gives. */
export const CONFIG_DEV_SEED_LABEL = 'lablo.config.dev-key.v1';
const DEV_PAIR = signKeyPairFromSeed(sha256(utf8(CONFIG_DEV_SEED_LABEL)));
const STRANGER_PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
export const CONFIG_DEV_PUBLIC_KEY = toBase64Url(DEV_PAIR.publicKey);
/** The `stranger` key's public half: the upload's tests pass it as the production key (step 94g1). */
export const CONFIG_STRANGER_PUBLIC_KEY = toBase64Url(STRANGER_PAIR.publicKey);

const DAY = 86_400_000;

export interface ReleaseRow {
  readonly id: string;
  readonly doc: string;
  readonly sig: string;
  readonly issuedAt: Date;
  readonly expiresAt: Date;
  readonly keyId: string;
}

export interface ReleaseOptions {
  /** Days after the committed doc's issue time (default 1). */
  readonly laterDays?: number;
  /** Fields over the committed doc's (`licence` replaces the committed one; `undefined` drops it). */
  readonly doc?: Record<string, unknown>;
  /** Fields over the committed licence block. */
  readonly licence?: Record<string, unknown>;
  /** `stranger`: a key `keys.json` doesn't list. */
  readonly key?: 'dev' | 'stranger';
  /** The doc's text as is (not JSON of the fields), e.g. to break it. */
  readonly text?: string;
}

/** A release row: its doc's text, the signature over it and the doc's own times. */
export function releaseRow(options: ReleaseOptions = {}): ReleaseRow {
  const issuedAt = committedDoc.issuedAt + (options.laterDays ?? 1) * DAY;
  const fields: Record<string, unknown> = { ...committedDoc, issuedAt, expiresAt: issuedAt + 180 * DAY, licence: { ...committedDoc.licence, ...options.licence }, ...options.doc };
  const doc = options.text ?? JSON.stringify(fields);
  const pair = options.key === 'stranger' ? STRANGER_PAIR : DEV_PAIR;
  return {
    id: `r${randomBytes(16).toString('hex')}`,
    doc,
    sig: toBase64Url(signDetached(utf8(doc), pair.secretKey)),
    issuedAt: new Date(typeof fields.issuedAt === 'number' ? fields.issuedAt : issuedAt),
    expiresAt: new Date(typeof fields.expiresAt === 'number' ? fields.expiresAt : issuedAt + 180 * DAY),
    keyId: toBase64Url(pair.publicKey),
  };
}

/** A signed file as `pnpm sign-config sign --in` writes it (step 94g1), signed with the `stranger` key unless `key` says. */
export function uploadText(options: ReleaseOptions = {}): string {
  const row = releaseRow({ key: 'stranger', ...options });
  return `${JSON.stringify({ doc: row.doc, sig: row.sig }, null, 2)}\n`;
}
