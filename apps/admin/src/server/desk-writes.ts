/**
 * The desk's writes (RELAY step 94b2; docs/design/admin-panel.md "### 2. Find and support desk"),
 * each in two calls, which replace the CLI's dry run:
 *
 * - its **preview** (policy `session`) reads what the write would change now and counts it;
 * - its **do** (policy `write`: a step-up within 5 minutes) takes those counts back with Omar's
 *   reason. Inside `audited` (the `start` row first, so a change the log can't record never runs)
 *   it runs the CLI's own function (`licence-admin.ts`) in one main-database transaction, which
 *   throws `CountChanged` and rolls back when a count differs: a stale preview writes nothing.
 *
 * The audit names what it changed by ids and hashes (a voucher by its code's hash), never a code.
 * Each action's input is whatever a request sent, so every shape is checked here.
 *
 * A reissue (step 94b3) is a reveal: its answer carries the new code, shown once by the page; the
 * audit holds the order's id and the mail's outcome, never the code.
 */
import { randomBytes } from 'node:crypto';
import type { BlockReason, LicenceProduct } from '@lablo/protocol';
import { BLOCK_REASONS, LICENCE_PRODUCTS, WARN_DAYS_MAX } from '@lablo/protocol';
import type { BatchPlan, CountryFlags, MoveCounts, MoveFrom, MoveRefusal, DeskMailOutcome, EnvPriceDrafts, FloorFound, LicenceRef, MailSetup, MainDb, MainTx, PortalTaskFound, PriceChangeFound, PriceCopyFound, PriceEndFound, PricePlan, PriceRefusal, ReceiptStore, WarnScope, WarnTarget, WebOrderFound } from '@lablo/web/admin';
import {
  portalDoneIn,
  portalDoneScope,
  cairoTime,
  centsOf,
  envPriceDrafts,
  newPriceId,
  PRICE_AMOUNT,
  PRICE_CHANNELS,
  priceChangeIn,
  priceChangeScope,
  priceCopyIn,
  priceCopyScope,
  priceCountryIn,
  priceCountryScope,
  priceEndIn,
  priceEndScope,
  priceFloorIn,
  priceFloorScope,
  BATCH_MAX,
  BATCH_USES_MAX,
  batchCloseScope,
  closeBatchIn,
  makeBatch,
  newBatchId,
  redeemByEnd,
  VOUCHER_KINDS,
  BlobDeleteFailed,
  blockScope,
  warnScope,
  CountChanged,
  ERASE_TIMEOUT_MS,
  eraseHouseholdIn,
  eraseScope,
  findHousehold,
  forgetEmailIn,
  forgetScope,
  freezeScope,
  setHouseholdFrozenIn,
  setTvBlockedIn,
  setWarnIn,
  normalEmail,
  recipientHash,
  findLicences,
  findWebOrderById,
  mailReplacedCode,
  moveLicencesIn,
  moveScope,
  newVoucherCode,
  RECEIPT_STORES,
  readVoucherCode,
  refundEvents,
  refundLicencesIn,
  refundPushText,
  refundScope,
  reissueOrderIn,
  reissueRefusal,
  reissueScope,
  removeSeatsIn,
  resendCodeMail,
  resendScope,
  resetSeatRemovalsIn,
  revokeVoucherIn,
  stopVoucherIn,
  voucherStopScope,
  upgradesLeftAlone,
  voucherHash,
  voucherScope,
} from '@lablo/web/admin';
import { audited } from './audit';
import { panelBlobs } from './blobs';
import type { AdminTx } from './db';
import { DESK_KEY } from './desk';
import { panelMail } from './mail';
import type { ResealPlan, ResealRefusal } from './reseal';
import { panelResealSetup, resealCodes, resealCounts, resealLost, resealPlan } from './reseal';

/** What a write changes, by table: `licences`, `buyerRows`, `vouchers`, `seats`, `removals` or `codes`. */
export type Counts = Readonly<Record<string, number>>;

/**
 * Why a write can't be made, at its preview or its do, with nothing written: a reissue's order is
 * refunded, unpaid or its code used (`reissueRefusal`); a mail asked for with no address given
 * (`no-buyer`), no sealed code held (`no-seal`), or no mail set up (`no-mail`: also a forget,
 * which needs the site's mail secret); an erase with no way to the sync blobs (`no-blobs`) or of a
 * frozen household (`frozen`: unfreeze first); a block, an unblock, a freeze or an unfreeze of a TV
 * or household that is that way already (`already`, step 94c3b; also a batch closed already, 94d2);
 * a batch whose redeem-by day has ended (`past-date`, step 94d2); a key rotation with no seal keys
 * set (`no-keys`) or no current key the panel holds (`no-current`, step 94d3); a price or a floor
 * the book refuses (`PriceRefusal`, step 94e2); licences that can't move (`MoveRefusal`).
 */
export type Refusal = 'refunded' | 'unpaid' | 'used' | 'no-buyer' | 'no-seal' | 'no-mail' | 'no-blobs' | 'frozen' | 'already' | 'past-date' | ResealRefusal | PriceRefusal | MoveRefusal;

/**
 * A write's preview: its counts, the upgrades a refund would leave with no One beside them (licence
 * numbers), and what it warns of (an erase: `paidLicences`, `recentPayments`; a block or an
 * unblock: `frozenHousehold`; a freeze or an unfreeze: `blockedTvs`).
 */
export type PreviewAnswer =
  | { readonly ok: true; readonly counts: Counts; readonly alone: readonly string[]; readonly notes?: Counts }
  | { readonly ok: false; readonly reason: 'bad-input' | 'not-found' | Refusal };

/**
 * A write's outcome: what it changed, the upgrades a refund left alone, a reissue's new `code`
 * (shown once), its `mail`'s outcome, and an erase's receipt date (`at`, ISO). `changed`: a count
 * differs from the preview's, so nothing was written; `no-reason`: the reason box was empty;
 * `mail-failed`: the mail provider refused; `blob-failed`: a sync blob couldn't be deleted, so no
 * row was.
 */
export type DoAnswer =
  | {
      readonly ok: true;
      readonly counts: Counts;
      readonly alone: readonly string[];
      readonly code?: string;
      readonly mail?: DeskMailOutcome;
      readonly at?: string;
      /** A new batch (step 94d2): its id and its codes in their order, shown once. */
      readonly batchId?: string;
      readonly codes?: readonly string[];
    }
  | { readonly ok: false; readonly reason: 'bad-input' | 'not-found' | 'no-reason' | 'changed' | 'mail-failed' | 'blob-failed' | Refusal };

/** What a write did: its counts, a reissue's new code, a mail's outcome, an erase's date; `failed` when it failed part-way (nothing written). */
interface Ran {
  readonly counts: Counts;
  readonly code?: string;
  readonly batchId?: string;
  readonly codes?: readonly string[];
  readonly mail?: DeskMailOutcome;
  readonly at?: string;
  readonly failed?: 'mail-failed' | 'blob-failed';
}

