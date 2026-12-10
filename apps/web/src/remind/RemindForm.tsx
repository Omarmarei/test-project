'use client';

/**
 * A household's reminders form (decision 16, RELAY step 87f2): an address for the reminders 30 and
 * 7 days before the household's pass ends, posted with the page's language and the TV's link
 * (`/v1/buyer/remind`, step 87f1). Drawn by `/remind` (the TV's QR) and by the buy page's box on
 * `/buy?h=&m=` (the TV's buy QR). The 202 never says whose the address is, so "sent" reads the same
 * for any address: a mail to confirm it is on its way (double opt-in). A link that ended or isn't
 * one is `dead` (at once, with no request, for a link of the wrong shape): the TV shows a new QR.
 * The button waits for the page's script, so nothing is sent by a form post before it runs.
 */
import type { FormEvent, ReactNode, Ref } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import { EMAIL_INPUT_MAX } from '../home/SubscribeForm';
import type { RemindApi } from '../phone/api';
import { createRemindApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import type { RemindNote } from './flow';
import { firstRemindNote, remindFormShown } from './flow';
import '../ui/form.css';

/** The line under the button for each note. */
const NOTE: Readonly<Record<Exclude<RemindNote, 'none'>, MessageKey>> = {
  sending: 'sub.pressing',
  sent: 'remind.ask.sent',
  invalid: 'sub.invalid',
  limited: 'sub.pressLimited',
  unavailable: 'sub.pressUnavailable',
  dead: 'remind.ask.dead',
};

/** The line under the button: empty before the first press; "sent" says how long the confirmation link works. */
export function remindNote(lang: Lang, note: RemindNote): string {
  return note === 'none' ? '' : t(lang, NOTE[note], { hours: EMAIL_CONFIRM_HOURS });
}

/** Whether the line under the button is a warning: an address to check, a link that ended, or try later. */
export function remindNoteWarns(note: RemindNote): boolean {
  return note === 'invalid' || note === 'limited' || note === 'unavailable' || note === 'dead';
}

export interface RemindFormProps {
  readonly lang: Lang;
  /** The TV's link (`?t=` on `/remind`, `&m=` on `/buy?h=`), or null. */
  readonly link: string | null;
  /** The ids' and test ids' prefix: `remind` on its page, `buy-remind` in the buy page's box. */
  readonly prefix: string;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: RemindApi;
}

export function RemindForm({ lang, link, prefix, api: givenApi }: RemindFormProps): ReactNode {
  const api = useMemo(() => givenApi ?? createRemindApi(), [givenApi]);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [note, setNote] = useState<RemindNote>(() => firstRemindNote(link));
  const input = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // Once the form goes (sent, or the link ended) the note line is a new element outside it, so it takes the focus after that render.
  const focusNote = useRef(false);

  useEffect(() => setReady(true), []);

  useEffect(() => {
    if (!focusNote.current) return;
    focusNote.current = false;
    status.current?.focus();
  }, [note]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (note === 'sending' || link === null) return;
    // An email field's value never has outer spaces (HTML's value sanitization): spaces alone are ''.
    if (email === '') {
      setNote('invalid');
      input.current?.focus();
      return;
    }
    setNote('sending');
    const result = await api.ask(email, lang, link);
    focusNote.current = !remindFormShown(result);
    setNote(result);
    if (result === 'invalid') input.current?.focus();
  }

  return <RemindFormBody lang={lang} prefix={prefix} note={note} email={email} ready={ready} onEmail={setEmail} onSubmit={(event) => void submit(event)} inputRef={input} statusRef={status} />;
}

export interface RemindFormBodyProps {
  readonly lang: Lang;
  readonly prefix: string;
  readonly note: RemindNote;
  readonly email: string;
  /** Whether the page's script runs: the button waits for it. */
  readonly ready: boolean;
  readonly onEmail: (email: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly inputRef?: Ref<HTMLInputElement>;
  /** The note line, focused once the form is gone (sent, or the link ended). */
  readonly statusRef?: Ref<HTMLParagraphElement>;
}

/** What the form draws for a note: no state of its own, so tests draw each note to markup. */
export function RemindFormBody({ lang, prefix, note, email, ready, onEmail, onSubmit, inputRef, statusRef }: RemindFormBodyProps): ReactNode {
  const line = (
    <p ref={statusRef} tabIndex={-1} id={`${prefix}-note`} className={`home__note${remindNoteWarns(note) ? ' home__note--warn' : ''}`} role="status" data-testid={`${prefix}-note`}>
      {remindNote(lang, note)}
    </p>
  );
  if (!remindFormShown(note)) return line;
  return (
    <form className="home__form" method="post" noValidate onSubmit={onSubmit} data-testid={`${prefix}-form`} data-note={note}>
      <label className="home__label" htmlFor={`${prefix}-email`}>
        {t(lang, 'sub.email')}
      </label>
      <div className="home__row">
        <input
          ref={inputRef}
          id={`${prefix}-email`}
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
          onChange={(event) => onEmail(event.target.value)}
          aria-describedby={note === 'none' ? undefined : `${prefix}-note`}
          aria-invalid={note === 'invalid' ? true : undefined}
          data-testid={`${prefix}-email`}
        />
        <button className="home__button" type="submit" disabled={!ready || note === 'sending'} data-testid={`${prefix}-send`}>
          {t(lang, 'remind.ask.send')}
        </button>
      </div>
      {line}
    </form>
  );
}
