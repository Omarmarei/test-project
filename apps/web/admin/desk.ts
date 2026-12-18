/**
 * The admin panel's find and support desk (RELAY step 94b1; docs/design/admin-panel.md "### 2. Find
 * and support desk"): what a typed query is, the search, and the reads behind its household, TV and
 * order pages. Read-only: the panel reads the main database as `lablo_admin`, which writes nothing
 * (94b2 adds its column grants with the actions).
 *
 * A Lablo code never reaches the server: the panel's search box derives the household's id from it
 * in the browser, and `sortDeskQuery` refuses one typed here (`lablo-code`) without searching it.
 * Nothing here logs a query.
 */
import { readBackupCode } from '@lablo/crypto/backup-code';
import { diagReportSchema, parseTvId, tvIdHashStarts, tvIdLabel } from '@lablo/protocol';
import type { CodeLicence, DiagReport, Licence } from '@lablo/protocol';
import { SYNC_HOUSEHOLD_MAX_BYTES } from '@lablo/protocol/sync';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client';
import type { CoverRow } from '../src/server/licence';
import { codeCover, countingLicence, seatRemovalsAt, voucherHash } from '../src/server/licence';
import type { LicenceRow } from '../src/server/reissue';
import { LICENCE_FIELDS } from '../src/server/reissue';
import { storeRefHash } from '../src/server/stores/products';
import { codeBatches } from './batches';
import { normalEmail } from '../src/subscribe/email';
import { paymentIssuesOf } from './compliance';

/** The longest query the desk reads (an email's 254, with room). */
export const DESK_QUERY_MAX = 300;

/** The shapes a typed query can have; a text with several shapes is searched as each. */
export type DeskQuery =
  /** A website order's id: `o` and 32 hex characters. */
  | { readonly kind: 'order'; readonly id: string }
  /** A support code (`diag.ts`): 6 Crockford characters. */
  | { readonly kind: 'support'; readonly code: string }
  /** A voucher's or a website order's code, by its hash (`voucherHash`): 12 Crockford characters. */
  | { readonly kind: 'code'; readonly codeHash: string }
  /** An email address, as the tables keep it (`normalEmail`). */
  | { readonly kind: 'email'; readonly email: string }
  /** A TV ID (`tvIdLabel`'s form). */
  | { readonly kind: 'tv-id'; readonly tvId: string }
  /** A full `tvIdHash` or `householdId`: 43 base64url characters. */
  | { readonly kind: 'hash'; readonly value: string }
  /** A store's invoice or Paymentwall `ref`, by its hash (`storeRefHash`). */
  | { readonly kind: 'ref'; readonly refHash: string };

export type DeskSorted = { readonly ok: true; readonly queries: readonly DeskQuery[] } | { readonly ok: false; readonly reason: 'empty' | 'too-long' | 'lablo-code' };

const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]+$/;
const ORDER_ID = /^o[0-9a-f]{32}$/;
const HASH = /^[A-Za-z0-9_-]{43}$/;

/** Crockford base32 as typed: any case, spaces and dashes dropped, I and L read as 1, O as 0; null if another character is left. */
function crockford(text: string): string | null {
  const plain = text.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return CROCKFORD.test(plain) ? plain : null;
}

/**
 * Sorts a typed query by shape (step 94b1). A Lablo code is refused: the search box sends its
 * household's id instead, so one arriving here was typed past the box, and it is never searched.
 * Every text but an email is also searched as a store's reference, which can look like anything.
 */
export function sortDeskQuery(typed: string): DeskSorted {
  const text = typed.trim();
  if (text === '') return { ok: false, reason: 'empty' };
  if (text.length > DESK_QUERY_MAX) return { ok: false, reason: 'too-long' };
  if (readBackupCode(text) !== null) return { ok: false, reason: 'lablo-code' };
  if (text.includes('@')) {
    const email = normalEmail(text);
    return email === null ? { ok: true, queries: [] } : { ok: true, queries: [{ kind: 'email', email }] };
  }
  const queries: DeskQuery[] = [];
  if (ORDER_ID.test(text.toLowerCase())) queries.push({ kind: 'order', id: text.toLowerCase() });
  const plain = crockford(text);
  if (plain !== null && plain.length === 6) queries.push({ kind: 'support', code: plain });
  if (plain !== null && plain.length === 12) queries.push({ kind: 'code', codeHash: voucherHash(plain) });
  const tvId = parseTvId(text);
  if (tvId !== null) queries.push({ kind: 'tv-id', tvId });
  if (HASH.test(text)) queries.push({ kind: 'hash', value: text });
  queries.push({ kind: 'ref', refHash: storeRefHash(text) });
  return { ok: true, queries };
}

