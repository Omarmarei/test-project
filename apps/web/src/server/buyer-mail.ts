/**
 * A buyer's mails (decision 16, RELAY step 87): the code mail (step 87b1), here; "Lost your code?"
 * (step 87e1, `lost-code.ts`) builds on it. Both carry the stop link this module answers. (The pass
 * reminders, step 87d, went with decision 20's Q6, step 90b4.)
 *
 * - **The code mail** (step 87b1): an order given with an address keeps its code sealed
 *   (`sealedCode`, `seal.ts`) until the mail goes. After the paid pingback, `deliverCodeMail`
 *   claims the row (`mailedAt`, by a conditional UPDATE, so a resent pingback mails once), sends,
 *   then erases the sealed code; a refused send releases the claim with `mailTries + 1`, and the
 *   pingback still answered `OK`. A resent pingback or the daily job (step 87c) tries again, for
 *   `CODE_MAIL_RETRY_MS` after the payment; then `expireCodeMails` erases the code unsent.
 * - `POST /v1/buyer/stop?t=<token>` (step 87a2): the stop page's button (`/remind/stop`), and the
 *   one-click POST of RFC 8058 (`List-Unsubscribe-Post`), whose body is ignored. The token is a
 *   `BuyerMail` row's id signed with the mail secret (`BUYER_STOP`, `mail-token.ts`). The press
 *   deletes **every** row with that row's address (each purchase's) and any reminder claim left
 *   for it (`BuyerReminder`, by the address's keyed hash), so nothing about any purchase is mailed
 *   to it again, and "Lost your code?" ends for it. 404 for a token that isn't
 *   signed, and for one whose row is gone: its address can't be known any more, so the page says
 *   to use the latest mail (whose row stands) or to write to support.
 *
 * Same origin only (no CORS header), `cache-control: no-store`, and a limit per caller address.
 * Until step 34 picks a mail provider, `mailSetup()` throws on Vercel and every route here
 * answers 503.
 */
import type { WebProduct } from '@lablo/protocol';
import type { Company } from '@lablo/protocol/legal-common';
import { refundLine } from '@lablo/protocol/refunds';
import { groupVoucher } from '../buy/format';
import { REFUND_KEYS } from '../buy/refund-keys';
import type { PrismaClient } from '../generated/prisma/client';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { companyLine, saleCompany } from './company';
import { db } from './db';
import { errorKind } from './health';
import { apiError, callerKey, json } from './http';
import type { Mail, MailSetup } from './mail';
import { mailSetup } from './mail';
import { BUYER_STOP, recipientHash, signedId, signedIdOf } from './mail-token';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { receiptUrl } from './receipts';
import { openCode } from './seal';
import { services } from './services';

/** How long after the payment the code mail is tried again; then its sealed code is erased unsent. */
export const CODE_MAIL_RETRY_MS = 7 * 86_400_000;

/**
 * How long a claim on the code mail holds (`mailedAt` with the sealed code still kept): a
 * delivery that stopped half way (the process ended) is claimed again after it.
 */
export const CODE_MAIL_CLAIM_MS = 10 * 60_000;

/** A new `BuyerMail` id: `b` and 16 random bytes in lowercase hex. */
export function newBuyerMailId(random: (n: number) => Uint8Array): string {
  const bytes = random(16);
  if (bytes.length !== 16) throw new RangeError('a buyer mail id takes 16 random bytes');
  return `b${Buffer.from(bytes).toString('hex')}`;
}

/** French's no-break space before a colon. */
const NB = String.fromCharCode(0xa0);

interface CodeMailWords {
  readonly hello: string;
  /** After a purchase for oneself. */
  readonly thanks: string;
  /** After a purchase marked as a gift. */
  readonly gift: string;
  /** A new code in place of a lost one ("Lost your code?", step 87e1). */
  readonly replaced: string;
  readonly keep: string;
  readonly notYou: string;
  readonly stop: string;
  readonly sign: string;
}

