/**
 * The buy page's price, code and mail as shown (RELAY steps 78w3, 78w3c). Prices in the page's
 * language with Latin digits (as the TV's Arabic writes numbers) and the currency's own decimals;
 * the code in three groups of four, which the TV's voucher field takes as typed (it drops spaces
 * and dashes); the "Email this code to myself" link.
 */
import type { LicenceProduct } from '@lablo/protocol';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { LOCALES } from '../phone/lang';

/** The price as the page shows it, e.g. `$19.99`, `SAR 185.00`, fr-CA's `19,99 $ US` (`LOCALES`). */
export function priceText(lang: Lang, amount: string, currency: string): string {
  return new Intl.NumberFormat(LOCALES[lang], { style: 'currency', currency }).format(Number(amount));
}

/** The 12-character code as three groups of four. */
export function groupVoucher(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4, 8)} ${code.slice(8)}`;
}

/** A mail body's line break (RFC 6068). */
const CRLF = String.fromCharCode(13, 10);

/**
 * The "Email this code to myself" link: a `mailto:` with no address (the buyer picks one in their
 * own mail app; nothing reaches our server), the subject and the body in the page's language,
 * each through `encodeURIComponent`, the body's lines joined by CRLF (RFC 6068). The code stands
 * on its own line, so it reads left to right whatever the mail app's direction.
 */
export function codeMailHref(lang: Lang, code: string, product: LicenceProduct): string {
  const lines = [
    t(lang, 'buy.mailIntro'),
    groupVoucher(code),
    '',
    t(lang, product === 'pass' ? 'buy.pass' : 'buy.lifetime'),
    '',
    t(lang, 'buy.use'),
    t(lang, 'buy.useLocked'),
    ...(product === 'pass' ? [t(lang, 'buy.passStarts')] : []),
  ];
  return `mailto:?subject=${encodeURIComponent(t(lang, 'buy.mailSubject'))}&body=${encodeURIComponent(lines.join(CRLF))}`;
}
