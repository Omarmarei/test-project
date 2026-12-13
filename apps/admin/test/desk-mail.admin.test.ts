import { createHash } from 'node:crypto';
import { openAdminSeal } from '@lablo/crypto';
import type { MailSetup, MainDb } from '@lablo/web/admin';
import { CountChanged, createMainDb, isMemorySender, reissueOrderIn, sealCode } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { panelMail, resetPanelMail } from '../src/server/mail';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { asRole, RUNTIME_ROLE } from './admin-db';
import { DEV_PAIR, devOpened, PROD_PAIR, sealSecret } from './seal-keys';

/**
 * The desk's reissue and code mail (RELAY step 94b3) through the actions and the one wrapper,
 * against both real databases (as desk-writes.admin.test.ts): the main one as `lablo_admin`,
 * inside migration `20261212120000_lablo_admin_desk`'s grants. The mail is the site's memory
 * sender (off Vercel); "not set up" is the panel on Vercel without the mail values.
 */

const request = vi.hoisted(() => ({ origin: null as string | null, cookies: new Map<string, string>() }));
const live = vi.hoisted(() => ({ deps: null as unknown, main: null as unknown }));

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

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 12, 9, 0, 0);
let clock = START;
const ago = (days: number) => new Date(START - days * DAY);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const REASON = 'The buyer lost the code';
const MAIL_SECRET = 'a-test-mail-secret-of-forty-characters-x';

/** `voucherHash` (apps/web): SHA-256 in unpadded base64url. */
const sha = (text: string) => createHash('sha256').update(text).digest('base64url');

// Rows of this file only (the other desk files seed the same database with theirs and keep them).
/** Paid 30 days ago, its code unused; its buyer was mailed long ago and holds a "Lost your code?" link. */
const OLD = `o${'e1'.repeat(16)}`;
const OLD_CODE = 'E1E1E1E1E1E1';
/** Paid 2 days ago; its code mail failed twice, so the buyer row still holds the sealed code. */
const NEW = `o${'e2'.repeat(16)}`;
const NEW_CODE = 'E2E2E2E2E2E2';
/** Paid, with no address given. */
const BARE = `o${'e3'.repeat(16)}`;
const BARE_CODE = 'E3E3E3E3E3E3';
// A buyer row's id has the site's shape (`b` and 32 hex), or its stop link can't be signed.
const OLD_BUYER = { id: `b${'e1'.repeat(16)}`, email: 'lost@example.com' };
const NEW_BUYER = { id: `b${'e2'.repeat(16)}`, email: 'waiting@example.com' };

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

async function seed(): Promise<void> {
  const orders = [OLD, NEW, BARE];
  const old = await owner.webOrder.findMany({ where: { id: { in: orders } }, select: { codeHash: true } });
  await owner.buyerMail.deleteMany({ where: { orderId: { in: orders } } });
  await owner.webOrder.deleteMany({ where: { id: { in: orders } } });
  await owner.voucher.deleteMany({ where: { codeHash: { in: [...old.map((row) => row.codeHash), ...[OLD_CODE, NEW_CODE, BARE_CODE].map(sha)] } } });
  const order = async (id: string, code: string, paid: number) => {
    await owner.voucher.create({ data: { codeHash: sha(code), kind: 'one', maxUses: 1, uses: 0, createdAt: ago(paid) } });
    await owner.webOrder.create({ data: { id, kind: 'one', codeHash: sha(code), refHash: sha(`ref-${id}`), createdAt: ago(paid), paidAt: ago(paid) } });
  };
  await order(OLD, OLD_CODE, 30);
  await order(NEW, NEW_CODE, 2);
  await order(BARE, BARE_CODE, 5);
  await owner.buyerMail.create({
    data: { ...OLD_BUYER, lang: 'en', orderId: OLD, createdAt: ago(30), mailedAt: ago(30), lostTokenHash: sha('lost-token-e1'), lostLinkAt: new Date(START - 600_000) },
  });
  await owner.buyerMail.create({
    data: { ...NEW_BUYER, lang: 'ar', orderId: NEW, gift: true, createdAt: ago(2), mailTries: 2, sealedCode: sealCode(NEW_CODE, NEW_BUYER.id, MAIL_SECRET) },
  });
}

