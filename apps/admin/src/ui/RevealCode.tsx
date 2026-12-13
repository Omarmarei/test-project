'use client';
/**
 * "Show the code" on a batch page (RELAY step 94d2): the reveal action with the batch and the
 * code's number, never the code. It needs a step-up from the last 5 minutes; the code is shown in
 * this row until the page is left, and the audit holds only the batch and the number.
 */
import { useState } from 'react';
import { voucherRevealAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import { WORDS } from './words';

const words = WORDS.reveal;

/** A code as the site prints it: groups of four. */
const grouped = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? code;

export function RevealCode({ batchId, index }: { readonly batchId: string; readonly index: number }) {
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function show(): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await voucherRevealAction({ batchId, index });
      if (isRefused(answer)) setNote(answer.refused === 'stepup' ? WORDS.deskWrite.stepUp : WORDS.deskWrite.failed);
      else if (!answer.ok) setNote(words.reasons[answer.reason]);
      else setCode(answer.code);
    } catch {
      setNote(WORDS.deskWrite.failed);
    } finally {
      setBusy(false);
    }
  }

  if (code !== null) {
    return (
      <span>
        {words.shown} <code data-testid={`reveal-${index}-code`}>{grouped(code)}</code>
      </span>
    );
  }
  return (
    <span data-testid={`reveal-${index}`}>
      <button className="admin-button" type="button" disabled={busy} onClick={() => void show()}>
        {words.show}
      </button>
      {note === '' ? null : (
        <span className="admin-status" role="status">
          {note} {note === WORDS.deskWrite.stepUp ? <a href="/security">{WORDS.security.heading}</a> : null}
        </span>
      )}
    </span>
  );
}
