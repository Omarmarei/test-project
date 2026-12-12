'use client';
/**
 * /login's form (RELAY step 94a3): a passkey, or a code from the authenticator app or a recovery
 * code. "Locked" (5 wrong codes in a row) says only that a passkey is needed; a refused passkey
 * says nothing more. A sign-in loads the home page afresh, which reads the new cookie.
 */
import { startAuthentication } from '@simplewebauthn/browser';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { codeLoginAction, passkeyLoginAction, startPasskeyLoginAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import { WORDS } from './words';

export function LoginForm() {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);

  async function withPasskey(): Promise<void> {
    setBusy(true);
    setNote(null);
    try {
      const options = await startPasskeyLoginAction();
      if (isRefused(options)) {
        setNote(WORDS.failed);
        return;
      }
      let response;
      try {
        response = await startAuthentication({ optionsJSON: options });
      } catch {
        setNote(WORDS.login.passkeyCancelled);
        return;
      }
      const result = await passkeyLoginAction(response);
      if (result.ok) window.location.assign('/');
      else setNote(isRefused(result) ? WORDS.failed : result.refused === 'closed' ? WORDS.login.closed : WORDS.login.passkeyRefused);
    } catch {
      setNote(WORDS.failed);
    } finally {
      setBusy(false);
    }
  }

  async function withCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setNote(null);
    try {
      const result = await codeLoginAction({ kind: data.get('kind'), code: data.get('code') });
      if (result.ok) {
        window.location.assign('/');
        return;
      }
      setNote(isRefused(result) ? WORDS.failed : result.refused === 'locked' ? WORDS.login.locked : result.refused === 'closed' ? WORDS.login.closed : WORDS.login.codeWrong);
      if (codeInput.current !== null) {
        codeInput.current.value = '';
        codeInput.current.focus();
      }
    } catch {
      setNote(WORDS.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-form">
      <button className="admin-button" type="button" disabled={busy} onClick={() => void withPasskey()} data-testid="login-passkey">
        {WORDS.login.passkey}
      </button>
      <form onSubmit={(event) => void withCode(event)} data-testid="login-code-form">
        <fieldset className="admin-fieldset">
          <legend>{WORDS.login.orCode}</legend>
          <label className="admin-choice">
            <input type="radio" name="kind" value="totp" defaultChecked />
            <span>{WORDS.login.totp}</span>
          </label>
          <label className="admin-choice">
            <input type="radio" name="kind" value="recovery" />
            <span>{WORDS.login.recovery}</span>
          </label>
          <label className="admin-field">
            <span>{WORDS.login.code}</span>
            <input ref={codeInput} name="code" autoComplete="one-time-code" spellCheck={false} required maxLength={40} data-testid="login-code" />
          </label>
          <button className="admin-button" type="submit" disabled={busy}>
            {WORDS.login.withCode}
          </button>
        </fieldset>
      </form>
      {note === null ? null : (
        <p className="admin-note" role="alert" data-testid="login-note">
          {note}
        </p>
      )}
      <p>
        {WORDS.login.firstTime} <a href="/setup">{WORDS.login.toSetup}</a>
      </p>
    </div>
  );
}
