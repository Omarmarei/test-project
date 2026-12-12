import { redirect } from 'next/navigation';
import { pageSession } from '../../server/guarded';
import { LoginForm } from '../../ui/LoginForm';
import { WORDS } from '../../ui/words';

/** /login (RELAY steps 94a3, 94a4): a passkey, or a TOTP or recovery code. Signed in already, it goes home. */
export default async function Login() {
  if ((await pageSession()) !== null) redirect('/');
  return (
    <main className="admin-main">
      <h1>{WORDS.login.heading}</h1>
      <LoginForm />
    </main>
  );
}
