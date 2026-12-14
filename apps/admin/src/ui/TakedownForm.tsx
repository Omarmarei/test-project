'use client';
/**
 * The takedown register's form (RELAY step 94g4): a notice's host, requester, reference, day, what
 * was done and, for a kill rule, its id. The server checks each field and the linked rule; the page
 * reloads after a record. It needs a step-up from the last 5 minutes.
 */
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { addTakedownAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import type { TakedownAnswer } from '../server/takedowns';
import { WORDS } from './words';

const words = WORDS.takedowns;
const ACTIONS = ['blocklist', 'kill', 'none'] as const;

/** What the note says for an answer. */
function noteOf(answer: unknown, action: string): string {
  if (isRefused(answer)) return answer.refused === 'stepup' ? WORDS.control.stepUp : WORDS.control.failed;
  const takedown = answer as TakedownAnswer;
  if (takedown.ok) return words.recorded;
  if (takedown.reason === 'field') return words.bad(words.fields[takedown.field] ?? takedown.field);
  if (takedown.reason === 'not-linked') return words.notLinked(action);
  return WORDS.control.failed;
}

function TextField({ name, type = 'text' }: { readonly name: string; readonly type?: string }) {
  const id = `takedown-${name}`;
  return (
    <p>
      <label htmlFor={id}>{words.fields[name]}</label> <input id={id} name={name} type={type} autoComplete="off" data-testid={id} />
    </p>
  );
}

export function TakedownForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(form).entries()) if (typeof value === 'string') values[name] = value;
    setBusy(true);
    setNote(null);
    try {
      const answer = await addTakedownAction(values);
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

  return (
    <form onSubmit={(event) => void submit(event)} data-testid="takedown-form">
      <h2>{words.formHeading}</h2>
      <TextField name="host" />
      <TextField name="requester" />
      <TextField name="reference" />
      <TextField name="receivedOn" type="date" />
      <p>
        <label htmlFor="takedown-action">{words.fields.action}</label>{' '}
        <select id="takedown-action" name="action" data-testid="takedown-action">
          {ACTIONS.map((action) => (
            <option key={action} value={action}>
              {words.actions[action]}
            </option>
          ))}
        </select>
      </p>
      <TextField name="ruleId" />
      <button type="submit" disabled={busy} data-testid="takedown-record">
        {busy ? words.recording : words.record}
      </button>
      {note === null ? null : (
        <p role="status" data-testid="takedown-note">
          {note}
        </p>
      )}
    </form>
  );
}
