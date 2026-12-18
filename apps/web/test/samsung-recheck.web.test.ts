import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { SamsungRecheck, SamsungRecheckDeps } from '../src/server/samsung-recheck';
import { cancelledText, recheckSamsung, SAMSUNG_CANCELLED, SAMSUNG_RECHECK_MS } from '../src/server/samsung-recheck';
import { storeRefHash } from '../src/server/stores/products';
import { SamsungDpiClient } from '../src/server/stores/samsung-dpi';

/**
 * The daily job's re-read of Samsung's invoices (RELAY steps 94f6c and 98c3) against a real Postgres, with
 * Samsung faked at its exact address: every other request is refused and counted. The seeds sit
 * in March 2032, far from the other files' clocks.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const DAY = 86_400_000;
const NOW = Date.UTC(2032, 2, 10, 6, 0);
const LIST = 'https://checkoutapi.samsungcheckout.com/openapi/invoice/list';
const SETUP = { key: 'made-up-dpi-key-94f6c', appId: '3201911019876', zone: 'PRD' } as const;
const b64 = (): string => randomBytes(32).toString('base64url');

/** What Samsung's lists hold: by household, its invoices (id and whether cancelled). */
let lists: Map<string, { id: string; cancelled: boolean }[]>;
/** The lists asked for (household and country), in order. */
let asked: string[];
/** Requests to anywhere but the list's address. */
let others: string[];
let failWith: number | null;
/** Runs as Samsung answers, before the re-read writes anything. */
let meanwhile: (() => Promise<unknown>) | null;
/** What each run told of the licences it ended. */
let told: number[];

const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) !== LIST) {
    others.push(String(input));
    throw new Error('not Samsung’s list');
  }
  const body = JSON.parse(String(init?.body)) as { CustomID: string; CountryCode: string; PageNumber: number };
  asked.push(`${body.CustomID} ${body.CountryCode}`);
  await meanwhile?.();
  if (failWith !== null) return new Response('{}', { status: failWith });
  const invoices = (lists.get(body.CustomID) ?? []).map(({ id, cancelled }) => ({ InvoiceID: id, ItemID: 'LABLO_ONE', CancelStatus: cancelled, AppliedStatus: true, Price: 12.99, OrderCurrencyID: 'USD' }));
  return new Response(JSON.stringify({ CPStatus: '100000', CPResult: 'EOF', TotalCount: invoices.length, InvoiceDetails: invoices }), { status: 200 });
}) as typeof fetch;

const samsung = new SamsungDpiClient(SETUP, { fetch: send });
const noSamsung = (): never => {
  throw new Error('Samsung asked with nothing to read');
};

/** The households, TVs and licences the seeds made, for the clean-up. */
let made: { households: string[]; tvs: string[]; refs: string[] };

async function household(): Promise<string> {
  const id = b64();
  made.households.push(id);
  await raw.query('INSERT INTO "Household" ("id", "authHash") VALUES ($1, $2)', [id, b64()]);
  return id;
}

async function tv(storeCountry: string | null): Promise<string> {
  const id = b64();
  made.tvs.push(id);
  await raw.query('INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "storeCountry") VALUES ($1, $2, $3, $4)', [id, b64(), 'tizen', storeCountry]);
  return id;
}

/** A Samsung licence of `householdId` bought `ago` before NOW by `tvIdHash`, for the invoice `invoice`. */
async function licence(householdId: string, tvIdHash: string, invoice: string, ago = DAY, extra: { store?: string; refundedAt?: Date; country?: string } = {}): Promise<void> {
  const receiptHash = storeRefHash(invoice);
  made.refs.push(receiptHash);
  await raw.query('INSERT INTO "Licence" ("householdId", "kind", "store", "receiptHash", "coveredTvIdHash", "createdAt", "refundedAt", "country") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [
    householdId,
    'one',
    extra.store ?? 'samsung',
    receiptHash,
    tvIdHash,
    // UTC text: node-pg would write a Date in the PC's zone, which a `timestamp` column keeps as is.
    new Date(NOW - ago).toISOString(),
    extra.refundedAt?.toISOString() ?? null,
    extra.country ?? null,
  ]);
}

const deps = (changes: Partial<SamsungRecheckDeps> = {}): SamsungRecheckDeps => ({ db: client, samsung: () => samsung, now: NOW, max: 200, stop: () => false, ended: async (count) => void told.push(count), ...changes });
const result = (changes: Partial<SamsungRecheck> = {}): SamsungRecheck => ({ read: 0, cancelled: 0, missing: 0, left: 0, ...changes });
const issues = async (): Promise<unknown[]> =>
  client.paymentIssue.findMany({ where: { refHash: { in: made.refs } }, select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true, at: true }, orderBy: { refHash: 'asc' } });

