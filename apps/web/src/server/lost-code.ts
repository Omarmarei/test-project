/**
 * "Lost your code?" (decision 16, RELAY step 87e1): a website buyer who gave an address gets a
 * new code without writing to support. The pages are step 87e2's (`/buy/lost`, `/buy/lost/new`,
 * in `src/lost/`).
 *
 * - `POST /v1/licence/lost` `{ email, lang }` answers 202 with an empty body before it looks
 *   anything up: the work runs after the answer (`deps.later`, `after()` in the route), so
 *   neither the answer nor its time tells who bought. Then one mail, in the asker's language,
 *   tells about each of the newest paid, unrefunded orders given with that address (at most
 *   `LOST_ORDERS_MAX`; an unused code past its year, `BUYER_UNUSED_KEPT_MS`, is no longer one):
 *   - **unused:** a one-time link `/buy/lost/new?t=` (32 random bytes; the row keeps their SHA-256
 *     in `lostTokenHash` and the time in `lostLinkAt`), good for `LOST_LINK_MS`; a later mail's
 *     link replaces it;
 *   - **used:** the day a TV used the code, and where that TV shows the licence;
 *   - **closed with no licence:** replaced or refunded.
 *
 *   No such order: no mail. Limits: per caller address (429), and per email address (past it:
 *   no mail, and the newest mail's links stay good until the next may go).
 * - `POST /v1/licence/lost/new?t=`: the page's button (mail scanners open links, so opening one
 *   never makes a code). `reissueLostCode` spends the link under the order's lock, inside the
 *   reissue's transaction, so a double press makes one code: 200 `{ code, product }` (the page
 *   shows the code once; it is mailed too, after the answer); 409 `{ error: 'conflict', reason }`,
 *   `used` (a TV used the code, or the other press made the new one) or `refunded`; 404 for a link
 *   that isn't a live one.
 *
 * Same origin only (no CORS header), `cache-control: no-store`. Until step 34 picks a mail
 * provider, `mailSetup()` throws on Vercel and both routes answer 503. Only an error's kind
 * reaches the log: never an address, a token or a code.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { WebProduct } from '@lablo/protocol';
import type { Company } from '@lablo/protocol/legal-common';
import type { PrismaClient } from '../generated/prisma/client';
import { LOST_LINK_HOURS, LOST_TOKEN } from '../lost/flow';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { LOCALES } from '../phone/lang';
import type { BuyerLinks, BuyerMailDeps } from './buyer-mail';
import { BUYER_MAIL_LIMITS, BUYER_UNUSED_KEPT_MS, buyerLinks, buyerStopToken, CODE_MAIL_WORDS, codeMail, companyLines } from './buyer-mail';
import { saleCompany } from './company';
import { errorKind } from './health';
import { apiError, callerKey, json, otherSiteRefused, readBody } from './http';
import { newVoucherCode } from './licence';
import type { Mail } from './mail';
import type { RateLimiter } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { reissueLostCode } from './reissue';
import type { SubscribeRequest } from './subscribe';
import { SUBSCRIBE_BODY_MAX_BYTES, subscribeRequestSchema } from './subscribe';

// The link's token shape and how long it works: the pages' module holds them (step 87e2), so the browser checks a link as this does.
export { LOST_LINK_HOURS, LOST_TOKEN };
export const LOST_LINK_MS = LOST_LINK_HOURS * 3_600_000;
/** The most orders one mail tells about: the newest paid. */
export const LOST_ORDERS_MAX = 5;

/** b64url(SHA-256) of a lost-code token: what the row keeps. */
export function lostTokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('base64url');
}

/** French's no-break space before a colon. */
const NB = String.fromCharCode(0xa0);

/** A date in full in the mail's language (its digits are the locale's), in UTC. */
export function endDate(lang: Lang, at: number): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at);
}

interface LostWords {
  readonly subject: string;
  /** Before the orders. */
  readonly found: string;
  /** An order's first line: `{product}` and the day it was paid, `{date}`. */
  readonly bought: string;
  /** No TV used its code: before the link; `{hours}` is how long it is good. */
  readonly unused: string;
  /** A TV used its code on `{date}`; the TV's own words for where the licence shows. */
  readonly used: string;
  /** Its code is closed with no licence. */
  readonly closed: string;
  readonly notYou: string;
}

