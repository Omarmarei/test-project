// The development mail route (RELAY step 83c): the memory outbox's mails to one address. 404 on Vercel. The work is in src/server/dev-mail.ts.
import { devMail } from '../../../server/dev-mail';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Response {
  return devMail(request);
}
