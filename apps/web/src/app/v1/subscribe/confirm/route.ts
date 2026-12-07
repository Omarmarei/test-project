// The email opt-in's confirmation (RELAY step 83c): the confirmation page's button posts here. The work is in src/server/subscribe.ts.
import { postConfirm, subscribeRoute } from '../../../../server/subscribe';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return subscribeRoute('confirm', (deps) => postConfirm(deps, request));
}
