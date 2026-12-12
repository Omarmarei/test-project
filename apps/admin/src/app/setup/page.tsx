import { SetupForm } from '../../ui/SetupForm';
import { WORDS } from '../../ui/words';

/**
 * /setup (RELAY step 94a3): the first passkey, authenticator app and recovery codes, with the
 * one-time token `pnpm admin:setup` prints. Open whether or not a session is live: the token is
 * the key, and only Omar's PC can write one.
 */
export default function Setup() {
  return (
    <main className="admin-main">
      <h1>{WORDS.setup.heading}</h1>
      <SetupForm />
    </main>
  );
}
