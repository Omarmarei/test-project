/**
 * The development mail routes (RELAY steps 83c and 87a2), on the memory sender:
 * - `GET /dev/mail?to=<address>` answers the outbox's mails to that address, the newest first, as
 *   `{ mails: [{ subject, text, headers }] }`. e2e:web reads a mail's links here; no real
 *   provider is ever called.
 * - `POST /dev/mail?to=<address>&refuse=1` makes the sender refuse every mail to that address, as
 *   a provider that is down would, and `&refuse=0` lets them go again; it answers
 *   `{ refusing }`. e2e:web's retries; one address at a time, so the specs beside it still mail.
 *
 * Never on Vercel: there they answer 404 before the mail setup is even asked, and so they do
 * wherever the sender isn't the memory one (step 34's provider), and for a request to any name but
 * this machine's own (step 98e1), whatever the variables say. `cache-control: no-store`.
 */
import { apiError, json } from './http';
import type { MailSetup } from './mail';
import type { MemoryMailSender } from './mail';
import { isMemorySender, mailSetup } from './mail';
import { normalEmail } from './subscribe';

type Env = Readonly<Record<string, string | undefined>>;

/** The names of the machine the server runs on. */
const THIS_MACHINE = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** Whether the request came to this machine's own name: its URL's, and its `Host` header's when it has one. */
function toThisMachine(request: Request): boolean {
  const url = new URL(request.url);
  const host = request.headers.get('host');
  return THIS_MACHINE.test(url.hostname) && (host === null || THIS_MACHINE.test(host.replace(/:\d+$/, '')));
}

/** The memory sender, or null on Vercel, for a request from elsewhere, and wherever the sender is another. */
function memorySender(request: Request, env: Env, setupOf: (env: Env) => MailSetup): MemoryMailSender | null {
  if ((env.VERCEL !== undefined && env.VERCEL !== '') || !toThisMachine(request)) return null;
  const sender = setupOf(env).sender;
  // By its mark, not `instanceof`: the setup may come from another copy of mail.ts (the buy page's, step 87b2).
  return isMemorySender(sender) ? sender : null;
}

export function devMail(request: Request, env: Env = process.env, setupOf: (env: Env) => MailSetup = mailSetup): Response {
  const sender = memorySender(request, env, setupOf);
  if (sender === null) return apiError(404, 'not_found');
  const to = normalEmail(new URL(request.url).searchParams.get('to') ?? '');
  if (to === null) return apiError(400, 'bad_request');
  return json({ mails: sender.sentTo(to).map(({ subject, text, headers }) => ({ subject, text, headers })) });
}

/** `POST /dev/mail?to=<address>&refuse=1|0`: the refuse switch for one address. 400 without an address, or for another value. */
export function devMailRefuse(request: Request, env: Env = process.env, setupOf: (env: Env) => MailSetup = mailSetup): Response {
  const sender = memorySender(request, env, setupOf);
  if (sender === null) return apiError(404, 'not_found');
  const query = new URL(request.url).searchParams;
  const to = normalEmail(query.get('to') ?? '');
  const value = query.get('refuse');
  if (to === null || (value !== '1' && value !== '0')) return apiError(400, 'bad_request');
  sender.refuse(to, value === '1');
  return json({ refusing: sender.refusing(to) });
}
