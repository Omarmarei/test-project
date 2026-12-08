import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../src/phone/lang';
import { buyerStopToken, CODE_MAIL_WORDS } from '../src/server/buyer-mail';
import { HOUSEHOLD_CONFIRM_MS, householdMailLink, REMIND_BODY_MAX_BYTES, REMIND_CONFIRM_WORDS, remindConfirmMail, remindLinks, remindRequestSchema } from '../src/server/household-mail';
import type { MailSetup } from '../src/server/mail';
import { MemoryMailSender } from '../src/server/mail';
import { BUYER_HOUSEHOLD, BUYER_STOP, householdLink, householdLinkOf, keyedHash, signedId, SUBSCRIBER_STOP } from '../src/server/mail-token';

/**
 * A household's mail link and confirmation mail, without a database (decision 16, RELAY step
 * 87f1): the link signs the household's id and its end under its own label; the buy page takes
 * `m` only for its household while it lives; the confirmation mail's words ×4. The routes are in
 * household-mail.web.test.ts.
 */

const SECRET = 'mail-secret-87f1-made-up-for-the-tests';
const OTHER_SECRET = 'another-mail-secret-87f1-made-up-too';
const HOME = `${'Ab-_'.repeat(10)}AbE`;
const OTHER_HOME = `${'x'.repeat(42)}w`;
const END = 1_795_000_000_000;
const ORIGIN = 'https://lablo.example';
const CONFIRM = 'c'.repeat(43);
const STOP = `b${'0'.repeat(32)}.${'s'.repeat(43)}`;
const NB = String.fromCharCode(0xa0);

/** An Arabic letter (U+0621 to U+064A), by code: lint refuses the characters in a pattern. */
const startsArabic = (line: string): boolean => line.charCodeAt(0) >= 0x621 && line.charCodeAt(0) <= 0x64a;

describe('the mail link', () => {
  it('is the household’s id, its end and the HMAC of both under `buyer-household`', () => {
    const link = householdLink(HOME, END, SECRET);
    expect(link).toBe(`${HOME}.${END}.${keyedHash('buyer-household', `${HOME}.${END}`, SECRET)}`);
    expect(BUYER_HOUSEHOLD.label).toBe('buyer-household');
  });

  it('names its household until its end, and nothing from then on or under another secret', () => {
    const link = householdLink(HOME, END, SECRET);
    expect([householdLinkOf(link, SECRET, 0), householdLinkOf(link, SECRET, END - 1)]).toStrictEqual([HOME, HOME]);
    expect([householdLinkOf(link, SECRET, END), householdLinkOf(link, SECRET, END + 1), householdLinkOf(link, OTHER_SECRET, END - 1)]).toStrictEqual([null, null, null]);
  });

  it('can’t be changed: another household or end under the same MAC is refused', () => {
    const mac = householdLink(HOME, END, SECRET).split('.')[2]!;
    for (const forged of [`${OTHER_HOME}.${END}.${mac}`, `${HOME}.${END + 1}.${mac}`, `${HOME}.${END}.${mac.slice(0, -1)}A`, `${HOME}.${END}.${mac}x`, '']) {
      expect([forged, householdLinkOf(forged, SECRET, END - 1)]).toStrictEqual([forged, null]);
    }
  });

  it('never passes as a stop token, nor a stop token as a link, even signed with the same secret', () => {
    const link = householdLink(HOME, END, SECRET);
    expect(() => signedId(BUYER_STOP, `${HOME}.${END}`, SECRET)).toThrow(RangeError);
    expect(() => signedId(SUBSCRIBER_STOP, `${HOME}.${END}`, SECRET)).toThrow(RangeError);
    expect(BUYER_STOP.shape.test(link) || SUBSCRIBER_STOP.shape.test(link)).toBe(false);
    // The same id and end under another purpose's label: the shape fits, the signature doesn't.
    expect(householdLinkOf(`${HOME}.${END}.${keyedHash('buyer-stop', `${HOME}.${END}`, SECRET)}`, SECRET, 0)).toBeNull();
    expect(householdLinkOf(buyerStopToken(`b${'0'.repeat(32)}`, SECRET), SECRET, 0)).toBeNull();
  });

  it('needs an end of 13 digits: one in seconds can’t be made', () => {
    expect(() => householdLink(HOME, END / 1000, SECRET)).toThrow(RangeError);
    expect(() => householdLink('short', END, SECRET)).toThrow(RangeError);
  });
});

describe('the buy page’s `m` (`/buy?h=&m=`)', () => {
  const setup = (): MailSetup => ({ sender: new MemoryMailSender(), secret: SECRET, origin: null });
  const noSetup = (): never => {
    throw new Error('LABLO_MAIL_SECRET is not set');
  };
  const link = householdLink(HOME, END, SECRET);

  it('is passed on for its own household while it lives', () => {
    expect(householdMailLink(HOME, link, END - 1, setup)).toBe(link);
  });

  it('is dropped for another household, once it ended, without a mail setup, or when either part is missing', () => {
    expect(householdMailLink(OTHER_HOME, link, END - 1, setup)).toBeNull();
    expect(householdMailLink(HOME, link, END, setup)).toBeNull();
    expect(householdMailLink(HOME, link, END - 1, noSetup)).toBeNull();
    expect(householdMailLink(HOME, householdLink(HOME, END, OTHER_SECRET), END - 1, setup)).toBeNull();
    expect([householdMailLink(null, link, 0, setup), householdMailLink(HOME, null, 0, setup), householdMailLink(HOME, 'x', 0, setup)]).toStrictEqual([null, null, null]);
    // No household and a link that names none (ended, or not a link): still nothing, never the link.
    expect([householdMailLink(null, link, END, setup), householdMailLink(null, 'x', 0, setup)]).toStrictEqual([null, null]);
  });
});

