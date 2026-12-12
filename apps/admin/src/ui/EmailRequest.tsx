'use client';
/**
 * A data request about an email address (RELAY step 94b4; docs/design/admin-panel.md "### 10.
 * Compliance"): the address is typed here and sent only in an action's body, never in a URL.
 *
 * - **What we hold:** a reveal, so it needs a step-up from the last 5 minutes; it is shown here and
 *   offered as a JSON file for the reply. The audit names the address by its keyed hash.
 * - **Forget it:** a desk write (`DeskWrite`), a preview and then the write with a reason.
 */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { emailHeldAction } from '../app/actions';
import type { HeldAnswer } from '../server/email-held';
import { isRefused } from '../server/refusal';
import { DeskTable, yesNo } from './DeskParts';
import { DeskWrite } from './DeskWrite';
import { whenIso } from './format';
import { WORDS } from './words';

const words = WORDS.email;
type Held = Extract<HeldAnswer, { readonly ok: true }>['held'];

const at = (iso: string | null): string => (iso === null ? '—' : whenIso(iso));

/** Offers `held` as a JSON file. */
function download(held: Held): void {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(held, null, 2)}\n`], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = words.fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function EmailRequest() {
  const [email, setEmail] = useState('');
  const [held, setHeld] = useState<Held | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function show(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setNote('');
    setHeld(null);
    try {
      const answer = await emailHeldAction({ email });
      if (isRefused(answer)) setNote(answer.refused === 'stepup' ? WORDS.deskWrite.stepUp : WORDS.deskWrite.failed);
      else if (!answer.ok) setNote(answer.reason === 'no-mail' ? words.noMail : words.notAnAddress);
      else setHeld(answer.held);
    } catch {
      setNote(WORDS.deskWrite.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-desk">
      <p>{words.help}</p>
      <form onSubmit={(event) => void show(event)} data-testid="email-form">
        <label className="admin-field">
          <span>{words.label}</span>
          <input type="email" autoComplete="off" spellCheck={false} maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} data-testid="email-address" />
        </label>
        <button className="admin-button" type="submit" disabled={busy || email.trim() === ''} data-testid="email-show">
          {words.show}
        </button>
      </form>
      {note === '' ? null : (
        <p className="admin-status" role="status" data-testid="email-note">
          {note} {note === WORDS.deskWrite.stepUp ? <a href="/security">{WORDS.security.heading}</a> : null}
        </p>
      )}
      {held === null ? null : (
        <div data-testid="email-held">
          <button className="admin-button" type="button" onClick={() => download(held)} data-testid="email-download">
            {words.download}
          </button>
          <h2>{words.subscriberHeading}</h2>
          {held.subscriber === null ? (
            <p data-testid="email-subscriber">{words.none}</p>
          ) : (
            <p data-testid="email-subscriber">{words.subscriber(held.subscriber.lang, at(held.subscriber.createdAt), at(held.subscriber.confirmedAt))}</p>
          )}
          <h2>{words.buyerHeading}</h2>
          {held.buyerRows.length === 0 ? (
            <p>{words.none}</p>
          ) : (
            <DeskTable
              testId="email-buyers"
              columns={words.buyerColumns}
              rows={held.buyerRows.map((row) => [row.orderId ?? row.householdId ?? '—', row.lang, yesNo(row.gift), at(row.createdAt), at(row.confirmedAt), at(row.mailedAt), yesNo(row.codeWaiting), at(row.lostLinkAt)])}
            />
          )}
          <h2>{words.ordersHeading}</h2>
          {held.orders.length === 0 ? (
            <p>{words.none}</p>
          ) : (
            <DeskTable testId="email-orders" columns={words.orderColumns} rows={held.orders.map((order) => [<a key={order.id} href={`/order/${order.id}`}>{order.id}</a>, order.kind, at(order.createdAt), at(order.paidAt), at(order.refundedAt)])} />
          )}
          <h2>{words.householdsHeading}</h2>
          {held.households.length === 0 ? (
            <p>{words.none}</p>
          ) : (
            <DeskTable testId="email-households" columns={words.householdColumns} rows={held.households.map((row) => [<a key={row.id} href={`/household/${row.id}`}>{row.id}</a>, at(row.createdAt), String(row.licences)])} />
          )}
          <h2>{words.remindersHeading}</h2>
          {held.reminders.length === 0 ? <p>{words.none}</p> : <DeskTable testId="email-reminders" columns={words.reminderColumns} rows={held.reminders.map((row) => [row.owner, at(row.endsAt), String(row.stage), at(row.sentAt)])} />}
        </div>
      )}
      {email.trim() === '' ? null : (
        <>
          <h2>{words.forgetHeading}</h2>
          <DeskWrite key={email} write="forget" target={{ email }} label={WORDS.deskWrite.forget} testId="forget" />
        </>
      )}
    </div>
  );
}
