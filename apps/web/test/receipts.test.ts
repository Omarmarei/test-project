import { describe, expect, it } from 'vitest';
import type { Company } from '@lablo/protocol/legal-common';
import { t } from '../src/phone/catalog';
import { LANGS } from '../src/phone/lang';
import { receiptLangs, receiptRows } from '../src/receipt/view';
import { isReceiptPath } from '../src/receipt/token';
import { buyerLinks, CODE_MAIL_WORDS, codeMail } from '../src/server/buyer-mail';
import { companyLine, TEST_COMPANY } from '../src/server/company';
import type { MailSetup } from '../src/server/mail';
import { BUYER_STOP, signedId } from '../src/server/mail-token';
import type { Receipt } from '../src/server/receipts';
import { receiptOfToken, receiptToken, receiptUrl } from '../src/server/receipts';
import { confirmMail } from '../src/server/subscribe';

/**
 * The buyer's copy of the contract (legal run Task 10 step 3): its signed token, its address, the
 * rows it shows in each language, and its line in the code mail; the seller's line in every mail.
 * The page against the database is in receipts.web.test.ts.
 */

const SECRET = 'a-mail-secret-of-at-least-32-characters';
const ORDER = `o${'0123456789abcdef'.repeat(2)}`;
const ORIGIN = 'https://lablo.example';
const setup = (origin: string | null = null): MailSetup => ({ secret: SECRET, origin, sender: { send: () => Promise.resolve() } });
const DEPS = { mail: () => setup(), company: () => TEST_COMPANY };

