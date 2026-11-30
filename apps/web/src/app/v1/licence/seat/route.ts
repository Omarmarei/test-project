// A seat's join (RELAY step 71b2, ADR-016 §B and §F): a TV that holds the Lablo code takes a seat, at most five. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { joinHousehold, licenceRoute } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('seat', (deps) => joinHousehold(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
