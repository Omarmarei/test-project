import { DIAG_LOCALES } from '@lablo/protocol';
import { panelOnVercel } from '../../server/control';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import type { TakedownRow } from '../../server/takedowns';
import { RED_HOURS, takedownView } from '../../server/takedowns';
import { CopyText } from '../../ui/CopyText';
import { DeskTable, Mono } from '../../ui/DeskParts';
import { NOTICE_REPLIES, noticeReplyText } from '../../ui/notice-replies';
import { REPLY_DIRECTION } from '../../ui/reply-templates';
import { when } from '../../ui/format';
import { TakedownEventForm, TakedownForm } from '../../ui/TakedownForm';
import { WORDS } from '../../ui/words';

const words = WORDS.takedowns;

/** The clock's cell: the hours left of 48 for a pending notice (red at 24 or fewer), when it was decided, or the lift's day after an objection. */
function Clock({ row }: { readonly row: TakedownRow }) {
  if (row.now.receivedAt === null) return <span data-testid="takedown-clock">{words.beforeHours}</span>;
  if (row.hoursLeft !== null) {
    const red = row.hoursLeft <= RED_HOURS;
    return (
      <span className={red ? 'admin-warning' : undefined} data-testid="takedown-clock" data-red={red ? 'yes' : 'no'}>
        {words.hoursLeft(row.hoursLeft)}
      </span>
    );
  }
  const decided = row.now.decidedAt === null ? null : Math.max(0, Math.floor((row.now.decidedAt.getTime() - row.now.receivedAt.getTime()) / 3_600_000));
  return (
    <span data-testid="takedown-clock">
      {decided === null ? '—' : words.decidedAfter(decided)}
      {row.liftOn === null ? null : ` · ${words.liftOn(row.liftOn)}`}
    </span>
  );
}

/** What the notice is about: its host, or the code or the seller it names (with the host, when it names one too). */
function About({ row }: { readonly row: TakedownRow }) {
  return (
    <span>
      {row.about === 'host' ? null : `${words.about[row.about]}: ${row.named ?? ''} `}
      {row.host === null ? null : <Mono>{row.host}</Mono>}
      {row.known ? ` (${words.known})` : null}
    </span>
  );
}

/**
 * The six ready answers (legal Task 13: `noticeReplyText`), one closed `<details>` per language, each
 * answer to copy: the register's reference and the day it came are filled in; the desk writes the rest.
 */
function Replies({ row }: { readonly row: TakedownRow }) {
  const facts = { ref: row.reference, date: row.receivedOn };
  return (
    <div data-testid="takedown-replies">
      <p>{words.repliesHelp}</p>
      {DIAG_LOCALES.map((lang) => (
        <details key={lang} data-testid={`takedown-replies-${lang}`}>
          <summary>{words.repliesSummary(WORDS.report.language[lang])}</summary>
          {NOTICE_REPLIES.map((kind) => (
            <section key={kind}>
              <h4>{words.replies[kind]}</h4>
              <CopyText text={noticeReplyText(lang, kind, kind === 'first' ? facts : { ref: row.reference })} lang={lang} dir={REPLY_DIRECTION[lang]} testId={`takedown-reply-${lang}-${kind}`} />
            </section>
          ))}
        </details>
      ))}
    </div>
  );
}

/**
 * The takedown register (RELAY step 94g4; docs/design/admin-panel.md §9; legal Task 13): every notice
 * recorded, newest first, with where its rule is now (live, in the draft only, or gone), its clock
 * and its events; under each the form for what happens next, and at the end the form that records a
 * notice.
 */
export default async function TakedownsPage() {
  await requirePageSession();
  const { rows, total } = await takedownView(panelDeps().db, panelMainDb(), panelOnVercel());
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a> · <a href="/control">{words.toControl}</a>
      </p>
      <p>{words.help}</p>
      {rows.length === 0 ? (
        <p data-testid="takedowns-none">{words.none}</p>
      ) : (
        <>
          <p data-testid="takedowns-count">{words.count(rows.length, total)}</p>
          <DeskTable
            testId="takedowns"
            columns={words.columns}
            rows={rows.map((row) => [
              row.now.receivedAt === null ? row.receivedOn : when(row.now.receivedAt),
              <About key="about" row={row} />,
              words.sources[row.source],
              row.requester,
              row.reference,
              words.actions[row.action] ?? row.action,
              words.rule(row.action, row.ruleId),
              row.state === null ? '—' : (words.states[row.state] ?? row.state),
              <Clock key="clock" row={row} />,
              <span key="events" data-testid="takedown-events">
                {row.events.map((event) => words.event(event.kind, when(event.at), event.by, event.reason)).join(' · ') || words.beforeHours}
              </span>,
            ])}
          />
          {rows.map((row) => (
            <section key={row.id} data-testid="takedown-next">
              <h3>{words.nextHeading(row.receivedOn, row.host ?? row.named ?? '')}</h3>
              {row.facts === null ? null : <p>{words.facts(row.facts)}</p>}
              {row.about === 'code' && row.named !== null ? (
                <p data-testid="takedown-freeze">
                  {words.freezeOffer} <a href={`/household/${row.named}`}>{words.freezeLink}</a>
                </p>
              ) : null}
              {row.known && (row.action === 'blocklist' || row.action === 'kill') ? <p data-testid="takedown-no-lift">{words.noLift}</p> : null}
              {row.allowed.length === 0 ? null : <TakedownEventForm takedownId={row.id} allowed={row.allowed} />}
              <Replies row={row} />
            </section>
          ))}
        </>
      )}
      <TakedownForm />
    </main>
  );
}
