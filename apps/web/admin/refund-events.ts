/**
 * The desk's refund push (RELAY step 94f6a): what a refund through the panel took back, worded as
 * the site's sale and refund pushes (src/server/payment-alerts.ts): each licence's product,
 * channel, country and amount, never a code, a household or a TV. A website order's licence (its
 * code's voucher) takes the order's price and channel `web`; a batch voucher's has neither.
 */
import type { PaymentEvent } from '../src/server/payment-alerts';
import { eventText } from '../src/server/payment-alerts';
import type { MainDb } from './main-db';

/** The licences a push names one by one; more are counted. */
export const REFUND_LINES_SHOWN = 5;

/** The refund events of the licences `ids` (in their order), read from the main database. */
export async function refundEvents(db: MainDb, ids: readonly bigint[]): Promise<PaymentEvent[]> {
  if (ids.length === 0) return [];
  const rows = await db.licence.findMany({
    where: { id: { in: [...ids] } },
    orderBy: { id: 'asc' },
    select: { kind: true, store: true, channel: true, country: true, amount: true, currency: true, usd: true, voucherHash: true },
  });
  const hashes = rows.flatMap((row) => (row.store === 'voucher' && row.voucherHash !== null ? [row.voucherHash] : []));
  const orders = hashes.length === 0 ? [] : await db.webOrder.findMany({ where: { codeHash: { in: hashes } }, select: { codeHash: true, country: true, amount: true, currency: true, usd: true } });
  const orderOf = new Map(orders.map((order) => [order.codeHash, order]));
  return rows.map((row): PaymentEvent => {
    const order = row.voucherHash === null ? undefined : orderOf.get(row.voucherHash);
    const paid = order ?? row;
    const channel = order !== undefined ? 'web' : row.store === 'paymentwall' ? row.channel : row.store;
    return { kind: 'refund', product: row.kind, channel, country: paid.country, amount: paid.amount, currency: paid.currency, usd: paid.usd === null ? null : paid.usd.toFixed(2) };
  });
}

/** The push's text: one line per licence, `REFUND_LINES_SHOWN` at most, then how many more. */
export function refundPushText(events: readonly PaymentEvent[]): string {
  const lines = events.slice(0, REFUND_LINES_SHOWN).map((event) => `${eventText(event)} (the desk)`);
  if (events.length > REFUND_LINES_SHOWN) lines.push(`and ${events.length - REFUND_LINES_SHOWN} more`);
  return lines.join('\n');
}
