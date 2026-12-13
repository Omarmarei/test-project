import { describe, expect, it } from 'vitest';
import { paidAmount, paidPrice, paidUsd } from '../src/server/purchase-price';

/**
 * What a purchase paid (RELAY step 94e4): the amount text the price columns' CHECK takes (1-6
 * digits, a point, 2 decimals) and the US dollars. Step 94f6a: zeros past the second decimal are
 * taken, so a store's three-decimal KWD price (`3.990`) is kept, not dropped as odd.
 */
describe('paidAmount', () => {
  it('writes a plain amount with two decimals, from text or a number', () => {
    expect(paidAmount('12.99')).toBe('12.99');
    expect(paidAmount('12.9')).toBe('12.90');
    expect(paidAmount('12')).toBe('12.00');
    expect(paidAmount(12.99)).toBe('12.99');
    expect(paidAmount(0)).toBe('0.00');
  });

  it('takes zeros past the second decimal (a three-decimal currency) and nothing else there', () => {
    expect(paidAmount('3.990')).toBe('3.99');
    expect(paidAmount('3.000')).toBe('3.00');
    expect(paidAmount('3.9000')).toBe('3.90');
    expect(paidAmount('3.995')).toBeNull();
    expect(paidAmount('3.9905')).toBeNull();
    expect(paidAmount(12.999)).toBeNull();
  });

  it('refuses what is not a plain amount', () => {
    for (const value of ['', '3.', '.99', '-1.00', '1e3', '1234567.00', ' 1.00', '1,00', null, undefined, Number.NaN, -1, {}]) expect(paidAmount(value), String(value)).toBeNull();
  });
});

describe('paidPrice and paidUsd', () => {
  it('gives an amount with its currency, or null when either is missing or odd', () => {
    expect(paidPrice('3.750', 'KWD')).toStrictEqual({ amount: '3.75', currency: 'KWD' });
    expect(paidPrice('3.75', 'kwd')).toBeNull();
    expect(paidPrice('3.755', 'KWD')).toBeNull();
    expect(paidPrice(undefined, 'KWD')).toBeNull();
  });

  it('rounds US dollars to the cent, under a million only', () => {
    expect(paidUsd('12.994')).toBe('12.99');
    expect(paidUsd('999999.99')).toBe('999999.99');
    expect(paidUsd('1000000')).toBeNull();
    expect(paidUsd('12.9999999')).toBeNull();
    expect(paidUsd(undefined)).toBeNull();
  });
});