/** When each licence made here was refunded (null: it counts), by its invoice. */
const refunded = async (...invoices: string[]): Promise<(Date | null)[]> => {
  const rows = await client.licence.findMany({ where: { receiptHash: { in: invoices.map(storeRefHash) } }, orderBy: { id: 'asc' }, select: { receiptHash: true, refundedAt: true } });
  return invoices.map((invoice) => rows.find((row) => row.receiptHash === storeRefHash(invoice))!.refundedAt);
};

async function cleanUp(): Promise<void> {
  await raw.query('DELETE FROM "PaymentIssue" WHERE "refHash" = ANY($1)', [made.refs]);
  await raw.query('DELETE FROM "Licence" WHERE "receiptHash" = ANY($1)', [made.refs]);
  await raw.query('DELETE FROM "Household" WHERE "id" = ANY($1)', [made.households]);
  await raw.query('DELETE FROM "Trial" WHERE "tvIdHash" = ANY($1)', [made.tvs]);
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
  // Licences other files left from February 2032 on would be read too (web files run one at a time).
  await raw.query(`DELETE FROM "Licence" WHERE "createdAt" >= '2032-01-01'`);
});

afterAll(async () => {
  await cleanUp();
  await raw.end();
  await client.$disconnect();
});

beforeEach(async () => {
  if (made !== undefined) await cleanUp();
  made = { households: [], tvs: [], refs: [] };
  lists = new Map();
  asked = [];
  others = [];
  failWith = null;
  meanwhile = null;
  told = [];
});

