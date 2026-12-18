/**
 * The licence on the TV (ADR-016 §A and §E, RELAY step 72a). The licence worker serves it
 * (`licenceHandlers`): the app starts one for each run and ends it after, as the config worker.
 *
 * `run(request)`:
 * - **Who the TV is** (ADR-016 §A, "Decided in step 72a"): chosen at the first run that needs it
 *   and kept in `kv` (`licence.master`), whatever later requests carry. After "Allow" (`secret`
 *   is the device ID) it is the device ID's backup master: the backup's kept one when it is that
 *   ID's, else derived here (scrypt). Otherwise a random 32-byte seed of the TV's own, which the
 *   backup never carries. If it can't be kept, no check is sent (`storage`): a seed that isn't
 *   kept would make a new TV at each run.
 * - **No free trial after "Not now"** (step 78x1a, decision 11): a seed chosen for a run that says
 *   `declined` is kept with `trial: false`. Every request that answers a token then carries
 *   `"trial":false` after the four fields, so the server makes the TV's row with no trial, and the
 *   state counts none before the first token either (`licenceStatus`'s `trial`). A seed chosen with
 *   no ID otherwise (the platform gave none) keeps its trial until Omar decides that case.
 * - **The ID allowed later** (step 96y, S6): a run with `allow` takes a TV that said "Not now" to
 *   its device ID's identity: the device ID's master, chosen as above, sends the check, and only
 *   once its token is taken does it replace the seed, with that token, in one transaction. The
 *   server keeps one trial per device ID, so an ID that had one gets what is left of it, or
 *   `locked`. Any failure keeps the seed. Only a seed with no trial may (`canAllow`): not with a
 *   Lablo code kept or a licence on the seed (either would be lost), nor blocked, nor where no
 *   trial is at stake; otherwise `refused`, nothing sent. A TV whose ID is blocked keeps its seed.
 *   On a TV that has its device ID's master already, it is the check.
 * - **The clock and the first start** (`licence-state.ts`): the floor grows by main's running-time
 *   count (`counted`) and takes a fresh token's `serverNow`; `licence.first` is the trusted time
 *   of the first run, moved to the day the TV's clock is set right (`firstStart`, step 98b1);
 *   `licence.contact` is the last run that a config fetched from us came before (`contact`,
 *   `lastContact`, step 98b2).
 * - **The cached state first** (`onCached`): the kept token, verified again against today's
 *   `tokenKeys` and this TV's `tvIdHash`.
 * - **The check:** `POST <base>/v1/licence/check` with exactly `{tvId, secret, platform,
 *   appVersion}`, plus `storeCountry` when the TV's store gave one (step 94c4) (written by hand:
 *   base64url, an enum, a version and two capitals need no escaping), within
 *   `LICENCE_TIMEOUT_MS` for the whole answer and `LICENCE_ANSWER_MAX_BYTES`. A token is taken
 *   when its signature is good for a listed key, its doc is the protocol's, it is this TV's, and
 *   it is no older than the kept one; on any failure the kept token stays, and the answer says why.
 * - **No check without a reason:** a run nobody asked for (`quiet`, the schedule's own) sends
 *   nothing while no rule locks the TV, its kept token is `exempt` and under `LICENCE_QUIET_DAYS`
 *   (30) old, and it is on no Lablo code: the kept token is its answer.
 * - **What this TV agreed to** (`tv.answers`, ./tv-answers.ts): the terms, and that its data may be kept
 *   abroad, go with the check (`agreed`, `abroad`) until a token has answered one under this TV's
 *   number, which is kept beside them (`sentFor`); under another number (`allow`) they go again. One
 *   that still has to go ends the quiet days.
 * - **What a failed check reached** (`reach`, ./server-reach.ts): our server's answer, or none. For
 *   a licence past its days without our server (`overdue`, ./licence-state.ts) that got none,
 *   other servers are asked (`otherHost`), and the state goes by what they say.
 * - **No licence policy** (no config yet, or none in it): `exempt`, with no check and no key
 *   chosen (nothing could verify a token).
 * - **The household** (step 73a, ADR-016 §B): a run with `household` makes the TV's household
 *   (the Lablo code) and seats it, in place of the check: the kept code (a failed create's, or
 *   one a restore brought) or a new one, its key derived (scrypt) when not kept, both kept in
 *   `kv` (`licence.household`) before anything is sent, so a lost answer retries with the same
 *   household. Then `POST <base>/v1/licence/household` with exactly the check's four fields,
 *   `householdId`, `auth` and the label sealed under the household's label key; its token is
 *   taken as the check's. Every answer says whether a code is kept (`household`); `code()` reads
 *   it, for licence.js to show it. The code and the key never leave the TV.
 * - **The join** (step 73b1): a run whose `household` carries a typed `code` joins that household
 *   instead (`POST <base>/v1/licence/seat`, the create's seven fields), never the create: a
 *   mistyped code names a household the server doesn't know (404, `unknown`), where a create
 *   would make one. The code and its key are kept only once its token is taken, replacing what
 *   was kept, so a mistyped code is never kept.
 * - **A new code** (a run whose `household` says `fresh`): for a code that others know. The TV
 *   frees its own seat on the kept code (the seat list names it; a code whose seat is gone has
 *   none to free), then makes a household of a new code, which takes the kept one's place before
 *   it is sent, as a create's. A removal past the household's cap is `conflict` with `until`, and
 *   leaves everything as it was. The licences stay on the old code until support moves them.
 * - **A replaced code:** once they moved, the old code answers 410 to a create or a join:
 *   `replaced`. The kept code is then forgotten (it can never join again), and stays when another was typed.
 * - **The seats** (step 73b1): `seats()` lists the household's TVs (`POST <base>/v1/licence/seats`)
 *   and `remove()` frees one (`POST <base>/v1/licence/seat/remove`), each label opened with the
 *   household's label key. Both name the TV by its kept key and the household by the kept code,
 *   or by a typed one (a TV with no seat freeing one on a full code); no token comes back. A
 *   removal past the household's cap (step 78x4) is a 409 whose body says when one more is
 *   allowed: `conflict` with `until`.
 * - **The link's sender** (step 73b2b1): `link()` sends the kept code (a restore's `{code}` too:
 *   the code's text is what goes) to a new TV's link session, by the code that TV shows: its key
 *   from `GET <base>/v1/link/<pairCode>` (a link's session only), the code sealed to it
 *   (`sealHouseholdLink`), then `POST …/payload`. `linkProgress()` reads `GET …/status` for the
 *   new TV's status. Neither needs the TV's licence key; no code kept: `refused`, nothing sent.
 * - **A purchase** (step 74a2): a run with `purchase` (the store's country, store, product and
 *   receipt) posts it for the kept household (`POST <base>/v1/licence/purchase`: the check's four
 *   fields, the household's id and auth, and the purchase's four), in place of the check; its
 *   token is taken as the check's. The household comes first, by a create: the store sells to the
 *   household's id (`householdId()`, Samsung's `CustomID`), so none kept is `refused`, nothing sent.
 *   404 is `unknown` (no such household), 409 `conflict` (a receipt another household holds).
 * - **A voucher** (step 74a2): a run with `voucher` redeems it (`POST <base>/v1/licence/redeem`:
 *   the check's four fields and the code), in place of the check; no household needed. 404 is
 *   `unknown` (no such voucher), 409 `used`, 403 `country` (step 90e: a website code locked to
 *   another country than the TV's), 410 `expired` (step 94d1: past its redeem-by date).
 * - **The money back** (`refund`): a token of a licence this TV bought says until when it may be
 *   asked for (`refund`, protocol's `tokenRefundSchema`); a run with `refund` asks
 *   (`POST <base>/v1/licence/refund-request`, the check's four fields), in place of the check, and
 *   its token then says `asked`. 409 (its days are over) is `conflict`, with the check's token
 *   after it. Where a licence that was used isn't paid back (`usedFrom`), `used()` keeps that the
 *   TV played something from then on (`kv`, `licence.used`: the `usedFrom` it was for, so a later
 *   licence starts afresh), and the answers offer none.
 * - **Samsung's lists' CheckValues** (step 76a1): `samsungList()` asks the server for what
 *   Samsung Checkout's product list (the TV's two fields and its country) or the kept household's
 *   purchase list (with the household's id and auth, and the page) needs: the app id, the zone and
 *   the `CheckValue`, which only the server can key. No TV key kept, or no household for the
 *   purchase list: `refused`, nothing sent. 404 is `unknown` (no such household).
 * - **A payment start** (decision 20, step 90b1): `paymentStart()` tells the server this TV is
 *   about to pay for the kept household at Paymentwall (`POST <base>/v1/licence/payment`, the seat
 *   list's four fields; 204), so the One its pingback brings covers this TV. No TV key or household
 *   kept: `refused`, nothing sent. 404 is `unknown`, 409 `conflict` (this TV has no seat there).
 *   With `product` (step 90c2: the upgrade), that too: 409 is then also a code that may not upgrade.
 *
 * Answers and failures never hold a URL, an id or a secret: the app may log them. The
 * exceptions are `householdId()` and `samsungList()`'s key, which main hands only to the store.
 */
