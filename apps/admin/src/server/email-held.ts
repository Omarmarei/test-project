/**
 * "What do you hold about this email" (RELAY step 94b4; docs/design/admin-panel.md "### 10.
 * Compliance"): everything the main database keeps about an address (`emailHeld`), for a data
 * request's reply, shown on the page and offered as a JSON file. It reveals personal data, so its
 * action needs a fresh step-up (`write`), and the read runs inside `audited`: the `start` row
 * first, so a reveal the log can't record never happens. The audit names the address by its keyed
 * hash (`recipientHash`, the site's mail secret), never the address.
 */
import type { EmailHeld, MainDb } from '@lablo/web/admin';
import { emailHeld, normalEmail, recipientHash } from '@lablo/web/admin';
import { audited } from './audit';
import type { WriteDeps } from './desk-writes';
import { panelMail } from './mail';

/** The answer: what is held; `bad-input` for a text that isn't an address, `no-mail` when the panel lacks the site's mail secret. */
export type HeldAnswer = { readonly ok: true; readonly held: EmailHeld } | { readonly ok: false; readonly reason: 'bad-input' | 'no-mail' };

/** `{ email }`, sent in the body: what is held about it, audited by its keyed hash. */
export async function emailHeldFor(deps: WriteDeps, session: { readonly tokenHash: string }, db: MainDb, input: unknown): Promise<HeldAnswer> {
  const given = typeof input === 'object' && input !== null ? (input as { readonly email?: unknown }).email : undefined;
  const email = typeof given === 'string' ? normalEmail(given) : null;
  if (email === null) return { ok: false, reason: 'bad-input' };
  const mail = panelMail();
  if (mail === null) return { ok: false, reason: 'no-mail' };
  const target = `email ${recipientHash(email, mail.secret)}`;
  return audited<HeldAnswer>(deps.db, { action: 'email.held', target, sessionHash: session.tokenHash }, deps.now, async () => {
    const held = await emailHeld(db, email, mail.secret);
    // The audit counts what was shown; the rows themselves go only to the page.
    const after = { subscriber: held.subscriber === null ? 0 : 1, buyerRows: held.buyerRows.length, orders: held.orders.length, households: held.households.length, reminders: held.reminders.length };
    return { outcome: 'ok', after, value: { ok: true, held } };
  });
}
