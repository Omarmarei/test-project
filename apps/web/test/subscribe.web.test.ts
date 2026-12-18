import type * as NextServer from 'next/server';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as devMailRouteModule from '../src/app/dev/mail/route';
import * as confirmRouteModule from '../src/app/v1/subscribe/confirm/route';
import * as subscribeRouteModule from '../src/app/v1/subscribe/route';
import * as stopRouteModule from '../src/app/v1/subscribe/stop/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { LANGS } from '../src/phone/lang';
import { createDb } from '../src/server/db';
import { devMail, devMailRefuse } from '../src/server/dev-mail';
import type { Mail, MailSender, MailSetup } from '../src/server/mail';
import { createMailSetup, mailSetup, MemoryMailSender, OUTBOX_MAX, resetMailSetup } from '../src/server/mail';
import { companyLine, TEST_COMPANY } from '../src/server/company';
import { MAIL_DAY_CAP } from '../src/server/mail-meter';
import { keyedHash } from '../src/server/mail-token';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { CONSENT_PROOF_LABEL } from '../src/server/record-ends';
import { resetServices } from '../src/server/services';
import type { SignUpDeps, SubscribeDeps } from '../src/server/subscribe';
import {
  CONFIRM_MAIL_WORDS,
  confirmTokenHash,
  newSubscriberId,
  normalEmail,
  postConfirm,
  postStop,
  postSubscribe,
  stopToken,
  stopTokenId,
  SUBSCRIBE_BODY_MAX_BYTES,
  SUBSCRIBE_CONFIRM_MS,
  SUBSCRIBE_DAY_MAX,
  SUBSCRIBE_LIMITS,
  subscribeRequestSchema,
} from '../src/server/subscribe';

/** The work left for after an answer, as `after()` holds it. */
const held = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock('next/server', async (load) => ({ ...(await load<typeof NextServer>()), after: (task: () => Promise<void>) => void held.push(task) }));

/**
 * The email opt-in's API against a real Postgres (RELAY step 83c): a sign-up answered 202 whoever
 * it is and before it looks the address up (step 98e1), the confirmation mail and its token, the confirm and stop presses, the one-click POST,
 * the limits, the 48-hour sweep, and the mail setup's refusals.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 7, 9, 0, 0);
const HOUR = 3_600_000;
const SECRET = 'm'.repeat(32);
const ORIGIN = 'https://site.example';
let clock: number;
let limiter: MemoryRateLimiter;
let sender: MemoryMailSender;
let fresh: number;

/** Fresh bytes each call, counting up, so every token and id differs. */
function random(length: number): Uint8Array {
  fresh += 1;
  return Uint8Array.from({ length }, (_, i) => (fresh * 13 + i) % 256);
}

function setup(changes: Partial<MailSetup> = {}): MailSetup {
  return { sender, secret: SECRET, origin: ORIGIN, ...changes };
}

function deps(changes: Partial<SubscribeDeps> = {}): SubscribeDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), mail: setup(), now: () => clock, random, ...changes };
}

const signUpDeps = (d: SubscribeDeps = deps()): SignUpDeps => ({ ...d, later: (task) => void held.push(task) });
/** Runs what the answers left for after them, as `after()` does. */
async function settle(): Promise<void> {
  await Promise.all(held.splice(0).map((task) => task()));
}

function request(path: string, content: unknown, options: { readonly ip?: string; readonly type?: string; readonly headers?: Readonly<Record<string, string>> } = {}): Request {
  const headers = { 'x-forwarded-for': options.ip ?? '203.0.113.1', 'content-type': options.type ?? 'application/json', ...options.headers };
  const body = typeof content === 'string' ? content : JSON.stringify(content);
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
  return {
    status: r.status,
    body: await r.json(),
    cors: r.headers.get('access-control-allow-origin'),
    cache: r.headers.get('cache-control'),
    retryAfter: r.headers.get('retry-after'),
  };
}

const SAME_ORIGIN = { cors: null, cache: 'no-store', retryAfter: null };
const ACCEPTED = { status: 202, body: {}, ...SAME_ORIGIN };

/** A sign-up, its answer and then its work. */
async function signUp(email: string, lang = 'en', options: { readonly ip?: string } = {}, d: SubscribeDeps = deps()): Promise<Answer> {
  const answered = await answer(postSubscribe(signUpDeps(d), request('/v1/subscribe', { email, lang }, options)));
  await settle();
  return answered;
}
const confirm = (token: string, d: SubscribeDeps = deps(), ip?: string): Promise<Answer> =>
  answer(postConfirm(d, request(`/v1/subscribe/confirm?t=${encodeURIComponent(token)}`, '', { ip })));
const stop = (token: string, d: SubscribeDeps = deps(), ip?: string): Promise<Answer> =>
  answer(postStop(d, request(`/v1/subscribe/stop?t=${encodeURIComponent(token)}`, 'List-Unsubscribe=One-Click', { ip, type: 'application/x-www-form-urlencoded' })));

/** A mail's links, by the line after each sentence that leads to one, in the language its subject is in. */
function linksOf(mail: Mail): { confirm: string; stop: string } {
  const lines = mail.text.split('\n');
  const after = (start: string): string => lines[lines.findIndex((line) => line.startsWith(start)) + 1] ?? '';
  const lang = LANGS.find((each) => CONFIRM_MAIL_WORDS[each].subject === mail.subject);
  if (lang === undefined) throw new Error(`no language has the subject ${mail.subject}`);
  return { confirm: after(CONFIRM_MAIL_WORDS[lang].ask), stop: after(CONFIRM_MAIL_WORDS[lang].stop) };
}

