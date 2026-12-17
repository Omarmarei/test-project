import { createHash } from 'node:crypto';
import { newHouseholdCode } from '@lablo/crypto';
import type { MainDb } from '@lablo/web/admin';
import { createMainDb, deskSearch, householdDesk, mainDb, orderDesk, reportDesk, sortDeskQuery, tvDesk } from '@lablo/web/admin';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { deskFind } from '../src/server/desk';
import { asRole } from './admin-db';

/**
 * The find and support desk's reads (RELAY step 94b1; apps/web/admin/desk.ts) against a main
 * database migrated from apps/web's migrations, read as `lablo_admin` (`asRole`), which writes
 * nothing: every search kind finds its seeded rows, and the pages' data adds up.
 */

const ownerUrl = inject('mainDatabaseUrl');
let owner: MainDb;
let admin: MainDb;

/** `voucherHash` and `storeRefHash` (apps/web): SHA-256 in unpadded base64url. */
const sha = (text: string) => createHash('sha256').update(text).digest('base64url');

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 12, 12);
const ago = (days: number) => new Date(NOW - days * DAY);

// 43 base64url characters each. TV_C and TV_C_TWIN share their first 45 bits (A = 0, B = 1 in the
// 8th character's low bits), so one TV ID names both; TV_C_OTHER differs in the 8th's top bits.
const HOUSE = 'H'.repeat(43);
const TV_A = `a${'A'.repeat(42)}`;
const TV_B = `b${'B'.repeat(42)}`;
const TV_C = `cccccccA${'C'.repeat(35)}`;
const TV_C_TWIN = `cccccccB${'D'.repeat(35)}`;
const TV_C_OTHER = `cccccccI${'E'.repeat(35)}`;
const HOUSE_F = 'F'.repeat(43);
const TV_F = `f${'F'.repeat(42)}`;
const ORDER = `o${'ab'.repeat(16)}`;
const CODE = 'K7M39QZT2W4X';
const EMAIL = 'buyer@example.com';
/** A support report as the TV sends it (`diagReportSchema`), in the order the schema writes its keys. */
const REPORT = {
  v: 1,
  at: NOW - DAY + 20_000,
  zoneMin: 240,
  locale: 'fr',
  tier: 'low',
  model: 'UA32T5300AUXEG',
  firmware: 'T-KTM2DEUC-1400.3',
  chromium: 69,
  probes: { hevc: false, mse: true },
  telemetry: false,
  config: 'cached',
  sources: [{ type: 'm3u', items: '1k+', checked: '1d+', needs: 'link' }],
  guides: [{ programmes: '0', matched: '0', checked: '1h+', failure: { code: 'http', status: 404 } }],
  events: [{ kind: 'stall', at: NOW - DAY, recovered: false, attempts: 3 }],
} as const;