/** The desk's pages, by what their key is. */
export type DeskPage = 'household' | 'tv' | 'order' | 'report';

/** Which row a query found. */
export type DeskMatch = 'order' | 'support-report' | 'voucher' | 'website-code' | 'buyer-email' | 'newsletter' | 'tv' | 'household' | 'receipt' | 'website-ref';

/** One search result: plain data (no bigint, dates as ISO text), so it crosses a server action. */
export interface DeskHit {
  readonly match: DeskMatch;
  /** The page that shows it, or null: a newsletter address, a voucher no TV used. */
  readonly page: DeskPage | null;
  /** The page's key (a householdId, a tvIdHash, an order id, a support code); else ''. */
  readonly key: string;
  /** When the matched row was made. */
  readonly at: string;
  /** Plain facts for the result's line (a kind, a store, a platform, a count): never an email or a code. */
  readonly facts: readonly string[];
}

/** A licence's owner as a page: its household, or the TV it is the own licence of. */
function ownerPage(row: { readonly householdId: string | null; readonly tvIdHash: string | null }): { page: DeskPage | null; key: string } {
  if (row.householdId !== null) return { page: 'household', key: row.householdId };
  if (row.tvIdHash !== null) return { page: 'tv', key: row.tvIdHash };
  return { page: null, key: '' };
}

/** A TV's page: its household's when it has a seat, else its own. */
function tvPage(tvIdHash: string, seat: { readonly householdId: string } | null): { page: DeskPage; key: string } {
  return seat === null ? { page: 'tv', key: tvIdHash } : { page: 'household', key: seat.householdId };
}

async function searchOne(client: PrismaClient, query: DeskQuery): Promise<DeskHit[]> {
  switch (query.kind) {
    case 'order': {
      const order = await client.webOrder.findUnique({ where: { id: query.id }, select: { id: true, kind: true, createdAt: true, paidAt: true, refundedAt: true } });
      return order === null ? [] : [orderHit('order', order)];
    }
    case 'support': {
      const report = await client.diagReport.findUnique({ where: { code: query.code }, select: { code: true, platform: true, appVersion: true, createdAt: true } });
      return report === null ? [] : [{ match: 'support-report', page: 'report', key: report.code, at: report.createdAt.toISOString(), facts: [report.platform, report.appVersion] }];
    }
    case 'code': {
      const hits: DeskHit[] = [];
      const voucher = await client.voucher.findUnique({ where: { codeHash: query.codeHash }, select: { kind: true, uses: true, maxUses: true, createdAt: true } });
      if (voucher !== null) {
        const facts = [voucher.kind, `${voucher.uses}/${voucher.maxUses} uses`];
        const licences = await client.licence.findMany({ where: { voucherHash: query.codeHash }, orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true } });
        if (licences.length === 0) hits.push({ match: 'voucher', page: null, key: '', at: voucher.createdAt.toISOString(), facts });
        for (const licence of licences) hits.push({ match: 'voucher', ...ownerPage(licence), at: voucher.createdAt.toISOString(), facts });
      }
      const order = await client.webOrder.findUnique({ where: { codeHash: query.codeHash }, select: { id: true, kind: true, createdAt: true, paidAt: true, refundedAt: true } });
      if (order !== null) hits.push(orderHit('website-code', order));
      return hits;
    }
    case 'email': {
      const hits: DeskHit[] = [];
      const buyers = await client.buyerMail.findMany({ where: { email: query.email }, orderBy: { createdAt: 'asc' }, select: { householdId: true, orderId: true, lang: true, gift: true, confirmedAt: true, createdAt: true } });
      for (const buyer of buyers) {
        const where = buyer.householdId !== null ? { page: 'household' as const, key: buyer.householdId } : buyer.orderId !== null ? { page: 'order' as const, key: buyer.orderId } : { page: null, key: '' };
        hits.push({ match: 'buyer-email', ...where, at: buyer.createdAt.toISOString(), facts: [buyer.lang, buyer.gift ? 'gift' : 'own', buyer.confirmedAt === null ? 'not confirmed' : 'confirmed'] });
      }
      const subscriber = await client.subscriber.findUnique({ where: { email: query.email }, select: { lang: true, confirmedAt: true, createdAt: true } });
      if (subscriber !== null) hits.push({ match: 'newsletter', page: null, key: '', at: subscriber.createdAt.toISOString(), facts: [subscriber.lang, subscriber.confirmedAt === null ? 'not confirmed' : 'confirmed'] });
      return hits;
    }
    case 'tv-id': {
      // 45 bits: the 7 whole characters and 3 of the 8th's 6 bits, so 8 possible starts; `tvIdLabel` then checks each row.
      const starts = tvIdHashStarts(query.tvId);
      const trials = await client.$queryRaw<{ tvIdHash: string }[]>`SELECT "tvIdHash" FROM "Trial" WHERE left("tvIdHash", 8) = ANY(${starts})`;
      const hashes = trials.map((row) => row.tvIdHash).filter((hash) => tvIdLabel(hash) === query.tvId);
      return tvHits(client, hashes);
    }
    case 'hash': {
      const hits = await tvHits(client, [query.value]);
      const household = await client.household.findUnique({ where: { id: query.value }, select: { id: true, createdAt: true } });
      if (household !== null) hits.push({ match: 'household', page: 'household', key: household.id, at: household.createdAt.toISOString(), facts: [] });
      return hits;
    }
    case 'ref': {
      const hits: DeskHit[] = [];
      const licences = await client.licence.findMany({ where: { receiptHash: query.refHash }, orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true, store: true, kind: true, createdAt: true } });
      for (const licence of licences) hits.push({ match: 'receipt', ...ownerPage(licence), at: licence.createdAt.toISOString(), facts: [licence.store, licence.kind] });
      const order = await client.webOrder.findUnique({ where: { refHash: query.refHash }, select: { id: true, kind: true, createdAt: true, paidAt: true, refundedAt: true } });
      if (order !== null) hits.push(orderHit('website-ref', order));
      return hits;
    }
  }
}

