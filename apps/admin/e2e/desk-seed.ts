import { createHash, createHmac } from 'node:crypto';
import { deriveHouseholdKey, householdKeys } from '@lablo/crypto';
import type * as Pg from 'pg';
import { E2E_MAIL_SECRET } from './admin-e2e';

/**
 * The desk walk's rows (RELAY step 94b1; `walk.spec.ts`'s desk test), seeded by `global-setup.ts`
 * into the e2e main database as its owner. Every value is made up: the Lablo code below is no TV's.
 */

/** The household's Lablo code, typed in the walk in lower case with dashes, as a person might. */
export const DESK_LABLO_CODE = '3K9QW7XZ2M4T8VBN6RCY5HJD1P';
export const DESK_LABLO_CODE_TYPED = '3k9qw-7xz2m-4t8vb-n6rcy-5hjd1p';
/** The buyer's email, on the website order whose code gave the household its One. */
export const DESK_EMAIL = 'desk-buyer@example.com';
/** The website order's code (a voucher's shape: 12 Crockford characters), and its id. */
export const DESK_ORDER_CODE = 'Q4M7TZ2K9WXB';
export const DESK_ORDER_ID = `o${'5e'.repeat(16)}`;
/** The household's two TVs, and a TV with no household that owns a Home. 43 base64url characters each. */
export const DESK_TV_A = `deskTvA${'A'.repeat(36)}`;
export const DESK_TV_B = `deskTvB${'B'.repeat(36)}`;
export const DESK_TV_LONE = `deskTvL${'C'.repeat(36)}`;
/** A paid website order whose code no TV used yet, so the walk can reissue it (step 94b3). No buyer row: no mail. */
export const DESK_FRESH_ORDER_CODE = 'W2X9QK4M7TZB';
export const DESK_FRESH_ORDER_ID = `o${'7a'.repeat(16)}`;
/** A support report the TV sent in Arabic (step 94b3): a source without its login, a failed play, the clock 12 minutes behind. */
export const DESK_SUPPORT_CODE = 'R3PT7K';
export const DESK_REPORT = {
  v: 1,
  at: 0,
  zoneMin: 180,
  locale: 'ar',
  tier: 'full',
  model: 'OLED55A1PVA',
  firmware: '03.33.85',
  chromium: 79,
  probes: { hevc: true, ac3: false },
  telemetry: true,
  config: 'fresh',
  sources: [
    { type: 'xtream', items: '10k+', checked: null, needs: 'login' },
    { type: 'm3u', items: '1k+', checked: '<1h', needs: null },
  ],
  guides: [{ programmes: '10k+', matched: '75-99', checked: '1h+', failure: null }],
  events: [
    { kind: 'app_start', at: 0, tier: 'full', coldStartMs: 2400, catalog: '10k+' },
    { kind: 'play_result', at: 0, engine: 'html5', container: 'hls', mode: 'live', ttffMs: null, error: { kind: 'http', code: 'http', status: 403 } },
  ],
} as const;

/**
 * A data request's address (step 94b4): a news sign-up, a gift order's buyer row with its code still
 * sealed, a buyer row on the desk household, and a reminder claimed for it by its keyed hash.
 */
export const HELD_EMAIL = 'held-buyer@example.com';
/** The gift order the address came with, and the sealed code its row holds (never shown, never in the JSON). */
export const HELD_ORDER_ID = `o${'3c'.repeat(16)}`;
export const HELD_SEALED = 'sealed-held-code';
/** A household to erase (step 94b4): two sync slots, a seat, a store licence not refunded, a buyer email, a reminder and a payment started yesterday. */
export const ERASE_HOUSEHOLD = `eraseHouse${'E'.repeat(33)}`;
export const ERASE_TV = `eraseTvE${'D'.repeat(35)}`;
export const ERASE_EMAIL = 'erase-buyer@example.com';

