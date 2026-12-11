/**
 * The buy page's two answers (RELAY step 78w3): the order's (`POST /v1/licence/order`, step 78w2)
 * and its state's (`GET /v1/licence/order/<id>`), checked by hand as the server checks the order's
 * request (only our own page calls these routes: no protocol change). This file runs in the
 * browser, so it can't import `src/server`: `test/buy.test.ts` holds its order id and widget URL
 * to the server's (`pingbackOrderId`, `PAYMENTWALL_WIDGET_URL`).
 */
import type { LicenceProduct, WebProduct } from '@lablo/protocol';
import { bytes32, WEB_PRODUCTS, voucherCode } from '@lablo/protocol';

/** An order's id: `o` and 16 bytes in lowercase hex, as the server makes them (Paymentwall's `uid`). */
const ORDER_ID = /^o[0-9a-f]{32}$/;

/** Paymentwall's widget: the only place the page sends the buyer (a navigation, never a fetch). */
export const ORDER_WIDGET_URL = 'https://api.paymentwall.com/api/subscription';

const AMOUNT = /^\d{1,6}\.\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;

export function isOrderId(value: unknown): value is string {
  return typeof value === 'string' && ORDER_ID.test(value);
}

export function isProduct(value: unknown): value is WebProduct {
  return (WEB_PRODUCTS as readonly unknown[]).includes(value);
}

export function isVoucherCode(value: unknown): value is string {
  return voucherCode.safeParse(value).success;
}

/** A household id as a TV's QR names it (`/buy?h=`, step 78w4a): the protocol's `bytes32`, as the server takes it. */
export function isHouseholdId(value: unknown): value is string {
  return bytes32.safeParse(value).success;
}

interface Schema<T> {
  safeParse(value: unknown): { readonly success: true; readonly data: T } | { readonly success: false };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** One offer as the server gives it to the page (`sale.ts`'s `SaleOffer`): the upgrade only on a TV's QR (step 90c1). */
export interface BuyOffer {
  readonly product: LicenceProduct;
  readonly amount: string;
  readonly currency: string;
}

/** The order's answer: its id, the code (shown once paid), the price, and the signed widget URL. */
export interface OrderAnswer {
  readonly order: string;
  readonly code: string;
  readonly amount: string;
  readonly currency: string;
  readonly widget: string;
}

/** The price and the widget, as both answers give them. */
const pricedWidget = (amount: unknown, currency: unknown, widget: unknown): boolean =>
  typeof amount === 'string' && AMOUNT.test(amount) && typeof currency === 'string' && CURRENCY.test(currency) && typeof widget === 'string' && widget.startsWith(`${ORDER_WIDGET_URL}?`);

export const orderAnswerSchema: Schema<OrderAnswer> = {
  safeParse(value) {
    if (!isRecord(value)) return { success: false };
    const { order, code, amount, currency, widget } = value;
    const fine = isOrderId(order) && isVoucherCode(code) && pricedWidget(amount, currency, widget);
    return fine ? { success: true, data: { order, code, amount, currency, widget } as OrderAnswer } : { success: false };
  },
};

/** The answer for a TV's QR (step 78w4a): the price and the signed widget URL; no order and no code. */
export interface TvOrderAnswer {
  readonly amount: string;
  readonly currency: string;
  readonly widget: string;
}

export const tvOrderAnswerSchema: Schema<TvOrderAnswer> = {
  safeParse(value) {
    if (!isRecord(value)) return { success: false };
    const { amount, currency, widget } = value;
    return pricedWidget(amount, currency, widget) ? { success: true, data: { amount, currency, widget } as TvOrderAnswer } : { success: false };
  },
};

export type OrderState = 'pending' | 'paid' | 'refunded';

export interface OrderStateAnswer {
  readonly state: OrderState;
}

const STATES: readonly unknown[] = ['pending', 'paid', 'refunded'];

export const orderStateSchema: Schema<OrderStateAnswer> = {
  safeParse(value) {
    if (!isRecord(value) || !STATES.includes(value.state)) return { success: false };
    return { success: true, data: { state: value.state as OrderState } };
  },
};
