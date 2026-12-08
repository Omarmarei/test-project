// "Lost your code?" (decision 16, RELAY step 87e1): the link page's button, which spends the link and replaces the code; the new code's mail goes after the answer, through `after()`. The work is in src/server/lost-code.ts.
import { after } from 'next/server';
import { buyerMailRoute } from '../../../../../server/buyer-mail';
import { lostDeps, postLostNew } from '../../../../../server/lost-code';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return buyerMailRoute('lost-new', (deps) => postLostNew(lostDeps(deps, (task) => after(task)), request));
}