/** What a write's run has: the clock's time, and the mail setup (never null for a write that `needsMail`). */
interface RunContext {
  readonly now: number;
  readonly mail: MailSetup | null;
}

/** The longest reason the audit takes. */
export const REASON_MAX = 500;
/** The longest store reference a refund takes (as the CLI). */
const REF_MAX_CHARS = 256;

/** One write: how its target is read, found and counted, and the CLI function that makes it. */
interface WriteSpec<T, R> {
  /** The audit's action. */
  readonly action: string;
  /** The count keys its preview answers and its do takes back. */
  readonly keys: readonly string[];
  readonly parse: (target: Readonly<Record<string, unknown>>) => T | null;
  /** Whether it mails (then a panel with no mail set up refuses it with `no-mail`). */
  readonly needsMail?: (target: T) => boolean;
  /** What the target names now, or null when it names nothing (`mail` is set when it `needsMail`). */
  readonly resolve: (db: MainDb, target: T, now: number, mail: MailSetup | null) => Promise<R | null>;
  /** What the preview warns of, by name. */
  readonly notes?: (found: R) => Counts;
  /** Why it can't be made now, or null. */
  readonly refuse?: (found: R) => Refusal | null;
  /** The audit's target: ids and hashes only. */
  readonly auditTarget: (found: R) => string;
  readonly count: (db: MainDb, found: R) => Promise<Counts>;
  /** The write: one main-database transaction that throws `CountChanged` on a count that differs from `expected` (then, outside it, any mail). */
  readonly run: (db: MainDb, found: R, expected: Counts, context: RunContext) => Promise<Ran>;
  /** The upgrades a refund leaves with no One beside them (before the write, then after it). */
  readonly alone?: (db: MainDb, found: R) => Promise<readonly string[]>;
  /** The push after a write that changed something (step 94f6a: the desk's refund), or null for none. */
  readonly push?: (db: MainDb, found: R, ran: Ran) => Promise<string | null>;
}

/** A write that is one transaction and only that. */
const inTx =
  <R>(write: (tx: MainTx, found: R, expected: Counts, now: number) => Promise<Counts>) =>
  async (db: MainDb, found: R, expected: Counts, context: RunContext): Promise<Ran> => ({ counts: await db.$transaction((tx) => write(tx, found, expected, context.now)) });

const record = (value: unknown): Readonly<Record<string, unknown>> | null => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** The counts a do sends back: exactly the spec's keys, each a whole number from 0. */
function countsOf(value: unknown, keys: readonly string[]): Counts | null {
  const given = record(value);
  if (given === null || Object.keys(given).length !== keys.length) return null;
  const counts: Record<string, number> = {};
  for (const key of keys) {
    const n = given[key];
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return null;
    counts[key] = n;
  }
  return counts;
}

/** Omar's reason, trimmed: 1 to `REASON_MAX` characters (the home's Close too, step 94f3). */
export function reasonOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const reason = value.trim();
  return reason.length === 0 || reason.length > REASON_MAX ? null : reason;
}

const upgradesOf = async (db: MainDb, ids: readonly bigint[]): Promise<readonly string[]> => (await upgradesLeftAlone(db, ids)).map((row) => row.id.toString());

// --- The four writes (the CLI's refund, its refund by voucher, seat-remove and removals-reset) ---

/** A licence's number as sent: digits, at most Postgres's largest bigint. */
const LICENCE_ID = /^[1-9][0-9]{0,18}$/;
const LICENCE_ID_MAX = 9223372036854775807n;

/** Refunds a licence named by its number, or by its store and the store's reference (the CLI's `refund --licence` / `--store --ref`). */
const REFUND: WriteSpec<LicenceRef, { readonly ids: readonly bigint[] }> = {
  action: 'licence.refund',
  keys: ['licences', 'buyerRows'],
  parse: (target) => {
    if (target.by === 'licence' && typeof target.id === 'string' && LICENCE_ID.test(target.id) && BigInt(target.id) <= LICENCE_ID_MAX) return { by: 'licence', id: BigInt(target.id) };
    if (target.by !== 'receipt' || typeof target.store !== 'string' || typeof target.ref !== 'string') return null;
    if (!(RECEIPT_STORES as readonly string[]).includes(target.store) || target.ref.length === 0 || target.ref.length > REF_MAX_CHARS) return null;
    return { by: 'receipt', store: target.store as ReceiptStore, ref: target.ref };
  },
  resolve: async (db, ref) => {
    const rows = await findLicences(db, ref);
    return rows.length === 0 ? null : { ids: rows.map((row) => row.id) };
  },
  auditTarget: (found) => `licence ${found.ids.join(',')}`,
  count: (db, found) => refundScope(db, found.ids),
  run: inTx((tx, found, expected, now) => refundLicencesIn(tx, found.ids, now, { licences: expected.licences ?? -1, buyerRows: expected.buyerRows ?? -1 })),
  alone: (db, found) => upgradesOf(db, found.ids),
  // Step 94f6a: what the refund took back, pushed as the site's refunds are (never a code or an id).
  push: async (db, found, ran) => ((ran.counts.licences ?? 0) > 0 ? refundPushText(await refundEvents(db, found.ids)) : null),
};

/** Takes a voucher back, named by its typed code or by its code's hash (an order's page): closed, its licences refunded (`revokeVoucher`). */
const VOUCHER: WriteSpec<{ readonly codeHash: string }, { readonly codeHash: string; readonly ids: readonly bigint[] }> = {
  action: 'voucher.close',
  keys: ['vouchers', 'licences', 'buyerRows'],
  parse: (target) => {
    if (target.by !== 'voucher') return null;
    if (typeof target.codeHash === 'string' && target.code === undefined) return DESK_KEY.test(target.codeHash) ? { codeHash: target.codeHash } : null;
    const code = typeof target.code === 'string' && target.codeHash === undefined ? readVoucherCode(target.code) : null;
    return code === null ? null : { codeHash: voucherHash(code) };
  },
  resolve: async (db, { codeHash }) => {
    if ((await db.voucher.count({ where: { codeHash } })) === 0) return null;
    const rows = await db.licence.findMany({ where: { voucherHash: codeHash }, orderBy: { id: 'asc' }, select: { id: true } });
    return { codeHash, ids: rows.map((row) => row.id) };
  },
  auditTarget: (found) => `voucher ${found.codeHash}`,
  count: (db, found) => voucherScope(db, found.codeHash),
  run: inTx((tx, found, expected, now) => revokeVoucherIn(tx, found.codeHash, now, { vouchers: expected.vouchers ?? -1, licences: expected.licences ?? -1, buyerRows: expected.buyerRows ?? -1 })),
  alone: (db, found) => upgradesOf(db, found.ids),
};

/**
 * Stops a seller's code (terms 9.2 and 9.3, legal Task 13), named as `VOUCHER` names one: closed,
 * and its licences marked stopped, never refunded; each ends 30 days after its TV is told
 * (`stopVoucherIn`). A code whose licences are all stopped already is still closed.
 */
