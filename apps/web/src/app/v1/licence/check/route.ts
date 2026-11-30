// The licence check (RELAY step 71b1, ADR-016 §F): the TV's first check registers it; every check answers its signed token. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { checkLicence, licenceRoute } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('check', (deps) => checkLicence(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
