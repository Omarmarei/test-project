/**
 * The desk's compliance actions (RELAY step 94b4; docs/design/admin-panel.md "### 10. Compliance"):
 *
 * - **Erase a household:** in one transaction, from the household's lock (the one a sync push and
 *   a redeem take) to the end: its sync blobs through the site's blob store (R2 in production), then
 *   its `SyncSlot`s, its buyer rows (its own and those of the website orders whose codes gave its
 *   licences: left behind, the sweep would no longer see them as used and keep them 365 days), its
 *   `BuyerReminder`s, its `PaymentStart`, its licences, its seats, and the household. `Trial`,
 *   `WebOrder` and `Voucher` rows stay, and so do its `PaymentIssue`s without its id or its TVs'
 *   (step 94c3b). With the lock held to the end, a push in between can't leave a blob no row
 *   names. A frozen household is refused: unfreeze it first.
 * - **Forget an email:** `forgetBuyerEmail`'s two deletions (its buyer rows, and the reminders
 *   claimed for its keyed hash), counted, plus its `Subscriber` row.
 * - **What we hold about an email:** read only; never a sealed code or a token's hash.
 *
 * Each write takes the preview's counts and throws `CountChanged` (rolling back) on a difference.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import type { BlobStore } from '../src/server/blob-store';
import { MemoryBlobStore } from '../src/server/blob-store';
import { recipientHash } from '../src/server/mail-token';
import { R2BlobStore } from '../src/server/r2-blob-store';
import { r2ConfigFrom } from '../src/server/services';
import { syncBlobKey } from '../src/server/sync';
import type { MainTx } from './licence-admin';
import { CountChanged } from './licence-admin';

export type { BlobStore } from '../src/server/blob-store';
export { MemoryBlobStore } from '../src/server/blob-store';
export { recipientHash } from '../src/server/mail-token';
export { normalEmail } from '../src/subscribe/email';

type Client = PrismaClient | MainTx;
type Env = Readonly<Record<string, string | undefined>>;

const DAY_MS = 86_400_000;
/** A payment started this recently may still be paid: its message would find no household (404) and come again every 30 minutes. */
export const ERASE_PAYMENT_WINDOW_MS = 7 * DAY_MS;
/** How long an erase's one transaction may take, its blob deletions included (Prisma's default is 5 s). */
export const ERASE_TIMEOUT_MS = 30_000;

/**
 * The site's blob store for the panel's env: R2 when its four values are set (an error naming the
 * rest when only some are), none on Vercel without them, and the memory store elsewhere
 * (development and tests). Built from `r2ConfigFrom` alone: `services()` would also want Upstash.
 */
export function blobStoreFrom(env: Env): BlobStore | null {
  const r2 = r2ConfigFrom(env);
  if (r2 !== null) return new R2BlobStore(r2);
  return env.VERCEL !== undefined && env.VERCEL !== '' ? null : new MemoryBlobStore();
}

// --- Erase a household ---------------------------------------------------------------------------

/**
 * What an erase deletes, by table, and the sync blobs (one per slot). `paymentIssues` are not
 * deleted: they lose their household and TV (step 94c3b) and keep the payment's record.
 */
// A type alias, not an interface: the panel keeps it as a `Record<string, number>` (step 94b2).
export type EraseCounts = {
  readonly blobs: number;
  readonly syncSlots: number;
  readonly buyerRows: number;
  readonly reminders: number;
  readonly paymentStarts: number;
  readonly paymentIssues: number;
  readonly licences: number;
  readonly seats: number;
  readonly households: number;
};

/** What the preview warns of: the licences not refunded, and a payment started in the last 7 days. */
export type EraseNotes = {
  readonly paidLicences: number;
  readonly recentPayments: number;
};

/** A blob deletion failed: nothing was written (the transaction rolled back), and `gone` blobs went before it. */
export class BlobDeleteFailed extends Error {
  constructor(readonly gone: number) {
    super(`a sync blob could not be deleted after ${gone}`);
    this.name = 'BlobDeleteFailed';
  }
}

