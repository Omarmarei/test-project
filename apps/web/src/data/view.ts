/**
 * What "Your data"'s page shows (`/data/<token>`, legal run Task 11): the server's records about one
 * device as sections of rows, a label and a value, in the reader's language. Pure: `DataPage` draws
 * them. A section with nothing in it isn't shown.
 */
import type { TvHeld, TvHeldLicence } from '@lablo/protocol';
import { countryName } from '../buy/country-name';
import { priceText } from '../buy/format';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { receiptDate } from '../receipt/view';

export interface DataRow {
  /** A stable name, for tests and the page's test ids. */
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** `ltr` for numbers and codes, whatever the page's direction. */
  readonly dir?: 'ltr';
}

export interface DataSection {
  readonly id: 'device' | 'countries' | 'seat' | 'licences' | 'agreements' | 'household';
  readonly title: string;
  readonly rows: readonly DataRow[];
}

const PLATFORMS: Readonly<Record<string, string>> = { tizen: 'Samsung', webos: 'LG', android: 'Android', browser: 'Browser' };
const STORES: Readonly<Record<string, string>> = { samsung: 'Samsung', paymentwall: 'Paymentwall', fake: 'Test' };
const LANGUAGES: Readonly<Record<string, string>> = { en: 'English', ar: 'العربية', fr: 'Français', es: 'Español' };
const PRODUCTS: Readonly<Record<string, MessageKey>> = { one: 'buy.one', home: 'buy.home', upgrade: 'buy.upgrade', pass: 'receipt.pass' };
/** A block's or a warning's reason in words (legal Task 13: `BLOCK_REASONS`). */
const WHYS: Readonly<Record<string, MessageKey>> = { order: 'data.whyOrder', notice: 'data.whyNotice', security: 'data.whySecurity', misuse: 'data.whyMisuse' };

/** The sections in `lang`; empty when nothing is kept. */
export function dataSections(lang: Lang, held: TvHeld): readonly DataSection[] {
  const day = (at: number): string => receiptDate(lang, at);
  const row = (id: string, label: MessageKey, value: string, dir?: 'ltr'): DataRow => ({ id, label: t(lang, label), value, ...(dir === undefined ? {} : { dir }) });
  const country = (code: string): string => countryName(lang, code);
  // A date with its reason beside it, when one is kept (a block from before the reasons has none).
  const withWhy = (date: string, why: string | null): string => {
    const key = why === null ? undefined : WHYS[why];
    return key === undefined ? date : t(lang, 'data.whyValue', { date, why: t(lang, key) });
  };
  const sections: DataSection[] = [];
  const tv = held.tv;
  if (tv !== null) {
    const rows: DataRow[] = [row('platform', 'data.platform', PLATFORMS[tv.platform] ?? tv.platform), row('firstSeen', 'data.firstSeen', day(tv.firstSeen))];
    if (tv.lockFrom !== null) rows.push(row('trial', 'data.trial', day(tv.lockFrom)));
    if (tv.lockCountry !== null) rows.push(row('trialCountry', 'data.trialCountry', country(tv.lockCountry)));
    if (tv.noTrial) rows.push(row('noTrial', 'data.noTrial', t(lang, 'data.noTrialValue')));
    if (tv.blockedAt !== null) rows.push(row('blocked', 'data.blocked', withWhy(day(tv.blockedAt), tv.blockedWhy)));
    if (tv.warnUntil !== null) rows.push(row('warned', 'data.warned', withWhy(day(tv.warnUntil), tv.warnWhy)));
    if (tv.lastCheckAt !== null) rows.push(row('lastCheck', 'data.lastCheck', day(tv.lastCheckAt)));
    if (tv.lastAppVersion !== null) rows.push(row('appVersion', 'data.appVersion', tv.lastAppVersion, 'ltr'));
    if (tv.country !== null) rows.push(row('country', 'data.country', country(tv.country)));
    if (tv.storeCountry !== null) rows.push(row('storeCountry', 'data.storeCountry', country(tv.storeCountry)));
    if (tv.vpnSeenAt !== null) rows.push(row('vpn', 'data.vpn', day(tv.vpnSeenAt)));
    if (tv.failedCodes > 0) rows.push(row('failed', 'data.failed', tv.failedTryAt === null ? String(tv.failedCodes) : t(lang, 'data.failedValue', { count: tv.failedCodes, date: day(tv.failedTryAt) })));
    sections.push({ id: 'device', title: t(lang, 'data.device'), rows });
  }
  if (held.countries.length > 0) {
    const rows = held.countries.map((each) => ({ id: `country-${each.country}`, label: country(each.country), value: t(lang, 'data.countryValue', { first: day(each.firstSeen), last: day(each.lastSeen), checks: each.checks }) }));
    sections.push({ id: 'countries', title: t(lang, 'data.countries'), rows });
  }
  if (held.seat !== null) {
    const rows = [row('seatAdded', 'data.seatAdded', day(held.seat.addedAt)), row('seatSeen', 'data.seatSeen', day(held.seat.seenAt)), row('seatName', 'data.seatName', t(lang, 'data.seatNameValue'))];
    sections.push({ id: 'seat', title: t(lang, 'data.seat'), rows });
  }
  if (held.licences.length > 0) sections.push({ id: 'licences', title: t(lang, 'data.licences'), rows: held.licences.flatMap((each) => licenceRows(lang, each)) });
  if (held.agreements.length > 0) {
    const rows = held.agreements.map((each) => ({
      id: `agreed-${each.kind}-${each.version}`,
      label: t(lang, each.kind === 'abroad' ? 'data.agreedAbroad' : 'data.agreedTerms', { version: each.version }),
      value: t(lang, 'data.agreedValue', { date: day(each.agreedAt), language: LANGUAGES[each.lang] ?? each.lang }),
    }));
    sections.push({ id: 'agreements', title: t(lang, 'data.agreements'), rows });
  }
  const home = held.household;
  if (home !== null) {
    const rows: DataRow[] = [
      row('householdMade', 'data.householdMade', day(home.createdAt)),
      row('householdDevices', 'data.householdDevices', String(home.tvs), 'ltr'),
      row('householdSync', 'data.householdSync', t(lang, 'data.householdSyncValue', { count: home.syncCopies, kb: Math.ceil(home.syncBytes / 1024) })),
      row('householdMails', 'data.householdMails', String(home.mails), 'ltr'),
    ];
    if (home.paymentStarted !== null) rows.push(row('householdPayment', 'data.householdPayment', day(home.paymentStarted)));
    sections.push({ id: 'household', title: t(lang, 'data.household'), rows });
  }
  return sections;
}

