/**
 * What the buyer's copy shows (`/receipt/<token>`, legal run Task 10 step 3), as rows of a label and
 * a value in one language. Pure: the page draws one column per language from `receiptLangs`.
 *
 * Egypt and the Gulf get the copy in Arabic whatever the reader's language, with the reader's own
 * language beside it when that isn't Arabic; everyone else gets the reader's language.
 */
import type { Company } from '@lablo/protocol/legal-common';
import { refundLine, warrantyLine } from '@lablo/protocol/refunds';
import { countryName } from '../buy/country-name';
import { priceText } from '../buy/format';
import { REFUND_KEYS, WARRANTY_KEYS } from '../buy/refund-keys';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { LOCALES } from '../phone/lang';
import type { Receipt } from '../server/receipts';

/** Where the copy is in Arabic first: Egypt and the six Gulf countries. */
export const ARABIC_FIRST: ReadonlySet<string> = new Set(['EG', 'SA', 'AE', 'QA', 'KW', 'BH', 'OM']);

/** The copy's languages, in order: Arabic first for `ARABIC_FIRST`, then the reader's when it differs. */
export function receiptLangs(country: string | null, reader: Lang): readonly Lang[] {
  if (country === null || !ARABIC_FIRST.has(country)) return [reader];
  return reader === 'ar' ? ['ar'] : ['ar', reader];
}

export interface ReceiptRow {
  /** A stable name, for tests and the page's test ids. */
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** A link on the value (the terms). */
  readonly href?: string;
  /**
   * The value's own direction, whatever the column's: `ltr` for numbers and codes (a phone number,
   * `L-…`), `auto` for the seller's name and address (Latin or Arabic, as the company writes them).
   * None: the column's language.
   */
  readonly dir?: 'ltr' | 'auto';
}

const PRODUCT_KEYS: Readonly<Record<Receipt['product'], MessageKey>> = {
  one: 'buy.one',
  home: 'buy.home',
  upgrade: 'buy.upgrade',
  pass: 'receipt.pass',
};

/** A day as the site writes it (UTC: the copy reads the same wherever it is opened). */
export function receiptDate(lang: Lang, at: number): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at);
}

/** The copy's rows in `lang`. */
export function receiptRows(lang: Lang, receipt: Receipt, company: Company): readonly ReceiptRow[] {
  const row = (id: string, label: MessageKey, value: string, href?: string): ReceiptRow => ({ id, label: t(lang, label), value, ...(href === undefined ? {} : { href }) });
  const data = (id: string, label: MessageKey, value: string, dir: 'ltr' | 'auto'): ReceiptRow => ({ ...row(id, label, value), dir });
  const rows: ReceiptRow[] = [
    data('seller', 'receipt.seller', `${company.name} (${company.form})`, 'auto'),
    data('address', 'receipt.address', company.address, 'auto'),
  ];
  if (company.register !== null) rows.push(data('register', 'receipt.register', company.register, 'ltr'));
  if (company.tax !== null) rows.push(data('taxNumber', 'receipt.taxNumber', company.tax, 'ltr'));
  rows.push(data('phone', 'receipt.phone', company.phone, 'ltr'));
  rows.push(data('number', 'receipt.number', receipt.number, 'ltr'));
  rows.push(row('date', 'receipt.date', receiptDate(lang, receipt.at)));
  rows.push(row('product', 'receipt.product', t(lang, PRODUCT_KEYS[receipt.product])));
  if (receipt.price !== null) rows.push(row('price', 'receipt.price', priceText(lang, receipt.price.amount, receipt.price.currency)));
  rows.push(row('tax', 'receipt.tax', t(lang, 'buy.boxTax')));
  if (receipt.country !== null) rows.push(row('country', 'receipt.country', countryName(lang, receipt.country)));
  if (receipt.termsVersion !== null) rows.push(row('terms', 'receipt.terms', t(lang, 'receipt.termsVersion', { version: receipt.termsVersion }), `/terms?lang=${lang}`));
  rows.push(row('refund', 'receipt.refund', t(lang, REFUND_KEYS[refundLine(receipt.country, receipt.at)])));
  const warranty = warrantyLine(receipt.country, receipt.at);
  if (warranty !== null) rows.push(row('warranty', 'receipt.warranty', t(lang, WARRANTY_KEYS[warranty])));
  if (receipt.refundedAt !== null) rows.push(row('refunded', 'receipt.refunded', receiptDate(lang, receipt.refundedAt)));
  return rows;
}
