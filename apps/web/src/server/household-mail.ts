/**
 * A household's address for the reminders (decision 16, RELAY step 87f1): how a buyer who paid in
 * a TV's store, or through a TV's buy QR, gets the reminders 30 and 7 days before a pass ends.
 *
 * - **The link:** a TV that holds the Lablo code asks `POST /v1/licence/mail-link` (`licence.ts`)
 *   for a signed 2-hour link (`householdLink`, `mail-token.ts`). It shows it as a QR to
 *   `/remind?t=`, and adds it to its buy QR as `&m=` (`householdMailLink`: the buy page takes it
 *   only for that household, while it lives, and where this server can mail).
 * - `POST /v1/buyer/remind` `{ email, lang, t }`: 404 for a link that isn't signed, has ended or
 *   names a household the server no longer has; else 202 whatever the address, so it never tells
 *   whose it is. An address not yet confirmed for that household gets a confirmation mail with a
 *   new token (double opt-in: no reminder goes before the press), and its 48 hours start again; a
 *   confirmed one gets nothing new. Limits: per caller address (429), and per email address, so
 *   nobody can mail-bomb someone through us (past it: 202 and no mail).
 * - `POST /v1/buyer/confirm?t=<token>`: the confirmation page's button (`/remind/confirm`, step
 *   87f2; mail scanners open links, so a link alone never confirms). 404 for a token that isn't a
 *   live one; an unconfirmed row past its 48 hours is deleted then.
 * - **The sweep** (`sweepUnconfirmedMails`, the daily job's): unconfirmed rows 48 hours after their
 *   latest confirmation mail. A confirmed row is step 87d's to sweep, with the household's licences.
 *
 * The row (`BuyerMail` with `householdId`) keeps the address, its language and the confirmation
 * token's SHA-256; every mail carries the stop link (`buyerStopToken`). Same origin only (no CORS
 * header), `cache-control: no-store`. Until step 34 picks a mail provider, `mailSetup()` throws on
 * Vercel and these routes answer 503 (`buyerMailRoute`).
 */
import { randomBytes } from 'node:crypto';
import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import type { PrismaClient } from '../generated/prisma/client';
import type { Lang } from '../phone/lang';
import { CONFIRM_TOKEN } from '../subscribe/flow';
import type { BuyerLinks, BuyerMailDeps } from './buyer-mail';
import { BUYER_MAIL_LIMITS, buyerLinks, buyerStopToken, CODE_MAIL_WORDS, newBuyerMailId } from './buyer-mail';
import type { BodySchema } from './http';
import { apiError, clientIp, json, readBody } from './http';
import type { Mail, MailSetup } from './mail';
import { mailOffered, mailSetup } from './mail';
import { householdLinkOf } from './mail-token';
import { rateKey, retryAfterSeconds } from './rate-limit';
import type { SubscribeRequest } from './subscribe';
import { confirmTokenHash, subscribeRequestSchema } from './subscribe';

/** How long an unconfirmed household address is kept after its latest confirmation mail: the privacy text's 48 hours. */
export const HOUSEHOLD_CONFIRM_MS = EMAIL_CONFIRM_HOURS * 3_600_000;

/** A body is an address, a language and the link (about 100 characters). */
export const REMIND_BODY_MAX_BYTES = 1024;

/** `POST /v1/buyer/remind`'s body: the sign-up's address and language, and the TV's link. */
export interface RemindRequest extends SubscribeRequest {
  readonly t: string;
}

/** The address and the language as the email updates take them, and `t` as a string (its check is the route's: a dead link is 404, not 400). */
export const remindRequestSchema: BodySchema<RemindRequest> = {
  safeParse(value) {
    const ask = subscribeRequestSchema.safeParse(value);
    if (!ask.success) return { success: false };
    const { t } = value as Record<string, unknown>;
    return typeof t === 'string' ? { success: true, data: { ...ask.data, t } } : { success: false };
  },
};

interface ConfirmWords {
  readonly subject: string;
  readonly ask: string;
  readonly notYou: string;
}

/** French's no-break space before a colon. */
const NB = String.fromCharCode(0xa0);

/**
 * The confirmation mail's own words, plain text, per language; its hello, stop line and signature
 * are the code mail's (`CODE_MAIL_WORDS`). Each Arabic line starts with an Arabic letter, and the
 * links stand on their own lines.
 */