const VOUCHER_STOP: WriteSpec<{ readonly codeHash: string }, { readonly codeHash: string }> = {
  action: 'voucher.stop',
  keys: ['vouchers', 'licences'],
  parse: (target) => VOUCHER.parse(target),
  resolve: async (db, { codeHash }) => ((await db.voucher.count({ where: { codeHash } })) === 0 ? null : { codeHash }),
  auditTarget: (found) => `voucher ${found.codeHash}`,
  count: (db, found) => voucherStopScope(db, found.codeHash),
  run: inTx((tx, found, expected, now) => stopVoucherIn(tx, found.codeHash, now, { vouchers: expected.vouchers ?? -1, licences: expected.licences ?? -1 })),
};

/** A batch's id as `newBatchId` makes it: 16 bytes, base64url. */
export const BATCH_ID = /^[A-Za-z0-9_-]{22}$/;
/** The longest name, purpose and notes a batch takes. */
export const BATCH_TEXT_MAX = { name: 100, purpose: 200, notes: 1000 } as const;

/** A whole number from 1 to `max`, typed as digits. */
function wholeIn(value: unknown, max: number): number | null {
  if (typeof value !== 'string' || !/^[0-9]{1,4}$/.test(value)) return null;
  const n = Number(value);
  return n >= 1 && n <= max ? n : null;
}

/** A batch's text field: trimmed, up to `max` characters; empty is null unless it is `required`. */
function textIn(value: unknown, max: number, required: boolean): string | null | undefined {
  if (value === null || value === undefined) return required ? undefined : null;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (text === '') return required ? undefined : null;
  return text.length <= max ? text : undefined;
}

/** A new batch's plan as the form sends it (count, uses and the day as text); null when a field is wrong. */
function batchPlanOf(target: Readonly<Record<string, unknown>>): BatchPlan | null {
  const kind = VOUCHER_KINDS.find((one) => one === target.kind);
  const count = wholeIn(target.count, BATCH_MAX);
  const maxUses = wholeIn(target.uses, BATCH_USES_MAX);
  const name = textIn(target.name, BATCH_TEXT_MAX.name, true);
  const purpose = textIn(target.purpose, BATCH_TEXT_MAX.purpose, false);
  const notes = textIn(target.notes, BATCH_TEXT_MAX.notes, false);
  const day = target.redeemBy ?? '';
  const redeemBy = day === '' ? null : typeof day === 'string' ? redeemByEnd(day) : undefined;
  if (kind === undefined || count === null || maxUses === null || typeof name !== 'string' || purpose === undefined || notes === undefined || redeemBy === undefined) return null;
  if (day !== '' && redeemBy === null) return null;
  return { kind, count, maxUses, name, purpose, notes, redeemBy };
}

/** A random batch id, and its codes' random bytes. */
const random = (n: number): Uint8Array => new Uint8Array(randomBytes(n));

/**
 * Makes a batch (step 94d2): its codes made, sealed for the panel and written with the batch's row
 * in one transaction (`makeBatch`). The answer carries the codes: the page shows them once. The
 * audit names the batch by its id, chosen before the write, never a code.
 */
const MAKE: WriteSpec<BatchPlan, BatchPlan & { readonly batchId: string; readonly now: number }> = {
  action: 'batch.make',
  keys: ['codes'],
  parse: batchPlanOf,
  resolve: (_db, plan, now) => Promise.resolve({ ...plan, batchId: newBatchId(random), now }),
  refuse: (found) => (found.redeemBy !== null && found.redeemBy.getTime() <= found.now ? 'past-date' : null),
  auditTarget: (found) => `batch ${found.batchId}`,
  count: (_db, found) => Promise.resolve({ codes: found.count }),
  run: async (db, found, expected, context) => {
    if (expected.codes !== found.count) throw new CountChanged('codes', expected.codes ?? -1, found.count);
    const { now: _resolved, batchId, ...plan } = found;
    const made = await makeBatch(db, plan, context.now, random, batchId);
    return { counts: { codes: made.codes.length }, batchId: made.batchId, codes: made.codes };
  },
};

/**
 * The store reviewer kit (step 94d3; docs/runbooks/licence.md "Store reviewers"): the batch form's
 * fields for a `lock` code and a `home` code, one code with 5 uses each, made by `MAKE` like any batch.
 */
export const REVIEWER_KIT = {
  lock: { kind: 'lock', count: '1', uses: '5', name: 'Store review: lock code', purpose: 'Store review', notes: '', redeemBy: '' },
  home: { kind: 'home', count: '1', uses: '5', name: 'Store review: full-app code', purpose: 'Store review', notes: '', redeemBy: '' },
} as const;

/** Closes a batch (step 94d2): its row, and each of its codes with uses left (`closeBatchIn`). Its codes' licences stay. */
const BATCH_CLOSE: WriteSpec<{ readonly batchId: string }, { readonly batchId: string; readonly closedAt: Date | null }> = {
  action: 'batch.close',
  keys: ['batches', 'vouchers'],
  parse: (target) => (typeof target.batchId === 'string' && BATCH_ID.test(target.batchId) ? { batchId: target.batchId } : null),
  resolve: async (db, { batchId }) => {
    const row = await db.voucherBatch.findUnique({ where: { id: batchId }, select: { closedAt: true } });
    return row === null ? null : { batchId, closedAt: row.closedAt };
  },
  refuse: (found) => (found.closedAt === null ? null : 'already'),
  auditTarget: (found) => `batch ${found.batchId}`,
  count: (db, found) => batchCloseScope(db, found.batchId),
  run: inTx((tx, found, expected, now) => closeBatchIn(tx, found.batchId, now, { batches: expected.batches ?? -1, vouchers: expected.vouchers ?? -1 })),
};

/** What a key rotation found: its plan and the codes on keys the panel lacks, or why it can't run. */
type ResealFound = { readonly plan: ResealPlan; readonly lost: number } | { readonly refused: ResealRefusal };

const planOf = (found: ResealFound): ResealPlan => {
  if ('refused' in found) throw new Error('a refused rotation reached its count');
  return found.plan;
};

/**
 * The seal key's rotation (step 94d3; `reseal.ts`): every code that still redeems, moved from an
 * older key the panel holds to the current one. Its preview counts them and warns of the codes on
 * a key the panel doesn't hold (`lostKey`: they stay). Its target is empty (the form sends `{}`);
 * the audit names the key it seals with, never a code.
 */
