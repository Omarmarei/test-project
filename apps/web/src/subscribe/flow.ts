/**
 * The email updates' pages (RELAY step 83c2), the parts with no React in them: the two tokens'
 * shapes, shared with the server (`server/subscribe.ts`), and what the sign-up form and the two
 * link pages show. Runs in the browser, so it imports nothing from the server.
 */

/** A confirmation token: 32 random bytes in base64url (43 characters). */
export const CONFIRM_TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** An unsubscribe token: the row's id, a dot, and its HMAC in base64url. */
export const STOP_TOKEN = /^(s[0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;

/** The two links of a mail: `/subscribe/confirm` and `/subscribe/stop`, each with its own POST route. */
export type SubscribeAction = 'confirm' | 'stop';

export const SUBSCRIBE_ACTIONS: readonly SubscribeAction[] = ['confirm', 'stop'];

/** Whether `token` has the shape of `action`'s token: only such a token reaches a URL. */
export function tokenFits(action: SubscribeAction, token: string | null): token is string {
  return token !== null && (action === 'confirm' ? CONFIRM_TOKEN : STOP_TOKEN).test(token);
}

/** What the sign-up form says under its button: nothing yet, on its way, or the server's answer. */
export type SignupNote = 'none' | 'sending' | 'sent' | 'invalid' | 'limited' | 'unavailable';

/** The server's answer to a sign-up: 202, 400 or 413, 429, or anything else (503, no answer). */
export type SignupResult = Exclude<SignupNote, 'none' | 'sending'>;

/** What a link page shows: its button, the press on its way, or the server's answer. */
export type PressView = 'ready' | 'pressing' | 'done' | 'dead' | 'limited' | 'unavailable';

/** The server's answer to a press: done, a link that isn't a live one (404), 429, or anything else. */
export type PressResult = Exclude<PressView, 'ready' | 'pressing'>;

/** A link page's first view: its button, or at once "isn't valid" for a token of the wrong shape (no request). */
export function firstPressView(action: SubscribeAction, token: string | null): PressView {
  return tokenFits(action, token) ? 'ready' : 'dead';
}

/** Whether a link page shows its button: before an answer, and again after one that asks to try later. */
export function pressShown(view: PressView): boolean {
  return view !== 'done' && view !== 'dead';
}
