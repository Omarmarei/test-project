/**
 * A buyer's reminders (decision 16, RELAY step 87d): one mail 30 days and another 7 days before a
 * pass bought for oneself ends, sent by the daily job (`daily.ts`). The code mail promised them.
 *
 * - **About whom:** the rows of paid, not refunded passes bought for oneself (no gift) whose code a
 *   TV used, and a household's confirmed rows (a TV-store buyer's, step 87f). Each run follows the
 *   licence to its owner as it is that day (`WebOrder.codeHash` → `Licence.voucherHash` → its
 *   `householdId`, else its `tvIdHash`: a TV that joins a household moves its licences there) and
 *   takes what the owner's licences add up to (`ownerLicence`): the end of its passes stacked, so
 *   a second pass moves the end a year on. Nothing for a gift, a One or Home code, a refund or a code
 *   no TV used, nor for an owner with a licence that never ends.
 * - **When:** 8 to 30 days left, the 30-day mail; 7 days or fewer, the 7-day mail (`reminderStage`).
 *   A day the cron missed is caught up the next day, in the stage it is in then (never both). A
 *   renewal moves the end, so both are due again before the new one. Times and dates are UTC.
 * - **Once:** a mail is claimed in `BuyerReminder` before it is sent (the owner, the address's
 *   keyed hash, the end, the stage), so two rows about one owner with one address (two passes, or a
 *   pass and the household's own row) and two runs at once send one mail. A claim made under the
 *   owner's earlier name (the TV's, before it joined a household) counts too. A refused send
 *   deletes its claim, and the next run tries again.
 * - **The words** (`REMINDER_WORDS`, plain text) are in the language of the newest row with that
 *   address; the mail carries that row's stop link and says to delete it if it isn't yours.
 *
 * The sweeps (decision 16's retention): those rows go 30 days after the owner's stacked end, or at
 * once when the owner has a licence that never ends or none left (no reminder will be sent about them),
 * but never before the row's code mail went; the claims go once their end has passed. A
 * household's unconfirmed rows are step 87f's.
 */
import type { Licence } from '@lablo/protocol';
import type { PrismaClient } from '../generated/prisma/client';
import type { Lang } from '../phone/lang';
import { LOCALES } from '../phone/lang';
import type { BuyerLinks } from './buyer-mail';
import { buyerLinks, buyerStopToken, CODE_MAIL_WORDS } from './buyer-mail';
import { errorKind } from './health';
import { ownerLicence } from './licence';
import type { Mail, MailSetup } from './mail';
import { recipientHash } from './mail-token';

const DAY_MS = 86_400_000;

/** The reminders, by the days before the end they are sent: the 30-day mail, then the 7-day one. */
export const REMINDER_STAGES = [30, 7] as const;
export type ReminderStage = (typeof REMINDER_STAGES)[number];

/** How long a row about a pass is kept after the owner's stacked end. */
export const BUYER_ENDED_KEPT_MS = 30 * DAY_MS;

/** The reminder due with `left` ms before the end: 7 with 7 days or fewer, 30 with 30 or fewer; none once it has ended. */
export function reminderStage(left: number): ReminderStage | null {
  if (left <= 0 || left > 30 * DAY_MS) return null;
  return left <= 7 * DAY_MS ? 7 : 30;
}

/** French's no-break space before a colon. */
const NB = String.fromCharCode(0xa0);

interface ReminderWords {
  /** The subject; `{date}` is the end's date. */
  readonly subject: string;
  /** The first line; `{date}` is the end's date. */
  readonly ends: string;
  /** The 7-day mail's own line. */
  readonly last: string;
  /** Before the buy page's link. */
  readonly renew: string;
  readonly notYours: string;
}

/**
 * The reminders' own words, plain text, per language (decision 16). The greeting, the stop line
 * and the signature are the code mail's (`CODE_MAIL_WORDS`). Each Arabic line starts with an
 * Arabic letter; the date is written with the site's digits (`LOCALES`, ADR-011); the links stand
 * on their own lines.
 */
export const REMINDER_WORDS: Readonly<Record<Lang, ReminderWords>> = {
  en: {
    subject: 'Your Lablo pass ends on {date}',
    ends: 'The Lablo pass on your TV ends on {date}.',
    last: 'This is the last reminder.',
    renew: 'To keep using Lablo after that, buy another pass and type its code on the same TV: its year starts when this one ends.',
    notYours: 'If this isn’t yours, delete this mail.',
  },
  ar: {
    subject: 'ينتهي ترخيص لابلو في {date}',
    ends: 'ينتهي ترخيص لابلو على تلفازك في {date}.',
    last: 'هذا آخر تذكير.',
    renew: 'لتواصل استخدام لابلو بعد ذلك، اشترِ ترخيصًا آخر واكتب رمزه على التلفاز نفسه: تبدأ سنته عند انتهاء هذا الترخيص.',
    notYours: 'إن لم تكن هذه الرسالة لك، فاحذفها.',
  },
  // French and Spanish: drafts for the native reviewer, with the site's catalogs (84h).
  fr: {
    subject: 'Votre passe Lablo se termine le {date}',
    ends: 'Le passe Lablo de votre télé se termine le {date}.',
    last: 'Ceci est le dernier rappel.',
    renew: `Pour continuer à utiliser Lablo ensuite, achetez un autre passe et entrez son code sur la même télé${NB}: son année commence à la fin de celui-ci.`,
    notYours: 'Si ce courriel ne vous concerne pas, supprimez-le.',
  },
  es: {
    subject: 'Su pase de Lablo termina el {date}',
    ends: 'El pase de Lablo de su televisor termina el {date}.',
    last: 'Este es el último recordatorio.',
    renew: 'Para seguir usando Lablo después, compre otro pase e ingrese su código en el mismo televisor: su año empieza cuando termine este.',
    notYours: 'Si este correo electrónico no es para usted, elimínelo.',
  },
};

