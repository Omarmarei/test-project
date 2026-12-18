/**
 * The email opt-in (RELAY step 83c): Lablo's email updates, double opt-in, an unsubscribe link in
 * every mail.
 *
 * - `POST /v1/subscribe` `{ email, lang }` always answers 202, before the address is looked up
 *   (the work runs after the answer, `deps.later`, `after()` in the route: step 98e1), so neither
 *   the answer nor its time tells who is on the list. An unconfirmed address gets a confirmation mail with a new token, and its 48 hours start
 *   again; a confirmed one gets nothing new. Limits: per caller address (429), and per email
 *   address, so nobody can mail-bomb someone through us (past it: 202 and no mail).
 * - `POST /v1/subscribe/confirm?t=<token>`: the confirmation page's button (83c's page; mail
 *   scanners open links, so a link alone never confirms). 404 for a token that isn't a live one.
 * - `POST /v1/subscribe/stop?t=<token>`: the unsubscribe page's button, and the one-click POST of
 *   RFC 8058 (`List-Unsubscribe-Post`), whose body is ignored. It deletes the row, and keeps the
 *   proof of a confirmed one's yes (`ConsentProof`, legal task 12).
 *
 * **The table keeps the address alone** (`Subscriber`): no TV, household, order or caller address.
 * The confirmation token is kept as its SHA-256; the unsubscribe token is the row's id signed with
 * the mail secret (HMAC), so every later mail can carry one. The caller's address is used only for
 * the rate limit, through `rateKey`. Same origin only: our pages call these routes, so they send
 * no CORS header. Every answer has `cache-control: no-store`.
 */
import { createHash, randomBytes } from 'node:crypto';
import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import type { Company } from '@lablo/protocol/legal-common';
import type { PrismaClient } from '../generated/prisma/client';
import type { Lang } from '../phone/lang';
import { isLang } from '../phone/lang';
import { EMAIL_MAX, normalEmail } from '../subscribe/email';
import { CONFIRM_TOKEN, STOP_TOKEN } from '../subscribe/flow';
import { companyLine, saleCompany } from './company';
import { db } from './db';
import { errorKind } from './health';
import type { BodySchema } from './http';
import { apiError, callerKey, json, otherSiteRefused, readBody } from './http';
import type { Mail, MailSetup } from './mail';
import { mailSetup } from './mail';
import { keyedHash, signedId, signedIdOf, SUBSCRIBER_STOP } from './mail-token';
import { CONSENT_PROOF_LABEL } from './record-ends';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

/** How long an unconfirmed address is kept after its latest confirmation mail: the privacy text's 48 hours. */
export const SUBSCRIBE_CONFIRM_MS = EMAIL_CONFIRM_HOURS * 3_600_000;
/** How many expired unconfirmed rows one post may sweep. */
export const SUBSCRIBE_SWEEP_MAX = 1000;
/** A body is an address and a language. */
export const SUBSCRIBE_BODY_MAX_BYTES = 1024;
// What an address is lives with the pages since step 87b2 (the buy page checks one before ordering).
export { EMAIL_MAX, normalEmail };

/**
 * The sign-ups of any 24 hours, whoever asks (step 98d1): the rest of the mail provider's day
 * (`MAIL_DAY_CAP`) is for the mails of buyers.
 */
export const SUBSCRIBE_DAY_MAX = 40;

export const SUBSCRIBE_LIMITS: Readonly<Record<'post' | 'all' | 'mail' | 'token', { readonly scope: string; readonly rule: RateRule }>> = {
  /** Sign-ups per caller address. */
  post: { scope: 'subscribe', rule: { limit: 10, windowMs: 86_400_000 } },
  /** Sign-ups of all callers: one key. Without the shared limiter no sign-up is taken (503). */
  all: { scope: 'subscribe-all', rule: { limit: SUBSCRIBE_DAY_MAX, windowMs: 86_400_000, counted: 'shared' } },
  /** Confirmation mails per email address. */
  mail: { scope: 'subscribe-mail', rule: { limit: 3, windowMs: 86_400_000 } },
  /** Confirm and stop presses per caller address. */
  token: { scope: 'subscribe-token', rule: { limit: 30, windowMs: 3_600_000 } },
};

export interface SubscribeRequest {
  readonly email: string;
  readonly lang: Lang;
}