/**
 * The block, freeze and watch walk's rows (step 94c6): a TV with no seat that tried 6 codes in vain
 * and checked from 3 countries this month (two flags: failed codes, countries), and a household
 * whose joins were refused 4 times as full (a flag), with one seated TV. Each holds a licence,
 * without which it raises no flag (step 98c1).
 */
export const WATCH_TV = `watchTvW${'F'.repeat(35)}`;
export const WATCH_HOUSEHOLD = `watchHouse${'G'.repeat(33)}`;
export const WATCH_SEATED_TV = `watchTvS${'H'.repeat(35)}`;
/** The countries `WATCH_TV`'s checks came from, oldest first. */
export const WATCH_COUNTRIES = ['EG', 'SA', 'AE'] as const;

/** `voucherHash` and `storeRefHash` (apps/web): SHA-256 in unpadded base64url. */
function sha(text: string): string {
  return createHash('sha256').update(text).digest('base64url');
}

/** `recipientHash` (apps/web's `server/mail-token.ts`): b64url(HMAC-SHA256(secret, "buyer-recipient:" + email)). */
function recipientHash(email: string): string {
  return createHmac('sha256', E2E_MAIL_SECRET).update(`buyer-recipient:${email}`, 'utf8').digest('base64url');
}

/** The household's id: what the panel's search box works out in the browser from the code. */
export async function deskHouseholdId(): Promise<string> {
  return householdKeys(await deriveHouseholdKey(DESK_LABLO_CODE)).householdId;
}

/** Seeds the rows on `client` (the e2e main database's owner). */
export async function seedDesk(client: Pg.Client): Promise<void> {
  const household = await deskHouseholdId();
  const codeHash = sha(DESK_ORDER_CODE);
  // UTC text: node-pg would send a Date in the PC's own zone, which a `timestamp` column keeps as if it were UTC.
  const days = (count: number) => new Date(Date.now() - count * 86_400_000).toISOString();
  await client.query(`INSERT INTO "Household" ("id", "authHash", "createdAt", "seatRemovals") VALUES ($1, 'auth', $2, ARRAY[$3::timestamp])`, [household, days(30), days(2)]);
  for (const [tvIdHash, platform, seen] of [
    [DESK_TV_A, 'tizen', 20],
    [DESK_TV_B, 'webos', 10],
    [DESK_TV_LONE, 'tizen', 7],
  ] as const) {
    await client.query(`INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen") VALUES ($1, 'secret', $2, $3)`, [tvIdHash, platform, days(seen)]);
  }
  await client.query(`INSERT INTO "Seat" ("id", "householdId", "tvIdHash", "labelNonce", "labelCt", "addedAt", "seenAt") VALUES ('desk-seat-a', $1, $2, 'n', 'c', $3, $4), ('desk-seat-b', $1, $5, 'n', 'c', $6, $7)`, [
    household,
    DESK_TV_A,
    days(19),
    days(1),
    DESK_TV_B,
    days(9),
    days(2),
  ]);
  await client.query(`INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt") VALUES ($1, 'one', 1, 1, $2)`, [codeHash, days(12)]);
  // Step 94e4: what was charged, as `createOrder` and the pingback write it.
  await client.query(
    `INSERT INTO "WebOrder" ("id", "kind", "codeHash", "refHash", "createdAt", "paidAt", "amount", "currency", "usd", "country") VALUES ($1, 'one', $2, $3, $4, $4, '49.00', 'SAR', 13.06, 'SA')`,
    [DESK_ORDER_ID, codeHash, sha('desk-pw-ref'), days(12)],
  );
  await client.query(`INSERT INTO "BuyerMail" ("id", "email", "lang", "orderId", "sealedCode", "createdAt", "mailedAt", "mailTries") VALUES ('desk-buyer', $1, 'en', $2, 'sealed-desk-code', $3, $4, 1)`, [DESK_EMAIL, DESK_ORDER_ID, days(12), days(11)]);
  await client.query(`INSERT INTO "Licence" ("householdId", "kind", "store", "receiptHash", "voucherHash", "createdAt") VALUES ($1, 'one', 'voucher', 'desk-voucher-receipt', $2, $3)`, [household, codeHash, days(11)]);
  await client.query(`INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "createdAt") VALUES ($1, 'home', 'samsung', $2, $3)`, [DESK_TV_LONE, sha('DESK-INV-1'), days(6)]);
  await client.query(`INSERT INTO "SyncSlot" ("householdId", "slot", "rev", "blob", "size", "updatedAt") VALUES ($1, 'favourites', 3, 'blob', 2048, $2)`, [household, days(1)]);
  const freshHash = sha(DESK_FRESH_ORDER_CODE);
  await client.query(`INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt") VALUES ($1, 'one', 1, 0, $2)`, [freshHash, days(3)]);
  await client.query(`INSERT INTO "WebOrder" ("id", "kind", "codeHash", "refHash", "createdAt", "paidAt") VALUES ($1, 'one', $2, $3, $4, $4)`, [DESK_FRESH_ORDER_ID, freshHash, sha('desk-pw-fresh-ref'), days(3)]);
  // Received an hour ago; the TV's clock 12 minutes behind ours, its events a few minutes before it sent the report.
  const received = Date.now() - 3_600_000;
  const report = { ...DESK_REPORT, at: received - 12 * 60_000, events: DESK_REPORT.events.map((event, index) => ({ ...event, at: received - (15 - index) * 60_000 })) };
  await client.query(`INSERT INTO "DiagReport" ("code", "platform", "appVersion", "report", "createdAt") VALUES ($1, 'webos', '1.1.0', $2, $3)`, [DESK_SUPPORT_CODE, JSON.stringify(report), new Date(received).toISOString()]);
  await seedRequests(client, household, days);
  await seedWatch(client, days);
}

