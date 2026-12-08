/**
 * A buyer's mails (decision 16, RELAY step 87): the code mail, the reminders and "Lost your
 * code?" come in later steps; every one of them carries the stop link this module answers.
 *
 * - `POST /v1/buyer/stop?t=<token>` (step 87a2): the stop page's button (`/remind/stop`), and the
 *   one-click POST of RFC 8058 (`List-Unsubscribe-Post`), whose body is ignored. The token is a
 *   `BuyerMail` row's id signed with the mail secret (`BUYER_STOP`, `mail-token.ts`). The press
 *   deletes **every** row with that row's address (each purchase's and a household's) and the
 *   reminders claimed for it (`BuyerReminder`, by the address's keyed hash), so nothing about any
 *   purchase is mailed to it again, and "Lost your code?" ends for it. 404 for a token that isn't
 *   signed, and for one whose row is gone: its address can't be known any more, so the page says
 *   to use the latest mail (whose row stands) or to write to support.
 *
 * Same origin only (no CORS header), `cache-control: no-store`, and a limit per caller address.
 * Until step 34 picks a mail provider, `mailSetup()` throws on Vercel and every route here
 * answers 503.
 */
import type { PrismaClient } from '../generated/prisma/client';
import { db } from './db';
import { errorKind } from './health';
import { apiError, clientIp, json } from './http';
import type { MailSetup } from './mail';
import { mailSetup } from './mail';
import { BUYER_STOP, recipientHash, signedId, signedIdOf } from './mail-token';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

export const BUYER_MAIL_LIMITS: Readonly<Record<'stop', { readonly scope: string; readonly rule: RateRule }>> = {
  /** Stop presses per caller address, as the email updates' presses. */
  stop: { scope: 'buyer-stop', rule: { limit: 30, windowMs: 3_600_000 } },
};

export interface BuyerMailDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly mail: MailSetup;
}

/** The stop token of a `BuyerMail` row: `<id>.<HMAC-SHA256(secret, "buyer-stop:" + id)>`. */
export function buyerStopToken(id: string, secret: string): string {
  return signedId(BUYER_STOP, id, secret);
}

/** The row id a stop token names, when its shape and signature are right; null otherwise. */
export function buyerStopTokenId(token: string, secret: string): string | null {
  return signedIdOf(BUYER_STOP, token, secret);
}

/**
 * Deletes every `BuyerMail` row with `email` and the reminders claimed for it: the stop link, and
 * support's `forget-email` (step 87e1). How many rows went.
 */
export async function forgetBuyerEmail(client: Pick<PrismaClient, 'buyerMail' | 'buyerReminder'>, email: string, secret: string): Promise<number> {
  await client.buyerReminder.deleteMany({ where: { recipientHash: recipientHash(email, secret) } });
  return (await client.buyerMail.deleteMany({ where: { email } })).count;
}

/** The first `t` of a request's query, or an empty string. */
const tokenOf = (request: Request): string => new URL(request.url).searchParams.get('t') ?? '';

/** `POST /v1/buyer/stop?t=`: `{ status: 'stopped' }`; 404 for a token that isn't signed or whose row is gone. */
export async function postBuyerStop(deps: BuyerMailDeps, request: Request): Promise<Response> {
  const { stop } = BUYER_MAIL_LIMITS;
  const decision = await deps.limiter.limit(rateKey(stop.scope, clientIp(request.headers), deps.rateSecret), stop.rule);
  if (!decision.ok) return apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
  const id = buyerStopTokenId(tokenOf(request), deps.mail.secret);
  if (id === null) return apiError(404, 'not_found');
  const stopped = await deps.db().$transaction(async (tx) => {
    const row = await tx.buyerMail.findUnique({ where: { id }, select: { email: true } });
    if (row === null) return false;
    await forgetBuyerEmail(tx, row.email, deps.mail.secret);
    return true;
  });
  return stopped ? json({ status: 'stopped' }, 200) : apiError(404, 'not_found');
}

/** The process's dependencies: the database when asked, the services and the mail setup. */
export function buyerMailDeps(): BuyerMailDeps {
  const { limiter, rateSecret } = services();
  return { db, limiter, rateSecret, mail: mailSetup() };
}

/**
 * Runs a route's operation: 503 when the database, a service or the mail setup is missing or
 * fails (on Vercel until step 34 adds a provider). Only the error's kind reaches the log: never
 * an address or a token.
 */
export async function buyerMailRoute(name: string, operation: (deps: BuyerMailDeps) => Promise<Response>, deps: () => BuyerMailDeps = buyerMailDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    console.error(`buyer mail: ${name} failed (${errorKind(error)})`);
    return apiError(503, 'unavailable');
  }
}