function orderHit(match: DeskMatch, order: { readonly id: string; readonly kind: string; readonly createdAt: Date; readonly paidAt: Date | null; readonly refundedAt: Date | null }): DeskHit {
  const state = order.refundedAt !== null ? 'refunded' : order.paidAt !== null ? 'paid' : 'not paid';
  return { match, page: 'order', key: order.id, at: order.createdAt.toISOString(), facts: [order.kind, state] };
}

async function tvHits(client: PrismaClient, hashes: readonly string[]): Promise<DeskHit[]> {
  if (hashes.length === 0) return [];
  const trials = await client.trial.findMany({
    where: { tvIdHash: { in: [...hashes] } },
    orderBy: { firstSeen: 'asc' },
    select: { tvIdHash: true, platform: true, firstSeen: true, seat: { select: { householdId: true } } },
  });
  return trials.map((trial) => ({ match: 'tv', ...tvPage(trial.tvIdHash, trial.seat), at: trial.firstSeen.toISOString(), facts: [tvIdLabel(trial.tvIdHash) ?? '', trial.platform] }));
}

/** Searches each of the sorter's queries; a row two queries found shows once. */
export async function deskSearch(client: PrismaClient, queries: readonly DeskQuery[]): Promise<DeskHit[]> {
  const seen = new Set<string>();
  const hits: DeskHit[] = [];
  for (const query of queries) {
    for (const hit of await searchOne(client, query)) {
      const id = `${hit.match} ${hit.page ?? ''} ${hit.key} ${hit.at}`;
      if (seen.has(id)) continue;
      seen.add(id);
      hits.push(hit);
    }
  }
  return hits;
}

/**
 * What a purchase paid (RELAY step 94e4), each null when unknown: the store's amount and currency
 * (Samsung's list price before promotions; a QR's or website order's signed price; LG's only when
 * Paymentwall sends the currency), the US dollars Paymentwall reported, and the geo country of
 * the request that set the price.
 */
export interface DeskPaid {
  readonly amount: string | null;
  readonly currency: string | null;
  readonly usd: string | null;
  readonly country: string | null;
}

