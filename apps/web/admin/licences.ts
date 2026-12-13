/**
 * The admin panel's licences page (RELAY step 94f4; docs/design/admin-panel.md "### 5. Licences"),
 * read as `lablo_admin` (SELECT only):
 *
 * - **The list**, newest first, `LICENCE_PAGE` a page, filtered by store, kind, platform (of the TV
 *   that bought or redeemed it, else the one it covers), country (the sale's) and state (`active`,
 *   `ended` for a pass past its end, `refunded`). Each row: kind, store, household, the TV, the TV it
 *   covers, its dates, the refund, and its household's TVs seen in the last `ACTIVE_TV_DAYS` days.
 * - **The totals:** active licences; every TV's state, counted with the licence check's own rules
 *   (`licenceStateAt`, `trialStateAt`, `codeCover`, `countingLicence`: review line 4, never a second
 *   definition), so the TVs licensed, in their trial, locked, blocked and exempt; frozen households.
 *   The check's rule is matched with each TV's last check (platform, version, country), and its
 *   trial with the lock-on date it holds, or the one its next check would write. Nothing is written:
 *   the panel can't (no grant), and the check's two writes (`Seat.seenAt`, `Trial.lockFrom`) stay
 *   the check's.
 *
 * The policy is the live config's (`panelPolicy`: the newest release that passes, else the bundled
 * file), read with the panel's client; the panel holds no licence key, so the release check that
 * needs the server's key (4) is not applied here.
 */
import type { Licence, LicencePolicy } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { ACTIVE_TV_DAYS } from '../src/server/daily-stats';
import type { CoverRow } from '../src/server/licence';
import { codeCover, countingLicence, licenceStateAt, lockFromAt, trialStateAt, tvRuleOf } from '../src/server/licence';
import { LIVE_CONFIG_ROWS, pickConfig } from '../src/server/live-config';

const DAY_MS = 86_400_000;

/** The licences a page lists. */
export const LICENCE_PAGE = 100;
export const LICENCE_STORES = ['samsung', 'paymentwall', 'voucher', 'fake'] as const;
export const LICENCE_LIST_KINDS = ['one', 'home', 'upgrade', 'pass', 'lock'] as const;
export const LICENCE_STATES = ['active', 'ended', 'refunded'] as const;
export type LicenceListState = (typeof LICENCE_STATES)[number];
/** A TV's state, as the licence check answers it (`blocked` is its `locked` with `blocked: true`). */
export const TV_STATES = ['licensed', 'trial', 'locked', 'blocked', 'exempt'] as const;
export type TvState = (typeof TV_STATES)[number];

const PLATFORM = /^[a-z]{1,16}$/;
const COUNTRY = /^[A-Z]{2}$/;

export interface LicenceFilters {
  readonly store: (typeof LICENCE_STORES)[number] | null;
  readonly kind: (typeof LICENCE_LIST_KINDS)[number] | null;
  readonly platform: string | null;
  readonly country: string | null;
  readonly state: LicenceListState | null;
  /** From 1. */
  readonly page: number;
}

type Params = Readonly<Record<string, string | readonly string[] | undefined>>;
const one = (params: Params, name: string): string => {
  const value = params[name];
  return typeof value === 'string' ? value.trim() : '';
};
const listed = <T extends string>(list: readonly T[], value: string): T | null => list.find((item) => item === value) ?? null;

