import { panelOnVercel } from '../../server/control';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { takedownView } from '../../server/takedowns';
import { DeskTable, Mono } from '../../ui/DeskParts';
import { when } from '../../ui/format';
import { TakedownForm } from '../../ui/TakedownForm';
import { WORDS } from '../../ui/words';

const words = WORDS.takedowns;

/**
 * The takedown register (RELAY step 94g4; docs/design/admin-panel.md §9): every notice recorded,
 * newest first, with where its rule is now (live, in the draft only, or gone), and the form that
 * records one.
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
              row.receivedOn,
              <Mono key="host">{row.host}</Mono>,
              row.requester,
              row.reference,
              words.actions[row.action] ?? row.action,
              words.rule(row.action, row.ruleId),
              row.state === null ? '—' : (words.states[row.state] ?? row.state),
              when(row.createdAt),
            ])}
          />
        </>
      )}
      <TakedownForm />
    </main>
  );
}
