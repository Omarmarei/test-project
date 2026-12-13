/**
 * The website notice's form values (RELAY step 94h3), in a module of its own with no server import:
 * the panel's client form takes its languages and limits from here, while `site-notice.ts` (which
 * reads the main database) checks what it sends.
 */

/** The notice's languages, the website's (`LANGS`): English required, the others optional. */
export const NOTICE_LANGS = ['en', 'ar', 'fr', 'es'] as const;
export type NoticeLang = (typeof NOTICE_LANGS)[number];

/** The longest text in a language (CHECK `SiteNotice_text`). */
export const NOTICE_TEXT_MAX = 300;

/** The form's fields, which a refusal names: a language's text, the start, the end. */
export type NoticeField = NoticeLang | 'startsAt' | 'endsAt';

/** Each language's direction, for the form's fields and the table's cells. */
export function noticeDir(lang: NoticeLang): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}
