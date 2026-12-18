// "Your data" (legal run, Task 11): what the server keeps about the TV, and the page's address. The work is in src/server/tv-data.ts.
import { preflight } from '../../../../server/http';
import { tvData, tvDataRoute } from '../../../../server/tv-data';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return tvDataRoute('data', (deps) => tvData(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
