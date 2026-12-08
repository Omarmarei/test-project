// A household's mail link (decision 16, RELAY step 87f1): to a TV that holds the Lablo code, a signed 2-hour link for the reminders' QR and the buy QR's `&m=`. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { licenceRoute, mailLink } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('mail-link', (deps) => mailLink(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
