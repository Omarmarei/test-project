// Sync's push (RELAY step 80b2, ADR-018 §D): a seated TV stores its changed slots, each against its base. The work is in src/server/sync.ts.
import { preflight } from '../../../../server/http';
import { pushSync, syncRoute } from '../../../../server/sync';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return syncRoute('push', (deps) => pushSync(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
