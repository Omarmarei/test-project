// "Lost your code?" (decision 16, RELAY step 87e1): the page's ask, answered 202 whoever asks; the mail goes after the answer, through `after()`. The work is in src/server/lost-code.ts.
import { after } from 'next/server';
import { buyerMailRoute } from '../../../../server/buyer-mail';
import { lostDeps, postLostCode } from '../../../../server/lost-code';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return buyerMailRoute('lost', (deps) => postLostCode(lostDeps(deps, (task) => after(task)), request));
}
