'use client';
/**
 * The release tracker's form (RELAY step 94h2): a version's store status on one platform, with an
 * optional note (the portal's reference, why it was refused). A new version is added, a known one
 * moved on. The server checks each field; the page reloads after a save. It needs a step-up from
 * the last 5 minutes.
 */
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { setReleaseStatusAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import type { SubmissionAnswer } from '../server/release-status';
import { NOTE_MAX, STORE_PLATFORMS, STORE_STATUSES } from '../server/release-status';
import { WORDS } from './words';

const words = WORDS.releases;

/** What the note says for an answer. */
function noteOf(answer: unknown): string {
  if (isRefused(answer)) return answer.refused === 'stepup' ? WORDS.control.stepUp : WORDS.control.failed;
  const saved = answer as SubmissionAnswer;
  if (saved.ok) return words.saved;
  if (saved.reason === 'bad-input') return words.bad(words.fields[saved.field] ?? saved.field);
  return WORDS.control.failed;
}

function Choice({ name, options, labels }: { readonly name: string; readonly options: readonly string[]; readonly labels?: Readonly<Record<string, string>> }) {
  const id = `release-${name}`;
  return (
    <p>
      <label htmlFor={id}>{words.fields[name]}</label>{' '}
      <select id={id} name={name} data-testid={id}>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels?.[option] ?? option}
          </option>
        ))}
      </select>
    </p>
  );
}

export function ReleaseForm() {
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
      const answer = await setReleaseStatusAction(values);
      setNote(noteOf(answer));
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
    <form onSubmit={(event) => void submit(event)} data-testid="release-form">
      <h2>{words.formHeading}</h2>
      <Choice name="platform" options={STORE_PLATFORMS} />
      <p>
        <label htmlFor="release-version">{words.fields.version}</label> <input id="release-version" name="version" type="text" autoComplete="off" data-testid="release-version" />
      </p>
      <Choice name="status" options={STORE_STATUSES} labels={words.statuses} />
      <p>
        <label htmlFor="release-note">{words.fields.note}</label> <textarea id="release-note" name="note" rows={2} maxLength={NOTE_MAX} data-testid="release-note" />
      </p>
      <button type="submit" disabled={busy} data-testid="release-save">
        {busy ? words.saving : words.save}
      </button>
      {note === null ? null : (
        <p role="status" data-testid="release-form-note">
          {note}
        </p>
      )}
    </form>
  );
}
