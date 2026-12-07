/**
 * The email opt-in (RELAY step 83c): Lablo's email updates, double opt-in, an unsubscribe link in
 * every mail.
 *
 * - `POST /v1/subscribe` `{ email, lang }` always answers 202, so it never tells who is on the
 *   list. An unconfirmed address gets a confirmation mail with a new token, and its 48 hours start
 *   again; a confirmed one gets nothing new. Limits: per caller address (429), and per email
 *   address, so nobody can mail-bomb someone through us (past it: 202 and no mail).
 * - `POST /v1/subscribe/confirm?t=<token>`: the confirmation page's button (83c's page; mail
 *   scanners open links, so a link alone never confirms). 404 for a token that isn't a live one.
 * - `POST /v1/subscribe/stop?t=<token>`: the unsubscribe page's button, and the one-click POST of
 *   RFC 8058 (`List-Unsubscribe-Post`), whose body is ignored. It deletes the row.
 *
 * **The table keeps the address alone** (`Subscriber`): no TV, household, order or caller address.
 * The confirmation token is kept as its SHA-256; the unsubscribe token is the row's id signed with
 * the mail secret (HMAC), so every later mail can carry one. The caller's address is used only for
 * the rate limit, through `rateKey`. Same origin only: our pages call these routes, so they send
 * no CORS header. Every answer has `cache-control: no-store`.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import type { PrismaClient } from '../generated/prisma/client';
import type { Lang } from '../phone/lang';
import { isLang } from '../phone/lang';
import { CONFIRM_TOKEN, STOP_TOKEN } from '../subscribe/flow';
import { db } from './db';
import { errorKind } from './health';
import type { BodySchema } from './http';
import { apiError, clientIp, json, readBody } from './http';
import type { Mail, MailSetup } from './mail';
import { mailSetup } from './mail';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';

/** How long an unconfirmed address is kept after its latest confirmation mail: the privacy text's 48 hours. */
export const SUBSCRIBE_CONFIRM_MS = EMAIL_CONFIRM_HOURS * 3_600_000;
/** How many expired unconfirmed rows one post may sweep. */
export const SUBSCRIBE_SWEEP_MAX = 1000;
/** A body is an address and a language. */
export const SUBSCRIBE_BODY_MAX_BYTES = 1024;
/** The longest address (RFC 5321's path limit, less the angle brackets). */
export const EMAIL_MAX = 254;

export const SUBSCRIBE_LIMITS: Readonly<Record<'post' | 'mail' | 'token', { readonly scope: string; readonly rule: RateRule }>> = {
  /** Sign-ups per caller address. */
  post: { scope: 'subscribe', rule: { limit: 10, windowMs: 3_600_000 } },
  /** Confirmation mails per email address. */
  mail: { scope: 'subscribe-mail', rule: { limit: 3, windowMs: 86_400_000 } },
  /** Confirm and stop presses per caller address. */
  token: { scope: 'subscribe-token', rule: { limit: 30, windowMs: 3_600_000 } },
};

/** A local part of 1-64 characters with no space, quote, bracket, `@`, `\`, `,`, `;` or `:`, then a domain of letter-digit labels with at least one dot. */
const EMAIL = /^[^\s@<>()[\]\\",;:]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export interface SubscribeRequest {
  readonly email: string;
  readonly lang: Lang;
}

/**
 * An address as the table keeps it: trimmed and lower-cased, one `@`, a dot in the domain, no
 * space, control character, quote, bracket or other character a mail header could trip on. Null
 * when it isn't one.
 */
