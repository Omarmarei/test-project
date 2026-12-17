// "Ask for your money back" on the TV's Licence page: kept for a person to act on, then the TV's token. The work is in src/server/licence.ts.
import { after } from 'next/server';
import { preflight } from '../../../../server/http';
import { askRefund, licenceRoute } from '../../../../server/licence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return licenceRoute('refund-request', (deps) => askRefund({ ...deps, later: (task) => after(task) }, request));
}

export function OPTIONS(): Response {
  return preflight('POST', 'content-type');
}
