'use client';

/**
 * The landing page's sign-up for email updates (RELAY step 83c2; the route is step 83c1's): an
 * address and the page's language, posted to `/v1/subscribe`. Its 202 never says whether the
 * address was on the list, so the page says the same "check your inbox" either way; 400, 429 and
 * 503 (or no answer) each get a plain line. The button waits for the page's script, so nothing is
 * sent by a form post before it runs. Nothing else of the landing page runs in the browser.
 */
import type { FormEvent, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubscribeApi } from '../phone/api';
import { createSubscribeApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import type { SignupNote } from '../subscribe/flow';
import '../ui/form.css';

/** The longest address the server takes (RFC 5321's path, as `server/subscribe.ts`'s `EMAIL_MAX`). */
export const EMAIL_INPUT_MAX = 254;

const NOTE: Readonly<Record<Exclude<SignupNote, 'none'>, MessageKey>> = {
  sending: 'sub.sending',
  sent: 'sub.sent',
  invalid: 'sub.invalid',
  limited: 'sub.limited',
  unavailable: 'sub.unavailable',
};

export interface SubscribeFormProps {
  readonly lang: Lang;
  /** How long the mail's link works (legal.ts's `EMAIL_CONFIRM_HOURS`, from the server: the legal text stays out of the page's script). */
  readonly hours: number;
  /** The privacy policy's address in `lang`. */
  readonly privacy: string;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: SubscribeApi;
}

export function SubscribeForm({ lang, hours, privacy, api: givenApi }: SubscribeFormProps): ReactNode {
  const api = useMemo(() => givenApi ?? createSubscribeApi(), [givenApi]);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [note, setNote] = useState<SignupNote>('none');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setReady(true), []);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (note === 'sending') return;
    // An email field's value never has outer spaces (HTML's value sanitization): spaces alone are ''.
    if (email === '') {
      setNote('invalid');
      input.current?.focus();
      return;
    }
    setNote('sending');
    const result = await api.signup(email, lang);
    setNote(result);
    if (result === 'invalid') input.current?.focus();
  }

  const sending = note === 'sending';
  const bad = note === 'invalid';
  return (
    <section className="home__section" id="updates" data-testid="home-subscribe">
      <h2 className="home__heading">{t(lang, 'sub.title')}</h2>
      <p className="home__p" id="home-subscribe-line">
        {t(lang, 'sub.line')}
      </p>
      <form className="home__form" method="post" noValidate onSubmit={(event) => void submit(event)} data-testid="home-subscribe-form">
        <label className="home__label" htmlFor="home-subscribe-email">
          {t(lang, 'sub.email')}
        </label>
        <div className="home__row">
          <input
            ref={input}
            id="home-subscribe-email"
            className="home__input"
            type="email"
            name="email"
            dir="ltr"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={EMAIL_INPUT_MAX}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-describedby={note === 'none' ? 'home-subscribe-line' : 'home-subscribe-line home-subscribe-note'}
            aria-invalid={bad ? true : undefined}
            data-testid="home-subscribe-email"
          />
          <button className="home__button" type="submit" disabled={!ready || sending} data-testid="home-subscribe-send">
            {t(lang, 'sub.send')}
          </button>
        </div>
        <p id="home-subscribe-note" className={`home__note${bad || note === 'limited' || note === 'unavailable' ? ' home__note--warn' : ''}`} role="status" data-testid="home-subscribe-note" data-note={note}>
          {note === 'none' ? '' : t(lang, NOTE[note], { hours })}
        </p>
      </form>
      <p className="home__p">
        <a className="home__back" href={privacy} data-testid="home-subscribe-privacy">
          {t(lang, 'sub.privacy')}
        </a>
      </p>
    </section>
  );
}
