import type { AdminSealSecret } from '@lablo/crypto';
import type { MainDb } from '@lablo/web/admin';
import { createMainDb, voucherHash } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { GET as cardsRoute } from '../src/app/batch/[id]/cards/route';
import { GET as csvRoute } from '../src/app/batch/[id]/csv/route';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { REVIEWER_KIT } from '../src/server/desk-writes';
import type * as RevealModule from '../src/server/reveal';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { asRole, RUNTIME_ROLE } from './admin-db';
import { DEV_PAIR, devOpened, PROD_PAIR, sealSecret } from './seal-keys';

/**
 * Voucher batches in the panel (RELAY step 94d2) through the actions and the one wrapper, against
 * both real databases (as desk-mail.admin.test.ts): the main one as `lablo_admin`, inside migration
 * `20261213120000_voucher_batches`'s grants. Off Vercel with a local database, the site seals with
 * the dev key; the panel's `ADMIN_SEAL_KEYS` is each test's `live.keys`.
 */

const request = vi.hoisted(() => ({ origin: null as string | null, cookies: new Map<string, string>() }));
const live = vi.hoisted(() => ({ deps: null as unknown, main: null as unknown, keys: [] as readonly AdminSealSecret[] }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(request.origin === null ? {} : { origin: request.origin })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = request.cookies.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: () => undefined,
    }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`);
  },
}));
vi.mock('../src/server/live', () => ({ panelDeps: () => live.deps }));
vi.mock('../src/server/desk', async (importOriginal) => ({ ...(await importOriginal<typeof DeskModule>()), panelMainDb: () => live.main }));
vi.mock('../src/server/reveal', async (importOriginal) => ({ ...(await importOriginal<typeof RevealModule>()), panelSealKeys: () => live.keys }));

const adminUrl = inject('adminDatabaseUrl');
const mainUrl = inject('mainDatabaseUrl');
let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
/** The main database as its owner (seeds, and the changes made behind a preview's back). */
let owner: MainDb;
/** The main database as the panel's role. */
let panel: MainDb;
let mark = 0n;
let cookie = '';

const START = Date.UTC(2026, 11, 13, 9, 0, 0);
let clock = START;
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const REASON = 'Codes for the launch';
const NAME = 'Batch test 94d2';
const FORM = { kind: 'home', count: '3', uses: '2', name: NAME, purpose: 'Launch', notes: '', redeemBy: '2026-12-31' };

beforeAll(async () => {
  adminOwner = new pg.Client({ connectionString: adminUrl });
  await adminOwner.connect();
  pool = new pg.Pool({ connectionString: adminUrl, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  deps = { db, totpKey: new Uint8Array(32), site: SITE, alert: () => Promise.resolve(), now: () => clock };
  owner = createMainDb(mainUrl);
  panel = createMainDb(asRole(mainUrl));
});

afterAll(async () => {
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await panel.$disconnect();
});

/** This file's batches gone (the other desk files keep theirs in the same database). */
async function wipe(): Promise<void> {
  const batches = await owner.voucherBatch.findMany({ where: { name: { startsWith: 'Batch test' } }, select: { id: true } });
  const ids = batches.map((batch) => batch.id);
  await owner.voucher.deleteMany({ where: { batchId: { in: ids } } });
  await owner.voucherBatch.deleteMany({ where: { id: { in: ids } } });
}

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = panel;
  live.keys = [sealSecret(DEV_PAIR)];
  request.origin = SITE.origin;
  vi.stubEnv('VERCEL', '');
  // A local database: the site's seal takes the dev key (apps/web's `sealsAsProduction`).
  vi.stubEnv('DATABASE_URL', mainUrl);
  await adminOwner.query('DELETE FROM "AdminSession"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await wipe();
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

interface AuditRow {
  action: string;
  outcome: string;
  reason: string | null;
  target: string | null;
  before: unknown;
  after: unknown;
  sessionHash: string | null;
}
async function auditRows(): Promise<AuditRow[]> {
  const { rows } = await adminOwner.query<AuditRow>('SELECT "action", "outcome", "reason", "target", "before", "after", "sessionHash" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "AdminAudit"."id"', [
    mark.toString(),
  ]);
  return rows;
}

/** A batch made through the actions; its id and codes. */
async function made(form: Readonly<Record<string, string>> = FORM): Promise<{ batchId: string; codes: readonly string[] }> {
  const answer = await actions.batchMakeAction({ target: form, counts: { codes: Number(form.count) }, reason: REASON });
  if (!('ok' in answer) || !answer.ok || answer.batchId === undefined || answer.codes === undefined) throw new Error(`no batch: ${JSON.stringify(answer)}`);
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
  return { batchId: answer.batchId, codes: answer.codes };
}

describe('make a batch (step 94d2)', () => {
  it('previews its count, then makes, seals and numbers its codes as lablo_admin; the codes only in the answer, the audit by the batch’s id', async () => {
    expect(await actions.batchMakePreviewAction({ target: FORM })).toStrictEqual({ ok: true, counts: { codes: 3 }, alone: [] });
    const answer = await actions.batchMakeAction({ target: FORM, counts: { codes: 3 }, reason: REASON });
    expect(answer).toMatchObject({ ok: true, counts: { codes: 3 }, alone: [], batchId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    if (!('ok' in answer) || !answer.ok || answer.codes === undefined) throw new Error('no codes');
    const batchId = answer.batchId!;
    expect(answer.codes).toHaveLength(3);
    const redeemBy = new Date('2027-01-01T12:00:00.000Z');
    expect(await owner.voucherBatch.findUniqueOrThrow({ where: { id: batchId } })).toMatchObject({ kind: 'home', count: 3, maxUses: 2, name: NAME, purpose: 'Launch', notes: null, redeemBy, createdAt: new Date(START), closedAt: null });
    const rows = await owner.voucher.findMany({ where: { batchId }, orderBy: { index: 'asc' } });
    expect(rows.map((row) => [row.index, row.codeHash, row.kind, row.maxUses, row.uses, row.redeemBy])).toStrictEqual(answer.codes.map((code, i) => [i + 1, voucherHash(code), 'home', 2, 0, redeemBy]));
    expect(rows.map((row) => devOpened(row.sealedCode))).toStrictEqual(answer.codes);
    const audit = await auditRows();
    expect(audit.map((row) => `${row.action} ${row.outcome} ${row.target}`)).toStrictEqual([`batch.make start batch ${batchId}`, `batch.make ok batch ${batchId}`]);
    expect(audit[1]).toMatchObject({ reason: REASON, sessionHash: secretHash(cookie), after: { counts: { codes: 3 } } });
    const text = JSON.stringify(audit);
    for (const code of answer.codes) expect(text).not.toContain(code);
  });

  it('makes nothing when the count sent back differs from the form’s, and audits the refusal', async () => {
    expect(await actions.batchMakeAction({ target: FORM, counts: { codes: 2 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await owner.voucherBatch.count({ where: { name: NAME } })).toBe(0);
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome}`)).toStrictEqual(['batch.make start', 'batch.make refused']);
  });

  it('refuses a form out of range, and a redeem-by day that has ended', async () => {
    for (const change of [{ count: '501' }, { count: '0' }, { count: '1.5' }, { uses: '1001' }, { kind: 'gift' }, { name: ' ' }, { name: 'n'.repeat(101) }, { notes: 'n'.repeat(1001) }, { redeemBy: '2026-02-30' }, { count: 3 }]) {
      expect(await actions.batchMakePreviewAction({ target: { ...FORM, ...change } }), JSON.stringify(change)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.batchMakePreviewAction({ target: { ...FORM, count: '500', notes: 'n'.repeat(1000) } })).toMatchObject({ ok: true, counts: { codes: 500 } });
    // A day ends at noon UTC the next day (anywhere on earth): 12 December's end is 3 hours after START.
    expect(await actions.batchMakePreviewAction({ target: { ...FORM, redeemBy: '2026-12-11' } })).toStrictEqual({ ok: false, reason: 'past-date' });
    expect(await actions.batchMakeAction({ target: { ...FORM, redeemBy: '2026-12-11' }, counts: { codes: 3 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'past-date' });
    expect(await actions.batchMakePreviewAction({ target: { ...FORM, redeemBy: '2026-12-12' } })).toMatchObject({ ok: true });
    expect(await actions.batchMakePreviewAction({ target: { ...FORM, redeemBy: '' } })).toMatchObject({ ok: true });
    expect(await owner.voucherBatch.count({ where: { name: NAME } })).toBe(0);
  });
});

describe('close a batch (step 94d2)', () => {
  it('closes the batch and its codes with uses left as lablo_admin, then says it is closed already', async () => {
    const { batchId, codes } = await made();
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[0]!) }, data: { uses: 2 } });
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[1]!) }, data: { uses: 1 } });
    expect(await actions.batchClosePreviewAction({ target: { batchId } })).toStrictEqual({ ok: true, counts: { batches: 1, vouchers: 2 }, alone: [] });
    clock += 60_000;
    expect(await actions.batchCloseAction({ target: { batchId }, counts: { batches: 1, vouchers: 2 }, reason: REASON })).toStrictEqual({ ok: true, counts: { batches: 1, vouchers: 2 }, alone: [] });
    expect((await owner.voucher.findMany({ where: { batchId }, orderBy: { index: 'asc' }, select: { uses: true, closedAt: true } })).map((row) => [row.uses, row.closedAt])).toStrictEqual([
      [2, null],
      [2, new Date(clock)],
      [2, new Date(clock)],
    ]);
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome} ${row.target}`)).toStrictEqual([`batch.close start batch ${batchId}`, `batch.close ok batch ${batchId}`]);
    expect(await actions.batchClosePreviewAction({ target: { batchId } })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await actions.batchClosePreviewAction({ target: { batchId: 'n'.repeat(22) } })).toStrictEqual({ ok: false, reason: 'not-found' });
  });

  it('closes one code of a batch with the desk’s voucher close, its closedAt set', async () => {
    const { codes } = await made();
    const target = { by: 'voucher', codeHash: voucherHash(codes[2]!) };
    expect(await actions.voucherCloseAction({ target, counts: { vouchers: 1, licences: 0, buyerRows: 0 }, reason: REASON })).toMatchObject({ ok: true });
    expect(await owner.voucher.findUnique({ where: { codeHash: voucherHash(codes[2]!) }, select: { uses: true, closedAt: true } })).toStrictEqual({ uses: 2, closedAt: new Date(START) });
  });
});

describe('reveal a code (step 94d2)', () => {
  it('shows the code with a step-up, audited by the batch and its number, never the code', async () => {
    const { batchId, codes } = await made();
    expect(await actions.voucherRevealAction({ batchId, index: 2 })).toStrictEqual({ ok: true, code: codes[1] });
    const audit = await auditRows();
    expect(audit.map((row) => `${row.action} ${row.outcome} ${row.target}`)).toStrictEqual([`voucher.reveal start batch ${batchId} code 2`, `voucher.reveal ok batch ${batchId} code 2`]);
    expect(audit[1]?.sessionHash).toBe(secretHash(cookie));
    expect(JSON.stringify(audit)).not.toContain(codes[1]!);
  });

  it('without a step-up from the last 5 minutes is refused, with a refused audit row and no code', async () => {
    const { batchId } = await made();
    clock += STEP_UP_MS;
    expect(await actions.voucherRevealAction({ batchId, index: 1 })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome} ${row.reason}`)).toStrictEqual(['voucher.reveal refused stepup']);
  });

  it('says why a code can’t be shown: no keys set, its key gone, made before sealing, a seal that opens to another code', async () => {
    const { batchId, codes } = await made();
    live.keys = [];
    expect(await actions.voucherRevealAction({ batchId, index: 1 })).toStrictEqual({ ok: false, reason: 'no-keys' });
    expect(await auditRows()).toStrictEqual([]);
    live.keys = [sealSecret(PROD_PAIR)];
    expect(await actions.voucherRevealAction({ batchId, index: 1 })).toStrictEqual({ ok: false, reason: 'key-gone' });
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome}`)).toStrictEqual(['voucher.reveal start', 'voucher.reveal failed']);
    live.keys = [sealSecret(DEV_PAIR)];
    // Code 1's seal moved onto code 3: it opens, to code 1, which isn't code 3's.
    const first = await owner.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(codes[0]!) }, select: { sealedCode: true, sealKeyId: true } });
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[2]!) }, data: first });
    expect(await actions.voucherRevealAction({ batchId, index: 3 })).toStrictEqual({ ok: false, reason: 'corrupt' });
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[2]!) }, data: { sealedCode: null, sealKeyId: null } });
    expect(await actions.voucherRevealAction({ batchId, index: 3 })).toStrictEqual({ ok: false, reason: 'not-sealed' });
    expect(await actions.voucherRevealAction({ batchId, index: 4 })).toStrictEqual({ ok: false, reason: 'not-found' });
    for (const input of [{ batchId, index: 0 }, { batchId, index: '1' }, { batchId: 'x', index: 1 }, null]) expect(await actions.voucherRevealAction(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
  });
});

/** A GET of a batch's export route as the browser sends it: the session cookie and the proxy's nonce. */
function exportRequest(batchId: string, what: 'csv' | 'cards', query = ''): Request {
  return new Request(`${SITE.origin}/batch/${batchId}/${what}${query}`, { headers: { cookie: `${SESSION_COOKIE}=${cookie}`, 'x-nonce': 'TESTNONCE' } });
}

const grouped = (code: string): string => `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;

describe('a batch’s CSV and cards (step 94d3)', () => {
  it('downloads every code as a CSV with a step-up, never cached, audited once with the count and no code', async () => {
    const { batchId, codes } = await made();
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[1]!) }, data: { uses: 2, lastUsedAt: new Date(START) } });
    const response = await csvRoute(exportRequest(batchId, 'csv'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe(`attachment; filename="lablo-batch-${batchId}.csv"`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.text()).split('\r\n')).toStrictEqual([
      'index,code,kind,uses,max_uses,redeem_by,state,unreadable',
      `1,${grouped(codes[0]!)},home,0,2,2026-12-31,open,`,
      `2,${grouped(codes[1]!)},home,2,2,2026-12-31,used-up,`,
      `3,${grouped(codes[2]!)},home,0,2,2026-12-31,open,`,
      '',
    ]);
    const audit = await auditRows();
    expect(audit.map((row) => `${row.action} ${row.outcome} ${row.target}`)).toStrictEqual([`batch.csv start batch ${batchId}`, `batch.csv ok batch ${batchId}`]);
    expect(audit[1]?.after).toStrictEqual({ codes: 3, unreadable: 0 });
    expect(audit[1]?.sessionHash).toBe(secretHash(cookie));
    for (const code of codes) expect(JSON.stringify(audit)).not.toContain(code);
  });

  it('refuses either export without a fresh step-up (403) or a session (401), audited, with no code', async () => {
    const { batchId, codes } = await made();
    clock += STEP_UP_MS;
    for (const [route, what] of [[csvRoute, 'csv'], [cardsRoute, 'cards']] as const) {
      const response = await route(exportRequest(batchId, what));
      expect(response.status).toBe(403);
      const body = await response.text();
      expect(JSON.parse(body)).toStrictEqual({ ok: false, refused: 'stepup' });
      for (const code of codes) expect(body).not.toContain(code);
    }
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome} ${row.reason}`)).toStrictEqual(['batch.csv refused stepup', 'batch.cards refused stepup']);
    cookie = 'not-a-session';
    expect((await csvRoute(exportRequest(batchId, 'csv'))).status).toBe(401);
  });

  it('prints cards for the codes that still redeem, in English and in Arabic right to left, each export audited with its count', async () => {
    const { batchId, codes } = await made();
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[0]!) }, data: { uses: 2, closedAt: new Date(START) } });
    const en = await cardsRoute(exportRequest(batchId, 'cards'));
    expect(en.status).toBe(200);
    expect(en.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(en.headers.get('cache-control')).toBe('no-store');
    const page = await en.text();
    expect(page).toContain('<html lang="en" dir="ltr">');
    expect(page).toContain('<style nonce="TESTNONCE">');
    expect(page.match(/data-testid="card-code">([^<]+)</g)).toStrictEqual([`data-testid="card-code">${grouped(codes[1]!)}<`, `data-testid="card-code">${grouped(codes[2]!)}<`]);
    expect(page).toContain('Lablo Home: the full app on up to 5 TVs');
    expect(page).toContain('Use it by <span dir="ltr">2026-12-31</span>.');
    const ar = await (await cardsRoute(exportRequest(batchId, 'cards', '?lang=ar'))).text();
    expect(ar).toContain('<html lang="ar" dir="rtl">');
    expect(ar).toContain('Lablo Home: التطبيق كاملًا على ما يصل إلى 5 أجهزة تلفاز');
    expect(ar).toContain(`<p class="code" dir="ltr" data-testid="card-code">${grouped(codes[2]!)}</p>`);
    expect(ar).not.toContain(grouped(codes[0]!));
    const audit = await auditRows();
    expect(audit.map((row) => `${row.action} ${row.outcome}`)).toStrictEqual(['batch.cards start', 'batch.cards ok', 'batch.cards start', 'batch.cards ok']);
    expect(audit[1]?.after).toStrictEqual({ codes: 2, unreadable: 0 });
  });

  it('says why not: no keys set (409, no audit), no such batch (404); a code whose key is gone or made before sealing has no code in the CSV', async () => {
    const { batchId, codes } = await made();
    live.keys = [];
    const none = await csvRoute(exportRequest(batchId, 'csv'));
    expect(none.status).toBe(409);
    expect(await none.text()).toContain('ADMIN_SEAL_KEYS');
    expect(await auditRows()).toStrictEqual([]);
    live.keys = [sealSecret(DEV_PAIR)];
    expect((await csvRoute(exportRequest('n'.repeat(22), 'csv'))).status).toBe(404);
    expect((await cardsRoute(exportRequest('..', 'cards'))).status).toBe(404);
    // Code 1's seal moved onto code 2: it opens, to code 1, so code 2's line has no code.
    const first = await owner.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(codes[0]!) }, select: { sealedCode: true, sealKeyId: true } });
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[1]!) }, data: first });
    expect((await (await csvRoute(exportRequest(batchId, 'csv'))).text()).split('\r\n').slice(1, 3)).toStrictEqual([`1,${grouped(codes[0]!)},home,0,2,2026-12-31,open,`, '2,,home,0,2,2026-12-31,open,corrupt']);
    await owner.voucher.update({ where: { codeHash: voucherHash(codes[2]!) }, data: { sealedCode: null, sealKeyId: null } });
    live.keys = [sealSecret(PROD_PAIR)];
    const lines = (await (await csvRoute(exportRequest(batchId, 'csv'))).text()).split('\r\n');
    expect(lines.slice(1, 4)).toStrictEqual(['1,,home,0,2,2026-12-31,open,key-gone', '2,,home,0,2,2026-12-31,open,key-gone', '3,,home,0,2,2026-12-31,open,not-sealed']);
    expect((await auditRows()).at(-1)?.after).toStrictEqual({ codes: 0, unreadable: 3 });
  });
});

describe('the store reviewer kit (step 94d3)', () => {
  it('makes a lock batch and a Home batch, one code with 5 uses each, through the batch write', async () => {
    const kit = [];
    for (const preset of [REVIEWER_KIT.lock, REVIEWER_KIT.home]) {
      const answer = await actions.batchMakeAction({ target: { ...preset, name: `Batch test ${preset.name}` }, counts: { codes: 1 }, reason: REASON });
      if (!('ok' in answer) || !answer.ok || answer.batchId === undefined || answer.codes?.length !== 1) throw new Error(`no kit batch: ${JSON.stringify(answer)}`);
      kit.push(await owner.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(answer.codes[0]!) }, select: { kind: true, maxUses: true, uses: true, batchId: true } }));
      expect(kit.at(-1)?.batchId).toBe(answer.batchId);
    }
    expect(kit.map((row) => `${row.kind} ${row.uses}/${row.maxUses}`)).toStrictEqual(['lock 0/5', 'home 0/5']);
  });
});
