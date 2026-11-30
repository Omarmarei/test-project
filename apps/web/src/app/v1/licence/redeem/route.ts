// A voucher's redeem (RELAY step 71b2, ADR-016 §D and §F): a beta tester's or a reviewer's licence for the TV, or for its household. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { licenceRoute, redeemLicence } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('redeem', (deps) => redeemLicence(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
