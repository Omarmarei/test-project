import { requirePageSession } from '../../server/guarded';
import { EmailRequest } from '../../ui/EmailRequest';
import { WORDS } from '../../ui/words';

/**
 * Data requests about an email address (RELAY step 94b4): what is held about it, as a page and a
 * JSON file, and forgetting it. The address is typed into the page, never put in its URL.
 */
export default async function EmailPage() {
  await requirePageSession();
  return (
    <main className="admin-main">
      <p>
        <a href="/">{WORDS.security.back}</a>
      </p>
      <h1>{WORDS.email.heading}</h1>
      <EmailRequest />
    </main>
  );
}