/**
 * The code mail's own words, plain text, per language (decision 16). Its subject, the product's
 * name, the line before the code and the TV's steps are the buy page's (`buy.*` in the catalogs),
 * so the page, its "Email this code to myself" and this mail never differ. Each Arabic line starts
 * with an Arabic letter; the code and the links stand on their own lines.
 */
export const CODE_MAIL_WORDS: Readonly<Record<Lang, CodeMailWords>> = {
  en: {
    hello: 'Hello,',
    thanks: 'Thank you for your purchase.',
    gift: 'Thank you for your purchase. You said it’s a gift: pass the code on with the steps below.',
    replaced: 'Here is your new code: the old one no longer works.',
    keep: 'Keep this mail until a TV has used the code.',
    notYou: 'If you didn’t buy this, delete this mail.',
    stop: 'To get no more mail about your purchases at this address, open this link:',
    sign: 'Lablo',
  },
  ar: {
    hello: 'مرحبًا،',
    thanks: 'شكرًا لشرائك.',
    gift: 'شكرًا لشرائك. ذكرتَ أنه هدية: أعطِ الرمز لصاحبه مع الخطوات أدناه.',
    replaced: 'هذا رمزك الجديد: لم يعد الرمز القديم يعمل.',
    keep: 'احتفظ بهذه الرسالة حتى يستخدم تلفاز الرمز.',
    notYou: 'إن لم تشترِ هذا، فاحذف هذه الرسالة.',
    stop: 'لإيقاف الرسائل عن مشترياتك إلى هذا العنوان، افتح هذا الرابط:',
    sign: 'لابلو',
  },
  // French and Spanish: drafts for the native reviewer, with the site's catalogs (84h).
  fr: {
    hello: 'Bonjour,',
    thanks: 'Merci pour votre achat.',
    gift: `Merci pour votre achat. Vous avez indiqué que c’est un cadeau${NB}: transmettez le code avec les étapes ci-dessous.`,
    replaced: `Voici votre nouveau code${NB}: l’ancien ne fonctionne plus.`,
    keep: 'Conservez ce courriel jusqu’à ce qu’une télé ait utilisé le code.',
    notYou: 'Si vous n’avez rien acheté, supprimez ce courriel.',
    stop: `Pour ne plus recevoir de courriel au sujet de vos achats à cette adresse, ouvrez ce lien${NB}:`,
    sign: 'Lablo',
  },
  es: {
    hello: 'Hola:',
    thanks: 'Gracias por su compra.',
    gift: 'Gracias por su compra. Indicó que es un regalo: entregue el código con los pasos de abajo.',
    replaced: 'Este es su nuevo código: el anterior ya no funciona.',
    keep: 'Guarde este correo electrónico hasta que un televisor haya usado el código.',
    notYou: 'Si usted no hizo esta compra, elimine este correo electrónico.',
    stop: 'Para no recibir más correos electrónicos sobre sus compras en esta dirección, abra este enlace:',
    sign: 'Lablo',
  },
};

export interface BuyerLinks {
  /** The stop page, with the token and the language. */
  readonly stop: string;
  /** The one-click POST address for `List-Unsubscribe` (RFC 8058). */
  readonly oneClick: string;
}

/** The links a mail about row `stop`'s purchase carries, on `origin`. */
export function buyerLinks(origin: string, lang: Lang, stop: string): BuyerLinks {
  const token = encodeURIComponent(stop);
  return { stop: `${origin}/remind/stop?t=${token}&lang=${lang}`, oneClick: `${origin}/v1/buyer/stop?t=${token}` };
}

/** What a code mail says: the code, its product, and whether it was bought as a gift. */
export interface CodeMailOrder {
  readonly code: string;
  readonly product: WebProduct;
  readonly gift: boolean;
  /** A new code in place of a lost one (step 87e1): it opens with that, not with the thanks. */
  readonly replaced?: boolean;
  /** Where the order was paid and when, for its refund line; a replaced code's mail has none. */
  readonly bought?: { readonly country: string | null; readonly at: number };
  /** The buyer's copy of the contract (`receipts.ts`); none while no company sells. */
  readonly receipt?: string | null;
}