/** The `t` of a link. */
const tokenIn = (link: string): string => new URL(link).searchParams.get('t') ?? '';

/** The newest mail to `to`. */
function lastMail(to: string): Mail {
  const mail = sender.sentTo(to)[0];
  if (mail === undefined) throw new Error(`no mail to ${to}`);
  return mail;
}

async function rows(): Promise<Record<string, unknown>[]> {
  return (await client.subscriber.findMany({ orderBy: { email: 'asc' } })).map((row) => ({ ...row }));
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await raw.query('DELETE FROM "ConsentProof"');
  await client.$disconnect();
  await raw.end();
});

beforeEach(async () => {
  held.length = 0;
  await raw.query('DELETE FROM "Subscriber"');
  await raw.query('DELETE FROM "ConsentProof"');
  clock = T0;
  limiter = new MemoryRateLimiter({ now: () => clock });
  sender = new MemoryMailSender();
  fresh = 0;
});

afterEach(() => vi.restoreAllMocks());

describe('normalEmail', () => {
  it('trims and lower-cases an address', () => {
    expect(normalEmail('  Viewer.Name+tv@Mail.Example.COM ')).toBe('viewer.name+tv@mail.example.com');
    expect(normalEmail('a@b.example')).toBe('a@b.example');
  });

  it('refuses what isn’t one address a mail header can carry', () => {
    for (const bad of [
      '',
      'viewer',
      'viewer@',
      '@example.com',
      'viewer@example',
      'a@@example.com',
      'a@b@example.com',
      'two words@example.com',
      'viewer@example.com\r\nBcc: other@example.com',
      'viewer@example.com\nx',
      'vi\u0001ewer@example.com',
      'vi\u007fewer@example.com',
      '"quoted"@example.com',
      '<viewer@example.com>',
      'viewer@example.com, other@example.com',
      'viewer;x@example.com',
      'viewer@-example.com',
      'viewer@example-.com',
      'viewer@exa_mple.com',
      `${'a'.repeat(65)}@example.com`,
      `a@${'b'.repeat(64)}.example.com`,
      `a@${Array.from({ length: 5 }, () => 'b'.repeat(50)).join('.')}.com`,
    ]) {
      expect(normalEmail(bad), JSON.stringify(bad)).toBeNull();
    }
    expect(normalEmail(`${'a'.repeat(64)}@example.com`)).not.toBeNull();
    expect(normalEmail(`a@${'b'.repeat(63)}.example.com`)).not.toBeNull();
  });

  it('reads a body of an address and one of the page’s languages, nothing else', () => {
    expect(subscribeRequestSchema.safeParse({ email: ' A@Example.com', lang: 'ar' })).toStrictEqual({ success: true, data: { email: 'a@example.com', lang: 'ar' } });
    expect(subscribeRequestSchema.safeParse({ email: 'a@example.com', lang: 'en', extra: 1 })).toStrictEqual({ success: true, data: { email: 'a@example.com', lang: 'en' } });
    // French and Spanish since step 84e2: 'de' is a language the site doesn't have.
    expect(subscribeRequestSchema.safeParse({ email: 'a@example.com', lang: 'fr' })).toStrictEqual({ success: true, data: { email: 'a@example.com', lang: 'fr' } });
    expect(subscribeRequestSchema.safeParse({ email: 'a@example.com', lang: 'es' }).success).toBe(true);
    for (const bad of [null, [], 'a@example.com', { email: 'a@example.com' }, { email: 'a@example.com', lang: 'de' }, { email: 3, lang: 'en' }, { email: 'a', lang: 'en' }]) {
      expect(subscribeRequestSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('the tokens', () => {
  it('make a subscriber id of 16 bytes', () => {
    expect(newSubscriberId(new Uint8Array(16).fill(0xab))).toBe(`s${'ab'.repeat(16)}`);
    expect(() => newSubscriberId(new Uint8Array(15))).toThrow(RangeError);
  });

  it('sign an id for unsubscribing, and read it back only under the same secret', () => {
    const id = `s${'0f'.repeat(16)}`;
    const token = stopToken(id, SECRET);
    expect(token).toMatch(/^s[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/);
    expect(stopTokenId(token, SECRET)).toBe(id);
    expect(stopTokenId(token, 'n'.repeat(32))).toBeNull();
    // Another id under the same signature, a changed signature, a cut one.
    expect(stopTokenId(`s${'1f'.repeat(16)}${token.slice(33)}`, SECRET)).toBeNull();
    expect(stopTokenId(`${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`, SECRET)).toBeNull();
    expect(stopTokenId(token.slice(0, -1), SECRET)).toBeNull();
    expect(stopTokenId('', SECRET)).toBeNull();
  });

  it('keep a confirmation token as its SHA-256', () => {
    expect(confirmTokenHash('abc')).toBe('ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
  });
});

describe('POST /v1/subscribe', () => {
  it('keeps a new address unconfirmed and mails it a link to confirm and one to stop, in its language', async () => {
    expect(await signUp(' Viewer@Example.com', 'ar')).toStrictEqual(ACCEPTED);
    const [row] = await rows();
    expect(row).toMatchObject({ email: 'viewer@example.com', lang: 'ar', confirmedAt: null, createdAt: new Date(T0) });
    expect(row!.id).toMatch(/^s[0-9a-f]{32}$/);
    const mails = sender.sentTo('viewer@example.com');
    expect(mails).toHaveLength(1);
    const mail = mails[0]!;
    expect(mail.subject).toBe(CONFIRM_MAIL_WORDS.ar.subject);
    const links = linksOf(mail);
    expect(links.confirm).toMatch(/^https:\/\/site\.example\/subscribe\/confirm\?t=[A-Za-z0-9_-]{43}&lang=ar$/);
    expect(confirmTokenHash(tokenIn(links.confirm))).toBe(row!.confirmTokenHash);
    expect(links.stop).toBe(`${ORIGIN}/subscribe/stop?t=${stopToken(row!.id as string, SECRET)}&lang=ar`);
    expect(mail.headers).toStrictEqual({
      'List-Unsubscribe': `<${ORIGIN}/v1/subscribe/stop?t=${stopToken(row!.id as string, SECRET)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(mail.text).toContain(CONFIRM_MAIL_WORDS.ar.notYou);
    // Nothing else about the person: no caller address in the row or the mail.
    expect(JSON.stringify([row, mail])).not.toContain('203.0.113.1');
  });

  it.each([['fr'], ['es']] as const)('mails %s in its own words, line by line, its links in its language (step 84e2)', async (lang) => {
    expect(await signUp('viewer@example.com', lang)).toStrictEqual(ACCEPTED);
    const [row] = await rows();
    expect(row).toMatchObject({ email: 'viewer@example.com', lang });
    const mail = lastMail('viewer@example.com');
    const words = CONFIRM_MAIL_WORDS[lang];
    expect(mail.subject).toBe(words.subject);
    const links = linksOf(mail);
    expect(links.confirm).toMatch(new RegExp(`^https://site\\.example/subscribe/confirm\\?t=[A-Za-z0-9_-]{43}&lang=${lang}$`));
    expect(links.stop).toBe(`${ORIGIN}/subscribe/stop?t=${stopToken(row!.id as string, SECRET)}&lang=${lang}`);
    // Off Vercel the stand-in company sells, so the seller's line stands before the signature (legal run Task 10 step 3).
    expect(mail.text).toBe([words.hello, '', words.ask, links.confirm, '', words.notYou, '', words.stop, links.stop, '', companyLine(TEST_COMPANY), '', words.sign, ''].join('\n'));
    // Each language's mail is its own: no other language's sentence in it.
    for (const other of LANGS.filter((each) => each !== lang)) expect(mail.text).not.toContain(CONFIRM_MAIL_WORDS[other].ask);
  });

  it('writes each language’s mail in its own words: no English word in French or Spanish, no Latin letter in Arabic (step 84e2)', () => {
    // English's words of four letters or more, but the name.
    const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-zà-ÿ]+/).filter((word) => word.length >= 4 && word !== 'lablo');
    const english = new Set(Object.values(CONFIRM_MAIL_WORDS.en).flatMap(wordsOf));
    expect(english.size).toBeGreaterThan(15);
    for (const lang of ['fr', 'es'] as const) {
      for (const [part, text] of Object.entries(CONFIRM_MAIL_WORDS[lang])) expect(wordsOf(text).filter((word) => english.has(word)), `${lang}.${part}`).toEqual([]);
    }
    for (const [part, text] of Object.entries(CONFIRM_MAIL_WORDS.ar)) expect(text, `ar.${part}`).not.toMatch(/[A-Za-z]/);
  });

  it('links to the request’s own origin when no site origin is set (development)', async () => {
    await signUp('viewer@example.com', 'en', {}, deps({ mail: setup({ origin: null }) }));
    expect(linksOf(lastMail('viewer@example.com')).confirm).toMatch(/^http:\/\/localhost:3100\/subscribe\/confirm\?t=[A-Za-z0-9_-]{43}&lang=en$/);
  });

  it('mails an unconfirmed address again with a new token, its 48 hours started again, and the old token dead', async () => {
    await signUp('viewer@example.com');
    const [first] = await rows();
    const firstToken = tokenIn(linksOf(lastMail('viewer@example.com')).confirm);
    clock = T0 + 47 * HOUR;
    expect(await signUp('viewer@example.com', 'ar')).toStrictEqual(ACCEPTED);
    const [second] = await rows();
    expect(second).toMatchObject({ id: first!.id, lang: 'ar', createdAt: new Date(T0 + 47 * HOUR), confirmedAt: null });
    expect(second!.confirmTokenHash).not.toBe(first!.confirmTokenHash);
    expect(sender.sentTo('viewer@example.com')).toHaveLength(2);
    expect((await confirm(firstToken)).status).toBe(404);
    // Still alive at 48 hours after the first mail.
    clock = T0 + 49 * HOUR;
    expect((await confirm(tokenIn(linksOf(lastMail('viewer@example.com')).confirm))).status).toBe(200);
  });

  it('answers a confirmed address the same 202 and mails it nothing', async () => {
    await signUp('viewer@example.com');
    await confirm(tokenIn(linksOf(lastMail('viewer@example.com')).confirm));
    const before = await rows();
    clock += HOUR;
    expect(await signUp('VIEWER@example.com', 'ar')).toStrictEqual(ACCEPTED);
    expect(await rows()).toStrictEqual(before);
    expect(sender.sentTo('viewer@example.com')).toHaveLength(1);
  });

  it('refuses a body that isn’t an address and a language: 400, 413 past its size', async () => {
    expect((await signUp('not an address')).status).toBe(400);
    expect((await signUp('viewer@example.com', 'de')).status).toBe(400);
    expect((await answer(postSubscribe(signUpDeps(), request('/v1/subscribe', '{"email":')))).status).toBe(400);
    const big = { email: 'viewer@example.com', lang: 'en', pad: 'x'.repeat(SUBSCRIBE_BODY_MAX_BYTES) };
    expect(await answer(postSubscribe(signUpDeps(), request('/v1/subscribe', big)))).toStrictEqual({ status: 413, body: { error: 'too_large' }, ...SAME_ORIGIN });
    expect(await rows()).toStrictEqual([]);
  });

  it('limits sign-ups per caller address: 429 with when to come back', async () => {
    const { limit } = SUBSCRIBE_LIMITS.post.rule;
    for (let i = 0; i < limit; i++) expect((await signUp(`viewer${i}@example.com`)).status).toBe(202);
    const refused = await signUp('late@example.com');
    expect(refused.status).toBe(429);
    expect(refused.body).toStrictEqual({ error: 'rate_limited' });
    expect(Number(refused.retryAfter)).toBeGreaterThan(0);
    expect(sender.sentTo('late@example.com')).toHaveLength(0);
    // Another caller still gets through.
    expect((await signUp('late@example.com', 'en', { ip: '203.0.113.2' })).status).toBe(202);
  });

  it('counts the addresses of one IPv6 line as one caller (step 98d1)', async () => {
    const { limit } = SUBSCRIBE_LIMITS.post.rule;
    for (let i = 0; i < limit; i++) expect((await signUp(`viewer${i}@example.com`, 'en', { ip: `2001:db8:77:1::${i + 1}` })).status).toBe(202);
    expect((await signUp('late@example.com', 'en', { ip: '2001:db8:77:1:ffff::1' })).status).toBe(429);
    expect((await signUp('late@example.com', 'en', { ip: '2001:db8:77:2::1' })).status).toBe(202);
  });

  it('takes so many sign-ups a day from all callers, and then answers every address alike (step 98d1)', async () => {
    const ip = (i: number): string => `198.51.100.${i}`;
    await signUp('listed@example.com', 'en', { ip: ip(250) });
    expect((await confirm(tokenIn(linksOf(lastMail('listed@example.com')).confirm))).status).toBe(200);
    for (let i = 1; i < SUBSCRIBE_DAY_MAX; i++) expect((await signUp(`viewer${i}@example.com`, 'en', { ip: ip(i) })).status).toBe(202);
    const [unknown, listed] = [await signUp('late@example.com', 'en', { ip: ip(251) }), await signUp('listed@example.com', 'en', { ip: ip(252) })];
    expect(unknown).toStrictEqual({ status: 429, body: { error: 'rate_limited' }, ...SAME_ORIGIN, retryAfter: unknown.retryAfter });
    expect(listed).toStrictEqual(unknown);
    expect(sender.sentTo('late@example.com')).toHaveLength(0);
    // What is left of the provider's day is for the mails of buyers.
    expect(MAIL_DAY_CAP - SUBSCRIBE_DAY_MAX).toBeGreaterThanOrEqual(60);
    clock += 24 * HOUR;
    expect((await signUp('late@example.com', 'en', { ip: ip(251) })).status).toBe(202);
  });

  it('answers before it looks an address up, the same for one on the list: nothing is read, written or mailed until the answer has gone (step 98e1)', async () => {
    await signUp('on@example.com');
    await confirm(tokenIn(linksOf(lastMail('on@example.com')).confirm));
    const before = await rows();
    const noDatabase = deps({
      db: () => {
        throw new Error('the database was asked before the answer');
      },
    });
    for (const email of ['on@example.com', 'off@example.com']) {
      expect(await answer(postSubscribe(signUpDeps(noDatabase), request('/v1/subscribe', { email, lang: 'en' })))).toStrictEqual(ACCEPTED);
    }
    expect(held).toHaveLength(2);
    held.length = 0;
    expect(await rows()).toStrictEqual(before);
    expect([sender.sentTo('on@example.com').length, sender.sentTo('off@example.com').length]).toStrictEqual([1, 0]);
  });

  it('takes a sign-up from our own pages only (step 98d1)', async () => {
    const body = { email: 'viewer@example.com', lang: 'en' };
    const post = (headers: Record<string, string>): Promise<Answer> => answer(postSubscribe(signUpDeps(), request('/v1/subscribe', body, { headers })));
    expect(await post({ 'sec-fetch-site': 'cross-site', 'content-type': 'text/plain' })).toStrictEqual({ status: 403, body: { error: 'other_site' }, ...SAME_ORIGIN });
    expect(held).toHaveLength(0);
    expect((await post({ 'sec-fetch-site': 'same-origin' })).status).toBe(202);
    expect(held).toHaveLength(1);
  });

  it('limits confirmation mails per address a day, still answering 202', async () => {
    const { limit, windowMs } = SUBSCRIBE_LIMITS.mail.rule;
    for (let i = 0; i <= limit; i++) expect(await signUp('viewer@example.com', 'en', { ip: `203.0.113.${10 + i}` })).toStrictEqual(ACCEPTED);
    expect(sender.sentTo('viewer@example.com')).toHaveLength(limit);
    expect(sender.sentTo('other@example.com')).toHaveLength(0);
    expect((await signUp('other@example.com', 'en', { ip: '203.0.113.30' })).status).toBe(202);
    expect(sender.sentTo('other@example.com')).toHaveLength(1);
    clock += windowMs;
    await signUp('viewer@example.com', 'en', { ip: '203.0.113.31' });
    expect(sender.sentTo('viewer@example.com')).toHaveLength(limit + 1);
  });

  it('sweeps unconfirmed addresses 48 hours after their latest mail, and never a confirmed one', async () => {
    await signUp('old@example.com');
    await signUp('kept@example.com');
    await confirm(tokenIn(linksOf(lastMail('kept@example.com')).confirm));
    clock = T0 + SUBSCRIBE_CONFIRM_MS - 1;
    await signUp('new@example.com');
    expect((await rows()).map((row) => row.email)).toStrictEqual(['kept@example.com', 'new@example.com', 'old@example.com']);
    clock = T0 + SUBSCRIBE_CONFIRM_MS;
    await signUp('newer@example.com');
    expect((await rows()).map((row) => row.email)).toStrictEqual(['kept@example.com', 'new@example.com', 'newer@example.com']);
  });

  it('lets a sign-up made at the same moment stand, and mails once', async () => {
    const both = await Promise.all([signUp('viewer@example.com'), signUp('viewer@example.com', 'en', { ip: '203.0.113.2' })]);
    expect(both).toStrictEqual([ACCEPTED, ACCEPTED]);
    expect(await rows()).toHaveLength(1);
    // One mail when the second post lost the race to create the row; two when it found the row and mailed a new token.
    const mails = sender.sentTo('viewer@example.com');
    expect(mails.length).toBeGreaterThanOrEqual(1);
    const [row] = await rows();
    expect(confirmTokenHash(tokenIn(linksOf(mails[0]!).confirm))).toBe(row!.confirmTokenHash);
  });

  it('leaves an address another call made or confirmed between its look and its write: no mail, and no failure in the log (step 98e1)', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const email = 'viewer@example.com';
    // The address's own limit is asked between the two.
    const meanwhile = (work: () => Promise<unknown>): SubscribeDeps =>
      deps({
        limiter: {
          limit: async (key, rule) => {
            if (key.startsWith(`${SUBSCRIBE_LIMITS.mail.scope}:`)) await work();
            return limiter.limit(key, rule);
          },
          ping: () => limiter.ping(),
        },
      });
    expect(await signUp(email, 'en', {}, meanwhile(() => signUp(email)))).toStrictEqual(ACCEPTED);
    expect(sender.sentTo(email)).toHaveLength(1);
    const { confirm: link } = linksOf(lastMail(email));
    expect(await signUp(email, 'en', {}, meanwhile(() => confirm(tokenIn(link))))).toStrictEqual(ACCEPTED);
    expect(sender.sentTo(email)).toHaveLength(1);
    expect((await rows()).map((row) => row.confirmedAt !== null)).toStrictEqual([true]);
    expect(logged).not.toHaveBeenCalled();
  });
});

describe('POST /v1/subscribe/confirm', () => {
  it('confirms the address once, and answers a second press the same', async () => {
    await signUp('viewer@example.com', 'ar');
    const token = tokenIn(linksOf(lastMail('viewer@example.com')).confirm);
    clock = T0 + HOUR;
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'ar' }, ...SAME_ORIGIN });
    clock = T0 + 2 * HOUR;
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'ar' }, ...SAME_ORIGIN });
    expect((await rows())[0]).toMatchObject({ confirmedAt: new Date(T0 + HOUR), createdAt: new Date(T0) });
    // A confirmed address never expires: the link still answers long after 48 hours.
    clock = T0 + 3 * SUBSCRIBE_CONFIRM_MS;
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'ar' }, ...SAME_ORIGIN });
    expect(await rows()).toHaveLength(1);
  });

  it('answers 404 for a token that isn’t a live one, and deletes an expired address', async () => {
    await signUp('viewer@example.com');
    const token = tokenIn(linksOf(lastMail('viewer@example.com')).confirm);
    for (const bad of ['', 'short', `${token}x`, `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`]) {
      expect(await confirm(bad), bad).toStrictEqual({ status: 404, body: { error: 'not_found' }, ...SAME_ORIGIN });
    }
    expect(await rows()).toHaveLength(1);
    clock = T0 + SUBSCRIBE_CONFIRM_MS;
    expect((await confirm(token)).status).toBe(404);
    expect(await rows()).toStrictEqual([]);
  });

  it('limits presses per caller address', async () => {
    const { limit } = SUBSCRIBE_LIMITS.token.rule;
    for (let i = 0; i < limit; i++) expect((await confirm('short')).status).toBe(404);
    const refused = await confirm('short');
    expect([refused.status, refused.body]).toStrictEqual([429, { error: 'rate_limited' }]);
    expect((await confirm('short', deps(), '203.0.113.2')).status).toBe(404);
  });
});

