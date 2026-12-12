import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { panelDeps } from '../../server/live';
import { SESSION_COOKIE } from '../../server/session';
import { signedIn } from '../../server/sign-in';
import { LoginForm } from '../../ui/LoginForm';
import { WORDS } from '../../ui/words';

/** /login (RELAY step 94a3): a passkey, or a TOTP or recovery code. Signed in already, it goes home. */
export default async function Login() {
  const session = await signedIn(panelDeps(), (await cookies()).get(SESSION_COOKIE)?.value);
  if (session !== null) redirect('/');
  return (
    <main className="admin-main">
      <h1>{WORDS.login.heading}</h1>
      <LoginForm />
    </main>
  );
}
