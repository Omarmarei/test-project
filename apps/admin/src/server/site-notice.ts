/**
 * The website's notice banner in the panel (RELAY step 94h3; docs/design/admin-panel.md §12): set a
 * notice (its text in English, and in Arabic, French and Spanish when given; when it starts and,
 * optionally, ends), end one, and the list of notices. The site shows the live one at the top of
 * its pages (`apps/web/src/server/site-notice.ts`), within a minute of a change.
 *
 * - **One live at a time:** the main database's EXCLUDE `SiteNotice_no_overlap` holds it. A new
 *   notice ends the one live at its start (its `endsAt` becomes the new start), and is refused
 *   (`overlap`) when a notice is already scheduled inside its window: end that one first. (So a
 *   scheduled notice ends the live one at its start, and cancelling it later leaves that end.) Each
 *   write takes `NOTICE_LOCK` first, so two writes at once never both pass the check.
 * - **Times** are Cairo wall-clock times from the form (`cairoTime`); a start left blank, or one
 *   already past, is now. Ending a notice sets its end to now, or to its own start for one that
 *   hasn't begun (cancelled: an empty window, never shown). Rows are never deleted.
 * - **The audit** keeps the id, the window and which languages the notice has, never its text.
 */
import { randomBytes } from 'node:crypto';
import type { MainDb, MainTx } from '@lablo/web/admin';
import { cairoTime } from '@lablo/web/admin';
import { audited } from './audit';
import type { AdminDb } from './db';
import type { NoticeField, NoticeLang } from './notice-input';
import { NOTICE_LANGS, NOTICE_TEXT_MAX } from './notice-input';

/** A notice's id: `n` and 32 lowercase hex characters (CHECK `SiteNotice_id`). */
export const NOTICE_ID = /^n[0-9a-f]{32}$/;
/** The notices the page lists, newest start first. */
export const NOTICE_ROWS = 50;
/** The advisory lock every notice write takes first (any constant of the panel's own; daily-stats' is another). */
export const NOTICE_LOCK = 94_803;

/** A notice's texts: English, and the others or null. */
export type NoticeTexts = { readonly en: string } & Readonly<Record<Exclude<NoticeLang, 'en'>, string | null>>;

/** A notice as the form sends it, checked: its texts and its window (milliseconds; `endsAt` null: until ended). */
export interface NoticeEntry {
  readonly texts: NoticeTexts;
  readonly startsAt: number;
  readonly endsAt: number | null;
}

/** Whether `text` holds a control character, which no notice does (the CHECK's `[[:cntrl:]]`: one line). */
function hasControl(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

/** A text: trimmed, 1 to `NOTICE_TEXT_MAX` characters, no control character; `''` or none for an optional one is null. */
function textOf(value: unknown, required: boolean): string | null | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return required ? undefined : null;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length > NOTICE_TEXT_MAX || hasControl(text) ? undefined : text;
}

/** A Cairo time from the form, blank as null; `undefined` for a time that isn't one. */
function timeOf(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return typeof value === 'string' ? (cairoTime(value) ?? undefined) : undefined;
}

/** The form's input checked at `now`, or the first field it refuses (`input` itself: null). */
export function noticeOf(input: unknown, now: number): NoticeEntry | { readonly field: NoticeField } | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const form = input as Readonly<Record<string, unknown>>;
  const texts: Partial<Record<NoticeLang, string | null>> = {};
  for (const lang of NOTICE_LANGS) {
    const text = textOf(form[lang], lang === 'en');
    if (text === undefined) return { field: lang };
    texts[lang] = text;
  }
  const from = timeOf(form.startsAt);
  if (from === undefined) return { field: 'startsAt' };
  // A start left blank, or already past, is now.
  const startsAt = from === null || from < now ? now : from;
  const endsAt = timeOf(form.endsAt);
  if (endsAt === undefined || (endsAt !== null && endsAt <= startsAt)) return { field: 'endsAt' };
  return { texts: { en: texts.en ?? '', ar: texts.ar ?? null, fr: texts.fr ?? null, es: texts.es ?? null }, startsAt, endsAt };
}

/** The languages a notice has, in `NOTICE_LANGS`' order (what the audit and the table name). */
export function noticeLangs(texts: NoticeTexts): readonly NoticeLang[] {
  return NOTICE_LANGS.filter((lang) => texts[lang] !== null);
}

/** A notice's state at `now`: showing, scheduled, ended, or cancelled before it began. */
export type NoticeState = 'live' | 'scheduled' | 'ended' | 'cancelled';

export function noticeState(window: { readonly startsAt: number; readonly endsAt: number | null }, now: number): NoticeState {
  if (window.endsAt !== null && window.endsAt <= window.startsAt) return 'cancelled';
  if (window.endsAt !== null && window.endsAt <= now) return 'ended';
  return window.startsAt > now ? 'scheduled' : 'live';
}

export type NoticeAnswer =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly reason: 'bad-input' }
  | { readonly ok: false; readonly reason: 'field'; readonly field: NoticeField }
  | { readonly ok: false; readonly reason: 'overlap' }
  | { readonly ok: false; readonly reason: 'not-found' }
  | { readonly ok: false; readonly reason: 'ended' };

type Deps = { readonly db: AdminDb; readonly now: () => number };

const iso = (at: number | null): string | null => (at === null ? null : new Date(at).toISOString());

