/**
 * The panel's alerts to Omar's phone (RELAY step 94a3; docs/design/admin-panel.md "Hardening"):
 * apps/web's ntfy push (`alertFrom`, through the `@lablo/web/admin` entry), so the panel itself
 * makes no outbound request. A push that fails, or no topic (off Vercel only: `readAdminEnv`
 * requires one there), never stops a sign-in: the line goes to the server's log instead, with the
 * failure's code and never the topic.
 */
import { alertFrom } from '@lablo/web/admin';

type Env = Readonly<Record<string, string | undefined>>;

/** A push that never rejects. Tests hand in `send`; the panel leaves it out, so apps/web's file makes the request. */
export function adminAlert(env: Env, log: (line: string) => void, send?: Parameters<typeof alertFrom>[1]): (text: string) => Promise<void> {
  const push = send === undefined ? alertFrom(env) : alertFrom(env, send);
  return async (text) => {
    if (typeof push === 'string') {
      log(`admin alert not sent (${push}): ${text}`);
      return;
    }
    try {
      await push.push(text);
    } catch (error) {
      log(`admin alert failed (${error instanceof Error ? error.message : 'unknown'}): ${text}`);
    }
  };
}
