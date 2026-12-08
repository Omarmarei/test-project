/**
 * The buyer mails' pages (decision 16, RELAY step 87), the parts with no React in them: the stop
 * token's shape, shared with the server (`server/mail-token.ts`), and the stop page's first view
 * (step 87a2); a household's reminder form and its confirmation page (step 87f2). Runs in the
 * browser, so it imports nothing from the server.
 */
import { MAIL_LINK_TOKEN } from '@lablo/protocol';
import type { PressView, SignupNote } from '../subscribe/flow';
import { tokenFits } from '../subscribe/flow';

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

/** Whether `link` has a household's mail link's shape (`MAIL_LINK_TOKEN`, step 87f1): only such a link is posted. */
export function mailLinkFits(link: string | null): link is string {
  return link !== null && MAIL_LINK_TOKEN.test(link);
}

/**
 * The line under the reminders' form (`/remind`, and the box on `/buy?h=&m=`, step 87f2): the
 * sign-up's notes, and `dead` for a link that ended or isn't one (the TV shows a new QR).
 */
export type RemindNote = SignupNote | 'dead';

/** The answer to the reminders' ask, as the page reads it. */
export type RemindResult = Exclude<RemindNote, 'none' | 'sending'>;

/** The reminders' form's first note: none, or at once `dead` for a link of the wrong shape (no request). */
export function firstRemindNote(link: string | null): RemindNote {
  return mailLinkFits(link) ? 'none' : 'dead';
}

/** Whether the reminders' form is shown: until an address was sent, and never for a dead link. */
export function remindFormShown(note: RemindNote): boolean {
  return note !== 'sent' && note !== 'dead';
}

/** The confirmation page's first view (`/remind/confirm`): its button, or at once "isn't valid" for a token of the wrong shape (no request). */
export function firstConfirmView(token: string | null): PressView {
  return tokenFits('confirm', token) ? 'ready' : 'dead';
}