/** The block, freeze and watch walk's rows (step 94c6). */
async function seedWatch(client: Pg.Client, days: (count: number) => string): Promise<void> {
  await client.query(`INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen", "failedCodes", "failedTryAt") VALUES ($1, 'secret', 'tizen', $2, 6, $3)`, [WATCH_TV, days(25), days(1)]);
  for (const [index, country] of WATCH_COUNTRIES.entries()) {
    await client.query(`INSERT INTO "TvCountry" ("tvIdHash", "country", "firstSeen", "lastSeen", "checks") VALUES ($1, $2, $3, $4, 2)`, [WATCH_TV, country, days(20 - index * 5), days(10 - index * 3)]);
  }
  await client.query(`INSERT INTO "Household" ("id", "authHash", "createdAt", "refusedJoins", "lastRefusedJoinAt") VALUES ($1, 'auth', $2, 4, $3)`, [WATCH_HOUSEHOLD, days(50), days(2)]);
  await client.query(`INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen") VALUES ($1, 'secret', 'webos', $2)`, [WATCH_SEATED_TV, days(50)]);
  await client.query(`INSERT INTO "Seat" ("id", "householdId", "tvIdHash", "labelNonce", "labelCt", "addedAt", "seenAt") VALUES ('watch-seat', $1, $2, 'n', 'c', $3, $4)`, [WATCH_HOUSEHOLD, WATCH_SEATED_TV, days(49), days(1)]);
  await client.query(`INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "createdAt") VALUES ($1, 'one', 'samsung', $2, $3)`, [WATCH_TV, sha('WATCH-INV-1'), days(24)]);
  await client.query(`INSERT INTO "Licence" ("householdId", "kind", "store", "receiptHash", "createdAt") VALUES ($1, 'home', 'samsung', $2, $3)`, [WATCH_HOUSEHOLD, sha('WATCH-INV-2'), days(48)]);
}