/** The website orders whose codes gave the household's licences. */
async function ordersOf(client: Client, householdId: string): Promise<string[]> {
  const licences = await client.licence.findMany({ where: { householdId, voucherHash: { not: null } }, select: { voucherHash: true } });
  const codeHashes = [...new Set(licences.flatMap((row) => (row.voucherHash === null ? [] : [row.voucherHash])))];
  if (codeHashes.length === 0) return [];
  return (await client.webOrder.findMany({ where: { codeHash: { in: codeHashes } }, select: { id: true } })).map((row) => row.id);
}

/** The household's buyer rows and its orders'. */
const buyerRowsOf = (householdId: string, orderIds: readonly string[]) => ({ OR: [{ householdId }, ...(orderIds.length === 0 ? [] : [{ orderId: { in: [...orderIds] } }])] });

/** Its seated TVs. */
async function seatedTvs(client: Client, householdId: string): Promise<string[]> {
  return (await client.seat.findMany({ where: { householdId }, select: { tvIdHash: true } })).map((row) => row.tvIdHash);
}

/**
 * The payment issues (step 94c3a) of a household and of its seated TVs: the household's own, and a
 * seated TV's that name no household (a TV's own purchase), as the desk's licences.
 */
export const paymentIssuesOf = (householdId: string, tvIdHashes: readonly string[]) => ({
  OR: [{ householdId }, ...(tvIdHashes.length === 0 ? [] : [{ householdId: null, tvIdHash: { in: [...tvIdHashes] } }])],
});

/**
 * What an erase of the household would delete now, what it warns of, and whether it is frozen
 * (refused then: its TVs would answer as before once their seats are gone, step 94c3b); null when
 * there is no such household.
 */
export async function eraseScope(client: Client, householdId: string, now: number): Promise<{ readonly counts: EraseCounts; readonly notes: EraseNotes; readonly frozen: boolean } | null> {
  const household = await client.household.findUnique({ where: { id: householdId }, select: { frozenAt: true } });
  if (household === null) return null;
  const orderIds = await ordersOf(client, householdId);
  const syncSlots = await client.syncSlot.count({ where: { householdId } });
  const counts: EraseCounts = {
    blobs: syncSlots,
    syncSlots,
    buyerRows: await client.buyerMail.count({ where: buyerRowsOf(householdId, orderIds) }),
    reminders: await client.buyerReminder.count({ where: { owner: householdId } }),
    paymentStarts: await client.paymentStart.count({ where: { householdId } }),
    paymentIssues: await client.paymentIssue.count({ where: paymentIssuesOf(householdId, await seatedTvs(client, householdId)) }),
    licences: await client.licence.count({ where: { householdId } }),
    seats: await client.seat.count({ where: { householdId } }),
    households: 1,
  };
  const notes: EraseNotes = {
    paidLicences: await client.licence.count({ where: { householdId, refundedAt: null } }),
    recentPayments: await client.paymentStart.count({ where: { householdId, createdAt: { gt: new Date(now - ERASE_PAYMENT_WINDOW_MS) } } }),
  };
  return { counts, notes, frozen: household.frozenAt !== null };
}

/** The preview's counts by name (a name it lacks counts as -1, so it never matches), or null for no check (a CLI). */
type Expected = Readonly<Record<string, number>> | null;

/** Throws `CountChanged` when `found` differs from the preview's count for `what`. */
function check(expected: Expected, what: string, found: number): number {
  const want = expected === null ? found : (expected[what] ?? -1);
  if (want !== found) throw new CountChanged(what, want, found);
  return found;
}

/**
 * Erases the household inside the caller's transaction (give it `ERASE_TIMEOUT_MS`): its lock, every
 * count checked against the preview's before anything goes, its blobs, then its rows in the spec's
 * order. A blob that can't be deleted throws `BlobDeleteFailed`, so no row is deleted. A household
 * frozen since the preview throws `CountChanged` ('frozen', 0, 1): unfreeze first (step 94c3b).
 * Its payment issues and its TVs' keep their rows without the household or the TV.
 */
