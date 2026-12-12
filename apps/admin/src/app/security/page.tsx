import { factorList } from '../../server/factors';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { steppedUp } from '../../server/session';
import { SecurityForm } from '../../ui/SecurityForm';
import { WORDS } from '../../ui/words';

/** A date as Omar reads it on the page: the day and the minute, in UTC. */
function when(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/**
 * The security page (RELAY step 94a4): the factors enrolled (names and dates only), whether this
 * session is stepped up, the step-up itself, adding a passkey, and signing out here or everywhere.
 */
export default async function Security() {
  const session = await requirePageSession();
  const deps = panelDeps();
  const factors = await factorList(deps.db);
  return (
    <main className="admin-main">
      <h1>{WORDS.security.heading}</h1>
      <p>
        <a href="/">{WORDS.security.back}</a>
      </p>
      <h2>{WORDS.security.passkeysHeading}</h2>
      <ul data-testid="passkeys">
        {factors.passkeys.map((passkey) => (
          <li key={`${passkey.label}-${passkey.createdAt.getTime()}`}>
            {WORDS.security.factor(passkey.label, when(passkey.createdAt), passkey.lastUsedAt === null ? null : when(passkey.lastUsedAt), passkey.backedUp)}
          </li>
        ))}
      </ul>
      <h2>{WORDS.security.appsHeading}</h2>
      <ul data-testid="apps">
        {factors.apps.map((app) => (
          <li key={`${app.label}-${app.createdAt.getTime()}`}>
            {WORDS.security.factor(app.label, when(app.createdAt), app.lastUsedAt === null ? null : when(app.lastUsedAt), false)}
          </li>
        ))}
      </ul>
      <p data-testid="recovery-left">{WORDS.security.recoveryLeft(factors.recoveryLeft)}</p>
      <SecurityForm steppedUp={steppedUp(session, deps.now())} />
    </main>
  );
}
