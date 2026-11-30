// A seat's removal (RELAY step 71b2, ADR-016 §B and §F): any TV that holds the Lablo code frees any seat, and gets the list back. The work is in src/server/licence.ts.
import { preflight } from '../../../../../server/http';
import { licenceRoute, removeSeat } from '../../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('seat-remove', (deps) => removeSeat(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
