import { headers } from 'next/headers';
import { requirePageSession } from '../server/guarded';
import { WORDS } from '../ui/words';

/** The panel's home (RELAY steps 94a1, 94a3, 94a4): signed in, who Access let in and how; without a session, /login. 94b adds the desk. */
export default async function Home() {
  const session = await requirePageSession();
  const email = (await headers()).get('x-admin-email') ?? '';
  return (
    <main className="admin-main">
      <h1>{WORDS.heading}</h1>
      <p data-testid="access-email">{WORDS.accessAs(email)}</p>
      <p data-testid="signed-in">{WORDS.signedInBy(session.factor)}</p>
      <p>
        <a href="/security" data-testid="to-security">
          {WORDS.toSecurity}
        </a>
      </p>
      <p>{WORDS.notYet}</p>
    </main>
  );
}
