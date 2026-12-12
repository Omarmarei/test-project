'use client';
/**
 * The desk's search box on `/` (RELAY step 94b1; docs/design/admin-panel.md "### 2. Find and
 * support desk"). A query never goes in a URL, where the browser's history and Vercel's logs would
 * keep it: the input has no `name` (a submit before hydration sends nothing), and the client handler
 * calls the search action with the query in the request's body.
 *
 * A Lablo code never leaves the browser: one typed here (`readBackupCode`) is turned into its
 * household's key and id here (`deriveHouseholdKey`, `householdKeys`), and only `{ householdId }`
 * is sent.
 */
import { deriveHouseholdKey, householdKeys, readBackupCode } from '@lablo/crypto';
import type { DeskHit } from '@lablo/web/admin';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { deskSearchAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import { whenIso } from './format';
import { WORDS } from './words';

const PAGE_PATH = { household: '/household/', tv: '/tv/', order: '/order/' } as const;

export function DeskSearch() {
  const [hits, setHits] = useState<readonly DeskHit[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = input.current?.value ?? '';
    void (async () => {
      setBusy(true);
      setHits(null);
      setNote(null);
      try {
        const code = readBackupCode(typed);
        let answer;
        if (code === null) {
          answer = await deskSearchAction({ text: typed });
        } else {
          setNote(WORDS.desk.deriving);
          const { householdId } = householdKeys(await deriveHouseholdKey(code));
          answer = await deskSearchAction({ householdId });
        }
        if (isRefused(answer)) {
          if (answer.refused === 'session') window.location.assign('/login');
          else setNote(WORDS.failed);
          return;
        }
        if (!answer.ok) {
          setNote(WORDS.desk.refused[answer.reason]);
          return;
        }
        setHits(answer.hits);
        setNote(answer.hits.length === 0 ? WORDS.desk.none : WORDS.desk.found(answer.hits.length));
      } catch {
        setNote(WORDS.failed);
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <div className="admin-desk">
      <h2>{WORDS.desk.heading}</h2>
      <p>{WORDS.desk.help}</p>
      <form onSubmit={search} data-testid="desk-form">
        <label className="admin-field">
          <span>{WORDS.desk.label}</span>
          <input ref={input} type="search" autoComplete="off" spellCheck={false} maxLength={300} data-testid="desk-query" />
        </label>
        <button className="admin-button" type="submit" disabled={busy} data-testid="desk-search">
          {WORDS.desk.search}
        </button>
      </form>
      {note === null ? null : (
        <p className="admin-status" role="status" data-testid="desk-note">
          {note}
        </p>
      )}
      {hits === null || hits.length === 0 ? null : (
        <ul className="admin-hits" data-testid="desk-hits">
          {hits.map((hit) => (
            <li key={`${hit.match} ${hit.page ?? ''} ${hit.key} ${hit.at}`} data-testid="desk-hit" data-match={hit.match}>
              <strong>{WORDS.desk.match[hit.match]}</strong>
              {` · ${whenIso(hit.at)}`}
              {hit.facts.length === 0 ? null : ` · ${hit.facts.join(' · ')}`}
              {' · '}
              {hit.page === null ? (
                <span>{hit.match === 'support-report' ? hit.key : WORDS.desk.noPage}</span>
              ) : (
                <a href={`${PAGE_PATH[hit.page]}${hit.key}`} data-testid="desk-open">
                  {WORDS.desk.open}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
