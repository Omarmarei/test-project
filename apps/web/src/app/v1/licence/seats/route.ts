// The seat list (RELAY step 71b2, ADR-016 §B and §F): the household's TVs, their labels sealed, to a TV that holds the Lablo code. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { licenceRoute, listSeats } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('seats', (deps) => listSeats(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
