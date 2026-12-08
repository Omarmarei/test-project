/**
 * Tokens and hashes keyed with the mail secret (`LABLO_MAIL_SECRET`, RELAY steps 83c and 87a1).
 *
 * A stop token is a row's id, a dot, and HMAC-SHA256(secret, `<purpose>:<id>`) in base64url, so
 * every mail can carry one without the table keeping it. Each purpose has its own label and its
 * own id shape (`s…` for 83c's subscribers, `b…` for a buyer's mails, a household's id and an end
 * for step 87f1's mail link): a token made for one never passes as another's, by its shape or by
 * its signature. 83c's tokens are byte for byte the
 * ones it sent before this module (a test pins one).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { MAIL_LINK_TOKEN } from '@lablo/protocol';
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
 * A household's mail link (step 87f1, `MAIL_LINK_TOKEN`): the signed id is `<householdId>.<end>`,
 * so the link ends without the table keeping it. Never a stop token's shape, nor one of theirs.
 */
export const BUYER_HOUSEHOLD: TokenPurpose = { label: 'buyer-household', shape: MAIL_LINK_TOKEN };

/** The mail link of household `householdId`, holding until `end` (ms since 1970, 13 digits). */
export function householdLink(householdId: string, end: number, secret: string): string {
  return signedId(BUYER_HOUSEHOLD, `${householdId}.${end}`, secret);
}

/** The household a mail link names, when it is signed and `now` is before its end; null otherwise. */
export function householdLinkOf(token: string, secret: string, now: number): string | null {
  const signed = signedIdOf(BUYER_HOUSEHOLD, token, secret);
  if (signed === null) return null;
  const dot = signed.indexOf('.');
  return now < Number(signed.slice(dot + 1)) ? signed.slice(0, dot) : null;
}

/**
 * What `BuyerReminder` keeps instead of an address (step 87d): the address keyed with the mail
 * secret, so the claim table never holds it and a list of addresses can't be matched against it.
 */
export function recipientHash(email: string, secret: string): string {
  return keyedHash('buyer-recipient', email, secret);
}
