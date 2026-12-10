import { createHash, randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, signKeyPairFromSeed, toBase64Url } from '@lablo/crypto';
import { mailLinkResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as confirmRouteModule from '../src/app/v1/buyer/confirm/route';
import * as remindRouteModule from '../src/app/v1/buyer/remind/route';
import * as mailLinkRouteModule from '../src/app/v1/licence/mail-link/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { BUYER_MAIL_LIMITS, buyerMailRoute, postBuyerStop } from '../src/server/buyer-mail';
import { dailyJob } from '../src/server/daily';
import { createDb } from '../src/server/db';
import type { HouseholdMailDeps } from '../src/server/household-mail';
import { HOUSEHOLD_CONFIRM_MS, postBuyerConfirm, postBuyerRemind, REMIND_CONFIRM_WORDS, sweepUnconfirmedMails } from '../src/server/household-mail';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, LICENCE_LIMITS, licenceRoute, MAIL_LINK_MS, mailLink } from '../src/server/licence';
import { resetLicenceSetup } from '../src/server/licence-setup';
import type { Mail, MailSetup } from '../src/server/mail';
import { MemoryMailSender, resetMailSetup } from '../src/server/mail';
import { householdLink, householdLinkOf } from '../src/server/mail-token';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';

/**
 * A household's address for the reminders against a real Postgres (decision 16, RELAY step 87f1):
 * the TV's signed 2-hour link (`POST /v1/licence/mail-link`, the household's `auth` checked as the
 * seat list does), the phone's ask with it (`POST /v1/buyer/remind`: a confirmation mail, 202
 * whoever the address is), the press that confirms it (`POST /v1/buyer/confirm`, 48 hours), the
 * reminders that follow only then, and the daily sweep of the addresses never confirmed.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
const DAY = 86_400_000;
const HOUR = 3_600_000;
let clock: number;
let limiter: MemoryRateLimiter;
let sender: MemoryMailSender;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(8));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const MAIL_SECRET = 'mail-secret-87f1-made-up-for-the-tests';
const OTHER_SECRET = 'another-mail-secret-87f1-made-up-too';
const ORIGIN = 'https://lablo.example';
const BUYER = 'buyer@example.com';
const OTHER = 'other@example.com';

const mailSetup = (): MailSetup => ({ sender, secret: MAIL_SECRET, origin: ORIGIN });
const noStore = (): never => {
  throw new Error('no store here');
};
const noMail = (): never => {
  throw new Error('LABLO_MAIL_SECRET is not set');
};

function licenceDeps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noStore, paymentwall: noStore, mail: mailSetup, ...changes };
}

function mailDeps(changes: Partial<HouseholdMailDeps> = {}): HouseholdMailDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), mail: mailSetup(), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), ...changes };
}

/** The households and TVs this file made: its clean-up deletes only those. */
const homes: string[] = [];
const tvs: string[] = [];
const orders: string[] = [];

