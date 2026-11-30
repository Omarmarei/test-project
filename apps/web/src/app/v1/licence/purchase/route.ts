// A purchase (RELAY step 71c1, ADR-016 §F and §G): Samsung Checkout's invoice (listed for the household, verified, applied) or the fake store's receipt outside production; the licence joins the household. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { licenceRoute, purchaseLicence } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('purchase', (deps) => purchaseLicence(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