import { deriveBackupMaster, deriveHouseholdKey, fromBase64Url, householdKeys, licenceKeys, newHouseholdCode, openSeatLabel, randomBytes, sealHouseholdLink, sealSeatLabel, toBase64Url, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import type { LicencePlatform, LicenceProduct, LicenceTokenDoc, PurchaseStore, SamsungZone, TokenRefund } from '@lablo/protocol/licence';
import { AGREEMENT_LANGS, LICENCE_PLATFORMS, LICENCE_PRODUCTS, PURCHASE_STORES, SAMSUNG_LIST_PAGES_MAX, SEAT_LABEL_MAX_BYTES, licenceTokenDocSchema, licenceTokenResponseSchema, samsungListResponseSchema, seatListResponseSchema, seatRemoveRefusalSchema, storeRef, voucherCode } from '@lablo/protocol/licence';
import type { PairStatus } from '@lablo/protocol/pairing';
import { pairCode, pairProgressResponseSchema, pairTvKeyResponseSchema } from '@lablo/protocol/pairing';
import { LICENCE_QUIET_DAYS, RULE_DAY_MS, versionParts } from '@lablo/protocol/rules';
import type { TvEraseKept } from '@lablo/protocol/tv-data';
import { TV_DATA_TOKEN, tvEraseResponseSchema } from '@lablo/protocol/tv-data';
import { tvIdLabel } from '@lablo/protocol/tv-id';
import { BACKUP_MASTER_KEY, readMasterRecord, secretCheck } from './backup-master';
import type { DeriveMaster } from './backup-service';
import type { ByteRequest, ByteResponse, ByteTransport } from './bytes';
import type { PolicyLicence } from './config-policy';
import type { HouseholdRecord } from './household-record';
import { LICENCE_HOUSEHOLD_KEY, isHouseholdCode, readHousehold } from './household-record';
import { getValue, onSuccess, transact } from './idb';
import type { LicenceMasterRecord, LicenceSource } from './licence-master';
import { LICENCE_MASTER_KEY, readKeptMaster } from './licence-master';
import type { LicenceClock, LicenceStatus, ServerReach } from './licence-state';
import { advanceClock, firstStart, lastContact, licenceStatus, readLicenceClock, trustedNow } from './licence-state';
import type { RpcContext } from './rpc';
import { STORE } from './schema';
import { askRoot, otherHost, reachOf, unanswered } from './server-reach';
import type { Clock } from './throttle';
import { REAL_CLOCK } from './throttle';
import type { TvAnswers } from './tv-answers';
import { TV_ANSWERS_KEY, readTvAnswers } from './tv-answers';
import type { TvSent } from './tv-answers-store';
import { forgetTvAnswer, markTvSent } from './tv-answers-store';

// The master's `kv` record is licence-master.ts's: the sync worker reads it too (step 80e1b).
export type { LicenceMasterRecord, LicenceSource } from './licence-master';
export { LICENCE_MASTER_KEY } from './licence-master';
/** `kv`'s key for the last token taken: `{doc, sig}` as the server sent it. */
export const LICENCE_TOKEN_KEY = 'licence.token';
/** `kv`'s key for the clock (`LicenceClock`). */
export const LICENCE_CLOCK_KEY = 'licence.clock';
/** `kv`'s key for the TV's first start (a number; `firstStart`). */
export const LICENCE_FIRST_KEY = 'licence.first';
/** `kv`'s key for the last contact with our server but its licence answers (a number; `lastContact`). */
export const LICENCE_CONTACT_KEY = 'licence.contact';
/** `kv`'s key for the `usedFrom` of the last licence this TV used, where only an unused one is paid back (a number). */
export const LICENCE_USED_KEY = 'licence.used';
// The household's `kv` record (step 73a) is household-record.ts's: the backup worker reads it too.
export type { HouseholdRecord } from './household-record';
export { LICENCE_HOUSEHOLD_KEY } from './household-record';

/** How long the check may take, its whole answer read. */
export const LICENCE_TIMEOUT_MS = 10_000;
/** The largest answer read: a token's doc is at most 2048 characters, plus its signature. */
export const LICENCE_ANSWER_MAX_BYTES = 4096;

/** One run of the licence worker. */
export interface LicenceRunRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
  platform: LicencePlatform;
  /** major.minor.patch. */
  appVersion: string;
  /** The build's app id: with the platform, the backup's scrypt salt. */
  appId: string;
  /** The device ID after "Allow" (the backup's request), else `null`. Only the first run that chooses reads it. */
  secret: string | null;
  /**
   * The user said "Not now" to the device ID (step 78x1a): with no `secret`, the seed chosen has no
   * free trial. Only the first run that chooses reads it; absent is `false` (the platform gave no ID).
   */
  declined?: boolean;
  /** The user allows the device ID after "Not now" (step 96y): `secret` is it; in place of the check. */
  allow?: boolean;
  /** The config's licence policy for this TV (`ConfigPolicy.licence`), `null` without one. */
  policy: PolicyLicence | null;
  /** The app's running time this install has counted, in ms (main's count). */
  counted: number;
  /** A config came from our server since the last run (step 98b2): contact, as a licence answer is. Absent is `false`. */
  contact?: boolean;
  /** Nobody asked for this run: where nothing locks the TV it sends nothing for 30 days after its last check. Absent is `false`. */
  quiet?: boolean;
  /**
   * A create (step 73a): the household made, or the kept one, and this TV seated in it under
   * `label` (the TV's brand and model; at most `SEAT_LABEL_MAX_BYTES` of UTF-8), in place of the check.
   * With `code` (step 73b1, a typed Lablo code exactly as a TV makes it), a join of that household.
   * With `fresh`, a new code in the kept one's place: this TV leaves that household first.
   */
  household?: { label: string; code?: string; fresh?: true } | null;
  /** The buyer asks for the money back, in place of the check. Absent is `false`. */
  refund?: boolean;
  /** A purchase (step 74a2): the store's receipt, posted for the kept household in place of the check. */
  purchase?: LicencePurchase | null;
  /** A voucher (step 74a2): 12 Crockford characters, redeemed in place of the check. */
  voucher?: string | null;
  /** The country the TV's store says it is in (step 94c4, `Platform.storeCountry`): two letters, upper case; sent with the check only. */
  storeCountry?: string | null;
}

/** What a store sold (step 74a2), for the kept household. */
export interface LicencePurchase {
  /** The country the store sold in: ISO 3166-1 alpha-2, upper case (Samsung's comes from the TV). */
  country: string;
  store: PurchaseStore;
  product: LicenceProduct;
  /** The store's own reference: Samsung's invoice id, the fake store's receipt (`storeRef`). */
  receipt: string;
  /** The terms the buyer agreed to in the box beside the pay button (Task 10); none: none sent. */
  agreed?: LicenceAgreed;
}

/**
 * What a buyer agreed to (Task 10): the terms' version (`YYYY-MM-DD`), the language read (one of
 * `AGREEMENT_LANGS`) and when, on this TV's clock (whole milliseconds).
 */
export interface LicenceAgreed {
  version: string;
  lang: string;
  at: number;
}

/** A seat list's request (step 73b1). */
export interface LicenceSeatsRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
  /** A typed Lablo code (exactly as a TV makes it) naming the household; default the kept one. */
  code?: string | null;
}

/** A removal's request (step 73b1): the seat to free. */
export interface LicenceRemoveRequest extends LicenceSeatsRequest {
  /** The server's seat id: 16 bytes, base64url. */
  seat: string;
}

/** One TV in the household, its label opened (step 73b1). */
export interface LicenceSeat {
  seat: string;
  /** The TV's label, or `null` when it doesn't open with the household's label key. */
  label: string | null;
  addedAt: number;
  /** Its latest check. */
  seenAt: number;
  /** This TV. */
  self: boolean;
  /** A licence covers it now (RELAY step 96m1); false when the server didn't say. */
  covered: boolean;
}

/**
 * The household's TVs, or why not (`refused` too when no TV key or household is kept: nothing
 * sent). `conflict` (step 78x4): a removal past the household's cap, with `until`, the server's
 * time when one more is allowed.
 */
export type LicenceSeatsResult = { ok: true; seats: LicenceSeat[] } | { ok: false; failure: 'conflict'; until: number } | { ok: false; failure: Exclude<LicenceFailure, 'conflict'> };

/** A payment start's request (decision 20, step 90b1): always this TV's, for the kept household. */
export interface LicencePaymentStartRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
  /**
   * The product about to be paid for (step 90c2: sent only for the upgrade, which the server
   * refuses with 409, `conflict`, to a code that holds no One or holds a Home). Absent: none sent.
   */
  product?: LicenceProduct;
  /**
   * The box beside the pay button (Task 10). Absent ("Buy on your phone", whose page has its own
   * box): the terms this TV agreed to last (`tv.answers`), if any. The server refuses a start
   * without the terms now published (`agree`).
   */
  agreed?: LicenceAgreed;
}

/**
 * Whether the server kept this TV as the household's payment start (step 90b1), or why not
 * (`refused` too when no TV key or household is kept: nothing sent).
 */
export type LicencePaymentStartResult = { ok: true } | { ok: false; failure: LicenceFailure };

/** "Your data"'s request (legal run, Task 11): always this TV's, with the kept household's proof when there is one. */
export interface LicenceDataRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
}

/** What the server keeps about this TV (`/v1/tv/data`), counted: the page a phone opens has the rest. */
export interface LicenceHeldCount {
  /** Its own record: it checked at least once. */
  tv: boolean;
  countries: number;
  seat: boolean;
  licences: number;
  agreements: number;
  /** The household's, for a TV with a Lablo code: its TVs, the synced copies and the mails kept. */
  household: { tvs: number; syncCopies: number; mails: number } | null;
}

/**
 * What the server keeps, and the page's path and token (`/data/<token>`, null while the server
 * can't sign one), or why not. `held` null: no TV key is kept, so the server knows nothing of
 * this TV (nothing sent).
 */
