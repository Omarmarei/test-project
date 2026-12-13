/**
 * The admin seal's key rotation (RELAY step 94d3; docs/design/admin-panel.md "### 4. Activation
 * codes"; docs/runbooks/admin.md "The seal key"): once `config/admin-seal.json` names a new
 * `current` key and the site has redeployed with it, the panel re-seals each code that still
 * redeems from an older key it holds to the current one, so the older key can leave
 * `ADMIN_SEAL_KEYS`. Opening happens only here: the site seals and never opens.
 *
 * - **What moves:** a voucher with uses left, and a website order not refunded that is unpaid or
 *   whose code still has uses left, sealed with a key `ADMIN_SEAL_KEYS` holds other than the
 *   current one. A used-up, closed or refunded code stays as it is: it redeems no more.
 * - **Never over a newer seal:** each row is written only `WHERE` its seal is still the string
 *   that was opened (a reissue in between wrote a newer one), and the rounds repeat until no row
 *   is left on an older key, so a code the site sealed with the old key meanwhile moves too. Each
 *   row is its own write: a rotation cut short keeps what it moved, and running it again goes on.
 * - **An opened code must hash to its row's `codeHash`;** one that doesn't open, or opens to
 *   another code, stays as it is and is counted (`unopened`).
 * - **A lost key:** a code whose key the panel doesn't hold can't move (`lost`, the preview's
 *   note). It still redeems by its hash; its reveal says the key is gone.
 */
import type { AdminSealSecret } from '@lablo/crypto';
import { openAdminSeal, sealForAdmin } from '@lablo/crypto';
import type { AdminSealKey, MainDb } from '@lablo/web/admin';
import { adminSealConfig, adminSealKeyFor, CountChanged, sealsAsProduction, voucherHash } from '@lablo/web/admin';
import { readAdminEnv } from './env';

/** What a rotation needs: the panel's secret keys, and the key new codes are sealed with here. */
export interface ResealSetup {
  readonly keys: readonly AdminSealSecret[];
  /** Production's current key (null: none listed), the dev key off production (`adminSealKeyFor`). */
  readonly to: AdminSealKey | null;
}

/** A rotation that can run: the key it seals with and the held keys it moves codes from. */
export interface ResealPlan {
  readonly keys: readonly AdminSealSecret[];
  readonly to: AdminSealKey;
  readonly from: readonly string[];
}

/** Why it can't: `no-keys` (`ADMIN_SEAL_KEYS` isn't set), `no-current` (no current key, or the panel doesn't hold its secret). */
export type ResealRefusal = 'no-keys' | 'no-current';

/** The rows a rotation moves, by table. */
export interface ResealCounts {
  readonly vouchers: number;
  readonly orders: number;
}

/** Rows read in one round, per table. */
export const RESEAL_SLICE = 500;
/** The most rounds one rotation runs (then it stops; running it again goes on). */
export const RESEAL_ROUNDS = 200;

/** The plan for `setup`, or why there is none. A key the panel can't open isn't sealed to. */
export function resealPlan(setup: ResealSetup): ResealPlan | ResealRefusal {
  if (setup.keys.length === 0) return 'no-keys';
  const to = setup.to;
  if (to === null || !setup.keys.some((key) => key.id === to.id)) return 'no-current';
  return { keys: setup.keys, to, from: setup.keys.filter((key) => key.id !== to.id).map((key) => key.id) };
}

/** The panel's setup: `ADMIN_SEAL_KEYS`, and the bundled config's key for this process. */
export function panelResealSetup(): ResealSetup {
  const onVercel = process.env.VERCEL !== undefined && process.env.VERCEL !== '';
  const read = readAdminEnv(process.env, onVercel);
  if (!read.ok) throw new Error('the admin panel env is wrong (see readAdminEnv)');
  return { keys: read.sealKeys, to: adminSealKeyFor(adminSealConfig(), sealsAsProduction(process.env)) };
}

/** How many codes the plan would move now. */
export async function resealCounts(db: MainDb, plan: ResealPlan): Promise<ResealCounts> {
  const [vouchers] = await db.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "Voucher" WHERE "sealKeyId" = ANY(${plan.from}) AND "uses" < "maxUses"`;
  const [orders] = await db.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "WebOrder" AS o
    WHERE o."adminSealKeyId" = ANY(${plan.from}) AND o."refundedAt" IS NULL
      AND (o."paidAt" IS NULL OR EXISTS (SELECT 1 FROM "Voucher" AS v WHERE v."codeHash" = o."codeHash" AND v."uses" < v."maxUses"))`;
  return { vouchers: vouchers?.n ?? 0, orders: orders?.n ?? 0 };
}

