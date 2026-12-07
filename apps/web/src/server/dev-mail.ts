/**
 * The development mail route (RELAY step 83c): `GET /dev/mail?to=<address>` answers the memory
 * outbox's mails to that address, the newest first, as `{ mails: [{ subject, text, headers }] }`.
 * e2e:web reads a confirmation mail's links here; no real provider is ever called.
 *
 * Never on Vercel: there it answers 404 before the mail setup is even asked, and so it does
 * wherever the sender isn't the memory one (step 34's provider). `cache-control: no-store`.
 */
import { apiError, json } from './http';
import type { MailSetup } from './mail';
import { MemoryMailSender, mailSetup } from './mail';
import { normalEmail } from './subscribe';

type Env = Readonly<Record<string, string | undefined>>;

export function devMail(request: Request, env: Env = process.env, setupOf: (env: Env) => MailSetup = mailSetup): Response {
  if (env.VERCEL !== undefined && env.VERCEL !== '') return apiError(404, 'not_found');
  const sender = setupOf(env).sender;
  if (!(sender instanceof MemoryMailSender)) return apiError(404, 'not_found');
  const to = normalEmail(new URL(request.url).searchParams.get('to') ?? '');
  if (to === null) return apiError(400, 'bad_request');
  return json({ mails: sender.sentTo(to).map(({ subject, text, headers }) => ({ subject, text, headers })) });
}