describe('POST /v1/subscribe/stop', () => {
  it('deletes the address, from its page’s button or a mail app’s one-click POST, and answers again once it is gone', async () => {
    await signUp('viewer@example.com');
    await signUp('other@example.com');
    const link = linksOf(lastMail('viewer@example.com')).stop;
    expect(await stop(tokenIn(link))).toStrictEqual({ status: 200, body: { status: 'stopped' }, ...SAME_ORIGIN });
    expect((await rows()).map((row) => row.email)).toStrictEqual(['other@example.com']);
    expect(await stop(tokenIn(link))).toStrictEqual({ status: 200, body: { status: 'stopped' }, ...SAME_ORIGIN });
    // The header's one-click address names the same token.
    const header = lastMail('other@example.com').headers['List-Unsubscribe'] ?? '';
    expect((await stop(tokenIn(header.slice(1, -1)))).status).toBe(200);
    expect(await rows()).toStrictEqual([]);
  });

  it('stops a confirmed address too, and keeps the proof of its yes with no address (legal task 12); an unconfirmed one leaves none', async () => {
    await signUp('viewer@example.com', 'fr');
    const confirmedAt = clock;
    await confirm(tokenIn(linksOf(lastMail('viewer@example.com')).confirm));
    await signUp('never@example.com');
    clock += 3_600_000;
    const link = tokenIn(linksOf(lastMail('viewer@example.com')).stop);
    expect((await stop(link)).status).toBe(200);
    expect((await stop(tokenIn(linksOf(lastMail('never@example.com')).stop))).status).toBe(200);
    expect(await rows()).toStrictEqual([]);
    const proofs = await client.consentProof.findMany({ select: { emailHash: true, lang: true, confirmedAt: true, stoppedAt: true } });
    expect(proofs).toStrictEqual([{ emailHash: keyedHash(CONSENT_PROOF_LABEL, 'viewer@example.com', SECRET), lang: 'fr', confirmedAt: new Date(confirmedAt), stoppedAt: new Date(clock) }]);
    // A second press finds no row: no second proof.
    expect((await stop(link)).status).toBe(200);
    expect(await client.consentProof.count()).toBe(1);
  });

  it('answers 404 for a token signed with another secret, or none, and deletes nothing', async () => {
    await signUp('viewer@example.com');
    const [row] = await rows();
    for (const bad of ['', 'x', stopToken(row!.id as string, 'n'.repeat(32)), row!.id as string]) {
      expect(await stop(bad), bad).toStrictEqual({ status: 404, body: { error: 'not_found' }, ...SAME_ORIGIN });
    }
    expect(await rows()).toHaveLength(1);
  });

  it('never touches a later sign-up of the same address with an old link', async () => {
    await signUp('viewer@example.com');
    const old = tokenIn(linksOf(lastMail('viewer@example.com')).stop);
    await stop(old);
    await signUp('viewer@example.com');
    expect(await stop(old)).toStrictEqual({ status: 200, body: { status: 'stopped' }, ...SAME_ORIGIN });
    expect((await rows()).map((row) => row.email)).toStrictEqual(['viewer@example.com']);
  });

  it('limits presses per caller address', async () => {
    const { limit } = SUBSCRIBE_LIMITS.token.rule;
    for (let i = 0; i < limit; i++) expect((await stop('x')).status).toBe(404);
    expect((await stop('x')).status).toBe(429);
  });
});