beforeAll(async () => {
  owner = createMainDb(ownerUrl);
  admin = mainDb(asRole(ownerUrl));
  await owner.household.create({ data: { id: HOUSE, authHash: 'auth', createdAt: ago(30), seatRemovals: [ago(40), ago(5), ago(4), ago(3), ago(2), ago(1)], syncFloor: 4 } });
  for (const [tvIdHash, days] of [
    [TV_A, 20],
    [TV_B, 10],
    [TV_C, 5],
    [TV_C_TWIN, 6],
    [TV_C_OTHER, 7],
  ] as const) {
    await owner.trial.create({ data: { tvIdHash, secretHash: 'secret', platform: tvIdHash === TV_B ? 'webos' : 'tizen', firstSeen: ago(days) } });
  }
  await owner.trial.update({ where: { tvIdHash: TV_A }, data: { lockFrom: ago(15), lockCountry: 'SA' } });
  await owner.seat.create({ data: { id: 'seat-a', householdId: HOUSE, tvIdHash: TV_A, labelNonce: 'n', labelCt: 'c', addedAt: ago(19), seenAt: ago(1) } });
  await owner.seat.create({ data: { id: 'seat-b', householdId: HOUSE, tvIdHash: TV_B, labelNonce: 'n', labelCt: 'c', addedAt: ago(9), seenAt: ago(2) } });
  await owner.voucher.create({ data: { codeHash: sha(CODE), kind: 'one', maxUses: 1, uses: 1, createdAt: ago(12) } });
  await owner.webOrder.create({ data: { id: ORDER, kind: 'one', codeHash: sha(CODE), refHash: sha('pw-order-ref'), createdAt: ago(12), paidAt: ago(12), amount: '49.00', currency: 'SAR', usd: '13.06', country: 'SA' } });
  await owner.buyerMail.create({ data: { id: 'buyer-1', email: EMAIL, lang: 'ar', orderId: ORDER, sealedCode: 'sealed-not-a-real-code', createdAt: ago(12), mailedAt: ago(11), mailTries: 1 } });
  await owner.subscriber.create({ data: { id: 'sub-1', email: EMAIL, lang: 'en', confirmTokenHash: 'confirm', createdAt: ago(8) } });
  // The household's licences: a One bought for TV B, a One from the order's code (covers TV A, the earliest uncovered), and TV A's own refunded pass.
  await owner.licence.create({ data: { id: 1n, householdId: HOUSE, kind: 'one', coveredTvIdHash: TV_B, store: 'paymentwall', receiptHash: sha('pw-ref-1'), createdAt: ago(9), usd: '12.9', country: 'AE' } });
  await owner.licence.create({ data: { id: 2n, householdId: HOUSE, kind: 'one', store: 'voucher', receiptHash: 'voucher-receipt', voucherHash: sha(CODE), createdAt: ago(11) } });
  await owner.licence.create({ data: { id: 3n, tvIdHash: TV_A, kind: 'pass', until: ago(-30), store: 'samsung', receiptHash: sha('INV-A'), createdAt: ago(14), refundedAt: ago(13) } });
  // TV C's own Home, on no household.
  await owner.licence.create({ data: { id: 4n, tvIdHash: TV_C, kind: 'home', store: 'samsung', receiptHash: sha('INV-C'), createdAt: ago(4), amount: '99.99', currency: 'SAR', country: 'SA' } });
  await owner.syncSlot.create({ data: { householdId: HOUSE, slot: 'favourites', rev: 3, blob: 'blob-1', size: 1000, updatedAt: ago(2) } });
  await owner.syncSlot.create({ data: { householdId: HOUSE, slot: 'history', rev: 7, blob: 'blob-2', size: 2500, updatedAt: ago(1) } });
  // Step 94c3b: a frozen household whose one TV is blocked and has checked in, from two countries, and three payments refused.
  await owner.household.create({ data: { id: HOUSE_F, authHash: 'auth', createdAt: ago(30), frozenAt: ago(2) } });
  await owner.trial.create({ data: { tvIdHash: TV_F, secretHash: 'secret', platform: 'webos', firstSeen: ago(25), blockedAt: ago(3), lastCheckAt: ago(1), lastAppVersion: '1.1.0', country: 'SA', storeCountry: 'AE', vpnSeenAt: ago(4) } });
  await owner.seat.create({ data: { id: 'seat-f', householdId: HOUSE_F, tvIdHash: TV_F, labelNonce: 'n', labelCt: 'c', addedAt: ago(24), seenAt: ago(1) } });
  await owner.tvCountry.create({ data: { tvIdHash: TV_F, country: 'AE', firstSeen: ago(20), lastSeen: ago(8), checks: 2 } });
  await owner.tvCountry.create({ data: { tvIdHash: TV_F, country: 'SA', firstSeen: ago(10), lastSeen: ago(1), checks: 5 } });
  await owner.termsAgreement.create({ data: { tvIdHash: TV_F, kind: 'terms', version: '2026-12-16', lang: 'ar', agreedAt: ago(12), receivedAt: ago(10), country: 'SA', storeCountry: 'AE' } });
  await owner.termsAgreement.create({ data: { tvIdHash: TV_F, kind: 'terms', version: '2027-06-01', lang: 'en', agreedAt: ago(2), receivedAt: ago(1) } });
  await owner.paymentIssue.create({ data: { kind: 'blocked', store: 'paymentwall', refHash: sha('pi-f-house'), householdId: HOUSE_F, tvIdHash: TV_F, at: ago(2) } });
  await owner.paymentIssue.create({ data: { kind: 'blocked', store: 'samsung', refHash: sha('pi-f-own'), tvIdHash: TV_F, at: ago(1) } });
  await owner.paymentIssue.create({ data: { kind: 'blocked', store: 'paymentwall', refHash: sha('pi-f-site'), householdId: HOUSE_F, at: ago(1) } });
  await owner.diagReport.create({ data: { code: 'AB1CD0', platform: 'webos', appVersion: '1.1.0', report: {}, createdAt: ago(3) } });
  await owner.diagReport.create({ data: { code: 'RP2T4W', platform: 'tizen', appVersion: '1.1.0', report: REPORT, createdAt: ago(1) } });
});

