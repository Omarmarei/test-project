import { createHash, randomBytes } from 'node:crypto';
import { householdKeys, licenceKeys, openSeatLabel, sealSeatLabel, sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicenceTokenDoc } from '@lablo/protocol';
import { LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema, licenceTokenResponseSchema, seatListResponseSchema } from '@lablo/protocol';
import { E2E_PAYMENTWALL_ENV } from '../test/web-db';
import { expect, sql, test } from './support';

/**
 * The licence over HTTP (RELAY steps 71b1, 71b2, 71c1 and 71c2) against `next start`: scripted TVs,
 * calling from a `file://` page's origin (`Origin: null`), check, redeem a voucher, make a
 * household, join it, list its seats and remove one, and buy two passes in the fake store; a
 * scripted Paymentwall licenses a household and refunds it, and pays and refunds a website order
 * whose code a TV redeems (step 78w2). The routes' own answers are
 * unit-tested against Postgres (apps/web/test/licence.web.test.ts, licence-household.web.test.ts,
 * licence-purchase.web.test.ts, licence-paymentwall.web.test.ts and sale.web.test.ts); this proves the built server
 * bundles the config, signs with the dev key and serves every route.
 */

const DEV_PUBLIC_KEY = toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey);
const WEEK = 7 * 86_400_000;

