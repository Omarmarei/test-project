'use client';
/**
 * /setup's form (RELAY step 94a3): the setup token, then the authenticator app and the passkey
 * together, then the recovery codes, shown once with a print view.
 *
 * - A wrong code keeps the passkey's answer (the server keeps its challenge), so only the code is
 *   typed again.
 * - Any other refusal starts again with the same token: a new challenge and a new TOTP secret,
 *   so the app's earlier entry must go.
 * - The passkey is made first thing in the button's click (no request before it), so browsers
 *   that want a user's gesture for WebAuthn get one.
 */
import { startRegistration } from '@simplewebauthn/browser';
import type { RegistrationResponseJSON } from '@simplewebauthn/browser';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { finishSetupAction, startSetupAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import type { SetupShown } from '../server/sign-in';
import { WORDS } from './words';

type Shown = Extract<SetupShown, { ok: true }>;

type Stage =
  | { readonly name: 'token'; readonly note: string | null }
  | { readonly name: 'factors'; readonly token: string; readonly shown: Shown; readonly response: RegistrationResponseJSON | null; readonly note: string | null }
  | { readonly name: 'codes'; readonly codes: readonly string[] };

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

export function SetupForm() {
  const [stage, setStage] = useState<Stage>({ name: 'token', note: null });
  const [busy, setBusy] = useState(false);

  async function begin(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = text(new FormData(event.currentTarget), 'token').trim();
    setBusy(true);
    try {
      const shown = await startSetupAction(token);
      setStage(shown.ok ? { name: 'factors', token, shown, response: null, note: null } : { name: 'token', note: isRefused(shown) ? WORDS.failed : WORDS.setup.tokenRefused });
    } catch {
      setStage({ name: 'token', note: WORDS.failed });
    } finally {
      setBusy(false);
    }
  }

  async function finish(event: FormEvent<HTMLFormElement>, at: Extract<Stage, { name: 'factors' }>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      let response = at.response;
      if (response === null) {
        try {
          response = await startRegistration({ optionsJSON: at.shown.options });
        } catch {
          setStage({ ...at, note: WORDS.setup.passkeyCancelled });
          return;
        }
      }
      const done = await finishSetupAction({
        token: at.token,
        response,
        totpCode: text(data, 'totpCode'),
        passkeyLabel: text(data, 'passkeyLabel'),
        totpLabel: text(data, 'totpLabel'),
      });
      if (done.ok) {
        setStage({ name: 'codes', codes: done.codes });
      } else if (isRefused(done)) {
        setStage({ ...at, response, note: WORDS.failed });
      } else if (done.refused === 'code') {
        setStage({ ...at, response, note: WORDS.setup.codeWrong });
      } else if (done.refused === 'token') {
        setStage({ name: 'token', note: WORDS.setup.tokenRefused });
      } else {
        const again = await startSetupAction(at.token);
        const note = done.refused === 'challenge' ? WORDS.setup.expired : WORDS.setup.passkeyRefused;
        setStage(again.ok ? { name: 'factors', token: at.token, shown: again, response: null, note } : { name: 'token', note: WORDS.setup.tokenRefused });
      }
    } catch {
      setStage({ ...at, note: WORDS.failed });
    } finally {
      setBusy(false);
    }
  }

  if (stage.name === 'token') {
    return (
      <form className="admin-form" onSubmit={(event) => void begin(event)}>
        <p>{WORDS.setup.intro}</p>
        <label className="admin-field">
          <span>{WORDS.setup.token}</span>
          <input name="token" type="password" autoComplete="off" spellCheck={false} required maxLength={200} data-testid="setup-token" />
        </label>
        <button className="admin-button" type="submit" disabled={busy}>
          {busy ? WORDS.busy : WORDS.setup.start}
        </button>
        {stage.note === null ? null : (
          <p className="admin-note" role="alert">
            {stage.note}
          </p>
        )}
      </form>
    );
  }

  if (stage.name === 'factors') {
    const { shown } = stage;
    // A new challenge is a new secret: the key resets the typed code with it.
    return (
      <form key={shown.options.challenge} className="admin-form" onSubmit={(event) => void finish(event, stage)}>
        <h2>{WORDS.setup.appHeading}</h2>
        <p>{WORDS.setup.appHelp}</p>
        <svg className="admin-qr" viewBox={`0 0 ${shown.totp.qr.side} ${shown.totp.qr.side}`} role="img" aria-label={WORDS.setup.appKey} data-testid="setup-qr">
          <rect className="admin-qr-light" width={shown.totp.qr.side} height={shown.totp.qr.side} />
          <path className="admin-qr-dark" d={shown.totp.qr.path} />
        </svg>
        <p className="admin-field">
          <span>{WORDS.setup.appKey}</span>
          <code className="admin-secret" data-testid="setup-secret">
            {shown.totp.text}
          </code>
        </p>
        <p>
          <a href={shown.totp.uri}>{WORDS.setup.appLink}</a>
        </p>
        <label className="admin-field">
          <span>{WORDS.setup.appLabel}</span>
          <input name="totpLabel" defaultValue={WORDS.setup.appLabelDefault} maxLength={40} />
        </label>
        <h2>{WORDS.setup.passkeyHeading}</h2>
        <p>{stage.response === null ? WORDS.setup.passkeyHelp : WORDS.setup.passkeyKept}</p>
        <label className="admin-field">
          <span>{WORDS.setup.passkeyLabel}</span>
          <input name="passkeyLabel" defaultValue={WORDS.setup.passkeyLabelDefault} maxLength={40} readOnly={stage.response !== null} />
        </label>
        <h2>{WORDS.setup.codeHeading}</h2>
        <label className="admin-field">
          <span>{WORDS.setup.code}</span>
          <input name="totpCode" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required data-testid="setup-code" />
        </label>
        <button className="admin-button" type="submit" disabled={busy} data-testid="setup-finish">
          {busy ? WORDS.busy : stage.response === null ? WORDS.setup.create : WORDS.setup.finish}
        </button>
        {stage.note === null ? null : (
          <p className="admin-note" role="alert">
            {stage.note}
          </p>
        )}
      </form>
    );
  }

  return (
    <section className="admin-codes-page">
      <h2>{WORDS.setup.codesHeading}</h2>
      <p>{WORDS.setup.codesHelp}</p>
      <ol className="admin-codes" data-testid="setup-codes">
        {stage.codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <div className="admin-actions">
        <button className="admin-button" type="button" onClick={() => window.print()}>
          {WORDS.setup.print}
        </button>
        <button className="admin-button" type="button" onClick={() => window.location.assign('/')}>
          {WORDS.setup.done}
        </button>
      </div>
    </section>
  );
}
