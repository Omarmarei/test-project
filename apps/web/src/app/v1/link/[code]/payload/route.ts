// The link's sender (RELAY step 73b2b1): the Lablo code sealed to the new TV's key, for a link's
// session only, from any origin. The work is in src/server/pair.ts.
import { preflight, TV_CORS } from '../../../../../server/http';
import { pairRoute, postPairPayload } from '../../../../../server/pair';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: Promise<{ code: string }> }): Promise<Response> {
  const { code } = await context.params;
  return pairRoute('link-payload', (deps) => postPairPayload(deps, request, code, true), TV_CORS);
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