/** The seller's line before the signature, when a company sells (F38): every mail to a buyer or a subscriber has it. */
export function companyLines(company: Company | null): readonly string[] {
  return company === null ? [] : [companyLine(company), ''];
}

/** The code mail to `to`. */
export function codeMail(to: string, lang: Lang, order: CodeMailOrder, links: BuyerLinks, company: Company | null = null): Mail {
  const words = CODE_MAIL_WORDS[lang];
  const text = [
    words.hello,
    '',
    order.replaced === true ? words.replaced : order.gift ? words.gift : words.thanks,
    t(lang, `buy.${order.product}`),
    '',
    t(lang, 'buy.mailIntro'),
    groupVoucher(order.code),
    '',
    t(lang, 'buy.use'),
    t(lang, 'buy.useLocked'),
    '',
    ...(order.bought === undefined ? [] : [t(lang, REFUND_KEYS[refundLine(order.bought.country, order.bought.at)]), '']),
    ...(order.receipt === undefined || order.receipt === null ? [] : [t(lang, 'receipt.mailLine'), order.receipt, '']),
    words.keep,
    '',
    words.notYou,
    '',
    words.stop,
    links.stop,
    '',
    ...companyLines(company),
    words.sign,
    '',
  ].join('\n');
  return {
    to,
    subject: t(lang, 'buy.mailSubject'),
    text,
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

/** What the code mail's delivery needs: the database, the mail setup (asked only once a row is claimed) and the clock. */
export interface CodeMailDeps {
  readonly db: () => PrismaClient;
  readonly mail: () => MailSetup;
  readonly now: () => number;
  /** Who sells (`saleCompany()` when left out): the mail's copy link and its seller's line. */
  readonly company?: () => Company | null;
}

/** What a delivery did: `sent`; `none` (no row to mail: no address given, mailed already, claimed, unpaid, refunded, reissued or past the retry days); `failed` (released, tried again later). */
export type CodeMailOutcome = 'sent' | 'none' | 'failed';

interface ClaimedRow {
  readonly id: string;
  readonly email: string;
  readonly lang: Lang;
  readonly gift: boolean;
  readonly sealedCode: string;
  readonly kind: WebProduct;
  readonly country: string | null;
  /** When it was paid, in epoch milliseconds. */
  readonly paidAt: number;
}

/**
 * Mails a paid order's code to the address given with it (step 87b1), at most once:
 *
 * 1. **Claims the row** in one statement: its `mailedAt` is set where it still keeps its sealed
 *    code, no delivery holds it (`mailedAt` empty, or older than `CODE_MAIL_CLAIM_MS`), and the
 *    order is paid, not refunded, less than `CODE_MAIL_RETRY_MS` ago. Two at once: one claims.
 * 2. **Sends** it, in the row's language, with the stop link; the links are on the mail setup's
 *    origin, else `origin` (the request's own, in development).
 * 3. **Erases the sealed code** once the provider took it. A refused send (or a seal that doesn't
 *    open) releases the claim with `mailTries + 1` and logs the error's kind only.
 *
 * A reissue erases the sealed code in its own transaction, so a replaced code is not mailed; a
 * send already under way when it commits still goes, with the old code, which is closed.
 */
export async function deliverCodeMail(deps: CodeMailDeps, orderId: string, origin: string): Promise<CodeMailOutcome> {
  const client = deps.db();
  const now = deps.now();
  const at = new Date(now);
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  const [row] = await client.$queryRaw<ClaimedRow[]>`
    UPDATE "BuyerMail" AS b SET "mailedAt" = ${at}::timestamp(3)
    FROM "WebOrder" AS o
    WHERE b."orderId" = ${orderId} AND o."id" = b."orderId"
      AND b."sealedCode" IS NOT NULL
      AND (b."mailedAt" IS NULL OR b."mailedAt" <= ${new Date(now - CODE_MAIL_CLAIM_MS)}::timestamp(3))
      AND o."paidAt" IS NOT NULL AND o."refundedAt" IS NULL
      AND o."paidAt" > ${new Date(now - CODE_MAIL_RETRY_MS)}::timestamp(3)
      AND o."kind" IN ('one', 'home')
    RETURNING b."id", b."email", b."lang", b."gift", b."sealedCode", o."kind", o."country", (extract(epoch FROM o."paidAt") * 1000)::float8 AS "paidAt"`;
  if (row === undefined) return 'none';
  try {
    const setup = deps.mail();
    const code = openCode(row.sealedCode, row.id, setup.secret);
    if (code === null) throw Object.assign(new Error('the sealed code does not open with this mail secret'), { code: 'SEAL_UNREADABLE' });
    const links = buyerLinks(setup.origin ?? origin, row.lang, buyerStopToken(row.id, setup.secret));
    const company = deps.company === undefined ? saleCompany() : deps.company();
    const receipt = receiptUrl({ order: orderId }, origin, row.lang, { mail: () => setup, company: () => company });
    await setup.sender.send(codeMail(row.email, row.lang, { code, product: row.kind, gift: row.gift, bought: { country: row.country, at: row.paidAt }, receipt }, links, company));
  } catch (error) {
    await client.$executeRaw`UPDATE "BuyerMail" SET "mailedAt" = NULL, "mailTries" = "mailTries" + 1 WHERE "id" = ${row.id} AND "mailedAt" = ${at}::timestamp(3)`;
    console.warn(`buyer mail: the code mail failed (${errorKind(error)}); it is tried again`);
    return 'failed';
  }
  await client.$executeRaw`UPDATE "BuyerMail" SET "sealedCode" = NULL WHERE "id" = ${row.id}`;
  return 'sent';
}

/**
 * Erases the sealed codes whose mail never went within `CODE_MAIL_RETRY_MS` of the payment (no
 * delivery holding them): the daily job's (step 87c). How many were erased.
 */
export function expireCodeMails(client: PrismaClient, now: number): Promise<number> {
  return client.$executeRaw`
    UPDATE "BuyerMail" AS b SET "sealedCode" = NULL
    FROM "WebOrder" AS o
    WHERE o."id" = b."orderId" AND b."sealedCode" IS NOT NULL
      AND o."paidAt" <= ${new Date(now - CODE_MAIL_RETRY_MS)}::timestamp(3)
      AND (b."mailedAt" IS NULL OR b."mailedAt" <= ${new Date(now - CODE_MAIL_CLAIM_MS)}::timestamp(3))`;
}

/**
 * The orders whose code mail is due again (the daily job's, step 87c): the code still sealed, no
 * delivery holding it, the order paid, not refunded, less than `CODE_MAIL_RETRY_MS` ago. At most
 * `max`, the earliest paid first. `deliverCodeMail` claims each one again, so two runs at once
 * mail it once.
 */
export async function dueCodeMails(client: PrismaClient, now: number, max: number): Promise<string[]> {
  const rows = await client.$queryRaw<{ orderId: string }[]>`
    SELECT b."orderId" FROM "BuyerMail" AS b JOIN "WebOrder" AS o ON o."id" = b."orderId"
    WHERE b."sealedCode" IS NOT NULL
      AND (b."mailedAt" IS NULL OR b."mailedAt" <= ${new Date(now - CODE_MAIL_CLAIM_MS)}::timestamp(3))
      AND o."paidAt" IS NOT NULL AND o."refundedAt" IS NULL
      AND o."paidAt" > ${new Date(now - CODE_MAIL_RETRY_MS)}::timestamp(3)
    ORDER BY o."paidAt", b."id" LIMIT ${max}`;
  return rows.map((row) => row.orderId);
}

/** How long a paid order's row is kept while its code is unused: then "Lost your code?" ends for it (support's reissue still works). */
export const BUYER_UNUSED_KEPT_MS = 365 * 86_400_000;

/**
 * Deletes at most `max` order rows (the daily job's, step 87c) that are no longer needed:
 * - a code still **unused** `BUYER_UNUSED_KEPT_MS` after its payment;
 * - a **used** code's, once its mail went (or its 7 days ended): a TV holds the code, and no other
 *   mail is sent about it (the pass reminders went with Q6, step 90b4).
 *
 * "Used" is a licence given by the order's code (a reissue moves the order to its new code). An
 * unpaid order's row goes with the order (`sweepUnpaidOrders`); a refund deletes its row in its
 * own transaction. How many went.
 */
export function sweepBuyerMails(client: PrismaClient, now: number, max: number): Promise<number> {
  return client.$executeRaw`
    DELETE FROM "BuyerMail" WHERE "id" IN (
      SELECT b."id" FROM "BuyerMail" AS b JOIN "WebOrder" AS o ON o."id" = b."orderId"
      WHERE o."paidAt" IS NOT NULL AND (
        (o."paidAt" <= ${new Date(now - BUYER_UNUSED_KEPT_MS)}::timestamp(3)
          AND NOT EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash"))
        OR (b."sealedCode" IS NULL
          AND EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash")))
      ORDER BY o."paidAt", b."id" LIMIT ${max}
    )`;
}

/**
 * Deletes at most `max` rows the pass reminders left (decision 20's Q6, step 90b4): households'
 * addresses (step 87f1's, given only for the reminders) and reminders' claims (step 87d's). A
 * server before Q6 wrote them; the tables go in a later migration. How many went, both together.
 */
export async function sweepReminderLeftovers(client: PrismaClient, max: number): Promise<number> {
  const households = await client.$executeRaw`
    DELETE FROM "BuyerMail" WHERE "id" IN (SELECT "id" FROM "BuyerMail" WHERE "householdId" IS NOT NULL ORDER BY "createdAt", "id" LIMIT ${max})`;
  const claims = await client.$executeRaw`
    DELETE FROM "BuyerReminder" WHERE ctid IN (SELECT ctid FROM "BuyerReminder" ORDER BY "endsAt" LIMIT ${max})`;
  return households + claims;
}

/**
 * Runs the code mail's delivery after the pingback has answered (`later`: `after()` in the route),
 * never throwing: a failure there is logged by its kind only.
 */
export function codeMailLater(later: (task: () => Promise<void>) => void, deps: CodeMailDeps, orderId: string, origin: string): void {
  later(async () => {
    try {
      await deliverCodeMail(deps, orderId, origin);
    } catch (error) {
      console.error(`buyer mail: the code mail's delivery failed (${errorKind(error)})`);
    }
  });
}

export const BUYER_MAIL_LIMITS: Readonly<Record<'stop' | 'lost' | 'lostMail' | 'lostPress', { readonly scope: string; readonly rule: RateRule }>> = {
  /** Stop presses per caller address, as the email updates' presses. */
  stop: { scope: 'buyer-stop', rule: { limit: 30, windowMs: 3_600_000 } },
  /** "Lost your code?" asks per caller address (step 87e1), as the email updates' sign-ups. */
  lost: { scope: 'buyer-lost', rule: { limit: 10, windowMs: 3_600_000 } },
  /** "Lost your code?" mails per email address, so nobody can mail-bomb a buyer through us. */
  lostMail: { scope: 'buyer-lost-mail', rule: { limit: 3, windowMs: 86_400_000 } },
  /** Presses of a lost-code link's button per caller address. */
  lostPress: { scope: 'buyer-lost-press', rule: { limit: 30, windowMs: 3_600_000 } },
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
 * Deletes every `BuyerMail` row with `email` and any reminder claim left for it: the stop link,
 * and support's `forget-email` (step 87e1). How many rows went.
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
  const decision = await deps.limiter.limit(rateKey(stop.scope, callerKey(request.headers), deps.rateSecret), stop.rule);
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
