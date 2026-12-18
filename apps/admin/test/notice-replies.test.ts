import { DIAG_LOCALES } from '@lablo/protocol';
import { describe, expect, it } from 'vitest';
import { NOTICE_REPLIES, noticeReplyText } from '../src/ui/notice-replies';

/**
 * The takedown desk's answers (legal Task 13, step 2; src/ui/notice-replies.ts): six answers in
 * the four languages, each with the notice's reference and what it needs, the terms' numbers, and
 * no English in the Arabic.
 */

const FACTS = { ref: 'T-0042', date: '2026-12-20 14:00', reason: 'REASON-X' };

describe('the takedown desk’s answers', () => {
  it('has the six answers in four languages, each greeting, naming the reference (but "channels", which answers no notice) and signed', () => {
    expect(NOTICE_REPLIES).toEqual(['first', 'done', 'refused', 'objection', 'bundle', 'channels']);
    for (const lang of DIAG_LOCALES) {
      const texts = new Set<string>();
      for (const kind of NOTICE_REPLIES) {
        const text = noticeReplyText(lang, kind, FACTS);
        texts.add(text);
        expect(text.split('\n\n'), `${lang} ${kind}`).toHaveLength(3);
        if (kind !== 'channels') expect(text, `${lang} ${kind}`).toContain('T-0042');
        expect(text, `${lang} ${kind}`).not.toContain('…');
      }
      expect(texts.size, lang).toBe(NOTICE_REPLIES.length);
    }
  });

  it('puts in the date and the reason where each needs them, and the terms’ numbers (48 hours, 6 hours, 10 working days)', () => {
    for (const lang of DIAG_LOCALES) {
      for (const kind of ['first', 'done', 'objection'] as const) expect(noticeReplyText(lang, kind, FACTS), `${lang} ${kind}`).toContain('2026-12-20 14:00');
      expect(noticeReplyText(lang, 'refused', FACTS), lang).toContain('REASON-X');
      expect(noticeReplyText(lang, 'first', FACTS), lang).toMatch(/(^|\D)48(\D|$)/);
      expect(noticeReplyText(lang, 'done', FACTS), lang).toMatch(/(^|\D)6(\D|$)/);
      expect(noticeReplyText(lang, 'objection', FACTS), lang).toMatch(/(^|\D)10(\D|$)/);
      // A missing fact shows as a gap the desk sees, never as "undefined".
      const bare = noticeReplyText(lang, 'refused', { ref: 'T-1' });
      expect(bare, lang).toContain('…');
      expect(bare, lang).not.toContain('undefined');
    }
  });

  it('writes the Arabic with no Latin letters but the facts put in', () => {
    for (const kind of NOTICE_REPLIES) {
      expect(noticeReplyText('ar', kind, FACTS).replace('T-0042', '').replace('2026-12-20 14:00', '').replace('REASON-X', ''), kind).not.toMatch(/[A-Za-z]/);
    }
  });
});
