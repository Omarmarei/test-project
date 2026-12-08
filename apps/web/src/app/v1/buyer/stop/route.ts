// A buyer's stop link (decision 16, RELAY step 87a2): the stop page's button and a mail app's one-click POST (RFC 8058). The work is in src/server/buyer-mail.ts.
import { buyerMailRoute, postBuyerStop } from '../../../../server/buyer-mail';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return buyerMailRoute('stop', (deps) => postBuyerStop(deps, request));
}
