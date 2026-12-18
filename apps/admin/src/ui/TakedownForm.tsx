'use client';
/**
 * The takedown register's forms (RELAY step 94g4; legal Task 13). The record: what the notice is
 * about (a host, a code or a seller, named), where it came from (with a finding's facts), whether the
 * address is known to infringe, the requester, their reference, the day it is dated, the hour it
 * came, what was done (or `pending`), a kill rule's id, who recorded it, and the reason (required
 * for "no action"). Under each row: what happened next (a decision, the hour its block went live, an
 * objection passed on, a lifted block), each with who and, where the terms ask, why. The server
 * checks each field and the linked rule; the page reloads after a record. Each needs a step-up from
 * the last 5 minutes.
 */
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { addTakedownAction, addTakedownEventAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import type { TakedownAnswer, TakedownLater } from '../server/takedowns';
import { WORDS } from './words';

const words = WORDS.takedowns;
const ACTIONS = ['pending', 'blocklist', 'kill', 'none'] as const;
const DECISIONS = ['blocklist', 'kill', 'none'] as const;

/** What the note says for an answer. */
function noteOf(answer: unknown, action: string): string {
  if (isRefused(answer)) return answer.refused === 'stepup' ? WORDS.control.stepUp : WORDS.control.failed;
  const takedown = answer as TakedownAnswer;
  if (takedown.ok) return words.recorded;
  if (takedown.reason === 'field') return words.bad(words.fields[takedown.field] ?? takedown.field);
  if (takedown.reason === 'not-linked') return words.notLinked(action);
  if (takedown.reason === 'not-now') return words.notNow;
  return WORDS.control.failed;
}

function TextField({ name, type = 'text', prefix = 'takedown' }: { readonly name: string; readonly type?: string; readonly prefix?: string }) {
  const id = `${prefix}-${name}`;
  return (
    <p>
      <label htmlFor={id}>{words.fields[name]}</label> <input id={id} name={name} type={type} autoComplete="off" data-testid={id} />
    </p>
  );
}

function Choice({ name, options, labels, prefix = 'takedown' }: { readonly name: string; readonly options: readonly string[]; readonly labels: Readonly<Record<string, string>>; readonly prefix?: string }) {
  const id = `${prefix}-${name}`;
  return (
    <p>
      <label htmlFor={id}>{words.fields[name]}</label>{' '}
      <select id={id} name={name} data-testid={id}>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option] ?? option}
          </option>
        ))}
      </select>
    </p>
  );
}

function Reason({ prefix = 'takedown' }: { readonly prefix?: string }) {
  const id = `${prefix}-reason`;
  return (
    <p>
      <label htmlFor={id}>{words.fields.reason}</label> <textarea id={id} name="reason" rows={2} data-testid={id} />
    </p>
  );
}

/** Sends a form's fields (a checkbox as `on` when ticked) through `send`, with `extra` added, and notes the answer. */
function useSend(send: (values: Record<string, string>) => Promise<unknown>, extra: Readonly<Record<string, string>> = {}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const values: Record<string, string> = { ...extra };
    for (const [name, value] of new FormData(form).entries()) if (typeof value === 'string') values[name] = value;
    setBusy(true);
    setNote(null);
    try {
      const answer = await send(values);
      setNote(noteOf(answer, values.action ?? ''));
      if ((answer as { ok?: unknown }).ok === true) {
        form.reset();
        router.refresh();
      }
    } catch {
      setNote(WORDS.control.failed);
    } finally {
      setBusy(false);
    }
  }
  return { busy, note, submit };
}

function Note({ note, testId }: { readonly note: string | null; readonly testId: string }) {
  return note === null ? null : (
    <p role="status" data-testid={testId}>
      {note}
    </p>
  );
}

export function TakedownForm() {
  const { busy, note, submit } = useSend(addTakedownAction);
  return (
    <form onSubmit={(event) => void submit(event)} data-testid="takedown-form">
      <h2>{words.formHeading}</h2>
      <Choice name="about" options={['host', 'code', 'seller']} labels={words.about} />
      <TextField name="host" />
      <TextField name="named" />
      <Choice name="source" options={['notice', 'order', 'finding']} labels={words.sources} />
      <p>
        <label htmlFor="takedown-facts">{words.fields.facts}</label> <textarea id="takedown-facts" name="facts" rows={2} data-testid="takedown-facts" />
      </p>
      <p>
        <input id="takedown-known" name="known" type="checkbox" data-testid="takedown-known" /> <label htmlFor="takedown-known">{words.fields.known}</label>
      </p>
      <TextField name="requester" />
      <TextField name="reference" />
      <TextField name="receivedOn" type="date" />
      <TextField name="receivedAt" type="datetime-local" />
      <Choice name="action" options={ACTIONS} labels={words.actions} />
      <TextField name="ruleId" />
      <TextField name="by" />
      <Reason />
      <button type="submit" disabled={busy} data-testid="takedown-record">
        {busy ? words.recording : words.record}
      </button>
      <Note note={note} testId="takedown-note" />
    </form>
  );
}

/** What happens next to one notice: only the events it allows now (`allowed`), so a known address is never offered a lift. */
export function TakedownEventForm({ takedownId, allowed }: { readonly takedownId: string; readonly allowed: readonly TakedownLater[] }) {
  const { busy, note, submit } = useSend(addTakedownEventAction, { takedownId });
  const prefix = `takedown-event-${takedownId}`;
  return (
    <form onSubmit={(event) => void submit(event)} data-testid="takedown-event-form">
      <Choice name="kind" options={allowed} labels={words.kinds} prefix={prefix} />
      {allowed.includes('decided') ? (
        <>
          <Choice name="action" options={DECISIONS} labels={words.actions} prefix={prefix} />
          <TextField name="ruleId" prefix={prefix} />
        </>
      ) : null}
      <TextField name="by" prefix={prefix} />
      <Reason prefix={prefix} />
      <button type="submit" disabled={busy} data-testid="takedown-event-add">
        {busy ? words.recording : words.addEvent}
      </button>
      <Note note={note} testId="takedown-event-note" />
    </form>
  );
}
