import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as stopRouteModule from '../src/app/v1/buyer/stop/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import type { BuyerMailDeps } from '../src/server/buyer-mail';
import { BUYER_MAIL_LIMITS, buyerMailRoute, buyerStopToken, buyerStopTokenId, forgetBuyerEmail, postBuyerStop } from '../src/server/buyer-mail';
import { createDb } from '../src/server/db';
import { MemoryMailSender, resetMailSetup } from '../src/server/mail';
import { keyedHash, recipientHash, signedId, SUBSCRIBER_STOP } from '../src/server/mail-token';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';

/**
 * A buyer's stop link against a real Postgres (decision 16, RELAY step 87a2): the press deletes
 * every `BuyerMail` row with the link's address (each purchase's, a household's) and the reminders
 * claimed for it, whatever the body (RFC 8058's one-click); 404 for a link that isn't signed or
 * whose row is gone; the limit per caller; 503 on Vercel until step 34.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const SECRET = 'm'.repeat(32);
const OTHER_SECRET = 'n'.repeat(32);
const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
let clock: number;
let limiter: MemoryRateLimiter;

const BUYER = 'buyer@example.com';
const OTHER = 'other@example.com';
/** Row ids: `b` and 32 hex. */
const row = (pair: string): string => `b${pair.repeat(16)}`;
/** This file's orders: `o` and 32 hex. */
const order = (pair: string): string => `o${pair.repeat(16)}`;
const ORDERS = ['a1', 'a2', 'a3'].map(order);
const HOME = 'stop-test-home'.padEnd(43, 'h');
const TV = 'stop-test-tv'.padEnd(43, 't');
const ENDS = new Date(T0 + 40 * 86_400_000);

function deps(changes: Partial<BuyerMailDeps> = {}): BuyerMailDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), mail: { sender: new MemoryMailSender(), secret: SECRET, origin: null }, ...changes };
}

function request(path: string, body: string, options: { readonly ip?: string; readonly type?: string } = {}): Request {
  const headers = { 'x-forwarded-for': options.ip ?? '203.0.113.7', 'content-type': options.type ?? 'application/x-www-form-urlencoded' };
  return new Request(`http://localhost:3100${path}`, { method: 'POST', headers, body });
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly cors: string | null;
  readonly cache: string | null;
  readonly retryAfter: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return { status: r.status, body: await r.json(), cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control'), retryAfter: r.headers.get('retry-after') };
}

const SAME_ORIGIN = { cors: null, cache: 'no-store', retryAfter: null };
const STOPPED = { status: 200, body: { status: 'stopped' }, ...SAME_ORIGIN };
const NOT_FOUND = { status: 404, body: { error: 'not_found' }, ...SAME_ORIGIN };

/** A press of the stop page's button, or a mail app's one-click POST (its body, as RFC 8058 writes it). */
const stop = (token: string, d: BuyerMailDeps = deps(), options: { readonly ip?: string; readonly body?: string; readonly type?: string } = {}): Promise<Answer> =>
  answer(postBuyerStop(d, request(`/v1/buyer/stop?t=${encodeURIComponent(token)}`, options.body ?? 'List-Unsubscribe=One-Click', options)));

async function mailRows(): Promise<string[]> {
  return (await client.buyerMail.findMany({ orderBy: { id: 'asc' }, select: { id: true } })).map((each) => each.id);
}

async function claims(): Promise<string[]> {
  const found = await client.buyerReminder.findMany({ orderBy: [{ owner: 'asc' }, { stage: 'asc' }] });
  return found.map((each) => `${each.owner === HOME ? 'home' : 'tv'} ${each.recipientHash === recipientHash(BUYER, SECRET) ? 'buyer' : 'other'} ${each.stage}`);
}

/** Each table's rows of this file go; other files' rows are never touched. */
async function clean(): Promise<void> {
  await raw.query('DELETE FROM "BuyerMail"');
  await raw.query('DELETE FROM "BuyerReminder"');
  await raw.query('DELETE FROM "WebOrder" WHERE "id" = ANY($1)', [ORDERS]);
  await raw.query('DELETE FROM "Household" WHERE "id" = $1', [HOME]);
}

/**
 * The buyer's two orders (one a gift) and its household's row, another address's order and its
 * row in the same household, and reminders claimed for each address.
 */
async function seed(): Promise<void> {
  await client.webOrder.createMany({ data: ORDERS.map((id, i) => ({ id, kind: i === 0 ? 'one' : 'home', codeHash: `stop-test-code-${i}`.padEnd(43, 'c') })) });
  await client.household.create({ data: { id: HOME, authHash: 'a'.repeat(43) } });
  await client.buyerMail.createMany({
    data: [
      { id: row('a1'), email: BUYER, lang: 'en', orderId: ORDERS[0], sealedCode: 'sealed' },
      { id: row('a2'), email: BUYER, lang: 'ar', orderId: ORDERS[1], gift: true },
      { id: row('a3'), email: BUYER, lang: 'fr', householdId: HOME, confirmedAt: new Date(T0) },
      { id: row('b1'), email: OTHER, lang: 'en', orderId: ORDERS[2] },
      { id: row('b2'), email: OTHER, lang: 'es', householdId: HOME, confirmTokenHash: 'c'.repeat(43) },
    ],
  });
  await client.buyerReminder.createMany({
    data: [
      { owner: HOME, recipientHash: recipientHash(BUYER, SECRET), endsAt: ENDS, stage: 30 },
      { owner: TV, recipientHash: recipientHash(BUYER, SECRET), endsAt: ENDS, stage: 7 },
      { owner: HOME, recipientHash: recipientHash(OTHER, SECRET), endsAt: ENDS, stage: 30 },
    ],
  });
}

const ALL_ROWS = [row('a1'), row('a2'), row('a3'), row('b1'), row('b2')];
const ALL_CLAIMS = ['home buyer 30', 'home other 30', 'tv buyer 7'];

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await clean();
  await client.$disconnect();
  await raw.end();
});

