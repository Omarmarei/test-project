// A website order (RELAY step 78w2, ADR-016 §F): `{product, lang}` in; the order, its code (shown once), the price and Paymentwall's signed widget URL out. Same origin only (our buy page), so no CORS. The work is in src/server/sale.ts.
import { createOrder, saleRoute } from '../../../../server/sale';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return saleRoute('order', (deps) => createOrder(deps, request));
}