export type LicenceDataResult = { ok: true; held: LicenceHeldCount | null; page: string | null } | { ok: false; failure: LicenceFailure };

/** What an erase kept (`TV_ERASE_KEPT`; none sent when no TV key is kept), or why not (`blocked`: write to us). */
export type LicenceEraseResult = { ok: true; kept: TvEraseKept[] } | { ok: false; failure: LicenceFailure };

/** `/v1/tv/data`'s answer may list many countries and licences: more room than the licence's answers. */
export const TV_DATA_ANSWER_MAX_BYTES = 64 * 1024;

/** The page's path as the server makes it. */
const TV_DATA_PAGE = new RegExp('^/data/' + TV_DATA_TOKEN.source.slice(1));

/**
 * What Samsung's list needs (step 76a1): the product list's for the TV's country, or the kept
 * household's purchase list's for one page (1 to `SAMSUNG_LIST_PAGES_MAX`).
 */
export interface LicenceSamsungRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
  list: 'products' | 'purchases';
  /** The TV's own country (Samsung's `CONFIG_KEY_SERVICE_COUNTRY`): ISO 3166-1 alpha-2, upper case. */
  country: string;
  /** The purchase list's page. */
  page?: number;
}

/** The app id and zone the server's Samsung calls use, and the list's `CheckValue`; or why not. */
export type LicenceSamsungResult = { ok: true; appId: string; zone: SamsungZone; checkValue: string } | { ok: false; failure: LicenceFailure };

/** A link's request (step 73b2b1): the code a new TV shows on its link screen. */
export interface LicenceLinkRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
  /** The new TV's pairing code: 8 Crockford characters, upper case (`pairCode`). */
  pairCode: string;
}

/**
 * Why the code wasn't sent (step 73b2b1): no code kept (`refused`, nothing sent) or a 400, 401 or
 * 413; no link session has the pairing code, it ended, or it is another purpose's (`unknown`, a
 * 404); a code was sent to it before (`used`, a 409); 429 (`rate`); no connection, the time limit,
 * another status or an answer that isn't the key, a long answer.
 */
export type LicenceLinkFailure = 'refused' | 'unknown' | 'used' | 'rate' | 'network' | 'timeout' | 'status' | 'too-large';

/** Whether the code went to the new TV's session. */
export type LicenceLinkResult = { ok: true } | { ok: false; failure: LicenceLinkFailure };

/**
 * How far the sent code got (step 73b2b1): the new TV's session `open` (nothing sent yet), the code
 * `sent`, `received` by the new TV, `done` with its status; `ended` (404: the session is gone or
 * ended with nothing sent); `failed` when the progress couldn't be read.
 */
export type LicenceLinkProgress =
  | { state: 'open' | 'sent' | 'received' | 'ended' }
  | { state: 'done'; status: PairStatus }
  | { state: 'failed'; failure: LicenceLinkFailure };

/**
 * Why the check (or the create) gave no token: no connection, the time limit, a status, 429, a
 * refusal (400, 401, 413; a create, a purchase or a voucher with no policy; a purchase with no
 * household kept), a 409 (a create: a sixth seat, or the TV seated in another household; a
 * purchase: a receipt another household holds; a refund asked for after its days; a new code while
 * the old one may free no more seats: `until`), a Lablo code whose licences moved to a new one
 * (`replaced`, a create's or a join's 410), a 404 for a join, the seats, a purchase or a
 * voucher (`unknown`: no household has the code, the seat is gone, no such voucher), a used
 * voucher (`used`, a 409), a code the panel closed (`stopped`, a 409 `{ error: 'stopped' }`, terms 9.3), a website code locked to another country (`country`, a voucher's 403,
 * step 90e), a blocked TV (`blocked`, a 403 `{ error: 'blocked' }` at any route, step 94c4), a country
 * where Lablo isn't offered (`not-offered`, a 403 `{ error: 'not_offered' }`), a payment start or
 * Samsung's product list without the terms now published (`agree`, a 403 `{ error: 'agree_first' }`), a long
 * answer, a bad token, or storage that can't keep the TV's key or its household.
 */
export type LicenceFailure = 'network' | 'timeout' | 'status' | 'rate' | 'refused' | 'conflict' | 'unknown' | 'used' | 'stopped' | 'country' | 'expired' | 'replaced' | 'blocked' | 'not-offered' | 'agree' | 'too-large' | 'bad-token' | 'storage';

/** Where the state's token came from: this check, the cache, or none. */
export type LicenceTokenSource = 'fresh' | 'cached' | 'none';

export interface LicenceResult {
  status: LicenceStatus;
  token: LicenceTokenSource;
  /** Why the check gave no token (`null`: a fresh token, or no check sent without a policy). */
  failure: LicenceFailure | null;
  /** A Lablo code is kept (step 73a): this TV made or joined a household, or a restore brought its code. */
  household: boolean;
  /** This TV's ID (`tvIdLabel`, step 94c4) for the Licence page, About and the blocked screen; absent before it has keys (no licence policy, or storage that failed). */
  tvId?: string;
  /** What the check reached; absent: none was sent, or it was asked for something else. */
  reach?: ServerReach;
  /** This TV said "Not now" to its device ID, and allowing it now would start (or find) its trial (step 96y); absent: it wouldn't. */
  canAllow?: true;
  /** The money back for a licence this TV bought: until when it may be asked for, or that it was. Absent: nothing to ask for, or the licence was used where that counts. */
  refund?: TokenRefund;
  /** The buyer's copy of the contract for a licence this TV bought (the token's `receipt`): the site's `/receipt/<it>`. Absent: none. */
  receipt?: string;
  /** When this TV may leave its Lablo code for a new one (the server's time): a `conflict` of a new code's run alone. */
  until?: number;
}

/** Events the licence worker pushes. */
export interface LicenceEvents extends Record<string, unknown> {
  /** The state from the cache, before the check. */
  cached: LicenceResult;
}

export interface LicenceServiceOptions {
  openDb: () => Promise<IDBDatabase>;
  transport: ByteTransport;
  /** The TV's clock and the time limit's (default the real one). */
  clock?: Clock;
  /** The TV's online flag (default: on). */
  online?: () => boolean;
  /** Asks another server for its root (default `askRoot`). */
  ask?: (root: string) => Promise<unknown>;
  /** The device ID's master (default `deriveBackupMaster`, scrypt). */
  derive?: DeriveMaster;
  /** Default `randomBytes` (the platform's CSPRNG). */
  random?: (length: number) => Uint8Array;
  /** A new Lablo code (default `newHouseholdCode`). */
  newCode?: () => string;
  /** The household key of a code (default `deriveHouseholdKey`, scrypt). */
  deriveHousehold?: (code: string) => Promise<Uint8Array>;
}

/**
 * An answer's text, or why none (with the status when one came: a 404 is `unknown` where a
 * household is named). A 409 (`conflict`) brings its body's text when it could be read.
 */
type Answer = { failure: null; text: string } | { failure: LicenceFailure; status: number; text?: string };

