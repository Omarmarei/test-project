/**
 * "Lost your code?"'s pages (decision 16, RELAY step 87e2), the parts with no React in them: the
 * link's token shape and how long a link works, shared with the server (`server/lost-code.ts`
 * re-exports both), and what the new-code page shows. Runs in the browser, so it imports nothing
 * from the server.
 */
import type { WebProduct } from '@lablo/protocol';

/**
 * How long a lost-code link is good after its mail: as long as the window an address's mails are
 * counted in (`BUYER_MAIL_LIMITS.lostMail`), so while an ask mails nothing more, the newest mail's
 * link still works (step 98c1).
 */
export const LOST_LINK_HOURS = 24;
/** A lost-code link's token: 32 random bytes in base64url. */
export const LOST_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Whether `token` has a lost-code link's shape: only such a token reaches a URL. */
export function lostTokenFits(token: string | null): token is string {
  return token !== null && LOST_TOKEN.test(token);
}

/**
 * What the new-code page shows: its button, the press on its way, the new code, or why there is
 * none: a TV used the code or the link was used (`used`), the order was refunded, the link isn't a
 * live one (`dead`), too many presses (`limited`), or no usable answer.
 */
export type LostNewView = 'ready' | 'pressing' | 'code' | 'used' | 'refunded' | 'dead' | 'limited' | 'unavailable';

/** The server's answer to the press: the new code and its product on 200, else the view it leads to. */
export type LostNewResult =
  | { readonly view: 'code'; readonly code: string; readonly product: WebProduct }
  | { readonly view: Exclude<LostNewView, 'ready' | 'pressing' | 'code'> };

/** The new-code page's first view: its button, or at once "expired" for a token of the wrong shape (no request). */
export function firstLostNewView(token: string | null): LostNewView {
  return lostTokenFits(token) ? 'ready' : 'dead';
}

/** Whether the new-code page shows its button: before an answer, and again after one that asks to try later. */
export function lostPressShown(view: LostNewView): boolean {
  return view === 'ready' || view === 'pressing' || view === 'limited' || view === 'unavailable';
}
