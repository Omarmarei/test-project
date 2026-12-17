'use client';
/**
 * Moves a household's licences, or those a TV holds without a Lablo code, to a new Lablo code
 * (docs/runbooks/licence.md, "A lost TV, or a Lablo code that others know"). The three steps stand
 * above the field, in their order. The new code never leaves the browser (as the desk's search): its
 * household's number is made from it here, and the move is a desk write to that number.
 */
import { deriveHouseholdKey, householdKeys, readBackupCode } from '@lablo/crypto';
import { useState } from 'react';
import { DeskWrite } from './DeskWrite';
import { WORDS } from './words';

const words = WORDS.move;

export function LicenceMove({ from }: { readonly from: { readonly householdId: string } | { readonly tvIdHash: string } }) {
  const [typed, setTyped] = useState('');
  const [to, setTo] = useState<string | null>(null);
  const [note, setNote] = useState('');

  async function read(): Promise<void> {
    setTo(null);
    const code = readBackupCode(typed);
    if (code === null) {
      setNote(words.notACode);
      return;
    }
    setNote(WORDS.desk.deriving);
    try {
      const { householdId } = householdKeys(await deriveHouseholdKey(code));
      setTo(householdId);
      setTyped('');
      setNote('');
    } catch {
      setNote(WORDS.failed);
    }
  }

  return (
    <div className="admin-form" data-testid="move">
      <ol>
        {words.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <label className="admin-field">
        {words.label}
        <input type="text" autoComplete="off" spellCheck={false} maxLength={300} value={typed} onChange={(event) => setTyped(event.target.value)} data-testid="move-code" />
      </label>
      <button className="admin-button" type="button" onClick={() => void read()} data-testid="move-read">
        {words.read}
      </button>
      {note === '' ? null : (
        <p className="admin-status" role="status" data-testid="move-note">
          {note}
        </p>
      )}
      {to === null ? null : (
        <>
          <p>
            {words.to}{' '}
            <a className="admin-mono" href={`/household/${to}`} data-testid="move-to">
              {to}
            </a>
          </p>
          <DeskWrite write="move" target={{ ...from, to }} label={words.move} testId="move-write" />
        </>
      )}
    </div>
  );
}