/** How many codes that still redeem are sealed with a key the panel doesn't hold (they stay). */
export async function resealLost(db: MainDb, plan: ResealPlan): Promise<number> {
  const held = plan.keys.map((key) => key.id);
  const [vouchers] = await db.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "Voucher" WHERE "sealKeyId" IS NOT NULL AND NOT ("sealKeyId" = ANY(${held})) AND "uses" < "maxUses"`;
  const [orders] = await db.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "WebOrder" AS o
    WHERE o."adminSealKeyId" IS NOT NULL AND NOT (o."adminSealKeyId" = ANY(${held})) AND o."refundedAt" IS NULL
      AND (o."paidAt" IS NULL OR EXISTS (SELECT 1 FROM "Voucher" AS v WHERE v."codeHash" = o."codeHash" AND v."uses" < v."maxUses"))`;
  return (vouchers?.n ?? 0) + (orders?.n ?? 0);
}

/** The code `sealed` holds, when it opens with `keys` and hashes to `codeHash`; else null. */
function openedCode(sealed: string, codeHash: string, keys: readonly AdminSealSecret[]): string | null {
  const opened = openAdminSeal(sealed, keys);
  return 'code' in opened && voucherHash(opened.code) === codeHash ? opened.code : null;
}

/** What a rotation did: the rows it moved, and the ones it read that didn't open (left as they were). */
export interface ResealDone extends ResealCounts {
  readonly unopened: number;
}

/**
 * Moves every code the plan names to its key, in rounds of `RESEAL_SLICE` rows per table until
 * none is left (at most `RESEAL_ROUNDS`). Throws `CountChanged`, having written nothing, when the
 * rows to move now differ from `expected` (the preview's).
 */
export async function resealCodes(db: MainDb, plan: ResealPlan, expected: ResealCounts | null): Promise<ResealDone> {
  if (expected !== null) {
    const now = await resealCounts(db, plan);
    if (now.vouchers !== expected.vouchers) throw new CountChanged('vouchers', expected.vouchers, now.vouchers);
    if (now.orders !== expected.orders) throw new CountChanged('orders', expected.orders, now.orders);
  }
  const skipped = { vouchers: [] as string[], orders: [] as string[] };
  let vouchers = 0;
  let orders = 0;
  for (let round = 0; round < RESEAL_ROUNDS; round += 1) {
    const voucherRows = await db.$queryRaw<{ codeHash: string; sealedCode: string }[]>`
      SELECT "codeHash", "sealedCode" FROM "Voucher"
      WHERE "sealKeyId" = ANY(${plan.from}) AND "uses" < "maxUses" AND NOT ("codeHash" = ANY(${skipped.vouchers}))
      ORDER BY "codeHash" LIMIT ${RESEAL_SLICE}`;
    const orderRows = await db.$queryRaw<{ id: string; codeHash: string; adminSealedCode: string }[]>`
      SELECT o."id", o."codeHash", o."adminSealedCode" FROM "WebOrder" AS o
      WHERE o."adminSealKeyId" = ANY(${plan.from}) AND o."refundedAt" IS NULL AND NOT (o."id" = ANY(${skipped.orders}))
        AND (o."paidAt" IS NULL OR EXISTS (SELECT 1 FROM "Voucher" AS v WHERE v."codeHash" = o."codeHash" AND v."uses" < v."maxUses"))
      ORDER BY o."id" LIMIT ${RESEAL_SLICE}`;
    if (voucherRows.length === 0 && orderRows.length === 0) break;
    for (const row of voucherRows) {
      const code = openedCode(row.sealedCode, row.codeHash, plan.keys);
      if (code === null) {
        skipped.vouchers.push(row.codeHash);
        continue;
      }
      vouchers += await db.$executeRaw`
        UPDATE "Voucher" SET "sealedCode" = ${sealForAdmin(code, plan.to.publicKey)}, "sealKeyId" = ${plan.to.id}
        WHERE "codeHash" = ${row.codeHash} AND "sealedCode" = ${row.sealedCode} AND "uses" < "maxUses"`;
    }
    for (const row of orderRows) {
      const code = openedCode(row.adminSealedCode, row.codeHash, plan.keys);
      if (code === null) {
        skipped.orders.push(row.id);
        continue;
      }
      orders += await db.$executeRaw`
        UPDATE "WebOrder" SET "adminSealedCode" = ${sealForAdmin(code, plan.to.publicKey)}, "adminSealKeyId" = ${plan.to.id}
        WHERE "id" = ${row.id} AND "adminSealedCode" = ${row.adminSealedCode}`;
    }
  }
  return { vouchers, orders, unopened: skipped.vouchers.length + skipped.orders.length };
}
