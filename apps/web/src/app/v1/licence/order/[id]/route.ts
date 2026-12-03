// A website order's state (RELAY step 78w2): pending, paid or refunded, for the buy page's polling. Same origin only, so no CORS. The work is in src/server/sale.ts.
import { orderState, saleRoute } from '../../../../../server/sale';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  return saleRoute('state', (deps) => orderState(deps, request, id));
}