const ORIGIN = /^https?:\/\/[^/?#\s]+$/i;

function isPolicy(policy: unknown): policy is PolicyLicence {
  if (typeof policy !== 'object' || policy === null) return false;
  const { lockFrom, trialDays, graceDays, tokenKeys } = policy as Partial<PolicyLicence>;
  return (lockFrom === null || typeof lockFrom === 'number') && typeof trialDays === 'number' && typeof graceDays === 'number' && Array.isArray(tokenKeys);
}

/** Whether `label` is text of 1 to `SEAT_LABEL_MAX_BYTES` UTF-8 bytes. */
function isLabel(label: unknown): label is string {
  return typeof label === 'string' && label !== '' && utf8(label).length <= SEAT_LABEL_MAX_BYTES;
}

function checkRequest(request: LicenceRunRequest): void {
  const { base, platform, appVersion, appId, secret, policy, counted, household } = request;
  // (`exec` reads anything that isn't text as text, which never matches.)
  if (ORIGIN.exec(base) === null) throw new TypeError("A licence run's base is the API's http(s) origin");
  if (LICENCE_PLATFORMS.indexOf(platform) === -1) throw new TypeError("A licence run's platform is tizen, webos, android or browser");
  if (typeof appVersion !== 'string' || versionParts(appVersion) === null) throw new TypeError("A licence run's version is major.minor.patch");
  if (typeof appId !== 'string' || appId === '') throw new TypeError('A licence run needs the app id');
  if (secret !== null && (typeof secret !== 'string' || secret === '')) throw new TypeError("A licence run's secret is a device ID or null");
  if (request.declined !== undefined && typeof request.declined !== 'boolean') throw new TypeError("A licence run's `declined` is true or false");
  if (request.allow !== undefined && typeof request.allow !== 'boolean') throw new TypeError("A licence run's `allow` is true or false");
  if (policy !== null && !isPolicy(policy)) throw new TypeError("A licence run's policy is the config's, or null");
  if (typeof counted !== 'number' || !isFinite(counted) || counted < 0) throw new TypeError("A licence run's count is a time in ms");
  if (request.contact !== undefined && typeof request.contact !== 'boolean') throw new TypeError("A licence run's `contact` is true or false");
  if (request.refund !== undefined && typeof request.refund !== 'boolean') throw new TypeError("A licence run's `refund` is true or false");
  if (request.quiet !== undefined && typeof request.quiet !== 'boolean') throw new TypeError("A licence run's `quiet` is true or false");
  if (household !== undefined && household !== null && (typeof household !== 'object' || !isLabel(household.label))) throw new TypeError("A create's label is text of 1 to 160 bytes");
  if (household !== undefined && household !== null && household.code !== undefined && !isHouseholdCode(household.code)) throw new TypeError("A join's code is a Lablo code as a TV makes it");
  if (household !== undefined && household !== null && household.fresh === true && household.code !== undefined) throw new TypeError('A new code is never a typed one');
  const { purchase, voucher } = request;
  const buying = purchase !== undefined && purchase !== null;
  const redeeming = voucher !== undefined && voucher !== null;
  if ((household !== undefined && household !== null ? 1 : 0) + (buying ? 1 : 0) + (redeeming ? 1 : 0) + (request.allow === true ? 1 : 0) + (request.refund === true ? 1 : 0) > 1) throw new TypeError('A licence run is a check, a create, a purchase, a voucher, an allow or a refund: one at a time');
  if (request.quiet === true && ((household !== undefined && household !== null) || buying || redeeming || request.allow === true || request.refund === true)) throw new TypeError('A quiet licence run asks for nothing');
  if (buying && !isPurchase(purchase)) throw new TypeError("A purchase is the store's country, store, product and receipt");
  const store = request.storeCountry;
  if (store !== undefined && store !== null && (typeof store !== 'string' || !/^[A-Z]{2}$/.test(store))) throw new TypeError("A licence run's store country is two capital letters");
  if (redeeming && !voucherCode.safeParse(voucher).success) throw new TypeError('A voucher is 12 Crockford characters, upper case');
}

/** A country as the purchase names it: ISO 3166-1 alpha-2, upper case (protocol's `country`). */
const COUNTRY = /^[A-Z]{2}$/;

/** Whether `purchase` is a store's country, a store that posts receipts, a product and a receipt. */
function isPurchase(purchase: unknown): purchase is LicencePurchase {
  if (typeof purchase !== 'object' || purchase === null) return false;
  const { country, store, product, receipt, agreed } = purchase as Partial<LicencePurchase>;
  return COUNTRY.exec(country as string) !== null && PURCHASE_STORES.indexOf(store!) !== -1 && LICENCE_PRODUCTS.indexOf(product!) !== -1 && storeRef.safeParse(receipt).success && (agreed === undefined || isAgreed(agreed));
}

/** Whether `agreed` is a version, one of `AGREEMENT_LANGS` and a time, so that none needs escaping. */
function isAgreed(agreed: unknown): agreed is LicenceAgreed {
  if (typeof agreed !== 'object' || agreed === null) return false;
  const { version, lang, at } = agreed as Partial<LicenceAgreed>;
  return typeof version === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(version) && AGREEMENT_LANGS.indexOf(lang as (typeof AGREEMENT_LANGS)[number]) !== -1 && typeof at === 'number' && at >= 0 && at % 1 === 0;
}

/** `agreed` as a request's field, with its leading comma; none: nothing. */
function agreedField(agreed: LicenceAgreed | undefined): string {
  return agreed === undefined ? '' : ',"agreed":{"version":"' + agreed.version + '","lang":"' + agreed.lang + '","at":' + agreed.at + '}';
}

/** The terms this TV agreed to last (`tv.answers`), as a payment's field; none, or a broken one: undefined. */
async function keptAgreed(db: IDBDatabase): Promise<LicenceAgreed | undefined> {
  const said = readTvAnswers(await kvValue(db, TV_ANSWERS_KEY)).agreed;
  if (said === undefined) return undefined;
  const agreed = { version: said.version, lang: said.lang, at: said.at };
  return isAgreed(agreed) ? agreed : undefined;
}

/** A seat id: 16 bytes in base64url (22 characters). */
const SEAT_ID = /^[A-Za-z0-9_-]{22}$/;

function checkSeatsRequest(request: LicenceSeatsRequest, seat: string | null): void {
  if (ORIGIN.exec(request.base) === null) throw new TypeError("A seat list's base is the API's http(s) origin");
  if (request.code !== undefined && request.code !== null && !isHouseholdCode(request.code)) throw new TypeError("A seat list's code is a Lablo code as a TV makes it");
  if (seat !== null && (typeof seat !== 'string' || SEAT_ID.exec(seat) === null)) throw new TypeError('A seat is 16 bytes, base64url');
}

function checkSamsungRequest(request: LicenceSamsungRequest): void {
  if (ORIGIN.exec(request.base) === null) throw new TypeError("A Samsung list's base is the API's http(s) origin");
  if (request.list !== 'products' && request.list !== 'purchases') throw new TypeError("A Samsung list is Samsung's products or the household's purchases");
  if (COUNTRY.exec(request.country) === null) throw new TypeError("A Samsung list's country is the TV's: two letters, upper case");
  const page = request.page;
  if (request.list === 'purchases' && (typeof page !== 'number' || page % 1 !== 0 || page < 1 || page > SAMSUNG_LIST_PAGES_MAX)) throw new TypeError(`A purchase list's page is 1 to ${SAMSUNG_LIST_PAGES_MAX}`);
}

function checkLinkRequest(request: LicenceLinkRequest): void {
  if (ORIGIN.exec(request.base) === null) throw new TypeError("A link's base is the API's http(s) origin");
  if (!pairCode.safeParse(request.pairCode).success) throw new TypeError("A link's code is 8 Crockford characters, upper case");
}

/** A link's failure (step 73b2b1): 404 is `unknown`, 409 `used`, the others as the transport's. */
function linkFailure(answer: { failure: LicenceFailure; status: number }): LicenceLinkFailure {
  if (answer.status === 404) return 'unknown';
  if (answer.status === 409) return 'used';
  const failure = answer.failure;
  return failure === 'refused' || failure === 'rate' || failure === 'network' || failure === 'timeout' || failure === 'too-large' ? failure : 'status';
}

/** The kept master record's bytes, or `null` when it isn't one. */
function readLicenceMaster(record: unknown): Uint8Array | null {
  const kept = readKeptMaster(record);
  return kept === null ? null : kept.master;
}

/** The TV's licence keys, where they came from, and whether it has a free trial (step 78x1a). */
interface TvKeys {
  readonly keys: LicenceKeys;
  readonly source: LicenceSource;
  readonly trial: boolean;
}

/**
 * Whether a TV whose seed has no trial may allow its device ID now (step 96y): locked for want of
 * one, past a pass, or free only until a rule's later day. Not licensed, blocked, past a token's
 * hold (that token may hold a licence), where no rule locks, or before any config (it counts a
 * trial whatever it said, and no key could verify the answer).
 */
function mayAllow(policy: PolicyLicence | null, status: LicenceStatus): boolean {
  if (policy === null || policy.neverOnline === true) return false;
  return status.state === 'trial' || (status.state === 'locked' && (status.reason === 'no-trial' || status.reason === 'over'));
}

/** The text's JSON value, `undefined` when it isn't JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * What a 403's body says: the TV is blocked (step 94c4: `{ error: 'blocked' }`, the panel's block
 * or freeze), Lablo isn't offered in its country (`{ error: 'not_offered' }`), or neither.
 */
function refusalOf(value: unknown): LicenceFailure {
  const error = typeof value === 'object' && value !== null ? (value as { error?: unknown }).error : undefined;
  return error === 'blocked' ? 'blocked' : error === 'not_offered' ? 'not-offered' : error === 'agree_first' ? 'agree' : 'status';
}

/** A voucher's 409: a code the panel closed (`{ error: 'stopped' }`, terms 9.3) or one used up (any other body). */
function conflictOf(text: string | undefined): 'stopped' | 'used' {
  const value = text === undefined ? null : parseJson(text);
  return typeof value === 'object' && value !== null && (value as { error?: unknown }).error === 'stopped' ? 'stopped' : 'used';
}

/**
 * `/v1/tv/data`'s answer (`TvDataResponse`) counted, or `null` when it isn't one. Read by hand, not
 * by a schema: the TV shows counts only, and the page shows the rest.
 */
function readTvData(value: unknown): { held: LicenceHeldCount; page: string | null } | null {
  if (typeof value !== 'object' || value === null) return null;
  const { held, page } = value as { held?: unknown; page?: unknown };
  if (page !== null && (typeof page !== 'string' || TV_DATA_PAGE.exec(page) === null)) return null;
  if (typeof held !== 'object' || held === null) return null;
  const { tv, countries, seat, licences, agreements, household } = held as Record<string, unknown>;
  if (!isRecordOrNull(tv) || !isRecordOrNull(seat) || !isRecordOrNull(household) || !Array.isArray(countries) || !Array.isArray(licences) || !Array.isArray(agreements)) return null;
  let home: LicenceHeldCount['household'] = null;
  if (household !== null) {
    const { tvs, syncCopies, mails } = household as Record<string, unknown>;
    if (!isCount(tvs) || !isCount(syncCopies) || !isCount(mails)) return null;
    home = { tvs, syncCopies, mails };
  }
  return { held: { tv: tv !== null, countries: countries.length, seat: seat !== null, licences: licences.length, agreements: agreements.length, household: home }, page };
}

function isRecordOrNull(value: unknown): value is Record<string, unknown> | null {
  return value === null || (typeof value === 'object' && !Array.isArray(value));
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value % 1 === 0;
}

/**
 * A token (`{doc, sig}`, as sent or as kept) as this TV's verified doc, or `null`: the signature
 * against `tokenKeys` before anything reads the doc, then the protocol's schema and `tvIdHash`.
 */
function readToken(value: unknown, tokenKeys: readonly string[], keys: LicenceKeys): LicenceTokenDoc | null {
  const token = licenceTokenResponseSchema.safeParse(value);
  if (!token.success || !verifyLicenceToken(token.data, tokenKeys)) return null;
  const doc = licenceTokenDocSchema.safeParse(parseJson(token.data.doc));
  return doc.success && doc.data.tvIdHash === keys.tvIdHash ? doc.data : null;
}

/** A kept time (the first start, the last contact), or `null`. */
function readTime(value: unknown): number | null {
  return typeof value === 'number' && isFinite(value) ? value : null;
}

/** What the state counts from but the token: the first start, the last contact (step 98b2), and the `usedFrom` of the last licence used. */
interface LicenceStarts {
  readonly first: number;
  readonly contact: number | null;
  readonly used: number | null;
}

/** What `token` says of the money back at `now`: nothing once its days are over, or once the licence was used where that counts (`used`). */
function refundOf(token: LicenceTokenDoc | null, used: number | null, now: number): TokenRefund | null {
  if (token === null || token.state !== 'licensed' || token.refund === undefined) return null;
  const refund = token.refund;
  if (refund.state === 'open' && (now >= refund.until || (refund.usedFrom !== undefined && used !== null && used >= refund.usedFrom))) return null;
  return refund;
}

export class LicenceService {
  private readonly clock: Clock;
  private readonly derive: DeriveMaster;
  private readonly random: (length: number) => Uint8Array;
  private readonly newCode: () => string;
  private readonly deriveHousehold: (code: string) => Promise<Uint8Array>;

  constructor(private readonly options: LicenceServiceOptions) {
    this.clock = options.clock ?? REAL_CLOCK;
    this.derive = options.derive ?? deriveBackupMaster;
    this.random = options.random ?? randomBytes;
    this.newCode = options.newCode ?? newHouseholdCode;
    this.deriveHousehold = options.deriveHousehold ?? ((code) => deriveHouseholdKey(code));
  }

  /** The kept Lablo code (step 73a), or `null`: licence.js shows it. */
  async code(): Promise<string | null> {
    const db = await this.options.openDb();
    try {
      const kept = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY));
      return kept === null ? null : kept.code;
    } finally {
      db.close();
    }
  }

  /**
   * The kept household's id (step 74a2), or `null`: the store sells to it (Samsung's `CustomID`), so
   * a purchase can name it. A restore's code gets its key derived and kept. Nothing is sent.
   */
  async householdId(): Promise<string | null> {
    const db = await this.options.openDb();
    try {
      const key = await this.named(db, null);
      return key === null ? null : householdKeys(key).householdId;
    } finally {
      db.close();
    }
  }

  /** This TV used the licence whose token says `usedFrom` (a play from then on): kept, so its money back is offered no more. */
  async used(usedFrom: number): Promise<void> {
    if (readTime(usedFrom) === null) throw new TypeError('A used licence is named by its time');
    const db = await this.options.openDb();
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        tx.objectStore(STORE.kv).put(usedFrom, LICENCE_USED_KEY);
      });
    } finally {
      db.close();
    }
  }

  /** One run; see the module's comment. */
  async run(request: LicenceRunRequest, onCached?: (result: LicenceResult) => void): Promise<LicenceResult> {
    checkRequest(request);
    const db = await this.options.openDb();
    try {
      const kept = readLicenceClock(await kvValue(db, LICENCE_CLOCK_KEY));
      let clock = advanceClock(kept, request.counted, null);
      const keptFirst = readTime(await kvValue(db, LICENCE_FIRST_KEY));
      const tvNow = this.clock.now();
      const first = keptFirst !== null ? firstStart(keptFirst, tvNow) : trustedNow(clock, null, tvNow);
      const keptContact = readTime(await kvValue(db, LICENCE_CONTACT_KEY));
      const contact = lastContact(keptContact, request.contact === true, trustedNow(clock, first, tvNow), tvNow);
      const starts: LicenceStarts = { first, contact, used: readTime(await kvValue(db, LICENCE_USED_KEY)) };
      const policy = request.policy;
      const create = request.household !== undefined && request.household !== null;
      // A join (step 73b1): the typed code's household, kept only once its token is taken.
      const joining = create && typeof request.household!.code === 'string' ? request.household!.code : null;
      // A purchase or a voucher (step 74a2), in place of the check.
      const buying = request.purchase !== undefined ? request.purchase : null;
      const voucher = request.voucher !== undefined ? request.voucher : null;
      const refund = request.refund === true;
      let until: number | null = null;
      let token: LicenceTokenDoc | null = null;
      let source: LicenceTokenSource = 'none';
      let failure: LicenceFailure | null = null;
      let fresh: unknown = null;
      /** What the server has now of this TV's agreements, under which number. */
      let sent: { texts: TvSent[]; tvIdHash: string } | null = null;
      let household = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY)) !== null;
      // A TV with no trial (step 78x1a) has none before its first token either; a choice that
      // couldn't be kept goes by what it would have chosen.
      let trial = true;
      let tvId: string | null = null;
      // A seed with no trial: "Allow this TV's ID" may replace it (step 96y).
      let seedNoTrial = false;
      // No check without a reason: the kept token is the answer.
      let silent = false;
      if (policy !== null) {
        let keys = await this.keys(db, request);
        trial = keys !== null ? keys.trial : request.secret !== null || request.declined !== true;
        seedNoTrial = keys !== null && keys.source === 'seed' && !keys.trial;
        if (keys !== null) {
          tvId = tvIdLabel(keys.keys.tvIdHash);
          token = readToken(await kvValue(db, LICENCE_TOKEN_KEY), policy.tokenKeys, keys.keys);
          if (token !== null) source = 'cached';
        }
        const cached = this.result(policy, token, starts, clock, source, null, household, trial, tvId, seedNoTrial);
        const answers = readTvAnswers(await kvValue(db, TV_ANSWERS_KEY));
        silent = request.quiet === true && (keys === null || unsent(answers, keys.keys.tvIdHash).length === 0) && !household && policy.lockFrom === null && token !== null && token.state === 'exempt' && cached.status.now < token.serverNow + LICENCE_QUIET_DAYS * RULE_DAY_MS;
        if (onCached) onCached(cached);
        // The device ID's identity (step 96y), kept only once its token is taken.
        let allowed: LicenceMasterRecord | null = null;
        if (request.allow === true && keys !== null && keys.source === 'seed') {
          if (request.secret === null || cached.canAllow !== true) failure = 'refused';
          else {
            allowed = await this.device(db, request, request.secret);
            keys = { keys: licenceKeys(fromBase64Url(allowed.master)!), source: 'device', trial: true };
          }
        }
        // A new code: this TV leaves the kept one first.
        if (keys !== null && create && request.household!.fresh === true) {
          const left = await this.leave(db, request.base);
          if (left !== null) {
            failure = left.failure;
            until = left.until;
          }
        }
        // A create keeps its household first: a code that can't be kept is never sent.
        const made = keys !== null && create && failure === null ? (joining !== null ? { code: joining, key: await this.deriveHousehold(joining) } : await this.household(db, request.household!.fresh === true)) : null;
        if (made !== null && joining === null) household = true;
        // A purchase names the kept household (a restore's code gets its key derived and kept).
        const paying = keys !== null && buying !== null ? await this.named(db, null) : null;
        if (silent) {
          // The kept token is the answer.
        } else if (failure !== null) {
          // An allow this TV can't have (step 96y), or a code it couldn't leave: nothing more is sent.
        } else if (keys === null || (create && made === null)) {
          failure = 'storage';
        } else if (buying !== null && paying === null) {
          failure = 'refused';
        } else {
          let answer = made !== null ? await this.create(request, keys, made, request.household!.label, joining !== null) : paying !== null ? await this.purchase(request, keys, paying, buying!) : voucher !== null ? await this.redeem(request, keys, voucher) : refund ? await this.refund(request, keys) : await this.check(request, keys, answers);
          // A blocked TV is refused at every route but the check (step 94c4), whose token says so: the lock shows it now.
          const blocked = answer.failure === 'blocked';
          // Its days are over, or there is nothing to pay back: the check's token offers none.
          const late = refund && answer.failure === 'conflict';
          const checked = made === null && paying === null && voucher === null && !refund;
          if (blocked || late) {
            answer = await this.check(request, keys, answers);
            failure = blocked ? 'blocked' : 'conflict';
          }
          if (answer.failure !== null) {
            // A 404 names a household, a voucher or a code the server doesn't know; a voucher's 409 is one used up,
            // its 403 a website code locked to another country (step 90e).
            const named = joining !== null || buying !== null || voucher !== null;
            if (!blocked && !late) failure = made !== null && answer.status === 410 ? 'replaced' : named && answer.status === 404 ? 'unknown' : voucher !== null && answer.status === 409 ? conflictOf(answer.text) : voucher !== null && answer.status === 403 ? 'country' : voucher !== null && answer.status === 410 ? 'expired' : answer.failure;
            // The kept code, if it is this one, joins no more: this TV may make or type another.
            if (failure === 'replaced' && (await this.forgetHousehold(db, made!.code))) household = false;
          } else {
            const value = parseJson(answer.text);
            const doc = readToken(value, policy.tokenKeys, keys.keys);
            if (doc === null || (token !== null && doc.serverNow < token.serverNow)) {
              failure = 'bad-token';
            } else if (allowed !== null && doc.state === 'locked' && doc.blocked === true) {
              failure = 'blocked';
            } else if (allowed !== null && !(await this.keepAllowed(db, allowed, value))) {
              failure = 'storage';
            } else {
              if (allowed !== null) {
                trial = true;
                seedNoTrial = false;
                tvId = tvIdLabel(keys.keys.tvIdHash);
              }
              token = doc;
              source = 'fresh';
              fresh = value;
              if (checked || blocked || late) sent = { texts: unsent(answers, keys.keys.tvIdHash), tvIdHash: keys.keys.tvIdHash };
              clock = advanceClock(clock, request.counted, doc.serverNow);
              // A refused join (blocked) keeps no code.
              if (made !== null && joining !== null && !blocked) {
                if (await this.keepHousehold(db, made)) household = true;
                else failure = 'storage';
              }
            }
          }
        }
      } else {
        if (onCached) onCached(this.result(null, null, starts, clock, source, null, household, trial, tvId, seedNoTrial));
        // No key could verify the token of a create, a purchase, a voucher or an allow.
        if (create || buying !== null || voucher !== null || request.allow === true || refund) failure = 'refused';
      }
      await this.keep(db, clock, first !== keptFirst ? first : null, contact !== keptContact ? contact : null, fresh, sent);
      let result = this.result(policy, token, starts, clock, source, failure, household, trial, tvId, seedNoTrial);
      const overdue = failure !== null && result.status.overdue === true;
      // (A create, a purchase or a voucher may be refused on the TV itself, which says nothing of our server.)
      if (overdue || (policy !== null && !silent && !create && buying === null && voucher === null && !refund && request.allow !== true)) {
        const reach = reachOf(failure, overdue && unanswered(failure) ? await otherHost(db, request.base, { online: this.options.online ?? (() => true), ask: this.options.ask ?? askRoot, clock: this.clock }) : null);
        if (overdue) result = this.result(policy, token, starts, clock, source, failure, household, trial, tvId, seedNoTrial, reach);
        result.reach = reach;
      }
      if (until !== null) result.until = until;
      return result;
    } finally {
      db.close();
    }
  }

  private result(policy: PolicyLicence | null, token: LicenceTokenDoc | null, starts: LicenceStarts, clock: LicenceClock, source: LicenceTokenSource, failure: LicenceFailure | null, household: boolean, trial: boolean, tvId: string | null, seedNoTrial: boolean, reach?: ServerReach): LicenceResult {
    const result: LicenceResult = { status: licenceStatus({ policy, token, first: starts.first, contact: starts.contact, now: trustedNow(clock, starts.first, this.clock.now()), trial, reach }), token: source, failure, household };
    if (tvId !== null) result.tvId = tvId;
    const refund = refundOf(token, starts.used, result.status.now);
    if (refund !== null) result.refund = refund;
    if (token !== null && token.state === 'licensed' && token.receipt !== undefined) result.receipt = token.receipt;
    if (seedNoTrial && !household && mayAllow(policy, result.status)) result.canAllow = true;
    return result;
  }

  /**
   * The household to create (step 73a): the kept code and key, a kept code's key derived, or a new
   * code (`fresh`: whatever is kept); kept before the create is sent. `null` when it can't be kept.
   */
  private async household(db: IDBDatabase, fresh: boolean): Promise<{ code: string; key: Uint8Array } | null> {
    const kept = fresh ? null : readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY));
    if (kept !== null && kept.key !== null) return { code: kept.code, key: kept.key };
    const code = kept !== null ? kept.code : this.newCode();
    const key = await this.deriveHousehold(code);
    return (await this.keepHousehold(db, { code, key })) ? { code, key } : null;
  }

  /**
   * Keeps `{code, key}` as the household (`false`: it couldn't be kept). Another code than the kept
   * one forgets this TV's answer to the sync: a yes was for the TVs on the old code.
   */
  private async keepHousehold(db: IDBDatabase, made: { code: string; key: Uint8Array }): Promise<boolean> {
    const record: HouseholdRecord = { code: made.code, key: toBase64Url(made.key) };
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        const kv = tx.objectStore(STORE.kv);
        onSuccess(kv.get(LICENCE_HOUSEHOLD_KEY), (stored) => {
          const kept = readHousehold(stored);
          if (kept === null || kept.code !== record.code) forgetTvAnswer(kv, 'sync');
          kv.put(record, LICENCE_HOUSEHOLD_KEY);
        });
      });
      return true;
    } catch {
      return false;
    }
  }

  /** Forgets the kept household if it is still `code`'s (`false`: it isn't, or it couldn't be). This TV's answer to the sync goes with it. */
  private async forgetHousehold(db: IDBDatabase, code: string): Promise<boolean> {
    let gone = false;
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        const kv = tx.objectStore(STORE.kv);
        onSuccess(kv.get(LICENCE_HOUSEHOLD_KEY), (stored) => {
          const kept = readHousehold(stored);
          if (kept === null || kept.code !== code) return;
          forgetTvAnswer(kv, 'sync');
          kv.delete(LICENCE_HOUSEHOLD_KEY);
          gone = true;
        });
      });
    } catch {
      return false;
    }
    return gone;
  }

  /**
   * Frees this TV's own seat on the kept code. `null`: it has none now (freed, or gone already: a
   * code the server doesn't know or that was replaced seats no one); else why not, and for a
   * household that may remove no more TVs now, `until`.
   */
  private async leave(db: IDBDatabase, base: string): Promise<{ failure: LicenceFailure; until: number | null } | null> {
    const why = (found: LicenceSeatsResult): { failure: LicenceFailure; until: number | null } | null =>
      found.ok || found.failure === 'unknown' || found.failure === 'replaced' ? null : { failure: found.failure, until: found.failure === 'conflict' ? found.until : null };
    const list = await this.seatPost(db, { base }, null);
    if (!list.ok) return why(list);
    for (let i = 0; i < list.seats.length; i++) if (list.seats[i]!.self) return why(await this.seatPost(db, { base }, list.seats[i]!.seat));
    return null;
  }

  /** The household's TVs (step 73b1); see the module's comment. */
  seats(request: LicenceSeatsRequest): Promise<LicenceSeatsResult> {
    return this.seatCall(request, null);
  }

  /** Frees a seat and answers the household's TVs (step 73b1). */
  remove(request: LicenceRemoveRequest): Promise<LicenceSeatsResult> {
    return this.seatCall(request, request.seat);
  }

  private async seatCall(request: LicenceSeatsRequest, seat: string | null): Promise<LicenceSeatsResult> {
    checkSeatsRequest(request, seat);
    const db = await this.options.openDb();
    try {
      return await this.seatPost(db, request, seat);
    } finally {
      db.close();
    }
  }

  private async seatPost(db: IDBDatabase, request: LicenceSeatsRequest, seat: string | null): Promise<LicenceSeatsResult> {
    const named = await this.householdBody(db, request.code);
    if (named === null) return { ok: false, failure: 'refused' };
    const { household } = named;
    let body = named.body;
    if (seat !== null) body += ',"seat":"' + seat + '"';
    const answer = await this.post(request.base + (seat === null ? '/v1/licence/seats' : '/v1/licence/seat/remove'), body + '}');
    if (answer.failure === 'conflict') {
      // Only a removal past the household's cap (step 78x4), with when one more is allowed.
      const refusal = seat === null || answer.text === undefined ? null : seatRemoveRefusalSchema.safeParse(parseJson(answer.text));
      return refusal !== null && refusal.success ? { ok: false, failure: 'conflict', until: refusal.data.until } : { ok: false, failure: 'status' };
    }
    if (answer.failure !== null) return { ok: false, failure: answer.status === 404 ? 'unknown' : answer.status === 410 ? 'replaced' : answer.failure };
    const list = seatListResponseSchema.safeParse(parseJson(answer.text));
    if (!list.success) return { ok: false, failure: 'status' };
    const seats: LicenceSeat[] = [];
    for (let i = 0; i < list.data.seats.length; i++) {
      const one = list.data.seats[i]!;
      seats.push({ seat: one.seat, label: openSeatLabel(one.label, household.labelKey), addedAt: one.addedAt, seenAt: one.seenAt, self: one.self, covered: one.covered === true });
    }
    return { ok: true, seats };
  }

  /** Tells the server this TV is about to pay for the kept household (decision 20, step 90b1); see the module's comment. */
  async paymentStart(request: LicencePaymentStartRequest): Promise<LicencePaymentStartResult> {
    if (ORIGIN.exec(request.base) === null) throw new TypeError("A payment start's base is the API's http(s) origin");
    const product = request.product;
    if (product !== undefined && LICENCE_PRODUCTS.indexOf(product) === -1) throw new TypeError("A payment start's product is one of the licence's products");
    if (request.agreed !== undefined && !isAgreed(request.agreed)) throw new TypeError("A payment start's agreement is a version, a language and a time");
    const db = await this.options.openDb();
    let body: string;
    try {
      const named = await this.householdBody(db, null);
      if (named === null) return { ok: false, failure: 'refused' };
      const agreed = request.agreed !== undefined ? request.agreed : await keptAgreed(db);
      // (A product is one of `LICENCE_PRODUCTS`' plain words: no escaping.)
      body = named.body + (product === undefined ? '' : ',"product":"' + product + '"') + agreedField(agreed) + '}';
    } finally {
      db.close();
    }
    const answer = await this.post(request.base + '/v1/licence/payment', body);
    // (The route's only success is a 204, which carries no body: `call` counts it a failure.)
    if (answer.failure === null) return { ok: false, failure: 'status' };
    if (answer.status === 204) return { ok: true };
    return { ok: false, failure: answer.status === 404 ? 'unknown' : answer.status === 410 ? 'replaced' : answer.failure };
  }

  /** What the server keeps about this TV, counted, and the page's address (legal run, Task 11); see `LicenceDataResult`. */
  async data(request: LicenceDataRequest): Promise<LicenceDataResult> {
    const body = await this.tvDataBody(request);
    if (body === null) return { ok: true, held: null, page: null };
    const answer = await this.post(request.base + '/v1/tv/data', body, TV_DATA_ANSWER_MAX_BYTES);
    if (answer.failure !== null) return { ok: false, failure: answer.failure };
    const read = readTvData(parseJson(answer.text));
    return read === null ? { ok: false, failure: 'status' } : { ok: true, held: read.held, page: read.page };
  }

  /** Erases what the server keeps about this TV (legal run, Task 11); answers what stays. See `LicenceEraseResult`. */
  async erase(request: LicenceDataRequest): Promise<LicenceEraseResult> {
    const body = await this.tvDataBody(request);
    if (body === null) return { ok: true, kept: [] };
    const answer = await this.post(request.base + '/v1/tv/erase', body);
    if (answer.failure !== null) return { ok: false, failure: answer.failure };
    const erased = tvEraseResponseSchema.safeParse(parseJson(answer.text));
    return erased.success ? { ok: true, kept: erased.data.kept } : { ok: false, failure: 'status' };
  }

  /** "Your data"'s body: the TV's two fields, and the kept household's two when it has one. `null`: no TV key kept. */
  private async tvDataBody(request: LicenceDataRequest): Promise<string | null> {
    if (ORIGIN.exec(request.base) === null) throw new TypeError("Your data's base is the API's http(s) origin");
    const db = await this.options.openDb();
    try {
      const master = readLicenceMaster(await kvValue(db, LICENCE_MASTER_KEY));
      if (master === null) return null;
      const keys = licenceKeys(master);
      let body = '{"tvId":"' + keys.tvId + '","secret":"' + keys.secret + '"';
      const named = await this.named(db, null);
      if (named !== null) {
        const household = householdKeys(named);
        body += ',"householdId":"' + household.householdId + '","auth":"' + household.auth + '"';
      }
      return body + '}';
    } finally {
      db.close();
    }
  }

  /**
   * The TV's and the household's four fields, `{"tvId":…,"auth":"…"` with no closing brace, and the
   * household's keys: the kept code's household, or a typed code's. `null`: no TV key or household
   * kept, which the server can't know, so nothing is sent.
   */
  private async householdBody(db: IDBDatabase, typed: string | null | undefined): Promise<{ body: string; household: HouseholdKeys } | null> {
    const master = readLicenceMaster(await kvValue(db, LICENCE_MASTER_KEY));
    if (master === null) return null;
    const named = await this.named(db, typed);
    if (named === null) return null;
    const keys = licenceKeys(master);
    const household = householdKeys(named);
    return { body: '{"tvId":"' + keys.tvId + '","secret":"' + keys.secret + '","householdId":"' + household.householdId + '","auth":"' + household.auth + '"', household };
  }

  /**
   * The household key the seats name: a typed code's (never kept), or the kept one's; a kept code
   * with no key (a restore's) gets it derived and kept. `null`: no code typed or kept.
   */
  private async named(db: IDBDatabase, typed: string | null | undefined): Promise<Uint8Array | null> {
    if (typeof typed === 'string') return this.deriveHousehold(typed);
    const kept = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY));
    if (kept === null) return null;
    if (kept.key !== null) return kept.key;
    const key = await this.deriveHousehold(kept.code);
    // Best effort: the next list derives it again.
    await this.keepHousehold(db, { code: kept.code, key });
    return key;
  }

  /** What Samsung's product list or the household's purchase list needs (step 76a1); see the module's comment. */
  async samsungList(request: LicenceSamsungRequest): Promise<LicenceSamsungResult> {
    checkSamsungRequest(request);
    const db = await this.options.openDb();
    let body: string;
    try {
      const master = readLicenceMaster(await kvValue(db, LICENCE_MASTER_KEY));
      // The server knows no TV whose key isn't kept.
      if (master === null) return { ok: false, failure: 'refused' };
      const keys = licenceKeys(master);
      body = '{"tvId":"' + keys.tvId + '","secret":"' + keys.secret + '"';
      if (request.list === 'purchases') {
        const named = await this.named(db, null);
        if (named === null) return { ok: false, failure: 'refused' };
        const household = householdKeys(named);
        body += ',"householdId":"' + household.householdId + '","auth":"' + household.auth + '"';
      }
      // (Each checked: two letters, a list's name, a whole number.)
      // The product list carries the terms this TV agreed to last (Task 10): Samsung's checkout follows it.
      body += ',"country":"' + request.country + '","list":"' + request.list + '"' + (request.list === 'purchases' ? ',"page":' + request.page : agreedField(await keptAgreed(db))) + '}';
    } finally {
      db.close();
    }
    const answer = await this.post(request.base + '/v1/licence/samsung', body);
    if (answer.failure !== null) return { ok: false, failure: answer.status === 404 ? 'unknown' : answer.failure };
    const keyed = samsungListResponseSchema.safeParse(parseJson(answer.text));
    if (!keyed.success) return { ok: false, failure: 'status' };
    return { ok: true, appId: keyed.data.appId, zone: keyed.data.zone, checkValue: keyed.data.checkValue };
  }

  /** Sends the kept code to a new TV's link session (step 73b2b1); see the module's comment. */
  async link(request: LicenceLinkRequest): Promise<LicenceLinkResult> {
    checkLinkRequest(request);
    const db = await this.options.openDb();
    let kept: { code: string } | null;
    try {
      kept = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY));
    } finally {
      db.close();
    }
    if (kept === null) return { ok: false, failure: 'refused' };
    const url = request.base + '/v1/link/' + request.pairCode;
    const key = await this.call(url, { method: 'GET' });
    if (key.failure !== null) return { ok: false, failure: linkFailure(key) };
    const session = pairTvKeyResponseSchema.safeParse(parseJson(key.text));
    if (!session.success) return { ok: false, failure: 'status' };
    // The route answers a link's session only; any other purpose is no session to send to.
    if (session.data.purpose !== 'link') return { ok: false, failure: 'unknown' };
    const sealed = sealHouseholdLink(kept.code, fromBase64Url(session.data.tvPk)!);
    const body = '{"phonePk":"' + sealed.phonePk + '","nonce":"' + sealed.nonce + '","ct":"' + sealed.ct + '"}';
    const sent = await this.post(url + '/payload', body);
    return sent.failure !== null ? { ok: false, failure: linkFailure(sent) } : { ok: true };
  }

  /** How far the code sent to a new TV got (step 73b2b1); see the module's comment. */
  async linkProgress(request: LicenceLinkRequest): Promise<LicenceLinkProgress> {
    checkLinkRequest(request);
    const answer = await this.call(request.base + '/v1/link/' + request.pairCode + '/status', { method: 'GET' });
    if (answer.failure !== null) return answer.status === 404 ? { state: 'ended' } : { state: 'failed', failure: linkFailure(answer) };
    const progress = pairProgressResponseSchema.safeParse(parseJson(answer.text));
    if (!progress.success) return { state: 'failed', failure: 'status' };
    return progress.data.state === 'done' ? { state: 'done', status: progress.data.status } : { state: progress.data.state };
  }

  /**
   * The TV's licence keys from the kept master, or one chosen and kept now, with whether it has a
   * trial (step 78x1a: not a seed chosen after "Not now"); `null` when it can't be kept.
   */
  private async keys(db: IDBDatabase, request: LicenceRunRequest): Promise<TvKeys | null> {
    const kept = readKeptMaster(await kvValue(db, LICENCE_MASTER_KEY));
    if (kept !== null) return { keys: licenceKeys(kept.master), source: kept.source, trial: kept.trial };
    let record: LicenceMasterRecord;
    if (request.secret !== null) {
      record = await this.device(db, request, request.secret);
    } else if (request.declined === true) {
      record = { source: 'seed', master: toBase64Url(this.random(32)), trial: false };
    } else {
      record = { source: 'seed', master: toBase64Url(this.random(32)) };
    }
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        tx.objectStore(STORE.kv).put(record, LICENCE_MASTER_KEY);
      });
    } catch {
      return null;
    }
    return { keys: licenceKeys(fromBase64Url(record.master)!), source: record.source, trial: record.trial !== false };
  }

  /** The device ID's master: the backup's kept one when it is that ID's, else derived (scrypt). */
  private async device(db: IDBDatabase, request: LicenceRunRequest, secret: string): Promise<LicenceMasterRecord> {
    const check = secretCheck(request.platform, request.appId, secret);
    const backup = readMasterRecord(await kvValue(db, BACKUP_MASTER_KEY), check);
    const master = backup !== null ? backup : await this.derive(secret, request.platform, request.appId);
    return { source: 'device', master: toBase64Url(master) };
  }

  /** Keeps the device ID's master in the seed's place with its token, both or neither (step 96y; `false`: the seed stays). */
  private async keepAllowed(db: IDBDatabase, record: LicenceMasterRecord, token: unknown): Promise<boolean> {
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        const kv = tx.objectStore(STORE.kv);
        kv.put(record, LICENCE_MASTER_KEY);
        kv.put(token, LICENCE_TOKEN_KEY);
      });
      return true;
    } catch {
      return false;
    }
  }

  /** Keeps the clock, the first start and the last contact (each when it is new or moved) and a fresh token: best effort, the next run tries again. */
  private async keep(db: IDBDatabase, clock: LicenceClock, first: number | null, contact: number | null, token: unknown, sent: { texts: TvSent[]; tvIdHash: string } | null): Promise<void> {
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        const kv = tx.objectStore(STORE.kv);
        kv.put(clock, LICENCE_CLOCK_KEY);
        if (first !== null) kv.put(first, LICENCE_FIRST_KEY);
        if (contact !== null) kv.put(contact, LICENCE_CONTACT_KEY);
        if (token !== null) kv.put(token, LICENCE_TOKEN_KEY);
        if (sent !== null && sent.texts.length > 0) markTvSent(kv, sent.texts, sent.tvIdHash);
      });
    } catch {
      // The state answered stands; the next run counts from what was kept.
    }
  }

  /**
   * The check's four fields, as JSON without its closing brace (base64url, an enum and a version
   * need no escaping), and `"trial":false` for a TV with no trial (step 78x1a).
   */
  private fields(request: LicenceRunRequest, tv: TvKeys): string {
    const keys = tv.keys;
    const app = '{"tvId":"' + keys.tvId + '","secret":"' + keys.secret + '","platform":"' + request.platform + '","appVersion":"' + request.appVersion + '"';
    return tv.trial ? app : app + ',"trial":false';
  }

  /** The check: its fields, the store's country when the TV gave one (step 94c4; checked as two capitals), and what this TV agreed to that has still to go. */
  private check(request: LicenceRunRequest, keys: TvKeys, answers: TvAnswers): Promise<Answer> {
    const store = request.storeCountry;
    let body = this.fields(request, keys) + (typeof store === 'string' ? ',"storeCountry":"' + store + '"' : '');
    const texts = unsent(answers, keys.keys.tvIdHash);
    for (let i = 0; i < texts.length; i++) {
      const { text, said } = texts[i]!;
      body += ',"' + text + '":{"version":"' + said.version + '","lang":"' + said.lang + '","at":' + said.at + '}';
    }
    return this.post(request.base + '/v1/licence/check', body + '}');
  }

  /**
   * The create (step 73a), or a join (step 73b1: `/seat`): the check's fields, the household's id
   * and auth, and the label sealed under its label key.
   */
  private create(request: LicenceRunRequest, keys: TvKeys, made: { code: string; key: Uint8Array }, label: string, join: boolean): Promise<Answer> {
    const household = householdKeys(made.key);
    const sealed = sealSeatLabel(label, household.labelKey);
    const body = this.fields(request, keys) + ',"householdId":"' + household.householdId + '","auth":"' + household.auth + '","label":{"nonce":"' + sealed.nonce + '","ct":"' + sealed.ct + '"}}';
    return this.post(request.base + (join ? '/v1/licence/seat' : '/v1/licence/household'), body);
  }

  /** A purchase (step 74a2): the check's fields, the household's id and auth, and the purchase's four (each checked, so none needs escaping). */
  private purchase(request: LicenceRunRequest, keys: TvKeys, key: Uint8Array, buying: LicencePurchase): Promise<Answer> {
    const household = householdKeys(key);
    const body = this.fields(request, keys) + ',"householdId":"' + household.householdId + '","auth":"' + household.auth + '","country":"' + buying.country + '","store":"' + buying.store + '","product":"' + buying.product + '","receipt":"' + buying.receipt + '"' + agreedField(buying.agreed) + '}';
    return this.post(request.base + '/v1/licence/purchase', body);
  }

  /** A voucher (step 74a2): the check's fields and the code. */
  private redeem(request: LicenceRunRequest, keys: TvKeys, code: string): Promise<Answer> {
    return this.post(request.base + '/v1/licence/redeem', this.fields(request, keys) + ',"code":"' + code + '"}');
  }

  /** The money asked back: the check's four fields. */
  private refund(request: LicenceRunRequest, keys: TvKeys): Promise<Answer> {
    return this.post(request.base + '/v1/licence/refund-request', this.fields(request, keys) + '}');
  }

  /** A JSON post's answer text, as `call`. */
  private post(url: string, body: string, max = LICENCE_ANSWER_MAX_BYTES): Promise<Answer> {
    return this.call(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body }, max);
  }

  /** The answer text within `LICENCE_TIMEOUT_MS` (Chromium 53 can't abort a fetch: a late answer is cancelled when it comes). */
  private call(url: string, request: ByteRequest, max = LICENCE_ANSWER_MAX_BYTES): Promise<Answer> {
    return new Promise<Answer>((resolve) => {
      let settled = false;
      let response: ByteResponse | null = null;
      void this.clock.sleep(LICENCE_TIMEOUT_MS).then(() => {
        if (settled) return;
        settled = true;
        if (response !== null) response.cancel();
        resolve({ failure: 'timeout', status: 0 });
      });
      void this.exchange(url, request, max, (opened) => {
        response = opened;
        if (settled) opened.cancel();
      }).then((answer) => {
        // After the time limit this changes nothing: the promise has settled.
        settled = true;
        resolve(answer);
      });
    });
  }

  private async exchange(url: string, request: ByteRequest, max: number, opened: (response: ByteResponse) => void): Promise<Answer> {
    let response: ByteResponse;
    try {
      response = await this.options.transport.get(url, request);
    } catch {
      return { failure: 'network', status: 0 };
    }
    opened(response);
    const status = response.status;
    // A 409's body is read too: a removal's says when one more is allowed (step 78x4); a 403's says
    // whether the TV is blocked (step 94c4), Lablo isn't offered there, or a code is locked to another country.
    if (status !== 200 && status !== 409 && status !== 403) {
      response.cancel();
      return { failure: status === 429 ? 'rate' : status === 400 || status === 401 || status === 413 ? 'refused' : 'status', status };
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const chunk = await response.read();
        if (chunk === null) break;
        length += chunk.length;
        if (length > max) {
          response.cancel();
          return { failure: status === 409 ? 'conflict' : status === 403 ? 'status' : 'too-large', status };
        }
        chunks.push(chunk);
      }
    } catch {
      return { failure: status === 409 ? 'conflict' : status === 403 ? 'status' : 'network', status };
    }
    const bytes = new Uint8Array(length);
    let at = 0;
    for (let i = 0; i < chunks.length; i++) {
      bytes.set(chunks[i]!, at);
      at += chunks[i]!.length;
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    if (status === 403) return { failure: refusalOf(parseJson(text)), status, text };
    return status === 409 ? { failure: 'conflict', status, text } : { failure: null, text };
  }
}