/** A row's purchase columns as the desk shows them: the dollars as text. */
function deskPaid(row: { readonly amount: string | null; readonly currency: string | null; readonly usd: { toFixed(digits: number): string } | null; readonly country: string | null }): DeskPaid {
  return { amount: row.amount, currency: row.currency, usd: row.usd === null ? null : row.usd.toFixed(2), country: row.country };
}

const PAID_FIELDS = { amount: true, currency: true, usd: true, country: true } as const;

/** A licence on a desk page, with what it does now. */
export interface DeskLicence extends LicenceRow {
  /** What its purchase paid (step 94e4); all null for a code's, a trial's or an older licence. */
  readonly paid: DeskPaid;
  /** Paid with a voucher or a website order's code (its hash, never the code). */
  readonly voucherHash: string | null;
  /** For a household's One: the TV it covers now (`codeCover`), or null when it found none. */
  readonly coversTvIdHash: string | null;
  /** Its code's batch and number there (step 94d2), or null: no code, a website order's code, or one from before batches. */
  readonly codeBatch: { readonly batchId: string; readonly index: number } | null;
}

/** The licences as a desk page shows them: what each covers now, and its code's batch. */
async function deskLicencesOf(client: PrismaClient, rows: readonly (LicenceRow & { readonly voucherHash: string | null } & Parameters<typeof deskPaid>[0])[], covers: ReadonlyMap<bigint, string>): Promise<DeskLicence[]> {
  const batches = await codeBatches(client, rows.flatMap((row) => (row.voucherHash === null ? [] : [row.voucherHash])));
  return rows.map(({ amount, currency, usd, country, ...row }) => ({
    ...row,
    paid: deskPaid({ amount, currency, usd, country }),
    coversTvIdHash: covers.get(row.id) ?? null,
    codeBatch: row.voucherHash === null ? null : (batches.get(row.voucherHash) ?? null),
  }));
}

/** A buyer's row as the desk shows it: its mail state, never its sealed code or its tokens. */
export interface DeskBuyer {
  readonly id: string;
  readonly email: string;
  readonly lang: string;
  readonly orderId: string | null;
  readonly householdId: string | null;
  readonly gift: boolean;
  readonly createdAt: Date;
  readonly confirmedAt: Date | null;
  readonly mailedAt: Date | null;
  readonly mailTries: number;
  readonly lostLinkAt: Date | null;
  /** Whether a code waits sealed for the mail (the sealed code itself is never read). */
  readonly codeWaiting: boolean;
}

/** What a TV's checks recorded (step 94c2), and its block (step 94c3a). */
export interface DeskTvChecks {
  readonly blockedAt: Date | null;
  readonly lastCheckAt: Date | null;
  readonly lastAppVersion: string | null;
  /** The latest country of its checks (the geo header's two letters). */
  readonly country: string | null;
  /** The country its TV's store answers to, as the TV sent it. */
  readonly storeCountry: string | null;
  /** The last check from an address on the VPN list (the address itself is never kept). */
  readonly vpnSeenAt: Date | null;
}

const TV_CHECK_FIELDS = { blockedAt: true, lastCheckAt: true, lastAppVersion: true, country: true, storeCountry: true, vpnSeenAt: true } as const;
const NO_CHECKS: DeskTvChecks = { blockedAt: null, lastCheckAt: null, lastAppVersion: null, country: null, storeCountry: null, vpnSeenAt: null };

/** A payment that needed a person (`licence.ts`'s PAYMENT_ISSUES): no licence written, the money asked back, or cancelled at Samsung. */
export interface DeskPaymentIssue {
  readonly id: bigint;
  readonly kind: string;
  readonly store: string;
  readonly householdId: string | null;
  readonly tvIdHash: string | null;
  readonly at: Date;
  /** What was paid, both or neither. */
  readonly amount: string | null;
  readonly currency: string | null;
}

const PAYMENT_ISSUE_FIELDS = { id: true, kind: true, store: true, householdId: true, tvIdHash: true, at: true, amount: true, currency: true } as const;

/** A trial row's check fields, and nothing else of it. */
const checksOf = (trial: DeskTvChecks): DeskTvChecks => ({
  blockedAt: trial.blockedAt,
  lastCheckAt: trial.lastCheckAt,
  lastAppVersion: trial.lastAppVersion,
  country: trial.country,
  storeCountry: trial.storeCountry,
  vpnSeenAt: trial.vpnSeenAt,
});

