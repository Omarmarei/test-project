import { requirePageSession } from '../../server/guarded';
import { DeskTable } from '../../ui/DeskParts';
import { CONSOLE_LINKS } from '../../ui/links';
import { WORDS } from '../../ui/words';

const words = WORDS.links;

/**
 * The links hub (RELAY step 94h4; docs/design/admin-panel.md §12): each service's console, at its
 * public sign-in address (`ui/links.ts`). The panel's `Referrer-Policy: no-referrer` keeps its
 * address out of the request a link makes.
 */
export default async function LinksPage() {
  await requirePageSession();
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <DeskTable
        testId="links"
        columns={words.columns}
        rows={CONSOLE_LINKS.map((link) => [
          <a key="link" href={link.url} target="_blank" rel="noopener noreferrer">
            {link.name}
          </a>,
          link.what,
        ])}
      />
    </main>
  );
}
