import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { createDb } from '../src/server/db';
import { resetServices } from '../src/server/services';
import type { PrismaClient } from '../src/generated/prisma/client';
import { PAYMENT_ISSUES } from '../src/server/licence';
import { forbiddenColumn, plainSecretColumn, prisma, TEST_DATABASE, WEB } from './web-db';

/**
 * The backend against a real Postgres (RELAY step 29a): the migrations, the tables, the health
 * route. The global setup has just migrated a fresh `lablo_test` database, or the one
 * `LABLO_TEST_DATABASE` names (global-setup.web.ts).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await client.$disconnect();
  await raw.end();
});

describe('the migrations', () => {
  it('ran on the test database, never on the one for development', () => {
    // `lablo_test`, or a second run's own beside it (web-db.ts); `lablo` is .env.example's, for development.
    expect(TEST_DATABASE).toBe(process.env.LABLO_TEST_DATABASE === undefined || process.env.LABLO_TEST_DATABASE === '' ? 'lablo_test' : process.env.LABLO_TEST_DATABASE);
    expect(new URL(url).pathname).toBe(`/${TEST_DATABASE}`);
    expect(TEST_DATABASE).not.toBe('lablo');
  });

  it('build exactly what schema.prisma says (no drift)', () => {
    const diff = prisma(['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'], url);
    expect(diff.output).toContain('No difference detected');
    expect(diff.status).toBe(0);
  });

  it('would show a schema change that no migration makes', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'lablo-schema-'));
    try {
      const changed = readFileSync(path.join(WEB, 'prisma/schema.prisma'), 'utf8').replace(
        '  size           Int\n',
        '  size           Int\n  sealedAt       DateTime?\n',
      );
      expect(changed).toContain('sealedAt');
      writeFileSync(path.join(dir, 'schema.prisma'), changed);
      const diff = prisma(['migrate', 'diff', '--from-config-datasource', '--to-schema', path.join(dir, 'schema.prisma'), '--exit-code'], url);
      expect(diff.status).toBe(2);
      expect(diff.output).toContain('sealedAt');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('are all applied, none pending', () => {
    const status = prisma(['migrate', 'status'], url);
    expect(status.output).toContain('Database schema is up to date!');
    expect(status.status).toBe(0);
  });
});

describe('the tables', () => {
  it('are the four of architecture.md §3.2, the licence’s five (ADR-016 §G), the remote’s codes (ADR-017), the website’s orders (step 78w2), sync’s slots (ADR-018), the email updates’ subscribers (step 83c), the buyer’s mails and reminders (step 87a1), the payment starts (step 90b1), a TV’s countries (step 94c1), the payment issues (step 94c3a), the voucher batches (step 94d1), the price book’s four (step 94e), the config releases (step 94f1), the daily totals and job runs (step 94f2), the takedown register (step 94g4) and the website notice (step 94h3), plus Prisma’s own', async () => {
    const { rows } = await raw.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    expect(rows.map((row) => row.table_name)).toStrictEqual([
      'Backup',
      'BuyerMail',
      'BuyerReminder',
      'ConfigRelease',
      'ConsentProof',
      'DailyStat',
      'DiagReport',
      'Household',
      'JobRun',
      'Licence',
      'PairSession',
      'PaymentIssue',
      'PaymentStart',
      'PortalTask',
      'PriceBook',
      'PriceCountry',
      'PriceFloor',
      'RemoteCode',
      'Seat',
      'SiteNotice',
      'Subscriber',
      'SyncSlot',
      'Takedown',
      'TakedownEvent',
      'TelemetryEvent',
      'TermsAgreement',
      'Trial',
      'TvCountry',
      'Voucher',
      'VoucherBatch',
      'WebOrder',
      '_prisma_migrations',
    ]);
  });

  it('have no column for an IP address, a URL, a host, a device id or a credential', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'",
    );
    // The query reads every table's columns (28 in step 29a, 30 since step 31a, 29 since step 33d1, 30 since step 38c4, 60 since step 71a, 72 since step 78w2, 78 since step 80b2, 85 since step 83c, 104 since step 87a1).
    expect(rows.length).toBeGreaterThanOrEqual(104);
    expect(rows.filter((row) => row.table_name === 'SyncSlot').map((row) => row.column_name).sort()).toStrictEqual(['blob', 'householdId', 'rev', 'size', 'slot', 'updatedAt']);
    expect(rows).toContainEqual({ table_name: 'WebOrder', column_name: 'codeHash' });
    expect(rows).toContainEqual({ table_name: 'TelemetryEvent', column_name: 'installId' });
    // A diagnostics report carries no install ID (step 33d1).
    expect(rows.filter((row) => row.table_name === 'DiagReport').map((row) => row.column_name).sort()).toStrictEqual(['appVersion', 'code', 'createdAt', 'id', 'platform', 'report']);
    expect(rows).toContainEqual({ table_name: 'PairSession', column_name: 'deliveredAt' });
    expect(rows).toContainEqual({ table_name: 'PairSession', column_name: 'fileId' });
    // The TV's platform for the phone's "Rate Lablo" (step 83b): the platform alone, nothing that names the TV.
    expect(rows).toContainEqual({ table_name: 'PairSession', column_name: 'platform' });
    // The two exceptions: the email updates keep the address someone gave for them, in a table of
    // its own with nothing else about them (step 83c); a buyer's mails keep the address the buyer
    // chose to give (decision 16, step 87a1). Every other table stays free of `email`: the
    // reminders' claims keep a keyed hash of it.
    expect(rows.filter((row) => row.table_name === 'Subscriber').map((row) => row.column_name).sort()).toStrictEqual(['confirmTokenHash', 'confirmedAt', 'createdAt', 'email', 'id', 'lang']);
    expect(rows.filter((row) => row.table_name === 'BuyerMail').map((row) => row.column_name).sort()).toStrictEqual(
      ['id', 'email', 'lang', 'orderId', 'householdId', 'gift', 'sealedCode', 'confirmTokenHash', 'confirmedAt', 'createdAt', 'mailedAt', 'mailTries', 'lostTokenHash', 'lostLinkAt'].sort(),
    );
    expect(rows.filter((row) => row.table_name === 'BuyerReminder').map((row) => row.column_name).sort()).toStrictEqual(['endsAt', 'owner', 'recipientHash', 'sentAt', 'stage']);
    // The takedown register's host (step 94g4, admin-panel.md §9): an operator record of the host a
    // takedown notice named, typed by Omar in the panel, so that the register shows what each
    // notice was about. No TV, user or stream sends it, nothing but the panel reads it, and the
    // blocklist that acts on it keeps only salted hashes. The table holds nothing else that names
    // a host or a person. Legal Task 13 adds what a notice is about and names (a code's household by
    // its ID, never the code; a seller's name), where it came from, a finding's facts, and its events.
    expect(rows.filter((row) => row.table_name === 'Takedown').map((row) => row.column_name).sort()).toStrictEqual(['about', 'action', 'createdAt', 'facts', 'host', 'id', 'known', 'named', 'receivedOn', 'reference', 'requester', 'ruleId', 'source']);
    expect(rows.filter((row) => row.table_name === 'TakedownEvent').map((row) => row.column_name).sort()).toStrictEqual(['action', 'at', 'by', 'createdAt', 'id', 'kind', 'reason', 'ruleId', 'takedownId']);
    // The proof of an address's yes (legal task 12) keeps the address as a keyed hash only: no address, as `BuyerReminder.recipientHash`.
    expect(rows.filter((row) => row.table_name === 'ConsentProof').map((row) => row.column_name).sort()).toStrictEqual(['confirmedAt', 'emailHash', 'id', 'lang', 'stoppedAt']);
    expect(rows.filter((row) => forbiddenColumn(row.column_name)).map((row) => `${row.table_name}.${row.column_name}`).sort()).toStrictEqual(['BuyerMail.email', 'ConsentProof.emailHash', 'Subscriber.email', 'Takedown.host']);
  });

  it('keep a secret only as its hash: no tvId, secret, auth, token, receipt or code as it was sent', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'",
    );
    // The exceptions: a support code, which the TV shows on screen (step 33d1); a buyer's code
    // until its mail goes, sealed with a key from the mail secret (step 87a1, `server/seal.ts`);
    // a voucher's and an order's code sealed for the admin panel, which only the panel's secret
    // key opens (step 94d1, `server/admin-seal.ts`), and the id of the public key that sealed it;
    // a config release's signing key, a public key `config/keys.json` lists (step 94f1); a daily
    // total's key, a platform, version, country or outcome (step 94f2: daily-stats.web.test.ts scans
    // every key for the seeded ids).
    // The guard reads names only, so each one that can be read back is named here.
    expect(rows.filter((row) => plainSecretColumn(row.column_name)).map((row) => `${row.table_name}.${row.column_name}`).sort()).toStrictEqual([
      'BuyerMail.sealedCode',
      'ConfigRelease.keyId',
      'DailyStat.key',
      'DiagReport.code',
      'Voucher.sealKeyId',
      'Voucher.sealedCode',
      'WebOrder.adminSealKeyId',
      'WebOrder.adminSealedCode',
    ]);
  });

  it('give the licence’s five exactly the columns ADR-016 §G lists (RELAY step 71a)', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'");
    const columns = (table: string): string[] => rows.filter((row) => row.table_name === table).map((row) => row.column_name).sort();
    // `noTrial` from step 78x1a: a TV that said "Not now" to its ID. `lockCountry` from step 78x3: the country its trial began in.
    // Step 94c1 (the admin panel's TVs): the block, the latest check, its countries, the VPN date and the failed codes.
    // `blockedWhy` (legal Task 13): why it is blocked, from the terms' closed list; `warnWhy` and `warnUntil`: a warning (terms 20.3).
    const tvs = ['blockedAt', 'blockedWhy', 'warnWhy', 'warnUntil', 'lastCheckAt', 'lastAppVersion', 'country', 'storeCountry', 'vpnSeenAt', 'failedCodes', 'failedTryAt'];
    expect(columns('Trial')).toStrictEqual(['tvIdHash', 'secretHash', 'platform', 'firstSeen', 'lockFrom', 'lockCountry', 'noTrial', ...tvs].sort());
    // `seatRemovals` from step 78x4: the times of its last 30 days' removals. `syncFloor` from step 80e3: the revision its sync slots start above.
    // `frozenAt`, `refusedJoins` and `lastRefusedJoinAt` from step 94c1: the freeze and the full household's refused joins.
    // `movedTo`: the household its licences moved to when its code was replaced. `frozenWhy` (legal Task 13): why it is frozen; `warnWhy` and `warnUntil`: a warning (terms 20.3).
    expect(columns('Household')).toStrictEqual(['id', 'authHash', 'createdAt', 'seatRemovals', 'syncFloor', 'frozenAt', 'frozenWhy', 'warnWhy', 'warnUntil', 'refusedJoins', 'lastRefusedJoinAt', 'movedTo'].sort());
    expect(columns('PaymentIssue')).toStrictEqual(['id', 'kind', 'store', 'refHash', 'householdId', 'tvIdHash', 'at', 'amount', 'currency'].sort());
    expect(columns('TvCountry')).toStrictEqual(['tvIdHash', 'country', 'firstSeen', 'lastSeen', 'checks'].sort());
    expect(columns('TermsAgreement')).toStrictEqual(['tvIdHash', 'kind', 'version', 'lang', 'agreedAt', 'receivedAt', 'country', 'storeCountry'].sort());
    // Legal task 12: a keyed hash, never the address.
    expect(columns('ConsentProof')).toStrictEqual(['id', 'emailHash', 'lang', 'confirmedAt', 'stoppedAt'].sort());
    expect(columns('Seat')).toStrictEqual(['id', 'householdId', 'tvIdHash', 'labelNonce', 'labelCt', 'addedAt', 'seenAt'].sort());
    // `coveredTvIdHash` from step 90b1 (decision 20): the TV a One covers; `PaymentStart` names it where the payment can't.
    // Step 94e: what the buyer paid (when the store says), its US dollar value, and the country of the request that set the price.
    // Step 94f2: the channel of a Paymentwall licence (the phone's QR or LG's form).
    // The terms the buyer agreed to as they paid, when, and the state or province their tax goes by.
    const paid = ['amount', 'currency', 'usd', 'country', 'channel', 'termsVersion', 'agreedAt', 'region'];
    expect(columns('Licence')).toStrictEqual(['id', 'householdId', 'tvIdHash', 'kind', 'until', 'store', 'receiptHash', 'voucherHash', 'coveredTvIdHash', 'refundedAt', 'stoppedAt', 'stopEnds', 'createdAt', ...paid].sort());
    // Step 94d1: its batch and number there, its redeem-by instant, its seal for the admin panel and its key, its last use and its close.
    const batched = ['batchId', 'index', 'redeemBy', 'sealedCode', 'sealKeyId', 'lastUsedAt', 'closedAt'];
    expect(columns('Voucher')).toStrictEqual(['codeHash', 'kind', 'maxUses', 'uses', 'createdAt', 'failedTries', ...batched].sort());
    expect(columns('VoucherBatch')).toStrictEqual(['id', 'kind', 'count', 'maxUses', 'name', 'purpose', 'notes', 'redeemBy', 'createdAt', 'closedAt'].sort());
    // Step 94e: the price signed into the QR order or LG's form, and the country of its request.
    expect(columns('PaymentStart')).toStrictEqual(['householdId', 'tvIdHash', 'createdAt', 'amount', 'currency', 'country', 'termsVersion', 'agreedAt', 'region'].sort());
  });

  it('give the price book’s four the columns of docs/design/admin-panel.md “New data” (RELAY step 94e)', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'");
    const columns = (table: string): string[] => rows.filter((row) => row.table_name === table).map((row) => row.column_name).sort();
    expect(columns('PriceBook')).toStrictEqual(['id', 'product', 'channel', 'country', 'currency', 'amount', 'usd', 'validFrom', 'validTo', 'note', 'createdAt'].sort());
    expect(columns('PriceCountry')).toStrictEqual(['country', 'lock', 'qrOnly', 'updatedAt'].sort());
    expect(columns('PriceFloor')).toStrictEqual(['product', 'usd', 'updatedAt'].sort());
    expect(columns('PortalTask')).toStrictEqual(['id', 'channel', 'country', 'product', 'priceId', 'doneAt', 'createdAt'].sort());
    // The periods are instants (timestamptz: node-pg's Date keeps its zone), the dollar values exact.
    const types = await raw.query<{ name: string; type: string }>(
      "SELECT c.table_name || '.' || c.column_name AS name, c.data_type || coalesce('(' || c.numeric_precision || ',' || c.numeric_scale || ')', '') AS type FROM information_schema.columns AS c WHERE c.table_schema = 'public' AND (c.column_name IN ('validFrom', 'validTo', 'doneAt') OR (c.column_name = 'usd'))",
    );
    expect(types.rows.map((row) => `${row.name} ${row.type}`).sort()).toStrictEqual([
      'Licence.usd numeric(8,2)',
      'PortalTask.doneAt timestamp with time zone',
      'PriceBook.usd numeric(8,2)',
      'PriceBook.validFrom timestamp with time zone',
      'PriceBook.validTo timestamp with time zone',
      'PriceFloor.usd numeric(8,2)',
      'WebOrder.usd numeric(8,2)',
    ]);
  });

  it('give a config release its signed text, signature, times and key, and refuse another shape (RELAY step 94f1)', async () => {
    const { rows } = await raw.query<{ column_name: string; type: string }>(
      "SELECT column_name, data_type AS type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ConfigRelease'",
    );
    expect(rows.map((row) => `${row.column_name} ${row.type}`).sort()).toStrictEqual(
      ['id text', 'doc text', 'sig text', 'issuedAt timestamp with time zone', 'expiresAt timestamp with time zone', 'keyId text', 'note text', 'createdAt timestamp with time zone'].sort(),
    );
    const refusal = async (sql: string, values: unknown[]): Promise<{ code?: string; constraint?: string }> => {
      try {
        await raw.query(sql, values);
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code, constraint };
      }
      return {};
    };
    const RELEASE = 'INSERT INTO "ConfigRelease" ("id", "doc", "sig", "issuedAt", "expiresAt", "keyId") VALUES ($1, $2, $3, $4, $5, $6)';
    const row = (over: Partial<Record<'id' | 'sig' | 'from' | 'to' | 'key', string>>): unknown[] => {
      const r = { id: `r${'0'.repeat(32)}`, sig: 'S'.repeat(86), from: '2026-12-14T00:00:00.000Z', to: '2027-06-14T00:00:00.000Z', key: 'K'.repeat(43), ...over };
      return [r.id, '{}', r.sig, r.from, r.to, r.key];
    };
    try {
      for (const id of ['r' + '0'.repeat(31), 'x' + '0'.repeat(32), 'r' + 'A'.repeat(32)]) expect(await refusal(RELEASE, row({ id })), id).toStrictEqual({ code: '23514', constraint: 'ConfigRelease_id' });
      for (const sig of ['S'.repeat(85), 'S'.repeat(87), `${'S'.repeat(85)}=`]) expect(await refusal(RELEASE, row({ sig })), sig).toStrictEqual({ code: '23514', constraint: 'ConfigRelease_sig' });
      for (const key of ['K'.repeat(42), `${'K'.repeat(42)}+`]) expect(await refusal(RELEASE, row({ key })), key).toStrictEqual({ code: '23514', constraint: 'ConfigRelease_key' });
      expect(await refusal(RELEASE, row({ to: '2026-12-14T00:00:00.000Z' }))).toStrictEqual({ code: '23514', constraint: 'ConfigRelease_period' });
      expect(await refusal(RELEASE, row({}))).toStrictEqual({});
      // No two releases share an issue time: "newer" is always one row.
      expect(await refusal(RELEASE, row({ id: `r${'1'.repeat(32)}` }))).toStrictEqual({ code: '23505', constraint: 'ConfigRelease_issuedAt_key' });
    } finally {
      await raw.query('DELETE FROM "ConfigRelease"');
    }
  });

  it('give a takedown its host, requester, reference, day, action and rule, and refuse another shape (RELAY step 94g4)', async () => {
    const { rows } = await raw.query<{ column_name: string; type: string; nullable: string }>(
      "SELECT column_name, data_type AS type, is_nullable AS nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Takedown'",
    );
    expect(rows.map((row) => `${row.column_name} ${row.type} ${row.nullable}`).sort()).toStrictEqual(
      [
        'id text NO',
        'host text YES',
        'requester text NO',
        'reference text NO',
        'receivedOn date NO',
        'action text NO',
        'ruleId text YES',
        'createdAt timestamp with time zone NO',
        'about text NO',
        'named text YES',
        'source text NO',
        'facts text YES',
        'known boolean NO',
      ].sort(),
    );
    const refusal = async (values: unknown[]): Promise<{ code?: string; constraint?: string }> => {
      try {
        await raw.query('INSERT INTO "Takedown" ("id", "host", "requester", "reference", "receivedOn", "action", "ruleId") VALUES ($1, $2, $3, $4, $5, $6, $7)', values);
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code, constraint };
      }
      return {};
    };
    let n = 0;
    const row = (over: Partial<Record<'id' | 'host' | 'requester' | 'reference' | 'day' | 'action' | 'rule', string | null>>): unknown[] => {
      n += 1;
      const r = { id: `t${n.toString(16).padStart(32, '0')}`, host: 'tv.example.net', requester: 'Northwind Rights Agency', reference: 'NW-2026-0042', day: '2026-12-12', action: 'kill', rule: 'nw-notice', ...over };
      return [r.id, r.host, r.requester, r.reference, r.day, r.action, r.rule];
    };
    const check = (constraint: string) => ({ code: '23514', constraint });
    try {
      for (const id of ['t' + '0'.repeat(31), 'r' + '0'.repeat(32), 't' + 'A'.repeat(32)]) expect(await refusal(row({ id })), id).toStrictEqual(check('Takedown_id'));
      for (const host of ['', 'TV.example.net', 'tv.example.net.', 'tv example.net', 'tv.example.net/live', `${'a'.repeat(250)}.net`]) expect(await refusal(row({ host })), host).toStrictEqual(check('Takedown_host'));
      for (const text of ['', '   ', 'x'.repeat(201), 'line\nbreak']) {
        expect(await refusal(row({ requester: text })), JSON.stringify(text)).toStrictEqual(check('Takedown_requester'));
        expect(await refusal(row({ reference: text })), JSON.stringify(text)).toStrictEqual(check('Takedown_reference'));
      }
      expect(await refusal(row({ day: '2025-12-31' }))).toStrictEqual(check('Takedown_day'));
      expect(await refusal(row({ action: 'delete' }))).toStrictEqual(check('Takedown_action'));
      // A kill rule's id exactly for `kill`, in the config's form.
      for (const over of [{ rule: null }, { action: 'blocklist' }, { action: 'none' }, { rule: 'NW-Notice' }, { rule: 'n'.repeat(41) }]) expect(await refusal(row(over)), JSON.stringify(over)).toStrictEqual(check('Takedown_rule'));
      // The shapes the panel writes: a name, an IPv4 and an IPv6 address, the longest texts.
      expect(await refusal(row({}))).toStrictEqual({});
      expect(await refusal(row({ host: '192.0.2.7', action: 'blocklist', rule: null }))).toStrictEqual({});
      expect(await refusal(row({ host: '[2001:db8::7]', action: 'none', rule: null, requester: 'x'.repeat(200), reference: 'y'.repeat(200), day: '2026-01-01' }))).toStrictEqual({});
      expect(await refusal(row({ host: `${'a'.repeat(249)}.net`, rule: 'n'.repeat(40) }))).toStrictEqual({});
      expect(await refusal(row({ action: 'pending', rule: null }))).toStrictEqual({});
    } finally {
      await raw.query('DELETE FROM "Takedown"');
    }
  });

  it('give a notice what it is about, where it came from and its events, and refuse another shape (legal Task 13)', async () => {
    const refused = async (sql: string, values: unknown[]): Promise<{ code?: string; constraint?: string }> => {
      try {
        await raw.query(sql, values);
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code, constraint };
      }
      return {};
    };
    let n = 0;
    const takedown = (over: Partial<Record<'host' | 'action' | 'about' | 'named' | 'source' | 'facts', string | null>>) => {
      n += 1;
      const r = { host: 'tv.example.net', action: 'none', about: 'host', named: null, source: 'notice', facts: null, ...over };
      return refused('INSERT INTO "Takedown" ("id", "host", "requester", "reference", "receivedOn", "action", "about", "named", "source", "facts") VALUES ($1, $2, \'R\', \'F\', \'2026-12-12\', $3, $4, $5, $6, $7)', [`t${n.toString(16).padStart(32, '0')}`, r.host, r.action, r.about, r.named, r.source, r.facts]);
    };
    const check = (constraint: string) => ({ code: '23514', constraint });
    try {
      // About: a host needs one and names nothing; a code names its household's ID; a host-less notice blocks nothing.
      expect(await takedown({ about: 'licence' })).toStrictEqual(check('Takedown_about'));
      expect(await takedown({ host: null })).toStrictEqual(check('Takedown_about'));
      expect(await takedown({ named: 'Contoso' })).toStrictEqual(check('Takedown_about'));
      expect(await takedown({ about: 'seller' })).toStrictEqual(check('Takedown_about'));
      expect(await takedown({ about: 'seller', named: 'Contoso', host: null, action: 'blocklist' })).toStrictEqual(check('Takedown_about'));
      expect(await takedown({ about: 'code', named: 'K7QW-M2TZ-9XBP', host: null })).toStrictEqual(check('Takedown_named'));
      for (const named of ['   ', 'x'.repeat(201), 'Con\ntoso']) expect(await takedown({ about: 'seller', named, host: null }), JSON.stringify(named)).toStrictEqual(check('Takedown_named'));
      expect(await takedown({ source: 'rumour' })).toStrictEqual(check('Takedown_source'));
      expect(await takedown({ source: 'finding' })).toStrictEqual(check('Takedown_facts'));
      expect(await takedown({ facts: '  ' })).toStrictEqual(check('Takedown_facts'));
      expect(await takedown({ facts: 'x'.repeat(1001) })).toStrictEqual(check('Takedown_facts'));
      expect(await takedown({ about: 'code', named: 'HH7kQ2mZ9xBpW4tY6cN8vR3sL5jD1fG0aE_uI-oPq2w', host: null, action: 'pending' })).toStrictEqual({});
      expect(await takedown({ about: 'seller', named: 'x'.repeat(200), host: 'tv.example.net', source: 'order' })).toStrictEqual({});
      expect(await takedown({ source: 'finding', facts: 'Its page sells channels\nwithout a licence' })).toStrictEqual({});
      const parent = `t${n.toString(16).padStart(32, '0')}`;
      let e = 0;
      const event = (over: Partial<Record<'kind' | 'at' | 'by' | 'reason' | 'action' | 'rule' | 'takedown', string | null>>) => {
        e += 1;
        const r = { kind: 'received', at: '2026-12-12T08:30:00Z', by: 'Duty officer', reason: null, action: null, rule: null, takedown: parent, ...over };
        return refused('INSERT INTO "TakedownEvent" ("id", "takedownId", "kind", "at", "by", "reason", "action", "ruleId") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [`e${e.toString(16).padStart(32, '0')}`, r.takedown, r.kind, r.at, r.by, r.reason, r.action, r.rule]);
      };
      expect(await event({ kind: 'changed' })).toStrictEqual(check('TakedownEvent_kind'));
      expect(await event({ at: '2025-12-31T23:59:59Z' })).toStrictEqual(check('TakedownEvent_at'));
      for (const by of ['', ' ', 'x'.repeat(81), 'a\tb']) expect(await event({ by }), JSON.stringify(by)).toStrictEqual(check('TakedownEvent_by'));
      expect(await event({ kind: 'removed' })).toStrictEqual(check('TakedownEvent_reason'));
      expect(await event({ kind: 'objection' })).toStrictEqual(check('TakedownEvent_reason'));
      expect(await event({ kind: 'decided', action: 'none' })).toStrictEqual(check('TakedownEvent_reason'));
      expect(await event({ reason: 'x'.repeat(501) })).toStrictEqual(check('TakedownEvent_reason'));
      expect(await event({ kind: 'decided' })).toStrictEqual(check('TakedownEvent_action'));
      expect(await event({ action: 'blocklist' })).toStrictEqual(check('TakedownEvent_action'));
      expect(await event({ kind: 'decided', action: 'pending' })).toStrictEqual(check('TakedownEvent_action'));
      expect(await event({ kind: 'decided', action: 'kill' })).toStrictEqual(check('TakedownEvent_rule'));
      expect(await event({ kind: 'decided', action: 'blocklist', rule: 'nw' })).toStrictEqual(check('TakedownEvent_rule'));
      expect(await event({ takedown: `t${'f'.repeat(32)}` })).toStrictEqual({ code: '23503', constraint: 'TakedownEvent_takedownId_fkey' });
      expect(await event({ kind: 'decided', action: 'kill', rule: 'nw-notice' })).toStrictEqual({});
      expect(await event({ kind: 'decided', action: 'none', reason: 'No right shown' })).toStrictEqual({});
      expect(await event({ kind: 'removed', reason: 'Withdrawn' })).toStrictEqual({});
      // A notice with events is never deleted under them.
      expect(await refused('DELETE FROM "Takedown" WHERE "id" = $1', [parent])).toStrictEqual({ code: '23503', constraint: 'TakedownEvent_takedownId_fkey' });
    } finally {
      await raw.query('DELETE FROM "TakedownEvent"');
      await raw.query('DELETE FROM "Takedown"');
    }
  });

  it('keep a payment’s issues apart by kind, with a price or none, and refuse a kind the panel doesn’t know and a household moved to itself', async () => {
    const refusal = async (text: string, values: unknown[]): Promise<{ code?: string; constraint?: string }> => {
      try {
        await raw.query(text, values);
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code, constraint };
      }
      return {};
    };
    const ISSUE = 'INSERT INTO "PaymentIssue" ("kind", "store", "refHash", "amount", "currency") VALUES ($1, $2, $3, $4, $5)';
    const check = (constraint: string) => ({ code: '23514', constraint });
    try {
      for (const kind of PAYMENT_ISSUES) expect(await refusal(ISSUE, [kind, 'paymentwall', 'ap-1', '49.99', 'SAR']), kind).toStrictEqual({});
      expect(await refusal(ISSUE, ['refund_asked', 'paymentwall', 'ap-1', null, null])).toStrictEqual({ code: '23505', constraint: 'PaymentIssue_store_refHash_kind_key' });
      expect(await refusal(ISSUE, ['refund_asked', 'samsung', 'ap-1', null, null])).toStrictEqual({});
      for (const kind of ['', 'Blocked', 'upgrade_alone']) expect(await refusal(ISSUE, [kind, 'paymentwall', 'ap-2', null, null]), kind).toStrictEqual(check('PaymentIssue_kind'));
      for (const price of [['49.99', null], [null, 'SAR'], ['49.9', 'SAR'], ['49.99', 'sar']]) expect(await refusal(ISSUE, ['blocked', 'paymentwall', 'ap-3', ...price]), String(price)).toStrictEqual(check('PaymentIssue_price'));
      const HOME = 'INSERT INTO "Household" ("id", "authHash", "movedTo") VALUES ($1, $2, $3)';
      expect(await refusal(HOME, ['ap-home', 'x', 'ap-home'])).toStrictEqual(check('Household_movedTo'));
      expect(await refusal(HOME, ['ap-home', 'x', 'ap-other'])).toStrictEqual({});
    } finally {
      await raw.query(`DELETE FROM "PaymentIssue" WHERE "refHash" LIKE 'ap-%'`);
      await raw.query(`DELETE FROM "Household" WHERE "id" = 'ap-home'`);
    }
  });

  it('give a notice its texts and window, keep two windows apart, and refuse another shape (RELAY step 94h3)', async () => {
    const { rows } = await raw.query<{ column_name: string; type: string; nullable: string }>(
      "SELECT column_name, data_type AS type, is_nullable AS nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'SiteNotice'",
    );
    expect(rows.map((row) => `${row.column_name} ${row.type} ${row.nullable}`).sort()).toStrictEqual(
      ['id text NO', 'en text NO', 'ar text YES', 'fr text YES', 'es text YES', 'startsAt timestamp with time zone NO', 'endsAt timestamp with time zone YES', 'createdAt timestamp with time zone NO'].sort(),
    );
    const refusal = async (values: unknown[]): Promise<{ code?: string; constraint?: string }> => {
      try {
        await raw.query('INSERT INTO "SiteNotice" ("id", "en", "ar", "fr", "es", "startsAt", "endsAt") VALUES ($1, $2, $3, $4, $5, $6, $7)', values);
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code, constraint };
      }
      return {};
    };
    let n = 0;
    // Each row's window is a day of its own in 2030, unless a case gives one: only the overlap cases meet.
    const row = (over: Partial<Record<'id' | 'en' | 'ar' | 'fr' | 'es' | 'from' | 'until', string | null>>): unknown[] => {
      n += 1;
      const day = new Date(Date.UTC(2030, 0, n)).toISOString().slice(0, 10);
      const r = { id: `n${n.toString(16).padStart(32, '0')}`, en: 'Store pages are being updated.', ar: null, fr: null, es: null, from: `${day}T00:00:00Z`, until: `${day}T12:00:00Z`, ...over };
      return [r.id, r.en, r.ar, r.fr, r.es, r.from, r.until];
    };
    const check = (constraint: string) => ({ code: '23514', constraint });
    try {
      for (const id of ['n' + '0'.repeat(31), 't' + '0'.repeat(32), 'n' + 'A'.repeat(32)]) expect(await refusal(row({ id })), id).toStrictEqual(check('SiteNotice_id'));
      for (const text of ['', '   ', 'x'.repeat(301), 'line\nbreak', 'tab\there']) {
        expect(await refusal(row({ en: text })), `en ${JSON.stringify(text)}`).toStrictEqual(check('SiteNotice_text'));
        for (const lang of ['ar', 'fr', 'es'] as const) expect(await refusal(row({ [lang]: text })), `${lang} ${JSON.stringify(text)}`).toStrictEqual(check('SiteNotice_text'));
      }
      expect(await refusal(row({ from: '2025-12-31T23:59:59Z', until: null }))).toStrictEqual(check('SiteNotice_window'));
      expect(await refusal(row({ from: '2031-01-02T00:00:00Z', until: '2031-01-01T23:59:59Z' }))).toStrictEqual(check('SiteNotice_window'));
      // The shapes the panel writes: every language at its longest, until ended, a cancelled (empty) window.
      expect(await refusal(row({ en: 'e'.repeat(300), ar: 'ع'.repeat(300), fr: 'f'.repeat(300), es: 'ñ'.repeat(300) }))).toStrictEqual({});
      expect(await refusal(row({ from: '2032-01-01T00:00:00Z', until: null }))).toStrictEqual({});
      expect(await refusal(row({ from: '2031-06-01T00:00:00Z', until: '2031-06-01T00:00:00Z' }))).toStrictEqual({});
      // One live at a time: a window that meets another's is refused, one that starts at its end is not.
      const exclusion = { code: '23P01', constraint: 'SiteNotice_no_overlap' };
      expect(await refusal(row({ from: '2033-05-05T00:00:00Z', until: null }))).toStrictEqual(exclusion);
      expect(await refusal(row({ from: '2031-06-01T00:00:00Z', until: '2031-06-01T00:00:01Z' }))).toStrictEqual({});
      expect(await refusal(row({ from: '2031-06-01T00:00:00.500Z', until: '2031-06-02T00:00:00Z' }))).toStrictEqual(exclusion);
      expect(await refusal(row({ from: '2031-06-01T00:00:01Z', until: '2031-06-02T00:00:00Z' }))).toStrictEqual({});
    } finally {
      await raw.query('DELETE FROM "SiteNotice"');
    }
  });

  it('give the daily totals a day, a metric, a key, a count and a sum, a job run its times, outcome, counts, error and state, and a licence its channel; and refuse another shape (RELAY step 94f2)', async () => {
    const { rows } = await raw.query<{ name: string; type: string }>(
      "SELECT c.table_name || '.' || c.column_name AS name, c.data_type || coalesce('(' || c.numeric_precision || ',' || c.numeric_scale || ')', '') AS type FROM information_schema.columns AS c WHERE c.table_schema = 'public' AND (c.table_name IN ('DailyStat', 'JobRun') OR (c.table_name = 'Licence' AND c.column_name = 'channel'))",
    );
    expect(rows.map((row) => `${row.name} ${row.type}`).sort()).toStrictEqual(
      [
        'DailyStat.day date',
        'DailyStat.metric text',
        'DailyStat.key text',
        'DailyStat.count integer(32,0)',
        'DailyStat.sum numeric(16,3)',
        'JobRun.name text',
        'JobRun.startedAt timestamp with time zone',
        'JobRun.finishedAt timestamp with time zone',
        'JobRun.ok boolean',
        'JobRun.counts jsonb',
        'JobRun.error text',
        'JobRun.state jsonb',
        'Licence.channel text',
      ].sort(),
    );
    const refusal = async (sql: string, values: unknown[]): Promise<{ code?: string; constraint?: string }> => {
      try {
        await raw.query(sql, values);
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code, constraint };
      }
      return {};
    };
    const STAT = 'INSERT INTO "DailyStat" ("day", "metric", "key", "count") VALUES ($1, $2, $3, $4)';
    const JOB = 'INSERT INTO "JobRun" ("name", "startedAt", "finishedAt", "ok", "error") VALUES ($1, $2, $3, $4, $5)';
    const at = '2031-03-01T00:00:00.000Z';
    // Another file's daily job may have left its run (the files share the database): start clean.
    await raw.query('DELETE FROM "JobRun"');
    try {
      expect(await refusal(STAT, ['2031-03-01', 'installs', '', 1])).toStrictEqual({ code: '23514', constraint: 'DailyStat_metric' });
      expect(await refusal(STAT, ['2031-03-01', 'trials', 'k'.repeat(121), 1])).toStrictEqual({ code: '23514', constraint: 'DailyStat_key' });
      expect(await refusal(STAT, ['2031-03-01', 'trials', '', -1])).toStrictEqual({ code: '23514', constraint: 'DailyStat_count' });
      expect(await refusal(STAT, ['2031-03-01', 'trials', 'k'.repeat(120), 0])).toStrictEqual({});
      expect(await refusal(STAT, ['2031-03-01', 'trials', 'k'.repeat(120), 2])).toStrictEqual({ code: '23505', constraint: 'DailyStat_pkey' });
      for (const name of ['Daily', '1daily', '', 'd'.repeat(33), 'daily job']) expect(await refusal(JOB, [name, at, null, null, null]), name).toStrictEqual({ code: '23514', constraint: 'JobRun_name' });
      expect(await refusal(JOB, ['daily', at, at, null, null])).toStrictEqual({ code: '23514', constraint: 'JobRun_finished' });
      expect(await refusal(JOB, ['daily', at, null, false, null])).toStrictEqual({ code: '23514', constraint: 'JobRun_finished' });
      expect(await refusal(JOB, ['daily', at, at, false, 'e'.repeat(201)])).toStrictEqual({ code: '23514', constraint: 'JobRun_error' });
      expect(await refusal(JOB, ['daily', at, at, false, 'e'.repeat(200)])).toStrictEqual({});
      // A channel only on a Paymentwall licence, and only the phone's or LG's.
      const home = `h${'c'.repeat(42)}`;
      await raw.query('INSERT INTO "Household" ("id", "authHash") VALUES ($1, $2)', [home, 'a'.repeat(43)]);
      const LICENCE = 'INSERT INTO "Licence" ("householdId", "kind", "store", "receiptHash", "channel") VALUES ($1, $2, $3, $4, $5)';
      expect(await refusal(LICENCE, [home, 'one', 'samsung', 'r1', 'web'])).toStrictEqual({ code: '23514', constraint: 'Licence_channel' });
      expect(await refusal(LICENCE, [home, 'one', 'paymentwall', 'r2', 'samsung'])).toStrictEqual({ code: '23514', constraint: 'Licence_channel' });
      for (const [ref, channel] of [['r3', 'web'], ['r4', 'lg'], ['r5', null]] as const) expect(await refusal(LICENCE, [home, 'one', 'paymentwall', ref, channel]), ref).toStrictEqual({});
      expect(await refusal(LICENCE, [home, 'one', 'samsung', 'r6', null])).toStrictEqual({});
    } finally {
      await raw.query(`DELETE FROM "Licence" WHERE "householdId" = $1`, [`h${'c'.repeat(42)}`]);
      await raw.query(`DELETE FROM "Household" WHERE "id" = $1`, [`h${'c'.repeat(42)}`]);
      await raw.query(`DELETE FROM "DailyStat" WHERE "day" = '2031-03-01'`);
      await raw.query(`DELETE FROM "JobRun"`);
    }
  });

  it('give the website’s orders no buyer field: an id, a kind, two hashes, three dates, the country a code is locked to, its seal for the admin panel, the offer’s price and the buyer’s country, and the terms agreed to (RELAY steps 78w2, 90e, 94d1, 94e)', async () => {
    const { rows } = await raw.query<{ table_name: string; column_name: string }>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'");
    const columns = rows.filter((row) => row.table_name === 'WebOrder').map((row) => row.column_name).sort();
    const paid = ['amount', 'currency', 'usd', 'country', 'termsVersion', 'agreedAt', 'region'];
    expect(columns).toStrictEqual(['id', 'kind', 'codeHash', 'refHash', 'createdAt', 'paidAt', 'refundedAt', 'lockedTo', 'adminSealedCode', 'adminSealKeyId', ...paid].sort());
  });
});

describe('the website’s orders (RELAY step 78w2)', () => {
  const day = new Date('2026-12-03T10:00:00.000Z');
  const hash = (letter: string): string => letter.repeat(43);
  const ORDER = 'INSERT INTO "WebOrder" ("id", "kind", "codeHash", "refHash", "paidAt", "refundedAt") VALUES ($1, $2, $3, $4, $5, $6)';

  async function refusal(sql: string, values: unknown[] = []): Promise<{ code?: string; constraint?: string }> {
    try {
      await raw.query(sql, values);
    } catch (error) {
      const { code, constraint } = error as { code?: string; constraint?: string };
      return { code, constraint };
    }
    return {};
  }

  it('keep an order once, unpaid at first, with its code’s hash once', async () => {
    const id = `o${'a'.repeat(32)}`;
    const row = await client.webOrder.create({ data: { id, kind: 'one', codeHash: hash('c') } });
    expect(row).toMatchObject({ id, kind: 'one', codeHash: hash('c'), refHash: null, paidAt: null, refundedAt: null });
    expect(row.createdAt).toBeInstanceOf(Date);
    await expect(client.webOrder.create({ data: { id, kind: 'home', codeHash: hash('d') } })).rejects.toMatchObject({ code: 'P2002' });
    await expect(client.webOrder.create({ data: { id: `o${'b'.repeat(32)}`, kind: 'home', codeHash: hash('c') } })).rejects.toMatchObject({ code: 'P2002' });
    const paid = await client.webOrder.update({ where: { id }, data: { refHash: hash('r'), paidAt: day } });
    expect(paid).toMatchObject({ refHash: hash('r'), paidAt: day, refundedAt: null });
  });

  it('take a payment’s reference once across orders', async () => {
    expect(await refusal(ORDER, [`o${'e'.repeat(32)}`, 'home', hash('e'), hash('r'), day, null])).toMatchObject({ code: '23505' });
  });

  it('refuse a kind that is not a code’s: a One, a Home or a pass (decision 20; never an upgrade, and no more `lifetime`, which the migration renamed `home`)', async () => {
    for (const kind of ['lock', 'upgrade', 'lifetime', 'Home', '']) {
      expect(await refusal(ORDER, [`o${'f'.repeat(32)}`, kind, hash('f'), null, null, null]), kind).toStrictEqual({ code: '23514', constraint: 'WebOrder_kind' });
    }
    // Each accepted kind writes a row: each its own id and code.
    for (const [i, kind] of ['one', 'home', 'pass'].entries()) expect(await refusal(ORDER, [`o${String(i).repeat(32)}`, kind, hash(`f${i}`), null, null, null]), kind).toStrictEqual({});
  });

  it('refuse a paid or refunded order with no payment’s reference', async () => {
    expect(await refusal(ORDER, [`o${'1'.repeat(32)}`, 'one', hash('1'), null, day, null])).toStrictEqual({ code: '23514', constraint: 'WebOrder_ref_when_settled' });
    expect(await refusal(ORDER, [`o${'2'.repeat(32)}`, 'home', hash('2'), null, null, day])).toStrictEqual({ code: '23514', constraint: 'WebOrder_ref_when_settled' });
    // A refund before its payment: the reference, refunded, never paid.
    expect(await refusal(ORDER, [`o${'3'.repeat(32)}`, 'one', hash('3'), hash('3'), null, day])).toStrictEqual({});
  });

  it('lock a code to two capital letters or to nothing (RELAY step 90e)', async () => {
    const LOCKED = 'INSERT INTO "WebOrder" ("id", "kind", "codeHash", "lockedTo") VALUES ($1, $2, $3, $4)';
    for (const country of ['eg', 'Eg', 'EGY', 'E', '', 'E1', 'ÉG']) {
      expect(await refusal(LOCKED, [`o${'4'.repeat(32)}`, 'one', hash('4'), country]), country).toStrictEqual({ code: '23514', constraint: 'WebOrder_lockedTo_country' });
    }
    expect(await refusal(LOCKED, [`o${'5'.repeat(32)}`, 'one', hash('5'), 'EG'])).toStrictEqual({});
    expect(await refusal(LOCKED, [`o${'6'.repeat(32)}`, 'home', hash('6'), null])).toStrictEqual({});
  });
});

describe('the licence tables (RELAY step 71a, ADR-016 §G)', () => {
  const day = new Date('2026-11-30T10:00:00.000Z');
  const hash = (letter: string): string => letter.repeat(43);

  /** What Postgres answers a refused statement with: its SQLSTATE and the constraint's name. Nothing when it took it. */
  async function refusal(sql: string, values: unknown[] = []): Promise<{ code?: string; constraint?: string }> {
    try {
      await raw.query(sql, values);
    } catch (error) {
      const { code, constraint } = error as { code?: string; constraint?: string };
      return { code, constraint };
    }
    return {};
  }

  const LICENCE = 'INSERT INTO "Licence" ("householdId", "tvIdHash", "kind", "until", "store", "receiptHash", "voucherHash") VALUES ($1, $2, $3, $4, $5, $6, $7)';

  beforeAll(async () => {
    await client.trial.create({ data: { tvIdHash: hash('t'), secretHash: hash('s'), platform: 'tizen' } });
    await client.trial.create({ data: { tvIdHash: hash('u'), secretHash: hash('s'), platform: 'webos' } });
    await client.household.create({ data: { id: hash('h'), authHash: hash('a') } });
    await client.household.create({ data: { id: hash('i'), authHash: hash('a') } });
    await client.voucher.create({ data: { codeHash: hash('v'), kind: 'home', maxUses: 2 } });
  });

  it('keep a TV once, from its first check, with no lock-on date yet', async () => {
    const row = await client.trial.findUniqueOrThrow({ where: { tvIdHash: hash('t') } });
    expect(row).toMatchObject({ tvIdHash: hash('t'), secretHash: hash('s'), platform: 'tizen', lockFrom: null, lockCountry: null, noTrial: false });
    expect(row.firstSeen).toBeInstanceOf(Date);
    await expect(client.trial.create({ data: { tvIdHash: hash('t'), secretHash: hash('x'), platform: 'webos' } })).rejects.toMatchObject({ code: 'P2002' });
    const locked = await client.trial.update({ where: { tvIdHash: hash('t') }, data: { lockFrom: day } });
    expect(locked.lockFrom).toStrictEqual(day);
    expect(locked.firstSeen).toStrictEqual(row.firstSeen);
  });

  it('keep a trial’s country only as a country code, and only with its lock-on date (step 78x3)', async () => {
    const COUNTRY = 'UPDATE "Trial" SET "lockFrom" = $1, "lockCountry" = $2 WHERE "tvIdHash" = $3';
    for (const country of ['sa', 'SAU', 'S', 'Riyadh', '12', 'S1', '']) {
      expect(await refusal(COUNTRY, [day, country, hash('t')]), country).toStrictEqual({ code: '23514', constraint: 'Trial_lockCountry' });
    }
    expect(await refusal(COUNTRY, [null, 'SA', hash('t')])).toStrictEqual({ code: '23514', constraint: 'Trial_lockCountry' });
    expect(await refusal(COUNTRY, [day, 'SA', hash('t')])).toStrictEqual({});
    expect(await refusal(COUNTRY, [day, null, hash('u')])).toStrictEqual({});
    // (node-postgres sent `day` as local time, so only the country is compared.)
    expect(await client.trial.findUniqueOrThrow({ where: { tvIdHash: hash('t') } })).toMatchObject({ lockCountry: 'SA' });
  });

  it('keep why a TV is blocked or a household frozen, from the terms’ closed list, only while it is (legal Task 13)', async () => {
    const BLOCK = 'UPDATE "Trial" SET "blockedAt" = $1, "blockedWhy" = $2 WHERE "tvIdHash" = $3';
    const now = new Date();
    for (const why of ['business', 'Order', '']) expect(await refusal(BLOCK, [now, why, hash('t')]), why).toStrictEqual({ code: '23514', constraint: 'Trial_blockedWhy' });
    expect(await refusal(BLOCK, [null, 'misuse', hash('t')])).toStrictEqual({ code: '23514', constraint: 'Trial_blockedWhy' });
    for (const why of ['order', 'notice', 'security', 'misuse', null]) expect(await refusal(BLOCK, [now, why, hash('t')]), String(why)).toStrictEqual({});
    expect(await refusal(BLOCK, [null, null, hash('t')])).toStrictEqual({});
    const HOME = 'INSERT INTO "Household" ("id", "authHash", "frozenAt", "frozenWhy") VALUES ($1, \'x\', $2, $3)';
    try {
      expect(await refusal(HOME, ['why-1', null, 'notice'])).toStrictEqual({ code: '23514', constraint: 'Household_frozenWhy' });
      expect(await refusal(HOME, ['why-2', now, 'seller'])).toStrictEqual({ code: '23514', constraint: 'Household_frozenWhy' });
      expect(await refusal(HOME, ['why-3', now, 'order'])).toStrictEqual({});
    } finally {
      await raw.query(`DELETE FROM "Household" WHERE "id" LIKE 'why-%'`);
    }
  });

  it('keep a warning on a TV or a household as a reason from the terms’ closed list with its date, both or neither (terms 20.3, legal Task 13)', async () => {
    const WARN = 'UPDATE "Trial" SET "warnWhy" = $1, "warnUntil" = $2 WHERE "tvIdHash" = $3';
    const until = new Date();
    for (const why of ['business', 'Misuse', '']) expect(await refusal(WARN, [why, until, hash('t')]), why).toStrictEqual({ code: '23514', constraint: 'Trial_warn' });
    expect(await refusal(WARN, ['misuse', null, hash('t')])).toStrictEqual({ code: '23514', constraint: 'Trial_warn' });
    expect(await refusal(WARN, [null, until, hash('t')])).toStrictEqual({ code: '23514', constraint: 'Trial_warn' });
    for (const why of ['order', 'notice', 'security', 'misuse']) expect(await refusal(WARN, [why, until, hash('t')]), why).toStrictEqual({});
    expect(await refusal(WARN, [null, null, hash('t')])).toStrictEqual({});
    const HOME = 'INSERT INTO "Household" ("id", "authHash", "warnWhy", "warnUntil") VALUES ($1, \'x\', $2, $3)';
    try {
      expect(await refusal(HOME, ['warn-1', 'notice', null])).toStrictEqual({ code: '23514', constraint: 'Household_warn' });
      expect(await refusal(HOME, ['warn-2', 'seller', until])).toStrictEqual({ code: '23514', constraint: 'Household_warn' });
      expect(await refusal(HOME, ['warn-3', 'security', until])).toStrictEqual({});
    } finally {
      await raw.query(`DELETE FROM "Household" WHERE "id" LIKE 'warn-%'`);
    }
  });

  it('keep what a TV agreed to as a known text, a day, a language and country codes, once for each version, gone with its TV', async () => {
    const ROW = 'INSERT INTO "TermsAgreement" ("tvIdHash", "kind", "version", "lang", "agreedAt", "country", "storeCountry") VALUES ($1, $2, $3, $4, now(), $5, $6)';
    const good = [hash('y'), 'terms', '2026-12-16', 'ar', 'SA', 'EG'] as const;
    expect(await refusal(ROW, [...good])).toStrictEqual({ code: '23503', constraint: 'TermsAgreement_tvIdHash_fkey' });
    await client.trial.create({ data: { tvIdHash: hash('y'), secretHash: hash('s'), platform: 'webos' } });
    const BAD: ReadonlyArray<readonly [number, string | null, string]> = [
      [1, 'privacy', 'TermsAgreement_kind'],
      [2, '2026-12', 'TermsAgreement_version'],
      [2, 'x2026-12-16', 'TermsAgreement_version'],
      [3, 'de', 'TermsAgreement_lang'],
      [4, 'sa', 'TermsAgreement_countries'],
      [5, 'EGY', 'TermsAgreement_countries'],
    ];
    for (const [at, value, constraint] of BAD) expect(await refusal(ROW, good.map((one, n) => (n === at ? value : one))), String(value)).toStrictEqual({ code: '23514', constraint });
    expect(await refusal(ROW, [...good])).toStrictEqual({});
    expect(await refusal(ROW, [...good])).toStrictEqual({ code: '23505', constraint: 'TermsAgreement_pkey' });
    expect(await refusal(ROW, [hash('y'), 'abroad', '2026-12-16', 'fr', null, null])).toStrictEqual({});
    expect(await refusal(ROW, [hash('y'), 'terms', '2027-06-01', 'es', null, null])).toStrictEqual({});
    expect(await client.termsAgreement.count({ where: { tvIdHash: hash('y') } })).toBe(3);
    await client.trial.delete({ where: { tvIdHash: hash('y') } });
    expect(await client.termsAgreement.count({ where: { tvIdHash: hash('y') } })).toBe(0);
  });

  it('keep the proof of an address’s yes in a known language only (legal task 12)', async () => {
    const ROW = 'INSERT INTO "ConsentProof" ("emailHash", "lang", "confirmedAt", "stoppedAt") VALUES ($1, $2, now(), now())';
    expect(await refusal(ROW, [hash('e'), 'de'])).toStrictEqual({ code: '23514', constraint: 'ConsentProof_lang' });
    for (const lang of ['en', 'ar', 'fr', 'es']) expect(await refusal(ROW, [hash('e'), lang]), lang).toStrictEqual({});
    await client.consentProof.deleteMany({});
  });

  it('keep the terms of a purchase as a day with its time, both or neither, and a state or province only in the US and Canada', async () => {
    const row = (table: string): string =>
      ({
        WebOrder: `INSERT INTO "WebOrder" ("id", "kind", "codeHash", "termsVersion", "agreedAt", "country", "region") VALUES ('o${'7'.repeat(32)}', 'one', '${hash('7')}', $1, $2, $3, $4)`,
        PaymentStart: `INSERT INTO "PaymentStart" ("householdId", "tvIdHash", "termsVersion", "agreedAt", "country", "region") VALUES ('${hash('7')}', '${hash('t')}', $1, $2, $3, $4)`,
        Licence: `INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "termsVersion", "agreedAt", "country", "region") VALUES ('${hash('t')}', 'one', 'fake', '${hash('7')}', $1, $2, $3, $4)`,
      })[table]!;
    const at = '2026-12-17 10:00:00';
    for (const table of ['WebOrder', 'PaymentStart', 'Licence']) {
      for (const bad of [
        ['2026-12-16', null, 'US', 'CA'],
        [null, at, 'US', 'CA'],
        ['2026-12', at, 'US', 'CA'],
      ])
        expect(await refusal(row(table), bad), `${table} ${String(bad)}`).toStrictEqual({ code: '23514', constraint: `${table}_terms` });
      for (const bad of [
        [null, null, 'EG', 'C'],
        [null, null, null, 'CA'],
        [null, null, 'US', 'Cairo'],
        [null, null, 'CA', 'on'],
      ])
        expect(await refusal(row(table), bad), `${table} ${String(bad)}`).toStrictEqual({ code: '23514', constraint: `${table}_region` });
      expect(await refusal(row(table), ['2026-12-16', at, 'CA', 'ON']), table).toStrictEqual({});
      await raw.query(`DELETE FROM "${table}" WHERE "termsVersion" = '2026-12-16'`);
    }
  });

  it('keep a TV’s countries only as country codes, one row per country, gone with its TV (step 94c1)', async () => {
    const BAD = ['sa', 'SAU', 'S', 'Riyadh', '12', 'S1', '', 'ÉG'];
    for (const column of ['country', 'storeCountry']) {
      for (const country of BAD) {
        expect(await refusal(`UPDATE "Trial" SET "${column}" = $1 WHERE "tvIdHash" = $2`, [country, hash('u')]), `${column} ${country}`).toStrictEqual({ code: '23514', constraint: `Trial_${column}` });
      }
      expect(await refusal(`UPDATE "Trial" SET "${column}" = $1 WHERE "tvIdHash" = $2`, ['EG', hash('u')])).toStrictEqual({});
      expect(await refusal(`UPDATE "Trial" SET "${column}" = NULL WHERE "tvIdHash" = $1`, [hash('u')])).toStrictEqual({});
    }
    const ROW = 'INSERT INTO "TvCountry" ("tvIdHash", "country") VALUES ($1, $2)';
    for (const country of BAD) {
      expect(await refusal(ROW, [hash('u'), country]), country).toStrictEqual({ code: '23514', constraint: 'TvCountry_country' });
    }
    expect(await refusal(ROW, [hash('w'), 'EG'])).toStrictEqual({ code: '23503', constraint: 'TvCountry_tvIdHash_fkey' });
    await client.trial.create({ data: { tvIdHash: hash('w'), secretHash: hash('s'), platform: 'webos' } });
    expect(await refusal(ROW, [hash('w'), 'EG'])).toStrictEqual({});
    expect(await refusal(ROW, [hash('w'), 'AE'])).toStrictEqual({});
    expect(await refusal(ROW, [hash('w'), 'EG'])).toStrictEqual({ code: '23505', constraint: 'TvCountry_pkey' });
    expect(await client.tvCountry.findMany({ where: { tvIdHash: hash('w') }, orderBy: { country: 'asc' } })).toMatchObject([
      { country: 'AE', checks: 1 },
      { country: 'EG', checks: 1 },
    ]);
    await client.trial.delete({ where: { tvIdHash: hash('w') } });
    expect(await client.tvCountry.count({ where: { tvIdHash: hash('w') } })).toBe(0);
  });

  it('keep a household’s id once, with the hash of its auth', async () => {
    const row = await client.household.findUniqueOrThrow({ where: { id: hash('h') } });
    expect(row).toMatchObject({ id: hash('h'), authHash: hash('a') });
    expect(row.createdAt).toBeInstanceOf(Date);
    await expect(client.household.create({ data: { id: hash('h'), authHash: hash('b') } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('keep a household’s removal times as a list, never null, of times, never null (step 78x4)', async () => {
    await raw.query('INSERT INTO "Household" ("id", "authHash") VALUES ($1, $2)', [hash('r'), hash('a')]);
    expect((await client.household.findUniqueOrThrow({ where: { id: hash('r') } })).seatRemovals).toStrictEqual([]);
    const REMOVALS = 'UPDATE "Household" SET "seatRemovals" = $1 WHERE "id" = $2';
    expect(await refusal(REMOVALS, [null, hash('r')])).toStrictEqual({ code: '23514', constraint: 'Household_seatRemovals' });
    expect(await refusal(REMOVALS, [['2026-12-01 09:00:00', null], hash('r')])).toStrictEqual({ code: '23514', constraint: 'Household_seatRemovals' });
    expect(await refusal(REMOVALS, [['2026-12-01 09:00:00', '2026-12-02 09:00:00'], hash('r')])).toStrictEqual({});
    expect((await client.household.findUniqueOrThrow({ where: { id: hash('r') } })).seatRemovals).toStrictEqual([new Date('2026-12-01T09:00:00Z'), new Date('2026-12-02T09:00:00Z')]);
    await raw.query('DELETE FROM "Household" WHERE "id" = $1', [hash('r')]);
  });

  it('seat a TV in one household, under its sealed label', async () => {
    const seat = await client.seat.create({ data: { id: 'seat-1', householdId: hash('h'), tvIdHash: hash('t'), labelNonce: 'n'.repeat(32), labelCt: 'c'.repeat(40) } });
    expect(seat).toMatchObject({ id: 'seat-1', householdId: hash('h'), tvIdHash: hash('t'), labelNonce: 'n'.repeat(32), labelCt: 'c'.repeat(40) });
    expect(seat.addedAt).toBeInstanceOf(Date);
    expect(seat.seenAt).toBeInstanceOf(Date);
    // The same TV again, in another household: refused.
    await expect(client.seat.create({ data: { id: 'seat-2', householdId: hash('i'), tvIdHash: hash('t'), labelNonce: 'n', labelCt: 'c' } })).rejects.toMatchObject({ code: 'P2002' });
    // Another TV sits beside it; a seat id is used once.
    await client.seat.create({ data: { id: 'seat-2', householdId: hash('h'), tvIdHash: hash('u'), labelNonce: 'n', labelCt: 'c' } });
    await expect(client.seat.create({ data: { id: 'seat-2', householdId: hash('i'), tvIdHash: hash('u'), labelNonce: 'n', labelCt: 'c' } })).rejects.toMatchObject({ code: 'P2002' });
    expect((await client.seat.findMany({ where: { householdId: hash('h') }, orderBy: { id: 'asc' } })).map((row) => row.id)).toStrictEqual(['seat-1', 'seat-2']);
  });

  it('refuse a seat for a TV or a household the server has not seen', async () => {
    const SEAT = 'INSERT INTO "Seat" ("id", "householdId", "tvIdHash", "labelNonce", "labelCt") VALUES ($1, $2, $3, $4, $5)';
    expect(await refusal(SEAT, ['seat-9', hash('h'), hash('z'), 'n', 'c'])).toStrictEqual({ code: '23503', constraint: 'Seat_tvIdHash_fkey' });
    expect(await refusal(SEAT, ['seat-9', hash('z'), hash('z'), 'n', 'c'])).toMatchObject({ code: '23503' });
  });

  it('keep a household’s sync slots once each, from revision 1, with a size, for a household the server knows (step 80b2)', async () => {
    const SLOT = 'INSERT INTO "SyncSlot" ("householdId", "slot", "rev", "blob", "size", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6)';
    const at = '2026-12-05 09:00:00';
    expect(await refusal(SLOT, [hash('h'), hash('1'), 1, 'b'.repeat(22), 0, at])).toStrictEqual({});
    expect(await refusal(SLOT, [hash('i'), hash('1'), 7, 'b'.repeat(22), 300, at])).toStrictEqual({});
    expect(await refusal(SLOT, [hash('h'), hash('1'), 2, 'c'.repeat(22), 10, at])).toStrictEqual({ code: '23505', constraint: 'SyncSlot_pkey' });
    expect(await refusal(SLOT, [hash('h'), hash('2'), 0, 'b'.repeat(22), 10, at])).toStrictEqual({ code: '23514', constraint: 'SyncSlot_rev_size' });
    expect(await refusal(SLOT, [hash('h'), hash('2'), 1, 'b'.repeat(22), -1, at])).toStrictEqual({ code: '23514', constraint: 'SyncSlot_rev_size' });
    expect(await refusal(SLOT, [hash('z'), hash('2'), 1, 'b'.repeat(22), 10, at])).toStrictEqual({ code: '23503', constraint: 'SyncSlot_householdId_fkey' });
    expect(await refusal('DELETE FROM "Household" WHERE "id" = $1', [hash('i')])).toStrictEqual({ code: '23503', constraint: 'SyncSlot_householdId_fkey' });
    expect(await client.syncSlot.findMany({ orderBy: { householdId: 'asc' }, select: { householdId: true, slot: true, rev: true, size: true, updatedAt: true } })).toStrictEqual([
      { householdId: hash('h'), slot: hash('1'), rev: 1, size: 0, updatedAt: new Date('2026-12-05T09:00:00Z') },
      { householdId: hash('i'), slot: hash('1'), rev: 7, size: 300, updatedAt: new Date('2026-12-05T09:00:00Z') },
    ]);
    await raw.query('DELETE FROM "SyncSlot"');
  });

  it('keep a household’s sync floor from 0, never below (step 80e3)', async () => {
    await raw.query('INSERT INTO "Household" ("id", "authHash") VALUES ($1, $2)', [hash('f'), hash('a')]);
    expect((await client.household.findUniqueOrThrow({ where: { id: hash('f') } })).syncFloor).toBe(0);
    const FLOOR = 'UPDATE "Household" SET "syncFloor" = $1 WHERE "id" = $2';
    expect(await refusal(FLOOR, [-1, hash('f')])).toStrictEqual({ code: '23514', constraint: 'Household_syncFloor' });
    expect(await refusal(FLOOR, [null, hash('f')])).toMatchObject({ code: '23502' });
    expect(await refusal(FLOOR, [7, hash('f')])).toStrictEqual({});
    expect((await client.household.findUniqueOrThrow({ where: { id: hash('f') } })).syncFloor).toBe(7);
    await raw.query('DELETE FROM "Household" WHERE "id" = $1', [hash('f')]);
  });

  it('keep a licence for a household: a pass until a day, a purchase counted once per store', async () => {
    const pass = await client.licence.create({ data: { householdId: hash('h'), kind: 'pass', until: day, store: 'samsung', receiptHash: hash('r') } });
    expect(typeof pass.id).toBe('bigint');
    expect(pass).toMatchObject({ householdId: hash('h'), tvIdHash: null, kind: 'pass', until: day, store: 'samsung', receiptHash: hash('r'), voucherHash: null, refundedAt: null });
    expect(pass.createdAt).toBeInstanceOf(Date);
    // The same receipt from the same store: once. Another store's receipt with the same hash is another purchase.
    await expect(client.licence.create({ data: { householdId: hash('i'), kind: 'home', store: 'samsung', receiptHash: hash('r') } })).rejects.toMatchObject({ code: 'P2002' });
    await client.licence.create({ data: { householdId: hash('i'), kind: 'home', store: 'paymentwall', receiptHash: hash('r') } });
    const refunded = await client.licence.update({ where: { id: pass.id }, data: { refundedAt: day } });
    expect(refunded.refundedAt).toStrictEqual(day);
  });

  it('keep a voucher’s licence on the TV that redeemed it, and count the voucher’s uses', async () => {
    const licence = await client.licence.create({ data: { tvIdHash: hash('u'), kind: 'home', store: 'voucher', receiptHash: hash('w'), voucherHash: hash('v') } });
    expect(licence).toMatchObject({ householdId: null, tvIdHash: hash('u'), kind: 'home', until: null, store: 'voucher', voucherHash: hash('v') });
    const used = await client.voucher.update({ where: { codeHash: hash('v') }, data: { uses: { increment: 1 } } });
    expect(used).toMatchObject({ codeHash: hash('v'), kind: 'home', maxUses: 2, uses: 1 });
    expect(used.createdAt).toBeInstanceOf(Date);
    // The licence moves to the household the TV makes or joins (step 71b): still one owner.
    const moved = await client.licence.update({ where: { id: licence.id }, data: { householdId: hash('h'), tvIdHash: null } });
    expect(moved).toMatchObject({ householdId: hash('h'), tvIdHash: null });
    expect((await client.licence.findMany({ where: { voucherHash: hash('v') } })).map((row) => row.id)).toStrictEqual([licence.id]);
  });

  it('stop only a voucher’s licence, and end it only after its stop (terms 9.3, legal Task 13)', async () => {
    await client.licence.create({ data: { tvIdHash: hash('u'), kind: 'home', store: 'voucher', receiptHash: hash('s1'), voucherHash: hash('v') } });
    await client.licence.create({ data: { householdId: hash('h'), kind: 'home', store: 'fake', receiptHash: hash('s2') } });
    const STOP = 'UPDATE "Licence" SET "stoppedAt" = $2, "stopEnds" = $3 WHERE "receiptHash" = $1';
    const later = new Date(day.getTime() + 30 * 86_400_000);
    expect(await refusal(STOP, [hash('s2'), day, null])).toStrictEqual({ code: '23514', constraint: 'Licence_stop' });
    expect(await refusal(STOP, [hash('s1'), null, later])).toStrictEqual({ code: '23514', constraint: 'Licence_stop' });
    expect(await refusal(STOP, [hash('s1'), day, day])).toStrictEqual({ code: '23514', constraint: 'Licence_stop' });
    expect(await refusal(STOP, [hash('s1'), day, null])).toStrictEqual({});
    expect(await refusal(STOP, [hash('s1'), day, later])).toStrictEqual({});
  });

  it('refuse a licence with no owner, or with two', async () => {
    expect(await refusal(LICENCE, [null, null, 'home', null, 'fake', hash('1'), null])).toStrictEqual({ code: '23514', constraint: 'Licence_one_owner' });
    expect(await refusal(LICENCE, [hash('h'), hash('t'), 'home', null, 'fake', hash('1'), null])).toStrictEqual({ code: '23514', constraint: 'Licence_one_owner' });
    // Either one alone is taken.
    expect(await refusal(LICENCE, [hash('h'), null, 'home', null, 'fake', hash('1'), null])).toStrictEqual({});
    expect(await refusal(LICENCE, [null, hash('t'), 'home', null, 'fake', hash('2'), null])).toStrictEqual({});
  });

  it('refuse a pass with no end, and any other kind with one (decision 20: a One, a Home and an upgrade are paid once)', async () => {
    expect(await refusal(LICENCE, [hash('h'), null, 'pass', null, 'fake', hash('3'), null])).toStrictEqual({ code: '23514', constraint: 'Licence_until_by_kind' });
    // Any kind but a pass, the old `lifetime` too: the CHECK names the pass alone.
    for (const kind of ['one', 'home', 'upgrade', 'lifetime']) {
      expect(await refusal(LICENCE, [hash('h'), null, kind, day, 'fake', hash('3'), null]), kind).toStrictEqual({ code: '23514', constraint: 'Licence_until_by_kind' });
      // Each accepted row is written: each its own receipt.
      expect(await refusal(LICENCE, [hash('h'), null, kind, null, 'fake', hash(`3${kind}`), null]), kind).toStrictEqual({});
    }
    expect(await refusal(LICENCE, [hash('h'), null, 'pass', day, 'fake', hash('3'), null])).toStrictEqual({});
  });

  it('refuse a voucher’s licence that names no voucher, a store’s that names one, and an owner or a voucher it never saw', async () => {
    expect(await refusal(LICENCE, [hash('h'), null, 'home', null, 'voucher', hash('4'), null])).toStrictEqual({ code: '23514', constraint: 'Licence_voucher_by_store' });
    expect(await refusal(LICENCE, [hash('h'), null, 'home', null, 'fake', hash('4'), hash('v')])).toStrictEqual({ code: '23514', constraint: 'Licence_voucher_by_store' });
    expect(await refusal(LICENCE, [hash('h'), null, 'home', null, 'voucher', hash('4'), hash('z')])).toStrictEqual({ code: '23503', constraint: 'Licence_voucherHash_fkey' });
    expect(await refusal(LICENCE, [hash('z'), null, 'home', null, 'fake', hash('4'), null])).toStrictEqual({ code: '23503', constraint: 'Licence_householdId_fkey' });
    expect(await refusal(LICENCE, [null, hash('z'), 'home', null, 'fake', hash('4'), null])).toStrictEqual({ code: '23503', constraint: 'Licence_tvIdHash_fkey' });
  });

  it('refuse a voucher used more often than it allows, fewer times than none, or made for no use', async () => {
    const USES = 'UPDATE "Voucher" SET "uses" = $2 WHERE "codeHash" = $1';
    expect(await refusal(USES, [hash('v'), 2])).toStrictEqual({});
    expect(await refusal(USES, [hash('v'), 3])).toStrictEqual({ code: '23514', constraint: 'Voucher_uses_within_max' });
    expect(await refusal(USES, [hash('v'), -1])).toStrictEqual({ code: '23514', constraint: 'Voucher_uses_within_max' });
    expect(await refusal(USES, [hash('v'), 0])).toStrictEqual({});
    const VOUCHER = 'INSERT INTO "Voucher" ("codeHash", "kind", "maxUses") VALUES ($1, $2, $3)';
    expect(await refusal(VOUCHER, [hash('y'), 'one', 0])).toStrictEqual({ code: '23514', constraint: 'Voucher_uses_within_max' });
    expect(await refusal(VOUCHER, [hash('y'), 'one', 1])).toStrictEqual({});
    expect((await client.voucher.findUniqueOrThrow({ where: { codeHash: hash('y') } })).uses).toBe(0);
    await expect(client.voucher.create({ data: { codeHash: hash('y'), kind: 'one', maxUses: 1 } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('refuse a batch of another kind or no codes, a voucher with half a batch place or half a seal, a number twice in a batch, and an order with half a seal (step 94d1)', async () => {
    const BATCH = 'INSERT INTO "VoucherBatch" ("id", "kind", "count", "maxUses", "name") VALUES ($1, $2, $3, $4, \'test\')';
    expect(await refusal(BATCH, ['b-other', 'lifetime', 1, 1])).toStrictEqual({ code: '23514', constraint: 'VoucherBatch_kind' });
    expect(await refusal(BATCH, ['b-none', 'one', 0, 1])).toStrictEqual({ code: '23514', constraint: 'VoucherBatch_counts' });
    expect(await refusal(BATCH, ['b-nouse', 'one', 1, 0])).toStrictEqual({ code: '23514', constraint: 'VoucherBatch_counts' });
    for (const kind of ['one', 'home', 'pass', 'lock']) expect(await refusal(BATCH, [`b-${kind}`, kind, 2, 1]), kind).toStrictEqual({});
    await client.voucherBatch.create({ data: { id: 'b-db', kind: 'one', count: 2, maxUses: 1, name: 'test' } });
    const PLACED = 'INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "batchId", "index") VALUES ($1, \'one\', 1, $2, $3)';
    expect(await refusal(PLACED, [hash('b1'), 'b-db', null])).toStrictEqual({ code: '23514', constraint: 'Voucher_batch_index' });
    expect(await refusal(PLACED, [hash('b1'), null, 1])).toStrictEqual({ code: '23514', constraint: 'Voucher_batch_index' });
    expect(await refusal(PLACED, [hash('b1'), 'b-db', 0])).toStrictEqual({ code: '23514', constraint: 'Voucher_batch_index' });
    expect(await refusal(PLACED, [hash('b1'), 'b-missing', 1])).toStrictEqual({ code: '23503', constraint: 'Voucher_batchId_fkey' });
    await client.voucher.create({ data: { codeHash: hash('b1'), kind: 'one', maxUses: 1, batchId: 'b-db', index: 1 } });
    expect(await refusal(PLACED, [hash('b2'), 'b-db', 1])).toStrictEqual({ code: '23505', constraint: 'Voucher_batchId_index_key' });
    expect(await refusal(PLACED, [hash('b2'), 'b-db', 2])).toStrictEqual({});
    const SEALED = 'INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "sealedCode", "sealKeyId") VALUES ($1, \'one\', 1, $2, $3)';
    expect(await refusal(SEALED, [hash('s1'), 's1.x', null])).toStrictEqual({ code: '23514', constraint: 'Voucher_sealed' });
    expect(await refusal(SEALED, [hash('s1'), null, 'XB1doTwzHz0'])).toStrictEqual({ code: '23514', constraint: 'Voucher_sealed' });
    expect(await refusal(SEALED, [hash('s1'), 's1.x', 'XB1doTwzHz0'])).toStrictEqual({});
    const ORDER_SEAL = 'INSERT INTO "WebOrder" ("id", "kind", "codeHash", "adminSealedCode", "adminSealKeyId") VALUES ($1, \'one\', $2, $3, $4)';
    expect(await refusal(ORDER_SEAL, [`o${'a'.repeat(31)}9`, hash('Q'), 's1.x', null])).toStrictEqual({ code: '23514', constraint: 'WebOrder_admin_sealed' });
    expect(await refusal(ORDER_SEAL, [`o${'a'.repeat(31)}9`, hash('Q'), null, 'XB1doTwzHz0'])).toStrictEqual({ code: '23514', constraint: 'WebOrder_admin_sealed' });
    expect(await refusal(ORDER_SEAL, [`o${'a'.repeat(31)}9`, hash('Q'), 's1.x', 'XB1doTwzHz0'])).toStrictEqual({});
  });

  it('refuse a price of another product, channel, country, currency or amount form, a USD row whose dollars aren’t its amount, a period that ends before it starts, and two periods of one price that overlap (step 94e)', async () => {
    const PRICE = 'INSERT INTO "PriceBook" ("id", "product", "channel", "country", "currency", "amount", "usd", "validFrom", "validTo") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)';
    const row = (over: Partial<Record<'id' | 'product' | 'channel' | 'country' | 'currency' | 'amount' | 'usd' | 'from' | 'to', string | null>>): unknown[] => {
      const r = { id: 'pdb-x', product: 'one', channel: 'samsung', country: 'ZZ', currency: 'USD', amount: '12.99', usd: '12.99', from: '2026-12-01T00:00:00.000Z', to: null, ...over };
      return [r.id, r.product, r.channel, r.country, r.currency, r.amount, r.usd, r.from, r.to];
    };
    try {
      expect(await refusal(PRICE, row({ product: 'pass' }))).toStrictEqual({ code: '23514', constraint: 'PriceBook_product' });
      expect(await refusal(PRICE, row({ channel: 'apple' }))).toStrictEqual({ code: '23514', constraint: 'PriceBook_channel' });
      for (const country of ['zz', 'ZZZ', '', '**']) expect(await refusal(PRICE, row({ country })), country).toStrictEqual({ code: '23514', constraint: 'PriceBook_country' });
      for (const currency of ['usd', 'US', 'USDT']) expect(await refusal(PRICE, row({ currency })), currency).toStrictEqual({ code: '23514', constraint: 'PriceBook_currency' });
      for (const amount of ['12.9', '12', '1234567.00', '-1.00', '12.99 ', 'abc']) expect(await refusal(PRICE, row({ amount })), amount).toStrictEqual({ code: '23514', constraint: 'PriceBook_amount' });
      // A USD row's dollars are its amount; any other currency's are typed, and positive.
      expect(await refusal(PRICE, row({ usd: '12.00' }))).toStrictEqual({ code: '23514', constraint: 'PriceBook_usd' });
      expect(await refusal(PRICE, row({ currency: 'SAR', amount: '49.00', usd: '0.00' }))).toStrictEqual({ code: '23514', constraint: 'PriceBook_usd' });
      expect(await refusal(PRICE, row({ from: '2026-12-02T00:00:00.000Z', to: '2026-12-01T23:59:59.999Z' }))).toStrictEqual({ code: '23514', constraint: 'PriceBook_period' });
      // One open price, then the overlaps: a later open row, a period inside it; and what fits.
      expect(await refusal(PRICE, row({ id: 'pdb-1' }))).toStrictEqual({});
      expect(await refusal(PRICE, row({ id: 'pdb-2', from: '2027-01-01T00:00:00.000Z' }))).toStrictEqual({ code: '23P01', constraint: 'PriceBook_no_overlap' });
      expect(await refusal(PRICE, row({ id: 'pdb-2', from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.001Z' }))).toStrictEqual({ code: '23P01', constraint: 'PriceBook_no_overlap' });
      // Another product, channel or country is another price; a period that ends where it starts fits.
      expect(await refusal(PRICE, row({ id: 'pdb-3', product: 'home' }))).toStrictEqual({});
      expect(await refusal(PRICE, row({ id: 'pdb-4', channel: 'lg' }))).toStrictEqual({});
      // Step 100b: Google Play is a channel (migration 20261230100000_google_channel).
      expect(await refusal(PRICE, row({ id: 'pdb-4g', channel: 'google' }))).toStrictEqual({});
      expect(await refusal(PRICE, row({ id: 'pdb-5', country: '*' }))).toStrictEqual({});
      expect(await refusal(PRICE, row({ id: 'pdb-6', from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' }))).toStrictEqual({});
      // A closed row makes room; a cancelled scheduled row (an empty period) overlaps nothing.
      await raw.query('UPDATE "PriceBook" SET "validTo" = $1 WHERE "id" = \'pdb-1\'', ['2027-01-01T00:00:00.000Z']);
      expect(await refusal(PRICE, row({ id: 'pdb-7', from: '2027-01-01T00:00:00.000Z', currency: 'SAR', amount: '45.00', usd: '11.99' }))).toStrictEqual({});
      expect(await refusal(PRICE, row({ id: 'pdb-8', from: '2027-02-01T00:00:00.000Z', to: '2027-02-01T00:00:00.000Z' }))).toStrictEqual({});
      // Reopening the closed row would overlap the next one.
      expect(await refusal('UPDATE "PriceBook" SET "validTo" = NULL WHERE "id" = \'pdb-1\'')).toStrictEqual({ code: '23P01', constraint: 'PriceBook_no_overlap' });

      const TASK = 'INSERT INTO "PortalTask" ("id", "channel", "country", "product", "priceId") VALUES ($1, $2, $3, $4, $5)';
      expect(await refusal(TASK, ['tdb-1', 'web', 'ZZ', 'one', 'pdb-1'])).toStrictEqual({ code: '23514', constraint: 'PortalTask_channel' });
      expect(await refusal(TASK, ['tdb-1', 'samsung', 'zz', 'one', 'pdb-1'])).toStrictEqual({ code: '23514', constraint: 'PortalTask_country' });
      expect(await refusal(TASK, ['tdb-1', 'samsung', 'ZZ', 'pass', 'pdb-1'])).toStrictEqual({ code: '23514', constraint: 'PortalTask_product' });
      expect(await refusal(TASK, ['tdb-1', 'samsung', 'ZZ', 'one', 'pdb-missing'])).toStrictEqual({ code: '23503', constraint: 'PortalTask_priceId_fkey' });
      expect(await refusal(TASK, ['tdb-1', 'samsung', 'ZZ', 'one', 'pdb-1'])).toStrictEqual({});
      expect(await refusal(TASK, ['tdb-2', 'google', 'ZZ', 'one', 'pdb-4g'])).toStrictEqual({});
      expect(await refusal('DELETE FROM "PriceBook" WHERE "id" = \'pdb-1\'')).toStrictEqual({ code: '23503', constraint: 'PortalTask_priceId_fkey' });
    } finally {
      await raw.query('DELETE FROM "PortalTask" WHERE "id" LIKE \'tdb-%\'');
      await raw.query('DELETE FROM "PriceBook" WHERE "id" LIKE \'pdb-%\'');
    }
  });

  it('keep Egypt QR-only from the migration, and refuse a country flag on `*`, a floor under US$0.30 or of another product (step 94e)', async () => {
    const { rows } = await raw.query<{ country: string; lock: boolean; qrOnly: boolean }>('SELECT "country", "lock", "qrOnly" FROM "PriceCountry" WHERE "country" = \'EG\'');
    expect(rows).toStrictEqual([{ country: 'EG', lock: false, qrOnly: true }]);
    const COUNTRY = 'INSERT INTO "PriceCountry" ("country", "lock") VALUES ($1, true)';
    for (const country of ['*', 'sa', 'SAU']) expect(await refusal(COUNTRY, [country]), country).toStrictEqual({ code: '23514', constraint: 'PriceCountry_country' });
    const FLOOR = 'INSERT INTO "PriceFloor" ("product", "usd") VALUES ($1, $2)';
    try {
      expect(await refusal(FLOOR, ['one', '0.29'])).toStrictEqual({ code: '23514', constraint: 'PriceFloor_usd' });
      expect(await refusal(FLOOR, ['pass', '3.00'])).toStrictEqual({ code: '23514', constraint: 'PriceFloor_product' });
      expect(await refusal(FLOOR, ['one', '0.30'])).toStrictEqual({});
      expect(await refusal(FLOOR, ['one', '3.00'])).toStrictEqual({ code: '23505', constraint: 'PriceFloor_pkey' });
    } finally {
      await raw.query('DELETE FROM "PriceFloor"');
    }
  });

  it('refuse a purchase’s amount without its currency or the other way, either in another form, and a country that isn’t ISO-2 (step 94e)', async () => {
    const STARTED = 'INSERT INTO "PaymentStart" ("householdId", "tvIdHash", "amount", "currency", "country") VALUES ($1, $2, $3, $4, $5)';
    const ORDERED = 'INSERT INTO "WebOrder" ("id", "kind", "codeHash", "amount", "currency", "country") VALUES ($1, \'one\', $2, $3, $4, $5)';
    const order = `o${'e'.repeat(32)}`;
    try {
      for (const [sql, key, constraint] of [
        [STARTED, [hash('ps'), hash('pt')], 'PaymentStart'],
        [ORDERED, [order, hash('po')], 'WebOrder'],
      ] as const) {
        for (const [amount, currency] of [['12.99', null], [null, 'USD'], ['12.9', 'USD'], ['12.99', 'usd']]) {
          expect(await refusal(sql, [...key, amount, currency, null]), `${constraint} ${amount} ${currency}`).toStrictEqual({ code: '23514', constraint: `${constraint}_price` });
        }
        expect(await refusal(sql, [...key, null, null, 'sa'])).toStrictEqual({ code: '23514', constraint: `${constraint}_country` });
        expect(await refusal(sql, [...key, '49.00', 'SAR', 'SA'])).toStrictEqual({});
      }
      // A licence needs an owner: the CHECKs are read on an UPDATE of one seeded here.
      await raw.query('INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform") VALUES ($1, $2, \'webos\')', [hash('lt'), hash('ls')]);
      await raw.query('INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash") VALUES ($1, \'one\', \'fake\', $2)', [hash('lt'), hash('lr')]);
      const LICENCE = 'UPDATE "Licence" SET "amount" = $1, "currency" = $2, "country" = $3, "usd" = $4 WHERE "receiptHash" = $5';
      expect(await refusal(LICENCE, ['12.99', null, null, null, hash('lr')])).toStrictEqual({ code: '23514', constraint: 'Licence_price' });
      expect(await refusal(LICENCE, [null, 'USD', null, null, hash('lr')])).toStrictEqual({ code: '23514', constraint: 'Licence_price' });
      expect(await refusal(LICENCE, ['1,99', 'USD', null, null, hash('lr')])).toStrictEqual({ code: '23514', constraint: 'Licence_price' });
      expect(await refusal(LICENCE, [null, null, 'S1', null, hash('lr')])).toStrictEqual({ code: '23514', constraint: 'Licence_country' });
      // An LG purchase keeps only its dollars until Paymentwall sends the currency back (94e review line 8).
      expect(await refusal(LICENCE, [null, null, 'AE', '12.99', hash('lr')])).toStrictEqual({});
      expect(await refusal(LICENCE, ['49.00', 'SAR', 'SA', null, hash('lr')])).toStrictEqual({});
    } finally {
      await raw.query('DELETE FROM "PaymentStart" WHERE "householdId" = $1', [hash('ps')]);
      await raw.query('DELETE FROM "WebOrder" WHERE "id" = $1', [order]);
      await raw.query('DELETE FROM "Licence" WHERE "receiptHash" = $1', [hash('lr')]);
      await raw.query('DELETE FROM "Trial" WHERE "tvIdHash" = $1', [hash('lt')]);
    }
  });

  it('refuse to delete a row another one stands on: a seated TV, a household with a seat or a licence, a used voucher', async () => {
    expect(await refusal('DELETE FROM "Trial" WHERE "tvIdHash" = $1', [hash('u')])).toStrictEqual({ code: '23503', constraint: 'Seat_tvIdHash_fkey' });
    expect(await refusal('DELETE FROM "Household" WHERE "id" = $1', [hash('i')])).toStrictEqual({ code: '23503', constraint: 'Licence_householdId_fkey' });
    expect(await refusal('DELETE FROM "Voucher" WHERE "codeHash" = $1', [hash('v')])).toStrictEqual({ code: '23503', constraint: 'Licence_voucherHash_fkey' });
    // A household's licences go first, then its seats, then the household: the admin CLI's order (step 71d).
    await client.licence.deleteMany({ where: { householdId: hash('h') } });
    expect(await refusal('DELETE FROM "Household" WHERE "id" = $1', [hash('h')])).toStrictEqual({ code: '23503', constraint: 'Seat_householdId_fkey' });
    await client.seat.deleteMany({ where: { householdId: hash('h') } });
    expect(await refusal('DELETE FROM "Household" WHERE "id" = $1', [hash('h')])).toStrictEqual({});
    // A TV that holds a licence stays too.
    expect(await refusal('DELETE FROM "Trial" WHERE "tvIdHash" = $1', [hash('t')])).toStrictEqual({ code: '23503', constraint: 'Licence_tvIdHash_fkey' });
  });
});

describe('the email updates’ subscribers (RELAY step 83c)', () => {
  const SUBSCRIBER = 'INSERT INTO "Subscriber" ("id", "email", "lang", "confirmTokenHash") VALUES ($1, $2, $3, $4)';

  async function refusal(values: unknown[]): Promise<{ code?: string; constraint?: string }> {
    try {
      await raw.query(SUBSCRIBER, values);
    } catch (error) {
      const { code, constraint } = error as { code?: string; constraint?: string };
      return { code, constraint };
    }
    return {};
  }

  it('keep an address once, trimmed and lower-cased, with its token’s hash once, unconfirmed at first', async () => {
    await raw.query('DELETE FROM "Subscriber"');
    const id = (letter: string): string => `s${letter.repeat(32)}`;
    expect(await refusal([id('a'), 'Viewer@Example.com', 'en', 'h'.repeat(43)])).toStrictEqual({ code: '23514', constraint: 'Subscriber_email_lower' });
    expect(await refusal([id('a'), ' viewer@example.com', 'en', 'h'.repeat(43)])).toStrictEqual({ code: '23514', constraint: 'Subscriber_email_lower' });
    expect(await refusal([id('a'), 'viewer@example.com', 'en', 'h'.repeat(43)])).toStrictEqual({});
    expect(await refusal([id('b'), 'viewer@example.com', 'ar', 'i'.repeat(43)])).toStrictEqual({ code: '23505', constraint: 'Subscriber_email_key' });
    expect(await refusal([id('b'), 'other@example.com', 'ar', 'h'.repeat(43)])).toStrictEqual({ code: '23505', constraint: 'Subscriber_confirmTokenHash_key' });
    const row = await client.subscriber.findUniqueOrThrow({ where: { email: 'viewer@example.com' } });
    expect(row.confirmedAt).toBeNull();
    expect(row.createdAt).toBeInstanceOf(Date);
    await raw.query('DELETE FROM "Subscriber"');
  });
});

describe('a buyer’s mails and reminders (decision 16, RELAY step 87a1)', () => {
  const hash = (letter: string): string => letter.repeat(43);
  const id = (letter: string): string => `b${letter.repeat(32)}`;
  const ORDER_ID = `o${'7'.repeat(32)}`;
  const HOME = hash('q');
  const COLUMNS = ['id', 'email', 'lang', 'orderId', 'householdId', 'gift', 'sealedCode', 'confirmTokenHash', 'confirmedAt', 'mailedAt', 'mailTries', 'lostTokenHash', 'lostLinkAt'] as const;
  type Row = Partial<Record<(typeof COLUMNS)[number], unknown>>;
  const at = new Date('2026-12-08T10:00:00.000Z');

  async function refusal(sql: string, values: unknown[] = []): Promise<{ code?: string; constraint?: string }> {
    try {
      await raw.query(sql, values);
    } catch (error) {
      const { code, constraint } = error as { code?: string; constraint?: string };
      return { code, constraint };
    }
    return {};
  }

  /** Inserts a row: an order's by default, with the given columns changed. */
  function insert(row: Row): Promise<{ code?: string; constraint?: string }> {
    const full: Row = { email: 'buyer@example.com', lang: 'en', orderId: ORDER_ID, householdId: null, gift: false, mailTries: 0, ...row };
    const names = COLUMNS.filter((name) => name in full);
    const sql = `INSERT INTO "BuyerMail" (${names.map((name) => `"${name}"`).join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})`;
    return refusal(sql, names.map((name) => full[name]));
  }

  const REMINDER = 'INSERT INTO "BuyerReminder" ("owner", "recipientHash", "endsAt", "stage") VALUES ($1, $2, $3, $4)';

  beforeAll(async () => {
    await client.webOrder.create({ data: { id: ORDER_ID, kind: 'one', codeHash: hash('7') } });
    await client.household.create({ data: { id: HOME, authHash: hash('a') } });
  });

  afterEach(async () => {
    await raw.query('DELETE FROM "BuyerMail"');
    await raw.query('DELETE FROM "BuyerReminder"');
  });

  // Web test files share one database, and others wipe `Household` (memory: iptv-web-backend-gotchas).
  afterAll(async () => {
    await raw.query('DELETE FROM "BuyerMail"');
    await raw.query('DELETE FROM "WebOrder" WHERE "id" = ANY($1)', [[ORDER_ID, `o${'9'.repeat(32)}`]]);
    await raw.query('DELETE FROM "Household" WHERE "id" = $1', [HOME]);
  });

  it('keep an order’s address with its sealed code, and a household’s with its confirmation', async () => {
    expect(await insert({ id: id('a'), gift: true, sealedCode: 'sealed', mailedAt: at, mailTries: 2, lostTokenHash: hash('l'), lostLinkAt: at })).toStrictEqual({});
    expect(await insert({ id: id('b'), orderId: null, householdId: HOME, confirmTokenHash: hash('c'), confirmedAt: at })).toStrictEqual({});
    const order = await client.buyerMail.findUniqueOrThrow({ where: { orderId: ORDER_ID } });
    expect(order).toMatchObject({ id: id('a'), email: 'buyer@example.com', householdId: null, gift: true, confirmTokenHash: null, confirmedAt: null });
    expect(order.createdAt).toBeInstanceOf(Date);
    // Prisma's defaults: not a gift, no tries.
    const made = await client.buyerMail.create({ data: { id: id('c'), email: 'other@example.com', lang: 'ar', householdId: HOME } });
    expect(made).toMatchObject({ gift: false, mailTries: 0, sealedCode: null, mailedAt: null });
  });

  it('refuse a row with no owner or with two', async () => {
    expect(await insert({ id: id('a'), orderId: null })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_one_owner' });
    expect(await insert({ id: id('a'), householdId: HOME })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_one_owner' });
    expect(await insert({ id: id('a'), orderId: `o${'8'.repeat(32)}` })).toStrictEqual({ code: '23503', constraint: 'BuyerMail_orderId_fkey' });
    expect(await insert({ id: id('a'), orderId: null, householdId: hash('z') })).toStrictEqual({ code: '23503', constraint: 'BuyerMail_householdId_fkey' });
  });

  it('keep an address trimmed and lower-cased, in one of the four languages', async () => {
    expect(await insert({ id: id('a'), email: 'Buyer@Example.com' })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_email_lower' });
    expect(await insert({ id: id('a'), email: 'buyer@example.com ' })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_email_lower' });
    expect(await insert({ id: id('a'), lang: 'de' })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_lang' });
    expect(await insert({ id: id('a'), mailTries: -1 })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_mailTries' });
    for (const lang of ['ar', 'fr', 'es']) {
      expect(await insert({ id: id('a'), lang }), lang).toStrictEqual({});
      await raw.query('DELETE FROM "BuyerMail"');
    }
  });

  it('give a household’s row none of an order’s fields, and an order’s row no confirmation', async () => {
    const home = { orderId: null, householdId: HOME };
    for (const [field, value] of [['gift', true], ['sealedCode', 'sealed'], ['mailedAt', at], ['mailTries', 1], ['lostTokenHash', hash('l')], ['lostLinkAt', at]] as const) {
      expect(await insert({ id: id('a'), ...home, [field]: value }), field).toStrictEqual({ code: '23514', constraint: 'BuyerMail_order_fields' });
    }
    expect(await insert({ id: id('a'), confirmTokenHash: hash('c') })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_household_fields' });
    expect(await insert({ id: id('a'), confirmedAt: at })).toStrictEqual({ code: '23514', constraint: 'BuyerMail_household_fields' });
  });

  it('keep one row per order, one per household and address, and each token’s hash once', async () => {
    expect(await insert({ id: id('a') })).toStrictEqual({});
    expect(await insert({ id: id('b'), email: 'other@example.com' })).toStrictEqual({ code: '23505', constraint: 'BuyerMail_orderId_key' });
    expect(await insert({ id: id('c'), orderId: null, householdId: HOME, confirmTokenHash: hash('c') })).toStrictEqual({});
    expect(await insert({ id: id('d'), orderId: null, householdId: HOME, confirmTokenHash: hash('d') })).toStrictEqual({ code: '23505', constraint: 'BuyerMail_householdId_email_key' });
    expect(await insert({ id: id('d'), orderId: null, householdId: HOME, email: 'other@example.com', confirmTokenHash: hash('c') })).toStrictEqual({
      code: '23505',
      constraint: 'BuyerMail_confirmTokenHash_key',
    });
    await raw.query('DELETE FROM "BuyerMail"');
    expect(await insert({ id: id('a'), lostTokenHash: hash('l') })).toStrictEqual({});
    await client.webOrder.create({ data: { id: `o${'9'.repeat(32)}`, kind: 'home', codeHash: hash('9') } });
    expect(await insert({ id: id('b'), orderId: `o${'9'.repeat(32)}`, lostTokenHash: hash('l') })).toStrictEqual({ code: '23505', constraint: 'BuyerMail_lostTokenHash_key' });
    // The order's sweep (30 days unpaid) takes its address along.
    expect(await insert({ id: id('b'), orderId: `o${'9'.repeat(32)}` })).toStrictEqual({});
    await raw.query('DELETE FROM "WebOrder" WHERE "id" = $1', [`o${'9'.repeat(32)}`]);
    expect((await client.buyerMail.findMany({ select: { id: true } })).map((row) => row.id)).toStrictEqual([id('a')]);
  });

  it('refuse to delete a household a buyer’s address stands on', async () => {
    expect(await insert({ id: id('a'), orderId: null, householdId: HOME })).toStrictEqual({});
    expect(await refusal('DELETE FROM "Household" WHERE "id" = $1', [HOME])).toStrictEqual({ code: '23503', constraint: 'BuyerMail_householdId_fkey' });
  });

  it('claim a reminder once per owner, address, end and stage, at 30 or 7 days', async () => {
    // A string, as the column keeps UTC with no zone: `pg` would write a Date in the machine's zone.
    const end = '2027-12-08 10:00:00';
    expect(await refusal(REMINDER, [HOME, hash('r'), end, 30])).toStrictEqual({});
    expect(await refusal(REMINDER, [HOME, hash('r'), end, 30])).toStrictEqual({ code: '23505', constraint: 'BuyerReminder_pkey' });
    expect(await refusal(REMINDER, [HOME, hash('r'), end, 7])).toStrictEqual({});
    // Another address, another end (a renewal), another owner: each its own claim.
    expect(await refusal(REMINDER, [HOME, hash('s'), end, 30])).toStrictEqual({});
    expect(await refusal(REMINDER, [HOME, hash('r'), '2027-12-08 10:00:00.001', 30])).toStrictEqual({});
    expect(await refusal(REMINDER, [hash('t'), hash('r'), end, 30])).toStrictEqual({});
    for (const stage of [0, 1, 14, 31]) {
      expect(await refusal(REMINDER, [HOME, hash('r'), end, stage]), String(stage)).toStrictEqual({ code: '23514', constraint: 'BuyerReminder_stage' });
    }
    const claim = await client.buyerReminder.findUniqueOrThrow({
      where: { owner_recipientHash_endsAt_stage: { owner: HOME, recipientHash: hash('r'), endsAt: new Date('2027-12-08T10:00:00.000Z'), stage: 7 } },
    });
    expect(claim.sentAt).toBeInstanceOf(Date);
  });
});

describe('the Prisma client', () => {
  const later = new Date('2026-11-16T22:00:00.000Z');

  it('keeps a pairing session, and one code hash once', async () => {
    const session = { id: 'sid-1', codeHash: 'a'.repeat(64), tvPk: 'tv-public-key', pollTokenHash: 'b'.repeat(64), expiresAt: later };
    await client.pairSession.create({ data: session });
    const read = await client.pairSession.findUniqueOrThrow({ where: { codeHash: session.codeHash } });
    expect(read).toMatchObject({ ...session, payload: null, status: null });
    expect(read.createdAt).toBeInstanceOf(Date);
    await expect(client.pairSession.create({ data: { ...session, id: 'sid-2' } })).rejects.toMatchObject({ code: 'P2002' });
    await client.pairSession.update({ where: { id: 'sid-1' }, data: { payload: { phonePk: 'p', nonce: 'n', ct: 'c' }, status: 'ok' } });
    expect((await client.pairSession.findUniqueOrThrow({ where: { id: 'sid-1' } })).payload).toStrictEqual({ phonePk: 'p', nonce: 'n', ct: 'c' });
  });

  it('keeps a backup’s metadata, and moves updatedAt on each write', async () => {
    const first = await client.backup.create({ data: { lookupId: 'lookup-1', writeTokenHash: 'c'.repeat(64), size: 1234 } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await client.backup.update({ where: { lookupId: 'lookup-1' }, data: { size: 2345 } });
    expect(second.size).toBe(2345);
    expect(second.createdAt).toStrictEqual(first.createdAt);
    expect(second.updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
  });

  it('numbers telemetry events, with their data as JSON', async () => {
    const event = { installId: 'install-1', kind: 'app_start', platform: 'webos', appVersion: '0.0.0', at: later };
    const a = await client.telemetryEvent.create({ data: { ...event, data: { tier: 'high', coldStartMs: 2100 } } });
    const b = await client.telemetryEvent.create({ data: { ...event, data: {} } });
    expect(typeof a.id).toBe('bigint');
    expect(b.id).toBe(a.id + 1n);
    expect(a.data).toStrictEqual({ tier: 'high', coldStartMs: 2100 });
    expect(a.receivedAt).toBeInstanceOf(Date);
  });

  it('keeps a diagnostics report under one support code', async () => {
    const report = { code: 'K7Q2XD', platform: 'tizen', appVersion: '0.0.0', report: { engine: 'avplay' } };
    await client.diagReport.create({ data: report });
    await expect(client.diagReport.create({ data: { ...report, platform: 'webos' } })).rejects.toMatchObject({ code: 'P2002' });
    expect(await client.diagReport.findUniqueOrThrow({ where: { code: 'K7Q2XD' } })).toMatchObject(report);
  });
});

describe('GET /v1/health (the services are the memory fakes here)', () => {
  const saved = process.env.DATABASE_URL;

  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    vi.restoreAllMocks();
  });

  async function get(): Promise<{ status: number; cache: string | null; body: unknown }> {
    // A fresh route module each time: one reuses its answers for 10 s (the database's since step 98d1).
    vi.resetModules();
    const fresh = await import('../src/app/v1/health/route');
    const response = await fresh.GET();
    return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() };
  }

  it('answers 200 with the database up', async () => {
    process.env.DATABASE_URL = url;
    expect(await get()).toStrictEqual({ status: 200, cache: 'no-store', body: { ok: true, db: 'up', blobs: 'up', limiter: 'up' } });
  });

  it('answers 503 within its time when nothing listens at DATABASE_URL', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const closed = new URL(url);
    closed.port = '1';
    process.env.DATABASE_URL = closed.toString();
    const started = Date.now();
    expect(await get()).toStrictEqual({ status: 503, cache: 'no-store', body: { ok: false, db: 'down', blobs: 'up', limiter: 'up' } });
    expect(Date.now() - started).toBeLessThan(5000);
    // Back up once the URL is right again: the client follows DATABASE_URL.
    process.env.DATABASE_URL = url;
    expect((await get()).status).toBe(200);
  });

  it('answers 503 without a DATABASE_URL', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    expect(await get()).toStrictEqual({ status: 503, cache: 'no-store', body: { ok: false, db: 'down', blobs: 'up', limiter: 'up' } });
    expect(errors).toHaveBeenCalledWith('health: the database is down (Error)');
  });

  it('asks the process’s services: down, each named in the log, when they refuse (Vercel without their env)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.env.DATABASE_URL = url;
    const env = process.env as Record<string, string | undefined>;
    const vercel = env.VERCEL;
    // A fresh route module: the one above has reused its services' answer (10 s).
    vi.resetModules();
    resetServices();
    env.VERCEL = '1';
    try {
      const fresh = await import('../src/app/v1/health/route');
      const response = await fresh.GET();
      expect({ status: response.status, body: await response.json() }).toStrictEqual({ status: 503, body: { ok: false, db: 'up', blobs: 'down', limiter: 'down' } });
      expect(errors.mock.calls.map((call) => String(call[0]))).toStrictEqual(['health: the blob store is down (Error)', 'health: the rate limiter is down (Error)']);
    } finally {
      if (vercel === undefined) delete env.VERCEL;
      else env.VERCEL = vercel;
      resetServices();
    }
  });
});