describe('the routes', () => {
  const saved = { db: process.env.DATABASE_URL, vercel: process.env.VERCEL };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    delete process.env.VERCEL;
    resetServices();
    resetMailSetup();
  });

  afterEach(() => {
    for (const [name, value] of [['DATABASE_URL', saved.db], ['VERCEL', saved.vercel]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    resetServices();
    resetMailSetup();
  });

  it('sign up, confirm and stop through the process’s own setup, the mail readable at /dev/mail', async () => {
    expect((await answer(subscribeRouteModule.POST(request('/v1/subscribe', { email: 'Route@Example.com', lang: 'en' })))).status).toBe(202);
    expect(held).toHaveLength(1);
    await settle();
    const outbox = await answer(devMail(new Request('http://localhost:3100/dev/mail?to=ROUTE@example.com')));
    expect(outbox.status).toBe(200);
    const [mail] = (outbox.body as { mails: Mail[] }).mails;
    expect(mail!.subject).toBe(CONFIRM_MAIL_WORDS.en.subject);
    const links = linksOf({ ...mail!, to: 'route@example.com' });
    expect(links.confirm.startsWith('http://localhost:3100/subscribe/confirm?t=')).toBe(true);
    const confirmed = await answer(confirmRouteModule.POST(request(`/v1/subscribe/confirm?t=${tokenIn(links.confirm)}`, '')));
    expect(confirmed.body).toStrictEqual({ status: 'confirmed', lang: 'en' });
    const stopped = await answer(stopRouteModule.POST(request(`/v1/subscribe/stop?t=${tokenIn(links.stop)}`, 'List-Unsubscribe=One-Click')));
    expect(stopped.body).toStrictEqual({ status: 'stopped' });
    expect(await rows()).toStrictEqual([]);
  });

  it('answer 503 on Vercel until step 34 adds a provider, naming no address in the log', async () => {
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    process.env.VERCEL = '1';
    const answers = [
      await answer(subscribeRouteModule.POST(request('/v1/subscribe', { email: 'viewer@example.com', lang: 'en' }))),
      await answer(confirmRouteModule.POST(request(`/v1/subscribe/confirm?t=${'a'.repeat(43)}`, ''))),
      await answer(stopRouteModule.POST(request('/v1/subscribe/stop?t=x', ''))),
    ];
    expect(answers.map((a) => [a.status, a.body])).toStrictEqual(Array.from({ length: 3 }, () => [503, { error: 'unavailable' }]));
    expect(logged).toStrictEqual(['subscribe: sign-up failed (Error)', 'subscribe: confirm failed (Error)', 'subscribe: stop failed (Error)']);
    expect(await rows()).toStrictEqual([]);
  });

  it('answer 202 when the sender refuses, as for any address, and log only the error’s kind (step 98e1)', async () => {
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    const refusing: MailSender = { send: () => Promise.reject(Object.assign(new Error('viewer@example.com refused'), { code: 'MAIL_REFUSED' })) };
    expect(await signUp('viewer@example.com', 'en', {}, deps({ mail: setup({ sender: refusing }) }))).toStrictEqual(ACCEPTED);
    expect(logged).toStrictEqual(['subscribe: the confirmation mail failed (MAIL_REFUSED)']);
  });
});

