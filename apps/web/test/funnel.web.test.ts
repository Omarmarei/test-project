import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

/**
 * The setup funnel's saved query (RELAY step 63b): `apps/web/sql/funnel.sql`, which the web
 * runbook quotes, against a real Postgres. The installs whose `install` came in the last 30 days,
 * and how many of them reached each step: distinct install IDs, so a step sent twice (a post cut
 * off mid-way) counts once.
 */
const url = inject('databaseUrl');
let raw: pg.Client;

const ROOT = path.resolve(import.meta.dirname, '../../..');
const FUNNEL_SQL = readFileSync(path.join(ROOT, 'apps/web/sql/funnel.sql'), 'utf8');
const DAY = 86_400_000;

/** A row as a TV's post leaves it, received `daysAgo` days ago by the server's clock. */
async function row(installId: string, kind: string, data: Record<string, unknown>, daysAgo: number): Promise<void> {
  const receivedAt = new Date(Date.now() - daysAgo * DAY);
  await raw.query('INSERT INTO "TelemetryEvent" ("installId", kind, platform, "appVersion", data, at, "receivedAt") VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    installId,
    kind,
    'webos',
    '1.1.0',
    JSON.stringify(data),
    receivedAt,
    receivedAt,
  ]);
}

const step = (installId: string, name: string, daysAgo: number): Promise<void> => row(installId, 'funnel', { step: name }, daysAgo);

beforeAll(async () => {
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await raw.end();
});

beforeEach(async () => {
  await raw.query('DELETE FROM "TelemetryEvent"');
});

describe('the funnel query (apps/web/sql/funnel.sql)', () => {
  it("counts the last 30 days' installs at each step, in the funnel's order, each install once", async () => {
    // A: every step, its first play sent twice.
    await step('A', 'install', 20);
    await step('A', 'first_source', 20);
    await step('A', 'first_play', 19);
    await step('A', 'first_play', 19);
    await step('A', 'return_d7', 12);
    await row('A', 'app_start', { tier: 'full', coldStartMs: 900, catalog: '1k+' }, 12);
    // B: a source, no play yet.
    await step('B', 'install', 3);
    await step('B', 'first_source', 3);
    // C: the install only.
    await step('C', 'install', 1);
    // D: installed 40 days ago, back since: outside the cohort.
    await step('D', 'install', 40);
    await step('D', 'first_source', 40);
    await step('D', 'return_d7', 25);
    // E: steps with no install row (a TV whose install was sent before the window, or sampled): outside.
    await step('E', 'first_play', 2);
    // The licence's steps (step 72c): B's trial began, C's too and it locked.
    await step('C', 'locked', 0);
    await step('B', 'trial_start', 3);
    await step('C', 'trial_start', 1);
    const { rows } = await raw.query<{ step: string; installs: number }>(FUNNEL_SQL);
    expect(rows).toEqual([
      { step: 'install', installs: 3 },
      { step: 'first_source', installs: 2 },
      { step: 'first_play', installs: 1 },
      { step: 'return_d7', installs: 1 },
      { step: 'trial_start', installs: 2 },
      { step: 'locked', installs: 1 },
    ]);
  });

  it("puts a step the list doesn't know last (step 74's), and answers no rows without installs", async () => {
    expect((await raw.query(FUNNEL_SQL)).rows).toEqual([]);
    await step('A', 'purchased', 2);
    await step('A', 'install', 2);
    expect((await raw.query<{ step: string; installs: number }>(FUNNEL_SQL)).rows).toEqual([
      { step: 'install', installs: 1 },
      { step: 'purchased', installs: 1 },
    ]);
  });

  it('is the query the web runbook quotes, word for word', () => {
    const runbook = readFileSync(path.join(ROOT, 'docs/runbooks/web.md'), 'utf8');
    expect(runbook).toContain(FUNNEL_SQL.trim());
  });
});