/**
 * The lost-code mail's own words, plain text, per language (decision 16). The greeting, the stop
 * line and the signature are the code mail's (`CODE_MAIL_WORDS`); the products are the buy page's;
 * "Settings › Licence" is the TV's (`settings.title`, `settings.licence`). Each Arabic line starts
 * with an Arabic letter; dates are written in full, in UTC (`endDate`); the links stand on their
 * own lines.
 */
export const LOST_WORDS: Readonly<Record<Lang, LostWords>> = {
  en: {
    subject: 'Your Lablo codes',
    found: 'Someone asked for the Lablo codes bought with this address. This is what we found:',
    bought: '{product}, bought on {date}:',
    unused: 'No TV has used this code yet. To get a new code in its place (the old one then stops working), open this link within {hours} hours and press the button:',
    used: 'A TV used this code on {date}. The licence belongs to that TV or to its Lablo code: look there in Settings › Licence.',
    closed: 'This code was replaced or refunded.',
    notYou: 'If you didn’t ask for this, ignore this mail: nothing changes.',
  },
  ar: {
    subject: 'رموز لابلو الخاصة بك',
    found: 'طلب أحدهم رموز لابلو المشتراة بهذا العنوان. هذا ما وجدناه:',
    bought: '{product}، اشتُري في {date}:',
    unused: 'لم يستخدم أي تلفاز هذا الرمز بعد. لتحصل على رمز جديد بدلًا منه (ويتوقف القديم عن العمل)، افتح هذا الرابط خلال {hours} ساعة واضغط الزر:',
    used: 'استخدم تلفاز هذا الرمز في {date}. الترخيص تابع لذلك التلفاز أو لرمز لابلو الخاص به: ابحث عنه هناك في الإعدادات › الترخيص.',
    closed: 'استُبدل هذا الرمز أو استُرد ثمنه.',
    notYou: 'إن لم تطلب هذا، فتجاهل هذه الرسالة: لن يتغير شيء.',
  },
  // French and Spanish: drafts for the native reviewer, with the site's catalogs (84h).
  fr: {
    subject: 'Vos codes Lablo',
    found: `Quelqu’un a demandé les codes Lablo achetés avec cette adresse. Voici ce que nous avons trouvé${NB}:`,
    bought: `{product}, achat du {date}${NB}:`,
    unused: `Aucune télé n’a encore utilisé ce code. Pour obtenir un nouveau code à sa place (l’ancien cessera de fonctionner), ouvrez ce lien dans les {hours} heures et appuyez sur le bouton${NB}:`,
    used: `Une télé a utilisé ce code le {date}. La licence appartient à cette télé ou à son code Lablo${NB}: regardez-y dans Paramètres › Licence.`,
    closed: 'Ce code a été remplacé ou remboursé.',
    notYou: `Si vous n’avez rien demandé, ignorez ce courriel${NB}: rien ne change.`,
  },
  es: {
    subject: 'Sus códigos de Lablo',
    found: 'Alguien pidió los códigos de Lablo comprados con esta dirección. Esto es lo que encontramos:',
    bought: '{product}, compra del {date}:',
    unused: 'Ningún televisor ha usado este código todavía. Para obtener un código nuevo en su lugar (el anterior dejará de funcionar), abra este enlace dentro de {hours} horas y presione el botón:',
    used: 'Un televisor usó este código el {date}. La licencia pertenece a ese televisor o a su código Lablo: búsquela allí en Configuración › Licencia.',
    closed: 'Este código fue reemplazado o reembolsado.',
    notYou: 'Si usted no pidió esto, ignore este correo electrónico: nada cambia.',
  },
};

/** What the lost-code mail says about one order. */
export type LostItem = { readonly product: WebProduct; readonly paidAt: number } & (
  | { readonly state: 'unused'; readonly link: string }
  | { readonly state: 'used'; readonly usedAt: number }
  | { readonly state: 'closed' }
);

