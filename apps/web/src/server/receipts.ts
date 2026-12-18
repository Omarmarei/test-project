/**
 * The buyer's copy of the contract (legal run, Task 10 step 3): `/receipt/<token>`, a page with the
 * seller, the purchase's number, date, product, price, tax line, country, the terms' version, the
 * country's refund line and, where the law gives one, the warranty line. It prints.
 *
 * Two kinds of purchase have a copy: a TV's licence (LG's form, the phone's QR, Samsung) by the
 * licence's id, and a website order by the order's id (its code mail links it before any TV has
 * used the code). A licence that a website order's code gave points to that order's copy; a code
 * from a batch was never paid for, so it has none.
 *
 * The token is the id, a dot and HMAC-SHA256(mail secret, `receipt:<id>`): no name or address in
 * it, and a token made for a stop link never passes here (`mail-token.ts`). While no company sells
 * (`saleCompany()` null: on Vercel until `COMPANY` is set) there is no link and no page.
 */
import type { WebProduct } from '@lablo/protocol';
import type { Company } from '@lablo/protocol/legal-common';
import type { PrismaClient } from '../generated/prisma/client';
import { RECEIPT_TOKEN } from '../receipt/token';
import { saleCompany } from './company';
import type { MailSetup } from './mail';
import { mailSetup } from './mail';
import type { TokenPurpose } from './mail-token';
import { signedId, signedIdOf } from './mail-token';

export const RECEIPT: TokenPurpose = { label: 'receipt', shape: RECEIPT_TOKEN };

/** What a copy is of. */
export type ReceiptOf = { readonly licence: bigint } | { readonly order: string };

const idOf = (of: ReceiptOf): string => ('licence' in of ? of.licence.toString() : of.order);

/** The token for `of`'s copy. A RangeError for an id of another shape. */
export function receiptToken(of: ReceiptOf, secret: string): string {
  return signedId(RECEIPT, idOf(of), secret);
}

/** What `token` names, when it is signed; null otherwise. */
export function receiptOfToken(token: string, secret: string): ReceiptOf | null {
  const id = signedIdOf(RECEIPT, token, secret);
  if (id === null) return null;
  return id.startsWith('o') ? { order: id } : { licence: BigInt(id) };
}

export interface ReceiptUrlDeps {
  readonly mail: () => MailSetup;
  readonly company: () => Company | null;
}

const DEFAULT_DEPS: ReceiptUrlDeps = { mail: mailSetup, company: () => saleCompany() };

/**
 * The copy's address on `origin` (the mail setup's `LABLO_SITE_ORIGIN` wins), in `lang`; null while
 * no company sells or the mail setup can't be made (no secret to sign with).
 */
export function receiptUrl(of: ReceiptOf, origin: string, lang: string, deps: ReceiptUrlDeps = DEFAULT_DEPS): string | null {
  const setup = signingSetup(deps);
  return setup === null ? null : `${setup.origin ?? origin}/receipt/${receiptToken(of, setup.secret)}?lang=${encodeURIComponent(lang)}`;
}

/** The token alone (the TV's licence token carries it, and the TV makes the address): null as for `receiptUrl`. */
export function receiptTokenFor(of: ReceiptOf, deps: ReceiptUrlDeps = DEFAULT_DEPS): string | null {
  const setup = signingSetup(deps);
  return setup === null ? null : receiptToken(of, setup.secret);
}

function signingSetup(deps: ReceiptUrlDeps): MailSetup | null {
  if (deps.company() === null) return null;
  try {
    return deps.mail();
  } catch {
    return null;
  }
}

/** What the copy shows of a purchase. */
export interface Receipt {
  /** `L-` and the licence's or the order's id. */
  readonly number: string;
  /** When it was paid (ms). */
  readonly at: number;
  readonly product: WebProduct | 'upgrade' | 'pass';
  /** What was paid, when the store said; null: no price line. */
  readonly price: { readonly amount: string; readonly currency: string } | null;
  /** The buyer's country (ISO-2), when known. */
  readonly country: string | null;
  /** The terms' version agreed to as they paid; null for a purchase from before the box. */
  readonly termsVersion: string | null;
  /** When it was refunded; null: it stands. */
  readonly refundedAt: number | null;
}

const PRODUCTS: ReadonlySet<string> = new Set(['one', 'home', 'upgrade', 'pass']);

function productOf(kind: string): Receipt['product'] {
  return PRODUCTS.has(kind) ? (kind as Receipt['product']) : 'one';
}

const priceOf = (amount: string | null, currency: string | null): Receipt['price'] => (amount !== null && currency !== null ? { amount, currency } : null);

/** The copy of `of`, or null: no such purchase, an unpaid order, or a licence nobody paid for here. */
export async function loadReceipt(client: PrismaClient, of: ReceiptOf): Promise<Receipt | null> {
  if ('order' in of) {
    const order = await client.webOrder.findUnique({ where: { id: of.order } });
    if (order === null || order.paidAt === null) return null;
    return {
      number: `L-${order.id}`,
      at: order.paidAt.getTime(),
      product: productOf(order.kind),
      price: priceOf(order.amount, order.currency),
      country: order.country,
      termsVersion: order.termsVersion,
      refundedAt: order.refundedAt?.getTime() ?? null,
    };
  }
  const licence = await client.licence.findUnique({ where: { id: of.licence } });
  if (licence === null || licence.store === 'voucher') return null;
  return {
    number: `L-${licence.id.toString()}`,
    at: licence.createdAt.getTime(),
    product: productOf(licence.kind),
    price: priceOf(licence.amount, licence.currency),
    country: licence.country,
    termsVersion: licence.termsVersion,
    refundedAt: licence.refundedAt?.getTime() ?? null,
  };
}

export interface CopyDeps extends ReceiptUrlDeps {
  readonly db: () => PrismaClient;
}

/**
 * What `/receipt/<token>` shows: the purchase and its seller, or null (no company sells, no secret
 * to check with, a token not signed, or no paid purchase behind it). A database that fails throws:
 * the page answers 500, never "isn't valid" for a copy that exists.
 */
export async function copyFor(token: string, deps: CopyDeps): Promise<{ readonly receipt: Receipt; readonly company: Company } | null> {
  const company = deps.company();
  if (company === null) return null;
  let secret: string;
  try {
    secret = deps.mail().secret;
  } catch {
    return null;
  }
  const of = receiptOfToken(token, secret);
  if (of === null) return null;
  const receipt = await loadReceipt(deps.db(), of);
  return receipt === null ? null : { receipt, company };
}

/**
 * Whose copy a licence shows (the TV's Licence page): its own when a store sold it; for a code's,
 * the website order that code came from, if it is paid; none for a batch's code.
 */
export async function receiptOfLicence(client: PrismaClient, licence: { readonly id: bigint; readonly store: string; readonly voucherHash: string | null }): Promise<ReceiptOf | null> {
  if (licence.store !== 'voucher') return { licence: licence.id };
  if (licence.voucherHash === null) return null;
  const order = await client.webOrder.findUnique({ where: { codeHash: licence.voucherHash }, select: { id: true, paidAt: true } });
  return order === null || order.paidAt === null ? null : { order: order.id };
}