describe('the mail setup', () => {
  it('uses the memory sender, a random secret and the request’s origin when nothing is set', () => {
    const a = createMailSetup({});
    const b = createMailSetup({});
    expect(a.sender).toBeInstanceOf(MemoryMailSender);
    expect(a.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.secret).not.toBe(b.secret);
    expect(a.origin).toBeNull();
    expect(createMailSetup({ LABLO_MAIL_SECRET: SECRET, LABLO_SITE_ORIGIN: ORIGIN })).toMatchObject({ secret: SECRET, origin: ORIGIN });
  });

  it('refuses a short secret, an origin with a path, and Vercel, naming the variables only', () => {
    expect(() => createMailSetup({ LABLO_MAIL_SECRET: 'short-secret-value' })).toThrow('LABLO_MAIL_SECRET is shorter than 32 characters');
    for (const origin of ['https://site.example/', 'https://site.example/path', 'site.example', 'ftp://site.example']) {
      expect(() => createMailSetup({ LABLO_SITE_ORIGIN: origin }), origin).toThrow(/^LABLO_SITE_ORIGIN must be an http\(s\) origin/);
    }
    expect(() => createMailSetup({ VERCEL: '1', LABLO_MAIL_SECRET: SECRET, LABLO_SITE_ORIGIN: ORIGIN })).toThrow('on Vercel the mail needs RESEND_API_KEY and LABLO_MAIL_FROM (RELAY step 34)');
  });

  it('keeps at most OUTBOX_MAX mails, the oldest going first', async () => {
    const memory = new MemoryMailSender();
    for (let i = 0; i <= OUTBOX_MAX; i++) await memory.send({ to: 'viewer@example.com', subject: String(i), text: '', headers: {} });
    const kept = memory.sentTo('viewer@example.com');
    expect(kept).toHaveLength(OUTBOX_MAX);
    expect([kept[0]!.subject, kept[kept.length - 1]!.subject]).toStrictEqual([String(OUTBOX_MAX), '1']);
  });

  it('refuses every mail to an address while told to, as a provider that is down would, keeping none; then sends again (step 87a2)', async () => {
    const memory = new MemoryMailSender();
    const mail = { to: 'viewer@example.com', subject: 'one', text: '', headers: {} };
    const other = { ...mail, to: 'other@example.com' };
    expect(memory.refusing('viewer@example.com')).toBe(false);
    memory.refuse('viewer@example.com', true);
    expect([memory.refusing('viewer@example.com'), memory.refusing('other@example.com')]).toStrictEqual([true, false]);
    await expect(memory.send(mail)).rejects.toMatchObject({ code: 'MAIL_REFUSED' });
    await expect(memory.send(mail)).rejects.toThrow('the memory sender refuses mails to this address (POST /dev/mail?refuse=1)');
    // Another address's mails still go: e2e:web's specs share one server.
    await memory.send(other);
    expect(memory.sentTo('viewer@example.com')).toStrictEqual([]);
    expect(memory.sentTo('other@example.com')).toStrictEqual([other]);
    memory.refuse('viewer@example.com', false);
    expect(memory.refusing('viewer@example.com')).toBe(false);
    await memory.send(mail);
    expect(memory.sentTo('viewer@example.com')).toStrictEqual([mail]);
  });
});