/** One licence's rows, each id ending in its number. */
function licenceRows(lang: Lang, licence: TvHeldLicence): DataRow[] {
  const id = (name: string): string => `${name}-${licence.id}`;
  const product = PRODUCTS[licence.kind];
  const rows: DataRow[] = [
    { id: id('number'), label: t(lang, 'receipt.number'), value: `L-${licence.id}`, dir: 'ltr' },
    { id: id('product'), label: t(lang, 'receipt.product'), value: product === undefined ? licence.kind : t(lang, product) },
    { id: id('store'), label: t(lang, 'data.store'), value: licence.store === 'voucher' ? t(lang, 'data.storeVoucher') : (STORES[licence.store] ?? licence.store) },
    { id: id('date'), label: t(lang, 'receipt.date'), value: receiptDate(lang, licence.createdAt) },
  ];
  if (licence.amount !== null && licence.currency !== null) rows.push({ id: id('price'), label: t(lang, 'receipt.price'), value: priceText(lang, licence.amount, licence.currency) });
  if (licence.country !== null) rows.push({ id: id('country'), label: t(lang, 'receipt.country'), value: countryName(lang, licence.country) });
  if (licence.termsVersion !== null) rows.push({ id: id('terms'), label: t(lang, 'receipt.terms'), value: t(lang, 'receipt.termsVersion', { version: licence.termsVersion }) });
  if (licence.of === 'household') rows.push({ id: id('of'), label: t(lang, 'data.ofHousehold'), value: t(lang, 'data.ofHouseholdValue') });
  if (licence.refundedAt !== null) rows.push({ id: id('refunded'), label: t(lang, 'receipt.refunded'), value: receiptDate(lang, licence.refundedAt) });
  // Terms 9.3 (legal Task 13): its code stopped, and its end once a TV was told.
  if (licence.stoppedAt !== null) rows.push({ id: id('stopped'), label: t(lang, 'data.stopped'), value: receiptDate(lang, licence.stoppedAt) });
  if (licence.stopEnds !== null) rows.push({ id: id('stopEnds'), label: t(lang, 'data.stopEnds'), value: receiptDate(lang, licence.stopEnds) });
  return rows;
}