/** The panel's mail: the site's memory sender, off Vercel, with the site's secret. */
function outbox(): MailSetup['sender'] & { sentTo(to: string): readonly { text: string; subject: string }[]; refuse(to: string, on: boolean): void } {
  const sender = panelMail()?.sender;
  if (sender === undefined || !isMemorySender(sender)) throw new Error('the panel’s mail should be the memory sender here');
  return sender;
}

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = panel;
  request.origin = SITE.origin;
  vi.stubEnv('VERCEL', '');
  // A local database: the site's seal takes the dev key (apps/web's `sealsAsProduction`).
  vi.stubEnv('DATABASE_URL', mainUrl);
  vi.stubEnv('LABLO_MAIL_SECRET', MAIL_SECRET);
  vi.stubEnv('LABLO_SITE_ORIGIN', 'https://lablo.example');
  resetPanelMail();
  await adminOwner.query('DELETE FROM "AdminSession"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await seed();
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetPanelMail();
});

interface AuditRow {
  action: string;
  outcome: string;
  reason: string | null;
  target: string | null;
  startId: string | null;
  sessionHash: string | null;
  before: unknown;
  after: unknown;
  id: string;
}
async function auditRows(): Promise<AuditRow[]> {
  const { rows } = await adminOwner.query<AuditRow>(
    'SELECT "id"::text AS id, "action", "outcome", "reason", "target", "startId"::text AS "startId", "sessionHash", "before", "after" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "AdminAudit"."id"',
    [mark.toString()],
  );
  return rows;
}

/** The two rows of one write, and never a code in any column of them. */
async function expectAudited(action: string, target: string, counts: object, outcome: 'ok' | 'refused' | 'failed', after: object, codes: readonly string[] = []): Promise<void> {
  const rows = await auditRows();
  expect(rows.map((row) => `${row.action} ${row.outcome}`)).toStrictEqual([`${action} start`, `${action} ${outcome}`]);
  const [start, end] = rows;
  expect(start).toMatchObject({ target, reason: REASON, sessionHash: secretHash(cookie), before: { counts }, startId: null, after: null });
  expect(end).toMatchObject({ target, reason: REASON, sessionHash: secretHash(cookie), startId: start?.id, after });
  expect(end?.after).toStrictEqual(after);
  const text = JSON.stringify(rows);
  for (const code of [OLD_CODE, NEW_CODE, ...codes]) expect(text).not.toContain(code);
  for (const email of [OLD_BUYER.email, NEW_BUYER.email]) expect(text).not.toContain(email);
}

const orderCode = async (id: string) => (await owner.webOrder.findUnique({ where: { id }, select: { codeHash: true } }))?.codeHash;
const voucher = (code: string) => owner.voucher.findUnique({ where: { codeHash: sha(code) }, select: { kind: true, uses: true, maxUses: true, createdAt: true } });
const buyer = (id: string) => owner.buyerMail.findUnique({ where: { id }, select: { sealedCode: true, lostTokenHash: true, lostLinkAt: true, mailedAt: true, mailTries: true } });
/** Only the code's letters and digits (the mail groups it). */
const plain = (text: string) => text.replace(/[^0-9A-Z]/g, '');

