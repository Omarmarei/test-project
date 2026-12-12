'use client';
/**
 * One desk write on a page (RELAY step 94b2): its button asks for the preview (what would change,
 * counted), then a reason box and "Do it" send those counts back with the reason. The server
 * refuses, writing nothing, when the rows changed in between, and without a step-up from the last
 * 5 minutes (the Security page gives one). The page reloads its data after a write.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  refundAction,
  refundPreviewAction,
  removalsResetAction,
  removalsResetPreviewAction,
  seatRemoveAction,
  seatRemovePreviewAction,
  voucherCloseAction,
  voucherClosePreviewAction,
} from '../app/actions';
import type { Counts, DeskWrite as WriteName, DoAnswer, PreviewAnswer } from '../server/desk-writes';
import type { Refused } from '../server/refusal';
import { isRefused } from '../server/refusal';
import { WORDS } from './words';

type Call<T> = (input?: unknown) => Promise<T | Refused>;

const CALLS: Readonly<Record<WriteName, { readonly preview: Call<PreviewAnswer>; readonly write: Call<DoAnswer> }>> = {
  refund: { preview: refundPreviewAction, write: refundAction },
  voucher: { preview: voucherClosePreviewAction, write: voucherCloseAction },
  seats: { preview: seatRemovePreviewAction, write: seatRemoveAction },
  removals: { preview: removalsResetPreviewAction, write: removalsResetAction },
};

const words = WORDS.deskWrite;

function countsText(counts: Counts, done: boolean): string {
  return Object.values(counts).some((n) => n > 0) ? words.counts(counts, done) : words.nothing;
}

export function DeskWrite({ write, target, label, testId }: { readonly write: WriteName; readonly target: Readonly<Record<string, string | null>>; readonly label: string; readonly testId: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{ readonly counts: Counts; readonly alone: readonly string[] } | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await CALLS[write].preview({ target });
      if (isRefused(answer)) setNote(words.failed);
      else if (!answer.ok) setNote(answer.reason === 'not-found' ? words.notFound : words.failed);
      else setPreview({ counts: answer.counts, alone: answer.alone });
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  async function run(counts: Counts): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await CALLS[write].write({ target, counts, reason });
      if (isRefused(answer)) {
        setNote(answer.refused === 'stepup' ? words.stepUp : words.failed);
      } else if (!answer.ok) {
        if (answer.reason !== 'no-reason') setPreview(null);
        setNote({ 'bad-input': words.failed, 'not-found': words.notFound, 'no-reason': words.noReason, changed: words.changed }[answer.reason]);
      } else {
        setPreview(null);
        setReason('');
        setNote(`${countsText(answer.counts, true)}${answer.alone.length === 0 ? '' : ` ${words.alone(answer.alone)}`}`);
        router.refresh();
      }
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-write" data-testid={testId}>
      {preview === null ? (
        <button className="admin-button" type="button" disabled={busy} onClick={() => void ask()}>
          {label}
        </button>
      ) : (
        <div className="admin-form">
          <p data-testid={`${testId}-counts`}>{countsText(preview.counts, false)}</p>
          {preview.alone.length === 0 ? null : <p data-testid={`${testId}-alone`}>{words.alone(preview.alone)}</p>}
          <label className="admin-field">
            {words.reason}
            <textarea value={reason} maxLength={500} rows={2} onChange={(event) => setReason(event.target.value)} />
          </label>
          <div className="admin-actions">
            <button className="admin-button" type="button" disabled={busy} onClick={() => void run(preview.counts)}>
              {words.confirm}
            </button>
            <button className="admin-button" type="button" disabled={busy} onClick={() => setPreview(null)}>
              {words.cancel}
            </button>
          </div>
        </div>
      )}
      {note === '' ? null : (
        <p className="admin-status" role="status">
          {note} {note === words.stepUp ? <a href="/security">{WORDS.security.heading}</a> : null}
        </p>
      )}
    </div>
  );
}