describe('the ask’s body', () => {
  const t = householdLink(HOME, END, SECRET);

  it('is the sign-up’s address and language, and the link as a string', () => {
    expect(remindRequestSchema.safeParse({ email: ' Buyer@Example.com ', lang: 'ar', t })).toStrictEqual({ success: true, data: { email: 'buyer@example.com', lang: 'ar', t } });
    expect(remindRequestSchema.safeParse({ email: 'buyer@example.com', lang: 'en', t: 'anything' })).toStrictEqual({ success: true, data: { email: 'buyer@example.com', lang: 'en', t: 'anything' } });
  });

  it('refuses a missing or non-string link, a bad address or language, and a value that isn’t an object', () => {
    for (const body of [{ email: 'buyer@example.com', lang: 'en' }, { email: 'buyer@example.com', lang: 'en', t: 1 }, { email: 'buyer@example.com', lang: 'en', t: null }, { email: 'nobody', lang: 'en', t }, { email: 'buyer@example.com', lang: 'de', t }, null, [], 'x']) {
      expect([body, remindRequestSchema.safeParse(body).success]).toStrictEqual([body, false]);
    }
  });

  it('fits an address of the longest kind and the link in 1 KB', () => {
    expect(REMIND_BODY_MAX_BYTES).toBe(1024);
    expect(new TextEncoder().encode(JSON.stringify({ email: `${'a'.repeat(64)}@${'b'.repeat(185)}.com`, lang: 'en', t })).length).toBeLessThan(REMIND_BODY_MAX_BYTES / 2);
  });
});

describe('the confirmation mail', () => {
  const links = remindLinks(ORIGIN, 'en', CONFIRM, STOP);
  const text = (lang: (typeof LANGS)[number]): string => remindConfirmMail('buyer@example.com', lang, remindLinks(ORIGIN, lang, CONFIRM, STOP)).text;

  it('links the confirmation page with its token and language, and the stop links of every buyer mail', () => {
    expect(links).toStrictEqual({ confirm: `${ORIGIN}/remind/confirm?t=${CONFIRM}&lang=en`, stop: `${ORIGIN}/remind/stop?t=${STOP}&lang=en`, oneClick: `${ORIGIN}/v1/buyer/stop?t=${STOP}` });
    expect(remindLinks(ORIGIN, 'fr', 'a+b/c', STOP).confirm).toBe(`${ORIGIN}/remind/confirm?t=a%2Bb%2Fc&lang=fr`);
  });

  for (const lang of LANGS) {
    it(`says it in ${lang}: hello, the ask, the link on its own line, “not you”, the stop link, the signature`, () => {
      const mail = remindConfirmMail('buyer@example.com', lang, remindLinks(ORIGIN, lang, CONFIRM, STOP));
      const words = REMIND_CONFIRM_WORDS[lang];
      const shared = CODE_MAIL_WORDS[lang];
      const confirm = `${ORIGIN}/remind/confirm?t=${CONFIRM}&lang=${lang}`;
      const stop = `${ORIGIN}/remind/stop?t=${STOP}&lang=${lang}`;
      expect(mail).toStrictEqual({
        to: 'buyer@example.com',
        subject: words.subject,
        text: [shared.hello, '', words.ask, confirm, '', words.notYou, '', shared.stop, stop, '', shared.sign, ''].join('\n'),
        headers: { 'List-Unsubscribe': `<${ORIGIN}/v1/buyer/stop?t=${STOP}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      // The reminders' days and the 48 hours, as the privacy text says them.
      expect([words.ask.includes('30'), words.ask.includes('7'), words.notYou.includes(String(EMAIL_CONFIRM_HOURS))]).toStrictEqual([true, true, true]);
    });
  }

  it('keeps the 48 hours of the privacy text', () => {
    expect(HOUSEHOLD_CONFIRM_MS).toBe(EMAIL_CONFIRM_HOURS * 3_600_000);
    expect(EMAIL_CONFIRM_HOURS).toBe(48);
  });

  it('starts each Arabic line with an Arabic letter, but the links', () => {
    for (const line of text('ar').split('\n')) {
      if (line === '' || line.startsWith(ORIGIN)) continue;
      expect([line, startsArabic(line)]).toStrictEqual([line, true]);
    }
  });

  it('says “courriel” in French and “correo electrónico” in Spanish, with French’s spaces', () => {
    expect(text('fr')).toContain('courriel');
    expect(text('fr')).toContain(`adresse${NB}:`);
    // Every colon outside the links follows a no-break space.
    for (const line of text('fr').split('\n')) {
      if (line.startsWith(ORIGIN)) continue;
      for (let at = line.indexOf(':'); at !== -1; at = line.indexOf(':', at + 1)) expect([line, line[at - 1]]).toStrictEqual([line, NB]);
    }
    expect(text('es')).toContain('correo electrónico');
  });
});
