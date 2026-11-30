// A household's create (RELAY step 71b2, ADR-016 §B and §F): the first TV with a Lablo code claims its id and takes the first seat. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { createHousehold, licenceRoute } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('household', (deps) => createHousehold(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
