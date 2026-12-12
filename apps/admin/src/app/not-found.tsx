import { WORDS } from '../ui/words';

/**
 * The panel's own "not found" page (RELAY step 94b4): an erased household's page answers it. Next's
 * default one carries an inline `<style>`, which the panel's CSP refuses. It shows nothing from the
 * database, so it needs no session of its own; the gate in front of every path still asks for Access.
 */
export default function NotFound() {
  return (
    <main className="admin-main">
      <h1>{WORDS.notFound.heading}</h1>
      <p data-testid="not-found">{WORDS.notFound.help}</p>
      <p>
        <a href="/">{WORDS.security.back}</a>
      </p>
    </main>
  );
}
