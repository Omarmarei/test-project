/**
 * The desk's reissue and code mail (RELAY step 94b3; docs/design/admin-panel.md "### 2. Find and
 * support desk"), through the site's own functions:
 *
 * - **Reissue:** `reissueOrderCodeIn` (`src/server/reissue.ts`) in the panel's transaction, which
 *   throws `CountChanged` (rolling back) when the order can no longer be reissued or its buyer rows
 *   differ from the preview's count. The new code goes out, when Omar asks, the way "Lost your
 *   code?" sends one (`codeMail` with `replaced: true`): not sealed, and whatever the order's age
 *   (the code mail's delivery only takes orders paid in the last 7 days, and thanks the buyer).
 * - **Resend:** `deliverCodeMail`, the site's delivery, for a buyer row that still holds its sealed
 *   code. It claims the row as the site's own run would, so the two never mail it twice.
 *
 * The mail setup is the site's (`createMailSetup` with `meter: false`); the panel's own code still
 * makes no request (CLAUDE.md "Package boundaries").
 */
import type { WebProduct } from '@lablo/protocol';
import { WEB_PRODUCTS } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import type { Lang } from '../src/phone/lang';
import { isLang } from '../src/phone/lang';
import type { CodeMailOutcome } from '../src/server/buyer-mail';
import { buyerLinks, buyerStopToken, CODE_MAIL_CLAIM_MS, CODE_MAIL_RETRY_MS, codeMail, deliverCodeMail } from '../src/server/buyer-mail';
import { errorKind } from '../src/server/health';
import type { MailSetup } from '../src/server/mail';
import { reissueOrderCodeIn } from '../src/server/reissue';
import type { MainTx } from './licence-admin';
import { CountChanged } from './licence-admin';

export type { CodeMailOutcome } from '../src/server/buyer-mail';
export type { Mail, MailSender, MailSetup } from '../src/server/mail';
export { createMailSetup, isMemorySender } from '../src/server/mail';
export { newVoucherCode } from '../src/server/licence';
/** The buyer row's seal (the panel's tests seal a code as the payment does). */
export { sealCode } from '../src/server/seal';

/** The site's origin for a mail's links when the setup has none (development and tests: apps/web's `next dev`). */
export const DEV_SITE_ORIGIN = 'http://localhost:3000';

/** What a reissue changes: the order's code (1), and its buyer row's sealed code and link (0 or 1). */
// A type alias, not an interface: the panel keeps it as a `Record<string, number>` (step 94b2).
export type ReissueCounts = {
  readonly codes: number;
  readonly buyerRows: number;
};

/** What reissuing `orderId`'s code would change now (the panel's preview; `reissueRefusal` says first whether it can be). */
export async function reissueScope(client: PrismaClient, orderId: string): Promise<ReissueCounts> {
  return { codes: 1, buyerRows: await client.buyerMail.count({ where: { orderId } }) };
}

/**
 * Replaces `orderId`'s code with `code` in the caller's transaction (`reissueOrderCodeIn`). An
 * order that can't be reissued any more (refunded, its code used or closed meanwhile) or a buyer
 * row count other than `expected`'s throws `CountChanged`, so nothing is written.
 */
export async function reissueOrderIn(tx: MainTx, orderId: string, code: string, now: number, expected: ReissueCounts): Promise<ReissueCounts> {
  const done = await reissueOrderCodeIn(tx, orderId, code, now);
  const codes = done.outcome === 'reissued' ? 1 : 0;
  if (codes !== expected.codes) throw new CountChanged('codes', expected.codes, codes);
  if (done.buyerRows !== expected.buyerRows) throw new CountChanged('buyerRows', expected.buyerRows, done.buyerRows);
  return { codes, buyerRows: done.buyerRows };
}

/** What a mail did: `sent`, `none` (no address was given with the order) or `failed` (logged by its kind only). */
export type DeskMailOutcome = 'sent' | 'none' | 'failed';

/**
 * Mails a reissued `code` to the address given with `orderId`, in the buyer's language, as "Lost
 * your code?" does (`replaced: true`). Never throws.
 */
export async function mailReplacedCode(client: PrismaClient, setup: MailSetup, orderId: string, code: string): Promise<DeskMailOutcome> {
  try {
    const row = await client.buyerMail.findUnique({ where: { orderId }, select: { id: true, email: true, lang: true, gift: true, order: { select: { kind: true } } } });
    const kind = row?.order?.kind;
    if (row === null || kind === undefined || !(WEB_PRODUCTS as readonly string[]).includes(kind)) return 'none';
    const lang: Lang = isLang(row.lang) ? row.lang : 'en';
    const links = buyerLinks(setup.origin ?? DEV_SITE_ORIGIN, lang, buyerStopToken(row.id, setup.secret));
    await setup.sender.send(codeMail(row.email, lang, { code, product: kind as WebProduct, gift: row.gift, replaced: true }, links));
    return 'sent';
  } catch (error) {
    console.warn(`admin mail: the new code's mail failed (${errorKind(error)}); the panel showed the code`);
    return 'failed';
  }
}

/**
 * The buyer rows a resend would mail now (0 or 1): those `deliverCodeMail` would claim (a sealed
 * code kept, no delivery holding it, the order paid in the last 7 days and not refunded).
 */
export async function resendScope(client: PrismaClient, orderId: string, now: number): Promise<number> {
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  const [row] = await client.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM "BuyerMail" AS b JOIN "WebOrder" AS o ON o."id" = b."orderId"
    WHERE b."orderId" = ${orderId} AND b."sealedCode" IS NOT NULL
      AND (b."mailedAt" IS NULL OR b."mailedAt" <= ${new Date(now - CODE_MAIL_CLAIM_MS)}::timestamp(3))
      AND o."paidAt" IS NOT NULL AND o."refundedAt" IS NULL
      AND o."paidAt" > ${new Date(now - CODE_MAIL_RETRY_MS)}::timestamp(3)
      AND o."kind" IN ('one', 'home')`;
  return row?.n ?? 0;
}

/** Delivers `orderId`'s code mail now through the site's own delivery (a failure adds to `mailTries`, as the site's run does). */
export function resendCodeMail(client: PrismaClient, setup: MailSetup, orderId: string, now: number): Promise<CodeMailOutcome> {
  return deliverCodeMail({ db: () => client, mail: () => setup, now: () => now }, orderId, DEV_SITE_ORIGIN);
}
