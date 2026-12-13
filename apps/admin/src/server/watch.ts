/**
 * The watch page's server side (RELAY step 94c5): the abuse flags (`watchFlags`, read from the main
 * database as `lablo_admin`) less the ones closed in the panel's own database, and Close.
 *
 * A closed flag (`WatchClosed`: kind, subject, the evidence the page showed, the session, the time)
 * stays off the page while its evidence is at most what it was closed at, and comes back once it
 * grows: a new refused join, another failed code, one more country. Closing it again moves the
 * row on. Close is audited (`watch.close`) and needs a fresh step-up, like the desk's writes.
 */
import type { MainDb, WatchFlag, WatchKind } from '@lablo/web/admin';
import { WATCH_KINDS, WATCH_SUBJECTS, watchFlags } from '@lablo/web/admin';
import { audited } from './audit';
import type { AdminDb } from './db';
import { DESK_KEY } from './desk';
import { BATCH_ID } from './desk-writes';

export interface WatchView {
  /** The flags to look at. */
  readonly open: readonly WatchFlag[];
  /** How many flags are left out because they were closed at their evidence or above. */
  readonly closed: number;
}

const keyOf = (kind: string, subject: string): string => `${kind} ${subject}`;

/** The watch at `now`: every flag, less those closed at their evidence or above. */
export async function watchView(admin: AdminDb, main: MainDb, now: number): Promise<WatchView> {
  const flags = await watchFlags(main, now);
  const closed = new Map<string, number>();
  for (const row of await admin.watchClosed.findMany({ select: { kind: true, subject: true, evidence: true } })) closed.set(keyOf(row.kind, row.subject), row.evidence);
  const open = flags.filter((flag) => {
    const at = closed.get(keyOf(flag.kind, flag.subject));
    return at === undefined || flag.evidence > at;
  });
  return { open, closed: flags.length - open.length };
}

/** The largest evidence Close takes (the column is a 4-byte integer). */
const EVIDENCE_MAX = 2_147_483_647;

export type CloseAnswer = { readonly ok: true } | { readonly ok: false; readonly reason: 'bad-input' };

/** `{ kind, subject, evidence }` as the page showed them, or null. */
function closeInput(input: unknown): { readonly kind: WatchKind; readonly subject: string; readonly evidence: number } | null {
  if (typeof input !== 'object' || input === null) return null;
  const { kind, subject, evidence } = input as { readonly kind?: unknown; readonly subject?: unknown; readonly evidence?: unknown };
  const known = WATCH_KINDS.find((one) => one === kind);
  if (known === undefined) return null;
  // A batch's id is shorter than the hashes and household ids the other kinds name.
  if (typeof subject !== 'string' || !(WATCH_SUBJECTS[known] === 'batch' ? BATCH_ID : DESK_KEY).test(subject)) return null;
  if (typeof evidence !== 'number' || !Number.isInteger(evidence) || evidence < 0 || evidence > EVIDENCE_MAX) return null;
  return { kind: known, subject, evidence };
}

/** Closes a flag at the evidence the page showed (a flag closed before is moved on), audited. */
export async function closeFlag(deps: { readonly db: AdminDb; readonly now: () => number }, session: { readonly tokenHash: string }, input: unknown): Promise<CloseAnswer> {
  const parsed = closeInput(input);
  if (parsed === null) return { ok: false, reason: 'bad-input' };
  const { kind, subject, evidence } = parsed;
  return audited<CloseAnswer>(deps.db, { action: 'watch.close', target: keyOf(kind, subject), sessionHash: session.tokenHash }, deps.now, async () => {
    const row = { evidence, sessionHash: session.tokenHash, closedAt: new Date(deps.now()) };
    await deps.db.watchClosed.upsert({ where: { kind_subject: { kind, subject } }, create: { kind, subject, ...row }, update: row });
    return { outcome: 'ok', after: { evidence }, value: { ok: true } };
  });
}
