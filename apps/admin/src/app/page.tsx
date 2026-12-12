import { headers } from 'next/headers';
import { WORDS } from '../ui/words';

/** The panel's home (RELAY step 94a1): for now, who Access let in. 94a3-94a4 put the sign-in in front. */
export default async function Home() {
  const email = (await headers()).get('x-admin-email') ?? '';
  return (
    <main className="admin-main">
      <h1>{WORDS.heading}</h1>
      <p data-testid="access-email">{WORDS.accessAs(email)}</p>
      <p>{WORDS.notYet}</p>
    </main>
  );
}
