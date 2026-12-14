import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { prisma, RUNTIME_ROLE, TEST_DATABASE, withDatabase } from './admin-db';

/**
 * The admin database against a real Postgres (RELAY step 94a2; docs/design/admin-panel.md
 * "Architecture" and "Audit"): the migrations, the tables, the panel's runtime role, and the audit
 * log that no one can change. The global setup has just migrated a fresh `lablo_admin_test`
 * (global-setup.admin.ts); this file connects as its owner.
 */

const url = inject('adminDatabaseUrl');
let raw: pg.Client;

beforeAll(async () => {
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
  // A row to try to change: the row triggers fire only on a row.
  await raw.query(`INSERT INTO "AdminAudit" ("action", "outcome", "reason") VALUES ('test.seed', 'ok', 'kept')`);
});

afterAll(async () => {
  await raw.end();
});

interface Refusal {
  code: string;
  message: string;
}

/**
 * Runs `sql` in a transaction that is then rolled back, as the panel's runtime role or as the owner:
 * the refusal (SQLSTATE and message), or null when it worked.
 */
async function run(sql: string, as: 'runtime' | 'owner'): Promise<Refusal | null> {
  await raw.query('BEGIN');
  try {
    if (as === 'runtime') await raw.query(`SET LOCAL ROLE ${RUNTIME_ROLE}`);
    await raw.query(sql);
    return null;
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    return { code: code ?? 'no SQLSTATE', message: message ?? '' };
  } finally {
    await raw.query('ROLLBACK');
  }
}

const code = async (sql: string, as: 'runtime' | 'owner'): Promise<string | null> => (await run(sql, as))?.code ?? null;

describe('the admin migrations', () => {
  it('ran on the test database', () => {
    expect(new URL(url).pathname).toBe(`/${TEST_DATABASE}`);
    expect(TEST_DATABASE).toMatch(/^lablo_admin_test/);
  });

  it('are all applied, and build exactly what schema.prisma says (no drift)', () => {
    const status = prisma(['migrate', 'status'], url);
    expect(status.output).toContain('Database schema is up to date!');
    expect(status.status).toBe(0);
    const diff = prisma(['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'], url);
    expect(diff.output).toContain('No difference detected');
    expect(diff.status).toBe(0);
  });

  it('make the panel’s thirteen tables, plus Prisma’s own', async () => {
    const { rows } = await raw.query<{ name: string }>("SELECT t.table_name AS name FROM information_schema.tables AS t WHERE t.table_schema = 'public'");
    expect(rows.map((row) => row.name).sort()).toStrictEqual([
      'AdminAudit',
      'AdminChallenge',
      'AdminFailure',
      'AdminLock',
      'AdminPasskey',
      'AdminRecovery',
      'AdminSession',
      'AdminSetting',
      'AdminSetup',
      'AdminTotp',
      'ConfigDraft',
      'StoreSubmission',
      'WatchClosed',
      '_prisma_migrations',
    ]);
  });

  it('keep the runtime role, not make it again, when a second database on the same server migrates', async () => {
    // The global setup made the role already: a plain CREATE ROLE would fail this database's migration.
    const second = `${TEST_DATABASE}_again`;
    await raw.query(`DROP DATABASE IF EXISTS ${second} WITH (FORCE)`);
    await raw.query(`CREATE DATABASE ${second}`);
    try {
      const deploy = prisma(['migrate', 'deploy'], withDatabase(url, second));
      expect(deploy.output).toContain('20261211140000_admin_tables');
      expect(deploy.output).toContain('20261212200000_watch_closed');
      expect(deploy.output).toContain('20261218100000_config_draft');
      expect(deploy.status).toBe(0);
    } finally {
      await raw.query(`DROP DATABASE IF EXISTS ${second} WITH (FORCE)`);
    }
  });
});