/** A TV on the household page: its seat, its trial row, and what covers it now. */
export interface DeskTv extends DeskTvChecks {
  readonly tvIdHash: string;
  readonly tvId: string;
  readonly seatId: string;
  readonly platform: string;
  readonly addedAt: Date;
  readonly seenAt: Date;
  readonly firstSeen: Date;
  readonly lockFrom: Date | null;
  readonly lockCountry: string | null;
  readonly noTrial: boolean;
  readonly cover: Licence | null;
}

export interface DeskTimelineEntry {
  readonly at: Date;
  readonly what: 'household-made' | 'tv-first-seen' | 'tv-added' | 'tv-seen' | 'licence' | 'refund' | 'removal' | 'sync-write' | 'buyer-row' | 'buyer-confirmed' | 'code-mailed' | 'frozen' | 'tv-blocked' | 'payment-issue';
  /** The row it came from: a TV ID, a licence's number and kind, a sync slot; never an email. */
  readonly detail: string;
}

export interface DeskHousehold {
  readonly id: string;
  readonly createdAt: Date;
  /** Frozen (step 94c3a): every TV seated in it answers blocked. */
  readonly frozenAt: Date | null;
  /** Its warning (terms 20.3, legal Task 13): the reason and the date it runs to, both or neither; kept after the date until the panel ends it. */
  readonly warnWhy: string | null;
  readonly warnUntil: Date | null;
  /** The household its licences moved to: its code was replaced (moving.ts); null while it wasn't. */
  readonly movedTo: string | null;
  readonly tvs: readonly DeskTv[];
  /** Its payments' issues and its TVs' own, oldest first (`paymentIssuesOf`). */
  readonly paymentIssues: readonly DeskPaymentIssue[];
  /** The household's licences and its TVs' own, oldest first. */
  readonly licences: readonly DeskLicence[];
  /** What the code itself holds now, or null. */
  readonly code: CodeLicence | null;
  /** The removals that count now, and when one more is allowed (`seatRemovalsAt`). */
  readonly removals: { readonly counted: readonly Date[]; readonly until: Date | null; readonly kept: number };
  readonly sync: { readonly slots: readonly { readonly slot: string; readonly rev: number; readonly size: number; readonly updatedAt: Date }[]; readonly bytes: number; readonly maxBytes: number; readonly latest: Date | null; readonly floor: number };
  readonly buyers: readonly DeskBuyer[];
  /** The website orders whose codes gave its licences. */
  readonly orders: readonly { readonly id: string; readonly kind: string; readonly paidAt: Date | null; readonly refundedAt: Date | null }[];
  /** Every dated row above, newest first. */
  readonly timeline: readonly DeskTimelineEntry[];
}

const DESK_LICENCE_FIELDS = { ...LICENCE_FIELDS, voucherHash: true, ...PAID_FIELDS } as const;
const BUYER_FIELDS = { id: true, email: true, lang: true, orderId: true, householdId: true, gift: true, createdAt: true, confirmedAt: true, mailedAt: true, mailTries: true, lostLinkAt: true } as const;

async function buyersWhere(client: PrismaClient, where: Prisma.BuyerMailWhereInput): Promise<DeskBuyer[]> {
  const rows = await client.buyerMail.findMany({ where, orderBy: { createdAt: 'asc' }, select: BUYER_FIELDS });
  const waiting = await client.buyerMail.findMany({ where: { AND: [where, { sealedCode: { not: null } }] }, select: { id: true } });
  const sealed = new Set(waiting.map((row) => row.id));
  return rows.map((row) => ({ ...row, codeWaiting: sealed.has(row.id) }));
}

function licenceLabel(row: LicenceRow): string {
  return `#${String(row.id)} ${row.kind} (${row.store})`;
}