afterAll(async () => {
  // This file's rows go, so the files after it start from what they seed (leg 538).
  const houses = [HOUSE, HOUSE_F];
  const tvs = [TV_A, TV_B, TV_C, TV_C_TWIN, TV_C_OTHER, TV_F];
  await owner.diagReport.deleteMany({ where: { code: { in: ['AB1CD0', 'RP2T4W'] } } });
  await owner.paymentIssue.deleteMany({ where: { refHash: { in: ['pi-f-house', 'pi-f-own', 'pi-f-site'].map(sha) } } });
  await owner.tvCountry.deleteMany({ where: { tvIdHash: TV_F } });
  await owner.syncSlot.deleteMany({ where: { householdId: { in: houses } } });
  await owner.licence.deleteMany({ where: { id: { in: [1n, 2n, 3n, 4n] } } });
  await owner.subscriber.deleteMany({ where: { id: 'sub-1' } });
  await owner.buyerMail.deleteMany({ where: { id: 'buyer-1' } });
  await owner.webOrder.deleteMany({ where: { id: ORDER } });
  await owner.voucher.deleteMany({ where: { codeHash: sha(CODE) } });
  await owner.seat.deleteMany({ where: { householdId: { in: houses } } });
  await owner.household.deleteMany({ where: { id: { in: houses } } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: tvs } } });
  await owner.$disconnect();
  await admin.$disconnect();
});

async function search(typed: string) {
  const sorted = sortDeskQuery(typed);
  if (!sorted.ok) throw new Error(`refused: ${sorted.reason}`);
  return deskSearch(admin, sorted.queries);
}

describe('the desk reads as lablo_admin (step 94b1)', () => {
  it('runs as lablo_admin, which writes nothing', async () => {
    const [who] = await admin.$queryRaw<{ user: string }[]>`SELECT current_user AS "user"`;
    expect(who?.user).toBe('lablo_admin');
    await expect(admin.$executeRaw`UPDATE "Licence" SET "kind" = "kind"`).rejects.toThrow(/permission denied/);
  });
});

