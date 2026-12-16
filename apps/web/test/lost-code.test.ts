import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { groupVoucher } from '../src/buy/format';
import { t } from '../src/phone/catalog';
import { LANGS } from '../src/phone/lang';
import { BUYER_MAIL_LIMITS, buyerLinks, CODE_MAIL_WORDS, codeMail } from '../src/server/buyer-mail';
import type { LostItem } from '../src/server/lost-code';
import { endDate, LOST_LINK_HOURS, LOST_LINK_MS, LOST_ORDERS_MAX, LOST_TOKEN, LOST_WORDS, lostMail, lostTokenHash } from '../src/server/lost-code';

/**
 * "Lost your code?"'s words and shape (decision 16, RELAY step 87e1): one plain-text mail in the
 * asker's language with a block per order (an unused code's link, a used code's day, a closed
 * code), the stop link and `List-Unsubscribe`; and the code mail that carries a replaced code. The
 * routes themselves run against Postgres in lost-code.web.test.ts.
 */

const ORIGIN = 'https://lablo.example';
const STOP = `b${'0'.repeat(32)}.${'s'.repeat(43)}`;
const LINK = `${ORIGIN}/buy/lost/new?t=${'k'.repeat(43)}&lang=en`;
const NB = String.fromCharCode(0xa0);
const NNB = String.fromCharCode(0x202f);
/** 23:30 UTC: a zone east of UTC would already say the next day. */
const PAID = Date.UTC(2026, 11, 3, 23, 30);
const USED = Date.UTC(2026, 11, 5, 8, 0);
const CODE = 'M4X7Q2K9T3ZW';

/** An Arabic letter (U+0621 to U+064A), by code: lint refuses the characters in a pattern. */
const startsArabic = (line: string): boolean => line.charCodeAt(0) >= 0x621 && line.charCodeAt(0) <= 0x64a;

// Decision 20 (step 90b1): the website's two products, a One and a Home.
const ITEMS: readonly LostItem[] = [
  { product: 'one', paidAt: PAID, state: 'unused', link: LINK },
  { product: 'home', paidAt: PAID - 86_400_000, state: 'used', usedAt: USED },
  { product: 'one', paidAt: PAID - 2 * 86_400_000, state: 'closed' },
];

describe('the lost-code link', () => {
  it('is good for 24 hours, and a mail tells about 5 orders at most', () => {
    expect(LOST_LINK_HOURS).toBe(24);
    expect(LOST_LINK_MS).toBe(86_400_000);
    expect(LOST_ORDERS_MAX).toBe(5);
  });

  it('is good for at least the window an address’s mails are counted in: while an ask mails nothing more, the newest link works (step 98c1)', () => {
    expect(LOST_LINK_MS).toBeGreaterThanOrEqual(BUYER_MAIL_LIMITS.lostMail.rule.windowMs);
  });

  it('is 32 random bytes in base64url; the row keeps their SHA-256', () => {
    const token = Buffer.from(new Uint8Array(32).fill(7)).toString('base64url');
    expect(LOST_TOKEN.test(token)).toBe(true);
    expect(LOST_TOKEN.test(token.slice(1))).toBe(false);
    expect(LOST_TOKEN.test(`${token}A`)).toBe(false);
    expect(LOST_TOKEN.test(`${token.slice(1)}=`)).toBe(false);
    expect(lostTokenHash(token)).toBe(createHash('sha256').update(token, 'utf8').digest('base64url'));
  });
});