/** The household page's data at `now` (step 94b1); null when no row has the id. */
export async function householdDesk(client: PrismaClient, householdId: string, now: number): Promise<DeskHousehold | null> {
  const household = await client.household.findUnique({ where: { id: householdId }, select: { id: true, createdAt: true, seatRemovals: true, syncFloor: true, frozenAt: true, warnWhy: true, warnUntil: true, movedTo: true } });
  if (household === null) return null;
  const seats = await client.$queryRaw<{ id: string; tvIdHash: string; addedAt: Date; seenAt: Date }[]>`
    SELECT "id", "tvIdHash", "addedAt", "seenAt" FROM "Seat" WHERE "householdId" = ${householdId} ORDER BY "addedAt", "id" COLLATE "C"`;
  const seatHashes = seats.map((seat) => seat.tvIdHash);
  const trials = await client.trial.findMany({ where: { tvIdHash: { in: seatHashes } }, select: { tvIdHash: true, platform: true, firstSeen: true, lockFrom: true, lockCountry: true, noTrial: true, ...TV_CHECK_FIELDS } });
  const trialOf = new Map(trials.map((trial) => [trial.tvIdHash, trial]));
  const licences = await client.licence.findMany({
    where: { OR: [{ householdId }, { householdId: null, tvIdHash: { in: seatHashes } }] },
    orderBy: { id: 'asc' },
    select: DESK_LICENCE_FIELDS,
  });
  const counting: CoverRow[] = licences.filter((row) => row.refundedAt === null);
  // A blocked TV takes none of the code's Ones (step 94c3a), as in its token.
  const cover = codeCover(seatHashes, householdId, counting, now, new Set(trials.filter((trial) => trial.blockedAt !== null).map((trial) => trial.tvIdHash)));

  const tvs: DeskTv[] = seats.map((seat) => {
    const trial = trialOf.get(seat.tvIdHash);
    return {
      ...NO_CHECKS,
      ...(trial === undefined ? {} : checksOf(trial)),
      tvIdHash: seat.tvIdHash,
      tvId: tvIdLabel(seat.tvIdHash) ?? '',
      seatId: seat.id,
      platform: trial?.platform ?? '',
      addedAt: seat.addedAt,
      seenAt: seat.seenAt,
      firstSeen: trial?.firstSeen ?? seat.addedAt,
      lockFrom: trial?.lockFrom ?? null,
      lockCountry: trial?.lockCountry ?? null,
      noTrial: trial?.noTrial ?? false,
      cover: cover.covers.get(seat.tvIdHash) ?? null,
    };
  });
  const deskLicences = await deskLicencesOf(client, licences, cover.ones);

  const removals = seatRemovalsAt(household.seatRemovals, now);
  const slots = await client.syncSlot.findMany({ where: { householdId }, orderBy: { slot: 'asc' }, select: { slot: true, rev: true, size: true, updatedAt: true } });
  const latest = slots.reduce<Date | null>((at, slot) => (at === null || slot.updatedAt > at ? slot.updatedAt : at), null);

  const codeHashes = [...new Set(licences.flatMap((row) => (row.voucherHash === null ? [] : [row.voucherHash])))];
  const orders = codeHashes.length === 0 ? [] : await client.webOrder.findMany({ where: { codeHash: { in: codeHashes } }, orderBy: { createdAt: 'asc' }, select: { id: true, kind: true, paidAt: true, refundedAt: true } });
  const buyers = await buyersWhere(client, { OR: [{ householdId }, ...(orders.length === 0 ? [] : [{ orderId: { in: orders.map((order) => order.id) } }])] });
  const paymentIssues = await client.paymentIssue.findMany({ where: paymentIssuesOf(householdId, seatHashes), orderBy: { id: 'asc' }, select: PAYMENT_ISSUE_FIELDS });

  const timeline: DeskTimelineEntry[] = [{ at: household.createdAt, what: 'household-made', detail: '' }];
  if (household.frozenAt !== null) timeline.push({ at: household.frozenAt, what: 'frozen', detail: '' });
  for (const tv of tvs) {
    timeline.push({ at: tv.firstSeen, what: 'tv-first-seen', detail: tv.tvId });
    timeline.push({ at: tv.addedAt, what: 'tv-added', detail: tv.tvId });
    timeline.push({ at: tv.seenAt, what: 'tv-seen', detail: tv.tvId });
    if (tv.blockedAt !== null) timeline.push({ at: tv.blockedAt, what: 'tv-blocked', detail: tv.tvId });
  }
  for (const issue of paymentIssues) timeline.push({ at: issue.at, what: 'payment-issue', detail: `${issue.kind} (${issue.store})` });
  for (const row of licences) {
    timeline.push({ at: row.createdAt, what: 'licence', detail: licenceLabel(row) });
    if (row.refundedAt !== null) timeline.push({ at: row.refundedAt, what: 'refund', detail: licenceLabel(row) });
  }
  for (const at of household.seatRemovals) timeline.push({ at, what: 'removal', detail: '' });
  for (const slot of slots) timeline.push({ at: slot.updatedAt, what: 'sync-write', detail: slot.slot });
  for (const buyer of buyers) {
    timeline.push({ at: buyer.createdAt, what: 'buyer-row', detail: buyer.orderId ?? '' });
    if (buyer.confirmedAt !== null) timeline.push({ at: buyer.confirmedAt, what: 'buyer-confirmed', detail: buyer.orderId ?? '' });
    if (buyer.mailedAt !== null) timeline.push({ at: buyer.mailedAt, what: 'code-mailed', detail: buyer.orderId ?? '' });
  }
  timeline.sort((a, b) => b.at.getTime() - a.at.getTime());

  return {
    id: household.id,
    createdAt: household.createdAt,
    frozenAt: household.frozenAt,
    warnWhy: household.warnWhy,
    warnUntil: household.warnUntil,
    movedTo: household.movedTo,
    tvs,
    paymentIssues,
    licences: deskLicences,
    code: cover.code,
    removals: { counted: removals.counted, until: removals.until === null ? null : new Date(removals.until), kept: household.seatRemovals.length },
    sync: { slots, bytes: slots.reduce((sum, slot) => sum + slot.size, 0), maxBytes: SYNC_HOUSEHOLD_MAX_BYTES, latest, floor: household.syncFloor },
    buyers,
    orders,
    timeline,
  };
}

