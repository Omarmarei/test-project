// The email opt-in (RELAY step 83c): a sign-up from the landing page, answered 202 whoever it is. The work is in src/server/subscribe.ts.
import { postSubscribe, subscribeRoute } from '../../../server/subscribe';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return subscribeRoute('sign-up', (deps) => postSubscribe(deps, request));
}
