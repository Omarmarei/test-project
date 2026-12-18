import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { prisma, TEST_DATABASE, withDatabase } from './web-db';

/**
 * The admin panel's role on the main database (RELAY step 94a2; migration
 * `20261211130000_lablo_admin_role`, docs/design/admin-panel.md "Architecture"): `lablo_admin`
 * reads every table, has no login and no power, and belongs to no role. It writes only the
 * columns and tables the desk's actions change (step 94b, `20261212120000_lablo_admin_desk`). The
 * same role query runs once the migration is applied in production (step 94a5).
 */

const url = inject('databaseUrl');
const ROLE = 'lablo_admin';
/** Migration `20261212120000_lablo_admin_desk`'s grants, as `grants()` lists them (step 94b2: the licence actions; 94b3: reissue and the code mail; 94b4: erase and forget). */
const DESK_GRANTS = [
  'BuyerMail DELETE',
  'Household.seatRemovals UPDATE',
  'Licence.refundedAt UPDATE',
  'Seat DELETE',
  'Voucher.uses UPDATE',
  ...['codeHash', 'kind', 'maxUses', 'uses', 'createdAt'].map((column) => `Voucher.${column} INSERT`),
  'WebOrder.codeHash UPDATE',
  ...['sealedCode', 'lostTokenHash', 'lostLinkAt', 'mailedAt', 'mailTries'].map((column) => `BuyerMail.${column} UPDATE`),
  ...['SyncSlot', 'BuyerReminder', 'PaymentStart', 'Licence', 'Household', 'Subscriber'].map((table) => `${table} DELETE`),
  // 94c1 (`20261212130000_lablo_admin_tvs`): block a TV, freeze a household, and a reissued code's
  // voucher with the new column (Prisma 7's create writes every defaulted column).
  'Trial.blockedAt UPDATE',
  'Household.frozenAt UPDATE',
  'Voucher.failedTries INSERT',
  // 94c3a: the erase keeps a payment issue but clears whose it was.
  'PaymentIssue.householdId UPDATE',
  'PaymentIssue.tvIdHash UPDATE',
  // 94d1 (`20261213120000_voucher_batches`): a reissue seals its new code for the panel, on the
  // new voucher and on the order.
  'Voucher.sealedCode INSERT',
  'Voucher.sealKeyId INSERT',
  'WebOrder.adminSealedCode UPDATE',
  'WebOrder.adminSealKeyId UPDATE',
  // 94d2: make a batch (its row; its codes' batch, number and date), close a batch or a code.
  ...['id', 'kind', 'count', 'maxUses', 'name', 'purpose', 'notes', 'redeemBy', 'createdAt'].map((column) => `VoucherBatch.${column} INSERT`),
  'VoucherBatch.closedAt UPDATE',
  ...['batchId', 'index', 'redeemBy'].map((column) => `Voucher.${column} INSERT`),
  'Voucher.closedAt UPDATE',
  // 94d3: the key rotation re-seals a voucher's code (an order's columns are 94d1's above).
  'Voucher.sealedCode UPDATE',
  'Voucher.sealKeyId UPDATE',
  // 94e (`20261213130000_price_book`): a new price, a close or cancel; a country's flags; a floor;
  // a portal task and its tick. Every column on INSERT (Prisma 7 writes each defaulted one).
  ...['id', 'product', 'channel', 'country', 'currency', 'amount', 'usd', 'validFrom', 'validTo', 'note', 'createdAt'].map((column) => `PriceBook.${column} INSERT`),
  'PriceBook.validTo UPDATE',
  ...['country', 'lock', 'qrOnly', 'updatedAt'].map((column) => `PriceCountry.${column} INSERT`),
  ...['lock', 'qrOnly', 'updatedAt'].map((column) => `PriceCountry.${column} UPDATE`),
  ...['product', 'usd', 'updatedAt'].map((column) => `PriceFloor.${column} INSERT`),
  ...['usd', 'updatedAt'].map((column) => `PriceFloor.${column} UPDATE`),
  ...['id', 'channel', 'country', 'product', 'priceId', 'doneAt', 'createdAt'].map((column) => `PortalTask.${column} INSERT`),
  'PortalTask.doneAt UPDATE',
  // 94g1 (`20261217100000_config_release_upload`): the control room's upload stores a release;
  // every column on INSERT, and nothing edits one.
  ...['id', 'doc', 'sig', 'issuedAt', 'expiresAt', 'keyId', 'note', 'createdAt'].map((column) => `ConfigRelease.${column} INSERT`),
  // 94g4 (`20261219100000_takedown`): the takedown register records a notice; every column on
  // INSERT, and nothing edits or deletes one.
  ...['id', 'host', 'requester', 'reference', 'receivedOn', 'action', 'ruleId', 'createdAt'].map((column) => `Takedown.${column} INSERT`),
  // 94h3 (`20261221100000_site_notice`): the website notice is set (every column on INSERT) and
  // ended (`endsAt` alone); nothing deletes one.
  ...['id', 'en', 'ar', 'fr', 'es', 'startsAt', 'endsAt', 'createdAt'].map((column) => `SiteNotice.${column} INSERT`),
  'SiteNotice.endsAt UPDATE',
  // `20261222100000_after_payment`: licences moved to another household.
  'Licence.householdId UPDATE',
  'Licence.tvIdHash UPDATE',
  'Household.movedTo UPDATE',
  // `20261225100000_tv_erase` (legal run Task 11): the household erase clears its TVs' records.
  'TvCountry DELETE',
  ...['country', 'storeCountry', 'lastAppVersion', 'lastCheckAt', 'vpnSeenAt', 'failedCodes', 'failedTryAt'].map((column) => `Trial.${column} UPDATE`),
  // `20261227100000_takedown_events` (legal run Task 13): a notice's new columns and its events on
  // INSERT, nothing edits or deletes them; the reason beside a block and a freeze.
  ...['about', 'source', 'facts', 'known', 'named'].map((column) => `Takedown.${column} INSERT`),
  ...['id', 'takedownId', 'kind', 'at', 'by', 'reason', 'action', 'ruleId', 'createdAt'].map((column) => `TakedownEvent.${column} INSERT`),
  'Trial.blockedWhy UPDATE',
  'Household.frozenWhy UPDATE',
  // `20261228100000_licence_stop` (terms 9.3): a stopped code's licences; the site writes their end.
  'Licence.stoppedAt UPDATE',
  // `20261229100000_licence_warn` (terms 20.3): a warning on a TV or a household, both columns.
  ...['Trial', 'Household'].flatMap((table) => [`${table}.warnWhy UPDATE`, `${table}.warnUntil UPDATE`]),
].sort();
/** The tables `lablo_admin` may delete rows from. */
const DESK_DELETES = ['BuyerMail', 'BuyerReminder', 'Household', 'Licence', 'PaymentStart', 'Seat', 'Subscriber', 'SyncSlot', 'TvCountry'];
/**
 * The tables it may insert into, on some columns only: `INSERT … DEFAULT VALUES` names no column,
 * so Postgres lets it through on any column's grant, and the row's NOT NULL key refuses it (23502).
 */
