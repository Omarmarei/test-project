// A payment start (decision 20, RELAY step 90b1): the TV about to pay at Paymentwall becomes its household's payment start, which the pingback's One covers. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { licenceRoute, startPayment } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('payment', (deps) => startPayment(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