describe('deskSearch: each kind finds its rows', () => {
  it('an order id', async () => {
    expect(await search(ORDER.toUpperCase())).toStrictEqual([{ match: 'order', page: 'order', key: ORDER, at: ago(12).toISOString(), facts: ['one', 'paid'] }]);
  });

  it('a support code, read with confusables', async () => {
    expect(await search('ab1cdo')).toStrictEqual([{ match: 'support-report', page: 'report', key: 'AB1CD0', at: ago(3).toISOString(), facts: ['webos', '1.1.0'] }]);
  });

  it("a voucher's code: its licences' owners and the website order that sold it", async () => {
    expect(await search('k7m3-9qzt-2w4x')).toStrictEqual([
      { match: 'voucher', page: 'household', key: HOUSE, at: ago(12).toISOString(), facts: ['one', '1/1 uses'] },
      { match: 'website-code', page: 'order', key: ORDER, at: ago(12).toISOString(), facts: ['one', 'paid'] },
    ]);
  });

  it('an email: the buyer row and the newsletter row', async () => {
    expect(await search(' BUYER@example.com')).toStrictEqual([
      { match: 'buyer-email', page: 'order', key: ORDER, at: ago(12).toISOString(), facts: ['ar', 'own', 'not confirmed'] },
      { match: 'newsletter', page: null, key: '', at: ago(8).toISOString(), facts: ['en', 'not confirmed'] },
    ]);
  });

  it('a TV ID: every TV whose hash starts with its 45 bits, and no other', async () => {
    expect(labelOf(TV_C_OTHER)).not.toBe(labelOf(TV_C));
    const hits = await search(labelOf(TV_C).toLowerCase());
    expect(hits.map((hit) => hit.key).sort()).toStrictEqual([TV_C, TV_C_TWIN].sort());
    expect(hits.every((hit) => hit.match === 'tv' && hit.page === 'tv')).toBe(true);
  });

  it("a seated TV's full hash leads to its household; a household's id to itself", async () => {
    expect(await search(TV_A)).toStrictEqual([{ match: 'tv', page: 'household', key: HOUSE, at: ago(20).toISOString(), facts: [labelOf(TV_A), 'tizen'] }]);
    expect(await search(HOUSE)).toStrictEqual([{ match: 'household', page: 'household', key: HOUSE, at: ago(30).toISOString(), facts: [] }]);
  });

  it("a store's reference: its licence's owner (any store) and a website order's ref", async () => {
    expect(await search('INV-C')).toStrictEqual([{ match: 'receipt', page: 'tv', key: TV_C, at: ago(4).toISOString(), facts: ['samsung', 'home'] }]);
    expect(await search('pw-ref-1')).toStrictEqual([{ match: 'receipt', page: 'household', key: HOUSE, at: ago(9).toISOString(), facts: ['paymentwall', 'one'] }]);
    expect(await search('pw-order-ref')).toStrictEqual([{ match: 'website-ref', page: 'order', key: ORDER, at: ago(12).toISOString(), facts: ['one', 'paid'] }]);
    expect(await search('nothing-like-it')).toStrictEqual([]);
  });
});

/** The TV ID as `tvIdLabel` gives it, recomputed here so the test doesn't trust the code it checks. */
function labelOf(tvIdHash: string): string {
  const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const crockford = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let bits = '';
  for (const char of tvIdHash.slice(0, 8)) bits += b64.indexOf(char).toString(2).padStart(6, '0');
  let out = '';
  for (let i = 0; i < 45; i += 5) out += crockford.charAt(Number.parseInt(bits.slice(i, i + 5), 2));
  return `${out.slice(0, 3)}-${out.slice(3, 6)}-${out.slice(6)}`;
}

describe('the household page', () => {
  it('shows its TVs, what covers each, which TV each One went to, removals, sync and buyers', async () => {
    const page = await householdDesk(admin, HOUSE, NOW);
    expect(page).not.toBeNull();
    expect(page!.tvs.map((tv) => [tv.tvId, tv.platform, tv.cover, tv.lockCountry])).toStrictEqual([
      [labelOf(TV_A), 'tizen', { kind: 'one' }, 'SA'],
      [labelOf(TV_B), 'webos', { kind: 'one' }, null],
    ]);
    expect(page!.licences.map((row) => [row.id, row.coversTvIdHash, row.refundedAt === null])).toStrictEqual([
      [1n, TV_B, true],
      [2n, TV_A, true],
      [3n, null, false],
    ]);
    expect(page!.code).toStrictEqual({ kind: 'one', ones: 2 });
    // Six removals kept; the 40-day-old one no longer counts (30 days), so five count: the limit, until the oldest is 30 days old.
    expect(page!.removals.kept).toBe(6);
    expect(page!.removals.counted).toStrictEqual([ago(5), ago(4), ago(3), ago(2), ago(1)]);
    expect(page!.removals.until).toStrictEqual(new Date(ago(5).getTime() + 30 * DAY));
    expect(page!.sync).toStrictEqual({
      slots: [
        { slot: 'favourites', rev: 3, size: 1000, updatedAt: ago(2) },
        { slot: 'history', rev: 7, size: 2500, updatedAt: ago(1) },
      ],
      bytes: 3500,
      maxBytes: 2_097_152,
      latest: ago(1),
      floor: 4,
    });
    expect(page!.orders.map((order) => order.id)).toStrictEqual([ORDER]);
    expect(page!.buyers.map((buyer) => [buyer.id, buyer.email, buyer.codeWaiting])).toStrictEqual([['buyer-1', EMAIL, true]]);
    expect(JSON.stringify(page!.buyers)).not.toContain('sealed-not-a-real-code');
    const times = page!.timeline.map((entry) => entry.at.getTime());
    expect(times).toStrictEqual([...times].sort((a, b) => b - a));
    expect(page!.timeline.at(-1)).toStrictEqual({ at: ago(40), what: 'removal', detail: '' });
    expect(page!.timeline.filter((entry) => entry.what === 'refund')).toStrictEqual([{ at: ago(13), what: 'refund', detail: '#3 pass (samsung)' }]);
  });

  it('is null for an id no row has', async () => {
    expect(await householdDesk(admin, 'Z'.repeat(43), NOW)).toBeNull();
  });
});