const RESEAL: WriteSpec<Readonly<Record<string, never>>, ResealFound> = {
  action: 'seal.rotate',
  keys: ['vouchers', 'orders'],
  parse: (target) => (Object.keys(target).length === 0 ? {} : null),
  resolve: async (db) => {
    const plan = resealPlan(panelResealSetup());
    return typeof plan === 'string' ? { refused: plan } : { plan, lost: await resealLost(db, plan) };
  },
  refuse: (found) => ('refused' in found ? found.refused : null),
  notes: (found): Counts => ('lost' in found && found.lost > 0 ? { lostKey: found.lost } : {}),
  auditTarget: (found) => ('plan' in found ? `seal key ${found.plan.to.id}` : 'seal key'),
  count: (db, found) => resealCounts(db, planOf(found)).then((counts) => ({ vouchers: counts.vouchers, orders: counts.orders })),
  run: async (db, found, expected) => {
    const done = await resealCodes(db, planOf(found), { vouchers: expected.vouchers ?? -1, orders: expected.orders ?? -1 });
    return { counts: { vouchers: done.vouchers, orders: done.orders, ...(done.unopened > 0 ? { unopened: done.unopened } : {}) } };
  },
};

/** A seat's id as the server makes it. */
const SEAT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Removes one seat of a household, or all of them for `seat: null` (the CLI's `seat-remove`). */
const SEATS: WriteSpec<{ readonly householdId: string; readonly seat: string | null }, { readonly householdId: string; readonly seat: string | null; readonly seats: number }> = {
  action: 'seat.remove',
  keys: ['seats'],
  parse: (target) => {
    if (typeof target.householdId !== 'string' || !DESK_KEY.test(target.householdId)) return null;
    if (target.seat === null) return { householdId: target.householdId, seat: null };
    return typeof target.seat === 'string' && SEAT_ID.test(target.seat) ? { householdId: target.householdId, seat: target.seat } : null;
  },
  resolve: async (db, { householdId, seat }) => {
    const found = await findHousehold(db, householdId);
    if (found === null || (seat !== null && !found.seats.some((row) => row.id === seat))) return null;
    return { householdId, seat, seats: seat === null ? found.seats.length : 1 };
  },
  auditTarget: (found) => `household ${found.householdId}${found.seat === null ? '' : ` seat ${found.seat}`}`,
  count: (_db, found) => Promise.resolve({ seats: found.seats }),
  run: inTx(async (tx, found, expected) => ({ seats: await removeSeatsIn(tx, found.householdId, found.seat, expected.seats ?? -1) })),
};

/** Forgets a household's seat removals (the CLI's `removals-reset`). */
const REMOVALS: WriteSpec<{ readonly householdId: string }, { readonly householdId: string; readonly removals: number }> = {
  action: 'removals.reset',
  keys: ['removals'],
  parse: (target) => (typeof target.householdId === 'string' && DESK_KEY.test(target.householdId) ? { householdId: target.householdId } : null),
  resolve: async (db, { householdId }) => {
    const found = await findHousehold(db, householdId);
    return found === null ? null : { householdId, removals: found.seatRemovals.length };
  },
  auditTarget: (found) => `household ${found.householdId}`,
  count: (_db, found) => Promise.resolve({ removals: found.removals }),
  run: inTx(async (tx, found, expected) => ({ removals: await resetSeatRemovalsIn(tx, found.householdId, expected.removals ?? -1) })),
};

// --- Reissue and the code mail (step 94b3) ---------------------------------------------------------

/** A website order's id: `o` and 32 hex characters. */
const ORDER_ID = /^o[0-9a-f]{32}$/;

/** A new random code for a reissue (`newVoucherCode`, as the site's). */
const freshCode = (): string => newVoucherCode((n) => new Uint8Array(randomBytes(n)));

/**
 * Replaces a website order's code (the CLI's `reissue --order`), and with `mail: true` mails the
 * new one to the address given with the order. The answer carries the code: the page shows it once.
 */
const REISSUE: WriteSpec<{ readonly orderId: string; readonly mail: boolean }, { readonly orderId: string; readonly mail: boolean; readonly order: WebOrderFound; readonly buyerRows: number }> = {
  action: 'order.reissue',
  keys: ['codes', 'buyerRows'],
  parse: (target) => (typeof target.orderId === 'string' && ORDER_ID.test(target.orderId) && typeof target.mail === 'boolean' ? { orderId: target.orderId, mail: target.mail } : null),
  needsMail: (target) => target.mail,
  resolve: async (db, { orderId, mail }) => {
    const order = await findWebOrderById(db, orderId);
    return order === null ? null : { orderId, mail, order, buyerRows: (await reissueScope(db, orderId)).buyerRows };
  },
  refuse: (found) => reissueRefusal(found.order) ?? (found.mail && found.buyerRows === 0 ? 'no-buyer' : null),
  auditTarget: (found) => `order ${found.orderId}`,
  count: (_db, found) => Promise.resolve({ codes: 1, buyerRows: found.buyerRows }),
  run: async (db, found, expected, context) => {
    const code = freshCode();
    const counts = await db.$transaction((tx) => reissueOrderIn(tx, found.orderId, code, context.now, { codes: expected.codes ?? -1, buyerRows: expected.buyerRows ?? -1 }));
    if (!found.mail || context.mail === null) return { counts, code };
    return { counts, code, mail: await mailReplacedCode(db, context.mail, found.orderId, code) };
  },
};

/**
 * Sends a website order's code mail now (the site's own delivery), while its buyer row still holds
 * the sealed code (pending or failing; seals go after 7 failed days). A code mailed already is kept
 * only as its hash: the page offers a reissue and mail there instead.
 */
const RESEND: WriteSpec<{ readonly orderId: string }, { readonly orderId: string; readonly held: number }> = {
  action: 'order.code-mail',
  keys: ['buyerRows'],
  parse: (target) => (typeof target.orderId === 'string' && ORDER_ID.test(target.orderId) ? { orderId: target.orderId } : null),
  needsMail: () => true,
  resolve: async (db, { orderId }, now) => ((await db.webOrder.count({ where: { id: orderId } })) === 0 ? null : { orderId, held: await resendScope(db, orderId, now) }),
  refuse: (found) => (found.held === 0 ? 'no-seal' : null),
  auditTarget: (found) => `order ${found.orderId}`,
  count: (_db, found) => Promise.resolve({ buyerRows: found.held }),
  run: async (db, found, expected, context) => {
    const outcome = await resendCodeMail(db, context.mail!, found.orderId, context.now);
    if (outcome === 'none') throw new CountChanged('buyerRows', expected.buyerRows ?? -1, 0);
    return outcome === 'sent' ? { counts: { buyerRows: 1 }, mail: 'sent' } : { counts: { buyerRows: 0 }, mail: 'failed', failed: 'mail-failed' };
  },
};

// --- Erase a household and forget an email (step 94b4) -----------------------------------------------

/**
 * Erases a household (docs/design/admin-panel.md "### 10. Compliance"): its sync blobs, then its
 * rows, in one transaction from its lock (`eraseHouseholdIn`). The preview warns of its licences not
 * refunded and of a payment started in the last 7 days. The answer and the audit's `after` are the
 * receipt: the counts and the date.
 */
const ERASE: WriteSpec<{ readonly householdId: string }, { readonly householdId: string; readonly counts: Counts; readonly notes: Counts; readonly frozen: boolean }> = {
  action: 'household.erase',
  keys: ['blobs', 'syncSlots', 'buyerRows', 'reminders', 'paymentStarts', 'paymentIssues', 'tvRecords', 'tvCountries', 'licences', 'seats', 'households'],
  parse: (target) => (typeof target.householdId === 'string' && DESK_KEY.test(target.householdId) ? { householdId: target.householdId } : null),
  resolve: async (db, { householdId }, now) => {
    const scope = await eraseScope(db, householdId, now);
    return scope === null ? null : { householdId, counts: scope.counts, notes: scope.notes, frozen: scope.frozen };
  },
  // A frozen household's TVs would answer as before once their seats are gone (step 94c3b).
  refuse: (found) => (found.frozen ? 'frozen' : panelBlobs() === null ? 'no-blobs' : null),
  notes: (found) => found.notes,
  auditTarget: (found) => `household ${found.householdId}`,
  count: (_db, found) => Promise.resolve(found.counts),
  run: async (db, found, expected, context) => {
    const blobs = panelBlobs();
    if (blobs === null) throw new Error('no blob store');
    try {
      const counts = await db.$transaction((tx) => eraseHouseholdIn(tx, found.householdId, blobs, context.now, expected), { timeout: ERASE_TIMEOUT_MS });
      return { counts, at: new Date(context.now).toISOString() };
    } catch (error) {
      if (!(error instanceof BlobDeleteFailed)) throw error;
      return { counts: { blobs: error.gone }, failed: 'blob-failed' };
    }
  },
};

/**
 * Forgets an address (the CLI's `forget-email`, and its `Subscriber` row): typed into the page, sent
 * in the body. The audit names it by its keyed hash (`recipientHash`), never the address.
 */
const FORGET: WriteSpec<{ readonly email: string }, { readonly email: string; readonly hash: string; readonly counts: Counts }> = {
  action: 'email.forget',
  keys: ['buyerRows', 'reminders', 'subscribers'],
  parse: (target) => {
    const email = typeof target.email === 'string' ? normalEmail(target.email) : null;
    return email === null ? null : { email };
  },
  needsMail: () => true,
  resolve: async (db, { email }, _now, mail) => {
    if (mail === null) return null;
    const counts = await forgetScope(db, email, mail.secret);
    return Object.values(counts).every((n) => n === 0) ? null : { email, hash: recipientHash(email, mail.secret), counts };
  },
  auditTarget: (found) => `email ${found.hash}`,
  count: (_db, found) => Promise.resolve(found.counts),
  run: async (db, found, expected, context) => {
    if (context.mail === null) throw new Error('no mail setup');
    const secret = context.mail.secret;
    return { counts: await db.$transaction((tx) => forgetEmailIn(tx, found.email, secret, expected)) };
  },
};

// --- Block a TV and freeze a household (step 94c3b) ----------------------------------------------------

/** A block's or a freeze's reason (legal Task 13): one of the terms' closed list when `needed`, none otherwise; `undefined` when refused. */
function blockReasonOf(value: unknown, needed: boolean): BlockReason | null | undefined {
  if (!needed) return value === undefined || value === null ? null : undefined;
  return BLOCK_REASONS.find((one) => one === value);
}

/**
 * Blocks a TV (`blocked`), with the reason from the terms' closed list (legal Task 13), or unblocks
 * it: its check answers `locked` + `blocked` with the reason and every TV route refuses it (step
 * 94c3a). The preview counts the TV and warns when its household is frozen (it answers blocked then
 * whatever its own block says).
 */
const blockWrite = (blocked: boolean): WriteSpec<{ readonly tvIdHash: string; readonly why: BlockReason | null }, { readonly tvIdHash: string; readonly why: BlockReason | null; readonly blocked: boolean; readonly frozen: boolean }> => ({
  action: blocked ? 'tv.block' : 'tv.unblock',
  keys: ['tvs'],
  parse: (target) => {
    const why = blockReasonOf(target.why, blocked);
    return typeof target.tvIdHash === 'string' && DESK_KEY.test(target.tvIdHash) && why !== undefined ? { tvIdHash: target.tvIdHash, why } : null;
  },
  resolve: async (db, { tvIdHash, why }) => {
    const scope = await blockScope(db, tvIdHash);
    return scope === null ? null : { tvIdHash, why, ...scope };
  },
  refuse: (found) => (found.blocked === blocked ? 'already' : null),
  notes: (found): Counts => (found.frozen ? { frozenHousehold: 1 } : {}),
  auditTarget: (found) => `tv ${found.tvIdHash}`,
  count: () => Promise.resolve({ tvs: 1 }),
  run: inTx(async (tx, found, expected, now) => ({ tvs: await setTvBlockedIn(tx, found.tvIdHash, blocked, now, expected.tvs ?? -1, found.why) })),
});

/**
 * Freezes a household (`frozen`) or unfreezes it: every TV seated in it answers blocked while it is
 * frozen. The preview counts the household and its seated TVs (checked again under its lock), and
 * warns of those blocked on their own.
 */
const freezeWrite = (frozen: boolean): WriteSpec<{ readonly householdId: string; readonly why: BlockReason | null }, { readonly householdId: string; readonly why: BlockReason | null; readonly frozen: boolean; readonly tvs: number; readonly blockedTvs: number }> => ({
  action: frozen ? 'household.freeze' : 'household.unfreeze',
  keys: ['households', 'tvs'],
  parse: (target) => {
    const why = blockReasonOf(target.why, frozen);
    return typeof target.householdId === 'string' && DESK_KEY.test(target.householdId) && why !== undefined ? { householdId: target.householdId, why } : null;
  },
  resolve: async (db, { householdId, why }) => {
    const scope = await freezeScope(db, householdId);
    return scope === null ? null : { householdId, why, ...scope };
  },
  refuse: (found) => (found.frozen === frozen ? 'already' : null),
  notes: (found): Counts => (found.blockedTvs > 0 ? { blockedTvs: found.blockedTvs } : {}),
  auditTarget: (found) => `household ${found.householdId}`,
  count: (_db, found) => Promise.resolve({ households: 1, tvs: found.tvs }),
  run: inTx((tx, found, expected, now) => setHouseholdFrozenIn(tx, found.householdId, frozen, now, { households: expected.households ?? -1, tvs: expected.tvs ?? -1 }, found.why)),
});

// --- Warn a TV or a household (terms 20.3, legal Task 13) ----------------------------------------------

/** A day in ms: a warning runs whole days from the write. */
const WARN_DAY_MS = 86_400_000;

/** A warning's target: a TV's hash or a household's id, not both. */
function warnTargetOf(target: Readonly<Record<string, unknown>>): WarnTarget | null {
  const { tvIdHash, householdId } = target;
  if ((tvIdHash === undefined) === (householdId === undefined)) return null;
  if (typeof tvIdHash === 'string' && DESK_KEY.test(tvIdHash)) return { tvIdHash };
  return typeof householdId === 'string' && DESK_KEY.test(householdId) ? { householdId } : null;
}

/** The audit's name for a warning's target: ids and hashes only. */
const warnAuditOf = (target: WarnTarget): string => ('tvIdHash' in target ? `tv ${target.tvIdHash}` : `household ${target.householdId}`);

/**
 * Warns a TV, or every TV of a household, before its licence may end for a breach (terms 20.2 and
 * 20.3): the reason from the terms' closed list and 1 to `WARN_DAYS_MAX` days to put things right,
 * from the write. Each check carries it while it runs, and the TV opens its Licence page with the
 * words once a day. A new warning replaces the one before. The preview says how many TVs it reaches
 * and warns when they answer blocked (a blocked TV is told its block, not the warning).
 */
const WARN: WriteSpec<{ readonly target: WarnTarget; readonly why: BlockReason; readonly days: number }, WarnScope & { readonly target: WarnTarget; readonly why: BlockReason; readonly days: number }> = {
  action: 'warn.set',
  keys: ['warnings'],
  parse: (target) => {
    const on = warnTargetOf(target);
    const why = BLOCK_REASONS.find((one) => one === target.why);
    const days = wholeIn(target.days, WARN_DAYS_MAX);
    return on === null || why === undefined || days === null ? null : { target: on, why, days };
  },
  resolve: async (db, { target, why, days }) => {
    const scope = await warnScope(db, target);
    return scope === null ? null : { ...scope, target, why, days };
  },
  notes: (found): Counts => ({ ...('householdId' in found.target ? { warnedTvs: found.tvs } : {}), ...(found.blocked ? { warnBlocked: 1 } : {}) }),
  auditTarget: (found) => `${warnAuditOf(found.target)} ${found.why} ${found.days} days`,
  count: () => Promise.resolve({ warnings: 1 }),
  run: inTx(async (tx, found, expected, now) => ({ warnings: await setWarnIn(tx, found.target, { why: found.why, until: now + found.days * WARN_DAY_MS }, expected.warnings ?? -1) })),
};

/** Ends a warning early (put right, or a mistake): the TV's next check carries none. */
const UNWARN: WriteSpec<WarnTarget, WarnScope & { readonly target: WarnTarget }> = {
  action: 'warn.clear',
  keys: ['warnings'],
  parse: warnTargetOf,
  resolve: async (db, target) => {
    const scope = await warnScope(db, target);
    return scope === null ? null : { ...scope, target };
  },
  refuse: (found) => (found.warn === null ? 'already' : null),
  auditTarget: (found) => warnAuditOf(found.target),
  count: () => Promise.resolve({ warnings: 1 }),
  run: inTx(async (tx, found, expected) => ({ warnings: await setWarnIn(tx, found.target, null, expected.warnings ?? -1) })),
};

// --- Move licences to another household -----------------------------------------------------------------

/**
 * Moves every licence of a household, or of a TV with no Lablo code, to the household of a new code
 * (`moveLicencesIn`): the old code joins no more, and its TVs lose their seats. `to` is the new
 * household's number, which the page makes from the code in the browser.
 */
const MOVE: WriteSpec<{ readonly from: MoveFrom; readonly to: string }, { readonly from: MoveFrom; readonly to: string; readonly scope: MoveCounts | MoveRefusal }> = {
  action: 'licence.move',
  keys: ['licences', 'seats'],
  parse: ({ householdId, tvIdHash, to }) => {
    if (typeof to !== 'string' || !DESK_KEY.test(to) || (householdId === undefined) === (tvIdHash === undefined)) return null;
    if (typeof householdId === 'string' && DESK_KEY.test(householdId)) return { from: { householdId }, to };
    return typeof tvIdHash === 'string' && DESK_KEY.test(tvIdHash) ? { from: { tvIdHash }, to } : null;
  },
  resolve: async (db, { from, to }) => {
    const scope = await moveScope(db, from, to);
    return scope === null ? null : { from, to, scope };
  },
  refuse: (found) => (typeof found.scope === 'string' ? found.scope : null),
  auditTarget: ({ from, to }) => `${'householdId' in from ? `household ${from.householdId}` : `tv ${from.tvIdHash}`} to household ${to}`,
  count: (_db, { scope }) => {
    if (typeof scope === 'string') throw new Error('a refused move reached its count');
    return Promise.resolve(scope);
  },
  run: inTx((tx, found, expected) => moveLicencesIn(tx, found.from, found.to, { licences: expected.licences ?? -1, seats: expected.seats ?? -1 })),
};

// --- The price book (step 94e2) --------------------------------------------------------------------

/** A price row's id as the book makes it (`newPriceId`), or a seeded one. */
const PRICE_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** The longest note a price takes, and the longest env value the copy form takes. */
export const PRICE_NOTE_MAX = 200;
const ENV_VALUE_MAX = 20_000;

/** A scope's refusal, kept as the found value so `refuse` can answer it. */
type Scoped<R> = R | { readonly refused: PriceRefusal };
const scoped = <R extends object>(found: R | PriceRefusal): Scoped<R> => (typeof found === 'string' ? { refused: found } : found);
const refusedOf = (found: object): PriceRefusal | null => ('refused' in found ? (found as { readonly refused: PriceRefusal }).refused : null);
const foundOf = <R extends object>(found: Scoped<R>): R => {
  if ('refused' in found) throw new Error('a refused price write reached its count');
  return found;
};

const productIn = (value: unknown): LicenceProduct | undefined => LICENCE_PRODUCTS.find((one) => one === value);
/** A positive amount in the book's format. */
const amountIn = (value: unknown): string | null => (typeof value === 'string' && PRICE_AMOUNT.test(value) && (centsOf(value) ?? 0) > 0 ? value : null);
/** A Cairo time from a `datetime-local` field: empty is null (now, or open); `undefined` when malformed. */
const cairoIn = (value: unknown): number | null | undefined => (value === '' || value === undefined || value === null ? null : typeof value === 'string' ? (cairoTime(value) ?? undefined) : undefined);

/** A new price as the form sends it (every field as text); null when a field is wrong (a country is two letters: there is no default price). A USD row's dollars are its amount (an empty dollars field takes it). */
function pricePlanOf(target: Readonly<Record<string, unknown>>): PricePlan | null {
  const product = productIn(target.product);
  const channel = PRICE_CHANNELS.find((one) => one === target.channel);
  const country = typeof target.country === 'string' && /^[A-Z]{2}$/.test(target.country) ? target.country : null;
  const currency = typeof target.currency === 'string' && /^[A-Z]{3}$/.test(target.currency) ? target.currency : null;
  const amount = amountIn(target.amount);
  const usd = currency !== 'USD' ? amountIn(target.usd) : target.usd === '' || target.usd === undefined || target.usd === amount ? amount : null;
  const from = cairoIn(target.from);
  const to = cairoIn(target.to);
  const note = textIn(target.note, PRICE_NOTE_MAX, false);
  if (product === undefined || channel === undefined || country === null || currency === null || amount === null || usd === null || from === undefined || to === undefined || note === undefined) return null;
  return { product, channel, country, currency, amount, usd, from, to, note };
}

/**
 * A new price (`priceChangeScope`): it closes the row live at its start and, for a period inside a
 * longer row, adds that row's copy after it; an LG or Samsung row added makes a portal task (step
 * 94e3). The preview warns when it is the book's first website price (`firstWeb`: the site stops
 * reading `LABLO_WEB_PRICES`), when it opens the website's sale (`opensSale`), and for a Samsung
 * price inside Samsung's three months (`samsungWait`) or for the US (`samsungUs`): warnings only,
 * never a refusal. The audit names the new row and its price.
 */
const PRICE_CHANGE: WriteSpec<PricePlan, Scoped<PriceChangeFound>> = {
  action: 'price.change',
  keys: ['closed', 'added', 'tasks'],
  parse: pricePlanOf,
  resolve: async (db, plan, now) => scoped(await priceChangeScope(db, plan, now, () => newPriceId(random))),
  refuse: refusedOf,
  notes: (found) => foundOf(found).notes,
  auditTarget: (found) => {
    const { id, plan } = foundOf(found);
    return `price ${id} ${plan.product} ${plan.channel} ${plan.country} ${plan.amount} ${plan.currency} (US$${plan.usd})`;
  },
  count: (_db, found) => Promise.resolve(foundOf(found).counts),
  run: inTx((tx, found, expected, now) => priceChangeIn(tx, foundOf(found), { closed: expected.closed ?? -1, added: expected.added ?? -1, tasks: expected.tasks ?? -1 }, now)),
};

/** Ends a price now, or cancels a scheduled one (`validTo = validFrom`); the preview warns when it ends the website's sale (`endsSale`). */
const PRICE_END: WriteSpec<{ readonly id: string }, Scoped<PriceEndFound>> = {
  action: 'price.end',
  keys: ['prices'],
  parse: (target) => (typeof target.id === 'string' && PRICE_ID.test(target.id) ? { id: target.id } : null),
  resolve: async (db, { id }, now) => {
    const found = await priceEndScope(db, id, now);
    return found === null ? null : scoped(found);
  },
  refuse: refusedOf,
  notes: (found) => foundOf(found).notes,
  auditTarget: (found) => {
    const row = foundOf(found);
    return `price ${row.id} ${row.product} ${row.channel} ${row.country}`;
  },
  count: () => Promise.resolve({ prices: 1 }),
  run: inTx(async (tx, found, expected) => ({ prices: await priceEndIn(tx, foundOf(found), expected.prices ?? -1) })),
};

/** A country's rules (`PriceCountry`): `lock` (the site's codes work only there) and `qrOnly` (only a TV's QR sells there). */
const PRICE_COUNTRY: WriteSpec<CountryFlags, Scoped<CountryFlags>> = {
  action: 'price.country',
  keys: ['countries'],
  parse: (target) => (typeof target.country === 'string' && /^[A-Z]{2}$/.test(target.country) && typeof target.lock === 'boolean' && typeof target.qrOnly === 'boolean' ? { country: target.country, lock: target.lock, qrOnly: target.qrOnly } : null),
  resolve: async (db, flags) => {
    const refused = await priceCountryScope(db, flags);
    return refused === null ? flags : { refused };
  },
  refuse: refusedOf,
  auditTarget: (found) => {
    const flags = foundOf(found);
    return `country ${flags.country} lock ${flags.lock} qrOnly ${flags.qrOnly}`;
  },
  count: () => Promise.resolve({ countries: 1 }),
  run: inTx(async (tx, found, expected, now) => {
    const countries = await priceCountryIn(tx, foundOf(found), now);
    if (countries !== expected.countries) throw new CountChanged('countries', expected.countries ?? -1, countries);
    return { countries };
  }),
};

/** A product's Paymentwall floor (`PriceFloor`, `priceFloorScope`'s rules); the audit names the floor before and after. */
const PRICE_FLOOR: WriteSpec<{ readonly product: LicenceProduct; readonly cents: number }, Scoped<FloorFound>> = {
  action: 'price.floor',
  keys: ['floors'],
  parse: (target) => {
    const product = productIn(target.product);
    const cents = typeof target.usd === 'string' ? centsOf(target.usd) : null;
    return product === undefined || cents === null ? null : { product, cents };
  },
  resolve: async (db, { product, cents }, now) => scoped(await priceFloorScope(db, product, cents, now)),
  refuse: refusedOf,
  auditTarget: (found) => {
    const floor = foundOf(found);
    return `floor ${floor.product} US$${(floor.was / 100).toFixed(2)} to US$${(floor.cents / 100).toFixed(2)}`;
  },
  count: () => Promise.resolve({ floors: 1 }),
  run: inTx(async (tx, found, expected, now) => {
    const floors = await priceFloorIn(tx, foundOf(found), now);
    if (floors !== expected.floors) throw new CountChanged('floors', expected.floors ?? -1, floors);
    return { floors };
  }),
};

/** A copy form's rates: `SAR=0.2667` pairs split by spaces or commas (US dollars per unit); null when one is malformed. */
function ratesOf(value: unknown): ReadonlyMap<string, number> | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  const rates = new Map<string, number>();
  for (const pair of value.split(/[\s,]+/).filter((one) => one !== '')) {
    const match = /^([A-Z]{3})=([0-9]{1,6}(?:\.[0-9]{1,6})?)$/.exec(pair);
    if (match === null || !(Number(match[2]) > 0)) return null;
    rates.set(match[1]!, Number(match[2]));
  }
  return rates;
}