/** The agreements that the server keeps. */
const SENT_TEXTS = ['agreed', 'abroad'] as const;

/** What this TV agreed to that the server doesn't have under the number `tvIdHash`. One it would refuse is left out: the check must not fail for it. */
function unsent(answers: TvAnswers, tvIdHash: string): TvSent[] {
  const texts: TvSent[] = [];
  for (let i = 0; i < SENT_TEXTS.length; i++) {
    const text = SENT_TEXTS[i]!;
    const said = answers[text];
    if (said !== undefined && said.sentFor !== tvIdHash && /^\d{4}-\d{2}-\d{2}$/.test(said.version) && AGREEMENT_LANGS.indexOf(said.lang as (typeof AGREEMENT_LANGS)[number]) !== -1 && said.at >= 0 && said.at % 1 === 0) texts.push({ text, said });
  }
  return texts;
}

/** A `kv` value, or `undefined` when it can't be read (a broken record counts as none). */
async function kvValue(db: IDBDatabase, key: string): Promise<unknown> {
  try {
    return await getValue<unknown>(db, STORE.kv, key);
  } catch {
    return undefined;
  }
}

/**
 * The licence worker's RPC methods (licence.worker.ts): `run` (a check, a create, a join, a
 * purchase, a voucher or the money asked back), `used` (a licence's first use, where it counts), with the cached state as the `cached` event first; `code` (step 73a);
 * `seats` and `remove` (step 73b1); `link` and `linkProgress` (step 73b2b1); `householdId` (step 74a2);
 * `samsungList` (step 76a1); `paymentStart` (step 90b1); `data` and `erase` ("Your data", legal run, Task 11).
 */