const DESK_INSERTS = ['Voucher', 'VoucherBatch', 'PriceBook', 'PriceCountry', 'PriceFloor', 'PortalTask', 'ConfigRelease', 'Takedown', 'TakedownEvent', 'SiteNotice'];
let raw: pg.Client;

beforeAll(async () => {
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await raw.end();
});

/** Every table in the database, Prisma's own included. */
async function tables(client: pg.Client = raw): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>(
    "SELECT t.table_name AS name FROM information_schema.tables AS t WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'",
  );
  return rows.map((row) => row.name).sort();
}

/** Runs `sql` as `lablo_admin` in a transaction that is then rolled back: its error's SQLSTATE, or null. */
async function asAdmin(sql: string, before: string[] = []): Promise<string | null> {
  await raw.query('BEGIN');
  try {
    for (const statement of before) await raw.query(statement);
    await raw.query(`SET LOCAL ROLE ${ROLE}`);
    await raw.query(sql);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'no SQLSTATE';
  } finally {
    await raw.query('ROLLBACK');
  }
}

/** SELECT, and anything but SELECT, that `lablo_admin` holds on the tables of `client`'s database. */
async function grants(client: pg.Client = raw): Promise<{ select: string[]; other: string[] }> {
  const { rows } = await client.query<{ name: string; privilege: string }>(
    'SELECT g.table_name AS name, g.privilege_type AS privilege FROM information_schema.role_table_grants AS g WHERE g.grantee = $1',
    [ROLE],
  );
  const columns = await client.query<{ name: string; privilege: string }>(
    "SELECT c.table_name || '.' || c.column_name AS name, c.privilege_type AS privilege FROM information_schema.column_privileges AS c WHERE c.grantee = $1 AND c.privilege_type <> 'SELECT'",
    [ROLE],
  );
  return {
    select: rows.filter((row) => row.privilege === 'SELECT').map((row) => row.name).sort(),
    other: [...rows.filter((row) => row.privilege !== 'SELECT'), ...columns.rows].map((row) => `${row.name} ${row.privilege}`).sort(),
  };
}