/** `LABLO_WEB_PRICES`'s value copied into the book from now (`priceCopyScope`): once, while the book has no website price. */
const PRICE_COPY: WriteSpec<{ readonly drafts: EnvPriceDrafts; readonly rates: ReadonlyMap<string, number> }, Scoped<PriceCopyFound>> = {
  action: 'price.copy',
  keys: ['prices', 'countries'],
  parse: (target) => {
    const rates = ratesOf(target.rates ?? '');
    const drafts = typeof target.value === 'string' && target.value.length <= ENV_VALUE_MAX ? envPriceDrafts(target.value) : null;
    return drafts === null || rates === null ? null : { drafts, rates };
  },
  resolve: async (db, { drafts, rates }) => scoped(await priceCopyScope(db, drafts, rates)),
  refuse: refusedOf,
  notes: (): Counts => ({ firstWeb: 1, opensSale: 1 }),
  auditTarget: (found) => `price book from LABLO_WEB_PRICES (${foundOf(found).rows.length} prices)`,
  count: (_db, found) => Promise.resolve({ prices: foundOf(found).rows.length, countries: foundOf(found).countries.length }),
  run: inTx((tx, found, expected, now) => priceCopyIn(tx, foundOf(found), now, () => newPriceId(random), { prices: expected.prices ?? -1, countries: expected.countries ?? -1 })),
};

