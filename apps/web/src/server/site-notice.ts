/**
 * The website's notice banner (RELAY step 94h3; docs/design/admin-panel.md §12): the notice Omar
 * sets in the panel (`SiteNotice`, migration `20261221100000_site_notice`), shown by `SiteHeader` at
 * the top of the home, buy, legal, lost, reminder and email-update pages (not the phone pages `/p`,
 * `/r`, `/h`).
 *
 * - **The read** copies the price book's (`price-book.ts`): one query per process a minute at most
 *   (`SITE_NOTICE_CACHE_MS`), kept on `globalThis`. It takes the notice live at that moment; its end
 *   is checked again on each page, so an ended notice goes at its time, while a scheduled one, or
 *   one the panel ends early, appears or goes within the minute.
 * - **A failed read never breaks a page:** it keeps the last good read at any age, else shows no
 *   notice, and logs the error's name only.
 * - **The language:** the page's own text, else the English (required), each with its own `lang`
 *   and `dir` (an Arabic page shows the English left to right when the notice has no Arabic).
 */
import type { PrismaClient } from '../generated/prisma/client';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { db } from './db';

/** How long a process keeps its read of the notice. */
export const SITE_NOTICE_CACHE_MS = 60_000;

/** A notice as read: its texts (English required) and its window, in milliseconds. */
export interface SiteNoticeRead {
  readonly texts: { readonly en: string } & Partial<Readonly<Record<Exclude<Lang, 'en'>, string>>>;
  readonly startsAt: number;
  readonly endsAt: number | null;
}

/** What a page shows: the text, its language and its direction. */
export interface NoticeShown {
  readonly text: string;
  readonly lang: Lang;
  readonly dir: 'ltr' | 'rtl';
}

/** The notice `read` shows at `now` in `lang`: null outside its window; the page's language, else English. */
export function noticeIn(read: SiteNoticeRead | null, lang: Lang, now: number): NoticeShown | null {
  if (read === null || now < read.startsAt || (read.endsAt !== null && now >= read.endsAt)) return null;
  const own = lang === 'en' ? undefined : read.texts[lang];
  const shown: Lang = own === undefined ? 'en' : lang;
  return { text: own ?? read.texts.en, lang: shown, dir: dirOf(shown) };
}

/** The notice live at `now` in the database, or null. */
export async function readSiteNotice(client: PrismaClient, now: number): Promise<SiteNoticeRead | null> {
  const at = new Date(now);
  const row = await client.siteNotice.findFirst({
    where: { startsAt: { lte: at }, OR: [{ endsAt: null }, { endsAt: { gt: at } }] },
    orderBy: { startsAt: 'desc' },
    select: { en: true, ar: true, fr: true, es: true, startsAt: true, endsAt: true },
  });
  if (row === null) return null;
  const texts: { en: string } & Partial<Record<Exclude<Lang, 'en'>, string>> = { en: row.en };
  if (row.ar !== null) texts.ar = row.ar;
  if (row.fr !== null) texts.fr = row.fr;
  if (row.es !== null) texts.es = row.es;
  return { texts, startsAt: row.startsAt.getTime(), endsAt: row.endsAt === null ? null : row.endsAt.getTime() };
}

/** What `siteNotice` reads: the database and the clock. */
export interface SiteNoticeDeps {
  readonly db: () => PrismaClient;
  readonly now: () => number;
}

const liveDeps: SiteNoticeDeps = { db, now: Date.now };

const kept = globalThis as typeof globalThis & { labloSiteNotice?: { readonly read: SiteNoticeRead | null; readonly at: number } };

/**
 * The notice a page shows in `lang`, or null: from the process's read of the last minute, else a
 * new read. A failed read keeps the last good one at any age, else shows none; it never throws.
 */
export async function siteNotice(lang: Lang, deps: SiteNoticeDeps = liveDeps): Promise<NoticeShown | null> {
  const now = deps.now();
  const last = kept.labloSiteNotice;
  if (last !== undefined && now >= last.at && now - last.at < SITE_NOTICE_CACHE_MS) return noticeIn(last.read, lang, now);
  try {
    const read = await readSiteNotice(deps.db(), now);
    kept.labloSiteNotice = { read, at: now };
    return noticeIn(read, lang, now);
  } catch (error) {
    console.error(`site notice: ${last === undefined ? 'no notice shown' : 'keeps the last read'} (${error instanceof Error ? error.name : 'unknown'})`);
    return last === undefined ? null : noticeIn(last.read, lang, now);
  }
}

/** Forgets the process's kept read (tests). */
export function resetSiteNotice(): void {
  delete kept.labloSiteNotice;
}