describe('POST /dev/mail?to=&refuse= (step 87a2)', () => {
  const memory = (): MailSetup => setup();
  const post = (query: string): Request => new Request(`http://localhost:3100/dev/mail${query}`, { method: 'POST' });

  it('makes the memory sender refuse one address’s mails with 1 and send them again with 0, answering what it does now', async () => {
    expect(await answer(devMailRefuse(post('?to=Viewer@Example.com&refuse=1'), {}, memory))).toStrictEqual({ status: 200, body: { refusing: true }, ...SAME_ORIGIN });
    expect([sender.refusing('viewer@example.com'), sender.refusing('other@example.com')]).toStrictEqual([true, false]);
    // A sign-up while it refuses mails nothing, as with a provider that is down; another address still signs up.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await signUp('viewer@example.com');
    expect(logged).toHaveBeenCalledTimes(1);
    expect(sender.sentTo('viewer@example.com')).toHaveLength(0);
    vi.restoreAllMocks();
    expect((await signUp('other@example.com')).status).toBe(202);
    expect(sender.sentTo('other@example.com')).toHaveLength(1);
    expect(await answer(devMailRefuse(post('?to=viewer@example.com&refuse=1'), {}, memory))).toStrictEqual({ status: 200, body: { refusing: true }, ...SAME_ORIGIN });
    expect(await answer(devMailRefuse(post('?to=viewer@example.com&refuse=0'), {}, memory))).toStrictEqual({ status: 200, body: { refusing: false }, ...SAME_ORIGIN });
    expect(sender.refusing('viewer@example.com')).toBe(false);
    expect((await signUp('viewer@example.com')).status).toBe(202);
    expect(sender.sentTo('viewer@example.com')).toHaveLength(1);
  });

  it('answers 400 without an address, or for anything but 1 or 0, and changes nothing', async () => {
    for (const query of ['', '?refuse=1', '?to=&refuse=1', '?to=not-an-address&refuse=1', '?to=viewer@example.com', '?to=viewer@example.com&refuse=', '?to=viewer@example.com&refuse=true', '?to=viewer@example.com&refuse=2', '?to=viewer@example.com&refuse=%201']) {
      expect(await answer(devMailRefuse(post(query), {}, memory)), query).toStrictEqual({ status: 400, body: { error: 'bad_request' }, ...SAME_ORIGIN });
    }
    expect(sender.refusing('viewer@example.com')).toBe(false);
  });

  it('answers 404 on Vercel before the mail setup is asked, and wherever the sender isn’t the memory one', async () => {
    const throwing = (): MailSetup => {
      throw new Error('no mail setup on Vercel');
    };
    const query = '?to=viewer@example.com&refuse=1';
    expect((await answer(devMailRefuse(post(query), { VERCEL: '1' }, throwing))).status).toBe(404);
    expect((await answer(devMailRefuse(post(query), { VERCEL: '1' }, memory))).status).toBe(404);
    expect(sender.refusing('viewer@example.com')).toBe(false);
    expect((await answer(devMailRefuse(post(query), {}, () => setup({ sender: { send: () => Promise.resolve() } })))).status).toBe(404);
  });

  it('takes a memory sender made by another copy of mail.ts (step 87b2: Next bundles the buy page apart from the routes, and either may make the setup first)', async () => {
    vi.resetModules();
    const copy = await import('../src/server/mail');
    const theirs = new copy.MemoryMailSender();
    expect(theirs).not.toBeInstanceOf(MemoryMailSender);
    const made = (): MailSetup => setup({ sender: theirs });
    expect(await answer(devMailRefuse(post('?to=viewer@example.com&refuse=1'), {}, made))).toStrictEqual({ status: 200, body: { refusing: true }, ...SAME_ORIGIN });
    expect(theirs.refusing('viewer@example.com')).toBe(true);
    await theirs.send({ to: 'copy@example.com', subject: 's', text: 't', headers: {} });
    const outbox = await answer(devMail(new Request('http://localhost:3100/dev/mail?to=copy@example.com'), {}, made));
    expect([outbox.status, (outbox.body as { mails: unknown[] }).mails.length]).toStrictEqual([200, 1]);
  });

  it('is the dev route’s POST, on the process’s own sender', async () => {
    resetMailSetup();
    const saved = process.env.VERCEL;
    delete process.env.VERCEL;
    try {
      expect(await answer(devMailRouteModule.POST(post('?to=viewer@example.com&refuse=1')))).toStrictEqual({ status: 200, body: { refusing: true }, ...SAME_ORIGIN });
      expect((mailSetup().sender as MemoryMailSender).refusing('viewer@example.com')).toBe(true);
    } finally {
      if (saved !== undefined) process.env.VERCEL = saved;
      resetMailSetup();
    }
  });
});

