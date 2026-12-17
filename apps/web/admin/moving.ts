/**
 * Moves paid licences to another household (docs/runbooks/licence.md, "A lost TV, or a Lablo code that
 * others know"): all of a household's, or all that a TV holds without a Lablo code. Our server never
 * has a Lablo code (the household's number comes from it on the TV), so a TV makes the new one, and
 * this moves the licences there.
 *
 * The household they leave keeps its row with `movedTo`: its code joins no more (410 `replaced`), its
 * TVs lose their seats (they type the new code once), and a payment or a refund told for it later
 * still finds its licence. The panel's preview-and-do: a scope read for the preview, then the writes in
 * the caller's transaction, under both households' locks, which throw `CountChanged` on a difference.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import type { MainTx } from './licence-admin';
import { CountChanged } from './licence-admin';

type Client = PrismaClient | MainTx;

/** Whose licences move: a household's, or a TV's own (`tvIdHash`: typed or bought with no Lablo code). */
export type MoveFrom = { readonly householdId: string } | { readonly tvIdHash: string };

/** What a move changes: the licences, and the TVs that leave the old household. */
// A type alias, not an interface: the panel keeps it as a `Record<string, number>`.
export type MoveCounts = {
  readonly licences: number;
  readonly seats: number;
};

/**
 * Why licences can't move: the new code's household isn't there, is the same one, or was replaced
 * itself (`no-target`); there is no licence that still counts (`no-licence`); or a TV or household of
 * the two is blocked or frozen (`stopped`: settle that first).
 */
export type MoveRefusal = 'no-target' | 'no-licence' | 'stopped';

const ownerOf = (from: MoveFrom) => ('householdId' in from ? { householdId: from.householdId } : { householdId: null, tvIdHash: from.tvIdHash });

/** What moving `from`'s licences to `toId` would change now, or why it can't be; null when `from` is nothing we have. */
export async function moveScope(client: Client, from: MoveFrom, toId: string): Promise<MoveCounts | MoveRefusal | null> {
  const left = 'householdId' in from ? await client.household.findUnique({ where: { id: from.householdId }, select: { frozenAt: true } }) : await client.trial.findUnique({ where: { tvIdHash: from.tvIdHash }, select: { blockedAt: true } });
  if (left === null) return null;
  const to = await client.household.findUnique({ where: { id: toId }, select: { frozenAt: true, movedTo: true } });
  if (to === null || to.movedTo !== null || ('householdId' in from && from.householdId === toId)) return 'no-target';
  if (('frozenAt' in left ? left.frozenAt : left.blockedAt) !== null || to.frozenAt !== null) return 'stopped';
  if ((await client.licence.count({ where: { ...ownerOf(from), refundedAt: null } })) === 0) return 'no-licence';
  return {
    // The refunded ones go too: a household's history stays in one place.
    licences: await client.licence.count({ where: ownerOf(from) }),
    seats: 'householdId' in from ? await client.seat.count({ where: { householdId: from.householdId } }) : 0,
  };
}

/** Moves them in the caller's transaction; throws `CountChanged` when what it finds differs from `expected`. */
export async function moveLicencesIn(tx: MainTx, from: MoveFrom, toId: string, expected: MoveCounts | null): Promise<MoveCounts> {
  // Both rows' locks, always in one order (a join, a removal and another move take them too).
  for (const id of ['householdId' in from ? from.householdId : null, toId].filter((one) => one !== null).sort()) await tx.$queryRaw`SELECT "id" FROM "Household" WHERE "id" = ${id} FOR UPDATE`;
  const scope = await moveScope(tx, from, toId);
  if (scope === null || typeof scope === 'string') throw new CountChanged('households', 1, 0);
  const counted = (what: keyof MoveCounts, found: number): number => {
    const want = expected === null ? found : expected[what];
    if (want !== found) throw new CountChanged(what, want, found);
    return found;
  };
  const licences = counted('licences', (await tx.licence.updateMany({ where: ownerOf(from), data: { householdId: toId, tvIdHash: null } })).count);
  if (!('householdId' in from)) return { licences, seats: counted('seats', 0) };
  const seats = counted('seats', (await tx.seat.deleteMany({ where: { householdId: from.householdId } })).count);
  // Those that moved here before point to where the licences are now, so one step always finds them.
  await tx.household.updateMany({ where: { OR: [{ id: from.householdId }, { movedTo: from.householdId }] }, data: { movedTo: toId } });
  return { licences, seats };
}
