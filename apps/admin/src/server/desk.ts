/**
 * The find and support desk's server side (RELAY step 94b1; docs/design/admin-panel.md "### 2. Find
 * and support desk"): the main database as `lablo_admin`, and what the search action answers.
 *
 * The search box sends `{ text }`, what was typed, or `{ householdId }`, which it derived in the
 * browser from a typed Lablo code (the code itself never leaves the browser). Nothing here logs a
 * query; `sortDeskQuery` refuses a Lablo code typed past the box without searching it.
 */
import type { DeskHit, MainDb } from '@lablo/web/admin';
import { deskSearch, mainDb, sortDeskQuery } from '@lablo/web/admin';
import { readAdminEnv } from './env';

/** A `householdId` or a `tvIdHash`: 32 bytes, base64url. */
export const DESK_KEY = /^[A-Za-z0-9_-]{43}$/;
/** A website order's id: `o` and 32 hex characters. */
export const DESK_ORDER_ID = /^o[0-9a-f]{32}$/;
/** A support code as it is stored (`diagCode`): 6 Crockford characters in capitals. */
export const DESK_SUPPORT_CODE = /^[0-9A-HJKMNP-TV-Z]{6}$/;

/** What the search action answers: the hits, or why it searched nothing. */
export type DeskAnswer = { readonly ok: true; readonly hits: readonly DeskHit[] } | { readonly ok: false; readonly reason: 'empty' | 'too-long' | 'lablo-code' | 'bad-input' };

/** The search: `input` is whatever the request sent, so every shape but the two is refused. */
export async function deskFind(db: MainDb, input: unknown): Promise<DeskAnswer> {
  if (typeof input !== 'object' || input === null) return { ok: false, reason: 'bad-input' };
  const keys = Object.keys(input);
  if (keys.length !== 1) return { ok: false, reason: 'bad-input' };
  const { text, householdId } = input as { readonly text?: unknown; readonly householdId?: unknown };
  if (typeof householdId === 'string') {
    if (!DESK_KEY.test(householdId)) return { ok: false, reason: 'bad-input' };
    return { ok: true, hits: await deskSearch(db, [{ kind: 'hash', value: householdId }]) };
  }
  if (typeof text !== 'string') return { ok: false, reason: 'bad-input' };
  const sorted = sortDeskQuery(text);
  if (!sorted.ok) return sorted;
  return { ok: true, hits: await deskSearch(db, sorted.queries) };
}

/** The process's main database (`DATABASE_URL`, as `lablo_admin`). Throws while the env is wrong; the proxy refuses every request then anyway. */
export function panelMainDb(): MainDb {
  const read = readAdminEnv(process.env, process.env.VERCEL !== undefined && process.env.VERCEL !== '');
  if (!read.ok) throw new Error('the admin panel env is wrong (see readAdminEnv)');
  return mainDb(read.databases.main);
}
