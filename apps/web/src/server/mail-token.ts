/**
 * Tokens and hashes keyed with the mail secret (`LABLO_MAIL_SECRET`, RELAY steps 83c and 87a1).
 *
 * A stop token is a row's id, a dot, and HMAC-SHA256(secret, `<purpose>:<id>`) in base64url, so
 * every mail can carry one without the table keeping it. Each purpose has its own label and its
 * own id shape (`s…` for 83c's subscribers, `b…` for a buyer's mails): a token made for one never
 * passes as another's, by its shape or by its signature. 83c's tokens are byte for byte the
 * ones it sent before this module (a test pins one).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { BUYER_STOP_TOKEN } from '../remind/flow';
import { STOP_TOKEN } from '../subscribe/flow';

/** What a signed id is for: the HMAC's label, and the token's shape (`(<id>)\.(<43 base64url>)`). */
export interface TokenPurpose {
  readonly label: string;
  readonly shape: RegExp;
}

/** 83c's unsubscribe link. */
export const SUBSCRIBER_STOP: TokenPurpose = { label: 'subscriber-stop', shape: STOP_TOKEN };
/** A buyer's stop link: every buyer mail has it (step 87a2). */
export const BUYER_STOP: TokenPurpose = { label: 'buyer-stop', shape: BUYER_STOP_TOKEN };

/** b64url(HMAC-SHA256(secret, `<label>:<value>`)). */
export function keyedHash(label: string, value: string, secret: string): string {
  return createHmac('sha256', secret).update(`${label}:${value}`, 'utf8').digest('base64url');
}

/** `<id>.<HMAC>` for `purpose`. A RangeError for an id of another shape: it could never be read back. */
export function signedId(purpose: TokenPurpose, id: string, secret: string): string {
  const token = `${id}.${keyedHash(purpose.label, id, secret)}`;
  if (!purpose.shape.test(token)) throw new RangeError(`not an id for ${purpose.label}`);
  return token;
}

/** The id a token of `purpose` names, when its shape and signature are right; null otherwise. */
export function signedIdOf(purpose: TokenPurpose, token: string, secret: string): string | null {
  const match = purpose.shape.exec(token);
  if (match === null) return null;
  const [, id = '', signature = ''] = match;
  const expected = Buffer.from(keyedHash(purpose.label, id, secret), 'utf8');
  const given = Buffer.from(signature, 'utf8');
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

/**
 * What `BuyerReminder` kept instead of an address (step 87d; the reminders went with Q6, step
 * 90b4, and the stop link still deletes a claim left for an address): the address keyed with the
 * mail secret, so the claim table never held it.
 */
export function recipientHash(email: string, secret: string): string {
  return keyedHash('buyer-recipient', email, secret);
}