/** The filters a page's address asks for; an unknown value is no filter. */
export function licenceFiltersOf(params: Params): LicenceFilters {
  const page = Number(one(params, 'page'));
  const platform = one(params, 'platform').toLowerCase();
  const country = one(params, 'country').toUpperCase();
  return {
    store: listed(LICENCE_STORES, one(params, 'store')),
    kind: listed(LICENCE_LIST_KINDS, one(params, 'kind')),
    platform: PLATFORM.test(platform) ? platform : null,
    country: COUNTRY.test(country) ? country : null,
    state: listed(LICENCE_STATES, one(params, 'state')),
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

export interface LicenceListRow {
  readonly id: string;
  readonly kind: string;
  readonly store: string;
  readonly householdId: string | null;
  /** The TV that bought or redeemed it (a TV's own licence's owner). */
  readonly tvIdHash: string | null;
  readonly coveredTvIdHash: string | null;
  readonly platform: string | null;
  readonly country: string | null;
  readonly createdAt: number;
  readonly until: number | null;
  readonly refundedAt: number | null;
  readonly state: LicenceListState;
  /** Its household's TVs seen in the last `ACTIVE_TV_DAYS` days; null for a TV's own licence. */
  readonly activeTvs: number | null;
}

export interface LicenceList {
  readonly rows: readonly LicenceListRow[];
  /** The licences the filters match. */
  readonly total: number;
  readonly page: number;
  readonly pages: number;
}

/** A licence's state at `now`: refunded, a pass past its end, else active. */
export function licenceListState(row: { readonly until: Date | null; readonly refundedAt: Date | null }, now: number): LicenceListState {
  if (row.refundedAt !== null) return 'refunded';
  return row.until !== null && row.until.getTime() <= now ? 'ended' : 'active';
}

/** The page of licences `filters` ask for at `now`. */
export async function licenceList(client: PrismaClient, filters: LicenceFilters, now: number): Promise<LicenceList> {
  const at = new Date(now);
  const where: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (filters.store !== null) where.push(Prisma.sql`l."store" = ${filters.store}`);
  if (filters.kind !== null) where.push(Prisma.sql`l."kind" = ${filters.kind}`);
  if (filters.country !== null) where.push(Prisma.sql`l."country" = ${filters.country}`);
  if (filters.platform !== null) where.push(Prisma.sql`t."platform" = ${filters.platform}`);
  if (filters.state === 'refunded') where.push(Prisma.sql`l."refundedAt" IS NOT NULL`);
  if (filters.state === 'ended') where.push(Prisma.sql`l."refundedAt" IS NULL AND l."until" <= ${at}::timestamp(3)`);
  if (filters.state === 'active') where.push(Prisma.sql`l."refundedAt" IS NULL AND (l."until" IS NULL OR l."until" > ${at}::timestamp(3))`);
  const from = Prisma.sql`FROM "Licence" AS l LEFT JOIN "Trial" AS t ON t."tvIdHash" = coalesce(l."tvIdHash", l."coveredTvIdHash") WHERE ${Prisma.join(where, ' AND ')}`;
  const [counted] = await client.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${from}`;
  const total = counted?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LICENCE_PAGE));
  const page = Math.min(filters.page, pages);
  const found = await client.$queryRaw<
    {
      id: bigint;
      kind: string;
      store: string;
      householdId: string | null;
      tvIdHash: string | null;
      coveredTvIdHash: string | null;
      platform: string | null;
      country: string | null;
      createdAt: Date;
      until: Date | null;
      refundedAt: Date | null;
    }[]
  >`SELECT l."id", l."kind", l."store", l."householdId", l."tvIdHash", l."coveredTvIdHash", t."platform", l."country", l."createdAt", l."until", l."refundedAt"
    ${from} ORDER BY l."id" DESC LIMIT ${LICENCE_PAGE} OFFSET ${(page - 1) * LICENCE_PAGE}`;
  const households = [...new Set(found.flatMap((row) => (row.householdId === null ? [] : [row.householdId])))];
  const active = new Map<string, number>();
  if (households.length > 0) {
    const since = new Date(now - ACTIVE_TV_DAYS * DAY_MS);
    const seen = await client.seat.groupBy({ by: ['householdId'], where: { householdId: { in: households }, seenAt: { gte: since } }, _count: { _all: true } });
    for (const row of seen) active.set(row.householdId, row._count._all);
  }
  const rows = found.map((row) => ({
    id: row.id.toString(),
    kind: row.kind,
    store: row.store,
    householdId: row.householdId,
    tvIdHash: row.tvIdHash,
    coveredTvIdHash: row.coveredTvIdHash,
    platform: row.platform,
    country: row.country,
    createdAt: row.createdAt.getTime(),
    until: row.until?.getTime() ?? null,
    refundedAt: row.refundedAt?.getTime() ?? null,
    state: licenceListState(row, now),
    activeTvs: row.householdId === null ? null : (active.get(row.householdId) ?? 0),
  }));
  return { rows, total, page, pages };
}

/** The licence policy the check answers with now: the live config's, read with `client` (see the module's comment). */
export async function panelPolicy(client: PrismaClient, production: boolean): Promise<LicencePolicy | null> {
  const rows = await client.configRelease.findMany({ orderBy: { issuedAt: 'desc' }, take: LIVE_CONFIG_ROWS, select: { id: true, doc: true, sig: true, issuedAt: true, expiresAt: true } });
  return pickConfig(rows, { production, licenceKey: () => null, log: () => undefined }).policy;
}

/** One TV as the totals read it. */
export interface TvFacts {
  readonly tvIdHash: string;
  readonly platform: string;
  readonly lastAppVersion: string | null;
  readonly country: string | null;
  readonly firstSeen: Date;
  readonly lockFrom: Date | null;
  readonly lockCountry: string | null;
  readonly noTrial: boolean;
  readonly blockedAt: Date | null;
}

/** What every TV's state is computed from: the TVs, the codes' seats and frozen households, the licences not refunded. */
export interface StateInputs {
  readonly tvs: readonly TvFacts[];
  /** Each code's TVs, earliest added first (as the check orders them). */
  readonly seats: ReadonlyMap<string, readonly string[]>;
  readonly frozen: ReadonlySet<string>;
  readonly licences: readonly CoverRow[];
}

/**
 * Each TV's state at `now` under `policy`, as its next licence check would answer with its last
 * facts: `tokenFor`'s steps on rows already read (refused, then what covers it, then the rule and
 * its trial). Pure.
 */
export function tvStatesOf(inputs: StateInputs, policy: LicencePolicy | null, now: number): Map<string, TvState> {
  const codeOf = new Map<string, string>();
  for (const [householdId, tvs] of inputs.seats) for (const tv of tvs) codeOf.set(tv, householdId);
  const blocked = new Set(inputs.tvs.filter((tv) => tv.blockedAt !== null).map((tv) => tv.tvIdHash));
  const covers = new Map<string, ReadonlyMap<string, Licence>>();
  const coverOf = (householdId: string): ReadonlyMap<string, Licence> => {
    let got = covers.get(householdId);
    if (got === undefined) {
      const tvs = inputs.seats.get(householdId) ?? [];
      const rows = inputs.licences.filter((row) => row.householdId === householdId || (row.tvIdHash !== null && tvs.includes(row.tvIdHash)));
      got = codeCover(tvs, householdId, rows, now, blocked).covers;
      covers.set(householdId, got);
    }
    return got;
  };
  const states = new Map<string, TvState>();
  for (const tv of inputs.tvs) {
    const householdId = codeOf.get(tv.tvIdHash) ?? null;
    const refused = tv.blockedAt !== null || (householdId !== null && inputs.frozen.has(householdId));
    let licence: Licence | null = null;
    if (!refused) {
      licence =
        householdId === null
          ? countingLicence(
              inputs.licences.filter((row) => row.tvIdHash === tv.tvIdHash),
              now,
            )
          : (coverOf(householdId).get(tv.tvIdHash) ?? null);
    }
    const rule = tvRuleOf(policy, tv, { platform: tv.platform, version: tv.lastAppVersion ?? '0.0.0', country: tv.country });
    const step = licenceStateAt({ refused, licence, rule });
    states.set(tv.tvIdHash, step.state === 'lock' ? trialStateAt(lockFromAt(tv, step.from), tv.noTrial, policy?.trialDays ?? 0, now).state : step.state);
  }
  return states;
}

/** Reads what `tvStatesOf` needs. */
export async function stateInputs(client: PrismaClient): Promise<StateInputs> {
  const tvs = await client.trial.findMany({ select: { tvIdHash: true, platform: true, lastAppVersion: true, country: true, firstSeen: true, lockFrom: true, lockCountry: true, noTrial: true, blockedAt: true } });
  const seatRows = await client.seat.findMany({ select: { householdId: true, tvIdHash: true }, orderBy: [{ addedAt: 'asc' }, { id: 'asc' }] });
  const seats = new Map<string, string[]>();
  for (const seat of seatRows) seats.set(seat.householdId, [...(seats.get(seat.householdId) ?? []), seat.tvIdHash]);
  const frozen = new Set((await client.household.findMany({ where: { frozenAt: { not: null } }, select: { id: true } })).map((row) => row.id));
  const licences = await client.licence.findMany({ where: { refundedAt: null }, select: { id: true, householdId: true, tvIdHash: true, coveredTvIdHash: true, kind: true, until: true, createdAt: true } });
  return { tvs, seats, frozen, licences };
}

export interface LicenceTotals {
  /** Licences not refunded whose pass, if any, hasn't ended. */
  readonly activeLicences: number;
  /** The TVs in each state; `licensed` are the TVs the active licences cover. */
  readonly tvs: Readonly<Record<TvState, number>>;
  readonly frozenHouseholds: number;
  /** Whether any rule locks a TV: without one, no TV is in a trial or locked (review line 4). */
  readonly lockOn: boolean;
}

/** The totals at `now`. */
export async function licenceTotals(client: PrismaClient, policy: LicencePolicy | null, now: number): Promise<LicenceTotals> {
  const inputs = await stateInputs(client);
  const tvs: Record<TvState, number> = { licensed: 0, trial: 0, locked: 0, blocked: 0, exempt: 0 };
  for (const state of tvStatesOf(inputs, policy, now).values()) tvs[state] += 1;
  const activeLicences = inputs.licences.filter((row) => licenceListState({ until: row.until, refundedAt: null }, now) === 'active').length;
  const lockOn = policy !== null && policy.rules.some((rule) => rule.lock);
  return { activeLicences, tvs, frozenHouseholds: inputs.frozen.size, lockOn };
}
