/**
 * What a purchase paid, as `Licence`, `WebOrder` and `PaymentStart` keep it (RELAY step 94e4,
 * review line 8): an amount as the price book writes one (1-6 digits, a point, 2 decimals) with
 * its ISO 4217 currency, both or neither (CHECK `*_price`), and the US dollar value a store
 * reported (`numeric(8,2)`). A store's odd or missing value is kept as null, never a failed
 * purchase: these columns are for the reports, not for deciding anything.
 */

/** An amount with its currency. */
export interface PaidPrice {
  readonly amount: string;
  readonly currency: string;
}

/** The columns' value when the store said nothing usable: both null (the CHECK wants both or neither). */
export const NO_PRICE = { amount: null, currency: null } as const;

/** Zeros past the second decimal are taken (step 94f6a): a store may write KWD's, BHD's or OMR's three decimals, `3.990`. */
const AMOUNT_TEXT = /^(\d{1,6})(?:\.(\d{1,2})0*)?$/;
const CURRENCY = /^[A-Z]{3}$/;

/** `value` as the columns' amount text: a plain amount (text or number) with at most 2 decimals, or more that are zeros, else null. */
export function paidAmount(value: unknown): string | null {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const cents = Math.round(value * 100);
    // 12.999 is not a price; 12.99 read as a float is.
    if (Math.abs(cents - value * 100) > 1e-6) return null;
    text = (cents / 100).toFixed(2);
  } else if (typeof value === 'string') {
    text = value;
  } else {
    return null;
  }
  const match = AMOUNT_TEXT.exec(text);
  if (match === null) return null;
  return `${match[1]}.${(match[2] ?? '').padEnd(2, '0')}`;
}

/** The price a store reported (`amount` in `currency`), or null when either is missing or odd. */
export function paidPrice(amount: unknown, currency: unknown): PaidPrice | null {
  const text = paidAmount(amount);
  return text !== null && typeof currency === 'string' && CURRENCY.test(currency) ? { amount: text, currency } : null;
}

const USD_TEXT = /^\d{1,7}(?:\.\d{1,6})?$/;

/**
 * A US dollar value for `numeric(8,2)` (Paymentwall's `REVENUE_PAYMENT`, which `paidAtLeast`
 * takes with up to 6 decimals): rounded to the cent, null when it isn't a plain amount under a
 * million.
 */
export function paidUsd(value: string | undefined): string | null {
  if (value === undefined || !USD_TEXT.test(value)) return null;
  const usd = Number(value);
  return usd < 1e6 ? usd.toFixed(2) : null;
}