beforeEach(async () => {
  await clean();
  await seed();
  clock = T0;
  limiter = new MemoryRateLimiter({ now: () => clock });
});

describe('the stop token', () => {
  it('signs a buyer row’s id, and reads it back only under the same secret', () => {
    const token = buyerStopToken(row('a1'), SECRET);
    expect(token).toBe(`${row('a1')}.${keyedHash('buyer-stop', row('a1'), SECRET)}`);
    expect(buyerStopTokenId(token, SECRET)).toBe(row('a1'));
    expect(buyerStopTokenId(token, OTHER_SECRET)).toBeNull();
    expect(() => buyerStopToken(`s${'a1'.repeat(16)}`, SECRET)).toThrow(RangeError);
  });
});

describe('POST /v1/buyer/stop', () => {
  it('deletes every row with the link’s address, each purchase’s and the household’s, and the reminders claimed for it', async () => {
    expect(await stop(buyerStopToken(row('a1'), SECRET))).toStrictEqual(STOPPED);
    expect(await mailRows()).toStrictEqual([row('b1'), row('b2')]);
    expect(await claims()).toStrictEqual(['home other 30']);
    // The orders and the household stay: only the address goes.
    expect((await client.webOrder.findMany({ where: { id: { in: ORDERS } } })).map((each) => each.id).sort()).toStrictEqual([...ORDERS].sort());
    expect(await client.household.count({ where: { id: HOME } })).toBe(1);
  });

  it('takes any of the address’s rows: a household’s link stops its purchases’ mails too', async () => {
    expect(await stop(buyerStopToken(row('b2'), SECRET))).toStrictEqual(STOPPED);
    expect(await mailRows()).toStrictEqual([row('a1'), row('a2'), row('a3')]);
    expect(await claims()).toStrictEqual(['home buyer 30', 'tv buyer 7']);
  });

  it('answers 404 once the address is gone, and for a row that was never made: its address can’t be known', async () => {
    const token = buyerStopToken(row('a2'), SECRET);
    expect(await stop(token)).toStrictEqual(STOPPED);
    expect(await stop(token)).toStrictEqual(NOT_FOUND);
    expect(await stop(buyerStopToken(row('a1'), SECRET))).toStrictEqual(NOT_FOUND);
    expect(await stop(buyerStopToken(row('c1'), SECRET))).toStrictEqual(NOT_FOUND);
    expect(await mailRows()).toStrictEqual([row('b1'), row('b2')]);
    expect(await claims()).toStrictEqual(['home other 30']);
  });

  it('ignores the body: a mail app’s one-click form, JSON naming another address, or nothing', async () => {
    expect(await stop(buyerStopToken(row('a1'), SECRET), deps(), { body: JSON.stringify({ email: OTHER, t: buyerStopToken(row('b1'), SECRET) }), type: 'application/json' })).toStrictEqual(STOPPED);
    expect(await mailRows()).toStrictEqual([row('b1'), row('b2')]);
    expect(await stop(buyerStopToken(row('b1'), SECRET), deps(), { body: '' })).toStrictEqual(STOPPED);
    expect(await mailRows()).toStrictEqual([]);
  });

  it('answers 404 and deletes nothing for a token that isn’t a buyer’s signed one', async () => {
    const subscriber = `s${'a1'.repeat(16)}`;
    const bad = [
      '',
      'x',
      row('a1'),
      buyerStopToken(row('a1'), OTHER_SECRET),
      `${row('a1')}.${keyedHash('subscriber-stop', row('a1'), SECRET)}`,
      signedId(SUBSCRIBER_STOP, subscriber, SECRET),
      // The buyer label with a subscriber's id: the shape refuses it.
      `${subscriber}.${keyedHash('buyer-stop', subscriber, SECRET)}`,
      `${buyerStopToken(row('a1'), SECRET)}x`,
    ];
    for (const token of bad) expect(await stop(token), token).toStrictEqual(NOT_FOUND);
    expect(await mailRows()).toStrictEqual(ALL_ROWS);
    expect(await claims()).toStrictEqual(ALL_CLAIMS);
  });

  it('takes the first of two tokens, as the page does', async () => {
    const path = `/v1/buyer/stop?t=${encodeURIComponent(buyerStopToken(row('b1'), SECRET))}&t=${encodeURIComponent(buyerStopToken(row('a1'), SECRET))}`;
    expect(await answer(postBuyerStop(deps(), request(path, '')))).toStrictEqual(STOPPED);
    expect(await mailRows()).toStrictEqual([row('a1'), row('a2'), row('a3')]);
  });

  it('limits presses per caller address: 429 with when to come back, and nothing deleted', async () => {
    const { limit, windowMs } = BUYER_MAIL_LIMITS.stop.rule;
    expect(BUYER_MAIL_LIMITS.stop).toStrictEqual({ scope: 'buyer-stop', rule: { limit: 30, windowMs: 3_600_000 } });
    for (let i = 0; i < limit; i++) expect((await stop('x')).status).toBe(404);
    const limited = await stop(buyerStopToken(row('a1'), SECRET));
    expect([limited.status, limited.body, limited.retryAfter]).toStrictEqual([429, { error: 'rate_limited' }, String(windowMs / 1000)]);
    expect(await mailRows()).toStrictEqual(ALL_ROWS);
    // Another caller still gets through.
    expect(await stop(buyerStopToken(row('a1'), SECRET), deps(), { ip: '203.0.113.8' })).toStrictEqual(STOPPED);
  });
});

