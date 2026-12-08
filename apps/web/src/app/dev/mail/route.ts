// The development mail routes (RELAY steps 83c and 87a2): the memory outbox's mails to one address, and its refuse switch. 404 on Vercel. The work is in src/server/dev-mail.ts.
import { devMail, devMailRefuse } from '../../../server/dev-mail';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Response {
  return devMail(request);
}

export function POST(request: Request): Response {
  return devMailRefuse(request);
}
