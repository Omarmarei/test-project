import { describe, expect, it } from 'vitest';
import { NOTICE_TEXT_MAX, noticeDir } from '../src/server/notice-input';
import { noticeLangs, noticeOf, noticeState } from '../src/server/site-notice';

/** 2026-12-20 10:00 UTC, 12:00 in Cairo (UTC+2 in December). */
const NOW = Date.UTC(2026, 11, 20, 10);
const form = (over: Record<string, unknown> = {}) => ({ en: 'The store pages are being updated.', ar: '', fr: '', es: '', startsAt: '', endsAt: '', ...over });

describe('noticeOf (RELAY step 94h3)', () => {
  it('takes the texts trimmed, the blank languages as none, and a blank start as now', () => {
    expect(noticeOf(form({ en: '  Back soon.  ', ar: ' قريبا ', es: 'Pronto.' }), NOW)).toStrictEqual({ texts: { en: 'Back soon.', ar: 'قريبا', fr: null, es: 'Pronto.' }, startsAt: NOW, endsAt: null });
    // Fields the form leaves out are blank too.
    expect(noticeOf({ en: 'Hi' }, NOW)).toStrictEqual({ texts: { en: 'Hi', ar: null, fr: null, es: null }, startsAt: NOW, endsAt: null });
  });

  it('reads the times as Cairo’s; a start already past is now; the end after the start', () => {
    expect(noticeOf(form({ startsAt: '2026-12-21T09:30', endsAt: '2026-12-21T18:00' }), NOW)).toMatchObject({ startsAt: Date.UTC(2026, 11, 21, 7, 30), endsAt: Date.UTC(2026, 11, 21, 16) });
    expect(noticeOf(form({ startsAt: '2026-12-20T11:59', endsAt: '2026-12-20T12:01' }), NOW)).toMatchObject({ startsAt: NOW, endsAt: NOW + 60_000 });
    for (const endsAt of ['2026-12-20T12:00', '2026-12-20T11:00', '2026-12-21T09:30']) expect(noticeOf(form({ startsAt: endsAt === '2026-12-21T09:30' ? '2026-12-21T09:30' : '', endsAt }), NOW), endsAt).toStrictEqual({ field: 'endsAt' });
    for (const bad of ['2026-12-20', '2026-02-30T10:00', '2026-12-20T24:00', 'tomorrow', 7]) {
      expect(noticeOf(form({ startsAt: bad }), NOW), String(bad)).toStrictEqual({ field: 'startsAt' });
      expect(noticeOf(form({ endsAt: bad }), NOW), String(bad)).toStrictEqual({ field: 'endsAt' });
    }
  });

  it('refuses a missing English, a text too long, on two lines or not a string, and names its field', () => {
    for (const en of ['', '   ', undefined, null]) expect(noticeOf(form({ en }), NOW), String(en)).toStrictEqual({ field: 'en' });
    for (const lang of ['en', 'ar', 'fr', 'es']) {
      for (const bad of ['x'.repeat(NOTICE_TEXT_MAX + 1), 'two\nlines', 'a\ttab', 'bell\u0007', 'c1\u0085', 3, ['x']]) expect(noticeOf(form({ [lang]: bad }), NOW), `${lang} ${JSON.stringify(bad)}`).toStrictEqual({ field: lang });
      expect(noticeOf(form({ [lang]: 'x'.repeat(NOTICE_TEXT_MAX) }), NOW), lang).not.toHaveProperty('field');
    }
    for (const input of [null, 'text', ['en'], 3]) expect(noticeOf(input, NOW)).toBeNull();
  });
});

describe('a notice’s state and languages (RELAY step 94h3)', () => {
  it('is live from its start until its end (excluded), scheduled before, ended after, cancelled for an empty window', () => {
    expect(noticeState({ startsAt: NOW, endsAt: null }, NOW)).toBe('live');
    expect(noticeState({ startsAt: NOW, endsAt: NOW + 1 }, NOW)).toBe('live');
    expect(noticeState({ startsAt: NOW + 1, endsAt: null }, NOW)).toBe('scheduled');
    expect(noticeState({ startsAt: NOW - 2, endsAt: NOW }, NOW)).toBe('ended');
    expect(noticeState({ startsAt: NOW + 5, endsAt: NOW + 5 }, NOW)).toBe('cancelled');
    expect(noticeState({ startsAt: NOW - 5, endsAt: NOW - 5 }, NOW)).toBe('cancelled');
  });

  it('names the languages a notice has in the site’s order, each with its direction', () => {
    expect(noticeLangs({ en: 'a', ar: null, fr: 'b', es: null })).toStrictEqual(['en', 'fr']);
    expect(noticeLangs({ en: 'a', ar: 'ب', fr: 'c', es: 'd' })).toStrictEqual(['en', 'ar', 'fr', 'es']);
    expect(['en', 'ar', 'fr', 'es'].map((lang) => noticeDir(lang as 'en'))).toStrictEqual(['ltr', 'rtl', 'ltr', 'ltr']);
  });
});