describe('a copy’s token', () => {
  it('names a licence or an order, signed, and nothing else', () => {
    for (const of of [{ licence: 1n }, { licence: 9_223_372_036_854_775_807n }, { order: ORDER }]) {
      const token = receiptToken(of, SECRET);
      expect(receiptOfToken(token, SECRET)).toStrictEqual(of);
      expect(isReceiptPath(`/receipt/${token}`)).toBe(true);
      // Another secret, or one character changed, and it names nothing.
      expect(receiptOfToken(token, `${SECRET}x`)).toBeNull();
      expect(receiptOfToken(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'), SECRET)).toBeNull();
    }
    // A stop link's token never passes for a copy's, nor the other way round.
    const stop = signedId(BUYER_STOP, `b${'0'.repeat(32)}`, SECRET);
    expect(receiptOfToken(stop, SECRET)).toBeNull();
    expect(() => receiptToken({ order: 'b0' }, SECRET)).toThrow(RangeError);
    expect(() => receiptToken({ licence: 0n }, SECRET)).toThrow(RangeError);
  });

  it('is an address on the site’s origin, in the reader’s language; none while no company sells or the mail has no setup', () => {
    const token = receiptToken({ order: ORDER }, SECRET);
    expect(receiptUrl({ order: ORDER }, ORIGIN, 'ar', DEPS)).toBe(`${ORIGIN}/receipt/${token}?lang=ar`);
    expect(receiptUrl({ order: ORDER }, 'http://localhost:3000', 'en', { ...DEPS, mail: () => setup('https://lablo.net') })).toBe(`https://lablo.net/receipt/${token}?lang=en`);
    expect(receiptUrl({ order: ORDER }, ORIGIN, 'en', { ...DEPS, company: () => null })).toBeNull();
    const broken = (): MailSetup => {
      throw new Error('on Vercel the mail needs RESEND_API_KEY');
    };
    expect(receiptUrl({ order: ORDER }, ORIGIN, 'en', { ...DEPS, mail: broken })).toBeNull();
  });
});

const PAID = Date.UTC(2026, 11, 17, 10);
const receipt = (over: Partial<Receipt> = {}): Receipt => ({ number: 'L-42', at: PAID, product: 'one', price: { amount: '12.99', currency: 'USD' }, country: 'EG', termsVersion: '2026-12-17', refundedAt: null, ...over });
const ids = (rows: readonly { readonly id: string }[]): string[] => rows.map((row) => row.id);

describe('the copy’s rows', () => {
  it('in Arabic first for Egypt and the Gulf, the reader’s language beside it; elsewhere the reader’s alone', () => {
    for (const country of ['EG', 'SA', 'AE', 'QA', 'KW', 'BH', 'OM']) {
      expect(receiptLangs(country, 'en'), country).toStrictEqual(['ar', 'en']);
      expect(receiptLangs(country, 'ar'), country).toStrictEqual(['ar']);
    }
    expect(receiptLangs('US', 'es')).toStrictEqual(['es']);
    expect(receiptLangs('CA', 'ar')).toStrictEqual(['ar']);
    expect(receiptLangs(null, 'fr')).toStrictEqual(['fr']);
  });

  it.each(LANGS)('in %s, says who sells, what, when, for how much, on which terms, and the refund of the country it was bought in', (lang) => {
    const rows = receiptRows(lang, receipt(), TEST_COMPANY);
    expect(ids(rows)).toStrictEqual(['seller', 'address', 'register', 'taxNumber', 'phone', 'number', 'date', 'product', 'price', 'tax', 'country', 'terms', 'refund']);
    const value = (id: string): string => rows.find((row) => row.id === id)!.value;
    expect(value('seller')).toBe('Lablo Test Company (Test form)');
    expect(value('register')).toBe('TEST-1');
    expect(value('number')).toBe('L-42');
    expect(value('date')).toMatch(/2026/);
    expect(value('product')).toBe(t(lang, 'buy.one'));
    expect(value('price')).toMatch(/12[.,]99/);
    expect(value('tax')).toBe(t(lang, 'buy.boxTax'));
    expect(value('refund')).toBe(t(lang, 'buy.refundEgypt'));
    expect(value('terms')).toBe(t(lang, 'receipt.termsVersion', { version: '2026-12-17' }));
    expect(rows.find((row) => row.id === 'terms')!.href).toBe(`/terms?lang=${lang}`);
    for (const row of rows) expect(row.label, row.id).not.toBe('');
    // Numbers and codes keep their own direction in an Arabic column; the seller's words go by their letters.
    expect(Object.fromEntries(rows.filter((row) => row.dir !== undefined).map((row) => [row.id, row.dir]))).toStrictEqual({ seller: 'auto', address: 'auto', register: 'ltr', taxNumber: 'ltr', phone: 'ltr', number: 'ltr' });
  });

  it('leaves out what it doesn’t know, and says a refund', () => {
    const company: Company = { ...TEST_COMPANY, register: null, tax: null };
    const rows = receiptRows('en', receipt({ price: null, country: null, termsVersion: null, refundedAt: PAID + 86_400_000, product: 'home' }), company);
    expect(ids(rows)).toStrictEqual(['seller', 'address', 'phone', 'number', 'date', 'product', 'tax', 'refund', 'refunded']);
    expect(rows.find((row) => row.id === 'refund')!.value).toBe(t('en', 'buy.refundUnknown'));
    expect(rows.find((row) => row.id === 'product')!.value).toBe(t('en', 'buy.home'));
  });

  it('gives Saudi Arabia’s warranty line from 26 May 2027, Riyadh time, with its refund line', () => {
    const before = receiptRows('en', receipt({ country: 'SA', at: Date.UTC(2027, 4, 25, 20, 59) }), TEST_COMPANY);
    const after = receiptRows('en', receipt({ country: 'SA', at: Date.UTC(2027, 4, 25, 21) }), TEST_COMPANY);
    expect(ids(before)).not.toContain('warranty');
    expect(before.find((row) => row.id === 'refund')!.value).toBe(t('en', 'buy.refundNone'));
    expect(after.find((row) => row.id === 'warranty')!.value).toBe(t('en', 'buy.boxWarrantySA'));
    expect(after.find((row) => row.id === 'refund')!.value).toBe(t('en', 'buy.refundSaudiArabia'));
    expect(ids(receiptRows('en', receipt({ country: 'EG', at: Date.UTC(2028, 0, 1) }), TEST_COMPANY))).not.toContain('warranty');
  });
});

describe('the mails', () => {
  const links = buyerLinks(ORIGIN, 'en', `b${'0'.repeat(32)}.${'s'.repeat(43)}`);
  const copy = `${ORIGIN}/receipt/42.${'c'.repeat(43)}?lang=en`;

  it.each(LANGS)('in %s, the code mail links the copy after the refund line, and names the seller before the signature', (lang) => {
    const lines = codeMail('buyer@example.com', lang, { code: 'M4X7Q2K9T3ZW', product: 'one', gift: false, bought: { country: 'EG', at: PAID }, receipt: copy }, links, TEST_COMPANY).text.split('\n');
    expect(lines.indexOf(copy)).toBe(lines.indexOf(t(lang, 'receipt.mailLine')) + 1);
    expect(lines.indexOf(t(lang, 'receipt.mailLine'))).toBe(lines.indexOf(t(lang, 'buy.refundEgypt')) + 2);
    const seller = lines.indexOf(companyLine(TEST_COMPANY));
    expect(seller).toBeGreaterThan(lines.indexOf(links.stop));
    expect(lines[seller + 2]).toBe(CODE_MAIL_WORDS[lang].sign);
    expect(lines.filter((line) => line.includes('://'))).toStrictEqual([copy, links.stop]);
  });

  it('has no copy and no seller’s line while no company sells', () => {
    const text = codeMail('buyer@example.com', 'en', { code: 'M4X7Q2K9T3ZW', product: 'one', gift: false, receipt: null }, links, null).text;
    expect(text).not.toContain(t('en', 'receipt.mailLine'));
    expect(text).not.toContain(TEST_COMPANY.address);
  });

  it('names the seller in the sign-up’s mail too', () => {
    const subscriber = { confirm: `${ORIGIN}/subscribe/confirm?t=x`, stop: `${ORIGIN}/subscribe/stop?t=y`, oneClick: `${ORIGIN}/v1/subscribe/stop?t=y` };
    expect(confirmMail('reader@example.com', 'fr', subscriber, TEST_COMPANY).text.split('\n')).toContain(companyLine(TEST_COMPANY));
    expect(confirmMail('reader@example.com', 'fr', subscriber).text).not.toContain(TEST_COMPANY.address);
  });
});