/** The data request's and the erase's rows (step 94b4). */
async function seedRequests(client: Pg.Client, deskHousehold: string, days: (count: number) => string): Promise<void> {
  const heldHash = sha('H7K2M9QW4TZX');
  await client.query(`INSERT INTO "Subscriber" ("id", "email", "lang", "confirmTokenHash", "createdAt", "confirmedAt") VALUES ($1, $2, 'fr', $3, $4, $4)`, [`s${'4f'.repeat(16)}`, HELD_EMAIL, sha('held-sub-confirm'), days(8)]);
  await client.query(`INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt") VALUES ($1, 'home', 1, 0, $2)`, [heldHash, days(5)]);
  await client.query(`INSERT INTO "WebOrder" ("id", "kind", "codeHash", "refHash", "createdAt", "paidAt") VALUES ($1, 'home', $2, $3, $4, $4)`, [HELD_ORDER_ID, heldHash, sha('held-pw-ref'), days(5)]);
  await client.query(`INSERT INTO "BuyerMail" ("id", "email", "lang", "orderId", "gift", "sealedCode", "createdAt") VALUES ($1, $2, 'fr', $3, true, $4, $5)`, [`b${'1d'.repeat(16)}`, HELD_EMAIL, HELD_ORDER_ID, HELD_SEALED, days(5)]);
  await client.query(`INSERT INTO "BuyerMail" ("id", "email", "lang", "householdId", "confirmTokenHash", "createdAt", "confirmedAt") VALUES ($1, $2, 'fr', $3, $4, $5, $5)`, [`b${'2e'.repeat(16)}`, HELD_EMAIL, deskHousehold, sha('held-confirm'), days(4)]);
  await client.query(`INSERT INTO "BuyerReminder" ("owner", "recipientHash", "endsAt", "stage", "sentAt") VALUES ($1, $2, $3, 30, $4)`, [deskHousehold, recipientHash(HELD_EMAIL), days(-25), days(1)]);

  await client.query(`INSERT INTO "Household" ("id", "authHash", "createdAt") VALUES ($1, 'auth', $2)`, [ERASE_HOUSEHOLD, days(40)]);
  await client.query(`INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen") VALUES ($1, 'secret', 'webos', $2)`, [ERASE_TV, days(40)]);
  await client.query(`INSERT INTO "Seat" ("id", "householdId", "tvIdHash", "labelNonce", "labelCt", "addedAt", "seenAt") VALUES ('erase-seat', $1, $2, 'n', 'c', $3, $4)`, [ERASE_HOUSEHOLD, ERASE_TV, days(39), days(1)]);
  await client.query(`INSERT INTO "Licence" ("householdId", "kind", "store", "receiptHash", "createdAt") VALUES ($1, 'home', 'samsung', $2, $3)`, [ERASE_HOUSEHOLD, sha('ERASE-INV-1'), days(20)]);
  for (const [slot, blob] of [
    ['favourites', 'eraseBlobFav'],
    ['history', 'eraseBlobHis'],
  ] as const) {
    await client.query(`INSERT INTO "SyncSlot" ("householdId", "slot", "rev", "blob", "size", "updatedAt") VALUES ($1, $2, 2, $3, 512, $4)`, [ERASE_HOUSEHOLD, slot, blob, days(1)]);
  }
  await client.query(`INSERT INTO "BuyerMail" ("id", "email", "lang", "householdId", "confirmTokenHash", "createdAt", "confirmedAt") VALUES ($1, $2, 'ar', $3, $4, $5, $5)`, [`b${'6a'.repeat(16)}`, ERASE_EMAIL, ERASE_HOUSEHOLD, sha('erase-confirm'), days(15)]);
  await client.query(`INSERT INTO "BuyerReminder" ("owner", "recipientHash", "endsAt", "stage", "sentAt") VALUES ($1, $2, $3, 7, $4)`, [ERASE_HOUSEHOLD, recipientHash(ERASE_EMAIL), days(-5), days(1)]);
  await client.query(`INSERT INTO "PaymentStart" ("householdId", "tvIdHash", "createdAt") VALUES ($1, $2, $3)`, [ERASE_HOUSEHOLD, ERASE_TV, days(1)]);
}