describe('the panel’s runtime role, lablo_admin_app', () => {
  it('has no login and no power, belongs to no role, and owns nothing', async () => {
    const { rows } = await raw.query(
      'SELECT r.rolcanlogin AS login, r.rolsuper AS super, r.rolcreaterole AS createrole, r.rolcreatedb AS createdb, r.rolbypassrls AS bypassrls, r.rolreplication AS replication FROM pg_roles AS r WHERE r.rolname = $1',
      [RUNTIME_ROLE],
    );
    expect(rows).toStrictEqual([{ login: false, super: false, createrole: false, createdb: false, bypassrls: false, replication: false }]);
    const member = await raw.query<{ n: number }>('SELECT count(*)::int AS n FROM pg_auth_members AS m WHERE m.member = $1::regrole', [RUNTIME_ROLE]);
    expect(member.rows[0]?.n).toBe(0);
    const owned = await raw.query<{ n: number }>(
      'SELECT (SELECT count(*) FROM pg_class AS c WHERE c.relowner = $1::regrole)::int + (SELECT count(*) FROM pg_proc AS p WHERE p.proowner = $1::regrole)::int + (SELECT count(*) FROM pg_namespace AS n WHERE n.nspowner = $1::regrole)::int AS n',
      [RUNTIME_ROLE],
    );
    expect(owned.rows[0]?.n).toBe(0);
    // Nor can it make anything to own.
    expect(await code('CREATE TABLE "Mine" ("x" integer)', 'runtime')).toBe('42501');
  });

  it('holds exactly the grants each table needs, and the two sequences', async () => {
    const { rows } = await raw.query<{ name: string; privilege: string }>(
      'SELECT g.table_name AS name, g.privilege_type AS privilege FROM information_schema.role_table_grants AS g WHERE g.grantee = $1',
      [RUNTIME_ROLE],
    );
    const held: Record<string, string[]> = {};
    for (const row of rows) (held[row.name] ??= []).push(row.privilege);
    for (const list of Object.values(held)) list.sort();
    const all = ['DELETE', 'INSERT', 'SELECT', 'UPDATE'];
    expect(held).toStrictEqual({
      AdminAudit: ['INSERT', 'SELECT'],
      AdminChallenge: ['DELETE', 'INSERT', 'SELECT'],
      AdminFailure: ['DELETE', 'INSERT', 'SELECT'],
      AdminLock: ['INSERT', 'SELECT', 'UPDATE'],
      AdminPasskey: all,
      AdminRecovery: all,
      AdminSession: all,
      // The reports' time zone and week start (step 94h5b): read, added and changed, never deleted.
      AdminSetting: ['INSERT', 'SELECT', 'UPDATE'],
      AdminSetup: ['DELETE', 'SELECT'],
      AdminTotp: all,
      // The control room's drafts (step 94g2): read, saved and discarded.
      ConfigDraft: all,
      // The release tracker's store statuses (step 94h2): read, added and moved on, never deleted.
      StoreSubmission: ['INSERT', 'SELECT', 'UPDATE'],
      // The watch's closed flags (step 94c5): read, added and moved on, never deleted.
      WatchClosed: ['INSERT', 'SELECT', 'UPDATE'],
    });
    const sequences = await raw.query<{ name: string; usage: boolean; update: boolean }>(
      "SELECT c.relname AS name, has_sequence_privilege($1, c.oid, 'USAGE') AS usage, has_sequence_privilege($1, c.oid, 'UPDATE') AS update FROM pg_class AS c WHERE c.relkind = 'S' ORDER BY c.relname",
      [RUNTIME_ROLE],
    );
    expect(sequences.rows).toStrictEqual([
      { name: 'AdminAudit_id_seq', usage: true, update: false },
      { name: 'AdminFailure_id_seq', usage: true, update: false },
    ]);
  });

  it('reads and deletes the setup token, but never writes one (only `pnpm admin:setup`, as the owner)', async () => {
    const insert = `INSERT INTO "AdminSetup" ("tokenHash", "expiresAt") VALUES ('a-hash', now() + interval '1 hour')`;
    expect(await code(insert, 'runtime')).toBe('42501');
    expect(await code(insert, 'owner')).toBeNull();
    expect(await code('DELETE FROM "AdminSetup"', 'runtime')).toBeNull();
  });
});

describe('the audit log, AdminAudit', () => {
  it('takes new rows from the panel and lets it read them', async () => {
    expect(await code(`INSERT INTO "AdminAudit" ("action", "outcome") VALUES ('login', 'ok')`, 'runtime')).toBeNull();
    expect(await code('SELECT * FROM "AdminAudit"', 'runtime')).toBeNull();
  });

  it('refuses the panel every change: update, delete, truncate, disabling or dropping the trigger', async () => {
    const refused = {
      update: await code(`UPDATE "AdminAudit" SET "reason" = 'rewritten'`, 'runtime'),
      delete: await code('DELETE FROM "AdminAudit"', 'runtime'),
      truncate: await code('TRUNCATE "AdminAudit"', 'runtime'),
      disable: await code('ALTER TABLE "AdminAudit" DISABLE TRIGGER "AdminAudit_no_change"', 'runtime'),
      disableAll: await code('ALTER TABLE "AdminAudit" DISABLE TRIGGER ALL', 'runtime'),
      drop: await code('DROP TRIGGER "AdminAudit_no_change" ON "AdminAudit"', 'runtime'),
      dropTable: await code('DROP TABLE "AdminAudit"', 'runtime'),
    };
    expect(refused).toStrictEqual({ update: '42501', delete: '42501', truncate: '42501', disable: '42501', disableAll: '42501', drop: '42501', dropTable: '42501' });
  });

  it('refuses even the owner an update, a delete or a truncate (the trigger)', async () => {
    for (const sql of [`UPDATE "AdminAudit" SET "reason" = 'rewritten'`, 'DELETE FROM "AdminAudit"', 'TRUNCATE "AdminAudit"']) {
      const refusal = await run(sql, 'owner');
      expect(refusal, sql).toMatchObject({ code: 'P0001' });
      expect(refusal?.message, sql).toMatch(/^AdminAudit is append-only: (UPDATE|DELETE|TRUNCATE) refused$/);
    }
    const { rows } = await raw.query<{ reason: string }>(`SELECT "reason" FROM "AdminAudit" WHERE "action" = 'test.seed'`);
    expect(rows).toStrictEqual([{ reason: 'kept' }]);
  });
});
