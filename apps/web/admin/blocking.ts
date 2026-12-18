/**
 * Block a TV and freeze a household from the panel (RELAY step 94c3b; docs/design/admin-panel.md).
 * The server's side is step 94c3a: `refusalOf` (src/server/licence.ts) reads `Trial.blockedAt` and
 * `Household.frozenAt` at every TV route, and a blocked TV's check answers `locked` + `blocked`.
 *
 * Each write is the panel's preview-and-do: a scope read for the preview, then one UPDATE in the
 * caller's transaction that throws `CountChanged` (rolling back) when what it changed differs from
 * the preview's counts. `lablo_admin` may change only `Trial.blockedAt` and `Household.frozenAt`
 * (migration `20261212130000_lablo_admin_tvs`).
 */
import type { BlockReason } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import type { MainTx } from './licence-admin';
import { CountChanged } from './licence-admin';

type Client = PrismaClient | MainTx;

/** `found`, unless the preview's count (`expected`; null for no check) differs. */
function counted(what: string, expected: number | null | undefined, found: number): number {
  if (expected !== null && expected !== undefined && expected !== found) throw new CountChanged(what, expected, found);
  return found;
}

// --- Block a TV ------------------------------------------------------------------------------------

/** A TV as a block's preview finds it. */
export interface BlockScope {
  readonly blocked: boolean;
  /** Its seat's household is frozen: it answers blocked whatever its own row says. */
  readonly frozen: boolean;
}

/** The TV's block and its household's freeze now; null when no trial row has the hash. */
export async function blockScope(client: Client, tvIdHash: string): Promise<BlockScope | null> {
  const trial = await client.trial.findUnique({ where: { tvIdHash }, select: { blockedAt: true, seat: { select: { household: { select: { frozenAt: true } } } } } });
  if (trial === null) return null;
  return { blocked: trial.blockedAt !== null, frozen: (trial.seat?.household.frozenAt ?? null) !== null };
}

/**
 * Blocks the TV at `now` (`blocked`) or unblocks it, in the caller's transaction: one UPDATE of its
 * row while it is in the other state. Answers how many rows changed (0 when it already was); throws
 * `CountChanged` ('tvs') when that differs from `expected`.
 */
export async function setTvBlockedIn(tx: MainTx, tvIdHash: string, blocked: boolean, now: number, expected: number | null, why: BlockReason | null = null): Promise<number> {
  // Why (legal Task 13) is kept with the block and cleared with it.
  const done = await tx.trial.updateMany({ where: { tvIdHash, blockedAt: blocked ? null : { not: null } }, data: { blockedAt: blocked ? new Date(now) : null, blockedWhy: blocked ? why : null } });
  return counted('tvs', expected, done.count);
}

// --- Freeze a household ----------------------------------------------------------------------------

/** What a freeze or an unfreeze changes: the household's row, and its seated TVs (each answers blocked while it is frozen). */
// A type alias, not an interface: the panel keeps it as a `Record<string, number>` (step 94b2).
export type FreezeCounts = {
  readonly households: number;
  readonly tvs: number;
};

/** A household as a freeze's preview finds it. */
export interface FreezeScope {
  readonly frozen: boolean;
  /** Its seated TVs. */
  readonly tvs: number;
  /** Those blocked on their own: they answer blocked after an unfreeze too. */
  readonly blockedTvs: number;
}

/** The household's freeze and its TVs now; null when no row has the id. */
export async function freezeScope(client: Client, householdId: string): Promise<FreezeScope | null> {
  const household = await client.household.findUnique({ where: { id: householdId }, select: { frozenAt: true } });
  if (household === null) return null;
  return {
    frozen: household.frozenAt !== null,
    tvs: await client.seat.count({ where: { householdId } }),
    blockedTvs: await client.seat.count({ where: { householdId, trial: { blockedAt: { not: null } } } }),
  };
}

/**
 * Freezes the household at `now` (`frozen`) or unfreezes it, in the caller's transaction: its row's
 * lock first (the one a join and a removal take, so no TV joins or leaves in between), its seated
 * TVs counted against `expected`'s, then one UPDATE while it is in the other state. A missing
 * household throws `CountChanged` ('households', 1, 0).
 */
export async function setHouseholdFrozenIn(tx: MainTx, householdId: string, frozen: boolean, now: number, expected: FreezeCounts | null, why: BlockReason | null = null): Promise<FreezeCounts> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  if (locked.length === 0) throw new CountChanged('households', expected?.households ?? 1, 0);
  const tvs = counted('tvs', expected?.tvs, await tx.seat.count({ where: { householdId } }));
  const done = await tx.household.updateMany({ where: { id: householdId, frozenAt: frozen ? null : { not: null } }, data: { frozenAt: frozen ? new Date(now) : null, frozenWhy: frozen ? why : null } });
  return { households: counted('households', expected?.households, done.count), tvs };
}
