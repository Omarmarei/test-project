'use client';
/**
 * The home's Close for a red item (RELAY step 94f3): a reason, then Close. Needs a step-up from the
 * last 5 minutes; the home reloads after.
 */
import type { RedKind } from '@lablo/web/admin';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { closeRedAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import { WORDS } from './words';

const words = WORDS.home;

export function RedClose({ kind, subject, testId }: { readonly kind: RedKind; readonly subject: string; readonly testId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  async function close(): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await closeRedAction({ kind, subject, reason });
      if (isRefused(answer)) setNote(answer.refused === 'stepup' ? words.stepUp : words.failed);
      else if (!answer.ok) setNote(answer.reason === 'no-reason' ? words.noReason : words.failed);
      else router.refresh();
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span data-testid={testId}>
      <input type="text" aria-label={words.reason} placeholder={words.reason} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} data-testid={`${testId}-reason`} />{' '}
      <button type="button" disabled={busy} onClick={() => void close()} data-testid={`${testId}-button`}>
        {busy ? words.closing : words.close}
      </button>
      {note === '' ? null : (
        <span role="status" data-testid={`${testId}-note`}>
          {' '}
          {note}
        </span>
      )}
    </span>
  );
}