export function licenceHandlers(options: LicenceServiceOptions) {
  const service = new LicenceService(options);
  return {
    run: (request: LicenceRunRequest, ctx: RpcContext): Promise<LicenceResult> => service.run(request, (cached) => ctx.emit('cached', cached)),
    used: (usedFrom: number): Promise<void> => service.used(usedFrom),
    code: (): Promise<string | null> => service.code(),
    householdId: (): Promise<string | null> => service.householdId(),
    seats: (request: LicenceSeatsRequest): Promise<LicenceSeatsResult> => service.seats(request),
    remove: (request: LicenceRemoveRequest): Promise<LicenceSeatsResult> => service.remove(request),
    link: (request: LicenceLinkRequest): Promise<LicenceLinkResult> => service.link(request),
    linkProgress: (request: LicenceLinkRequest): Promise<LicenceLinkProgress> => service.linkProgress(request),
    samsungList: (request: LicenceSamsungRequest): Promise<LicenceSamsungResult> => service.samsungList(request),
    paymentStart: (request: LicencePaymentStartRequest): Promise<LicencePaymentStartResult> => service.paymentStart(request),
    data: (request: LicenceDataRequest): Promise<LicenceDataResult> => service.data(request),
    erase: (request: LicenceDataRequest): Promise<LicenceEraseResult> => service.erase(request),
  };
}