describe('block, freeze and the checks on the pages (step 94c3b)', () => {
  it('the household page: its freeze, its TVs’ checks, its payment issues and its TVs’ own, and the timeline’s new rows', async () => {
    const page = await householdDesk(admin, HOUSE_F, NOW);
    expect(page?.frozenAt).toStrictEqual(ago(2));
    expect(page!.tvs.map((tv) => [tv.tvIdHash, tv.blockedAt, tv.lastCheckAt, tv.lastAppVersion, tv.country, tv.storeCountry, tv.vpnSeenAt])).toStrictEqual([[TV_F, ago(3), ago(1), '1.1.0', 'SA', 'AE', ago(4)]]);
    expect(page!.paymentIssues.map((row) => [row.store, row.householdId, row.tvIdHash, row.at])).toStrictEqual([
      ['paymentwall', HOUSE_F, TV_F, ago(2)],
      ['samsung', null, TV_F, ago(1)],
      ['paymentwall', HOUSE_F, null, ago(1)],
    ]);
    expect(page!.timeline.filter((entry) => ['frozen', 'tv-blocked', 'payment-issue'].includes(entry.what))).toStrictEqual([
      { at: ago(1), what: 'payment-issue', detail: 'blocked (samsung)' },
      { at: ago(1), what: 'payment-issue', detail: 'blocked (paymentwall)' },
      { at: ago(2), what: 'frozen', detail: '' },
      { at: ago(2), what: 'payment-issue', detail: 'blocked (paymentwall)' },
      { at: ago(3), what: 'tv-blocked', detail: labelOf(TV_F) },
    ]);
    // Another household's page has none of them.
    expect((await householdDesk(admin, HOUSE, NOW))?.paymentIssues).toStrictEqual([]);
    expect((await householdDesk(admin, HOUSE, NOW))?.frozenAt).toBeNull();
  });

  it('the TV page: its checks, its countries (the latest first), its household’s freeze and its own payment issues', async () => {
    const page = await tvDesk(admin, TV_F, NOW);
    expect(page).toMatchObject({ blockedAt: ago(3), lastCheckAt: ago(1), lastAppVersion: '1.1.0', country: 'SA', storeCountry: 'AE', vpnSeenAt: ago(4), householdId: HOUSE_F, householdFrozenAt: ago(2) });
    expect(page!.countries).toStrictEqual([
      { country: 'SA', firstSeen: ago(10), lastSeen: ago(1), checks: 5 },
      { country: 'AE', firstSeen: ago(20), lastSeen: ago(8), checks: 2 },
    ]);
    expect(page!.agreements).toStrictEqual([
      { kind: 'terms', version: '2027-06-01', lang: 'en', agreedAt: ago(2), receivedAt: ago(1), country: null, storeCountry: null },
      { kind: 'terms', version: '2026-12-16', lang: 'ar', agreedAt: ago(12), receivedAt: ago(10), country: 'SA', storeCountry: 'AE' },
    ]);
    expect(page!.paymentIssues.map((row) => [row.store, row.householdId])).toStrictEqual([
      ['paymentwall', HOUSE_F],
      ['samsung', null],
    ]);
    // A TV never checked, seated nowhere.
    expect(await tvDesk(admin, TV_C, NOW)).toMatchObject({ blockedAt: null, lastCheckAt: null, lastAppVersion: null, country: null, storeCountry: null, vpnSeenAt: null, householdFrozenAt: null, countries: [], agreements: [], paymentIssues: [] });
  });
});

