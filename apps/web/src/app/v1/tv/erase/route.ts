// "Your data" (legal run, Task 11): the TV erases what the server keeps about it, and hears what stays. The work is in src/server/tv-data.ts.
import { preflight } from '../../../../server/http';
import { eraseTv, tvDataRoute } from '../../../../server/tv-data';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return tvDataRoute('erase', (deps) => eraseTv(deps, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