describe('the lablo_admin role (RELAY step 94a2)', () => {
  it('has no login and no power, and belongs to no role', async () => {
    const { rows } = await raw.query(
      'SELECT r.rolcanlogin AS login, r.rolsuper AS super, r.rolcreaterole AS createrole, r.rolcreatedb AS createdb, r.rolbypassrls AS bypassrls, r.rolreplication AS replication FROM pg_roles AS r WHERE r.rolname = $1',
      [ROLE],
    );
    expect(rows).toStrictEqual([{ login: false, super: false, createrole: false, createdb: false, bypassrls: false, replication: false }]);
    // A role it belonged to would lend it that role's rights (on Neon, `neon_superuser` writes every table).
    const member = await raw.query<{ n: number }>('SELECT count(*)::int AS n FROM pg_auth_members AS m WHERE m.member = $1::regrole', [ROLE]);
    expect(member.rows[0]?.n).toBe(0);
  });

  it('reads every table, and inserts, updates a first column or empties none; deletes only from the desk’s tables', async () => {
    const names = await tables();
    expect(names).toContain('Licence');
    for (const name of names) {
      const { rows } = await raw.query<{ column: string }>(
        "SELECT c.column_name AS column FROM information_schema.columns AS c WHERE c.table_schema = 'public' AND c.table_name = $1 ORDER BY c.ordinal_position LIMIT 1",
        [name],
      );
      const column = rows[0]?.column ?? '';
      expect(await asAdmin(`SELECT * FROM "${name}" LIMIT 1`), `SELECT ${name}`).toBeNull();
      expect(await asAdmin(`INSERT INTO "${name}" DEFAULT VALUES`), `INSERT ${name}`).toBe(DESK_INSERTS.includes(name) ? '23502' : '42501');
      expect(await asAdmin(`UPDATE "${name}" SET "${column}" = "${column}"`), `UPDATE ${name}`).toBe('42501');
      // WHERE false: the privilege is checked all the same, and no row's key can refuse it instead.
      expect(await asAdmin(`DELETE FROM "${name}" WHERE false`), `DELETE ${name}`).toBe(DESK_DELETES.includes(name) ? null : '42501');
      expect(await asAdmin(`TRUNCATE "${name}"`), `TRUNCATE ${name}`).toBe('42501');
    }
  });

  it('holds SELECT on every table, CONNECT and the schema, and the desk’s writes (step 94b)', async () => {
    // Each part of 94b adds its grants to `20261212120000_lablo_admin_desk` and here, with the test of its action.
    expect(await grants()).toStrictEqual({ select: await tables(), other: DESK_GRANTS });
    const database = await raw.query<{ acl: string }>('SELECT d.datacl::text AS acl FROM pg_database AS d WHERE d.datname = current_database()');
    expect(database.rows[0]?.acl).toMatch(/[{,]lablo_admin=c\//);
    const schema = await raw.query<{ acl: string }>("SELECT n.nspacl::text AS acl FROM pg_namespace AS n WHERE n.nspname = 'public'");
    expect(schema.rows[0]?.acl).toMatch(/[{,]lablo_admin=U\//);
  });

  // Each grant's pair: the write it allows works, and a write beside it is refused (42501).
  it.each([
    ['a licence’s refund date', 'UPDATE "Licence" SET "refundedAt" = now() WHERE false', 'UPDATE "Licence" SET "kind" = "kind" WHERE false'],
    ['a voucher’s uses', 'UPDATE "Voucher" SET "uses" = "maxUses" WHERE false', 'UPDATE "Voucher" SET "maxUses" = "maxUses" WHERE false'],
    ['a household’s removals', `UPDATE "Household" SET "seatRemovals" = '{}' WHERE false`, 'UPDATE "Household" SET "authHash" = "authHash" WHERE false'],
    ['the lock on a household row', 'SELECT "id" FROM "Household" WHERE false FOR UPDATE', 'SELECT "id" FROM "Seat" WHERE false FOR UPDATE'],
    ['deleting seats', 'DELETE FROM "Seat" WHERE false', 'UPDATE "Seat" SET "seenAt" = "seenAt" WHERE false'],
    ['deleting buyer rows', 'DELETE FROM "BuyerMail" WHERE false', 'UPDATE "BuyerMail" SET "email" = "email" WHERE false'],
  ])('94b2 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    ['a new code’s voucher', `INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt") SELECT 'x', 'one', 1, 0, now() WHERE false`, 'UPDATE "Voucher" SET "kind" = "kind" WHERE false'],
    ['an order’s new code', 'UPDATE "WebOrder" SET "codeHash" = "codeHash" WHERE false', 'UPDATE "WebOrder" SET "paidAt" = "paidAt" WHERE false'],
    ['the lock on an order row', 'SELECT "id" FROM "WebOrder" WHERE false FOR UPDATE', 'SELECT "householdId" FROM "SyncSlot" WHERE false FOR UPDATE'],
    [
      'a buyer row’s seal, link and mail state',
      'UPDATE "BuyerMail" SET "sealedCode" = NULL, "lostTokenHash" = NULL, "lostLinkAt" = NULL, "mailedAt" = NULL, "mailTries" = "mailTries" + 1 WHERE false',
      'UPDATE "BuyerMail" SET "gift" = "gift" WHERE false',
    ],
  ])('94b3 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    ['deleting sync slots', 'DELETE FROM "SyncSlot" WHERE false', 'UPDATE "SyncSlot" SET "rev" = "rev" WHERE false'],
    ['deleting reminders', 'DELETE FROM "BuyerReminder" WHERE false', 'UPDATE "BuyerReminder" SET "stage" = "stage" WHERE false'],
    ['deleting payment starts', 'DELETE FROM "PaymentStart" WHERE false', 'UPDATE "PaymentStart" SET "createdAt" = "createdAt" WHERE false'],
    ['deleting licences', 'DELETE FROM "Licence" WHERE false', 'UPDATE "Licence" SET "voucherHash" = "voucherHash" WHERE false'],
    ['deleting households', 'DELETE FROM "Household" WHERE false', 'UPDATE "Household" SET "syncFloor" = "syncFloor" WHERE false'],
    ['deleting subscribers', 'DELETE FROM "Subscriber" WHERE false', 'UPDATE "Subscriber" SET "confirmedAt" = "confirmedAt" WHERE false'],
  ])('94b4 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    ['a TV’s block', 'UPDATE "Trial" SET "blockedAt" = now() WHERE false', 'UPDATE "Trial" SET "lockCountry" = "lockCountry" WHERE false'],
    ['the lock on a TV row', 'SELECT "tvIdHash" FROM "Trial" WHERE false FOR UPDATE', 'SELECT "tvIdHash" FROM "TvCountry" WHERE false FOR UPDATE'],
    ['a household’s freeze', 'UPDATE "Household" SET "frozenAt" = now() WHERE false', 'UPDATE "Household" SET "refusedJoins" = 0 WHERE false'],
    ['nothing on what a check records', 'SELECT "country" FROM "TvCountry" WHERE false', 'UPDATE "TvCountry" SET "checks" = "checks" WHERE false'],
    [
      'a new voucher’s failed tries, as Prisma writes them, and no later change to them',
      `INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt", "failedTries") SELECT 'x', 'one', 1, 0, now(), 0 WHERE false`,
      'UPDATE "Voucher" SET "failedTries" = "failedTries" + 1 WHERE false',
    ],
    ['nothing on what a TV agreed to', 'SELECT "version" FROM "TermsAgreement" WHERE false', 'UPDATE "TermsAgreement" SET "lang" = "lang" WHERE false'],
  ])('94c1 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    ['an erased payment issue’s owners', 'UPDATE "PaymentIssue" SET "householdId" = NULL, "tvIdHash" = NULL WHERE false', 'UPDATE "PaymentIssue" SET "refHash" = "refHash" WHERE false'],
    ['reading payment issues, and no new or deleted one', 'SELECT "kind", "store", "at" FROM "PaymentIssue" WHERE false', 'DELETE FROM "PaymentIssue" WHERE false'],
  ])('94c3a grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    ['deleting a TV’s countries', 'DELETE FROM "TvCountry" WHERE false', `INSERT INTO "TvCountry" ("tvIdHash", "country") SELECT 'x', 'EG' WHERE false`],
    [
      'clearing a TV’s records, and nothing that keeps its trial from starting again',
      'UPDATE "Trial" SET "country" = NULL, "storeCountry" = NULL, "lastAppVersion" = NULL, "lastCheckAt" = NULL, "vpnSeenAt" = NULL, "failedCodes" = 0, "failedTryAt" = NULL WHERE false',
      'UPDATE "Trial" SET "lockFrom" = NULL, "lockCountry" = NULL WHERE false',
    ],
  ])('the legal run’s Task 11 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    [
      'a new batch’s row',
      `INSERT INTO "VoucherBatch" ("id", "kind", "count", "maxUses", "name", "purpose", "notes", "redeemBy", "createdAt") SELECT 'b', 'one', 1, 1, 'n', NULL, NULL, NULL, now() WHERE false`,
      `INSERT INTO "VoucherBatch" ("id", "kind", "count", "maxUses", "name", "closedAt") SELECT 'b', 'one', 1, 1, 'n', now() WHERE false`,
    ],
    ['a batch’s close', 'UPDATE "VoucherBatch" SET "closedAt" = now() WHERE false', 'UPDATE "VoucherBatch" SET "name" = "name" WHERE false'],
    [
      'a batch code’s voucher',
      `INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt", "failedTries", "batchId", "index", "redeemBy", "sealedCode", "sealKeyId") SELECT 'x', 'one', 1, 0, now(), 0, 'b', 1, NULL, NULL, NULL WHERE false`,
      `INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "lastUsedAt") SELECT 'x', 'one', 1, now() WHERE false`,
    ],
    ['a code’s close', 'UPDATE "Voucher" SET "uses" = "maxUses", "closedAt" = now() WHERE false', 'UPDATE "Voucher" SET "lastUsedAt" = now() WHERE false'],
  ])('94d2 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    [
      'a voucher’s re-seal, where its seal is still the old one',
      `UPDATE "Voucher" SET "sealedCode" = 's', "sealKeyId" = 'k' WHERE "codeHash" = 'x' AND "sealedCode" = 'o' AND "uses" < "maxUses"`,
      'UPDATE "Voucher" SET "redeemBy" = NULL WHERE false',
    ],
    [
      'an order’s re-seal, where its seal is still the old one',
      `UPDATE "WebOrder" SET "adminSealedCode" = 's', "adminSealKeyId" = 'k' WHERE "id" = 'o' AND "adminSealedCode" = 'o'`,
      'UPDATE "WebOrder" SET "paidAt" = "paidAt" WHERE false',
    ],
  ])('94d3 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    [
      'a new price, as Prisma writes it',
      `INSERT INTO "PriceBook" ("id", "product", "channel", "country", "currency", "amount", "usd", "validFrom", "validTo", "note", "createdAt") SELECT 'p', 'one', 'web', '*', 'USD', '12.99', 12.99, now(), NULL, NULL, now() WHERE false`,
      'UPDATE "PriceBook" SET "amount" = "amount", "usd" = "usd" WHERE false',
    ],
    ['a price’s close or cancel, and the lock on its row', 'SELECT "id" FROM "PriceBook" WHERE false FOR UPDATE', 'UPDATE "PriceBook" SET "validFrom" = "validFrom" WHERE false'],
    ['a price’s close or cancel, and no delete', 'UPDATE "PriceBook" SET "validTo" = now() WHERE false', 'DELETE FROM "PriceBook" WHERE false'],
    [
      'a country’s flags, new or changed',
      `INSERT INTO "PriceCountry" ("country", "lock", "qrOnly", "updatedAt") SELECT 'SA', true, false, now() WHERE false`,
      'DELETE FROM "PriceCountry" WHERE false',
    ],
    ['a country’s flags changed', 'UPDATE "PriceCountry" SET "lock" = true, "qrOnly" = false, "updatedAt" = now() WHERE false', 'UPDATE "PriceCountry" SET "country" = "country" WHERE false'],
    [
      'a floor, new or changed',
      `INSERT INTO "PriceFloor" ("product", "usd", "updatedAt") SELECT 'one', 3, now() WHERE false`,
      'UPDATE "PriceFloor" SET "product" = "product" WHERE false',
    ],
    ['a floor changed', 'UPDATE "PriceFloor" SET "usd" = 3, "updatedAt" = now() WHERE false', 'DELETE FROM "PriceFloor" WHERE false'],
    [
      'a portal task, as Prisma writes it',
      `INSERT INTO "PortalTask" ("id", "channel", "country", "product", "priceId", "doneAt", "createdAt") SELECT 't', 'lg', 'SA', 'one', 'p', NULL, now() WHERE false`,
      'UPDATE "PortalTask" SET "priceId" = "priceId" WHERE false',
    ],
    ['a portal task’s tick', 'UPDATE "PortalTask" SET "doneAt" = now() WHERE false', 'DELETE FROM "PortalTask" WHERE false'],
    // The site's purchase columns are its own login's to write (the owner), never the panel's.
    ['nothing on a purchase’s price', 'SELECT "amount", "currency", "usd", "country" FROM "Licence" WHERE false', 'UPDATE "Licence" SET "amount" = NULL, "currency" = NULL WHERE false'],
    ['nothing on an order’s price', 'SELECT "amount", "currency", "usd", "country" FROM "WebOrder" WHERE false', 'UPDATE "WebOrder" SET "usd" = NULL WHERE false'],
  ])('94e grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    [
      'a takedown, as Prisma writes it',
      `INSERT INTO "Takedown" ("id", "host", "requester", "reference", "receivedOn", "action", "ruleId", "createdAt") SELECT 't', 'h', 'r', 'f', current_date, 'none', NULL, now() WHERE false`,
      'UPDATE "Takedown" SET "action" = "action" WHERE false',
    ],
    ['a takedown read, and no delete', 'SELECT "host", "requester", "reference" FROM "Takedown" WHERE false', 'DELETE FROM "Takedown" WHERE false'],
  ])('94g4 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    [
      'a notice with what it is about, as Prisma writes it',
      `INSERT INTO "Takedown" ("id", "host", "requester", "reference", "receivedOn", "action", "ruleId", "createdAt", "about", "named", "source", "facts", "known") SELECT 't', NULL, 'r', 'f', current_date, 'pending', NULL, now(), 'seller', 'n', 'finding', 'x', true WHERE false`,
      'UPDATE "Takedown" SET "known" = true WHERE false',
    ],
    [
      'a notice’s event, as Prisma writes it',
      `INSERT INTO "TakedownEvent" ("id", "takedownId", "kind", "at", "by", "reason", "action", "ruleId", "createdAt") SELECT 'e', 't', 'live', now(), 'b', NULL, NULL, NULL, now() WHERE false`,
      'UPDATE "TakedownEvent" SET "reason" = "reason" WHERE false',
    ],
    ['an event read, and no delete', 'SELECT "kind", "by", "reason" FROM "TakedownEvent" WHERE false', 'DELETE FROM "TakedownEvent" WHERE false'],
    ['the reason beside a block', 'UPDATE "Trial" SET "blockedAt" = now(), "blockedWhy" = \'misuse\' WHERE false', 'UPDATE "Trial" SET "noTrial" = true WHERE false'],
    ['the reason beside a freeze', 'UPDATE "Household" SET "frozenAt" = now(), "frozenWhy" = \'order\' WHERE false', 'UPDATE "Household" SET "authHash" = "authHash" WHERE false'],
    ['a stopped code’s licences, never their end', 'UPDATE "Licence" SET "stoppedAt" = now() WHERE false', 'UPDATE "Licence" SET "stopEnds" = now() WHERE false'],
    ['a warning on a TV', 'UPDATE "Trial" SET "warnWhy" = \'misuse\', "warnUntil" = now() WHERE false', 'UPDATE "Trial" SET "secretHash" = "secretHash" WHERE false'],
    ['a warning on a household', 'UPDATE "Household" SET "warnWhy" = NULL, "warnUntil" = NULL WHERE false', 'UPDATE "Household" SET "createdAt" = now() WHERE false'],
  ])('legal Task 13 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    [
      'a notice set, as Prisma writes it',
      `INSERT INTO "SiteNotice" ("id", "en", "ar", "fr", "es", "startsAt", "endsAt", "createdAt") SELECT 'n', 'e', NULL, NULL, NULL, now(), NULL, now() WHERE false`,
      'UPDATE "SiteNotice" SET "en" = "en" WHERE false',
    ],
    ['a notice ended, and no delete', 'UPDATE "SiteNotice" SET "endsAt" = now() WHERE false', 'DELETE FROM "SiteNotice" WHERE false'],
    ['the advisory lock its writes take, and no start moved', 'SELECT pg_advisory_xact_lock(94803::bigint)', 'UPDATE "SiteNotice" SET "startsAt" = now() WHERE false'],
  ])('94h3 grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it.each([
    ['a licence’s new owner', 'UPDATE "Licence" SET "householdId" = "householdId", "tvIdHash" = NULL WHERE false', 'UPDATE "Licence" SET "coveredTvIdHash" = NULL WHERE false'],
    ['where a household’s licences went', 'UPDATE "Household" SET "movedTo" = NULL WHERE false', 'UPDATE "Household" SET "id" = "id" WHERE false'],
    ['reading an issue’s price, and no change to it', 'SELECT "amount", "currency" FROM "PaymentIssue" WHERE false', 'UPDATE "PaymentIssue" SET "amount" = NULL, "currency" = NULL WHERE false'],
  ])('the move grants %s, and nothing beside it', async (_what, granted, beside) => {
    expect(await asAdmin(granted)).toBeNull();
    expect(await asAdmin(beside)).toBe('42501');
  });

  it('reads a table that a later migration makes (the default privileges)', async () => {
    expect(await asAdmin('SELECT "x" FROM "LaterTable"', ['CREATE TABLE "LaterTable" ("x" integer)'])).toBeNull();
    // Without the default privileges the same read is refused, so the check above can fail.
    expect(await asAdmin('SELECT "x" FROM "LaterTable"', ['CREATE TABLE "LaterTable" ("x" integer)', `REVOKE SELECT ON "LaterTable" FROM ${ROLE}`])).toBe('42501');
  });

  it('is kept, not made again, when a second database on the same server migrates', async () => {
    // The global setup made the role already: a plain CREATE ROLE would fail this database's migration.
    const second = `${TEST_DATABASE}_role`;
    await raw.query(`DROP DATABASE IF EXISTS ${second} WITH (FORCE)`);
    await raw.query(`CREATE DATABASE ${second}`);
    const other = new pg.Client({ connectionString: withDatabase(url, second) });
    try {
      const deploy = prisma(['migrate', 'deploy'], withDatabase(url, second));
      expect(deploy.output).toContain('20261211130000_lablo_admin_role');
      expect(deploy.output).toContain('20261212120000_lablo_admin_desk');
      expect(deploy.status).toBe(0);
      await other.connect();
      expect(await grants(other)).toStrictEqual({ select: await tables(other), other: DESK_GRANTS });
      const database = await other.query<{ acl: string }>('SELECT d.datacl::text AS acl FROM pg_database AS d WHERE d.datname = current_database()');
      expect(database.rows[0]?.acl).toMatch(/[{,]lablo_admin=c\//);
    } finally {
      await other.end().catch(() => undefined);
      await raw.query(`DROP DATABASE IF EXISTS ${second} WITH (FORCE)`);
    }
  });
});