export const subscribeRequestSchema: BodySchema<SubscribeRequest> = {
  safeParse(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return { success: false };
    const { email, lang } = value as Record<string, unknown>;
    const address = typeof email === 'string' ? normalEmail(email) : null;
    if (address === null || !isLang(lang)) return { success: false };
    return { success: true, data: { email: address, lang } };
  },
};

const b64url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');

// The tokens' shapes are the pages' too (step 83c2), so they live where the browser can import them.
export { CONFIRM_TOKEN, STOP_TOKEN };

/** b64url(SHA-256) of a confirmation token: what the row keeps. */
export function confirmTokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('base64url');
}

/** `s` and 32 lowercase hex characters, from 16 random bytes. */
export function newSubscriberId(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new RangeError('a subscriber id takes 16 random bytes');
  return `s${Buffer.from(bytes).toString('hex')}`;
}

/** The unsubscribe token of a row: `<id>.<HMAC-SHA256(secret, "subscriber-stop:" + id)>` (`mail-token.ts`, step 87a1). */
export function stopToken(id: string, secret: string): string {
  return signedId(SUBSCRIBER_STOP, id, secret);
}

/** The row id an unsubscribe token names, when its signature is right; null otherwise. */
export function stopTokenId(token: string, secret: string): string | null {
  return signedIdOf(SUBSCRIBER_STOP, token, secret);
}

interface MailWords {
  readonly subject: string;
  readonly hello: string;
  readonly ask: string;
  readonly notYou: string;
  readonly stop: string;
  readonly sign: string;
}

/** French's no-break space before a colon. */
const NB = String.fromCharCode(0xa0);

/** The confirmation mail's words, plain text, per language. */
export const CONFIRM_MAIL_WORDS: Readonly<Record<Lang, MailWords>> = {
  en: {
    subject: 'Confirm your Lablo email updates',
    hello: 'Hello,',
    ask: 'Someone, probably you, asked for Lablo’s email updates at this address. To start them, open this link and confirm:',
    notYou: 'If it wasn’t you, do nothing: this address is deleted in 48 hours.',
    stop: 'To stop at any time, open this link:',
    sign: 'Lablo',
  },
  ar: {
    subject: 'أكّد اشتراكك في رسائل لابلو',
    hello: 'مرحبًا،',
    ask: 'طلب أحدٌ، على الأرجح أنت، رسائل لابلو على هذا العنوان. لبدئها، افتح هذا الرابط وأكّد:',
    notYou: 'إن لم تكن أنت، فلا تفعل شيئًا: يُحذف هذا العنوان خلال 48 ساعة.',
    stop: 'للإيقاف في أي وقت، افتح هذا الرابط:',
    sign: 'لابلو',
  },
  // French and Spanish (RELAY step 84e2): drafts for the native reviewer, with the site's catalogs.
  fr: {
    subject: 'Confirmez votre abonnement aux nouvelles de Lablo',
    hello: 'Bonjour,',
    ask: `Quelqu’un, probablement vous, a demandé à recevoir les nouvelles de Lablo par courriel à cette adresse. Pour commencer, ouvrez ce lien et confirmez${NB}:`,
    notYou: `Si ce n’était pas vous, ne faites rien${NB}: cette adresse sera supprimée dans 48 heures.`,
    stop: `Pour arrêter les envois à tout moment, ouvrez ce lien${NB}:`,
    sign: 'Lablo',
  },
  es: {
    subject: 'Confirme su suscripción a las novedades de Lablo',
    hello: 'Hola:',
    ask: 'Alguien, probablemente usted, pidió recibir las novedades de Lablo por correo electrónico en esta dirección. Para empezar, abra este enlace y confirme:',
    notYou: 'Si no fue usted, no haga nada: esta dirección se eliminará en 48 horas.',
    stop: 'Para dejar de recibirlas en cualquier momento, abra este enlace:',
    sign: 'Lablo',
  },
};

export interface SubscriberLinks {
  /** The confirmation page, with the token and the language. */
  readonly confirm: string;
  /** The unsubscribe page, with the token and the language. */
  readonly stop: string;
  /** The one-click POST address for `List-Unsubscribe` (RFC 8058). */
  readonly oneClick: string;
}