export function normalEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length > EMAIL_MAX) return null;
  // A control character (`\s` holds only the spacing ones): by code, as lint refuses them in a pattern.
  for (let i = 0; i < email.length; i++) {
    const code = email.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return EMAIL.test(email) ? email : null;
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

function stopSignature(id: string, secret: string): string {
  return createHmac('sha256', secret).update(`subscriber-stop:${id}`, 'utf8').digest('base64url');
}

/** The unsubscribe token of a row: `<id>.<HMAC-SHA256(secret, "subscriber-stop:" + id)>`. */
export function stopToken(id: string, secret: string): string {
  return `${id}.${stopSignature(id, secret)}`;
}

/** The row id an unsubscribe token names, when its signature is right; null otherwise. */
export function stopTokenId(token: string, secret: string): string | null {
  const match = STOP_TOKEN.exec(token);
  if (match === null) return null;
  const [, id = '', signature = ''] = match;
  const expected = Buffer.from(stopSignature(id, secret), 'utf8');
  const given = Buffer.from(signature, 'utf8');
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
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
export function confirmMail(to: string, lang: Lang, links: SubscriberLinks): Mail {
  const words = CONFIRM_MAIL_WORDS[lang];
  const text = [words.hello, '', words.ask, links.confirm, '', words.notYou, '', words.stop, links.stop, '', words.sign, ''].join('\n');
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

/** Deletes at most `max` unconfirmed rows whose latest mail went `SUBSCRIBE_CONFIRM_MS` or more ago, the oldest first. How many went. */
export async function sweepSubscribers(deps: SubscribeDeps, now: number, max: number = SUBSCRIBE_SWEEP_MAX): Promise<number> {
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

const accepted = (): Response => json({}, 202);

/** `POST /v1/subscribe`: 202 for any well-formed body; a confirmation mail when the address isn't confirmed yet. */
export async function postSubscribe(deps: SubscribeDeps, request: Request): Promise<Response> {
  const { post, mail } = SUBSCRIBE_LIMITS;
  const decision = await deps.limiter.limit(rateKey(post.scope, clientIp(request.headers), deps.rateSecret), post.rule);
  if (!decision.ok) return apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
  const body = await readBody(request, SUBSCRIBE_BODY_MAX_BYTES, subscribeRequestSchema);
  if (!body.ok) return body.response;
  const { email, lang } = body.value;
  const now = deps.now();
  await sweepSubscribers(deps, now);
  const row = await deps.db().subscriber.findUnique({ where: { email } });
  if (row !== null && row.confirmedAt !== null) return accepted();
  if (!(await deps.limiter.limit(rateKey(mail.scope, email, deps.rateSecret), mail.rule)).ok) return accepted();
  const token = b64url(deps.random(32));
  const data = { lang, confirmTokenHash: confirmTokenHash(token), createdAt: new Date(now) };
  const id = row?.id ?? newSubscriberId(deps.random(16));
  try {
    if (row === null) await deps.db().subscriber.create({ data: { id, email, ...data } });
    else await deps.db().subscriber.update({ where: { id, confirmedAt: null }, data });
  } catch (error) {
    // Another post made or confirmed this address meanwhile: that one stands.
    if (isRace(error)) return accepted();
    throw error;
  }
  const origin = deps.mail.origin ?? new URL(request.url).origin;
  await deps.mail.sender.send(confirmMail(email, lang, subscriberLinks(origin, lang, token, stopToken(id, deps.mail.secret))));
  return accepted();
}

/** The `t` of a request's query, or an empty string. */
const tokenOf = (request: Request): string => new URL(request.url).searchParams.get('t') ?? '';

async function tokenLimit(deps: SubscribeDeps, request: Request): Promise<Response | null> {
  const { token } = SUBSCRIBE_LIMITS;
  const decision = await deps.limiter.limit(rateKey(token.scope, clientIp(request.headers), deps.rateSecret), token.rule);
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

/** `POST /v1/subscribe/stop?t=`: deletes the row (`{ status: 'stopped' }`, again when it is gone already); 404 for a token that isn't signed. */
export async function postStop(deps: SubscribeDeps, request: Request): Promise<Response> {
  const limited = await tokenLimit(deps, request);
  if (limited !== null) return limited;
  const id = stopTokenId(tokenOf(request), deps.mail.secret);
  if (id === null) return apiError(404, 'not_found');
  await deps.db().subscriber.deleteMany({ where: { id } });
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
