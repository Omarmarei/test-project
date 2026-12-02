// The phone remote's typed code (RELAY step 78a2a): the TV gives its room and key and gets a code. The work is in src/server/remote-code.ts.
import { preflight, TV_CORS } from '../../../server/http';
import { createRemoteCode, remoteCodeRoute } from '../../../server/remote-code';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return remoteCodeRoute('create', (deps) => createRemoteCode(deps, request), TV_CORS);
}

export function OPTIONS(): Response {
  return preflight('POST');
}
