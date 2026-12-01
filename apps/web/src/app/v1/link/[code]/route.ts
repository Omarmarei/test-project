// The link's sender (RELAY step 73b2b1): a TV already on a Lablo code reads the new TV's key, for a
// link's session only, from any origin. The work is in src/server/pair.ts.
import { preflight, TV_CORS } from '../../../../server/http';
import { pairRoute, pairTvKey } from '../../../../server/pair';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ code: string }> }): Promise<Response> {
  const { code } = await context.params;
  return pairRoute('link-key', (deps) => pairTvKey(deps, request, code, true), TV_CORS);
}

export function OPTIONS(): Response {
  return preflight('GET');
}