describe('reissue a website order’s code (step 94b3)', () => {
  it('replaces an unused code: the old one closed, a new voucher, the buyer row’s link cleared, the code shown once and never audited', async () => {
    const target = { orderId: OLD, mail: false };
    expect(await actions.reissuePreviewAction({ target })).toStrictEqual({ ok: true, counts: { codes: 1, buyerRows: 1 }, alone: [] });
    expect(await auditRows()).toStrictEqual([]);
    clock += 60_000;
    const answer = await actions.reissueAction({ target, counts: { codes: 1, buyerRows: 1 }, reason: REASON });
    expect(answer).toMatchObject({ ok: true, counts: { codes: 1, buyerRows: 1 }, alone: [] });
    const code = (answer as { code: string }).code;
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{12}$/);
    expect(answer).not.toHaveProperty('mail');
    expect(await orderCode(OLD)).toBe(sha(code));
    expect(await voucher(code)).toStrictEqual({ kind: 'one', uses: 0, maxUses: 1, createdAt: new Date(clock) });
    expect(await voucher(OLD_CODE)).toMatchObject({ uses: 1, maxUses: 1 });
    expect(await buyer(OLD_BUYER.id)).toStrictEqual({ sealedCode: null, lostTokenHash: null, lostLinkAt: null, mailedAt: ago(30), mailTries: 0 });
    expect(outbox().sentTo(OLD_BUYER.email)).toStrictEqual([]);
    // The new code is sealed for the panel on both rows (step 94d1, finding 8), written as `lablo_admin`:
    // off Vercel with a local database, under the dev key, which alone opens it.
    const sealedVoucher = await owner.voucher.findUnique({ where: { codeHash: sha(code) }, select: { sealedCode: true, sealKeyId: true } });
    const sealedOrder = await owner.webOrder.findUnique({ where: { id: OLD }, select: { adminSealedCode: true, adminSealKeyId: true } });
    const devId = sealSecret(DEV_PAIR).id;
    expect(sealedVoucher?.sealKeyId).toBe(devId);
    expect(sealedOrder?.adminSealKeyId).toBe(devId);
    expect(devOpened(sealedVoucher?.sealedCode ?? null)).toBe(code);
    expect(devOpened(sealedOrder?.adminSealedCode ?? null)).toBe(code);
    expect(openAdminSeal(sealedVoucher?.sealedCode ?? '', [{ ...sealSecret(PROD_PAIR), id: devId }])).toStrictEqual({ refused: 'corrupt' });
    await expectAudited('order.reissue', `order ${OLD}`, { codes: 1, buyerRows: 1 }, 'ok', { counts: { codes: 1, buyerRows: 1 } }, [code, sealedVoucher?.sealedCode ?? code, sealedOrder?.adminSealedCode ?? code]);
  });

  it('and mails the new code to an order paid 30 days ago, in the buyer’s language, as "Lost your code?" does', async () => {
    const target = { orderId: OLD, mail: true };
    expect(await actions.reissuePreviewAction({ target })).toMatchObject({ ok: true, counts: { codes: 1, buyerRows: 1 } });
    const answer = await actions.reissueAction({ target, counts: { codes: 1, buyerRows: 1 }, reason: REASON });
    expect(answer).toMatchObject({ ok: true, counts: { codes: 1, buyerRows: 1 }, mail: 'sent' });
    const code = (answer as { code: string }).code;
    const [mail, ...more] = outbox().sentTo(OLD_BUYER.email);
    expect(more).toStrictEqual([]);
    expect(plain(mail?.text ?? '')).toContain(code);
    // The "Lost your code?" words (`replaced: true`), not the purchase's thanks.
    expect(mail?.text).toContain('Here is your new code: the old one no longer works.');
    expect(mail?.text).not.toContain('Thank you');
    // The stop link is the site's, signed with its secret.
    expect(mail?.text).toContain('https://lablo.example/remind/stop?t=');
    await expectAudited('order.reissue', `order ${OLD}`, { codes: 1, buyerRows: 1 }, 'ok', { counts: { codes: 1, buyerRows: 1 }, mail: 'sent' }, [code]);
  });

  it('a failed mail still answers the new code, and the audit says so', async () => {
    outbox().refuse(OLD_BUYER.email, true);
    const answer = await actions.reissueAction({ target: { orderId: OLD, mail: true }, counts: { codes: 1, buyerRows: 1 }, reason: REASON });
    expect(answer).toMatchObject({ ok: true, mail: 'failed' });
    const code = (answer as { code: string }).code;
    expect(await orderCode(OLD)).toBe(sha(code));
    await expectAudited('order.reissue', `order ${OLD}`, { codes: 1, buyerRows: 1 }, 'ok', { counts: { codes: 1, buyerRows: 1 }, mail: 'failed' }, [code]);
  });

  it('is refused, with nothing written or audited, for a used code, a refunded order or a mail with no address', async () => {
    await owner.voucher.update({ where: { codeHash: sha(NEW_CODE) }, data: { uses: 1 } });
    await owner.webOrder.update({ where: { id: BARE }, data: { refundedAt: ago(1) } });
    expect(await actions.reissuePreviewAction({ target: { orderId: NEW, mail: false } })).toStrictEqual({ ok: false, reason: 'used' });
    expect(await actions.reissuePreviewAction({ target: { orderId: BARE, mail: false } })).toStrictEqual({ ok: false, reason: 'refunded' });
    expect(await actions.reissueAction({ target: { orderId: NEW, mail: false }, counts: { codes: 1, buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'used' });
    await owner.webOrder.update({ where: { id: BARE }, data: { refundedAt: null } });
    expect(await actions.reissuePreviewAction({ target: { orderId: BARE, mail: true } })).toStrictEqual({ ok: false, reason: 'no-buyer' });
    expect(await actions.reissuePreviewAction({ target: { orderId: BARE, mail: false } })).toStrictEqual({ ok: true, counts: { codes: 1, buyerRows: 0 }, alone: [] });
    expect(await actions.reissuePreviewAction({ target: { orderId: `o${'f'.repeat(32)}`, mail: false } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.reissuePreviewAction({ target: { orderId: OLD } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await orderCode(NEW)).toBe(sha(NEW_CODE));
    expect(await auditRows()).toStrictEqual([]);
  });

  it('a stale preview writes nothing: a TV used the code after it', async () => {
    const target = { orderId: OLD, mail: true };
    expect(await actions.reissuePreviewAction({ target })).toMatchObject({ ok: true });
    await owner.voucher.update({ where: { codeHash: sha(OLD_CODE) }, data: { uses: 1 } });
    // The page's refusal is checked again before the audit; behind it, the transaction's own count.
    expect(await actions.reissueAction({ target, counts: { codes: 1, buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'used' });
    expect(await auditRows()).toStrictEqual([]);
  });

  it('behind the page’s check, the transaction counts too: a code a TV used between the two rolls back', async () => {
    await owner.voucher.update({ where: { codeHash: sha(OLD_CODE) }, data: { uses: 1 } });
    const write = owner.$transaction((tx) => reissueOrderIn(tx, OLD, 'E9E9E9E9E9E9', clock, { codes: 1, buyerRows: 1 }));
    await expect(write).rejects.toThrow(CountChanged);
    await expect(write).rejects.toMatchObject({ what: 'codes', expected: 1, found: 0 });
    expect(await orderCode(OLD)).toBe(sha(OLD_CODE));
    expect(await voucher('E9E9E9E9E9E9')).toBeNull();
  });

  it('a stale preview writes nothing: the buyer row went after it, and the new code rolls back', async () => {
    const target = { orderId: OLD, mail: false };
    expect(await actions.reissuePreviewAction({ target })).toMatchObject({ counts: { codes: 1, buyerRows: 1 } });
    const vouchers = await owner.voucher.count();
    // The count the preview gave goes back with the write; the row it counted is gone.
    await owner.buyerMail.delete({ where: { id: OLD_BUYER.id } });
    expect(await actions.reissueAction({ target, counts: { codes: 1, buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await orderCode(OLD)).toBe(sha(OLD_CODE));
    expect(await voucher(OLD_CODE)).toMatchObject({ uses: 0 });
    expect(await owner.voucher.count()).toBe(vouchers);
    await expectAudited('order.reissue', `order ${OLD}`, { codes: 1, buyerRows: 1 }, 'refused', { changed: 'buyerRows', expected: 1, found: 0 });
  });
});

describe('send the waiting code mail now (step 94b3)', () => {
  it('delivers the sealed code through the site’s delivery: mailed, the seal erased, the tries kept', async () => {
    const target = { orderId: NEW };
    expect(await actions.codeMailPreviewAction({ target })).toStrictEqual({ ok: true, counts: { buyerRows: 1 }, alone: [] });
    clock += 60_000;
    expect(await actions.codeMailAction({ target, counts: { buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { buyerRows: 1 }, alone: [], mail: 'sent' });
    const [mail, ...more] = outbox().sentTo(NEW_BUYER.email);
    expect(more).toStrictEqual([]);
    expect(plain(mail?.text ?? '')).toContain(NEW_CODE);
    expect(await buyer(NEW_BUYER.id)).toStrictEqual({ sealedCode: null, lostTokenHash: null, lostLinkAt: null, mailedAt: new Date(clock), mailTries: 2 });
    await expectAudited('order.code-mail', `order ${NEW}`, { buyerRows: 1 }, 'ok', { counts: { buyerRows: 1 }, mail: 'sent' });
  });

  it('a refused mail is audited as failed, and the row keeps its seal with one more try', async () => {
    outbox().refuse(NEW_BUYER.email, true);
    expect(await actions.codeMailAction({ target: { orderId: NEW }, counts: { buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'mail-failed' });
    expect(await buyer(NEW_BUYER.id)).toMatchObject({ mailedAt: null, mailTries: 3 });
    expect((await buyer(NEW_BUYER.id))?.sealedCode).not.toBeNull();
    await expectAudited('order.code-mail', `order ${NEW}`, { buyerRows: 1 }, 'failed', { counts: { buyerRows: 0 }, mail: 'failed' });
  });

  it('needs a held seal: a code mailed already is gone (reissue and mail instead), and a seal past its 7 days is not sent', async () => {
    expect(await actions.codeMailPreviewAction({ target: { orderId: OLD } })).toStrictEqual({ ok: false, reason: 'no-seal' });
    expect(await actions.codeMailAction({ target: { orderId: OLD }, counts: { buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'no-seal' });
    await owner.webOrder.update({ where: { id: NEW }, data: { paidAt: ago(8) } });
    expect(await actions.codeMailPreviewAction({ target: { orderId: NEW } })).toStrictEqual({ ok: false, reason: 'no-seal' });
    expect(outbox().sentTo(NEW_BUYER.email)).toStrictEqual([]);
    expect(await auditRows()).toStrictEqual([]);
  });

  it('a stale preview sends nothing: the site’s own run mailed it after the preview', async () => {
    expect(await actions.codeMailPreviewAction({ target: { orderId: NEW } })).toMatchObject({ ok: true });
    await owner.buyerMail.update({ where: { id: NEW_BUYER.id }, data: { sealedCode: null, mailedAt: ago(0) } });
    expect(await actions.codeMailAction({ target: { orderId: NEW }, counts: { buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'no-seal' });
    expect(outbox().sentTo(NEW_BUYER.email)).toStrictEqual([]);
  });
});

describe('without the mail set up, and without a step-up', () => {
  it('on Vercel with no mail values: the mailing actions answer no-mail with nothing written; a plain reissue still works', async () => {
    vi.stubEnv('VERCEL', '1');
    for (const name of ['RESEND_API_KEY', 'LABLO_MAIL_FROM', 'LABLO_MAIL_SECRET', 'LABLO_SITE_ORIGIN']) vi.stubEnv(name, '');
    resetPanelMail();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await actions.reissuePreviewAction({ target: { orderId: OLD, mail: true } })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect(await actions.reissueAction({ target: { orderId: OLD, mail: true }, counts: { codes: 1, buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect(await actions.codeMailPreviewAction({ target: { orderId: NEW } })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect(await actions.codeMailAction({ target: { orderId: NEW }, counts: { buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect(await orderCode(OLD)).toBe(sha(OLD_CODE));
    expect((await buyer(NEW_BUYER.id))?.sealedCode).not.toBeNull();
    expect(await auditRows()).toStrictEqual([]);
    // Logged once, by the variables' names only.
    expect(warn.mock.calls.map((call) => String(call[0]))).toStrictEqual(['admin mail: not set up (on Vercel the mail needs RESEND_API_KEY, LABLO_MAIL_FROM, LABLO_MAIL_SECRET and LABLO_SITE_ORIGIN (RELAY step 34))']);
    warn.mockRestore();
    expect(await actions.reissuePreviewAction({ target: { orderId: OLD, mail: false } })).toMatchObject({ ok: true });
  });

  it('without a fresh step-up both writes are refused with nothing written', async () => {
    clock += STEP_UP_MS;
    expect(await actions.reissueAction({ target: { orderId: OLD, mail: true }, counts: { codes: 1, buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await actions.codeMailAction({ target: { orderId: NEW }, counts: { buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await orderCode(OLD)).toBe(sha(OLD_CODE));
    expect(outbox().sentTo(OLD_BUYER.email)).toStrictEqual([]);
    expect(outbox().sentTo(NEW_BUYER.email)).toStrictEqual([]);
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome} ${row.reason}`)).toStrictEqual(['order.reissue refused stepup', 'order.code-mail refused stepup']);
  });
});
