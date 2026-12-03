/**
 * The buy page's price and code as shown (RELAY step 78w3). Prices in the page's language with
 * Latin digits (as the TV's Arabic writes numbers) and the currency's own decimals; the code in
 * three groups of four, which the TV's voucher field takes as typed (it drops spaces and dashes).
 */
import type { Lang } from '../phone/lang';

/** The price as the page shows it, e.g. `$19.99`, `SAR 185.00`. */
export function priceText(lang: Lang, amount: string, currency: string): string {
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en', { style: 'currency', currency }).format(Number(amount));
}

/** The 12-character code as three groups of four. */
export function groupVoucher(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4, 8)} ${code.slice(8)}`;
}
