// The email opt-in's unsubscribe (RELAY step 83c): the unsubscribe page's button and a mail app's one-click POST (RFC 8058). The work is in src/server/subscribe.ts.
import { postStop, subscribeRoute } from '../../../../server/subscribe';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return subscribeRoute('stop', (deps) => postStop(deps, request));
}
