'use client';
/**
 * The control room's buttons and forms (RELAY step 94g2b): Start a draft, Discard it, Remove a
 * rule, and one form per edit (`control-form.ts` makes the edit). Every one needs a step-up from
 * the last 5 minutes; a save names the revision the page showed, and the page reloads after.
 * Step 94g3 adds a rollback's "Draft from this" and the signed file's upload.
 */
import { useRouter } from 'next/navigation';
import type { FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import { discardDraftAction, rollbackDraftAction, saveDraftAction, startDraftAction, uploadReleaseAction } from '../app/actions';
import type { ControlAnswer, UploadAnswer } from '../server/control';
import type { DraftEdit } from '../server/control-draft';
import { isRefused } from '../server/refusal';
import type { FormKind } from './control-form';
import { FORM_FIELDS, formEdit } from './control-form';
import { when } from './format';
import { WORDS } from './words';

const words = WORDS.control;

interface Note {
  readonly text: string;
  readonly problems: readonly string[];
}

/** What a note says for an answer; null when it went through and needs none. */
function noteOf(answer: unknown): Note | null {
  if (isRefused(answer)) return { text: answer.refused === 'stepup' ? words.stepUp : words.failed, problems: [] };
  const control = answer as ControlAnswer;
  if (control.ok) return control.hosts !== undefined && control.hosts.unchanged.length > 0 ? { text: words.unchanged(control.hosts.unchanged), problems: [] } : null;
  if (control.reason === 'refused') return { text: words.refusals[control.refused], problems: control.problems };
  return { text: words.reasons[control.reason], problems: [] };
}

/** A busy flag and a note, and `run`, which sends an action and reloads the page when it went through. */
function useControl(): { readonly busy: boolean; readonly note: Note | null; readonly setNote: (note: Note | null) => void; readonly run: (send: () => Promise<unknown>) => Promise<void> } {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  async function run(send: () => Promise<unknown>): Promise<void> {
    setBusy(true);
    setNote(null);
    try {
      const answer = await send();
      const next = noteOf(answer);
      setNote(next);
      if ((answer as { ok?: unknown }).ok === true) router.refresh();
    } catch {
      setNote({ text: words.failed, problems: [] });
    } finally {
      setBusy(false);
    }
  }
  return { busy, note, setNote, run };
}

function NoteLine({ note, testId }: { readonly note: Note | null; readonly testId: string }) {
  if (note === null) return null;
  return (
    <div role="status" data-testid={`${testId}-note`}>
      <p>{note.text}</p>
      {note.problems.length === 0 ? null : (
        <ul>
          {note.problems.map((problem) => (
            <li key={problem} className="admin-mono">
              {problem}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ActionButton({ label, busyLabel, testId, send }: { readonly label: string; readonly busyLabel: string; readonly testId: string; readonly send: () => Promise<unknown> }) {
  const { busy, note, run } = useControl();
  return (
    <span data-testid={testId}>
      <button type="button" disabled={busy} onClick={() => void run(send)} data-testid={`${testId}-button`}>
        {busy ? busyLabel : label}
      </button>
      <NoteLine note={note} testId={testId} />
    </span>
  );
}

export function ControlStart() {
  return <ActionButton label={words.start} busyLabel={words.starting} testId="control-start" send={() => startDraftAction()} />;
}

export function ControlDiscard({ id }: { readonly id: string }) {
  return <ActionButton label={words.discard} busyLabel={words.discarding} testId="control-discard" send={() => discardDraftAction({ id })} />;
}

/** A rollback: a new draft with an older release's content (`from`: its id, or "bundled"). */
export function ControlRollback({ from, testId }: { readonly from: string; readonly testId: string }) {
  return <ActionButton label={words.rollback} busyLabel={words.rollingBack} testId={testId} send={() => rollbackDraftAction({ from })} />;
}

/** What the upload's note says for an answer. */
function uploadNote(answer: unknown): string {
  if (isRefused(answer)) return answer.refused === 'stepup' ? words.stepUp : words.failed;
  const upload = answer as UploadAnswer;
  if (upload.ok) return words.uploaded(when(new Date(upload.issuedAt)), upload.draftClosed);
  return upload.reason === 'upload' ? words.uploadRefusals[upload.refusal] : words.failed;
}

/** The signed file's upload: its text goes to the server, which checks it and stores the release. */
export function ControlUpload() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('signed');
    if (!(file instanceof File) || file.size === 0) {
      setNote(words.noFile);
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const answer = await uploadReleaseAction({ text: await file.text() });
      setNote(uploadNote(answer));
      if ((answer as { ok?: unknown }).ok === true) {
        form.reset();
        router.refresh();
      }
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} data-testid="control-upload">
      <p>
        <label htmlFor="control-upload-file">{words.uploadLabel}</label> <input id="control-upload-file" name="signed" type="file" accept=".json,application/json" data-testid="control-upload-file" />
      </p>
      <button type="submit" disabled={busy} data-testid="control-upload-button">
        {busy ? words.uploading : words.upload}
      </button>
      {note === null ? null : (
        <p role="status" data-testid="control-upload-note">
          {note}
        </p>
      )}
    </form>
  );
}

/** Removes a rule by its name, at the revision the page showed. */
export function ControlRemove({ id, revision, kind, rule, testId }: { readonly id: string; readonly revision: number; readonly kind: 'kill.remove' | 'lock.remove' | 'web.remove'; readonly rule: string; readonly testId: string }) {
  const edit: DraftEdit = { kind, id: rule };
  return <ActionButton label={words.remove} busyLabel={words.removing} testId={testId} send={() => saveDraftAction({ id, revision, edit })} />;
}

function Field({ kind, name, type, options, value }: { readonly kind: FormKind; readonly name: string; readonly type: string; readonly options?: readonly string[] | undefined; readonly value?: string | undefined }): ReactNode {
  const id = `control-${kind}-${name}`;
  const label = words.fields[name] ?? name;
  let input: ReactNode;
  if (type === 'select') {
    input = (
      <select id={id} name={name} defaultValue={value} data-testid={id}>
        {(options ?? []).map((option) => (
          <option key={option} value={option}>
            {option === '' ? '—' : option}
          </option>
        ))}
      </select>
    );
  } else if (type === 'textarea') {
    input = <textarea id={id} name={name} rows={3} defaultValue={value} data-testid={id} />;
  } else {
    input = <input id={id} name={name} type={type} autoComplete="off" defaultValue={value} data-testid={id} />;
  }
  return (
    <p>
      <label htmlFor={id}>{label}</label> {input}
    </p>
  );
}

/** One form: its fields, then Save, which sends the edit at the revision the page showed. */
/** `defaults`: the fields' first values (the release tracker's "Set as minimum" fills the forced update's in, step 94h2). */
export function ControlForm({ id, revision, kind, defaults }: { readonly id: string; readonly revision: number; readonly kind: FormKind; readonly defaults?: Readonly<Record<string, string>> | undefined }) {
  const { busy, note, setNote, run } = useControl();
  const testId = `control-form-${kind}`;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(form).entries()) if (typeof value === 'string') values[name] = value;
    const made = formEdit(kind, values);
    if (!made.ok) {
      setNote({ text: words.notA(words.fields[made.field] ?? made.field), problems: [] });
      return;
    }
    await run(async () => {
      const answer = await saveDraftAction({ id, revision, edit: made.edit });
      if ((answer as { ok?: unknown }).ok === true) form.reset();
      return answer;
    });
  }

  return (
    <form onSubmit={(event) => void submit(event)} data-testid={testId}>
      <h4>{words.forms[kind]}</h4>
      {FORM_FIELDS[kind].map((field) => (
        <Field key={field.name} kind={kind} name={field.name} type={field.type} options={field.options} value={defaults?.[field.name]} />
      ))}
      <button type="submit" disabled={busy} data-testid={`${testId}-save`}>
        {busy ? words.saving : words.save}
      </button>
      <NoteLine note={note} testId={testId} />
    </form>
  );
}
