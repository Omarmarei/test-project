// A household's address confirmed (decision 16, RELAY step 87f1): the `/remind/confirm` page's button, never a link alone. The work is in src/server/household-mail.ts.
import { buyerMailRoute } from '../../../../server/buyer-mail';
import { householdMailDeps, postBuyerConfirm } from '../../../../server/household-mail';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return buyerMailRoute('confirm', (deps) => postBuyerConfirm(householdMailDeps(deps), request));
}