/** `NOTICE_LOCK`, for the rest of `tx`. */
async function lockNotices(tx: MainTx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${NOTICE_LOCK}::bigint)`;
}

/**
 * Sets a notice: the form checked (a field it refuses is named, with no audit), then, audited
 * `notice.set`, in one transaction: the notice live at its start ended there, `overlap` when one is
 * scheduled inside its window, and one INSERT as `lablo_admin`.
 */
export async function setNotice(deps: Deps, session: { readonly tokenHash: string }, main: MainDb, input: unknown): Promise<NoticeAnswer> {
  const now = deps.now();
  const entry = noticeOf(input, now);
  if (entry === null) return { ok: false, reason: 'bad-input' };
  if ('field' in entry) return { ok: false, reason: 'field', field: entry.field };
  const id = `n${randomBytes(16).toString('hex')}`;
  const said = { startsAt: iso(entry.startsAt), endsAt: iso(entry.endsAt), langs: noticeLangs(entry.texts) };
  return audited<NoticeAnswer>(deps.db, { action: 'notice.set', target: id, before: said, sessionHash: session.tokenHash }, deps.now, async () => {
    const ended = await main.$transaction(async (tx): Promise<number | null> => {
      await lockNotices(tx);
      const open = await tx.siteNotice.findMany({
        where: { OR: [{ endsAt: null }, { endsAt: { gt: new Date(entry.startsAt) } }], ...(entry.endsAt === null ? {} : { startsAt: { lt: new Date(entry.endsAt) } }) },
        select: { id: true, startsAt: true, endsAt: true },
      });
      // A cancelled notice's window is empty: it overlaps nothing.
      const overlapping = open.filter((row) => row.endsAt === null || row.endsAt > row.startsAt);
      if (overlapping.some((row) => row.startsAt.getTime() >= entry.startsAt)) return null;
      const live = overlapping.map((row) => row.id);
      if (live.length > 0) await tx.siteNotice.updateMany({ where: { id: { in: live } }, data: { endsAt: new Date(entry.startsAt) } });
      await tx.siteNotice.createMany({
        data: [{ id, ...entry.texts, startsAt: new Date(entry.startsAt), endsAt: entry.endsAt === null ? null : new Date(entry.endsAt), createdAt: new Date(now) }],
      });
      return live.length;
    });
    if (ended === null) return { outcome: 'refused', after: { reason: 'overlap' }, value: { ok: false, reason: 'overlap' } };
    return { outcome: 'ok', after: { ...said, ended }, value: { ok: true, id } };
  });
}

/**
 * Ends a notice, audited `notice.end`: its end becomes now, or its own start for one that hasn't
 * begun; `not-found` for no such notice, `ended` for one already ended or cancelled.
 */
export async function endNotice(deps: Deps, session: { readonly tokenHash: string }, main: MainDb, input: unknown): Promise<NoticeAnswer> {
  const id = typeof input === 'object' && input !== null ? (input as { readonly id?: unknown }).id : undefined;
  if (typeof id !== 'string' || !NOTICE_ID.test(id)) return { ok: false, reason: 'bad-input' };
  return audited<NoticeAnswer>(deps.db, { action: 'notice.end', target: id, sessionHash: session.tokenHash }, deps.now, async () => {
    const done = await main.$transaction(async (tx): Promise<{ readonly reason: 'not-found' | 'ended' } | { readonly endsAt: number; readonly cancelled: boolean }> => {
      await lockNotices(tx);
      const row = await tx.siteNotice.findUnique({ where: { id }, select: { startsAt: true, endsAt: true } });
      if (row === null) return { reason: 'not-found' };
      const now = deps.now();
      const window = { startsAt: row.startsAt.getTime(), endsAt: row.endsAt === null ? null : row.endsAt.getTime() };
      const state = noticeState(window, now);
      if (state === 'ended' || state === 'cancelled') return { reason: 'ended' };
      const endsAt = state === 'scheduled' ? window.startsAt : now;
      await tx.siteNotice.updateMany({ where: { id }, data: { endsAt: new Date(endsAt) } });
      return { endsAt, cancelled: state === 'scheduled' };
    });
    if ('reason' in done) return { outcome: 'refused', after: { reason: done.reason }, value: { ok: false, reason: done.reason } };
    return { outcome: 'ok', after: { endsAt: iso(done.endsAt), cancelled: done.cancelled }, value: { ok: true, id } };
  });
}

/** A notice as the page lists it. */
export interface NoticeRow {
  readonly id: string;
  readonly texts: NoticeTexts;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly state: NoticeState;
}

/** The newest `NOTICE_ROWS` notices by their start, each with its state at `now`, and how many there are. */
export async function noticeView(main: MainDb, now: number): Promise<{ readonly rows: readonly NoticeRow[]; readonly total: number }> {
  const [found, total] = await Promise.all([main.siteNotice.findMany({ orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }], take: NOTICE_ROWS }), main.siteNotice.count()]);
  const rows = found.map(
    (row): NoticeRow => ({
      id: row.id,
      texts: { en: row.en, ar: row.ar, fr: row.fr, es: row.es },
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      state: noticeState({ startsAt: row.startsAt.getTime(), endsAt: row.endsAt === null ? null : row.endsAt.getTime() }, now),
    }),
  );
  return { rows, total };
}
