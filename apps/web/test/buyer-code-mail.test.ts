import { describe, expect, it } from 'vitest';
import { groupVoucher } from '../src/buy/format';
import { t } from '../src/phone/catalog';
import { LANGS } from '../src/phone/lang';
import { buyerLinks, CODE_MAIL_WORDS, codeMail, newBuyerMailId } from '../src/server/buyer-mail';

/**
 * The code mail's words and shape (decision 16, RELAY step 87b1): plain text in the order's
 * language, the code and the stop link on their own lines, the buy page's own words for the TV's
 * steps, and `List-Unsubscribe` with its one-click POST (RFC 8058). The delivery itself is in
 * buyer-code-mail.web.test.ts.
 */

const CODE = 'M4X7Q2K9T3ZW';
const TOKEN = `b${'0'.repeat(32)}.${'s'.repeat(43)}`;
const ORIGIN = 'https://lablo.example';
const NB = String.fromCharCode(0xa0);
const NNB = String.fromCharCode(0x202f);

/** An Arabic letter (U+0621 to U+064A), by code: lint refuses the characters in a pattern. */
const startsArabic = (line: string): boolean => line.charCodeAt(0) >= 0x621 && line.charCodeAt(0) <= 0x64a;

describe('a buyer mail’s id and links', () => {
  it('makes an id of `b` and 32 lowercase hex characters from 16 random bytes', () => {
    expect(newBuyerMailId((n) => Uint8Array.from({ length: n }, (_, i) => i * 17))).toBe('b00112233445566778899aabbccddeeff');
    expect(() => newBuyerMailId(() => new Uint8Array(15))).toThrow(RangeError);
  });

  it('links the stop page with the token and the language, and the one-click POST with the token', () => {
    expect(buyerLinks(ORIGIN, 'ar', TOKEN)).toStrictEqual({ stop: `${ORIGIN}/remind/stop?t=${TOKEN}&lang=ar`, oneClick: `${ORIGIN}/v1/buyer/stop?t=${TOKEN}` });
    expect(buyerLinks(ORIGIN, 'en', 'a+b/c').stop).toBe(`${ORIGIN}/remind/stop?t=a%2Bb%2Fc&lang=en`);
  });
});

describe('the code mail', () => {
  const links = buyerLinks(ORIGIN, 'en', TOKEN);

  for (const lang of LANGS) {
    for (const product of ['one', 'home'] as const) {
      for (const gift of [false, true]) {
        it(`in ${lang}, a ${product === 'one' ? 'One' : 'Home'}${gift ? ' bought as a gift' : ''}`, () => {
          const mail = codeMail('buyer@example.com', lang, { code: CODE, product, gift }, links);
          const words = CODE_MAIL_WORDS[lang];
          expect(mail.to).toBe('buyer@example.com');
          expect(mail.subject).toBe(t(lang, 'buy.mailSubject'));
          expect(mail.headers).toStrictEqual({ 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
          const lines = mail.text.split('\n');
          // The code and the link stand on their own lines; nothing else is a link.
          expect(lines).toContain(groupVoucher(CODE));
          expect(lines.filter((line) => line.includes('://'))).toStrictEqual([links.stop]);
          expect(lines.indexOf(links.stop)).toBe(lines.indexOf(words.stop) + 1);
          expect(lines.indexOf(groupVoucher(CODE))).toBe(lines.indexOf(t(lang, 'buy.mailIntro')) + 1);
          // The buy page's own words for the product (the line after the thanks), never the other's, and the TV's steps.
          const name = t(lang, product === 'one' ? 'buy.one' : 'buy.home');
          expect(lines.indexOf(name)).toBe(lines.indexOf(gift ? words.gift : words.thanks) + 1);
          expect(lines).not.toContain(t(lang, product === 'one' ? 'buy.home' : 'buy.one'));
          expect(lines).toContain(t(lang, 'buy.use'));
          expect(lines).toContain(t(lang, 'buy.useLocked'));
          // A gift's thanks.
          expect(lines.includes(words.gift)).toBe(gift);
          expect(lines.includes(words.thanks)).toBe(!gift);
          for (const line of [words.hello, words.keep, words.notYou, words.sign]) expect(lines).toContain(line);
          // Plain text: nothing that loads or could be markup.
          expect(mail.text).not.toMatch(/[<>]/);
          if (lang === 'ar') {
            for (const line of lines) if (line !== '' && line !== groupVoucher(CODE) && line !== links.stop) expect(startsArabic(line), line).toBe(true);
          }
        });
      }
    }
  }

  it.each(LANGS)('in %s, says the refund of the country it was bought in, on the day it was paid; a new code in place of a lost one says none', (lang) => {
    const at = Date.UTC(2026, 11, 17);
    const lines = (bought: { country: string | null; at: number } | undefined, replaced = false): string[] => codeMail('buyer@example.com', lang, { code: CODE, product: 'one', gift: false, replaced, ...(bought === undefined ? {} : { bought }) }, links).text.split('\n');
    const all = ['buy.refundEgypt', 'buy.refundQatar', 'buy.refundSaudiArabia', 'buy.refundNone', 'buy.refundUnknown'] as const;
    const said = (text: string[]): string[] => all.filter((key) => text.includes(t(lang, key)));
    expect(said(lines({ country: 'EG', at }))).toStrictEqual(['buy.refundEgypt']);
    expect(said(lines({ country: 'QA', at }))).toStrictEqual(['buy.refundQatar']);
    expect(said(lines({ country: 'SA', at }))).toStrictEqual(['buy.refundNone']);
    expect(said(lines({ country: 'SA', at: Date.UTC(2027, 5, 1) }))).toStrictEqual(['buy.refundSaudiArabia']);
    expect(said(lines({ country: null, at }))).toStrictEqual(['buy.refundUnknown']);
    expect(said(lines(undefined, true))).toStrictEqual([]);
  });

  it('says “courriel” in French and “correo electrónico” in Spanish, with French’s spaces', () => {
    const text = (lang: 'fr' | 'es'): string => codeMail('buyer@example.com', lang, { code: CODE, product: 'one', gift: true }, links).text;
    expect(text('fr')).toContain('courriel');
    expect(text('fr')).not.toMatch(/\bmail\b|e-mail/i);
    expect(text('es')).toContain('correo electrónico');
    const french = Object.values(CODE_MAIL_WORDS.fr).join('\n');
    // A no-break space before every colon, never a plain one; none of it before ; ! ? (a narrow one there).
    expect(french).not.toMatch(/ :/);
    expect(french.split(`${NB}:`).length - 1).toBe(french.split(':').length - 1);
    for (const mark of [';', '!', '?']) expect(french).not.toContain(`${NB}${mark}`);
    expect(french).not.toContain(NNB);
  });
});