describe('forgetBuyerEmail', () => {
  it('deletes an address’s rows and claims and says how many rows went; 0 for an address with none', async () => {
    expect(await forgetBuyerEmail(client, OTHER, SECRET)).toBe(2);
    expect(await mailRows()).toStrictEqual([row('a1'), row('a2'), row('a3')]);
    expect(await claims()).toStrictEqual(['home buyer 30', 'tv buyer 7']);
    expect(await forgetBuyerEmail(client, 'nobody@example.com', SECRET)).toBe(0);
    // Claims go by the address keyed with the secret: under another secret, none match.
    expect(await forgetBuyerEmail(client, BUYER, OTHER_SECRET)).toBe(3);
    expect(await claims()).toStrictEqual(['home buyer 30', 'tv buyer 7']);
  });
});

describe('the route', () => {
  const saved = { db: process.env.DATABASE_URL, vercel: process.env.VERCEL, secret: process.env.LABLO_MAIL_SECRET };
  const restore = (name: string, value: string | undefined): void => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    process.env.LABLO_MAIL_SECRET = SECRET;
    delete process.env.VERCEL;
    resetServices();
    resetMailSetup();
  });

  afterEach(() => {
    restore('DATABASE_URL', saved.db);
    restore('VERCEL', saved.vercel);
    restore('LABLO_MAIL_SECRET', saved.secret);
    resetServices();
    resetMailSetup();
    vi.restoreAllMocks();
  });

  it('stops through the process’s own setup, signed with LABLO_MAIL_SECRET', async () => {
    const path = `/v1/buyer/stop?t=${encodeURIComponent(buyerStopToken(row('a3'), SECRET))}`;
    expect(await answer(stopRouteModule.POST(request(path, 'List-Unsubscribe=One-Click')))).toStrictEqual(STOPPED);
    expect(await mailRows()).toStrictEqual([row('b1'), row('b2')]);
  });

  it('answers 503 on Vercel until step 34 adds a provider, naming no address or token in the log', async () => {
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    process.env.VERCEL = '1';
    const got = await answer(stopRouteModule.POST(request(`/v1/buyer/stop?t=${encodeURIComponent(buyerStopToken(row('a1'), SECRET))}`, '')));
    expect([got.status, got.body, got.cache]).toStrictEqual([503, { error: 'unavailable' }, 'no-store']);
    expect(logged).toStrictEqual(['buyer mail: stop failed (Error)']);
    expect(await mailRows()).toStrictEqual(ALL_ROWS);
  });

  it('answers 503 when the database fails, and logs only the error’s kind', async () => {
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    const failing = (): PrismaClient => {
      throw Object.assign(new Error(`${BUYER} lookup failed`), { code: 'P1001' });
    };
    const token = buyerStopToken(row('a1'), SECRET);
    const got = await answer(buyerMailRoute('stop', (d) => postBuyerStop(d, request(`/v1/buyer/stop?t=${token}`, '')), () => deps({ db: failing })));
    expect([got.status, got.body]).toStrictEqual([503, { error: 'unavailable' }]);
    expect(logged).toStrictEqual(['buyer mail: stop failed (P1001)']);
  });
});
