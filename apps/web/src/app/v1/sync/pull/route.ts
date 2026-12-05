// Sync's pull (RELAY step 80b2, ADR-018 §D): a seated TV reads its household's slots. The work is in src/server/sync.ts.
import { preflight } from '../../../../server/http';
import { pullSync, syncRoute } from '../../../../server/sync';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return syncRoute('pull', (deps) => pullSync(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