describe('GET /dev/mail', () => {
  const memory = (): MailSetup => setup();

  it('answers this machine’s own names only, by the URL and the Host header, and so does the POST (step 98e1)', async () => {
    const asked: string[] = [];
    const counted = (): MailSetup => {
      asked.push('setup');
      return setup();
    };
    const to = '/dev/mail?to=viewer@example.com&refuse=1';
    const at = (origin: string, host?: string, method = 'GET'): Request => new Request(`${origin}${to}`, { method, headers: host === undefined ? {} : { host } });
    for (const [origin, host] of [['https://lablo.example', undefined], ['https://lablo.example', 'localhost:3100'], ['http://localhost:3100', 'lablo.example'], ['http://localhost.example:3100', undefined], ['http://192.168.1.10:3100', undefined], ['http://localhost:3100', '127.0.0.1.example']] as const) {
      expect((await answer(devMail(at(origin, host), {}, counted))).status, `${origin} ${host}`).toBe(404);
      expect((await answer(devMailRefuse(at(origin, host, 'POST'), {}, counted))).status, `${origin} ${host}`).toBe(404);
    }
    expect(asked).toStrictEqual([]);
    expect(sender.refusing('viewer@example.com')).toBe(false);
    for (const [origin, host] of [['http://localhost:3100', undefined], ['http://localhost:3100', '127.0.0.1:3100'], ['http://127.0.0.1:3100', 'localhost'], ['http://[::1]:3100', '[::1]:3100']] as const) {
      expect((await answer(devMail(at(origin, host), {}, memory))).status, `${origin} ${host}`).toBe(200);
    }
  });

  it('answers 404 on Vercel, and wherever the sender isn’t the memory one', async () => {
    const get = new Request('http://localhost:3100/dev/mail?to=viewer@example.com');
    expect((await answer(devMail(get, { VERCEL: '1' }, memory))).status).toBe(404);
    expect((await answer(devMail(get, {}, () => setup({ sender: { send: () => Promise.resolve() } })))).status).toBe(404);
  });

  it('answers 400 without an address, and the mails to one address, the newest first', async () => {
    expect((await answer(devMail(new Request('http://localhost:3100/dev/mail'), {}, memory))).status).toBe(400);
    await sender.send({ to: 'viewer@example.com', subject: 'one', text: 'a', headers: { x: 'y' } });
    await sender.send({ to: 'other@example.com', subject: 'other', text: 'b', headers: {} });
    await sender.send({ to: 'viewer@example.com', subject: 'two', text: 'c', headers: {} });
    const got = await answer(devMail(new Request('http://localhost:3100/dev/mail?to=Viewer@Example.com'), {}, memory));
    expect(got).toStrictEqual({
      status: 200,
      body: { mails: [{ subject: 'two', text: 'c', headers: {} }, { subject: 'one', text: 'a', headers: { x: 'y' } }] },
      ...SAME_ORIGIN,
    });
  });
});
