import { randomBytes } from 'node:crypto';
import { householdKeys, licenceKeys, openSeatLabel, sealSeatLabel, sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicenceTokenDoc } from '@lablo/protocol';
import { LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema, licenceTokenResponseSchema, seatListResponseSchema } from '@lablo/protocol';
import { expect, sql, test } from './support';

/**
 * The licence over HTTP (RELAY steps 71b1, 71b2 and 71c1) against `next start`: scripted TVs, calling
 * from a `file://` page's origin (`Origin: null`), check, redeem a voucher, make a household, join
 * it, list its seats and remove one, and buy two passes in the fake store. The routes' own answers
 * are unit-tested against Postgres (apps/web/test/licence.web.test.ts, licence-household.web.test.ts
 * and licence-purchase.web.test.ts); this proves the built server bundles the config, signs with the
 * dev key and serves every route.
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