/** The lost-code mail to `to`, about `items` (the newest paid first). */
export function lostMail(to: string, lang: Lang, items: readonly LostItem[], links: BuyerLinks, company: Company | null = null): Mail {
  const words = LOST_WORDS[lang];
  const shared = CODE_MAIL_WORDS[lang];
  const lines = [shared.hello, '', words.found, ''];
  for (const item of items) {
    lines.push(words.bought.replace('{product}', t(lang, `buy.${item.product}`)).replace('{date}', endDate(lang, item.paidAt)));
    if (item.state === 'unused') lines.push(words.unused.replace('{hours}', String(LOST_LINK_HOURS)), item.link);
    else if (item.state === 'used') lines.push(words.used.replace('{date}', endDate(lang, item.usedAt)));
    else lines.push(words.closed);
    lines.push('');
  }
  lines.push(words.notYou, '', shared.stop, links.stop, '', ...companyLines(company), shared.sign, '');
  return {
    to,
    subject: words.subject,
    text: lines.join('\n'),
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

/** An order the lost-code mail may tell about, as `lostRows` reads it. */
export interface LostRow {
  /** Its `BuyerMail` row. */
  readonly id: string;
  readonly kind: WebProduct;
  readonly paidAt: Date;
  /** Its code's voucher's uses: 0 while it is unused. */
  readonly uses: number;
  /** When a TV first used its code; null when none did. */
  readonly usedAt: Date | null;
}

/**
 * The newest `LOST_ORDERS_MAX` paid, unrefunded orders given with `email`, leaving out an unused
 * code paid `BUYER_UNUSED_KEPT_MS` or more ago (the daily sweep's, `sweepBuyerMails`), and an order
 * from before decision 20 (`pass`: the site sells only `WEB_PRODUCTS`, and has no words for it).
 */
export function lostRows(client: PrismaClient, email: string, now: number): Promise<LostRow[]> {
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  return client.$queryRaw<LostRow[]>`
    SELECT b."id", o."kind", o."paidAt", v."uses",
           (SELECT min(l."createdAt") FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash") AS "usedAt"
    FROM "BuyerMail" AS b
    JOIN "WebOrder" AS o ON o."id" = b."orderId"
    JOIN "Voucher" AS v ON v."codeHash" = o."codeHash"
    WHERE b."email" = ${email} AND o."paidAt" IS NOT NULL AND o."refundedAt" IS NULL
      AND o."kind" IN ('one', 'home')
      AND (o."paidAt" > ${new Date(now - BUYER_UNUSED_KEPT_MS)}::timestamp(3)
        OR EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash"))
    ORDER BY o."paidAt" DESC, b."id" LIMIT ${LOST_ORDERS_MAX}`;
}

export interface LostDeps extends BuyerMailDeps {
  readonly now: () => number;
  readonly random: (n: number) => Uint8Array;
  /** Runs work after the answer has gone: `after()` from `next/server` in the routes; tests hold it. */
  readonly later: (task: () => Promise<void>) => void;
}

/** The routes' dependencies: the mail route's, the clock, the random bytes and `later`. */
export function lostDeps(base: BuyerMailDeps, later: LostDeps['later']): LostDeps {
  return { ...base, now: Date.now, random: (n) => new Uint8Array(randomBytes(n)), later };
}

/** What an ask did after its answer: `sent`, `none` (no order to tell about), `limited` (the address's mails for the day went), `failed` (logged by its kind). */
export type LostOutcome = 'sent' | 'none' | 'limited' | 'failed';

/** The work of an ask, after its answer: never throws. */
export async function mailLostCodes(deps: Pick<LostDeps, 'db' | 'limiter' | 'rateSecret' | 'mail' | 'now' | 'random'>, ask: SubscribeRequest, origin: string): Promise<LostOutcome> {
  try {
    const client = deps.db();
    const now = deps.now();
    const rows = await lostRows(client, ask.email, now);
    if (rows.length === 0) return 'none';
    const { lostMail: perAddress } = BUYER_MAIL_LIMITS;
    if (!(await deps.limiter.limit(rateKey(perAddress.scope, ask.email, deps.rateSecret), perAddress.rule)).ok) return 'limited';
    const items: LostItem[] = [];
    for (const row of rows) {
      const order = { product: row.kind, paidAt: row.paidAt.getTime() };
      if (row.usedAt !== null) {
        items.push({ ...order, state: 'used', usedAt: row.usedAt.getTime() });
      } else if (row.uses > 0) {
        items.push({ ...order, state: 'closed' });
      } else {
        const token = Buffer.from(deps.random(32)).toString('base64url');
        // A row a refund deleted meanwhile changes nothing: its link answers 404.
        await client.buyerMail.updateMany({ where: { id: row.id }, data: { lostTokenHash: lostTokenHash(token), lostLinkAt: new Date(now) } });
        items.push({ ...order, state: 'unused', link: `${origin}/buy/lost/new?t=${token}&lang=${ask.lang}` });
      }
    }
    const links = buyerLinks(origin, ask.lang, buyerStopToken(rows[0]!.id, deps.mail.secret));
    await deps.mail.sender.send(lostMail(ask.email, ask.lang, items, links, saleCompany()));
    return 'sent';
  } catch (error) {
    console.error(`buyer mail: the lost-code mail failed (${errorKind(error)})`);
    return 'failed';
  }
}

/** Another site's page is refused (403), then the caller past its limit (429); null to go ahead. */
async function callerLimit(limiter: RateLimiter, request: Request, rateSecret: string, which: 'lost' | 'lostPress'): Promise<Response | null> {
  const otherSite = otherSiteRefused(request);
  if (otherSite !== null) return otherSite;
  const { scope, rule } = BUYER_MAIL_LIMITS[which];
  const decision = await limiter.limit(rateKey(scope, callerKey(request.headers), rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { 'retry-after': retryAfterSeconds(decision) });
}

/** `POST /v1/licence/lost`: 202 and `{}` for any well-formed body; the mail, if any, after the answer. */
export async function postLostCode(deps: LostDeps, request: Request): Promise<Response> {
  const limited = await callerLimit(deps.limiter, request, deps.rateSecret, 'lost');
  if (limited !== null) return limited;
  const body = await readBody(request, SUBSCRIBE_BODY_MAX_BYTES, subscribeRequestSchema);
  if (!body.ok) return body.response;
  const origin = deps.mail.origin ?? new URL(request.url).origin;
  deps.later(async () => {
    await mailLostCodes(deps, body.value, origin);
  });
  return json({}, 202);
}

interface LinkRow {
  readonly id: string;
  readonly email: string;
  readonly lang: Lang;
  readonly gift: boolean;
  readonly orderId: string;
  readonly kind: WebProduct;
}

/** `POST /v1/licence/lost/new?t=`: the new code (200), 409 when it can't be replaced, 404 for a link that isn't a live one. */
export async function postLostNew(deps: LostDeps, request: Request): Promise<Response> {
  const limited = await callerLimit(deps.limiter, request, deps.rateSecret, 'lostPress');
  if (limited !== null) return limited;
  const token = new URL(request.url).searchParams.get('t') ?? '';
  if (!LOST_TOKEN.test(token)) return apiError(404, 'not_found');
  const now = deps.now();
  const tokenHash = lostTokenHash(token);
  const since = new Date(now - LOST_LINK_MS);
  const [row] = await deps.db().$queryRaw<LinkRow[]>`
    SELECT b."id", b."email", b."lang", b."gift", b."orderId", o."kind"
    FROM "BuyerMail" AS b JOIN "WebOrder" AS o ON o."id" = b."orderId"
    WHERE b."lostTokenHash" = ${tokenHash} AND b."lostLinkAt" > ${since}::timestamp(3) AND o."kind" IN ('one', 'home')`;
  if (row === undefined) return apiError(404, 'not_found');
  const code = newVoucherCode(deps.random);
  const outcome = await reissueLostCode(deps.db(), row.orderId, code, now, { tokenHash, since });
  if (outcome === 'used' || outcome === 'refunded') return json({ error: 'conflict', reason: outcome }, 409);
  // `none` and `unpaid`: the order went or was never paid (no link is mailed for one).
  if (outcome !== 'reissued') return apiError(404, 'not_found');
  const origin = deps.mail.origin ?? new URL(request.url).origin;
  const { mail } = deps;
  deps.later(async () => {
    try {
      const links = buyerLinks(origin, row.lang, buyerStopToken(row.id, mail.secret));
      await mail.sender.send(codeMail(row.email, row.lang, { code, product: row.kind, gift: row.gift, replaced: true }, links, saleCompany()));
    } catch (error) {
      console.warn(`buyer mail: the new code's mail failed (${errorKind(error)}); the page showed the code`);
    }
  });
  return json({ code, product: row.kind }, 200);
}
