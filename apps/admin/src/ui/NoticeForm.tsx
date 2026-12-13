'use client';
/**
 * The website notice's form and End button (RELAY step 94h3): the text in English (required),
 * Arabic, French and Spanish, and Cairo times from and until (blank: now, and until ended). The
 * server checks each field and the window; the page reloads after a change. Each needs a step-up
 * from the last 5 minutes.
 */
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { endNoticeAction, setNoticeAction } from '../app/actions';
import { NOTICE_LANGS, NOTICE_TEXT_MAX, noticeDir } from '../server/notice-input';
import { isRefused } from '../server/refusal';
import type { NoticeAnswer } from '../server/site-notice';
import { WORDS } from './words';

const words = WORDS.notice;

/** What the note says for an answer. */
function noteOf(answer: unknown, done: string): string {
  if (isRefused(answer)) return answer.refused === 'stepup' ? WORDS.control.stepUp : WORDS.control.failed;
  const notice = answer as NoticeAnswer;
  if (notice.ok) return done;
  if (notice.reason === 'field') return words.bad(words.fields[notice.field] ?? notice.field);
  if (notice.reason === 'overlap') return words.overlap;
  if (notice.reason === 'not-found') return words.notFound;
  if (notice.reason === 'ended') return words.already;
  return WORDS.control.failed;
}

export function NoticeForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(form).entries()) if (typeof value === 'string') values[name] = value;
    setBusy(true);
    setNote(null);
    try {
      const answer = await setNoticeAction(values);
      setNote(noteOf(answer, words.saved));
      if ((answer as { ok?: unknown }).ok === true) {
        form.reset();
        router.refresh();
      }
    } catch {
      setNote(WORDS.control.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} data-testid="notice-form">
      <h2>{words.formHeading}</h2>
      {NOTICE_LANGS.map((lang) => (
        <p key={lang}>
          <label htmlFor={`notice-${lang}`}>{words.fields[lang]}</label>{' '}
          <input id={`notice-${lang}`} name={lang} type="text" lang={lang} dir={noticeDir(lang)} maxLength={NOTICE_TEXT_MAX} size={60} autoComplete="off" data-testid={`notice-${lang}`} />
        </p>
      ))}
      {(['startsAt', 'endsAt'] as const).map((name) => (
        <p key={name}>
          <label htmlFor={`notice-${name}`}>{words.fields[name]}</label> <input id={`notice-${name}`} name={name} type="datetime-local" data-testid={`notice-${name}`} />
        </p>
      ))}
      <button type="submit" disabled={busy} data-testid="notice-set">
        {busy ? words.setting : words.set}
      </button>
      {note === null ? null : (
        <p role="status" data-testid="notice-note">
          {note}
        </p>
      )}
    </form>
  );
}

/** The End button of a notice showing or scheduled. */
export function NoticeEnd({ id }: { readonly id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function end(): Promise<void> {
    setBusy(true);
    setNote(null);
    try {
      const answer = await endNoticeAction({ id });
      setNote(noteOf(answer, words.ended));
      if ((answer as { ok?: unknown }).ok === true) router.refresh();
    } catch {
      setNote(WORDS.control.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => void end()} data-testid="notice-end">
        {busy ? words.ending : words.end}
      </button>
      {note === null ? null : (
        <span role="status" data-testid="notice-end-note">
          {' '}
          {note}
        </span>
      )}
    </>
  );
}
