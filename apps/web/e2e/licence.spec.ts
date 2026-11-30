import { randomBytes } from 'node:crypto';
import { licenceKeys, sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import { LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import { expect, sql, test } from './support';

/**
 * The licence check over HTTP (RELAY step 71b1) against `next start`: a scripted TV, calling from
 * a `file://` page's origin (`Origin: null`), checks twice and is refused with another secret.
 * The route's own answers are unit-tested against Postgres (apps/web/test/licence.web.test.ts);
 * this proves the built server bundles the config, signs with the dev key and serves them.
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
  const bad = await request.post(path, { headers: from, data: { ...body, platform: 'browser' } });
  expect([bad.status(), await bad.json()]).toStrictEqual([400, { error: 'bad_request' }]);
});
