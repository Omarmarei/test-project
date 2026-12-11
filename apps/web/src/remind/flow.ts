/**
 * The buyer mails' pages (decision 16, RELAY step 87), the parts with no React in them: the stop
 * token's shape, shared with the server (`server/mail-token.ts`), and the stop page's first view
 * (step 87a2). (A household's reminder form and its confirmation page, step 87f2, went with decision
 * 20's Q6, step 90b4.) Runs in the browser, so it imports nothing from the server.
 */
import type { PressView } from '../subscribe/flow';

/** A buyer's stop token: its `BuyerMail` row's id (`b` and 32 hex), a dot, and its HMAC in base64url. */
export const BUYER_STOP_TOKEN = /^(b[0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;

/** Whether `token` has a buyer stop token's shape: only such a token reaches a URL. */
export function buyerStopFits(token: string | null): token is string {
  return token !== null && BUYER_STOP_TOKEN.test(token);
}

/** The stop page's first view: its button, or at once "isn't valid" for a token of the wrong shape (no request). */
export function firstStopView(token: string | null): PressView {
  return buyerStopFits(token) ? 'ready' : 'dead';
}
