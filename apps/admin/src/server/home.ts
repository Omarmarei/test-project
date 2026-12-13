/**
 * The home's server side (RELAY step 94f3): the main database's facts (`homeFacts`, read as
 * `lablo_admin`), less the red items closed in the panel's own database, and the abuse watch's open
 * count (`watchView`).
 *
 * A red item closed (`WatchClosed` with its `red-*` kind and subject, evidence 0) stays off the home
 * for good: each item is one event (a payment, a refund, a mail), so nothing about it grows. Close
 * takes a reason, is audited (`red.close`, the reason in the audit row) and needs a fresh step-up,
 * like the watch's Close. The panel writes nothing to the main database.
 */
import type { HomeFacts, MainDb, RedItem, RedKind } from '@lablo/web/admin';
import { RED_KINDS, RED_SUBJECT, homeFacts } from '@lablo/web/admin';
import { audited } from './audit';
import type { AdminDb } from './db';
import { reasonOf } from './desk-writes';
import { reportSettings } from './settings';
import { watchView } from './watch';

export interface RedView {
  /** The items still open, newest first. */
  readonly open: readonly RedItem[];
  /** How many were closed here. */
  readonly closed: number;
}

export interface HomeView {
  readonly facts: HomeFacts;
  readonly red: Readonly<Record<RedKind, RedView>>;
  /** The abuse watch's open flags (its page lists them). */
  readonly watchOpen: number;
  /** The zone of today and yesterday (the reports' setting, step 94h5b). */
  readonly zone: string;
}

const keyOf = (kind: string, subject: string): string => `${kind} ${subject}`;

/** The home at `now`. */
export async function homeView(admin: AdminDb, main: MainDb, now: number): Promise<HomeView> {
  const { zone } = await reportSettings(admin);
  const facts = await homeFacts(main, now, zone);
  const closed = new Set<string>();
  for (const row of await admin.watchClosed.findMany({ where: { kind: { in: [...RED_KINDS] } }, select: { kind: true, subject: true } })) closed.add(keyOf(row.kind, row.subject));
  const red = {} as Record<RedKind, RedView>;
  for (const kind of RED_KINDS) {
    const all = facts.red[kind];
    const open = all.filter((item) => !closed.has(keyOf(item.kind, item.subject)));
    red[kind] = { open, closed: all.length - open.length };
  }
  const watch = await watchView(admin, main, now);
  return { facts, red, watchOpen: watch.open.length, zone };
}

export type RedCloseAnswer = { readonly ok: true } | { readonly ok: false; readonly reason: 'bad-input' | 'no-reason' };

/** Closes one red item with Omar's reason, audited. */
export async function closeRed(deps: { readonly db: AdminDb; readonly now: () => number }, session: { readonly tokenHash: string }, input: unknown): Promise<RedCloseAnswer> {
  if (typeof input !== 'object' || input === null) return { ok: false, reason: 'bad-input' };
  const { kind, subject, reason } = input as { readonly kind?: unknown; readonly subject?: unknown; readonly reason?: unknown };
  const known = RED_KINDS.find((one) => one === kind);
  if (known === undefined || typeof subject !== 'string' || !RED_SUBJECT.test(subject)) return { ok: false, reason: 'bad-input' };
  const why = reasonOf(reason);
  if (why === null) return { ok: false, reason: 'no-reason' };
  return audited<RedCloseAnswer>(deps.db, { action: 'red.close', target: keyOf(known, subject), reason: why, sessionHash: session.tokenHash }, deps.now, async () => {
    const row = { evidence: 0, sessionHash: session.tokenHash, closedAt: new Date(deps.now()) };
    await deps.db.watchClosed.upsert({ where: { kind_subject: { kind: known, subject } }, create: { kind: known, subject, ...row }, update: row });
    return { outcome: 'ok', value: { ok: true } };
  });
}