/** A country a TV's checks came from (`TvCountry`, step 94c2): kept a year from its last check. */
export interface DeskTvCountry {
  readonly country: string;
  readonly firstSeen: Date;
  readonly lastSeen: Date;
  readonly checks: number;
}

/** What a TV agreed to (`TermsAgreement`): which text and version, in which language, when by its own clock and by ours, and where. */
export interface DeskAgreement {
  readonly kind: string;
  readonly version: string;
  readonly lang: string;
  readonly agreedAt: Date;
  readonly receivedAt: Date;
  readonly country: string | null;
  readonly storeCountry: string | null;
}

/** The most agreements a TV's page lists: one for each published version of two texts, so more than this is years away. */
const AGREEMENTS_SHOWN = 50;

export interface DeskTvAlone extends DeskTvChecks {
  readonly tvIdHash: string;
  readonly tvId: string;
  readonly platform: string;
  readonly firstSeen: Date;
  readonly lockFrom: Date | null;
  readonly lockCountry: string | null;
  readonly noTrial: boolean;
  /** Its household, when it has a seat (the household page shows it then). */
  readonly householdId: string | null;
  /** When its household was frozen (it answers blocked then, whatever its own block), or null. */
  readonly householdFrozenAt: Date | null;
  /** Its warning (terms 20.3, legal Task 13): the reason and the date it runs to, both or neither; kept after the date until the panel ends it. */
  readonly warnWhy: string | null;
  readonly warnUntil: Date | null;
  /** The countries of its checks, the latest first. */
  readonly countries: readonly DeskTvCountry[];
  /** What it agreed to, the latest first. */
  readonly agreements: readonly DeskAgreement[];
  /** Its payments refused by a block or a freeze, oldest first. */
  readonly paymentIssues: readonly DeskPaymentIssue[];
  /** Its own licences, oldest first. */
  readonly licences: readonly DeskLicence[];
  /** What its own licences give it now (`countingLicence`), or null. */
  readonly cover: Licence | null;
}