describe('the re-read of Samsung’s invoices (step 94f6c)', () => {
  it('ends the licence of a cancelled invoice, keeps it as a samsung_cancelled issue, and reads it no more (step 98c3)', async () => {
    const home = await household();
    const set = await tv('AE');
    await licence(home, set, 'INV-C1');
    await licence(home, set, 'INV-K1');
    // Another store's reference of the same text is another payment.
    await licence(home, set, 'INV-C1', DAY, { store: 'paymentwall' });
    lists.set(home, [
      { id: 'INV-K1', cancelled: false },
      { id: 'INV-C1', cancelled: true },
      { id: 'INV-OTHER', cancelled: true },
    ]);
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 2, cancelled: 1 }));
    // One list for both licences of the household, in its TV's store country.
    expect(asked).toStrictEqual([`${home} AE`]);
    expect(await issues()).toStrictEqual([{ kind: SAMSUNG_CANCELLED, store: 'samsung', refHash: storeRefHash('INV-C1'), householdId: home, tvIdHash: set, at: new Date(NOW) }]);
    expect(SAMSUNG_CANCELLED).toBe('samsung_cancelled');
    expect(await refunded('INV-C1', 'INV-K1')).toStrictEqual([new Date(NOW), null]);
    expect(await client.licence.count({ where: { householdId: home, store: 'paymentwall', refundedAt: null } })).toBe(1);
    // The next run reads only the licence that still counts; the ended one keeps its day and its one issue.
    expect(await recheckSamsung(deps({ now: NOW + DAY }))).toStrictEqual(result({ read: 1 }));
    expect(await issues()).toHaveLength(1);
    expect(await refunded('INV-C1', 'INV-K1')).toStrictEqual([new Date(NOW), null]);
    expect(told).toStrictEqual([1]);
    expect(others).toStrictEqual([]);
  });

  it('never ends again a licence given back after a cancellation (step 98c3)', async () => {
    const home = await household();
    await licence(home, await tv('AE'), 'INV-BACK');
    lists.set(home, [{ id: 'INV-BACK', cancelled: true }]);
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 1, cancelled: 1 }));
    // The runbook's SQL (web.md, "Samsung's cancellations").
    const back = await raw.query(
      `UPDATE "Licence" AS l SET "refundedAt" = NULL
       FROM "PaymentIssue" AS i
       WHERE i."kind" = 'samsung_cancelled' AND i."store" = 'samsung' AND i."at" >= $1
         AND l."store" = 'samsung' AND l."receiptHash" = i."refHash" AND l."refundedAt" = i."at"`,
      [new Date(NOW).toISOString()],
    );
    expect(back.rowCount).toBe(1);
    expect(await recheckSamsung(deps({ samsung: noSamsung, now: NOW + DAY }))).toStrictEqual(result());
    expect(await refunded('INV-BACK')).toStrictEqual([null]);
  });

  it('leaves a licence refunded on the desk while its list was read as the desk left it (step 98c3)', async () => {
    const home = await household();
    await licence(home, await tv('AE'), 'INV-DESK');
    lists.set(home, [{ id: 'INV-DESK', cancelled: true }]);
    meanwhile = () => client.licence.updateMany({ where: { receiptHash: storeRefHash('INV-DESK') }, data: { refundedAt: new Date(NOW - 5000) } });
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 1 }));
    expect(await refunded('INV-DESK')).toStrictEqual([new Date(NOW - 5000)]);
    expect(await issues()).toStrictEqual([]);
  });

  it('reads only the unrefunded Samsung licences of the last 120 days, one whose payment was first refused included', async () => {
    expect(SAMSUNG_RECHECK_MS).toBe(120 * DAY);
    const home = await household();
    const set = await tv('SA');
    await licence(home, set, 'INV-120D', SAMSUNG_RECHECK_MS);
    await licence(home, set, 'INV-121D', SAMSUNG_RECHECK_MS + 1);
    await licence(home, set, 'INV-REFUNDED', DAY, { refundedAt: new Date(NOW - 1000) });
    await licence(home, set, 'INV-PW', DAY, { store: 'paymentwall' });
    // Paid while the TV was blocked (an issue), then unblocked and applied by its restore (step 98c3).
    await licence(home, set, 'INV-BLOCKED');
    await client.paymentIssue.create({ data: { kind: 'blocked', store: 'samsung', refHash: storeRefHash('INV-BLOCKED'), householdId: b64(), tvIdHash: b64(), at: new Date(NOW - DAY) } });
    lists.set(
      home,
      ['INV-120D', 'INV-121D', 'INV-REFUNDED', 'INV-PW', 'INV-BLOCKED'].map((id) => ({ id, cancelled: true })),
    );
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 2, cancelled: 2 }));
    expect(told).toStrictEqual([2]);
    expect(await refunded('INV-120D', 'INV-121D', 'INV-REFUNDED', 'INV-PW', 'INV-BLOCKED')).toStrictEqual([new Date(NOW), null, new Date(NOW - 1000), null, new Date(NOW)]);
    const kept = ['INV-120D', 'INV-BLOCKED'].map((invoice) => ({ kind: SAMSUNG_CANCELLED, store: 'samsung', refHash: storeRefHash(invoice), householdId: home, tvIdHash: set, at: new Date(NOW) }));
    const now = (await issues()) as { kind: string }[];
    expect(now.filter((row) => row.kind === SAMSUNG_CANCELLED)).toStrictEqual(kept.sort((a, b) => (a.refHash < b.refHash ? -1 : 1)));
    // The first refusal stays beside it, as it was.
    expect(now.filter((row) => row.kind !== SAMSUNG_CANCELLED)).toMatchObject([{ kind: 'blocked', refHash: storeRefHash('INV-BLOCKED'), at: new Date(NOW - DAY) }]);
  });

  it('asks for the list of the store country a licence was bought in, whatever its TV said since (step 98c2)', async () => {
    const home = await household();
    await licence(home, await tv('KW'), 'INV-S1', DAY, { country: 'SA' });
    await licence(home, await tv(null), 'INV-S2', DAY, { country: 'SA' });
    lists.set(home, [
      { id: 'INV-S1', cancelled: true },
      { id: 'INV-S2', cancelled: false },
    ]);
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 2, cancelled: 1 }));
    expect(asked).toStrictEqual([`${home} SA`]);
  });

  it('finds a licence that moved to another household in the list of the one that bought it', async () => {
    const [old, now, stranger] = [await household(), await household(), await household()];
    const set = await tv('AE');
    await raw.query('UPDATE "Household" SET "movedTo" = $1 WHERE "id" = $2', [now, old]);
    await licence(now, set, 'INV-MOVED');
    await licence(now, set, 'INV-HERE');
    lists.set(now, [{ id: 'INV-HERE', cancelled: false }]);
    lists.set(old, [{ id: 'INV-MOVED', cancelled: true }]);
    lists.set(stranger, []);
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 2, cancelled: 1 }));
    expect(asked).toStrictEqual([`${now} AE`, `${old} AE`]);
    expect(await refunded('INV-MOVED', 'INV-HERE')).toStrictEqual([new Date(NOW), null]);
    // With every invoice in its own list, the old one isn't asked for.
    asked = [];
    expect(await recheckSamsung(deps())).toStrictEqual(result({ read: 1 }));
    expect(asked).toStrictEqual([`${now} AE`]);
  });

  it('counts as missing a licence with no store country of its own whose TV never said its store country, or whose invoice its list lacks; with nothing to read it asks Samsung nothing', async () => {
    const home = await household();
    await licence(home, await tv(null), 'INV-NO-COUNTRY');
    expect(await recheckSamsung(deps({ samsung: noSamsung }))).toStrictEqual(result({ missing: 1 }));
    expect(await recheckSamsung(deps({ samsung: noSamsung, now: NOW + 400 * DAY }))).toStrictEqual(result());
    const other = await household();
    await licence(other, await tv('US'), 'INV-GONE');
    lists.set(other, [{ id: 'INV-ELSE', cancelled: true }]);
    expect(await recheckSamsung(deps())).toStrictEqual(result({ missing: 2 }));
    expect(asked).toStrictEqual([`${other} US`]);
    expect(await issues()).toStrictEqual([]);
  });

  it('reads at most `max` licences a run, in an order that changes each day', async () => {
    const homes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const home = await household();
      homes.push(home);
      await licence(home, await tv('KW'), `INV-M${i}`);
      lists.set(home, [{ id: `INV-M${i}`, cancelled: false }]);
    }
    expect(await recheckSamsung(deps({ max: 2 }))).toStrictEqual(result({ read: 2 }));
    expect(asked).toHaveLength(2);
    // The same day reads the same two; over the next days each household is read.
    const first = [...asked].sort();
    asked = [];
    await recheckSamsung(deps({ max: 2 }));
    expect([...asked].sort()).toStrictEqual(first);
    const read = new Set<string>();
    for (let day = 1; day <= 12; day++) {
      asked = [];
      expect(await recheckSamsung(deps({ max: 2, now: NOW + day * 3_600_000 * 24 }))).toStrictEqual(result({ read: 2 }));
      for (const list of asked) read.add(list);
    }
    expect([...read].sort()).toStrictEqual(homes.map((home) => `${home} KW`).sort());
  });

  it('reads no list once out of time, counting its licences as left, and a failure ends the re-read', async () => {
    const homes: string[] = [];
    for (let i = 0; i < 2; i++) {
      const home = await household();
      homes.push(home);
      const set = await tv('QA');
      await licence(home, set, `INV-T${i}a`);
      await licence(home, set, `INV-T${i}b`);
      lists.set(home, [
        { id: `INV-T${i}a`, cancelled: true },
        { id: `INV-T${i}b`, cancelled: false },
      ]);
    }
    expect(await recheckSamsung(deps({ stop: () => asked.length >= 1 }))).toStrictEqual(result({ read: 2, cancelled: 1, left: 2 }));
    expect(asked).toHaveLength(1);
    expect(await recheckSamsung(deps({ stop: () => true }))).toStrictEqual(result({ left: 3 }));
    expect(told).toStrictEqual([1]);
    failWith = 500;
    await expect(recheckSamsung(deps())).rejects.toMatchObject({ code: 'SAMSUNG_HTTP_500' });
    expect(await issues()).toHaveLength(1);
    expect(told).toStrictEqual([1]);
    // Samsung fails at the second list: the licence the first one ended stays so, and is told.
    const third = await household();
    await licence(third, await tv('QA'), 'INV-T2a');
    lists.set(third, [{ id: 'INV-T2a', cancelled: true }]);
    for (const home of homes) lists.set(home, lists.get(home)!.map((invoice) => ({ ...invoice, cancelled: true })));
    asked = [];
    failWith = null;
    meanwhile = async () => {
      if (asked.length === 2) failWith = 500;
    };
    await expect(recheckSamsung(deps())).rejects.toMatchObject({ code: 'SAMSUNG_HTTP_500' });
    expect(asked).toHaveLength(2);
    expect(told).toHaveLength(2);
    expect(await issues()).toHaveLength(1 + told[1]!);
    expect(others).toStrictEqual([]);
  });

  it('pushes kinds and counts only', () => {
    expect(cancelledText(1)).toBe('Lablo: 1 sale refunded at Samsung. Its licence has ended.');
    expect(cancelledText(3)).toBe('Lablo: 3 sales refunded at Samsung. Their licences have ended.');
  });
});