export const REMIND_CONFIRM_WORDS: Readonly<Record<Lang, ConfirmWords>> = {
  en: {
    subject: 'Confirm your Lablo reminders',
    ask: 'Someone, probably you, asked on a TV for Lablo’s reminders at this address: we email 30 days and 7 days before a pass ends. To start them, open this link and confirm:',
    notYou: 'If it wasn’t you, do nothing: this address is deleted in 48 hours.',
  },
  ar: {
    subject: 'أكّد تذكيرات لابلو',
    ask: 'طلب أحدٌ، على الأرجح أنت، من تلفاز تذكيرات لابلو على هذا العنوان: نراسلك قبل انتهاء الترخيص بـ 30 يومًا، ثم بـ 7 أيام. لبدئها، افتح هذا الرابط وأكّد:',
    notYou: 'إن لم تكن أنت، فلا تفعل شيئًا: يُحذف هذا العنوان خلال 48 ساعة.',
  },
  // French and Spanish: drafts for the native reviewer, with the site's catalogs (84h).
  fr: {
    subject: 'Confirmez vos rappels Lablo',
    ask: `Quelqu’un, probablement vous, a demandé sur une télé les rappels de Lablo par courriel à cette adresse${NB}: nous écrivons 30 jours, puis 7 jours avant la fin d’un passe. Pour commencer, ouvrez ce lien et confirmez${NB}:`,
    notYou: `Si ce n’était pas vous, ne faites rien${NB}: cette adresse sera supprimée dans 48 heures.`,
  },
  es: {
    subject: 'Confirme sus recordatorios de Lablo',
    ask: 'Alguien, probablemente usted, pidió en un televisor los recordatorios de Lablo por correo electrónico en esta dirección: le escribimos 30 días y luego 7 días antes de que termine un pase. Para empezar, abra este enlace y confirme:',
    notYou: 'Si no fue usted, no haga nada: esta dirección se eliminará en 48 horas.',
  },
};

/** A household's confirmation links: the page's, then the stop links every buyer mail has. */
export interface RemindLinks extends BuyerLinks {
  /** The confirmation page, with the token and the language. */
  readonly confirm: string;
}

/** The links of a confirmation mail on `origin`: `confirmToken`'s page, and row `stop`'s stop links. */
export function remindLinks(origin: string, lang: Lang, confirmToken: string, stop: string): RemindLinks {
  return { confirm: `${origin}/remind/confirm?t=${encodeURIComponent(confirmToken)}&lang=${lang}`, ...buyerLinks(origin, lang, stop) };
}

