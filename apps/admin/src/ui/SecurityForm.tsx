'use client';
/**
 * The security page's form (RELAY step 94a4), in the pattern of `LoginForm.tsx`:
 *
 * - step up with a passkey tap or an authenticator app code;
 * - add a passkey: a write, so without a fresh step-up the wrapper refuses it (`stepup`) and the
 *   form says to step up first;
 * - sign out here, or everywhere. A refusal for a gone session (`session`) goes to /login.
 */
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { addPasskeyAction, codeStepUpAction, passkeyStepUpAction, signOutAction, signOutEverywhereAction, startAddPasskeyAction, startStepUpAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import type { Refused } from '../server/refusal';
import { WORDS } from './words';

export function SecurityForm({ steppedUp }: { readonly steppedUp: boolean }) {
  const [up, setUp] = useState(steppedUp);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);

  /** Shows what a wrapper's refusal means here: a gone session goes to /login. */
  function refusedBy(answer: Refused): void {
    if (answer.refused === 'session') {
      window.location.assign('/login');
      return;
    }
    if (answer.refused === 'stepup') setUp(false);
    setNote(answer.refused === 'stepup' ? WORDS.security.stepUpNeeded : WORDS.failed);
  }

  async function run(work: () => Promise<void>): Promise<void> {
    setBusy(true);
    setNote(null);
    try {
      await work();
    } catch {
      setNote(WORDS.failed);
    } finally {
      setBusy(false);
    }
  }

  const stepUpWithPasskey = () =>
    run(async () => {
      const options = await startStepUpAction();
      if (isRefused(options)) return refusedBy(options);
      let response;
      try {
        response = await startAuthentication({ optionsJSON: options });
      } catch {
        setNote(WORDS.login.passkeyCancelled);
        return;
      }
      const result = await passkeyStepUpAction(response);
      if (isRefused(result)) return refusedBy(result);
      setUp(result.ok);
      setNote(result.ok ? WORDS.security.stepUpDone : result.refused === 'closed' ? WORDS.login.closed : WORDS.security.stepUpWrong);
    });

  const stepUpWithCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    return run(async () => {
      const result = await codeStepUpAction(code);
      if (isRefused(result)) return refusedBy(result);
      setUp(result.ok);
      if (codeInput.current !== null) codeInput.current.value = '';
      setNote(result.ok ? WORDS.security.stepUpDone : result.refused === 'locked' ? WORDS.login.locked : result.refused === 'closed' ? WORDS.login.closed : WORDS.security.stepUpWrong);
    });
  };

  const addPasskey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = new FormData(event.currentTarget).get('label');
    return run(async () => {
      const options = await startAddPasskeyAction();
      if (isRefused(options)) return refusedBy(options);
      let response;
      try {
        response = await startRegistration({ optionsJSON: options });
      } catch {
        setNote(WORDS.security.addCancelled);
        return;
      }
      const result = await addPasskeyAction({ response, label });
      if (isRefused(result)) return refusedBy(result);
      if (result.ok) window.location.reload();
      else setNote(WORDS.security.addRefused);
    });
  };

  const signOut = (everywhere: boolean) =>
    run(async () => {
      const result = everywhere ? await signOutEverywhereAction() : await signOutAction();
      if (isRefused(result) && result.refused !== 'session') return refusedBy(result);
      window.location.assign('/login');
    });

  return (
    <div className="admin-form">
      <h2>{WORDS.security.stepUpHeading}</h2>
      <p>{WORDS.security.stepUpHelp}</p>
      <p data-testid="stepped-up">{up ? WORDS.security.steppedUp : WORDS.security.notSteppedUp}</p>
      <button className="admin-button" type="button" disabled={busy} onClick={() => void stepUpWithPasskey()} data-testid="stepup-passkey">
        {WORDS.security.stepUpPasskey}
      </button>
      <form onSubmit={(event) => void stepUpWithCode(event)} data-testid="stepup-code-form">
        <fieldset className="admin-fieldset">
          <legend>{WORDS.security.stepUpCode}</legend>
          <label className="admin-field">
            <span>{WORDS.login.code}</span>
            <input ref={codeInput} name="code" autoComplete="one-time-code" inputMode="numeric" spellCheck={false} required maxLength={10} data-testid="stepup-code" />
          </label>
          <button className="admin-button" type="submit" disabled={busy}>
            {WORDS.security.stepUpWithCode}
          </button>
        </fieldset>
      </form>
      <form onSubmit={(event) => void addPasskey(event)} data-testid="add-passkey-form">
        <fieldset className="admin-fieldset">
          <legend>{WORDS.security.addHeading}</legend>
          <label className="admin-field">
            <span>{WORDS.security.addLabel}</span>
            <input name="label" defaultValue={WORDS.security.addLabelDefault} maxLength={40} data-testid="add-passkey-label" />
          </label>
          <button className="admin-button" type="submit" disabled={busy} data-testid="add-passkey">
            {WORDS.security.add}
          </button>
        </fieldset>
      </form>
      {note === null ? null : (
        <p className="admin-note" role="alert" data-testid="security-note">
          {note}
        </p>
      )}
      <h2>{WORDS.security.signOutHeading}</h2>
      <div className="admin-actions">
        <button className="admin-button" type="button" disabled={busy} onClick={() => void signOut(false)} data-testid="sign-out">
          {WORDS.security.signOut}
        </button>
        <button className="admin-button" type="button" disabled={busy} onClick={() => void signOut(true)} data-testid="sign-out-everywhere">
          {WORDS.security.signOutEverywhere}
        </button>
      </div>
      <p>{WORDS.security.signOutEverywhereHelp}</p>
    </div>
  );
}