export async function eraseHouseholdIn(tx: MainTx, householdId: string, blobs: Pick<BlobStore, 'delete'>, now: number, expected: Expected): Promise<EraseCounts> {
  const locked = await tx.$queryRaw<{ frozen: boolean }[]>`SELECT "frozenAt" IS NOT NULL AS "frozen" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  if (locked.length === 0) throw new CountChanged('households', expected?.households ?? 1, 0);
  if (locked[0]?.frozen === true) throw new CountChanged('frozen', 0, 1);
  const scope = await eraseScope(tx, householdId, now);
  for (const [what, n] of Object.entries(scope?.counts ?? {})) check(expected, what, n);
  const slots = await tx.syncSlot.findMany({ where: { householdId }, orderBy: { slot: 'asc' }, select: { slot: true, blob: true } });
  let gone = 0;
  for (const row of slots) {
    try {
      await blobs.delete(syncBlobKey(householdId, row.slot, row.blob));
    } catch {
      throw new BlobDeleteFailed(gone);
    }
    gone += 1;
  }
  const orderIds = await ordersOf(tx, householdId);
  const tvIdHashes = await seatedTvs(tx, householdId);
  return {
    blobs: check(expected, 'blobs', gone),
    syncSlots: check(expected, 'syncSlots', (await tx.syncSlot.deleteMany({ where: { householdId } })).count),
    buyerRows: check(expected, 'buyerRows', (await tx.buyerMail.deleteMany({ where: buyerRowsOf(householdId, orderIds) })).count),
    reminders: check(expected, 'reminders', (await tx.buyerReminder.deleteMany({ where: { owner: householdId } })).count),
    paymentStarts: check(expected, 'paymentStarts', (await tx.paymentStart.deleteMany({ where: { householdId } })).count),
    paymentIssues: check(expected, 'paymentIssues', (await tx.paymentIssue.updateMany({ where: paymentIssuesOf(householdId, tvIdHashes), data: { householdId: null, tvIdHash: null } })).count),
    licences: check(expected, 'licences', (await tx.licence.deleteMany({ where: { householdId } })).count),
    seats: check(expected, 'seats', (await tx.seat.deleteMany({ where: { householdId } })).count),
    households: check(expected, 'households', (await tx.household.deleteMany({ where: { id: householdId } })).count),
  };
}

// --- Forget an email -----------------------------------------------------------------------------

/** What forgetting an address deletes. */
export type ForgetCounts = {
  readonly buyerRows: number;
  readonly reminders: number;
  readonly subscribers: number;
};

/** What forgetting `email` (normalized) would delete now. `secret` is the site's mail secret: the reminders keep the address's keyed hash. */
export async function forgetScope(client: Client, email: string, secret: string): Promise<ForgetCounts> {
  return {
    buyerRows: await client.buyerMail.count({ where: { email } }),
    reminders: await client.buyerReminder.count({ where: { recipientHash: recipientHash(email, secret) } }),
    subscribers: await client.subscriber.count({ where: { email } }),
  };
}

/** Forgets `email` inside the caller's transaction: `forgetBuyerEmail`'s two deletions and the `Subscriber` row, each checked against the preview. */
export async function forgetEmailIn(tx: MainTx, email: string, secret: string, expected: Expected): Promise<ForgetCounts> {
  return {
    reminders: check(expected, 'reminders', (await tx.buyerReminder.deleteMany({ where: { recipientHash: recipientHash(email, secret) } })).count),
    buyerRows: check(expected, 'buyerRows', (await tx.buyerMail.deleteMany({ where: { email } })).count),
    subscribers: check(expected, 'subscribers', (await tx.subscriber.deleteMany({ where: { email } })).count),
  };
}

// --- What we hold about an email -----------------------------------------------------------------

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());

/** Everything kept about an address, for a data request's reply: no sealed code and no token's hash. Dates are ISO text. */
export interface EmailHeld {
  /** Its sign-up for Lablo's news, if any. */
  readonly subscriber: { readonly lang: string; readonly createdAt: string; readonly confirmedAt: string | null } | null;
  /** Its buyer rows: given with a website order, or for a household's reminders. */
  readonly buyerRows: readonly {
    readonly orderId: string | null;
    readonly householdId: string | null;
    readonly lang: string;
    readonly gift: boolean;
    readonly createdAt: string;
    readonly confirmedAt: string | null;
    readonly mailedAt: string | null;
    readonly mailTries: number;
    /** Whether a sealed code is waiting to be mailed (the code itself is never shown). */
    readonly codeWaiting: boolean;
    readonly lostLinkAt: string | null;
  }[];
  /** The orders those rows name. */
  readonly orders: readonly { readonly id: string; readonly kind: string; readonly createdAt: string; readonly paidAt: string | null; readonly refundedAt: string | null }[];
  /** The households those rows name, with how many licences each holds. */
  readonly households: readonly { readonly id: string; readonly createdAt: string; readonly licences: number }[];
  /** The reminders claimed for the address's keyed hash. */
  readonly reminders: readonly { readonly owner: string; readonly endsAt: string; readonly stage: number; readonly sentAt: string }[];
}

/** What is kept about `email` (normalized); `secret` finds the reminders by its keyed hash. */
export async function emailHeld(client: Client, email: string, secret: string): Promise<EmailHeld> {
  const subscriber = await client.subscriber.findUnique({ where: { email }, select: { lang: true, createdAt: true, confirmedAt: true } });
  const rows = await client.buyerMail.findMany({
    where: { email },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { orderId: true, householdId: true, lang: true, gift: true, createdAt: true, confirmedAt: true, mailedAt: true, mailTries: true, sealedCode: true, lostLinkAt: true },
  });
  const orderIds = rows.flatMap((row) => (row.orderId === null ? [] : [row.orderId]));
  const householdIds = rows.flatMap((row) => (row.householdId === null ? [] : [row.householdId]));
  const orders = orderIds.length === 0 ? [] : await client.webOrder.findMany({ where: { id: { in: orderIds } }, orderBy: { createdAt: 'asc' }, select: { id: true, kind: true, createdAt: true, paidAt: true, refundedAt: true } });
  const households = householdIds.length === 0 ? [] : await client.household.findMany({ where: { id: { in: householdIds } }, orderBy: { createdAt: 'asc' }, select: { id: true, createdAt: true, _count: { select: { licences: true } } } });
  const reminders = await client.buyerReminder.findMany({ where: { recipientHash: recipientHash(email, secret) }, orderBy: [{ sentAt: 'asc' }, { stage: 'asc' }], select: { owner: true, endsAt: true, stage: true, sentAt: true } });
  return {
    subscriber: subscriber === null ? null : { lang: subscriber.lang, createdAt: subscriber.createdAt.toISOString(), confirmedAt: iso(subscriber.confirmedAt) },
    buyerRows: rows.map((row) => ({
      orderId: row.orderId,
      householdId: row.householdId,
      lang: row.lang,
      gift: row.gift,
      createdAt: row.createdAt.toISOString(),
      confirmedAt: iso(row.confirmedAt),
      mailedAt: iso(row.mailedAt),
      mailTries: row.mailTries,
      codeWaiting: row.sealedCode !== null,
      lostLinkAt: iso(row.lostLinkAt),
    })),
    orders: orders.map((order) => ({ id: order.id, kind: order.kind, createdAt: order.createdAt.toISOString(), paidAt: iso(order.paidAt), refundedAt: iso(order.refundedAt) })),
    households: households.map((household) => ({ id: household.id, createdAt: household.createdAt.toISOString(), licences: household._count.licences })),
    reminders: reminders.map((row) => ({ owner: row.owner, endsAt: row.endsAt.toISOString(), stage: row.stage, sentAt: row.sentAt.toISOString() })),
  };
}