test('a TV checks its licence: a token signed with the dev key, and a row of hashes', async ({ request, address }) => {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const path = '/v1/licence/check';
  const from = { 'x-forwarded-for': address, origin: 'null' };
  const body = { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' };

  // The browser's preflight for a JSON POST.
  const preflight = await request.fetch(path, { method: 'OPTIONS', headers: { ...from, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  expect([preflight.status(), preflight.headers()['access-control-allow-origin'], preflight.headers()['access-control-allow-methods'], preflight.headers()['access-control-allow-headers']]).toStrictEqual([
    204,
    '*',
    'POST, OPTIONS',
    'content-type',
  ]);

  const started = Date.now();
  const first = await request.post(path, { headers: from, data: body });
  expect([first.status(), first.headers()['access-control-allow-origin'], first.headers()['cache-control']]).toStrictEqual([200, '*', 'no-store']);
  const token = licenceTokenResponseSchema.parse(await first.json());
  expect(verifyLicenceToken(token, [DEV_PUBLIC_KEY])).toBe(true);
  const doc = licenceTokenDocSchema.parse(JSON.parse(token.doc));
  // The bundled config has no licence policy yet (step 72 adds it): the lock is off.
  expect(doc).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 0, serverNow: doc.serverNow, expiresAt: doc.serverNow + WEEK });
  expect([doc.serverNow >= started - 60_000, doc.serverNow <= Date.now() + 60_000]).toStrictEqual([true, true]);

  // The row: the two hashes and the platform, and nowhere the id or the secret as sent.
  expect(await sql(`SELECT 1 FROM "Trial" WHERE "tvIdHash" = $1 AND "secretHash" = $2 AND "platform" = 'webos' AND "lockFrom" IS NULL`, [tv.tvIdHash, tokenHash(tv.secret)])).toBe(1);
  expect(await sql(`SELECT 1 FROM "Trial" WHERE row_to_json("Trial")::text LIKE $1 OR row_to_json("Trial")::text LIKE $2`, [`%${tv.tvId}%`, `%${tv.secret}%`])).toBe(0);

  // The next check answers a new token for the same row.
  const second = await request.post(path, { headers: from, data: { ...body, appVersion: '1.1.1' } });
  expect(second.status()).toBe(200);
  const again = licenceTokenDocSchema.parse(JSON.parse(licenceTokenResponseSchema.parse(await second.json()).doc));
  expect([again.tvIdHash, again.state, again.serverNow >= doc.serverNow]).toStrictEqual([tv.tvIdHash, 'exempt', true]);
  expect(await sql('SELECT 1 FROM "Trial" WHERE "tvIdHash" = $1', [tv.tvIdHash])).toBe(1);

  // Another TV's secret, and a body the protocol refuses.
  const other = licenceKeys(new Uint8Array(randomBytes(32)));
  const refused = await request.post(path, { headers: from, data: { ...body, secret: other.secret } });
  expect([refused.status(), await refused.json(), refused.headers()['access-control-allow-origin']]).toStrictEqual([401, { error: 'unauthorized' }, '*']);
  const bad = await request.post(path, { headers: from, data: { ...body, platform: 'android' } });
  expect([bad.status(), await bad.json()]).toStrictEqual([400, { error: 'bad_request' }]);
  // The desktop dev app's platform: taken outside Vercel (refused on Vercel, step 71b2).
  const desk = await request.post(path, { headers: from, data: { ...body, platform: 'browser' } });
  expect(desk.status()).toBe(200);
});

test('a TV redeems a voucher, makes a household with a second TV, lists its seats and removes one', async ({ request, address }) => {
  const from = { 'x-forwarded-for': address, origin: 'null' };
  const app = { platform: 'tizen', appVersion: '1.1.0' };
  const [one, two] = [licenceKeys(new Uint8Array(randomBytes(32))), licenceKeys(new Uint8Array(randomBytes(32)))];
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  const doc = async (answer: Awaited<ReturnType<typeof request.post>>): Promise<LicenceTokenDoc> => {
    expect([answer.status(), answer.headers()['access-control-allow-origin']]).toStrictEqual([200, '*']);
    const token = licenceTokenResponseSchema.parse(await answer.json());
    expect(verifyLicenceToken(token, [DEV_PUBLIC_KEY])).toBe(true);
    return licenceTokenDocSchema.parse(JSON.parse(token.doc));
  };

  // A voucher as the admin CLI will make it (step 71d): only its code's hash.
  const code = Array.from(randomBytes(12), (byte) => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[byte % 32]).join('');
  const codeHash = toBase64Url(sha256(utf8(code)));
  expect(await sql(`INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses") VALUES ($1, 'lifetime', 1, 0)`, [codeHash])).toBe(1);
  const preflight = await request.fetch('/v1/licence/redeem', { method: 'OPTIONS', headers: { ...from, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  expect([preflight.status(), preflight.headers()['access-control-allow-methods']]).toStrictEqual([204, 'POST, OPTIONS']);
  const redeemed = await doc(await request.post('/v1/licence/redeem', { headers: from, data: { tvId: one.tvId, secret: one.secret, ...app, code } }));
  expect([redeemed.tvIdHash, redeemed.state, redeemed.state === 'licensed' && redeemed.licence]).toStrictEqual([one.tvIdHash, 'licensed', { kind: 'lifetime' }]);
  expect(await sql(`SELECT 1 FROM "Voucher" WHERE "codeHash" = $1 AND "uses" = 1`, [codeHash])).toBe(1);
  const usedUp = await request.post('/v1/licence/redeem', { headers: from, data: { tvId: two.tvId, secret: two.secret, ...app, code } });
  expect([usedUp.status(), await usedUp.json()]).toStrictEqual([409, { error: 'conflict' }]);

  // The household: the first TV makes it (its licence moves there), the second joins and is licensed by it.
  const seat = (tv: typeof one, text: string) => ({ tvId: tv.tvId, secret: tv.secret, ...app, householdId: home.householdId, auth: home.auth, label: sealSeatLabel(text, home.labelKey) });
  expect(await doc(await request.post('/v1/licence/household', { headers: from, data: seat(one, 'Living room') }))).toMatchObject({ state: 'licensed', seats: 1 });
  expect(await doc(await request.post('/v1/licence/seat', { headers: from, data: seat(two, 'Bedroom') }))).toMatchObject({ tvIdHash: two.tvIdHash, state: 'licensed', seats: 2 });
  expect(await sql(`SELECT 1 FROM "Licence" WHERE "householdId" = $1 AND "tvIdHash" IS NULL AND "store" = 'voucher'`, [home.householdId])).toBe(1);
  expect(await sql(`SELECT 1 FROM "Household" WHERE "id" = $1 AND "authHash" = $2`, [home.householdId, tokenHash(home.auth)])).toBe(1);

  // The list, then the first TV's seat removed by the second.
  const proof = (tv: typeof one) => ({ tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth });
  const listed = await request.post('/v1/licence/seats', { headers: from, data: proof(two) });
  expect(listed.status()).toBe(200);
  const seats = seatListResponseSchema.parse(await listed.json()).seats;
  expect(seats.map((s) => [openSeatLabel(s.label, home.labelKey), s.self])).toStrictEqual([
    ['Living room', false],
    ['Bedroom', true],
  ]);
  const removed = await request.post('/v1/licence/seat/remove', { headers: from, data: { ...proof(two), seat: seats[0]!.seat } });
  expect(removed.status()).toBe(200);
  expect(seatListResponseSchema.parse(await removed.json()).seats.map((s) => s.self)).toStrictEqual([true]);
  expect(await doc(await request.post('/v1/licence/check', { headers: from, data: { tvId: one.tvId, secret: one.secret, ...app } }))).toMatchObject({ state: 'exempt', seats: 0 });
  // Neither the labels nor the code reach a row as text.
  expect(await sql(`SELECT 1 FROM "Seat" WHERE row_to_json("Seat")::text LIKE '%Bedroom%' OR row_to_json("Seat")::text LIKE $1`, [`%${home.auth}%`])).toBe(0);
  expect(await sql(`SELECT 1 FROM "Licence" WHERE row_to_json("Licence")::text LIKE $1`, [`%${code}%`])).toBe(0);
});

test('a TV buys two passes in the fake store: they stack; a Samsung purchase waits for its env (step 71c1)', async ({ request, address }) => {
  const from = { 'x-forwarded-for': address, origin: 'null' };
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  const proof = { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', householdId: home.householdId, auth: home.auth };
  const doc = async (answer: Awaited<ReturnType<typeof request.post>>): Promise<LicenceTokenDoc> => {
    expect([answer.status(), answer.headers()['access-control-allow-origin'], answer.headers()['cache-control']]).toStrictEqual([200, '*', 'no-store']);
    const token = licenceTokenResponseSchema.parse(await answer.json());
    expect(verifyLicenceToken(token, [DEV_PUBLIC_KEY])).toBe(true);
    return licenceTokenDocSchema.parse(JSON.parse(token.doc));
  };
  expect(await doc(await request.post('/v1/licence/household', { headers: from, data: { ...proof, label: sealSeatLabel('Living room', home.labelKey) } }))).toMatchObject({ seats: 1 });

  const preflight = await request.fetch('/v1/licence/purchase', { method: 'OPTIONS', headers: { ...from, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  expect([preflight.status(), preflight.headers()['access-control-allow-methods']]).toStrictEqual([204, 'POST, OPTIONS']);
  const receipt = (n: number) => `e2e-${tv.tvIdHash.slice(0, 8)}-${n}`;
  const buy = (n: number, store = 'fake') => request.post('/v1/licence/purchase', { headers: from, data: { ...proof, country: 'US', store, product: 'pass', receipt: receipt(n) } });

  const first = await doc(await buy(1));
  expect(first.state === 'licensed' && first.licence).toStrictEqual({ kind: 'pass', until: first.serverNow + 365 * 86_400_000 });
  // The second pass adds a year to the first's end; the same receipt again adds nothing.
  const second = await doc(await buy(2));
  const until = second.state === 'licensed' && second.licence.kind === 'pass' ? second.licence.until : 0;
  expect(until - first.serverNow).toBeGreaterThanOrEqual(2 * 365 * 86_400_000);
  expect(until - first.serverNow).toBeLessThan(2 * 365 * 86_400_000 + 600_000);
  expect(await doc(await buy(2))).toMatchObject({ licence: { kind: 'pass', until } });
  expect(await sql(`SELECT 1 FROM "Licence" WHERE "householdId" = $1 AND "store" = 'fake' AND "kind" = 'pass'`, [home.householdId])).toBe(2);
  // Kept only as hashes.
  expect(await sql(`SELECT 1 FROM "Licence" WHERE row_to_json("Licence")::text LIKE $1`, [`%${receipt(1)}%`])).toBe(0);
  expect(await sql(`SELECT 1 FROM "Licence" WHERE "receiptHash" = $1`, [toBase64Url(sha256(utf8(receipt(1))))])).toBe(1);

  // No Samsung env on this server: a Samsung purchase answers 503 and writes nothing; a bad country is a 400.
  const samsung = await buy(3, 'samsung');
  expect([samsung.status(), await samsung.json(), samsung.headers()['access-control-allow-origin']]).toStrictEqual([503, { error: 'unavailable' }, '*']);
  const lower = await request.post('/v1/licence/purchase', { headers: from, data: { ...proof, country: 'us', store: 'fake', product: 'pass', receipt: receipt(4) } });
  expect([lower.status(), await lower.json()]).toStrictEqual([400, { error: 'bad_request' }]);
  expect(await sql(`SELECT 1 FROM "Licence" WHERE "householdId" = $1`, [home.householdId])).toBe(2);
});

test('Paymentwall’s pingback licenses the household, then refunds it (step 71c2)', async ({ request, address }) => {
  const from = { 'x-forwarded-for': address, origin: 'null' };
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  const check = { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' };
  const stateOf = async (): Promise<LicenceTokenDoc> => {
    const answer = await request.post('/v1/licence/check', { headers: from, data: check });
    expect(answer.status()).toBe(200);
    const token = licenceTokenResponseSchema.parse(await answer.json());
    expect(verifyLicenceToken(token, [DEV_PUBLIC_KEY])).toBe(true);
    return licenceTokenDocSchema.parse(JSON.parse(token.doc));
  };
  const made = await request.post('/v1/licence/household', { headers: from, data: { ...check, householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) } });
  expect(made.status()).toBe(200);

  // Signed as Paymentwall signs version 3, with the e2e server's made-up secret; sent as Paymentwall sends it:
  // the uid as the LG sends it (the household id's bytes in hex), and a purchase with what was paid (step 75a1).
  const ref = `b${tv.tvIdHash.slice(0, 10)}`;
  const uid = Buffer.from(home.householdId, 'base64url').toString('hex');
  const pingback = (type: string, secret: string = E2E_PAYMENTWALL_ENV.PAYMENTWALL_SECRET_KEY, extra: Record<string, string> = {}) => {
    const paid: Record<string, string> = type === '0' ? { REVENUE_PAYMENT: '49.99' } : {};
    const values: Record<string, string> = { uid, goodsid: 'LABLO_LIFETIME', slength: '', speriod: '', type, ref, sign_version: '3', ...paid, ...extra };
    const base = Object.keys(values)
      .sort()
      .map((name) => `${name}=${values[name]}`)
      .join('');
    const sig = createHash('sha256').update(base + secret, 'utf8').digest('hex');
    return request.get(`/v1/licence/paymentwall?${new URLSearchParams({ ...values, sig }).toString()}`, { headers: { 'x-forwarded-for': address } });
  };
  const ok = async (answer: Awaited<ReturnType<typeof request.get>>): Promise<void> => {
    expect([answer.status(), await answer.text(), answer.headers()['content-type'], answer.headers()['cache-control'], answer.headers()['access-control-allow-origin']]).toStrictEqual([
      200,
      'OK',
      'text/plain; charset=utf-8',
      'no-store',
      undefined,
    ]);
  };

  // Another secret is refused; nothing is written.
  const forged = await pingback('0', 'not-the-secret-key');
  expect([forged.status(), await forged.json()]).toStrictEqual([401, { error: 'unauthorized' }]);
  expect(await stateOf()).toMatchObject({ state: 'exempt' });
  // Paid under lifetime's floor: refused, nothing written.
  const cheap = await pingback('0', undefined, { REVENUE_PAYMENT: '0.30' });
  expect([cheap.status(), await cheap.json()]).toStrictEqual([400, { error: 'bad_request' }]);
  expect(await stateOf()).toMatchObject({ state: 'exempt' });

  await ok(await pingback('0'));
  expect(await stateOf()).toMatchObject({ state: 'licensed', licence: { kind: 'lifetime' } });
  // Resent: counted once. A value with a space and a plus reaches the signature decoded, as PHP's $_GET reads it.
  await ok(await pingback('0', undefined, { REVENUE: '9.99 USD+tax' }));
  expect(await sql(`SELECT 1 FROM "Licence" WHERE "householdId" = $1 AND "store" = 'paymentwall'`, [home.householdId])).toBe(1);

  await ok(await pingback('2', undefined, { reason: '9' }));
  expect(await stateOf()).toMatchObject({ state: 'exempt' });
  expect(await sql(`SELECT 1 FROM "Licence" WHERE "householdId" = $1 AND "refundedAt" IS NOT NULL AND "receiptHash" = $2`, [home.householdId, toBase64Url(sha256(utf8(ref)))])).toBe(1);
  expect(await sql(`SELECT 1 FROM "Licence" WHERE row_to_json("Licence")::text LIKE $1`, [`%${ref}%`])).toBe(0);
});

test('a website order: its code is unknown until Paymentwall’s pingback pays it, a TV redeems it for life, and the refund closes it (step 78w2)', async ({ request, address }) => {
  // The buy page's calls: same origin, so no CORS header; priced by the geo header's country.
  const ordered = await request.post('/v1/licence/order', { headers: { 'x-forwarded-for': address, 'x-vercel-ip-country': 'SA' }, data: { product: 'lifetime', lang: 'ar' } });
  expect([ordered.status(), ordered.headers()['cache-control'], ordered.headers()['access-control-allow-origin']]).toStrictEqual([201, 'no-store', undefined]);
  const order = (await ordered.json()) as { order: string; code: string; amount: string; currency: string; widget: string };
  expect(order).toMatchObject({ amount: '185.00', currency: 'SAR' });
  const widget = new URL(order.widget);
  expect(`${widget.origin}${widget.pathname}`).toBe('https://api.paymentwall.com/api/subscription');
  expect([widget.searchParams.get('key'), widget.searchParams.get('uid'), widget.searchParams.get('ag_external_id'), widget.searchParams.get('lang')]).toStrictEqual([E2E_PAYMENTWALL_ENV.PAYMENTWALL_PROJECT_KEY, order.order, 'LABLO_LIFETIME', 'ar']);
  const back = new URL(widget.searchParams.get('success_url')!);
  expect(`${back.pathname}${back.search}`).toBe(`/buy?order=${order.order}&lang=ar`);
  const state = async (): Promise<unknown> => {
    const answer = await request.get(`/v1/licence/order/${order.order}`, { headers: { 'x-forwarded-for': address } });
    expect([answer.status(), answer.headers()['access-control-allow-origin']]).toStrictEqual([200, undefined]);
    return ((await answer.json()) as { state: unknown }).state;
  };
  expect(await state()).toBe('pending');

  const from = { 'x-forwarded-for': address, origin: 'null' };
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const check = { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' };
  const stateOf = async (): Promise<LicenceTokenDoc> => {
    const answer = await request.post('/v1/licence/check', { headers: from, data: check });
    expect(answer.status()).toBe(200);
    const token = licenceTokenResponseSchema.parse(await answer.json());
    expect(verifyLicenceToken(token, [DEV_PUBLIC_KEY])).toBe(true);
    return licenceTokenDocSchema.parse(JSON.parse(token.doc));
  };
  const redeem = async (keys = tv): Promise<number> => (await request.post('/v1/licence/redeem', { headers: from, data: { tvId: keys.tvId, secret: keys.secret, platform: 'webos', appVersion: '1.1.0', code: order.code } })).status();
  // Unpaid: the code is no voucher yet.
  expect(await redeem()).toBe(404);

  // Signed as Paymentwall signs version 3, with the e2e server's made-up secret; the uid is the order's.
  const ref = `b${order.order.slice(1, 11)}`;
  const pingback = (type: string, extra: Record<string, string> = {}) => {
    const paid: Record<string, string> = type === '0' ? { REVENUE_PAYMENT: '49.99' } : {};
    const values: Record<string, string> = { uid: order.order, goodsid: 'LABLO_LIFETIME', slength: '', speriod: '', type, ref, sign_version: '3', ...paid, ...extra };
    const base = Object.keys(values)
      .sort()
      .map((name) => `${name}=${values[name]}`)
      .join('');
    const sig = createHash('sha256').update(base + E2E_PAYMENTWALL_ENV.PAYMENTWALL_SECRET_KEY, 'utf8').digest('hex');
    return request.get(`/v1/licence/paymentwall?${new URLSearchParams({ ...values, sig }).toString()}`, { headers: { 'x-forwarded-for': address } });
  };
  const paid = await pingback('0');
  expect([paid.status(), await paid.text()]).toStrictEqual([200, 'OK']);
  expect(await state()).toBe('paid');
  expect(await redeem()).toBe(200);
  expect(await stateOf()).toMatchObject({ state: 'licensed', licence: { kind: 'lifetime' } });

  const refunded = await pingback('2', { reason: '1' });
  expect([refunded.status(), await refunded.text()]).toStrictEqual([200, 'OK']);
  expect(await state()).toBe('refunded');
  expect((await stateOf()).state).not.toBe('licensed');
  // Closed: another TV finds it used.
  expect(await redeem(licenceKeys(new Uint8Array(randomBytes(32))))).toBe(409);
  // The rows hold hashes only.
  for (const table of ['WebOrder', 'Voucher', 'Licence']) expect(await sql(`SELECT 1 FROM "${table}" WHERE row_to_json("${table}")::text LIKE $1 OR row_to_json("${table}")::text LIKE $2`, [`%${order.code}%`, `%${ref}%`]), table).toBe(0);
  expect(await sql(`SELECT 1 FROM "WebOrder" WHERE "id" = $1 AND "refHash" = $2 AND "paidAt" IS NOT NULL AND "refundedAt" IS NOT NULL`, [order.order, toBase64Url(sha256(utf8(ref)))])).toBe(1);
});
