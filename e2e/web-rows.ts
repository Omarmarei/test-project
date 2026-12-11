import { createRequire } from 'node:module';
import path from 'node:path';
import { expect } from '@playwright/test';
import { E2E_DATABASE, WEB, serverUrl, withDatabase } from '../apps/web/test/web-db';

/**
 * What the web app keeps, read straight from `lablo_e2e` (`pnpm e2e:web`'s database) for the "no
 * plaintext" specs: step 31e's pairing (e2e/no-plaintext.spec.ts) and step 78i's phone remote
 * (e2e/relay-no-plaintext.spec.ts).
 */

export interface PgClient {
  connect(): Promise<void>;
  query<R>(text: string, values: unknown[]): Promise<{ rows: R[] }>;
  end(): Promise<void>;
}
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as { Client: new (config: { connectionString: string }) => PgClient };

export async function withClient<T>(run: (client: PgClient) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Every row of every table in `lablo_e2e`'s public schema, one `<table> <row as JSON>` line each. */
export async function everyRow(): Promise<string> {
  return withClient(async (client) => {
    // Not Prisma's `_prisma_migrations`: migration names are code, not data, and
    // `20261211130000_lablo_admin_role` holds the mock's user name, `lablo` (step 95c).
    const tables = await client.query<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY 1", []);
    expect(tables.rows.map((t) => t.name)).toContain('PairSession');
    const lines: string[] = [];
    for (const { name } of tables.rows) {
      const rows = await client.query<{ row: string }>(`SELECT row_to_json(t)::text AS "row" FROM "${name}" t`, []);
      for (const { row } of rows.rows) lines.push(`${name} ${row}`);
    }
    return lines.join('\n');
  });
}
