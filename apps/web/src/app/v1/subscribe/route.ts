// The email opt-in (RELAY step 83c): a sign-up from the landing page, answered 202 whoever it is; the mail goes after the answer, through `after()`. The work is in src/server/subscribe.ts.
import { after } from 'next/server';
import { postSubscribe, subscribeRoute } from '../../../server/subscribe';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return subscribeRoute('sign-up', (deps) => postSubscribe({ ...deps, later: (task) => after(task) }, request));
}