/** The end's date in `lang`, in UTC, with the site's digits. */
export function endDate(lang: Lang, endsAt: number): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(endsAt);
}

export interface ReminderLinks extends BuyerLinks {
  /** The buy page, in the mail's language. */
  readonly buy: string;
}

/** The links a reminder about row `stop`'s purchase carries, on `origin`. */
export function reminderLinks(origin: string, lang: Lang, stop: string): ReminderLinks {
  return { ...buyerLinks(origin, lang, stop), buy: `${origin}/buy?lang=${lang}` };
}

/** The reminder to `to`: stage `stage` of a pass that ends at `endsAt`. */
export function reminderMail(to: string, lang: Lang, stage: ReminderStage, endsAt: number, links: ReminderLinks): Mail {
  const words = REMINDER_WORDS[lang];
  const shared = CODE_MAIL_WORDS[lang];
  const date = endDate(lang, endsAt);
  const text = [
    shared.hello,
    '',
    words.ends.replace('{date}', date),
    ...(stage === 7 ? [words.last] : []),
    '',
    words.renew,
    links.buy,
    '',
    words.notYours,
    '',
    shared.stop,
    links.stop,
    '',
    shared.sign,
    '',
  ].join('\n');
  return {
    to,
    subject: words.subject.replace('{date}', date),
    text,
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

/** A row a reminder or the sweep may be about, with its licence's owner as it is now. */
export interface OwnedRow {
  readonly id: string;
  readonly email: string;
  readonly lang: Lang;
  readonly owner: string;
  /** Whether `owner` is a household (else a TV's `tvIdHash`). */
  readonly household: boolean;
}

/**
 * The rows whose owner's licences may call for a reminder now or for the sweep, the newest first:
 * the order rows of used passes bought for oneself and the households' confirmed rows, where the
 * owner has a licence that never ends (any kind but a pass) or none, or its latest pass ends at most 30 days from now (the
 * stacked end is never before it) and could still run past now (the stacked end is never after the
 * latest start plus every pass's length). The others can't be due, so their owners aren't read.
 */
export function ownedRows(client: PrismaClient, now: number): Promise<OwnedRow[]> {
  // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
  return client.$queryRaw<OwnedRow[]>`
    WITH owned AS (
      SELECT b."id", b."email", b."lang", b."createdAt",
             COALESCE(l."householdId", l."tvIdHash") AS "owner", l."householdId" IS NOT NULL AS "household"
      FROM "BuyerMail" AS b
      JOIN "WebOrder" AS o ON o."id" = b."orderId"
      JOIN "Licence" AS l ON l."voucherHash" = o."codeHash" AND l."refundedAt" IS NULL
      WHERE NOT b."gift" AND o."kind" = 'pass' AND o."paidAt" IS NOT NULL AND o."refundedAt" IS NULL
      UNION ALL
      SELECT b."id", b."email", b."lang", b."createdAt", b."householdId", true
      FROM "BuyerMail" AS b
      WHERE b."householdId" IS NOT NULL AND b."confirmedAt" IS NOT NULL
    ), ends AS (
      SELECT COALESCE(l."householdId", l."tvIdHash") AS "owner",
             bool_or(l."kind" <> 'pass') AS "forever",
             max(l."until") AS "latest",
             max(l."createdAt") + sum(GREATEST(l."until" - l."createdAt", interval '0')) AS "longest"
      FROM "Licence" AS l
      WHERE l."refundedAt" IS NULL
        AND (l."householdId" IN (SELECT "owner" FROM owned) OR l."tvIdHash" IN (SELECT "owner" FROM owned))
      GROUP BY 1
    )
    SELECT w."id", w."email", w."lang", w."owner", w."household"
    FROM owned AS w LEFT JOIN ends AS e ON e."owner" = w."owner"
    WHERE e."owner" IS NULL OR e."forever"
      OR e."latest" <= ${new Date(now - BUYER_ENDED_KEPT_MS)}::timestamp(3)
      OR (e."latest" <= ${new Date(now + 30 * DAY_MS)}::timestamp(3) AND e."longest" > ${new Date(now)}::timestamp(3))
    ORDER BY w."createdAt" DESC, w."id"`;
}

/** What each owner's licences add up to, whatever the date (`ownerLicence`), or null with none. */
export async function ownerEnds(client: PrismaClient, rows: readonly OwnedRow[]): Promise<ReadonlyMap<string, Licence | null>> {
  const ends = new Map<string, Licence | null>();
  for (const row of rows) {
    if (!ends.has(row.owner)) ends.set(row.owner, await ownerLicence(client, [row.household ? { householdId: row.owner } : { tvIdHash: row.owner }]));
  }
  return ends;
}

/** A reminder to send: to the row's address, about its owner's end. */
export interface DueReminder {
  readonly row: OwnedRow;
  readonly recipientHash: string;
  readonly endsAt: number;
  readonly stage: ReminderStage;
}

const claimKey = (hash: string, endsAt: number, stage: ReminderStage): string => `${hash} ${endsAt} ${stage}`;

/**
 * The reminders due at `now`, one per address, end and stage (the newest row's), leaving out those
 * claimed already under any owner: a claim made before a TV joined a household still counts.
 */
export async function dueReminders(client: PrismaClient, rows: readonly OwnedRow[], ends: ReadonlyMap<string, Licence | null>, now: number, secret: string): Promise<DueReminder[]> {
  const wanted: DueReminder[] = [];
  for (const row of rows) {
    const licence = ends.get(row.owner) ?? null;
    if (licence === null || licence.kind !== 'pass') continue;
    const stage = reminderStage(licence.until - now);
    if (stage !== null) wanted.push({ row, recipientHash: recipientHash(row.email, secret), endsAt: licence.until, stage });
  }
  if (wanted.length === 0) return [];
  const claimed = await client.buyerReminder.findMany({ where: { recipientHash: { in: [...new Set(wanted.map((due) => due.recipientHash))] } }, select: { recipientHash: true, endsAt: true, stage: true } });
  const seen = new Set(claimed.map((claim) => claimKey(claim.recipientHash, claim.endsAt.getTime(), claim.stage as ReminderStage)));
  const due: DueReminder[] = [];
  for (const reminder of wanted) {
    const key = claimKey(reminder.recipientHash, reminder.endsAt, reminder.stage);
    if (seen.has(key)) continue;
    seen.add(key);
    due.push(reminder);
  }
  return due;
}

/** What the reminder's send did: `sent`; `none` (another run claimed it first); `failed` (the claim deleted: the next run tries again). */
export type ReminderOutcome = 'sent' | 'none' | 'failed';

/** What sending needs besides the mail setup: the database and the clock. */
export interface ReminderDeps {
  readonly db: () => PrismaClient;
  readonly now: () => number;
}

/**
 * Claims `due` (an insert that does nothing when the claim exists: two runs at once send one mail),
 * then sends it with `setup`; a refused send deletes the claim and logs the error's kind only. The
 * links are on the mail setup's origin, else `origin`.
 */
export async function sendReminder(deps: ReminderDeps, setup: MailSetup, due: DueReminder, origin: string): Promise<ReminderOutcome> {
  const client = deps.db();
  const claim = { owner: due.row.owner, recipientHash: due.recipientHash, endsAt: new Date(due.endsAt), stage: due.stage };
  const made = await client.buyerReminder.createMany({ data: [{ ...claim, sentAt: new Date(deps.now()) }], skipDuplicates: true });
  if (made.count === 0) return 'none';
  try {
    const links = reminderLinks(setup.origin ?? origin, due.row.lang, buyerStopToken(due.row.id, setup.secret));
    await setup.sender.send(reminderMail(due.row.email, due.row.lang, due.stage, due.endsAt, links));
  } catch (error) {
    await client.buyerReminder.deleteMany({ where: claim });
    console.warn(`buyer mail: a reminder failed (${errorKind(error)}); it is tried again`);
    return 'failed';
  }
  return 'sent';
}

/**
 * Deletes at most `max` of `rows` no reminder will be sent about any more: 30 days after the
 * owner's stacked end (`BUYER_ENDED_KEPT_MS`), or at once when the owner has a licence that never ends or
 * none left; never while the row's code mail is still due (its sealed code kept). How many went.
 */
export async function sweepEndedRows(client: PrismaClient, rows: readonly OwnedRow[], ends: ReadonlyMap<string, Licence | null>, now: number, max: number): Promise<number> {
  const ended = rows.filter((row) => {
    const licence = ends.get(row.owner) ?? null;
    return licence === null || licence.kind !== 'pass' || licence.until + BUYER_ENDED_KEPT_MS <= now;
  });
  if (ended.length === 0) return 0;
  return (await client.buyerMail.deleteMany({ where: { id: { in: ended.slice(0, max).map((row) => row.id) }, sealedCode: null } })).count;
}

/** Deletes at most `max` claims whose end has passed: no reminder is sent about an end that has come. How many went. */
export function sweepReminderClaims(client: PrismaClient, now: number, max: number): Promise<number> {
  return client.$executeRaw`
    DELETE FROM "BuyerReminder" WHERE ("owner", "recipientHash", "endsAt", "stage") IN (
      SELECT "owner", "recipientHash", "endsAt", "stage" FROM "BuyerReminder"
      WHERE "endsAt" <= ${new Date(now)}::timestamp(3)
      ORDER BY "endsAt" LIMIT ${max}
    )`;
}