/** The links a mail to row `id` carries, on `origin`. */
export function subscriberLinks(origin: string, lang: Lang, confirmToken: string, stop: string): SubscriberLinks {
  const query = (token: string): string => `t=${encodeURIComponent(token)}&lang=${lang}`;
  return {
    confirm: `${origin}/subscribe/confirm?${query(confirmToken)}`,
    stop: `${origin}/subscribe/stop?${query(stop)}`,
    oneClick: `${origin}/v1/subscribe/stop?t=${encodeURIComponent(stop)}`,
  };
}

/** The confirmation mail to `to`. */
export function confirmMail(to: string, lang: Lang, links: SubscriberLinks, company: Company | null = null): Mail {
  const words = CONFIRM_MAIL_WORDS[lang];
  const seller = company === null ? [] : [companyLine(company), ''];
  const text = [words.hello, '', words.ask, links.confirm, '', words.notYou, '', words.stop, links.stop, '', ...seller, words.sign, ''].join('\n');
  return {
    to,
    subject: words.subject,
    text,
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

export interface SubscribeDeps {
  readonly db: () => PrismaClient;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly mail: MailSetup;
  readonly now: () => number;
  readonly random: (bytes: number) => Uint8Array;
}

/** The sign-up's dependencies. */
export interface SignUpDeps extends SubscribeDeps {
  /** Runs work after the answer has gone: `after()` from `next/server` in the route; tests hold it. */
  readonly later: (task: () => Promise<void>) => void;
}

/** Deletes at most `max` unconfirmed rows whose latest mail went `SUBSCRIBE_CONFIRM_MS` or more ago, the oldest first. How many went. */
export async function sweepSubscribers(deps: Pick<SubscribeDeps, 'db'>, now: number, max: number = SUBSCRIBE_SWEEP_MAX): Promise<number> {
  const cutoff = new Date(now - SUBSCRIBE_CONFIRM_MS);
  return deps.db().$executeRaw`
    DELETE FROM "Subscriber" WHERE "id" IN (
      SELECT "id" FROM "Subscriber" WHERE "confirmedAt" IS NULL AND "createdAt" <= ${cutoff} ORDER BY "createdAt", "id" LIMIT ${max}
    )`;
}

/** Prisma's "unique constraint" (a row made at the same time) and "record not found" (changed under us). */
function isRace(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return code === 'P2002' || code === 'P2025';
}

/**
 * A sign-up's work, after its answer (step 98e1): the sweep, then a confirmation mail when the
 * address isn't confirmed yet. Never throws: a failure is logged by its kind, and the person can
 * send the form again.
 */
export async function mailConfirmation(deps: SubscribeDeps, { email, lang }: SubscribeRequest, origin: string): Promise<void> {
  try {
    const now = deps.now();
    await sweepSubscribers(deps, now);
    const row = await deps.db().subscriber.findUnique({ where: { email } });
    if (row !== null && row.confirmedAt !== null) return;
    const { mail } = SUBSCRIBE_LIMITS;
    if (!(await deps.limiter.limit(rateKey(mail.scope, email, deps.rateSecret), mail.rule)).ok) return;
    const token = b64url(deps.random(32));
    const data = { lang, confirmTokenHash: confirmTokenHash(token), createdAt: new Date(now) };
    const id = row?.id ?? newSubscriberId(deps.random(16));
    try {
      if (row === null) await deps.db().subscriber.create({ data: { id, email, ...data } });
      else await deps.db().subscriber.update({ where: { id, confirmedAt: null }, data });
    } catch (error) {
      // Another post made or confirmed this address meanwhile: that one stands.
      if (isRace(error)) return;
      throw error;
    }
    await deps.mail.sender.send(confirmMail(email, lang, subscriberLinks(origin, lang, token, stopToken(id, deps.mail.secret)), saleCompany()));
  } catch (error) {
    console.error(`subscribe: the confirmation mail failed (${errorKind(error)})`);
  }
}

/**
 * `POST /v1/subscribe`: 202 for any well-formed body, before the address is looked up: what
 * follows (`mailConfirmation`) changes neither the answer nor its time (step 98e1). 403 for
 * another site's page; 429 past the caller's limit or the day's.
 */
export async function postSubscribe(deps: SignUpDeps, request: Request): Promise<Response> {
  const refused = otherSiteRefused(request);
  if (refused !== null) return refused;
  const { post, all } = SUBSCRIBE_LIMITS;
  const decision = await deps.limiter.limit(rateKey(post.scope, callerKey(request.headers), deps.rateSecret), post.rule);
  if (!decision.ok) return apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
  const body = await readBody(request, SUBSCRIBE_BODY_MAX_BYTES, subscribeRequestSchema);
  if (!body.ok) return body.response;
  const day = await deps.limiter.limit(all.scope, all.rule);
  if (!day.ok) return apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(day) });
  const origin = deps.mail.origin ?? new URL(request.url).origin;
  deps.later(() => mailConfirmation(deps, body.value, origin));
  return json({}, 202);
}