describe('the TV and order pages', () => {
  it("a TV with no household: its own licences and what they give it", async () => {
    const page = await tvDesk(admin, TV_C, NOW);
    expect(page).toMatchObject({ tvIdHash: TV_C, tvId: labelOf(TV_C), platform: 'tizen', householdId: null, cover: { kind: 'home' } });
    expect(page!.licences.map((row) => row.id)).toStrictEqual([4n]);
    // Step 94e4: what its purchase paid, as the store said it.
    expect(page!.licences[0]!.paid).toStrictEqual({ amount: '99.99', currency: 'SAR', usd: null, country: 'SA' });
    expect((await tvDesk(admin, TV_A, NOW))?.householdId).toBe(HOUSE);
    expect(await tvDesk(admin, 'Z'.repeat(43), NOW)).toBeNull();
  });

  it("an order: its voucher's uses, its licences and its buyer row, never the sealed code", async () => {
    const page = await orderDesk(admin, ORDER);
    expect(page).toMatchObject({ id: ORDER, kind: 'one', voucher: { kind: 'one', uses: 1, maxUses: 1 }, buyer: { id: 'buyer-1', codeWaiting: true, mailTries: 1 } });
    expect(page!.licences.map((row) => row.id)).toStrictEqual([2n]);
    // Step 94e4: the order's signed price, country and dollars; its code's licence has none of its own.
    expect(page!.paid).toStrictEqual({ amount: '49.00', currency: 'SAR', usd: '13.06', country: 'SA' });
    expect(page!.licences[0]!.paid).toStrictEqual({ amount: null, currency: null, usd: null, country: null });
    // A household's Paymentwall licence: its dollars to the cent and its country.
    const home = await householdDesk(admin, HOUSE, NOW);
    expect(home!.licences.find((row) => row.id === 1n)!.paid).toStrictEqual({ amount: null, currency: null, usd: '12.90', country: 'AE' });
    expect(JSON.stringify(page, (_, value: unknown) => (typeof value === 'bigint' ? String(value) : value))).not.toContain('sealed-not-a-real-code');
    expect(await orderDesk(admin, `o${'00'.repeat(16)}`)).toBeNull();
  });
});

describe('the report page (step 94b3)', () => {
  it('reads the report by its code, its sections as the schema reads them', async () => {
    const page = await reportDesk(admin, 'RP2T4W');
    expect(page).toStrictEqual({ code: 'RP2T4W', platform: 'tizen', appVersion: '1.1.0', createdAt: ago(1), report: REPORT });
  });

  it('a row the schema can’t read has no sections; a code no row has is null', async () => {
    expect(await reportDesk(admin, 'AB1CD0')).toStrictEqual({ code: 'AB1CD0', platform: 'webos', appVersion: '1.1.0', createdAt: ago(3), report: null });
    expect(await reportDesk(admin, 'ZZZZZZ')).toBeNull();
  });
});

describe('the search action (deskFind, apps/admin/src/server/desk.ts)', () => {
  it('searches { text } through the sorter, and { householdId } as that household', async () => {
    const byEmail = await deskFind(admin, { text: EMAIL.toUpperCase() });
    expect(byEmail.ok && byEmail.hits.map((hit) => hit.match)).toStrictEqual(['buyer-email', 'newsletter']);
    const byHousehold = await deskFind(admin, { householdId: HOUSE });
    expect(byHousehold).toStrictEqual({ ok: true, hits: [{ match: 'household', page: 'household', key: HOUSE, at: ago(30).toISOString(), facts: [] }] });
  });

  it('refuses a Lablo code typed as text without searching it, and the sorter’s other refusals', async () => {
    expect(await deskFind(admin, { text: newHouseholdCode() })).toStrictEqual({ ok: false, reason: 'lablo-code' });
    expect(await deskFind(admin, { text: '   ' })).toStrictEqual({ ok: false, reason: 'empty' });
    expect(await deskFind(admin, { text: 'x'.repeat(301) })).toStrictEqual({ ok: false, reason: 'too-long' });
  });

  it('refuses every other shape a request can send', async () => {
    for (const input of [undefined, null, 'text', 7, [], {}, { text: 7 }, { householdId: 'short' }, { householdId: `${HOUSE}=` }, { text: EMAIL, householdId: HOUSE }, { query: EMAIL }]) {
      expect(await deskFind(admin, input), JSON.stringify(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
  });
});
