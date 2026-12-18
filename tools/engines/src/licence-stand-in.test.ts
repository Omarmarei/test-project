import { createHmac } from 'node:crypto';
import { sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import { LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema, samsungListResponseSchema } from '@lablo/protocol/licence';
import { describe, expect, it } from 'vitest';
import { LICENCE_CHECK_PATH, LICENCE_HOUSEHOLD_PATH, LICENCE_PAYMENT_PATH, LICENCE_PURCHASE_PATH, LICENCE_REDEEM_PATH, LICENCE_REFUND_PATH, LICENCE_SAMSUNG_PATH, LICENCE_SEATS_PATH, LICENCE_SEAT_PATH, LICENCE_SEAT_REMOVE_PATH, LicenceStandIn, STAND_IN_SAMSUNG, devLicenceTokenKey, licencePath, lockingLicence, samsungCheckValue } from './licence-stand-in';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';

/** What the box beside the pay button agreed to (legal Task 10). */
const AGREED = { agreed: { version: TERMS_VERSION, lang: 'en', at: 0 } };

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
    // The dev licence key, as packages/crypto's vectors have it (the committed config listed it until
    // step 34; the e2e's configs list it themselves).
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

  it('sends the code’s holding the test gives (`codeLicence`, step 90b3) in any state, and none by default', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const doc = async () => licenceTokenDocSchema.parse(JSON.parse(JSON.parse(String((await standIn.answer('POST', LICENCE_CHECK_PATH, body())).body)).doc));
    standIn.next = { state: 'trial', trialEnds: NOW + DAY, seats: 2, codeLicence: { kind: 'one', ones: 2 } };
    expect(await doc()).toMatchObject({ state: 'trial', seats: 2, codeLicence: { kind: 'one', ones: 2 } });
    standIn.next = { state: 'locked', codeLicence: { kind: 'one', ones: 1 } };
    expect(await doc()).toMatchObject({ state: 'locked', codeLicence: { kind: 'one', ones: 1 } });
    standIn.next = { state: 'locked' };
    expect(await doc()).not.toHaveProperty('codeLicence');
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

  it('takes the store’s country and what the TV agreed to in a check as the server does, keeping them in the request; no other request may bring them', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    standIn.next = { state: 'exempt' };
    const said = { version: '2026-12-16', lang: 'ar', at: NOW };
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body({ storeCountry: 'EG', agreed: said, abroad: said }))).status).toBe(200);
    expect(standIn.requests[0]!.body).toMatchObject({ storeCountry: 'EG', agreed: said, abroad: said });
    for (const bad of [{ storeCountry: 'eg' }, { agreed: { ...said, version: '1' } }, { agreed: true }, { abroad: { ...said, lang: 'de' } }, { agreed: said, extra: 1 }]) {
      expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body(bad))).status, JSON.stringify(bad)).toBe(400);
    }
    standIn.redeem = { state: 'locked' };
    standIn.voucher('K7Q2M9XW4HTB', { kind: 'home' });
    expect((await standIn.answer('POST', LICENCE_REDEEM_PATH, body({ code: 'K7Q2M9XW4HTB', agreed: said }))).status).toBe(400);
  });

  it('takes a TV with no free trial’s `"trial":false` (step 78x1b) as the server does, keeping it in the request; a `trial` that isn’t true or false is refused', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    standIn.next = { state: 'locked' };
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body({ trial: false }))).status).toBe(200);
    expect(standIn.requests[0]!.body).toMatchObject({ trial: false });
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body({ trial: true }))).status).toBe(200);
    for (const bad of ['no', 0, null]) expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body({ trial: bad }))).status, String(bad)).toBe(400);
    // Still exactly the check's fields besides it.
    expect((await standIn.answer('POST', LICENCE_CHECK_PATH, body({ trial: false, extra: 1 }))).status).toBe(400);
    // The other requests that answer a token: a create, a voucher.
    const id = toBase64Url(new Uint8Array(32).fill(3));
    standIn.household = { state: 'locked' };
    const label = { nonce: toBase64Url(new Uint8Array(24)), ct: toBase64Url(new Uint8Array(20)) };
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, body({ householdId: id, auth: id, label, trial: false }))).status).toBe(200);
    standIn.redeem = { state: 'locked' };
    standIn.voucher('K7Q2M9XW4HTB', { kind: 'home' });
    expect((await standIn.answer('POST', LICENCE_REDEEM_PATH, body({ code: 'K7Q2M9XW4HTB', trial: false }))).status).toBe(200);
  });

  it('answers the household’s create (step 73a): its seven fields, a token with one seat unless it names its seats; 503 until the test gives one', async () => {
    expect(LICENCE_HOUSEHOLD_PATH).toBe('/v1/licence/household');
    expect([licencePath(LICENCE_CHECK_PATH), licencePath(LICENCE_HOUSEHOLD_PATH + '?x=1'), licencePath('/v1/licence/paymentwall')]).toEqual([true, true, false]);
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

  it('keeps the households (step 73b1): a create seats the TV; the join, the list and the removal as the server answers them', async () => {
    expect([LICENCE_SEAT_PATH, LICENCE_SEATS_PATH, LICENCE_SEAT_REMOVE_PATH]).toEqual(['/v1/licence/seat', '/v1/licence/seats', '/v1/licence/seat/remove']);
    expect([licencePath(LICENCE_SEAT_PATH), licencePath(LICENCE_SEATS_PATH), licencePath(LICENCE_SEAT_REMOVE_PATH)]).toEqual([true, true, true]);
    const standIn = new LicenceStandIn(() => NOW);
    const home = toBase64Url(new Uint8Array(32).fill(3));
    const auth = toBase64Url(new Uint8Array(32).fill(4));
    const other = toBase64Url(new Uint8Array(32).fill(5));
    const second = toBase64Url(new Uint8Array(32).fill(8));
    const label = (n: number) => ({ nonce: toBase64Url(new Uint8Array(24).fill(n)), ct: toBase64Url(new Uint8Array(20).fill(n)) });
    const seatBody = (tvId: string, fields: Record<string, unknown> = {}) => new TextEncoder().encode(JSON.stringify({ tvId, secret: SECRET, platform: 'browser', appVersion: '1.1.0', householdId: home, auth, label: label(1), ...fields }));
    const listBody = (tvId: string, fields: Record<string, unknown> = {}) => new TextEncoder().encode(JSON.stringify({ tvId, secret: SECRET, householdId: home, auth, ...fields }));
    const parse = (answer: { body: unknown }) => JSON.parse(String(answer.body)) as { seats: { seat: string; label: unknown; self: boolean; addedAt: number }[] };
    const doc = (answer: { body: unknown }) => JSON.parse((JSON.parse(String(answer.body)) as { doc: string }).doc) as { seats: number };

    // A join on a household nobody made: 404; no TV seated.
    standIn.household = { state: 'trial', trialEnds: NOW + DAY };
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second))).status).toBe(404);
    // The create makes it and seats the first TV.
    const made = await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(TV_ID));
    expect([made.status, doc(made).seats]).toEqual([200, 1]);
    // Another `auth` for it: 401, for a create and a join.
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(second, { auth: other }))).status).toBe(401);
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second, { auth: other }))).status).toBe(401);
    // The join: `household`'s answer by default, the seats counted; `join` answers it when set.
    const joined = await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second, { label: label(2) }));
    expect([joined.status, doc(joined).seats]).toEqual([200, 2]);
    standIn.join = { status: 503 };
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second))).status).toBe(503);
    standIn.join = null;
    // The same TV again: its new label, no new seat.
    expect(doc(await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second, { label: label(6) }))).seats).toBe(2);
    // The list for the asking TV, in the order they came; a TV the test added.
    const added = standIn.seat(home, auth, label(7), NOW + 1);
    const list = await standIn.answer('POST', LICENCE_SEATS_PATH, listBody(second));
    expect(list.status).toBe(200);
    expect(parse(list).seats.map((one) => [one.label, one.self])).toEqual([
      [label(1), false],
      [label(6), true],
      [label(7), false],
    ]);
    // `covered` (step 96m2), as a seated TV is licensed: none with no licence; the household's covers
    // all; else a TV's own (a voucher's), never a TV the test added.
    const covered = async () => (JSON.parse(String((await standIn.answer('POST', LICENCE_SEATS_PATH, listBody(second))).body)) as { seats: { covered: unknown }[] }).seats.map((one) => one.covered);
    expect(await covered()).toEqual([false, false, false]);
    standIn.licensed(home, { kind: 'home' });
    expect(await covered()).toEqual([true, true, true]);
    standIn.licensed(home, null);
    standIn.tvLicences.set(second, { kind: 'one' });
    expect(await covered()).toEqual([false, true, false]);
    standIn.tvLicences.clear();
    // Full at five: a sixth TV is refused (409); so is a TV seated in another household.
    standIn.seat(home, auth, label(8));
    standIn.seat(home, auth, label(9));
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(other))).status).toBe(409);
    const away = toBase64Url(new Uint8Array(32).fill(11));
    standIn.seat(away, auth, label(1));
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(TV_ID, { householdId: away }))).status).toBe(409);
    // A check from a seated TV counts its household's seats unless the answer names them.
    standIn.next = { state: 'trial', trialEnds: NOW + DAY };
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body({ tvId: second }))).seats).toBe(5);
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body({ tvId: other }))).seats).toBe(0);
    standIn.next = { state: 'trial', trialEnds: NOW + DAY, seats: 2 };
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body({ tvId: second }))).seats).toBe(2);
    // The removal answers the list; an unknown seat, household or TV, another auth, a body that isn't one.
    const removed = await standIn.answer('POST', LICENCE_SEAT_REMOVE_PATH, listBody(second, { seat: added.seat }));
    expect([removed.status, parse(removed).seats.length]).toEqual([200, 4]);
    expect((await standIn.answer('POST', LICENCE_SEAT_REMOVE_PATH, listBody(second, { seat: added.seat }))).status).toBe(404);
    expect((await standIn.answer('POST', LICENCE_SEATS_PATH, listBody(second, { householdId: other }))).status).toBe(404);
    expect((await standIn.answer('POST', LICENCE_SEATS_PATH, listBody(second, { auth: other }))).status).toBe(401);
    expect((await standIn.answer('POST', LICENCE_SEATS_PATH, listBody(toBase64Url(new Uint8Array(32).fill(12))))).status).toBe(401);
    for (const bad of [listBody(second, { extra: 1 }), listBody(second, { seat: added.seat }), seatBody(second)]) expect((await standIn.answer('POST', LICENCE_SEATS_PATH, bad)).status).toBe(400);
    expect((await standIn.answer('POST', LICENCE_SEAT_REMOVE_PATH, listBody(second))).status).toBe(400);
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, listBody(second))).status).toBe(400);
  });

  it('caps a household’s removals as the server does (step 78x4): five in 30 days, then 409 with when one more is allowed', async () => {
    let now = NOW;
    const standIn = new LicenceStandIn(() => now);
    const home = toBase64Url(new Uint8Array(32).fill(3));
    const auth = toBase64Url(new Uint8Array(32).fill(4));
    const label = { nonce: toBase64Url(new Uint8Array(24).fill(1)), ct: toBase64Url(new Uint8Array(20).fill(1)) };
    standIn.household = { state: 'trial', trialEnds: NOW + DAY };
    const made = await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, new TextEncoder().encode(JSON.stringify({ tvId: TV_ID, secret: SECRET, platform: 'browser', appVersion: '1.1.0', householdId: home, auth, label })));
    expect(made.status).toBe(200);
    const remove = (seat: string) => standIn.answer('POST', LICENCE_SEAT_REMOVE_PATH, new TextEncoder().encode(JSON.stringify({ tvId: TV_ID, secret: SECRET, householdId: home, auth, seat })));
    for (let day = 0; day < 5; day++) {
      now = NOW + day * DAY;
      expect((await remove(standIn.seat(home, auth, label).seat)).status).toBe(200);
    }
    now = NOW + 29 * DAY;
    const other = standIn.seat(home, auth, label).seat;
    expect(await remove(other)).toMatchObject({ status: 409, body: JSON.stringify({ error: 'conflict', until: NOW + 30 * DAY }) });
    expect(standIn.households.get(home)!.seats).toHaveLength(2);
    now = NOW + 30 * DAY;
    expect((await remove(other)).status).toBe(200);
    expect(standIn.households.get(home)!.removals).toEqual([1, 2, 3, 4, 30].map((day) => NOW + day * DAY));
  });

  it('answers a household’s licence to its seated TVs (step 73c, as the server’s tokenFor); a TV with no seat gets `next`', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const home = toBase64Url(new Uint8Array(32).fill(3));
    const auth = toBase64Url(new Uint8Array(32).fill(4));
    const second = toBase64Url(new Uint8Array(32).fill(8));
    const label = { nonce: toBase64Url(new Uint8Array(24).fill(1)), ct: toBase64Url(new Uint8Array(20).fill(1)) };
    const seatBody = (tvId: string) => new TextEncoder().encode(JSON.stringify({ tvId, secret: SECRET, platform: 'browser', appVersion: '1.1.0', householdId: home, auth, label }));
    const check = (tvId: string) => standIn.answer('POST', LICENCE_CHECK_PATH, body({ tvId }));
    const doc = (answer: { body: unknown }) => JSON.parse((JSON.parse(String(answer.body)) as { doc: string }).doc) as Record<string, unknown>;
    const homeLicence = { kind: 'home' } as const;

    standIn.household = { state: 'trial', trialEnds: NOW + DAY };
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(TV_ID))).status).toBe(200);
    standIn.next = { state: 'locked' };
    // No licence yet: `next` for every TV, the seats counted for a seated one.
    expect(doc(await check(TV_ID))).toMatchObject({ state: 'locked', seats: 1 });
    expect(standIn.households.get(home)?.licence ?? null).toBeNull();

    standIn.licensed(home, homeLicence);
    // The seated TV: `licensed` with the household's licence, the seats counted, signed as any answer.
    expect(doc(await check(TV_ID))).toEqual({ v: 1, tvIdHash: tokenHash(TV_ID), state: 'licensed', licence: homeLicence, seats: 1, serverNow: NOW, expiresAt: NOW + 7 * DAY });
    // A TV with no seat: `next`, no seats.
    expect(doc(await check(second))).toEqual({ v: 1, tvIdHash: tokenHash(second), state: 'locked', seats: 0, serverNow: NOW, expiresAt: NOW + 7 * DAY });
    // Its join: the household's licence over `join`'s state, two seats.
    standIn.join = { state: 'trial', trialEnds: NOW + DAY };
    const joined = await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second));
    expect([joined.status, doc(joined)]).toEqual([200, { v: 1, tvIdHash: tokenHash(second), state: 'licensed', licence: homeLicence, seats: 2, serverNow: NOW, expiresAt: NOW + 7 * DAY }]);
    // A create (the same TV again, its label renewed) too.
    expect(doc(await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(TV_ID)))).toMatchObject({ state: 'licensed', licence: homeLicence, seats: 2 });
    // The answer's named seats, hold and time stay.
    standIn.next = { state: 'exempt', seats: 4, holdMs: 1000, at: NOW - DAY };
    expect(doc(await check(second))).toEqual({ v: 1, tvIdHash: tokenHash(second), state: 'licensed', licence: homeLicence, seats: 4, serverNow: NOW - DAY, expiresAt: NOW - DAY + 1000 });
    // A One (decision 20): the stand-in gives the household's licence to each seated TV; which TV a
    // One covers is the server's `codeCover` (apps/web's tests).
    standIn.licensed(home, { kind: 'one' });
    standIn.next = { state: 'locked' };
    for (const tv of [TV_ID, second]) expect(doc(await check(tv)), tv).toEqual({ v: 1, tvIdHash: tokenHash(tv), state: 'licensed', licence: { kind: 'one' }, seats: 2, serverNow: NOW, expiresAt: NOW + 7 * DAY });
    // A pass (a voucher's).
    const pass = { kind: 'pass', until: NOW + 30 * DAY } as const;
    standIn.licensed(home, pass);
    standIn.next = { state: 'trial', trialEnds: NOW + DAY };
    expect(doc(await check(TV_ID))).toMatchObject({ state: 'licensed', licence: pass, seats: 2 });
    // The server down stays down: no answer yet, or a status.
    standIn.next = null;
    expect((await check(TV_ID)).status).toBe(503);
    standIn.next = { status: 500 };
    expect((await check(TV_ID)).status).toBe(500);
    standIn.join = { status: 502 };
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, seatBody(second))).status).toBe(502);

    // The second TV removed: its own answer again, at its next check; the first keeps the licence.
    standIn.next = { state: 'locked' };
    const seat = standIn.households.get(home)!.seats.find((one) => one.tvId === second)!.seat;
    const listBody = new TextEncoder().encode(JSON.stringify({ tvId: TV_ID, secret: SECRET, householdId: home, auth, seat }));
    expect((await standIn.answer('POST', LICENCE_SEAT_REMOVE_PATH, listBody)).status).toBe(200);
    expect(doc(await check(second))).toMatchObject({ state: 'locked', seats: 0 });
    expect(doc(await check(TV_ID))).toMatchObject({ state: 'licensed', licence: pass, seats: 1 });
    // No licence any more (a refund): `next` again.
    standIn.licensed(home, null);
    expect(doc(await check(TV_ID))).toMatchObject({ state: 'locked', seats: 1 });
    // Only a household it keeps.
    expect(() => standIn.licensed(toBase64Url(new Uint8Array(32).fill(13)), homeLicence)).toThrow(/no such household/);
  });

  it('answers a purchase (step 74a3): its exact fields, the household\u2019s licence from its receipt, once per receipt', async () => {
    expect([LICENCE_PURCHASE_PATH, LICENCE_REDEEM_PATH]).toEqual(['/v1/licence/purchase', '/v1/licence/redeem']);
    expect([licencePath(LICENCE_PURCHASE_PATH), licencePath(LICENCE_REDEEM_PATH)]).toEqual([true, true]);
    const standIn = new LicenceStandIn(() => NOW);
    const home = toBase64Url(new Uint8Array(32).fill(3));
    const auth = toBase64Url(new Uint8Array(32).fill(4));
    const away = toBase64Url(new Uint8Array(32).fill(5));
    const label = { nonce: toBase64Url(new Uint8Array(24).fill(1)), ct: toBase64Url(new Uint8Array(20).fill(1)) };
    const seatBody = (householdId: string) => new TextEncoder().encode(JSON.stringify({ tvId: TV_ID, secret: SECRET, platform: 'browser', appVersion: '1.1.0', householdId, auth, label }));
    const buy = (fields: Record<string, unknown> = {}) => standIn.answer('POST', LICENCE_PURCHASE_PATH, body({ householdId: home, auth, country: 'AE', store: 'fake', product: 'home', receipt: 'fake-00', ...fields }));
    const doc = (answer: { body: unknown }) => JSON.parse((JSON.parse(String(answer.body)) as { doc: string }).doc) as Record<string, unknown>;

    standIn.household = { state: 'trial', trialEnds: NOW + DAY };
    expect((await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(home))).status).toBe(200);
    // 503 until the test gives an answer; a status the test gives; neither keeps a licence.
    expect((await buy()).status).toBe(503);
    standIn.purchase = { status: 500 };
    expect((await buy()).status).toBe(500);
    expect(standIn.households.get(home)!.licence).toBeNull();
    standIn.purchase = { state: 'trial', trialEnds: NOW + DAY };
    // A household it doesn't know, another auth.
    expect((await buy({ householdId: away })).status).toBe(404);
    expect((await buy({ auth: away })).status).toBe(401);
    expect(standIn.households.get(home)!.licence).toBeNull();
    // A Home: the seated TV licensed with it, the seats counted.
    const bought = await buy();
    expect([bought.status, doc(bought)]).toEqual([200, { v: 1, tvIdHash: tokenHash(TV_ID), state: 'licensed', licence: { kind: 'home' }, seats: 1, serverNow: NOW, expiresAt: NOW + 7 * DAY }]);
    expect(standIn.households.get(home)!.licence).toEqual({ kind: 'home' });
    // The same receipt again (a retry): the same answer, nothing new.
    expect((await buy()).status).toBe(200);
    // Another household's receipt: 409.
    standIn.seat(away, auth, label);
    expect((await buy({ householdId: away })).status).toBe(409);
    // A body that isn't exactly a purchase's; the old products too (decision 20: the pass is a
    // voucher only, `lifetime` is Home's old name).
    for (const bad of [buy({ extra: 1 }), buy({ store: 'paymentwall' }), buy({ receipt: 'a b' }), buy({ product: 'pass', receipt: 'fake-09' }), buy({ product: 'lifetime', receipt: 'fake-09' }), standIn.answer('POST', LICENCE_PURCHASE_PATH, body())]) expect((await bad).status).toBe(400);
    expect(standIn.households.get(home)!.licence).toEqual({ kind: 'home' });
    // A One bought on top of the Home leaves the Home (the server's best licence: Home, then One).
    expect((await buy({ product: 'one', receipt: 'fake-10' })).status).toBe(200);
    expect(standIn.households.get(home)!.licence).toEqual({ kind: 'home' });

    // A One, and the upgrade from One to Home (a Home here: the server holds it to a One, the stand-in doesn't), each in a household of its own.
    for (const [product, kind] of [
      ['one', 'one'],
      ['upgrade', 'home'],
    ] as const) {
      const own = new LicenceStandIn(() => NOW);
      own.household = { state: 'trial', trialEnds: NOW + DAY };
      own.purchase = { state: 'trial', trialEnds: NOW + DAY };
      expect((await own.answer('POST', LICENCE_HOUSEHOLD_PATH, seatBody(home))).status).toBe(200);
      const paid = await own.answer('POST', LICENCE_PURCHASE_PATH, body({ householdId: home, auth, country: 'AE', store: 'fake', product, receipt: 'fake-01' }));
      expect([product, paid.status, doc(paid)]).toEqual([product, 200, { v: 1, tvIdHash: tokenHash(TV_ID), state: 'licensed', licence: { kind }, seats: 1, serverNow: NOW, expiresAt: NOW + 7 * DAY }]);
      expect([product, own.households.get(home)!.licence]).toEqual([product, { kind }]);
    }
  });

  it('answers a voucher (step 74a3): the TV\u2019s own licence from a voucher the test gave, once; 404 for no such voucher, 409 for one used', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const redeem = (code: string, fields: Record<string, unknown> = {}) => standIn.answer('POST', LICENCE_REDEEM_PATH, body({ code, ...fields }));
    const doc = (answer: { body: unknown }) => JSON.parse((JSON.parse(String(answer.body)) as { doc: string }).doc) as Record<string, unknown>;
    standIn.voucher('K7Q2M9XW4HTB', { kind: 'home' });
    // 503 until the test gives an answer; a status; neither uses the voucher.
    expect((await redeem('K7Q2M9XW4HTB')).status).toBe(503);
    standIn.redeem = { status: 500 };
    expect((await redeem('K7Q2M9XW4HTB')).status).toBe(500);
    standIn.redeem = { state: 'locked' };
    expect((await redeem('AAAAAAAAAAAA')).status).toBe(404);
    const used = await redeem('K7Q2M9XW4HTB');
    expect([used.status, doc(used)]).toEqual([200, { v: 1, tvIdHash: tokenHash(TV_ID), state: 'licensed', licence: { kind: 'home' }, seats: 0, serverNow: NOW, expiresAt: NOW + 7 * DAY }]);
    expect((await redeem('K7Q2M9XW4HTB')).status).toBe(409);
    // Its next check answers the TV's own licence.
    standIn.next = { state: 'locked' };
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    // Another TV: `next` as it is.
    const other = toBase64Url(new Uint8Array(32).fill(8));
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body({ tvId: other })))).toMatchObject({ state: 'locked' });
    // A pass voucher and a One voucher (decision 20's voucher kinds), each its TV's own.
    standIn.voucher('P4SS2M9XW4HT', { kind: 'pass', until: NOW + 365 * DAY });
    expect(doc(await redeem('P4SS2M9XW4HT', { tvId: other }))).toEqual({ v: 1, tvIdHash: tokenHash(other), state: 'licensed', licence: { kind: 'pass', until: NOW + 365 * DAY }, seats: 0, serverNow: NOW, expiresAt: NOW + 7 * DAY });
    const third = toBase64Url(new Uint8Array(32).fill(10));
    standIn.voucher('0NE2M9XW4HTB', { kind: 'one' });
    expect(doc(await redeem('0NE2M9XW4HTB', { tvId: third }))).toMatchObject({ tvIdHash: tokenHash(third), state: 'licensed', licence: { kind: 'one' } });
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    for (const bad of [redeem('k7q2m9xw4htb'), redeem('K7Q2M9XW4HTB', { extra: 1 }), standIn.answer('POST', LICENCE_REDEEM_PATH, body())]) expect((await bad).status).toBe(400);
  });

  it('answers a reviewer\u2019s `lock` voucher (step 74b): used up, no licence kept, `redeem`\u2019s answer as it is', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const redeem = (code: string) => standIn.answer('POST', LICENCE_REDEEM_PATH, body({ code }));
    const doc = (answer: { body: unknown }) => JSON.parse((JSON.parse(String(answer.body)) as { doc: string }).doc) as Record<string, unknown>;
    standIn.voucher('M3RB7KXH2QDA', 'lock');
    standIn.redeem = { state: 'locked' };
    const used = await redeem('M3RB7KXH2QDA');
    expect([used.status, doc(used)]).toEqual([200, { v: 1, tvIdHash: tokenHash(TV_ID), state: 'locked', seats: 0, serverNow: NOW, expiresAt: NOW + 7 * DAY }]);
    expect(standIn.vouchers.get('M3RB7KXH2QDA')).toBeNull();
    expect(standIn.tvLicences.size).toBe(0);
    expect((await redeem('M3RB7KXH2QDA')).status).toBe(409);
    // Then a `home` code: licensed, and its next check too.
    standIn.voucher('K7Q2M9XW4HTB', { kind: 'home' });
    expect(doc(await redeem('K7Q2M9XW4HTB'))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    standIn.next = { state: 'locked' };
    expect(doc(await standIn.answer('POST', LICENCE_CHECK_PATH, body()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });

  it('answers Samsung’s lists’ keys (step 76a3): each list’s exact fields, a TV it knows, the household’s proof; its own made-up key, Samsung’s formula', async () => {
    expect(LICENCE_SAMSUNG_PATH).toBe('/v1/licence/samsung');
    expect(licencePath(LICENCE_SAMSUNG_PATH)).toBe(true);
    // Made up (never a real key), and Samsung's formula: Base64 of HMAC-SHA256 under the key's text over the fields joined.
    expect(STAND_IN_SAMSUNG).toEqual({ key: 'stand-in-dpi-key-76a3', appId: '3201911000001', zone: 'DEV' });
    expect(samsungCheckValue('a-key', ['3201911000001', 'AE', '2', 1])).toBe(createHmac('sha256', 'a-key').update('3201911000001AE21').digest('base64'));
    const standIn = new LicenceStandIn(() => NOW);
    const home = toBase64Url(new Uint8Array(32).fill(3));
    const auth = toBase64Url(new Uint8Array(32).fill(4));
    const away = toBase64Url(new Uint8Array(32).fill(5));
    const label = { nonce: toBase64Url(new Uint8Array(24).fill(1)), ct: toBase64Url(new Uint8Array(20).fill(1)) };
    const ask = (fields: Record<string, unknown>) => standIn.answer('POST', LICENCE_SAMSUNG_PATH, new TextEncoder().encode(JSON.stringify({ tvId: TV_ID, secret: SECRET, ...fields })));
    const products = { country: 'AE', list: 'products', ...AGREED };
    const purchases = (fields: Record<string, unknown> = {}) => ({ householdId: home, auth, country: 'AE', list: 'purchases', page: 2, ...fields });
    const { key, appId } = STAND_IN_SAMSUNG;

    // A TV that never asked anything: 401, and the ask doesn't make it known.
    expect((await ask(products)).status).toBe(401);
    expect((await ask(products)).status).toBe(401);
    await standIn.answer('POST', LICENCE_CHECK_PATH, body());
    const shelf = await ask(products);
    expect([shelf.status, JSON.parse(String(shelf.body))]).toEqual([200, { appId, zone: 'DEV', checkValue: samsungCheckValue(key, [appId, 'AE']) }]);
    expect(samsungListResponseSchema.safeParse(JSON.parse(String(shelf.body))).success).toBe(true);
    expect(shelf.headers).toMatchObject({ 'access-control-allow-origin': '*', 'content-type': 'application/json' });
    // Another country, another key.
    expect(JSON.parse(String((await ask({ ...products, country: 'US' })).body))).toMatchObject({ checkValue: samsungCheckValue(key, [appId, 'US']) });

    // The purchase list: 404 for a household it doesn't know; once there, 401 for another auth; a key per page.
    expect((await ask(purchases())).status).toBe(404);
    standIn.seat(home, auth, label);
    expect((await ask(purchases({ auth: away }))).status).toBe(401);
    const page = await ask(purchases());
    expect([page.status, JSON.parse(String(page.body))]).toEqual([200, { appId, zone: 'DEV', checkValue: samsungCheckValue(key, [appId, home, 'AE', '2', 2]) }]);
    expect(JSON.parse(String((await ask(purchases({ page: 1 }))).body))).toMatchObject({ checkValue: samsungCheckValue(key, [appId, home, 'AE', '2', 1]) });

    // A status the test gives (the server's env unset: 503), for either list; `null` keys again.
    standIn.samsung = { status: 503 };
    expect([(await ask(products)).status, (await ask(purchases())).status]).toEqual([503, 503]);
    standIn.samsung = null;
    expect((await ask(products)).status).toBe(200);

    // A body that isn't exactly one list's ask.
    const bad = [
      ask({ ...products, extra: 1 }),
      ask({ ...products, page: 1 }),
      ask({ ...products, householdId: home, auth }),
      ask({ country: 'ae', list: 'products' }),
      ask({ country: 'AE', list: 'invoices' }),
      ask(purchases({ page: 21 })),
      ask(purchases({ page: 0 })),
      ask({ country: 'AE', list: 'purchases', page: 1 }),
      standIn.answer('POST', LICENCE_SAMSUNG_PATH, body()),
    ];
    for (const one of bad) expect((await one).status).toBe(400);
    expect(standIn.requests.filter((r) => r.path === LICENCE_SAMSUNG_PATH).map((r) => r.status)).toEqual([401, 401, 200, 200, 404, 401, 200, 200, 503, 503, 200, 400, 400, 400, 400, 400, 400, 400, 400, 400]);
  });

  it('answers the payment start as the server: 204 for a TV seated in the household, with the upgrade named or not; why not otherwise', async () => {
    expect([LICENCE_PAYMENT_PATH, licencePath(LICENCE_PAYMENT_PATH)]).toEqual(['/v1/licence/payment', true]);
    const standIn = new LicenceStandIn(() => NOW);
    const home = toBase64Url(new Uint8Array(32).fill(3));
    const start = (fields: Record<string, unknown> = {}) => {
      const base = JSON.parse(new TextDecoder().decode(body())) as Record<string, unknown>;
      return standIn.answer('POST', LICENCE_PAYMENT_PATH, new TextEncoder().encode(JSON.stringify({ tvId: base.tvId, secret: base.secret, householdId: home, auth: home, ...AGREED, ...fields })));
    };
    // A TV that never asked anything; then one with no household there, then seated in it.
    expect((await start()).status).toBe(401);
    standIn.next = { state: 'locked' };
    await standIn.answer('POST', LICENCE_CHECK_PATH, body());
    expect((await start()).status).toBe(404);
    standIn.seat(home, home, { nonce: 'n', ct: 'c' });
    expect((await start()).status).toBe(409);
    standIn.household = { state: 'locked' };
    await standIn.answer('POST', LICENCE_HOUSEHOLD_PATH, body({ householdId: home, auth: home, label: { nonce: toBase64Url(new Uint8Array(24)), ct: toBase64Url(new Uint8Array(20)) } }));
    const yes = await start();
    expect([yes.status, yes.body, (await start({ product: 'upgrade' })).status]).toEqual([204, '', 204]);
    expect((await start({ auth: toBase64Url(new Uint8Array(32).fill(4)) })).status).toBe(401);
    for (const bad of [{ product: 'two' }, { extra: 1 }]) expect((await start(bad)).status).toBe(400);
    // Task 10: none, or other terms, is refused as the server refuses it.
    for (const agreed of [undefined, { ...AGREED.agreed, version: '2020-01-01' }]) expect([(await start({ agreed })).status, (await start({ agreed })).body]).toEqual([403, '{"error":"agree_first"}']);
    standIn.payment = { status: 403, error: 'not_offered' };
    const no = await start();
    expect([no.status, no.body]).toEqual([403, '{"error":"not_offered"}']);
  });

  it('answers the money asked back, and says on a licensed token alone what may be asked for', async () => {
    expect([LICENCE_REFUND_PATH, licencePath(LICENCE_REFUND_PATH)]).toEqual(['/v1/licence/refund-request', true]);
    const standIn = new LicenceStandIn(() => NOW);
    const ask = (fields: Record<string, unknown> = {}) => standIn.answer('POST', LICENCE_REFUND_PATH, body(fields));
    const doc = async (answer: Promise<{ body: unknown }>): Promise<Record<string, unknown>> => JSON.parse((JSON.parse(String((await answer).body)) as { doc: string }).doc) as Record<string, unknown>;
    expect((await ask()).status).toBe(401);
    const open = { state: 'open', until: NOW + DAY, usedFrom: NOW } as const;
    standIn.next = { state: 'licensed', licence: { kind: 'one' }, refund: open };
    expect(await doc(standIn.answer('POST', LICENCE_CHECK_PATH, body()))).toMatchObject({ state: 'licensed', refund: open });
    standIn.next = { state: 'locked', refund: open };
    expect(await doc(standIn.answer('POST', LICENCE_CHECK_PATH, body()))).not.toHaveProperty('refund');
    expect((await ask()).status).toBe(503);
    standIn.refund = { status: 409 };
    expect((await ask()).status).toBe(409);
    standIn.refund = { state: 'licensed', licence: { kind: 'one' }, refund: { state: 'asked' } };
    expect(await doc(ask())).toMatchObject({ refund: { state: 'asked' } });
    expect((await ask({ extra: 1 })).status).toBe(400);
  });

  it('replaces a code as the panel’s move does: its TVs out, its licence in the new household, 410 wherever it is named', async () => {
    const standIn = new LicenceStandIn(() => NOW);
    const [old, home] = [3, 4].map((fill) => toBase64Url(new Uint8Array(32).fill(fill))) as [string, string];
    const label = { nonce: toBase64Url(new Uint8Array(24)), ct: toBase64Url(new Uint8Array(20)) };
    const seat = (path: string) => standIn.answer('POST', path, body({ householdId: old, auth: old, label }));
    const named = (path: string, fields: Record<string, unknown> = {}) => {
      const base = JSON.parse(new TextDecoder().decode(body())) as Record<string, unknown>;
      return standIn.answer('POST', path, new TextEncoder().encode(JSON.stringify({ tvId: base.tvId, secret: base.secret, householdId: old, auth: old, ...fields })));
    };
    standIn.household = { state: 'locked' };
    expect((await seat(LICENCE_HOUSEHOLD_PATH)).status).toBe(200);
    standIn.licensed(old, { kind: 'home' });
    expect(() => standIn.replaced(old, home)).toThrow('no such household');
    const there = standIn.seat(home, home, label);
    standIn.replaced(old, home);
    expect([standIn.households.get(old), standIn.households.get(home)]).toMatchObject([{ seats: [], licence: null }, { seats: [there], licence: { kind: 'home' } }]);
    for (const answer of [seat(LICENCE_HOUSEHOLD_PATH), seat(LICENCE_SEAT_PATH), named(LICENCE_PAYMENT_PATH), named(LICENCE_SEAT_REMOVE_PATH, { seat: there.seat })]) expect(await answer).toMatchObject({ status: 410, body: '{"error":"replaced"}' });
    // Its list still answers, empty; the new code's household works.
    expect(await named(LICENCE_SEATS_PATH)).toMatchObject({ status: 200, body: '{"seats":[]}' });
    expect((await standIn.answer('POST', LICENCE_SEAT_PATH, body({ householdId: home, auth: home, label }))).status).toBe(200);
  });

  it('answers the TV\u2019s preflight', async () => {
    const answer = await new LicenceStandIn(() => NOW).answer('OPTIONS', LICENCE_CHECK_PATH, new Uint8Array());
    expect(answer.status).toBe(204);
    expect(answer.headers).toMatchObject({ 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' });
  });
});