/** A portal task's id as the book makes it (`newPriceId`), or a seeded one. */
const TASK_ID = PRICE_ID;

/** Ticks a portal task done (step 94e3): the price is set in LG's or Samsung's portal. Samsung's three months count from the tick. */
const PORTAL_DONE: WriteSpec<{ readonly id: string }, Scoped<PortalTaskFound>> = {
  action: 'portal.done',
  keys: ['tasks'],
  parse: (target) => (typeof target.id === 'string' && TASK_ID.test(target.id) ? { id: target.id } : null),
  resolve: async (db, { id }) => {
    const found = await portalDoneScope(db, id);
    return found === null ? null : scoped(found);
  },
  refuse: refusedOf,
  auditTarget: (found) => {
    const task = foundOf(found);
    return `portal task ${task.id} ${task.channel} ${task.country} ${task.product} price ${task.priceId}`;
  },
  count: () => Promise.resolve({ tasks: 1 }),
  run: inTx(async (tx, found, expected, now) => ({ tasks: await portalDoneIn(tx, foundOf(found), now, expected.tasks ?? -1) })),
};

/** The desk's writes by name, for the actions (`src/app/actions.ts`). */
export const DESK_WRITES = {
  refund: REFUND,
  voucher: VOUCHER,
  voucherStop: VOUCHER_STOP,
  seats: SEATS,
  removals: REMOVALS,
  reissue: REISSUE,
  resend: RESEND,
  erase: ERASE,
  forget: FORGET,
  block: blockWrite(true),
  unblock: blockWrite(false),
  freeze: freezeWrite(true),
  unfreeze: freezeWrite(false),
  warn: WARN,
  unwarn: UNWARN,
  move: MOVE,
  make: MAKE,
  batchClose: BATCH_CLOSE,
  reseal: RESEAL,
  priceChange: PRICE_CHANGE,
  priceEnd: PRICE_END,
  priceCountry: PRICE_COUNTRY,
  priceFloor: PRICE_FLOOR,
  priceCopy: PRICE_COPY,
  portalDone: PORTAL_DONE,
} as const;
export type DeskWrite = keyof typeof DESK_WRITES;