/** The TV page's data at `now`: a TV's trial row and its own licences; null when no trial row has the hash. */
export async function tvDesk(client: PrismaClient, tvIdHash: string, now: number): Promise<DeskTvAlone | null> {
  const trial = await client.trial.findUnique({
    where: { tvIdHash },
    select: { tvIdHash: true, platform: true, firstSeen: true, lockFrom: true, lockCountry: true, noTrial: true, warnWhy: true, warnUntil: true, ...TV_CHECK_FIELDS, seat: { select: { householdId: true, household: { select: { frozenAt: true } } } } },
  });
  if (trial === null) return null;
  const licences = await client.licence.findMany({ where: { householdId: null, tvIdHash }, orderBy: { id: 'asc' }, select: DESK_LICENCE_FIELDS });
  const countries = await client.tvCountry.findMany({ where: { tvIdHash }, orderBy: [{ lastSeen: 'desc' }, { country: 'asc' }], select: { country: true, firstSeen: true, lastSeen: true, checks: true } });
  const agreements = await client.termsAgreement.findMany({ where: { tvIdHash }, orderBy: [{ receivedAt: 'desc' }, { kind: 'desc' }], take: AGREEMENTS_SHOWN, select: { kind: true, version: true, lang: true, agreedAt: true, receivedAt: true, country: true, storeCountry: true } });
  const paymentIssues = await client.paymentIssue.findMany({ where: { tvIdHash }, orderBy: { id: 'asc' }, select: PAYMENT_ISSUE_FIELDS });
  return {
    ...checksOf(trial),
    householdFrozenAt: trial.seat?.household.frozenAt ?? null,
    warnWhy: trial.warnWhy,
    warnUntil: trial.warnUntil,
    countries,
    agreements,
    paymentIssues,
    tvIdHash,
    tvId: tvIdLabel(tvIdHash) ?? '',
    platform: trial.platform,
    firstSeen: trial.firstSeen,
    lockFrom: trial.lockFrom,
    lockCountry: trial.lockCountry,
    noTrial: trial.noTrial,
    householdId: trial.seat?.householdId ?? null,
    licences: await deskLicencesOf(client, licences, new Map()),
    cover: countingLicence(
      licences.filter((row) => row.refundedAt === null),
      now,
    ),
  };
}

export interface DeskOrder {
  readonly id: string;
  readonly kind: string;
  readonly createdAt: Date;
  readonly paidAt: Date | null;
  readonly refundedAt: Date | null;
  readonly lockedTo: string | null;
  /** The price its widget signed, the buyer's country and the dollars its payment reported (step 94e4). */
  readonly paid: DeskPaid;
  /** Its code's hash (`Voucher.codeHash`): the panel takes the voucher back by it (step 94b2). Never the code. */
  readonly codeHash: string;
  /** Its code's voucher row: how many TVs used it. */
  readonly voucher: { readonly kind: string; readonly uses: number; readonly maxUses: number } | null;
  /** The licences its code gave, oldest first. */
  readonly licences: readonly DeskLicence[];
  readonly buyer: DeskBuyer | null;
}

/** The order page's data: a website order, never its code; null when no row has the id. */
export async function orderDesk(client: PrismaClient, orderId: string): Promise<DeskOrder | null> {
  const order = await client.webOrder.findUnique({ where: { id: orderId }, select: { id: true, kind: true, codeHash: true, createdAt: true, paidAt: true, refundedAt: true, lockedTo: true, ...PAID_FIELDS } });
  if (order === null) return null;
  const voucher = await client.voucher.findUnique({ where: { codeHash: order.codeHash }, select: { kind: true, uses: true, maxUses: true } });
  const licences = await client.licence.findMany({ where: { voucherHash: order.codeHash }, orderBy: { id: 'asc' }, select: DESK_LICENCE_FIELDS });
  const [buyer] = await buyersWhere(client, { OR: [{ orderId: { in: [order.id] } }] });
  return {
    id: order.id,
    kind: order.kind,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    refundedAt: order.refundedAt,
    lockedTo: order.lockedTo,
    paid: deskPaid(order),
    codeHash: order.codeHash,
    voucher,
    licences: await deskLicencesOf(client, licences, new Map()),
    buyer: buyer ?? null,
  };
}

/** A support report on the desk (step 94b3): the row, and its sections when the schema can read them. */
export interface DeskReport {
  readonly code: string;
  readonly platform: string;
  readonly appVersion: string;
  /** When the server received it. */
  readonly createdAt: Date;
  /** The report as `diagReportSchema` reads it; null when it can't (a row of another version). */
  readonly report: DiagReport | null;
}

/** The report page's data: the support report with this code, or null when no row has it. */
export async function reportDesk(client: PrismaClient, code: string): Promise<DeskReport | null> {
  const row = await client.diagReport.findUnique({ where: { code }, select: { code: true, platform: true, appVersion: true, report: true, createdAt: true } });
  if (row === null) return null;
  const read = diagReportSchema.safeParse(row.report);
  return { code: row.code, platform: row.platform, appVersion: row.appVersion, createdAt: row.createdAt, report: read.success ? read.data : null };
}
