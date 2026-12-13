import { headers } from 'next/headers';
import { requirePageSession } from '../server/guarded';
import { DeskSearch } from '../ui/DeskSearch';
import { WORDS } from '../ui/words';

/** The panel's home (RELAY steps 94a1, 94a3, 94a4, 94b1, 94c5, 94d2): signed in, who Access let in and how, the desk's search and the abuse watch's link; without a session, /login. */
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
      <p>
        <a href="/email" data-testid="to-email">
          {WORDS.toEmail}
        </a>
      </p>
      <p>
        <a href="/watch" data-testid="to-watch">
          {WORDS.toWatch}
        </a>
      </p>
      <p>
        <a href="/batches" data-testid="to-batches">
          {WORDS.toBatches}
        </a>
      </p>
      <p>
        <a href="/prices" data-testid="to-prices">
          {WORDS.toPrices}
        </a>
      </p>
      <p>
        <a href="/portal" data-testid="to-portal">
          {WORDS.toPortal}
        </a>
      </p>
      <DeskSearch />
    </main>
  );
}
