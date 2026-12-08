import { describe, expect, it } from 'vitest';
import { LANGS } from '../src/phone/lang';
import { CODE_MAIL_WORDS } from '../src/server/buyer-mail';
import { BUYER_ENDED_KEPT_MS, endDate, REMINDER_STAGES, REMINDER_WORDS, reminderLinks, reminderMail, reminderStage } from '../src/server/reminders';

/**
 * The reminders' stages, words and shape (decision 16, RELAY step 87d): plain text in the row's
 * language, the end's date in UTC with the site's digits, the buy page's link and the stop link on
 * their own lines, and `List-Unsubscribe` with its one-click POST (RFC 8058). Who gets one, when,
 * and once, is in daily.web.test.ts.
 */

const DAY = 86_400_000;
const TOKEN = `b${'0'.repeat(32)}.${'s'.repeat(43)}`;
const ORIGIN = 'https://lablo.example';
const NB = String.fromCharCode(0xa0);
const NNB = String.fromCharCode(0x202f);
/** 6 January 2027, 09:00 UTC; 23:30 UTC the day before is the 6th in the Gulf, still the 5th in UTC. */
const END = Date.UTC(2027, 0, 6, 9, 0, 0);
const LATE = Date.UTC(2027, 0, 5, 23, 30, 0);

/** An Arabic letter (U+0621 to U+064A), by code: lint refuses the characters in a pattern. */
const startsArabic = (line: string): boolean => line.charCodeAt(0) >= 0x621 && line.charCodeAt(0) <= 0x64a;

describe('the stage a reminder is due in', () => {
  it('is the 30-day mail with 30 days or fewer left, the 7-day mail with 7 or fewer, none after more than 30 or once ended', () => {
    expect(REMINDER_STAGES).toStrictEqual([30, 7]);
    expect(reminderStage(30 * DAY + 1)).toBeNull();
    expect(reminderStage(30 * DAY)).toBe(30);
    expect(reminderStage(7 * DAY + 1)).toBe(30);
    expect(reminderStage(7 * DAY)).toBe(7);
    expect(reminderStage(1)).toBe(7);
    expect(reminderStage(0)).toBeNull();
    expect(reminderStage(-DAY)).toBeNull();
  });

  it('keeps a row 30 days after the end', () => {
    expect(BUYER_ENDED_KEPT_MS).toBe(30 * DAY);
  });
});

describe('the end’s date', () => {
  it('is written in UTC, with Latin digits in Arabic (ADR-011) and the markets’ French and Spanish', () => {
    expect(LANGS.map((lang) => endDate(lang, END))).toStrictEqual(['January 6, 2027', '6 يناير 2027', '6 janvier 2027', '6 de enero de 2027']);
    expect(endDate('en', LATE)).toBe('January 5, 2027');
  });
});

describe('the reminder', () => {
  it('links the buy page in the mail’s language, beside the stop links', () => {
    expect(reminderLinks(ORIGIN, 'fr', TOKEN)).toStrictEqual({ stop: `${ORIGIN}/remind/stop?t=${TOKEN}&lang=fr`, oneClick: `${ORIGIN}/v1/buyer/stop?t=${TOKEN}`, buy: `${ORIGIN}/buy?lang=fr` });
  });

  for (const lang of LANGS) {
    for (const stage of REMINDER_STAGES) {
      it(`in ${lang}, the ${stage}-day mail`, () => {
        const links = reminderLinks(ORIGIN, lang, TOKEN);
        const mail = reminderMail('buyer@example.com', lang, stage, END, links);
        const words = REMINDER_WORDS[lang];
        const shared = CODE_MAIL_WORDS[lang];
        const date = endDate(lang, END);
        expect(mail.to).toBe('buyer@example.com');
        expect(mail.subject).toBe(words.subject.replace('{date}', date));
        expect(mail.headers).toStrictEqual({ 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
        const lines = mail.text.split('\n');
        expect(lines[0]).toBe(shared.hello);
        expect(lines).toContain(words.ends.replace('{date}', date));
        // The 7-day mail says it is the last one.
        expect(lines.includes(words.last)).toBe(stage === 7);
        // The two links stand on their own lines, after their words; nothing else is a link.
        expect(lines.filter((line) => line.includes('://'))).toStrictEqual([links.buy, links.stop]);
        expect(lines.indexOf(links.buy)).toBe(lines.indexOf(words.renew) + 1);
        expect(lines.indexOf(links.stop)).toBe(lines.indexOf(shared.stop) + 1);
        // "Not yours? Delete it" and the signature, in every mail.
        for (const line of [words.notYours, shared.sign]) expect(lines).toContain(line);
        // Plain text: nothing that loads or could be markup; every placeholder filled.
        expect(`${mail.subject}\n${mail.text}`).not.toMatch(/[<>{}]/);
        if (lang === 'ar') {
          expect(startsArabic(mail.subject)).toBe(true);
          for (const line of lines) if (line !== '' && !line.includes('://')) expect(startsArabic(line), line).toBe(true);
        }
      });
    }
  }

  it('says “courriel” in French and “correo electrónico” in Spanish, with French’s spaces', () => {
    const text = (lang: 'fr' | 'es'): string => reminderMail('buyer@example.com', lang, 7, END, reminderLinks(ORIGIN, lang, TOKEN)).text;
    expect(text('fr')).toContain('courriel');
    expect(text('fr')).not.toMatch(/\bmail\b|e-mail/i);
    expect(text('es')).toContain('correo electrónico');
    const french = Object.values(REMINDER_WORDS.fr).join('\n');
    // A no-break space before every colon, never a plain one; none of it before ; ! ? (a narrow one there).
    expect(french).not.toMatch(/ :/);
    expect(french.split(`${NB}:`).length - 1).toBe(french.split(':').length - 1);
    for (const mark of [';', '!', '?']) expect(french).not.toContain(`${NB}${mark}`);
    expect(french).not.toContain(NNB);
  });
});