// --- The frame ----------------------------------------------------------------------------------

/** The preview: `{ target }` read, found and counted. Writes nothing and audits nothing. */
export async function previewWrite(write: DeskWrite, db: MainDb, input: unknown, now: () => number = Date.now): Promise<PreviewAnswer> {
  const spec = DESK_WRITES[write] as WriteSpec<unknown, unknown>;
  const target = record(record(input)?.target);
  const parsed = target === null ? null : spec.parse(target);
  if (parsed === null) return { ok: false, reason: 'bad-input' };
  const mail = spec.needsMail?.(parsed) === true ? panelMail() : null;
  if (spec.needsMail?.(parsed) === true && mail === null) return { ok: false, reason: 'no-mail' };
  const found = await spec.resolve(db, parsed, now(), mail);
  if (found === null) return { ok: false, reason: 'not-found' };
  const refused = spec.refuse?.(found) ?? null;
  if (refused !== null) return { ok: false, reason: refused };
  return { ok: true, counts: await spec.count(db, found), alone: spec.alone === undefined ? [] : await spec.alone(db, found), ...(spec.notes === undefined ? {} : { notes: spec.notes(found) }) };
}

/** What a do needs of the panel: its own database (the audit), the clock and its push (`adminAlert`, which never rejects; step 94f6a). */
export interface WriteDeps {
  readonly db: AdminTx;
  readonly now: () => number;
  readonly alert?: (text: string) => Promise<void>;
}

