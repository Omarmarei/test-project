// Paymentwall's pingback (RELAY step 71c2, ADR-016 §F and §G): a GET whose query Paymentwall signs; type 0 gives the household `uid` names a licence, type 2 refunds it; the answer is `OK`. Only Paymentwall's server calls it, so no CORS. The work is in src/server/licence.ts.
// A website order's code mail (step 87b1) goes after the answer, through `after()`: the pingback never waits on mail.
import { after } from 'next/server';
import { licenceDeps, licenceRoute, paymentwallPingback } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return licenceRoute('paymentwall', (deps) => paymentwallPingback({ ...deps, later: (task) => after(task) }, request), licenceDeps, {});
}
