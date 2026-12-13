import type { WatchFlag } from '@lablo/web/admin';
import { BATCH_BURST_HOURS, WATCH_DAYS, WATCH_KINDS, WATCH_SUBJECTS, WATCH_THRESHOLDS } from '@lablo/web/admin';
import type { ReactNode } from 'react';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { watchView } from '../../server/watch';
import { DeskTable, Mono, yesNo } from '../../ui/DeskParts';
import { DeskWrite } from '../../ui/DeskWrite';
import { when } from '../../ui/format';
import { WatchClose } from '../../ui/WatchClose';
import { WORDS } from '../../ui/words';

const words = WORDS.watch;

/** The flag's subject, linked to its desk page (a code has none: its holders are listed instead). */
function subjectCell(flag: WatchFlag): ReactNode {
  const subject = WATCH_SUBJECTS[flag.kind];
  if (subject === 'code') return <Mono>{flag.subject}</Mono>;
  return (
    <a className="admin-mono" href={`/${subject}/${flag.subject}`}>
      {flag.subject}
    </a>
  );
}

/** Block the TV or freeze the household (unless it is already), or a code's holders; then Close. */
function actCell(flag: WatchFlag, testId: string): ReactNode {
  const subject = WATCH_SUBJECTS[flag.kind];
  let act: ReactNode = null;
  if (subject === 'household' && flag.stopped !== true) act = <DeskWrite write="freeze" target={{ householdId: flag.subject }} label={WORDS.deskWrite.freeze} testId={`${testId}-freeze`} />;
  if (subject === 'tv' && flag.stopped !== true) act = <DeskWrite write="block" target={{ tvIdHash: flag.subject }} label={WORDS.deskWrite.block} testId={`${testId}-block`} />;
  if (subject === 'batch' && flag.stopped !== true) act = <DeskWrite write="batchClose" target={{ batchId: flag.subject }} label={WORDS.batch.close} testId={`${testId}-close-batch`} />;
  if (subject === 'code') {
    act =
      flag.holders.length === 0 ? (
        <p>{words.noHolders}</p>
      ) : (
        <p data-testid={`${testId}-holders`}>
          {words.holders}{' '}
          {flag.holders.map((holder) => (
            <a key={`${holder.kind} ${holder.id}`} className="admin-mono" href={`/${holder.kind}/${holder.id}`}>
              {holder.id}{' '}
            </a>
          ))}
        </p>
      );
  }
  return (
    <>
      {act}
      <WatchClose kind={flag.kind} subject={flag.subject} evidence={flag.evidence} testId={`${testId}-close`} />
    </>
  );
}

/**
 * The abuse watch (RELAY step 94c5; docs/design/admin-panel.md "Abuse watch"): each flag with its
 * evidence, Block or Freeze, and Close. The thresholds are shown first; a closed flag stays off
 * the page until its number grows.
 */
export default async function WatchPage() {
  await requirePageSession();
  const view = await watchView(panelDeps().db, panelMainDb(), Date.now());
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>

      <h2>{words.thresholdsHeading}</h2>
      <DeskTable
        testId="watch-thresholds"
        columns={words.thresholdColumns}
        rows={WATCH_KINDS.map((kind) => [words.kinds[kind].rule(kind === 'batch-burst' ? BATCH_BURST_HOURS : WATCH_DAYS), String(WATCH_THRESHOLDS[kind])])}
      />
      {view.closed === 0 ? null : <p data-testid="watch-closed">{words.closed(view.closed)}</p>}

      {WATCH_KINDS.map((kind) => {
        const flags = view.open.filter((flag) => flag.kind === kind);
        return (
          <section key={kind} data-testid={`watch-${kind}`}>
            <h2>{words.kinds[kind].title}</h2>
            {flags.length === 0 ? (
              <p>{words.none}</p>
            ) : (
              <DeskTable
                testId={`watch-${kind}-flags`}
                columns={words.columns}
                rows={flags.map((flag, i) => [subjectCell(flag), String(flag.evidence), when(flag.latestAt), flag.stopped === null ? WORDS.desk.dash : yesNo(flag.stopped), actCell(flag, `watch-${kind}-${i}`)])}
              />
            )}
          </section>
        );
      })}
    </main>
  );
}
