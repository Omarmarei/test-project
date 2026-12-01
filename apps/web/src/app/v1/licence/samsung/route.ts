// Samsung's lists' CheckValues (RELAY step 76a1): the product list's for a TV the server knows, the household's purchase list's for a TV that proves it; keyed with the DPI key, which never ships in the app. The work is in src/server/licence.ts.
import { preflight } from '../../../../server/http';
import { licenceRoute, samsungList } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('samsung', (deps) => samsungList(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