/** The confirmation mail to `to`. */
export function remindConfirmMail(to: string, lang: Lang, links: RemindLinks): Mail {
  const words = REMIND_CONFIRM_WORDS[lang];
  const shared = CODE_MAIL_WORDS[lang];
  const text = [shared.hello, '', words.ask, links.confirm, '', words.notYou, '', shared.stop, links.stop, '', shared.sign, ''].join('\n');
  return {
    to,
    subject: words.subject,
    text,
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

export interface HouseholdMailDeps extends BuyerMailDeps {
  readonly now: () => number;
  readonly random: (n: number) => Uint8Array;
}

/** The routes' dependencies: the mail routes', the clock and the random bytes. */
export function householdMailDeps(base: BuyerMailDeps): HouseholdMailDeps {
  return { ...base, now: Date.now, random: (n) => new Uint8Array(randomBytes(n)) };
}

/** Deletes at most `max` unconfirmed household rows whose latest mail went `HOUSEHOLD_CONFIRM_MS` or more ago, the oldest first (the daily job's). How many went. */
export function sweepUnconfirmedMails(client: PrismaClient, now: number, max: number): Promise<number> {
  return client.$executeRaw`
    DELETE FROM "BuyerMail" WHERE "id" IN (
      SELECT "id" FROM "BuyerMail"
      WHERE "householdId" IS NOT NULL AND "confirmedAt" IS NULL AND "createdAt" <= ${new Date(now - HOUSEHOLD_CONFIRM_MS)}::timestamp(3)
      ORDER BY "createdAt", "id" LIMIT ${max}
    )`;
}

/**
 * The buy QR's `m` (`/buy?h=&m=`) as the buy page takes it: the link itself when it names
 * `household`, is live at `now` and this server can mail; else null (the page then offers no box).
 * Never throws.
 */
export function householdMailLink(household: string | null, link: string | null, now: number, setup: () => MailSetup = mailSetup): string | null {
  if (household === null || link === null || !mailOffered(setup)) return null;
  return householdLinkOf(link, setup().secret, now) === household ? link : null;
}

/** Prisma's "unique constraint" (a row made at the same time) and "record not found" (changed under us). */
function isRace(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return code === 'P2002' || code === 'P2025';
}

/** Counts the request against the caller's limit `which`: null to go ahead, else the 429 answer. */
async function callerLimit(deps: BuyerMailDeps, request: Request, which: 'remind' | 'confirm'): Promise<Response | null> {
  const { scope, rule } = BUYER_MAIL_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, clientIp(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
}

const accepted = (): Response => json({}, 202);

/** `POST /v1/buyer/remind`: 202 for a live link and any well-formed address; a confirmation mail when that address isn't confirmed for the household yet. */
export async function postBuyerRemind(deps: HouseholdMailDeps, request: Request): Promise<Response> {
  const limited = await callerLimit(deps, request, 'remind');
  if (limited !== null) return limited;
  const body = await readBody(request, REMIND_BODY_MAX_BYTES, remindRequestSchema);
  if (!body.ok) return body.response;
  const { email, lang, t } = body.value;
  const now = deps.now();
  const householdId = householdLinkOf(t, deps.mail.secret, now);
  if (householdId === null) return apiError(404, 'not_found');
  const client = deps.db();
  if ((await client.household.count({ where: { id: householdId } })) === 0) return apiError(404, 'not_found');
  const row = await client.buyerMail.findUnique({ where: { householdId_email: { householdId, email } }, select: { id: true, confirmedAt: true } });
  if (row !== null && row.confirmedAt !== null) return accepted();
  const { remindMail } = BUYER_MAIL_LIMITS;
  if (!(await deps.limiter.limit(rateKey(remindMail.scope, email, deps.rateSecret), remindMail.rule)).ok) return accepted();
  const token = Buffer.from(deps.random(32)).toString('base64url');
  const data = { lang, confirmTokenHash: confirmTokenHash(token), createdAt: new Date(now) };
  const id = row?.id ?? newBuyerMailId(deps.random);
  try {
    if (row === null) await client.buyerMail.create({ data: { id, email, householdId, ...data } });
    else await client.buyerMail.update({ where: { id, confirmedAt: null }, data });
  } catch (error) {
    // Another post made or confirmed this address for the household meanwhile: that one stands.
    if (isRace(error)) return accepted();
    throw error;
  }
  const origin = deps.mail.origin ?? new URL(request.url).origin;
  await deps.mail.sender.send(remindConfirmMail(email, lang, remindLinks(origin, lang, token, buyerStopToken(id, deps.mail.secret))));
  return accepted();
}

/** `POST /v1/buyer/confirm?t=`: `{ status: 'confirmed', lang }`, again for a second press; 404 for a token that isn't a live one. */
export async function postBuyerConfirm(deps: HouseholdMailDeps, request: Request): Promise<Response> {
  const limited = await callerLimit(deps, request, 'confirm');
  if (limited !== null) return limited;
  const token = new URL(request.url).searchParams.get('t') ?? '';
  if (!CONFIRM_TOKEN.test(token)) return apiError(404, 'not_found');
  const now = deps.now();
  const client = deps.db();
  const row = await client.buyerMail.findUnique({ where: { confirmTokenHash: confirmTokenHash(token) }, select: { id: true, lang: true, createdAt: true, confirmedAt: true } });
  if (row === null) return apiError(404, 'not_found');
  if (row.confirmedAt === null) {
    if (row.createdAt.getTime() <= now - HOUSEHOLD_CONFIRM_MS) {
      await client.buyerMail.deleteMany({ where: { id: row.id, confirmedAt: null } });
      return apiError(404, 'not_found');
    }
    await client.buyerMail.updateMany({ where: { id: row.id, confirmedAt: null }, data: { confirmedAt: new Date(now) } });
  }
  return json({ status: 'confirmed', lang: row.lang }, 200);
}
