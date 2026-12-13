import { factorList } from '../../server/factors';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { sessionLines, signInHistory } from '../../server/security-log';
import { steppedUp } from '../../server/session';
import { DeskTable } from '../../ui/DeskParts';
import { SecurityForm } from '../../ui/SecurityForm';
import { when } from '../../ui/format';
import { WORDS } from '../../ui/words';

const words = WORDS.security;

/**
 * The security page (RELAY steps 94a4, 94h4): the factors enrolled (names and dates only), whether
 * this session is stepped up, the step-up itself, adding a passkey, signing out here or everywhere,
 * then the newest sessions and the sign-in history (`security-log.ts`), each session named by a
 * short tag of its hash.
 */
export default async function Security() {
  const session = await requirePageSession();
  const deps = panelDeps();
  const factors = await factorList(deps.db);
  const sessions = await sessionLines(deps.db, session.tokenHash, deps.now());
  const history = await signInHistory(deps.db);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{words.back}</a>
      </p>
      <h2>{words.passkeysHeading}</h2>
      <ul data-testid="passkeys">
        {factors.passkeys.map((passkey) => (
          <li key={`${passkey.label}-${passkey.createdAt.getTime()}`}>
            {words.factor(passkey.label, when(passkey.createdAt), passkey.lastUsedAt === null ? null : when(passkey.lastUsedAt), passkey.backedUp)}
          </li>
        ))}
      </ul>
      <h2>{words.appsHeading}</h2>
      <ul data-testid="apps">
        {factors.apps.map((app) => (
          <li key={`${app.label}-${app.createdAt.getTime()}`}>
            {words.factor(app.label, when(app.createdAt), app.lastUsedAt === null ? null : when(app.lastUsedAt), false)}
          </li>
        ))}
      </ul>
      <p data-testid="recovery-left">{words.recoveryLeft(factors.recoveryLeft)}</p>
      <SecurityForm steppedUp={steppedUp(session, deps.now())} />
      <h2>{words.sessionsHeading}</h2>
      <p>{words.sessionsHelp}</p>
      {sessions.length === 0 ? (
        <p data-testid="sessions-none">{words.sessionsNone}</p>
      ) : (
        <DeskTable
          testId="sessions"
          columns={words.sessionsColumns}
          rows={sessions.map((line) => [
            <code key="tag">{line.tag}</code>,
            words.factors[line.factor] ?? line.factor,
            when(line.createdAt),
            when(line.lastSeenAt),
            when(line.stepUpAt),
            line.current ? <strong key="now">{words.thisSession}</strong> : (words.sessionStates[line.state] ?? line.state),
          ])}
        />
      )}
      <h2>{words.historyHeading}</h2>
      <p>{words.historyHelp}</p>
      {history.length === 0 ? (
        <p data-testid="history-none">{words.historyNone}</p>
      ) : (
        <DeskTable
          testId="history"
          columns={words.historyColumns}
          rows={history.map((line) => [
            when(line.at),
            words.actions[line.action] ?? line.action,
            line.kind === null ? '' : (words.factors[line.kind] ?? line.kind),
            words.result(line.outcome, line.reason, line.label, line.ended),
            line.tag === null ? '' : <code key="tag">{line.tag}</code>,
          ])}
        />
      )}
    </main>
  );
}
