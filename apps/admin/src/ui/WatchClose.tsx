'use client';
/**
 * The watch page's Close (RELAY step 94c5): closes one flag at the number the page showed, so it
 * stays off the page until that number grows. Needs a step-up from the last 5 minutes; the page
 * reloads its flags after.
 */
import type { WatchKind } from '@lablo/web/admin';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { closeWatchAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import { WORDS } from './words';

const words = WORDS.watch;

export function WatchClose({ kind, subject, evidence, testId }: { readonly kind: WatchKind; readonly subject: string; readonly evidence: number; readonly testId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function close(): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await closeWatchAction({ kind, subject, evidence });
      if (isRefused(answer)) setNote(answer.refused === 'stepup' ? words.stepUp : words.failed);
      else if (!answer.ok) setNote(words.failed);
      else router.refresh();
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span data-testid={testId}>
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
