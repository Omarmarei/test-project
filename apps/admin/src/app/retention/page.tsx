import type { RetentionLine } from '@lablo/web/admin';
import { retentionFacts } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { when } from '../../ui/format';
import { WORDS } from '../../ui/words';

const words = WORDS.retention;
const age = (ms: number | null): string => (ms === null ? words.none : words.duration(ms));

/**
 * One rule's row, red (the alert colour, `admin-warning`) when rows are past its limit by more than
 * the slack; never for a rule the daily job only counts (legal task 12), whose last run says what it
 * would have deleted.
 */
function Rule({ line }: { readonly line: RetentionLine }) {
  const red = line.past > 0 && !line.counting;
  return (
    <tr className={red ? 'admin-warning' : undefined} data-testid={`retention-${line.id}`} data-red={red ? 'yes' : 'no'}>
      <td>{words.rules[line.id] ?? line.id}</td>
      <td>{words.duration(line.limitMs)}</td>
      <td>{line.where}</td>
      <td>{line.rows}</td>
      <td>{age(line.oldestMs)}</td>
      <td data-testid={`retention-${line.id}-past`}>{line.past}</td>
      <td data-testid={`retention-${line.id}-went`}>{line.counting ? (line.would === null ? words.none : words.wouldDelete(line.would)) : line.went === null ? words.none : line.went}</td>
      <td>{line.counting ? words.counting : words.swept(line.route)}</td>
    </tr>
  );
}

/**
 * The retention proof (RELAY step 94f5; docs/design/admin-panel.md "Retention"): each time limit the
 * privacy text promises, its rows, the oldest one's age and the rows past it, read now, with the date
 * printed. A page only reads.
 */
export default async function RetentionPage() {
  await requirePageSession();
  const now = Date.now();
  const facts = await retentionFacts(panelMainDb(), now);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p data-testid="retention-at">{words.asOf(when(new Date(facts.at)))}</p>
      <p>{words.help(Math.round(facts.slackMs / 3_600_000))}</p>
      <p data-testid="retention-run">{facts.run === null ? words.runNever : words.run(when(new Date(facts.run.startedAt)), facts.run.ok)}</p>
      <div className="admin-scroll">
        <table className="admin-table" data-testid="retention-rules">
          <thead>
            <tr>
              {words.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {facts.lines.map((line) => (
              <Rule key={line.id} line={line} />
            ))}
          </tbody>
        </table>
      </div>
      <h2>{words.notesHeading}</h2>
      <ul data-testid="retention-notes">
        <li>{words.phoneFile}</li>
        <li data-testid="retention-lost-links">{words.lostLinks(Math.round(facts.lostLinks.limitMs / 3_600_000), facts.lostLinks.live, facts.lostLinks.dead)}</li>
        <li>{words.relay}</li>
        <li data-testid="retention-payment-starts-note">{words.paymentStarts(facts.paymentStarts.rows, age(facts.paymentStarts.oldestMs))}</li>
      </ul>
    </main>
  );
}
