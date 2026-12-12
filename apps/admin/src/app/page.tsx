import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { panelDeps } from '../server/live';
import { SESSION_COOKIE } from '../server/session';
import { signedIn } from '../server/sign-in';
import { WORDS } from '../ui/words';

/** The panel's home (RELAY steps 94a1, 94a3): signed in, who Access let in and how; without a session, /login. 94b adds the desk. */
export default async function Home() {
  const session = await signedIn(panelDeps(), (await cookies()).get(SESSION_COOKIE)?.value);
  if (session === null) redirect('/login');
  const email = (await headers()).get('x-admin-email') ?? '';
  return (
    <main className="admin-main">
      <h1>{WORDS.heading}</h1>
      <p data-testid="access-email">{WORDS.accessAs(email)}</p>
      <p data-testid="signed-in">{WORDS.signedInBy(session.factor)}</p>
      <p>{WORDS.notYet}</p>
    </main>
  );
}