let addresses = 0;
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  return new Request(`http://localhost:3100${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly cors: string | null;
  readonly cache: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return { status: r.status, body: await r.json(), cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control') };
}

const TV = { cors: '*', cache: 'no-store' };
const PAGE = { cors: null, cache: 'no-store' };
const ACCEPTED = { status: 202, body: {}, ...PAGE };
const PAGE_NOT_FOUND = { status: 404, body: { error: 'not_found' }, ...PAGE };

const tvBody = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });

/** A TV the server knows (its check), seated in a new household that its Lablo code makes. */
async function seatedTv(): Promise<{ readonly tv: LicenceKeys; readonly home: HouseholdKeys }> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  tvs.push(createHash('sha256').update(tv.tvId).digest('base64url'));
  homes.push(home.householdId);
  const app = { platform: 'webos', appVersion: '1.1.0' };
  expect((await checkLicence(licenceDeps(), request('/v1/licence/check', { ...tvBody(tv), ...app }))).status).toBe(200);
  const seat = { ...tvBody(tv), ...app, ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) };
  expect((await createHousehold(licenceDeps(), request('/v1/licence/household', seat))).status).toBe(200);
  return { tv, home };
}

const askLink = (body: unknown, d: LicenceDeps = licenceDeps(), ip?: string): Promise<Answer> => answer(mailLink(d, request('/v1/licence/mail-link', body, ip)));

/** The TV's link for its household, as the server answers it. */
async function linkOf(tv: LicenceKeys, home: HouseholdKeys): Promise<string> {
  const got = await askLink({ ...tvBody(tv), ...homeBody(home) });
  expect(got.status).toBe(200);
  return (got.body as { token: string }).token;
}

const remind = (body: unknown, d: HouseholdMailDeps = mailDeps(), ip?: string): Promise<Answer> => answer(postBuyerRemind(d, request('/v1/buyer/remind', body, ip)));

/**
 * `client` for `postBuyerRemind`, but `between` runs after each `buyerMail.findUnique` answers and
 * before the route sees the answer: another request's write, racing the one under test.
 */
function racing(between: () => Promise<unknown>): () => PrismaClient {
  const raced = {
    household: client.household,
    buyerMail: {
      async findUnique(args: never): Promise<unknown> {
        const found: unknown = await client.buyerMail.findUnique(args);
        await between();
        return found;
      },
      create: (args: never) => client.buyerMail.create(args),
      update: (args: never) => client.buyerMail.update(args),
    },
  };
  return () => raced as unknown as PrismaClient;
}
const confirm = (token: string, d: HouseholdMailDeps = mailDeps(), ip?: string): Promise<Answer> =>
  answer(postBuyerConfirm(d, request(`/v1/buyer/confirm?t=${encodeURIComponent(token)}`, '', ip)));

/** The token of the confirmation link in `mail`. */
function confirmTokenIn(mail: Mail | undefined): string {
  // On the mail setup's origin (https://lablo.example), not the request's (http://localhost:3100).
  const found = /^https:\/\/lablo\.example\/remind\/confirm\?t=([A-Za-z0-9_-]{43})&lang=[a-z]{2}$/m.exec(mail?.text ?? '');
  expect(found).not.toBeNull();
  return found![1]!;
}

/** The stop token of `mail`'s one-click header. */
function stopTokenIn(mail: Mail | undefined): string {
  const found = /\/v1\/buyer\/stop\?t=([^>]+)>$/.exec(mail?.headers?.['List-Unsubscribe'] ?? '');
  expect(found).not.toBeNull();
  return decodeURIComponent(found![1]!);
}

const rowsOf = (householdId: string) =>
  client.buyerMail.findMany({ where: { householdId }, orderBy: { email: 'asc' }, select: { email: true, lang: true, confirmedAt: true, createdAt: true, orderId: true, gift: true, sealedCode: true } });

async function clean(): Promise<void> {
  await raw.query('DELETE FROM "BuyerMail" WHERE "householdId" = ANY($1)', [homes]);
  await raw.query('DELETE FROM "BuyerReminder" WHERE "owner" = ANY($1)', [homes]);
  await raw.query('DELETE FROM "Licence" WHERE "householdId" = ANY($1)', [homes]);
  await raw.query('DELETE FROM "Seat" WHERE "householdId" = ANY($1)', [homes]);
  await raw.query('DELETE FROM "Household" WHERE "id" = ANY($1)', [homes]);
  await raw.query('DELETE FROM "Trial" WHERE "tvIdHash" = ANY($1)', [tvs]);
  // Its buyer row goes with it (ON DELETE CASCADE).
  await raw.query('DELETE FROM "WebOrder" WHERE "id" = ANY($1)', [orders]);
}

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
  clock = T0;
  limiter = new MemoryRateLimiter({ now: () => clock });
  sender = new MemoryMailSender();
});

describe('the mail link (POST /v1/licence/mail-link)', () => {
  it('answers a TV that holds the Lablo code a link to its household, signed for 2 hours', async () => {
    const { tv, home } = await seatedTv();
    const got = await askLink({ ...tvBody(tv), ...homeBody(home) });
    const exp = T0 + 2 * HOUR;
    expect(MAIL_LINK_MS).toBe(2 * HOUR);
    expect(got).toStrictEqual({ status: 200, body: { token: householdLink(home.householdId, exp, MAIL_SECRET), exp }, ...TV });
    expect(mailLinkResponseSchema.safeParse(got.body).success).toBe(true);
    const token = (got.body as { token: string }).token;
    expect(token.startsWith(`${home.householdId}.${exp}.`)).toBe(true);
    expect([householdLinkOf(token, MAIL_SECRET, exp - 1), householdLinkOf(token, MAIL_SECRET, exp), householdLinkOf(token, OTHER_SECRET, T0)]).toStrictEqual([home.householdId, null, null]);
  });

  it('answers a TV not seated there too, as the seat list does: the Lablo code is the proof', async () => {
    const { home } = await seatedTv();
    const { tv: stranger } = await seatedTv();
    expect((await askLink({ ...tvBody(stranger), ...homeBody(home) })).status).toBe(200);
  });

  it('refuses an unknown TV or another secret (401), another auth (401), an unknown household (404), a malformed body (400)', async () => {
    const { tv, home } = await seatedTv();
    const unknownTv = licenceKeys(new Uint8Array(randomBytes(32)));
    const otherHome = householdKeys(new Uint8Array(randomBytes(32)));
    const refusal = (status: number, error: string): Answer => ({ status, body: { error }, ...TV });
    expect(await askLink({ ...tvBody(unknownTv), ...homeBody(home) })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await askLink({ ...tvBody(tv), secret: unknownTv.secret, ...homeBody(home) })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await askLink({ ...tvBody(tv), householdId: home.householdId, auth: otherHome.auth })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await askLink({ ...tvBody(tv), ...homeBody(otherHome) })).toStrictEqual(refusal(404, 'not_found'));
    expect(await askLink({ ...tvBody(tv), householdId: home.householdId })).toStrictEqual(refusal(400, 'bad_request'));
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
  });

  it('answers 503 without a mail setup, before the database', async () => {
    const { tv, home } = await seatedTv();
    let asked = 0;
    const counted = licenceDeps({
      mail: noMail,
      db: () => {
        asked += 1;
        return client;
      },
    });
    const got = await answer(licenceRoute('mail-link', (d) => mailLink(d, request('/v1/licence/mail-link', { ...tvBody(tv), ...homeBody(home) })), () => counted));
    expect([got.status, got.body, got.cors, asked]).toStrictEqual([503, { error: 'unavailable' }, '*', 0]);
    const withoutMail = (): LicenceDeps => {
      const { mail: _none, ...rest } = licenceDeps();
      return rest;
    };
    const none = await answer(licenceRoute('mail-link', (d) => mailLink(d, request('/v1/licence/mail-link', { ...tvBody(tv), ...homeBody(home) })), withoutMail));
    expect([none.status, none.body]).toStrictEqual([503, { error: 'unavailable' }]);
  });

  it('refuses the 31st ask from one address in 10 minutes (429)', async () => {
    const { tv, home } = await seatedTv();
    expect(LICENCE_LIMITS.mail).toStrictEqual({ scope: 'licence-mail-link', rule: { limit: 30, windowMs: 600_000 } });
    for (let i = 0; i < 30; i++) expect((await askLink({ ...tvBody(tv), ...homeBody(home) }, licenceDeps(), '192.0.2.31')).status).toBe(200);
    const refused = await askLink({ ...tvBody(tv), ...homeBody(home) }, licenceDeps(), '192.0.2.31');
    expect([refused.status, refused.body, refused.cors]).toStrictEqual([429, { error: 'rate_limited' }, '*']);
  });
});

describe('the address (POST /v1/buyer/remind) and its press (POST /v1/buyer/confirm)', () => {
  it('keeps the address unconfirmed and mails a confirmation; the press confirms it, again for a second press', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    clock += HOUR;
    expect(await remind({ email: ' Buyer@Example.com ', lang: 'fr', t })).toStrictEqual(ACCEPTED);
    expect(await rowsOf(home.householdId)).toStrictEqual([{ email: BUYER, lang: 'fr', confirmedAt: null, createdAt: new Date(clock), orderId: null, gift: false, sealedCode: null }]);
    const [mail] = sender.sentTo(BUYER);
    expect(mail?.subject).toBe(REMIND_CONFIRM_WORDS.fr.subject);
    const token = confirmTokenIn(mail);
    // The row keeps the token's SHA-256, never the token.
    const kept = await raw.query('SELECT "confirmTokenHash" FROM "BuyerMail" WHERE "householdId" = $1', [home.householdId]);
    expect(kept.rows).toStrictEqual([{ confirmTokenHash: createHash('sha256').update(token).digest('base64url') }]);
    clock += HOUR;
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'fr' }, ...PAGE });
    const confirmedAt = new Date(clock);
    clock += DAY;
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'fr' }, ...PAGE });
    // Long past the 48 hours too: only an unconfirmed address ends.
    clock += 3 * DAY;
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'fr' }, ...PAGE });
    expect((await rowsOf(home.householdId)).map((row) => row.confirmedAt)).toStrictEqual([confirmedAt]);
  });

  it('answers 202 and mails nothing new for an address already confirmed there', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    await remind({ email: BUYER, lang: 'en', t });
    await confirm(confirmTokenIn(sender.sentTo(BUYER)[0]));
    expect(await remind({ email: BUYER, lang: 'ar', t })).toStrictEqual(ACCEPTED);
    expect(sender.sentTo(BUYER)).toHaveLength(1);
    expect((await rowsOf(home.householdId)).map((row) => row.lang)).toStrictEqual(['en']);
  });

  it('mails a new token for an address asked again: the old one is dead, its 48 hours start again', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    await remind({ email: BUYER, lang: 'en', t });
    const first = confirmTokenIn(sender.sentTo(BUYER)[0]);
    clock += HOUR;
    expect(await remind({ email: BUYER, lang: 'es', t })).toStrictEqual(ACCEPTED);
    const second = confirmTokenIn(sender.sentTo(BUYER)[0]);
    expect(second).not.toBe(first);
    expect(await confirm(first)).toStrictEqual(PAGE_NOT_FOUND);
    clock = T0 + HOUR + HOUSEHOLD_CONFIRM_MS - 1;
    expect(await confirm(second)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'es' }, ...PAGE });
  });

  it('keeps one row per household and address: the same address in two households has two', async () => {
    const one = await seatedTv();
    const two = await seatedTv();
    await remind({ email: BUYER, lang: 'en', t: await linkOf(one.tv, one.home) });
    await remind({ email: BUYER, lang: 'en', t: await linkOf(two.tv, two.home) });
    await remind({ email: OTHER, lang: 'en', t: await linkOf(one.tv, one.home) });
    expect((await rowsOf(one.home.householdId)).map((row) => row.email)).toStrictEqual([BUYER, OTHER]);
    expect((await rowsOf(two.home.householdId)).map((row) => row.email)).toStrictEqual([BUYER]);
    // Confirming one leaves the other unconfirmed.
    await confirm(confirmTokenIn(sender.sentTo(BUYER)[0]));
    expect([(await rowsOf(one.home.householdId))[0]!.confirmedAt, (await rowsOf(two.home.householdId))[0]!.confirmedAt]).toStrictEqual([null, new Date(T0)]);
  });

  it('lets a post that lost a race stand back (202, no mail): the row made, or confirmed, meanwhile stands', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    // Another post makes the row between this one's look and its write (the unique key: P2002).
    const made = racing(() => remind({ email: BUYER, lang: 'ar', t }));
    expect(await remind({ email: BUYER, lang: 'en', t }, mailDeps({ db: made }))).toStrictEqual(ACCEPTED);
    expect(sender.sentTo(BUYER).map((mail) => mail.subject)).toStrictEqual([REMIND_CONFIRM_WORDS.ar.subject]);
    expect((await rowsOf(home.householdId)).map((row) => [row.email, row.lang, row.confirmedAt])).toStrictEqual([[BUYER, 'ar', null]]);
    // A press confirms it between another post's look and its write (the update's `confirmedAt: null`: P2025).
    const token = confirmTokenIn(sender.sentTo(BUYER)[0]);
    clock += HOUR;
    const pressed = racing(() => confirm(token));
    expect(await remind({ email: BUYER, lang: 'en', t }, mailDeps({ db: pressed }))).toStrictEqual(ACCEPTED);
    expect(sender.sentTo(BUYER)).toHaveLength(1);
    expect((await rowsOf(home.householdId)).map((row) => [row.lang, row.confirmedAt])).toStrictEqual([['ar', new Date(clock)]]);
    expect(await confirm(token)).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'ar' }, ...PAGE });
  });

  it('refuses a link that ended, is forged or signed under another secret, or names a household the server lacks (404), with nothing written or mailed', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    const [, , exp = '', mac = ''] = /^([A-Za-z0-9_-]{43})\.([0-9]{13})\.([A-Za-z0-9_-]{43})$/.exec(t)!;
    expect(Number(exp)).toBe(T0 + 2 * HOUR);
    const stranger = householdKeys(new Uint8Array(randomBytes(32)));
    const dead = [
      householdLink(home.householdId, T0 + 2 * HOUR, OTHER_SECRET),
      `${stranger.householdId}.${exp}.${mac}`,
      `${home.householdId}.${T0 + 3 * HOUR}.${mac}`,
      householdLink(stranger.householdId, T0 + HOUR, MAIL_SECRET),
      `${t}x`,
      '',
    ];
    for (const link of dead) expect([link, await remind({ email: BUYER, lang: 'en', t: link })]).toStrictEqual([link, PAGE_NOT_FOUND]);
    clock = T0 + 2 * HOUR - 1;
    expect(await remind({ email: BUYER, lang: 'en', t })).toStrictEqual(ACCEPTED);
    clock += 1;
    expect(await remind({ email: OTHER, lang: 'en', t })).toStrictEqual(PAGE_NOT_FOUND);
    expect(sender.sentTo(BUYER)).toHaveLength(1);
    expect(sender.sentTo(OTHER)).toStrictEqual([]);
    expect(await client.buyerMail.count({ where: { householdId: { in: [stranger.householdId] } } })).toBe(0);
  });

  it('refuses a malformed body (400) and a large one (413) before the link is read', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    for (const body of [{ email: BUYER, lang: 'en' }, { email: BUYER, lang: 'en', t: 7 }, { email: 'not an address', lang: 'en', t }, { email: BUYER, lang: 'de', t }, [BUYER], 'null']) {
      expect([body, (await remind(body)).status]).toStrictEqual([body, 400]);
    }
    expect((await remind({ email: BUYER, lang: 'en', t, pad: 'x'.repeat(1024) })).status).toBe(413);
    expect(await client.buyerMail.count({ where: { householdId: home.householdId } })).toBe(0);
  });

  it('mails an address at most 3 confirmations a day, whatever the household (then 202 and none), and refuses the 11th ask from one caller in an hour (429)', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    const second = await seatedTv();
    const t2 = await linkOf(second.tv, second.home);
    expect([BUYER_MAIL_LIMITS.remind, BUYER_MAIL_LIMITS.remindMail]).toStrictEqual([
      { scope: 'buyer-remind', rule: { limit: 10, windowMs: HOUR } },
      { scope: 'buyer-remind-mail', rule: { limit: 3, windowMs: DAY } },
    ]);
    // Two asks through each household: the cap is the address's.
    for (let i = 0; i < 4; i++) expect(await remind({ email: BUYER, lang: 'en', t: i % 2 === 0 ? t : t2 })).toStrictEqual(ACCEPTED);
    expect(sender.sentTo(BUYER)).toHaveLength(3);
    for (let i = 0; i < 10; i++) expect((await remind({ email: `caller${i}@example.com`, lang: 'en', t }, mailDeps(), '192.0.2.10')).status).toBe(202);
    const refused = await remind({ email: OTHER, lang: 'en', t }, mailDeps(), '192.0.2.10');
    expect([refused.status, refused.body]).toStrictEqual([429, { error: 'rate_limited' }]);
    expect(sender.sentTo(OTHER)).toStrictEqual([]);
  });

  it('refuses a press with a malformed or unknown token (404), and one 48 hours after its mail, deleting the row', async () => {
    const { tv, home } = await seatedTv();
    await remind({ email: BUYER, lang: 'en', t: await linkOf(tv, home) });
    const token = confirmTokenIn(sender.sentTo(BUYER)[0]);
    for (const bad of ['', 'short', `${token}x`, toBase64Url(new Uint8Array(randomBytes(32)))]) expect([bad, await confirm(bad)]).toStrictEqual([bad, PAGE_NOT_FOUND]);
    clock = T0 + HOUSEHOLD_CONFIRM_MS;
    expect(await confirm(token)).toStrictEqual(PAGE_NOT_FOUND);
    expect(await rowsOf(home.householdId)).toStrictEqual([]);
  });

  it('refuses the 31st press from one caller in an hour (429)', async () => {
    expect(BUYER_MAIL_LIMITS.confirm).toStrictEqual({ scope: 'buyer-confirm', rule: { limit: 30, windowMs: HOUR } });
    const token = toBase64Url(new Uint8Array(32));
    for (let i = 0; i < 30; i++) expect((await confirm(token, mailDeps(), '192.0.2.30')).status).toBe(404);
    const refused = await confirm(token, mailDeps(), '192.0.2.30');
    expect([refused.status, refused.body]).toStrictEqual([429, { error: 'rate_limited' }]);
  });

  it('stops through the mail’s own stop link, which deletes the household’s row', async () => {
    const { tv, home } = await seatedTv();
    await remind({ email: BUYER, lang: 'ar', t: await linkOf(tv, home) });
    const stop = stopTokenIn(sender.sentTo(BUYER)[0]);
    expect((await postBuyerStop(mailDeps(), request(`/v1/buyer/stop?t=${encodeURIComponent(stop)}`, 'List-Unsubscribe=One-Click'))).status).toBe(200);
    expect(await rowsOf(home.householdId)).toStrictEqual([]);
  });
});

describe('what follows', () => {
  /**
   * A pass of the household's, ending at `end`: since decision 20 only a pass voucher gives one (no
   * product sold ends), and the reminders read only its kind and end, not its store.
   */
  async function pass(householdId: string, end: number): Promise<void> {
    await client.licence.create({ data: { householdId, kind: 'pass', until: new Date(end), store: 'fake', receiptHash: toBase64Url(new Uint8Array(randomBytes(32))), createdAt: new Date(end - 365 * DAY) } });
  }

  it('sends the reminders to a confirmed address only, 30 days before the household’s pass ends', async () => {
    const { tv, home } = await seatedTv();
    const end = T0 + 60 * DAY;
    await pass(home.householdId, end);
    const t = await linkOf(tv, home);
    await remind({ email: BUYER, lang: 'en', t });
    await remind({ email: OTHER, lang: 'en', t });
    await confirm(confirmTokenIn(sender.sentTo(BUYER)[0]));
    clock = end - 29 * DAY;
    const counts = await dailyJob({ db: () => client, mail: mailSetup, now: () => clock }, ORIGIN);
    expect(counts.reminders).toStrictEqual({ sent: 1, failed: 0, none: 0, left: 0 });
    expect(sender.sentTo(BUYER)).toHaveLength(2);
    expect(sender.sentTo(BUYER)[0]?.subject).not.toBe(REMIND_CONFIRM_WORDS.en.subject);
    // The unconfirmed address got its confirmation only, and the sweep took it (48 hours went).
    expect(sender.sentTo(OTHER)).toHaveLength(1);
    expect(counts.unconfirmedRows).toBe(1);
    expect((await rowsOf(home.householdId)).map((row) => row.email)).toStrictEqual([BUYER]);
  });

  it('sweeps unconfirmed household rows 48 hours after their latest mail, at most `max` a run, never a confirmed or an order’s row', async () => {
    const { tv, home } = await seatedTv();
    const t = await linkOf(tv, home);
    await remind({ email: BUYER, lang: 'en', t });
    await remind({ email: 'kept@example.com', lang: 'en', t });
    await confirm(confirmTokenIn(sender.sentTo('kept@example.com')[0]));
    clock += HOUR;
    await remind({ email: OTHER, lang: 'en', t });
    // A website order's row: unconfirmed and older, but its order's sweep takes it (step 87d), never this one.
    const orderId = `o${randomBytes(16).toString('hex')}`;
    orders.push(orderId);
    const ordered = { id: `b${randomBytes(16).toString('hex')}`, email: 'order@example.com', lang: 'en', createdAt: new Date(T0 - DAY) };
    await client.webOrder.create({ data: { id: orderId, kind: 'one', codeHash: toBase64Url(new Uint8Array(randomBytes(32))), createdAt: new Date(T0 - DAY), buyerMail: { create: ordered } } });
    const cutoff = T0 + HOUSEHOLD_CONFIRM_MS;
    expect(await sweepUnconfirmedMails(client, cutoff - 1, 10)).toBe(0);
    expect(await sweepUnconfirmedMails(client, cutoff + HOUR, 1)).toBe(1);
    expect((await rowsOf(home.householdId)).map((row) => row.email)).toStrictEqual(['kept@example.com', OTHER]);
    expect(await sweepUnconfirmedMails(client, cutoff + HOUR, 10)).toBe(1);
    expect(await sweepUnconfirmedMails(client, cutoff + 30 * DAY, 10)).toBe(0);
    expect((await rowsOf(home.householdId)).map((row) => row.email)).toStrictEqual(['kept@example.com']);
    expect(await client.buyerMail.count({ where: { orderId } })).toBe(1);
  });
});

describe('the routes, through the process’s own setup', () => {
  const saved = { db: process.env.DATABASE_URL, vercel: process.env.VERCEL, secret: process.env.LABLO_MAIL_SECRET };
  const restore = (name: string, value: string | undefined): void => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    process.env.LABLO_MAIL_SECRET = MAIL_SECRET;
    delete process.env.VERCEL;
    resetServices();
    resetMailSetup();
    resetLicenceSetup();
  });

  afterEach(() => {
    restore('DATABASE_URL', saved.db);
    restore('VERCEL', saved.vercel);
    restore('LABLO_MAIL_SECRET', saved.secret);
    resetServices();
    resetMailSetup();
    resetLicenceSetup();
    vi.restoreAllMocks();
  });

  it('link, ask and press go through, signed with LABLO_MAIL_SECRET', async () => {
    const { tv, home } = await seatedTv();
    const linked = await answer(mailLinkRouteModule.POST(request('/v1/licence/mail-link', { ...tvBody(tv), ...homeBody(home) })));
    expect([linked.status, linked.cors]).toStrictEqual([200, '*']);
    const { token } = linked.body as { token: string };
    expect(householdLinkOf(token, MAIL_SECRET, Date.now())).toBe(home.householdId);
    expect(await answer(remindRouteModule.POST(request('/v1/buyer/remind', { email: BUYER, lang: 'en', t: token })))).toStrictEqual(ACCEPTED);
    const row = await client.buyerMail.findFirstOrThrow({ where: { householdId: home.householdId }, select: { id: true } });
    await raw.query('UPDATE "BuyerMail" SET "confirmTokenHash" = $1 WHERE "id" = $2', [createHash('sha256').update('k'.repeat(43)).digest('base64url'), row.id]);
    const pressed = await answer(confirmRouteModule.POST(request(`/v1/buyer/confirm?t=${'k'.repeat(43)}`, '')));
    expect(pressed).toStrictEqual({ status: 200, body: { status: 'confirmed', lang: 'en' }, ...PAGE });
  });

  it('answers 503 on Vercel until step 34 adds a provider, naming no address or token in the log', async () => {
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    const { tv, home } = await seatedTv();
    const t = householdLink(home.householdId, Date.now() + HOUR, MAIL_SECRET);
    process.env.VERCEL = '1';
    resetMailSetup();
    const linked = await answer(mailLinkRouteModule.POST(request('/v1/licence/mail-link', { ...tvBody(tv), ...homeBody(home) })));
    const asked = await answer(remindRouteModule.POST(request('/v1/buyer/remind', { email: BUYER, lang: 'en', t })));
    const pressed = await answer(confirmRouteModule.POST(request(`/v1/buyer/confirm?t=${'k'.repeat(43)}`, '')));
    expect([linked, asked, pressed].map((got) => [got.status, got.body])).toStrictEqual([
      [503, { error: 'unavailable' }],
      [503, { error: 'unavailable' }],
      [503, { error: 'unavailable' }],
    ]);
    expect(linked.cors).toBe('*');
    expect(logged.some((line) => line.includes(BUYER) || line.includes(t) || line.includes(home.householdId))).toBe(false);
    expect(await rowsOf(home.householdId)).toStrictEqual([]);
  });

  it('answers 503 when the database fails, and logs only the error’s kind', async () => {
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    const failing = (): PrismaClient => {
      throw Object.assign(new Error(`${BUYER} lookup failed`), { code: 'P1001' });
    };
    const t = householdLink('h'.repeat(43), T0 + HOUR, MAIL_SECRET);
    const got = await answer(buyerMailRoute('remind', (d) => postBuyerRemind({ ...mailDeps(), ...d, db: failing }, request('/v1/buyer/remind', { email: BUYER, lang: 'en', t })), () => mailDeps()));
    expect([got.status, got.body]).toStrictEqual([503, { error: 'unavailable' }]);
    expect(logged).toStrictEqual(['buyer mail: remind failed (P1001)']);
  });
});