/** The `t` of a request's query, or an empty string. */
const tokenOf = (request: Request): string => new URL(request.url).searchParams.get('t') ?? '';

async function tokenLimit(deps: SubscribeDeps, request: Request): Promise<Response | null> {
  const { token } = SUBSCRIBE_LIMITS;
  const decision = await deps.limiter.limit(rateKey(token.scope, callerKey(request.headers), deps.rateSecret), token.rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
}

/** `POST /v1/subscribe/confirm?t=`: `{ status: 'confirmed', lang }`, again for a second press; 404 for a token that isn't a live one. */
export async function postConfirm(deps: SubscribeDeps, request: Request): Promise<Response> {
  const limited = await tokenLimit(deps, request);
  if (limited !== null) return limited;
  const token = tokenOf(request);
  if (!CONFIRM_TOKEN.test(token)) return apiError(404, 'not_found');
  const now = deps.now();
  const row = await deps.db().subscriber.findUnique({ where: { confirmTokenHash: confirmTokenHash(token) } });
  if (row === null) return apiError(404, 'not_found');
  if (row.confirmedAt === null) {
    if (row.createdAt.getTime() <= now - SUBSCRIBE_CONFIRM_MS) {
      await deps.db().subscriber.deleteMany({ where: { id: row.id, confirmedAt: null } });
      return apiError(404, 'not_found');
    }
    await deps.db().subscriber.updateMany({ where: { id: row.id, confirmedAt: null }, data: { confirmedAt: new Date(now) } });
  }
  return json({ status: 'confirmed', lang: row.lang }, 200);
}

/**
 * `POST /v1/subscribe/stop?t=`: deletes the row (`{ status: 'stopped' }`, again when it is gone
 * already); 404 for a token that isn't signed. A confirmed row leaves its proof (`ConsentProof`: the
 * address's keyed hash, the language, when it said yes and when it stopped), in the same transaction.
 */
export async function postStop(deps: SubscribeDeps, request: Request): Promise<Response> {
  const limited = await tokenLimit(deps, request);
  if (limited !== null) return limited;
  const id = stopTokenId(tokenOf(request), deps.mail.secret);
  if (id === null) return apiError(404, 'not_found');
  const client = deps.db();
  const row = await client.subscriber.findUnique({ where: { id }, select: { email: true, lang: true, confirmedAt: true } });
  if (row?.confirmedAt != null) {
    const proof = { emailHash: keyedHash(CONSENT_PROOF_LABEL, row.email, deps.mail.secret), lang: row.lang, confirmedAt: row.confirmedAt, stoppedAt: new Date(deps.now()) };
    // A second stop at once finds no row to delete: its proof is rolled back.
    await client.$transaction(async (tx) => {
      const gone = await tx.subscriber.deleteMany({ where: { id } });
      if (gone.count === 1) await tx.consentProof.create({ data: proof });
    });
  } else {
    await client.subscriber.deleteMany({ where: { id } });
  }
  return json({ status: 'stopped' }, 200);
}

/** The process's dependencies: the database when asked, the services, the mail setup, the clock and the random bytes. */
export function subscribeDeps(): SubscribeDeps {
  const { limiter, rateSecret } = services();
  return { db, limiter, rateSecret, mail: mailSetup(), now: Date.now, random: (bytes) => new Uint8Array(randomBytes(bytes)) };
}

/**
 * Runs a route's operation: 503 when the database, a service or the mail setup is missing or
 * fails (on Vercel until step 34 adds a provider). Only the error's kind reaches the log: never
 * an address or a token.
 */
export async function subscribeRoute(name: string, operation: (deps: SubscribeDeps) => Promise<Response>, deps: () => SubscribeDeps = subscribeDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    console.error(`subscribe: ${name} failed (${errorKind(error)})`);
    return apiError(503, 'unavailable');
  }
}
