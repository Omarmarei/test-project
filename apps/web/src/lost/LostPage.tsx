'use client';

/**
 * "Lost your code?" (decision 16, RELAY step 87e2): `/buy/lost?lang=`, linked from the buy page.
 * A website buyer who gave an address at the order types it; the page POSTs it with the page's
 * language to `/v1/licence/lost` (step 87e1). Its 202 never says whether an order has the address,
 * so the page says the same "if a code was bought with it, a mail is on its way" either way; 400,
 * 429 and 503 (or no answer) each get a plain line. The mail's link leads to `/buy/lost/new`.
 * Where this server can't mail (`mailOffered`, not on Vercel until step 34) the page has no form:
 * only the buy page's "write to us with Paymentwall's reference". The button waits for the page's
 * script, so nothing is sent by a form post before it runs.
 */
import type { FormEvent, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EMAIL_INPUT_MAX } from '../home/SubscribeForm';
import type { LostApi } from '../phone/api';
import { createLostApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { SignupNote } from '../subscribe/flow';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import '../ui/form.css';
import '../ui/page.css';

/** The line under the button for each note: the sign-up's words, but for "sent". */
const NOTE: Readonly<Record<Exclude<SignupNote, 'none'>, MessageKey>> = {
  sending: 'sub.pressing',
  sent: 'lost.ask.sent',
  invalid: 'sub.invalid',
  limited: 'sub.pressLimited',
  unavailable: 'sub.pressUnavailable',
};

/** The line under the button: empty before the first press; "sent" says how long the mail's link works. */
export function lostNote(lang: Lang, note: SignupNote, minutes: number): string {
  return note === 'none' ? '' : t(lang, NOTE[note], { minutes });
}

/** Whether the line under the button is a warning: an address to check, or try later. */
export function lostNoteWarns(note: SignupNote): boolean {
  return note === 'invalid' || note === 'limited' || note === 'unavailable';
}

export interface LostPageProps {
  readonly lang: Lang;
  /** Whether this server can mail (`mailOffered`): without it, only "write to us". */
  readonly mail: boolean;
  /** Support's address. */
  readonly contact: string;
  /** How long the mail's link works (`LOST_LINK_MINUTES`). */
  readonly minutes: number;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: LostApi;
  /** The site's footer, drawn by the server (step 89e): its legal titles stay out of the page's script. */
  readonly footer?: ReactNode;
  /** The website's notice (step 94h3, `siteNotice`), drawn above the header. */
  readonly notice?: NoticeShown | null;
}

export function LostPage({ lang, mail, contact, minutes, api: givenApi, footer, notice = null }: LostPageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createLostApi(), [givenApi]);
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
    const result = await api.ask(email, lang);
    setNote(result);
    if (result === 'invalid') input.current?.focus();
  }

  const sending = note === 'sending';
  const bad = note === 'invalid';
  const write = (key: MessageKey) => (
    <>
      <p className="site-page__p" data-testid="lost-write">
        {t(lang, key)}
      </p>
      <a className="site-page__back site-page__mail" href={`mailto:${contact}`} dir="ltr" translate="no" data-testid="lost-contact">
        {contact}
      </a>
    </>
  );
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="lost" data-lang={lang} data-note={note}>
      <SiteHeader lang={lang} switchTestId="lost-switch" switchHref={switchHref('/buy/lost')} notice={notice} />
      <main className="site-page__main">
        <h1 className="site-page__title" data-testid="lost-title">
          {t(lang, 'lost.name')}
        </h1>
        {mail ? (
          <>
            <p className="site-page__p" id="lost-line" data-testid="lost-line">
              {t(lang, 'lost.ask.line')}
            </p>
            <form className="home__form" method="post" noValidate onSubmit={(event) => void submit(event)} data-testid="lost-form">
              <label className="home__label" htmlFor="lost-email">
                {t(lang, 'sub.email')}
              </label>
              <div className="home__row">
                <input
                  ref={input}
                  id="lost-email"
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
                  aria-describedby={note === 'none' ? 'lost-line' : 'lost-line lost-note'}
                  aria-invalid={bad ? true : undefined}
                  data-testid="lost-email"
                />
                <button className="home__button" type="submit" disabled={!ready || sending} data-testid="lost-send">
                  {t(lang, 'lost.ask.send')}
                </button>
              </div>
              <p id="lost-note" className={`home__note${lostNoteWarns(note) ? ' home__note--warn' : ''}`} role="status" data-testid="lost-note">
                {lostNote(lang, note, minutes)}
              </p>
            </form>
            {write('lost.ask.write')}
          </>
        ) : (
          write('buy.lostWrite')
        )}
        <a className="site-page__back" href={`/?lang=${lang}`} data-testid="lost-home">
          {t(lang, 'sub.home')}
        </a>
      </main>
      {footer}
    </div>
  );
}