/** A write's push after it changed something; a failed read is logged by its kind, never failing the write that is done. */
async function pushOf<R>(spec: WriteSpec<unknown, R>, db: MainDb, found: R, ran: Ran, alert: (text: string) => Promise<void>): Promise<void> {
  let text: string | null;
  try {
    text = (await spec.push?.(db, found, ran)) ?? null;
  } catch (error) {
    console.warn(`desk: the ${spec.action} push's read failed (${error instanceof Error ? error.name : typeof error})`);
    return;
  }
  if (text !== null) await alert(text);
}

/**
 * The do: `{ target, counts, reason }`. Audited in two rows (`start` with the counts and the
 * reason, then `ok` with what changed, or `refused` with the count that differed); the write runs
 * between them in one main-database transaction.
 */
export async function doWrite(write: DeskWrite, deps: WriteDeps, session: { readonly tokenHash: string }, db: MainDb, input: unknown): Promise<DoAnswer> {
  const spec = DESK_WRITES[write] as WriteSpec<unknown, unknown>;
  const form = record(input);
  const target = record(form?.target);
  const parsed = target === null ? null : spec.parse(target);
  const expected = countsOf(form?.counts, spec.keys);
  if (parsed === null || expected === null) return { ok: false, reason: 'bad-input' };
  const reason = reasonOf(form?.reason);
  if (reason === null) return { ok: false, reason: 'no-reason' };
  const needsMail = spec.needsMail?.(parsed) === true;
  const mail = needsMail ? panelMail() : null;
  if (needsMail && mail === null) return { ok: false, reason: 'no-mail' };
  const found = await spec.resolve(db, parsed, deps.now(), mail);
  if (found === null) return { ok: false, reason: 'not-found' };
  const refused = spec.refuse?.(found) ?? null;
  if (refused !== null) return { ok: false, reason: refused };
  return audited<DoAnswer>(deps.db, { action: spec.action, target: spec.auditTarget(found), before: { counts: expected }, reason, sessionHash: session.tokenHash }, deps.now, async () => {
    try {
      const ran = await spec.run(db, found, expected, { now: deps.now(), mail });
      // The audit gets the counts, the mail's outcome and an erase's date; a reissue's code and a batch's codes go only to the answer.
      const after = { counts: ran.counts, ...(ran.mail === undefined ? {} : { mail: ran.mail }), ...(ran.at === undefined ? {} : { at: ran.at }) };
      if (ran.failed !== undefined) return { outcome: 'failed', after, value: { ok: false, reason: ran.failed } };
      const alone = spec.alone === undefined ? [] : await spec.alone(db, found);
      if (deps.alert !== undefined) await pushOf(spec, db, found, ran, deps.alert);
      return {
        outcome: 'ok',
        after,
        value: {
          ok: true,
          counts: ran.counts,
          alone,
          ...(ran.code === undefined ? {} : { code: ran.code }),
          ...(ran.mail === undefined ? {} : { mail: ran.mail }),
          ...(ran.at === undefined ? {} : { at: ran.at }),
          ...(ran.batchId === undefined ? {} : { batchId: ran.batchId }),
          ...(ran.codes === undefined ? {} : { codes: ran.codes }),
        },
      };
    } catch (error) {
      if (!(error instanceof CountChanged)) throw error;
      return { outcome: 'refused', after: { changed: error.what, expected: error.expected, found: error.found }, value: { ok: false, reason: 'changed' } };
    }
  });
}
