import { sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import { LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema } from '@lablo/protocol/licence';
import { describe, expect, it } from 'vitest';
import { LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LicenceStandIn, devLicenceTokenKey, licencePath, lockingLicence } from './licence-stand-in';

// RELAY step 72b: the e2e's stand-in for apps/web's `POST /v1/licence/check`.

const DAY = 86_400_000;
const NOW = Date.UTC(2027, 0, 12, 9, 0, 0);
const TV_ID = toBase64Url(new Uint8Array(32).fill(7));
const SECRET = toBase64Url(new Uint8Array(32).fill(9));
const body = (fields: Record<string, unknown> = {}) => new TextEncoder().encode(JSON.stringify({ tvId: TV_ID, secret: SECRET, platform: 'browser', appVersion: '1.1.0', ...fields }));

describe('LicenceStandIn', () => {
  it('names its path and the dev licence key, as the dev server signs with', () => {
    expect(LICENCE_CHECK_PATH).toBe('/v1/licence/check');
    expect(devLicenceTokenKey()).toBe(toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey));
    // The key the bundled dev config lists (config/config.json, step 72a).
    expect(devLicenceTokenKey()).toBe('c_8rcVjpCzxLV6y0PHmZI1R60164-8En0aNTuXXuiV4');
  });

  it('gives a locking licence block for a config: one rule for every TV, its days, the dev key', () => {
    expect(lockingLicence(12, NOW)).toEqual({ rules: [{ id: 'e2e-lock', match: {}, lock: true, from: NOW }], trialDays: 12, graceDays: 7, tokenKeys: [devLicenceTokenKey()] });
    expect(lockingLicence(42, NOW, 0).graceDays).toBe(0);
  });

  it('answers 503 until the test gives an answer, keeping each request’s body', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const answer = await standIn.answer('POST', LICENCE_CHECK_PATH, body());
    expect(answer.status).toBe(503);
    expect(answer.headers['access-control-allow-origin']).toBe('*');
    expect(standIn.requests).toEqual([{ path: LICENCE_CHECK_PATH, body: JSON.parse(new TextDecoder().decode(body())), status: 503 }]);
  });

  it('answers a token for the asking TV, signed with the dev licence key, holding a week', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    standIn.next = { state: 'licensed', licence: { kind: 'pass', until: NOW + 3 * DAY }, seats: 2 };
    const answer = await standIn.answer('POST', LICENCE_CHECK_PATH, body());
    expect(answer.status).toBe(200);
    const token = JSON.parse(String(answer.body)) as { doc: string; sig: string };
    expect(verifyLicenceToken(token, [devLicenceTokenKey()])).toBe(true);
    expect(licenceTokenDocSchema.parse(JSON.parse(token.doc))).toEqual({
      v: 1,
      tvIdHash: tokenHash(TV_ID),
      state: 'licensed',
      licence: { kind: 'pass', until: NOW + 3 * DAY },
      seats: 2,
      serverNow: NOW,
      expiresAt: NOW + 7 * DAY,
    });
    // A trial's end, and a token's hold of the test's.
    standIn.next = { state: 'trial', trialEnds: NOW + DAY, holdMs: 2000 };
    const trial = JSON.parse(JSON.parse(String((await standIn.answer('POST', LICENCE_CHECK_PATH, body())).body)).doc);
    expect(trial).toEqual({ v: 1, tvIdHash: tokenHash(TV_ID), state: 'trial', trialEnds: NOW + DAY, seats: 0, serverNow: NOW, expiresAt: NOW + 2000 });
  });

  it('signs at the server’s time the answer names (step 72d: a token from days ago, or a server whose clock agrees with a TV’s set on), its hold from then', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const doc = async () => JSON.parse(JSON.parse(String((await standIn.answer('POST', LICENCE_CHECK_PATH, body())).body)).doc) as Record<string, unknown>;
    standIn.next = { state: 'trial', trialEnds: NOW + 30 * DAY, at: NOW - 9 * DAY };
    expect(await doc()).toMatchObject({ state: 'trial', serverNow: NOW - 9 * DAY, expiresAt: NOW - 2 * DAY });
    standIn.next = { state: 'locked', at: NOW + 40 * DAY, holdMs: 5000 };
    expect(await doc()).toMatchObject({ state: 'locked', serverNow: NOW + 40 * DAY, expiresAt: NOW + 40 * DAY + 5000 });
  });

  it('answers a status the test gives, and refuses a body that isn’t a check', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    standIn.next = { status: 429 };
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body())).status).toBe(429);
    standIn.next = { state: 'exempt' };
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, new TextEncoder().encode('{"tvId":1}'))).status).toBe(400);
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, new TextEncoder().encode('nope'))).status).toBe(400);
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body({ extra: 1 }))).status).toBe(400);
    expect((await standIn.answer('GET', LICENCE_CHECK_PATH, new Uint8Array())).status).toBe(405);
  });

  it('answers the household’s create (step 73a): its seven fields, a token with one seat unless it names its seats; 503 until the test gives one', async () => {
    expect(LICENCE_HOUSEHOLD_PATH).toBe('/v1/licence/household');
    expect([licencePath(LICENCE_CHECK_PATH), licencePath(LICENCE_HOUSEHOLD_PATH + '?x=1'), licencePath('/v1/licence/seat')]).toEqual([true, true, false]);
    const standIn = new LicenceStandIn(() => NOW);
    const id = toBase64Url(new Uint8Array(32).fill(3));
    const create = (fields: Record<string, unknown> = {}) => body({ householdId: id, auth: id, label: { nonce: toBase64Url(new Uint8Array(24)), ct: toBase64Url(new Uint8Array(20)) }, ...fields });
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, create())).status).toBe(503);
    standIn.household = { state: 'trial', trialEnds: NOW + DAY };
    // The check's answer stays its own.
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body())).status).toBe(503);
    const made = await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, create());
    expect(made.status).toBe(200);
    expect(JSON.parse(JSON.parse(String(made.body)).doc)).toMatchObject({ tvIdHash: tokenHash(TV_ID), state: 'trial', seats: 1 });
    standIn.household = { state: 'exempt', seats: 3 };
    expect(JSON.parse(JSON.parse(String((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, create())).body)).doc)).toMatchObject({ state: 'exempt', seats: 3 });
    standIn.household = { status: 409 };
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, create())).status).toBe(409);
    // A body that isn't exactly the create's: a check's, an extra field, a label in the clear.
    standIn.household = { state: 'exempt' };
    for (const bad of [body(), create({ extra: 1 }), create({ label: 'LG' })]) expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, bad)).status).toBe(400);
    expect(standIn.requests.map((r) => [r.path, r.status])).toEqual([
      [LICENCE_HOUSEHOLD_PATH, 503],
      [LICENCE_CHECK_PATH, 503],
      [LICENCE_HOUSEHOLD_PATH, 200],
      [LICENCE_HOUSEHOLD_PATH, 200],
      [LICENCE_HOUSEHOLD_PATH, 409],
      [LICENCE_HOUSEHOLD_PATH, 400],
      [LICENCE_HOUSEHOLD_PATH, 400],
      [LICENCE_HOUSEHOLD_PATH, 400],
    ]);
  });

  it('answers the TV’s preflight', async () => {
    const answer = await new LicenceStandIn(() => NOW).answer('OPTIONS', LICENCE_CHECK_PATH, new Uint8Array());
    expect(answer.status).toBe(204);
    expect(answer.headers).toMatchObject({ 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' });
  });
});