describe('the lost-code mail', () => {
  const links = buyerLinks(ORIGIN, 'en', STOP);

  it('in English: a block per order, newest first, then “not you”, the stop link and the signature', () => {
    const mail = lostMail('buyer@example.com', 'en', ITEMS, links);
    expect(mail.to).toBe('buyer@example.com');
    expect(mail.subject).toBe('Your Lablo codes');
    expect(mail.headers).toStrictEqual({ 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    expect(mail.text.split('\n')).toStrictEqual([
      'Hello,',
      '',
      'Someone asked for the Lablo codes bought with this address. This is what we found:',
      '',
      'One licence, bought on December 3, 2026:',
      'No TV has used this code yet. To get a new code in its place (the old one then stops working), open this link within 24 hours and press the button:',
      LINK,
      '',
      'Home licence, bought on December 2, 2026:',
      'A TV used this code on December 5, 2026. The licence belongs to that TV or to its Lablo code: look there in Settings › Licence.',
      '',
      'One licence, bought on December 1, 2026:',
      'This code was replaced or refunded.',
      '',
      'If you didn’t ask for this, ignore this mail: nothing changes.',
      '',
      'To get no more mail about your purchases at this address, open this link:',
      links.stop,
      '',
      'Lablo',
      '',
    ]);
  });

  for (const lang of LANGS) {
    it(`in ${lang}: the buy page’s products, the days in UTC, the links on their own lines`, () => {
      const own = buyerLinks(ORIGIN, lang, STOP);
      const mail = lostMail('buyer@example.com', lang, ITEMS, own);
      const words = LOST_WORDS[lang];
      const shared = CODE_MAIL_WORDS[lang];
      const lines = mail.text.split('\n');
      expect(mail.subject).toBe(words.subject);
      expect(lines.filter((line) => line.includes('://'))).toStrictEqual([LINK, own.stop]);
      expect(lines.indexOf(LINK)).toBe(lines.indexOf(words.unused.replace('{hours}', '24')) + 1);
      expect(lines.indexOf(own.stop)).toBe(lines.indexOf(shared.stop) + 1);
      const bought = (product: 'one' | 'home', at: number): string => words.bought.replace('{product}', t(lang, product === 'one' ? 'buy.one' : 'buy.home')).replace('{date}', endDate(lang, at));
      expect(lines.indexOf(bought('one', PAID))).toBe(4);
      expect(lines.indexOf(bought('home', PAID - 86_400_000))).toBe(8);
      expect(lines.indexOf(bought('one', PAID - 2 * 86_400_000))).toBe(11);
      expect(lines[9]).toBe(words.used.replace('{date}', endDate(lang, USED)));
      expect(lines[12]).toBe(words.closed);
      for (const line of [shared.hello, words.found, words.notYou, shared.sign]) expect(lines).toContain(line);
      // Every placeholder is filled; nothing that loads or could be markup.
      expect(mail.text).not.toMatch(/[{}<>]/);
      if (lang === 'ar') {
        for (const line of lines) if (line !== '' && !line.includes('://')) expect(startsArabic(line), line).toBe(true);
      }
    });
  }

  it('names where the licence shows as the TV does (settings.title › settings.licence)', () => {
    expect(LOST_WORDS.en.used).toContain('Settings › Licence.');
    expect(LOST_WORDS.ar.used).toContain('الإعدادات › الترخيص.');
    expect(LOST_WORDS.fr.used).toContain('Paramètres › Licence.');
    expect(LOST_WORDS.es.used).toContain('Configuración › Licencia.');
  });

  it('says “courriel” in French and “correo electrónico” in Spanish, with French’s spaces', () => {
    const text = (lang: 'fr' | 'es'): string => lostMail('buyer@example.com', lang, ITEMS, links).text;
    expect(text('fr')).toContain('courriel');
    expect(text('fr')).not.toMatch(/\bmail\b|e-mail/i);
    expect(text('es')).toContain('correo electrónico');
    const french = Object.values(LOST_WORDS.fr).join('\n');
    expect(french).not.toMatch(/ :/);
    expect(french.split(`${NB}:`).length - 1).toBe(french.split(':').length - 1);
    for (const mark of [';', '!', '?']) expect(french).not.toContain(mark);
    expect(french).not.toContain(NNB);
  });
});

describe('the code mail of a replaced code', () => {
  for (const lang of LANGS) {
    it(`in ${lang}: says the old code no longer works instead of the thanks, then the product; no reminders (decision 20, Q6)`, () => {
      const words = CODE_MAIL_WORDS[lang];
      const links = buyerLinks(ORIGIN, lang, STOP);
      const lines = codeMail('buyer@example.com', lang, { code: CODE, product: 'one', gift: false, replaced: true }, links).text.split('\n');
      expect(lines[2]).toBe(words.replaced);
      expect(lines[3]).toBe(t(lang, 'buy.one'));
      expect(lines).not.toContain(words.thanks);
      expect(lines).toContain(groupVoucher(CODE));
      const gift = codeMail('buyer@example.com', lang, { code: CODE, product: 'home', gift: true, replaced: true }, links).text.split('\n');
      expect(gift[2]).toBe(words.replaced);
      expect(gift[3]).toBe(t(lang, 'buy.home'));
      expect(gift).not.toContain(words.gift);
      // Without `replaced`, the thanks as before.
      expect(codeMail('buyer@example.com', lang, { code: CODE, product: 'one', gift: false }, links).text.split('\n')[2]).toBe(words.thanks);
      if (lang === 'ar') expect(startsArabic(words.replaced)).toBe(true);
    });
  }
});
