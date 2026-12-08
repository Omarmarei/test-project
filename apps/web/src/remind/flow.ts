/**
 * The buyer mails' pages (decision 16, RELAY step 87), the parts with no React in them: the stop
 * token's shape, shared with the server (`server/mail-token.ts`). Runs in the browser, so it
 * imports nothing from the server. The stop page comes with step 87a2.
 */

/** A buyer's stop token: its `BuyerMail` row's id (`b` and 32 hex), a dot, and its HMAC in base64url. */
export const BUYER_STOP_TOKEN = /^(b[0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;
