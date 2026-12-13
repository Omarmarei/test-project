/**
 * Reveal one batch code (RELAY step 94d2; docs/design/admin-panel.md "### 4. Activation codes"):
 * the code's seal (`Voucher.sealedCode`, made when the code was) opened with the panel's own keys
 * (`ADMIN_SEAL_KEYS`), only here: the site seals and never opens (apps/web's grep test). It shows
 * a code, so its action needs a fresh step-up (`write`), and the opening runs inside `audited`: the
 * `start` row first, so a reveal the log can't record never happens. The audit names the batch and
 * the code's number, never the code. An opened code must hash to the row's `codeHash` (a seal
 * moved onto another row opens to a code that isn't this one: `corrupt`).
 */
import type { AdminSealSecret } from '@lablo/crypto';
import { openAdminSeal } from '@lablo/crypto';
import type { MainDb } from '@lablo/web/admin';
import { voucherHash } from '@lablo/web/admin';
import { audited } from './audit';
import { BATCH_ID } from './desk-writes';
import type { WriteDeps } from './desk-writes';
import { readAdminEnv } from './env';

/**
 * The answer: the code; or why not: `not-sealed` (made before sealing, or while production listed
 * no seal key), `no-keys` (`ADMIN_SEAL_KEYS` isn't set), `key-gone` (its key isn't among them),
 * `corrupt` (the seal doesn't open, or opens to another code).
 */
export type RevealAnswer = { readonly ok: true; readonly code: string } | { readonly ok: false; readonly reason: 'bad-input' | 'not-found' | 'not-sealed' | 'no-keys' | 'key-gone' | 'corrupt' };

/** `{ batchId, index }`: the batch's code with that number. */
function targetOf(input: unknown): { readonly batchId: string; readonly index: number } | null {
  if (typeof input !== 'object' || input === null) return null;
  const { batchId, index } = input as { readonly batchId?: unknown; readonly index?: unknown };
  if (typeof batchId !== 'string' || !BATCH_ID.test(batchId)) return null;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 1) return null;
  return { batchId, index };
}

/** Opens the code `input` names with `keys`, audited by the batch and the number. */
export async function revealCode(deps: WriteDeps, session: { readonly tokenHash: string }, db: MainDb, keys: readonly AdminSealSecret[], input: unknown): Promise<RevealAnswer> {
  const target = targetOf(input);
  if (target === null) return { ok: false, reason: 'bad-input' };
  const row = await db.voucher.findUnique({ where: { batchId_index: target }, select: { codeHash: true, sealedCode: true, sealKeyId: true } });
  if (row === null) return { ok: false, reason: 'not-found' };
  const sealed = row.sealedCode;
  if (sealed === null) return { ok: false, reason: 'not-sealed' };
  if (keys.length === 0) return { ok: false, reason: 'no-keys' };
  const auditTarget = `batch ${target.batchId} code ${target.index}`;
  return audited<RevealAnswer>(deps.db, { action: 'voucher.reveal', target: auditTarget, sessionHash: session.tokenHash }, deps.now, () => {
    const opened = openAdminSeal(sealed, keys);
    if ('refused' in opened) {
      const reason = opened.refused === 'no-key' ? 'key-gone' : 'corrupt';
      return Promise.resolve({ outcome: 'failed', after: { key: row.sealKeyId, reason }, value: { ok: false, reason } });
    }
    if (voucherHash(opened.code) !== row.codeHash) return Promise.resolve({ outcome: 'failed', after: { key: row.sealKeyId, reason: 'corrupt' }, value: { ok: false, reason: 'corrupt' } });
    return Promise.resolve({ outcome: 'ok', after: { key: row.sealKeyId }, value: { ok: true, code: opened.code } });
  });
}

/** The panel's seal keys (`ADMIN_SEAL_KEYS`; none while it is unset). Throws while the env is wrong; the proxy refuses every request then anyway. */
export function panelSealKeys(): readonly AdminSealSecret[] {
  const read = readAdminEnv(process.env, process.env.VERCEL !== undefined && process.env.VERCEL !== '');
  if (!read.ok) throw new Error('the admin panel env is wrong (see readAdminEnv)');
  return read.sealKeys;
}
