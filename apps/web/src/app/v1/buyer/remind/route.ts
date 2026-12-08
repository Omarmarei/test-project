// A household's address for the reminders (decision 16, RELAY step 87f1): the `/remind` page's ask with the TV's link, answered 202 with a confirmation mail. The work is in src/server/household-mail.ts.
import { buyerMailRoute } from '../../../../server/buyer-mail';
import { householdMailDeps, postBuyerRemind } from '../../../../server/household-mail';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return buyerMailRoute('remind', (deps) => postBuyerRemind(householdMailDeps(deps), request));
}
